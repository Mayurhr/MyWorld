import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import {
  getContactEmailConfig,
  sendContactNotificationEmail,
} from './src/server/emailService.ts';
import {
  initAuth,
  isAuthConfigured,
  checkRateLimit,
  recordFailedAttempt,
  resetRateLimit,
  verifyAdminCredentials,
  createAdminSession,
  getAdminSession,
  destroyAdminSession,
  extractAdminToken,
  requireAdminAuth,
  getAdminAccountInfo,
  updateAdminUsername,
  updateAdminPassword,
} from './src/server/auth.ts';
import {
  initStorage,
  getStorageStatus,
  loadStore,
  saveStore,
  persistCollectionItem,
  removeCollectionItem,
  persistProfileInStore,
  persistResumeInStore,
  persistSiteSettingsInStore,
  replaceSkillCategoriesInStore,
  appendAnalyticsEventsToStore,
  deleteAnalyticsEventsByIds,
  resetAnalyticsEventsInStore,
  seedPortfolioStoreToFirestore,
  DEFAULT_SITE_SETTINGS,
  type ProjectItem,
  type CertificateItem,
  type ProfileData,
  type ResumeData,
  type ResumeHistoryEntry,
  type MediaAssetRecord,
  type QualificationItem,
  type SkillCategoryItem,
  type SkillItem,
  type SocialLinkItem,
  type ExperienceItem,
  type SiteSettings,
  type ContactMessage,
  type AnalyticsEvent,
} from './src/server/storage.ts';
import { handleMayuAiChat, MayuAiError, type ChatMessage } from './src/server/mayuAi.ts';
import {
  filterEventsByDateRange,
  calculateAnalyticsMetrics,
} from './src/server/analyticsService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

// Trust reverse proxy (Render, Cloudflare, etc.) for accurate IP and HTTPS detection
app.set('trust proxy', 1);

// Configurable CORS for separated frontend/backend deployments
const allowedCorsOrigins = (process.env.CORS_ORIGIN || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && allowedCorsOrigins.length > 0 && allowedCorsOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
  }
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());
app.disable('x-powered-by');

// Prevent stale HTTP caching on public portfolio data and protected admin endpoints
app.use((req, res, next) => {
  if (req.path.startsWith('/api/admin') || req.path.startsWith('/api/public')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
});

// ==========================================
// Authentication Endpoints
// ==========================================

function getClientIp(req: express.Request): string {
  return (
    (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
    req.socket.remoteAddress ||
    'unknown'
  );
}

function isSecureRequest(req: express.Request): boolean {
  return isProduction || req.secure || req.headers['x-forwarded-proto'] === 'https';
}

function setAdminSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const secureFlag = isSecureRequest(req);
  res.cookie('admin_session', token, {
    httpOnly: true,
    secure: secureFlag,
    sameSite: secureFlag ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: '/',
  });
}

function clearAdminSessionCookie(req: express.Request, res: express.Response): void {
  const secureFlag = isSecureRequest(req);
  res.clearCookie('admin_session', {
    httpOnly: true,
    secure: secureFlag,
    sameSite: secureFlag ? 'none' : 'lax',
    path: '/',
  });
}

// Connected SSE response streams for real-time admin message notifications
const adminMessageSseClients = new Set<express.Response>();

function sanitizeCustomLinks(raw: unknown): Array<{ id: string; headline: string; url: string }> {
  if (!Array.isArray(raw)) return [];
  const cleaned: Array<{ id: string; headline: string; url: string }> = [];
  for (let i = 0; i < raw.length && cleaned.length < 25; i++) {
    const entry = raw[i] as any;
    if (!entry || typeof entry !== 'object') continue;
    const headline = String(entry.headline || '').trim().slice(0, 120);
    const url = String(entry.url || '').trim().slice(0, 1000);
    if (!headline || !url) continue;
    const isSafeRelative = url.startsWith('/') && !url.startsWith('//');
    let isSafeAbsolute = false;
    if (!isSafeRelative) {
      try {
        const parsed = new URL(url);
        isSafeAbsolute = parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        isSafeAbsolute = false;
      }
    }
    if (!isSafeRelative && !isSafeAbsolute) continue;
    const rawId = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim().slice(0, 64) : `link_${Date.now()}_${i}`;
    cleaned.push({ id: rawId, headline, url });
  }
  return cleaned;
}

function sanitizeAdminMessage(msg: ContactMessage) {
  return {
    id: msg.id,
    name: msg.name,
    email: msg.email,
    subject: msg.subject,
    message: msg.message,
    timestamp: msg.timestamp,
    isRead: Boolean(msg.isRead),
    status: msg.isRead ? 'read' : 'unread',
    readAt: msg.readAt,
    notifiedAt: msg.notifiedAt,
    emailDeliveryStatus: msg.emailDeliveryStatus,
    emailProvider: msg.emailProvider,
    emailError: msg.emailError,
  };
}

function broadcastAdminMessageEvent(payload: Record<string, any>): void {
  const serialized = `data: ${JSON.stringify(payload)}\n\n`;
  for (const clientRes of adminMessageSseClients) {
    try {
      clientRes.write(serialized);
    } catch {
      adminMessageSseClients.delete(clientRes);
    }
  }
}

/**
 * POST /api/admin/login
 * Verifies username and password using bcrypt with rate-limiting.
 */
app.post('/api/admin/login', async (req, res) => {
  const { username, password } = req.body || {};
  const clientIp = getClientIp(req);
  const rateLimitKey = `${clientIp}_${String(username || '').toLowerCase()}`;

  // 1. Check Rate Limiting
  const rateLimitStatus = checkRateLimit(rateLimitKey);
  if (!rateLimitStatus.allowed) {
    res.status(429).json({
      error: rateLimitStatus.message,
      locked: true,
    });
    return;
  }

  // 2. Validate Credentials with bcrypt
  const result = await verifyAdminCredentials(username, password);
  if (result.notConfigured) {
    res.status(503).json({
      error: result.error,
      notConfigured: true,
    });
    return;
  }

  if (!result.success) {
    const attempt = recordFailedAttempt(rateLimitKey);
    const msg = attempt.locked
      ? 'Too many failed attempts. Account login has been locked for 15 minutes.'
      : `Invalid username/email or password. ${attempt.remaining} attempt(s) remaining before temporary lockout.`;

    res.status(401).json({
      error: msg,
      remainingAttempts: attempt.remaining,
      locked: attempt.locked,
    });
    return;
  }

  // 3. Reset rate limit counter on success
  resetRateLimit(rateLimitKey);

  // 4. Create Cryptographic Session
  const session = createAdminSession(
    { username: result.canonicalUsername || String(username).trim(), role: 'admin' },
    clientIp
  );

  // 5. Set Secure HTTP-only Cookie
  setAdminSessionCookie(req, res, session.token);

  res.json({
    success: true,
    message: 'Authentication successful',
    user: session.user,
    token: session.token,
  });
});

/**
 * GET /api/admin/me
 * Checks if current session is active and valid.
 */
app.get('/api/admin/me', (req, res) => {
  const token = extractAdminToken(req, false);
  const session = getAdminSession(token);
  if (!session) {
    res.status(401).json({
      authenticated: false,
      error: 'Not authenticated',
    });
    return;
  }

  res.json({
    authenticated: true,
    user: session.user,
  });
});

/**
 * GET /api/admin/account
 * Returns current admin account info (never returns password hashes).
 */
app.get('/api/admin/account', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.json(getAdminAccountInfo());
});

/**
 * POST /api/admin/logout
 * Destroys session and clears cookie.
 */
app.post('/api/admin/logout', async (req, res) => {
  const token = extractAdminToken(req, false);
  await destroyAdminSession(token);

  clearAdminSessionCookie(req, res);

  res.json({
    success: true,
    message: 'Logged out successfully',
  });
});

/**
 * POST /api/admin/change-username
 * Validates format & conflict, updates persisted admin username, and refreshes session.
 */
app.post('/api/admin/change-username', requireAdminAuth, async (req, res) => {
  const { newUsername } = req.body || {};
  const clientIp = getClientIp(req);

  try {
    const result = await updateAdminUsername(newUsername, clientIp);
    setAdminSessionCookie(req, res, result.token);
    res.json({
      success: true,
      message: `Username updated to "${result.user.username}" successfully.`,
      user: result.user,
      token: result.token,
      updatedAt: result.updatedAt,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update username.' });
  }
});

/**
 * POST /api/admin/change-password
 * Verifies current password, validates strength & confirmation match, hashes & persists password,
 * invalidates prior sessions, and refreshes active session.
 */
app.post('/api/admin/change-password', requireAdminAuth, async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body || {};
  const clientIp = getClientIp(req);

  try {
    const result = await updateAdminPassword(
      currentPassword,
      newPassword,
      confirmPassword,
      clientIp
    );
    setAdminSessionCookie(req, res, result.token);
    res.json({
      success: true,
      message: 'Password updated successfully.',
      user: result.user,
      token: result.token,
      updatedAt: result.updatedAt,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to update password.' });
  }
});

// ==========================================
// Public Portfolio Read Endpoints
// ==========================================

app.get('/api/public/projects', (req, res) => {
  const store = loadStore();
  const published = store.projects
    .filter((p) => p.status === 'published')
    .sort((a, b) => a.order - b.order);
  res.json(published);
});

app.get('/api/public/certificates', (req, res) => {
  const store = loadStore();
  const published = store.certificates
    .filter((c) => c.status === 'published')
    .sort((a, b) => a.order - b.order);
  res.json(published);
});

app.get('/api/public/qualifications', (req, res) => {
  const store = loadStore();
  const published = store.qualifications
    .filter((q) => q.status === 'published' || !q.status)
    .sort((a, b) => a.order - b.order);
  res.json(published);
});

app.get('/api/public/skills', (req, res) => {
  const store = loadStore();
  const published = store.skillCategories
    .filter((cat) => cat.status === 'published' || !cat.status)
    .sort((a, b) => a.order - b.order)
    .map((cat) => ({
      ...cat,
      skills: [...cat.skills].sort((a, b) => a.order - b.order),
    }));
  res.json(published);
});

app.get('/api/public/social-links', (req, res) => {
  const store = loadStore();
  const active = store.socialLinks
    .filter((l) => l.isActive !== false)
    .sort((a, b) => a.order - b.order);
  res.json(active);
});

app.get('/api/public/experiences', (req, res) => {
  const store = loadStore();
  const published = (store.experiences || [])
    .filter((e) => e.status === 'published')
    .sort((a, b) => (a.order || 999) - (b.order || 999));
  res.json(published);
});

app.get('/api/public/settings', (req, res) => {
  const store = loadStore();
  res.json(store.siteSettings || DEFAULT_SITE_SETTINGS);
});

app.get('/api/public/profile', (req, res) => {
  const store = loadStore();
  res.json(store.profile);
});

app.get('/api/public/resume', (req, res) => {
  const store = loadStore();
  res.json(store.resume);
});

/**
 * POST /api/admin/drive/validate
 * Checks whether a Google Drive sharing link is publicly accessible ('Anyone with the link - Viewer')
 * and detects whether it resolves to an image or PDF. Strict allowlist prevents SSRF.
 */
app.post('/api/admin/drive/validate', requireAdminAuth, async (req, res) => {
  const rawUrl = typeof req.body?.url === 'string' ? req.body.url.trim() : '';
  if (!rawUrl || rawUrl.length > 2000) {
    res.status(400).json({ error: 'Please provide a valid Google Drive sharing link.' });
    return;
  }

  let parsedHost = '';
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      res.status(400).json({ error: 'Only http(s) Google Drive links are supported.' });
      return;
    }
    parsedHost = u.hostname.toLowerCase();
  } catch {
    res.status(400).json({ error: 'Invalid URL format.' });
    return;
  }

  if (
    parsedHost !== 'drive.google.com' &&
    parsedHost !== 'docs.google.com' &&
    parsedHost !== 'lh3.googleusercontent.com'
  ) {
    res.status(400).json({
      error: 'Only Google Drive links (drive.google.com / docs.google.com) can be validated here.',
    });
    return;
  }

  const matchD = rawUrl.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/);
  const matchId = rawUrl.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  const fileId = (matchD?.[1] || matchId?.[1] || '').trim();

  if (!fileId || !/^[a-zA-Z0-9_-]{10,120}$/.test(fileId)) {
    res.json({
      valid: false,
      accessible: false,
      isPrivate: false,
      mimeType: '',
      fileKind: 'unknown',
      fileId: '',
      thumbnailUrl: '',
      previewUrl: '',
      directViewUrl: '',
      warning:
        'Could not extract a valid Google Drive file ID. Use a sharing link like https://drive.google.com/file/d/FILE_ID/view',
    });
    return;
  }

  const encodedId = encodeURIComponent(fileId);
  const thumbnailUrl = `https://drive.google.com/thumbnail?id=${encodedId}&sz=w1200`;
  const previewUrl = `https://drive.google.com/file/d/${encodedId}/preview`;
  const directViewUrl = `https://drive.google.com/file/d/${encodedId}/view`;
  const thumbProbeUrl = `https://drive.google.com/thumbnail?id=${encodedId}&sz=w400`;
  const downloadProbeUrl = `https://drive.google.com/uc?export=download&id=${encodedId}`;

  const fetchWithTimeout = async (target: string, method: 'HEAD' | 'GET') => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      return await fetch(target, {
        method,
        redirect: 'manual',
        signal: controller.signal,
        headers: { 'User-Agent': 'PortfolioDriveValidator/1.0' },
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let accessible = false;
    let isPrivate = false;
    let mimeType = '';
    let fileKind: 'image' | 'pdf' | 'unknown' = 'unknown';

    const viewProbe = await fetchWithTimeout(directViewUrl, 'HEAD').catch(() => null);
    if (viewProbe) {
      const loc = (viewProbe.headers.get('location') || '').toLowerCase();
      if (
        viewProbe.status === 401 ||
        viewProbe.status === 403 ||
        loc.includes('accounts.google.com') ||
        loc.includes('servicelogin')
      ) {
        isPrivate = true;
      } else if (viewProbe.status === 404) {
        res.json({
          valid: true,
          accessible: false,
          isPrivate: true,
          mimeType: '',
          fileKind: 'unknown',
          fileId,
          thumbnailUrl,
          previewUrl,
          directViewUrl,
          warning:
            'File was not found or is restricted. Confirm the link is valid and shared as "Anyone with the link – Viewer".',
        });
        return;
      }
    }

    const thumbProbe = await fetchWithTimeout(thumbProbeUrl, 'GET').catch(() => null);
    if (thumbProbe) {
      const loc = (thumbProbe.headers.get('location') || '').toLowerCase();
      const ct = (thumbProbe.headers.get('content-type') || '').toLowerCase();
      if (
        thumbProbe.status === 401 ||
        thumbProbe.status === 403 ||
        loc.includes('accounts.google.com') ||
        loc.includes('servicelogin')
      ) {
        isPrivate = true;
      } else if (thumbProbe.status >= 200 && thumbProbe.status < 300 && ct.startsWith('image/')) {
        accessible = true;
        isPrivate = false;
        mimeType = ct.split(';')[0];
        fileKind = 'image';
      } else if (thumbProbe.status === 302 && loc.includes('googleusercontent.com')) {
        accessible = true;
        isPrivate = false;
        fileKind = 'image';
      }
    }

    const dlProbe = await fetchWithTimeout(downloadProbeUrl, 'HEAD').catch(() => null);
    if (dlProbe) {
      const ct = (dlProbe.headers.get('content-type') || '').toLowerCase();
      const disp = (dlProbe.headers.get('content-disposition') || '').toLowerCase();
      const loc = (dlProbe.headers.get('location') || '').toLowerCase();
      if (ct.includes('application/pdf') || disp.includes('.pdf')) {
        fileKind = 'pdf';
        mimeType = 'application/pdf';
        accessible = true;
        isPrivate = false;
      } else if (loc.includes('accounts.google.com') || loc.includes('servicelogin')) {
        if (!accessible) isPrivate = true;
      } else if (ct.startsWith('image/') && !mimeType) {
        fileKind = 'image';
        mimeType = ct.split(';')[0];
        accessible = true;
        isPrivate = false;
      }
    }

    if (isPrivate && !accessible) {
      res.json({
        valid: true,
        accessible: false,
        isPrivate: true,
        mimeType: '',
        fileKind: 'unknown',
        fileId,
        thumbnailUrl,
        previewUrl,
        directViewUrl,
        warning:
          'This Google Drive file appears private or restricted. In Google Drive, click Share → General access → "Anyone with the link" → "Viewer", then check again.',
      });
      return;
    }

    res.json({
      valid: true,
      accessible,
      isPrivate: false,
      mimeType,
      fileKind,
      fileId,
      thumbnailUrl,
      previewUrl,
      directViewUrl,
      warning: accessible
        ? undefined
        : 'Could not confirm public preview yet. Verify sharing is set to "Anyone with the link – Viewer".',
    });
  } catch {
    res.json({
      valid: true,
      accessible: false,
      isPrivate: false,
      mimeType: '',
      fileKind: 'unknown',
      fileId,
      thumbnailUrl,
      previewUrl,
      directViewUrl,
      warning:
        'Network check timed out while verifying Google Drive link. Confirm sharing is set to "Anyone with the link – Viewer".',
    });
  }
});

// Rate limiter for contact submissions, MAYU AI chat & analytics tracking
const contactRateLimits = new Map<string, { count: number; first: number }>();
const chatRateLimits = new Map<string, { count: number; first: number }>();
const analyticsRateLimits = new Map<string, { count: number; first: number }>();

/**
 * POST /api/analytics/track
 * Accepts validated client analytics events, assigns trusted server timestamp,
 * detects device category, excludes authenticated admin sessions, and stores into database.
 */
app.post('/api/analytics/track', async (req, res) => {
  const clientIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
    req.socket.remoteAddress ||
    'unknown';

  // 1. Rate limiting: max 120 tracking calls per minute per IP
  const now = Date.now();
  const rl = analyticsRateLimits.get(clientIp);
  if (rl) {
    if (now - rl.first < 60 * 1000) {
      if (rl.count >= 120) {
        res.status(429).json({ error: 'Tracking rate limit exceeded' });
        return;
      }
      rl.count += 1;
    } else {
      analyticsRateLimits.set(clientIp, { count: 1, first: now });
    }
  } else {
    analyticsRateLimits.set(clientIp, { count: 1, first: now });
  }

  const {
    eventType,
    visitorId,
    sessionId,
    targetId,
    targetType,
    engagementSeconds,
    referrer,
    metadata,
    isTest,
  } = req.body || {};

  // 2. Validate event type against strict whitelist
  const validEventTypes: AnalyticsEvent['eventType'][] = [
    'session_start',
    'page_view',
    'section_view',
    'engagement_heartbeat',
    'resume_view',
    'resume_download',
    'project_view',
    'project_link_click',
    'certificate_view',
    'social_click',
    'contact_submit_success',
    'contact_submit_error',
  ];

  if (!eventType || !validEventTypes.includes(eventType)) {
    res.status(400).json({ error: 'Invalid or missing eventType' });
    return;
  }

  // 3. Exclude activity originating directly on /admin dashboard routes
  const refererHeader = String(req.headers.referer || '');
  if (refererHeader.includes('/admin') && isTest !== true) {
    res.json({ success: true, ignored: 'admin_route_excluded' });
    return;
  }

  // 4. Device category inference from User-Agent
  const ua = req.headers['user-agent'] || '';
  const isTablet = /iPad|Tablet|PlayBook/i.test(ua);
  const isMobile = !isTablet && /Android|webOS|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const deviceCategory: 'desktop' | 'tablet' | 'mobile' = isTablet
    ? 'tablet'
    : isMobile
    ? 'mobile'
    : 'desktop';

  // 5. Construct secure event record with trusted server timestamp
  const cleanVisitorId = String(visitorId || 'anon').substring(0, 128);
  const cleanSessionId = String(sessionId || 'anon_session').substring(0, 128);
  const serverIso = new Date().toISOString();

  const event: AnalyticsEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
    eventType,
    visitorId: cleanVisitorId,
    sessionId: cleanSessionId,
    timestamp: serverIso,
    targetId: targetId ? String(targetId).substring(0, 200) : undefined,
    targetType: targetType ? String(targetType).substring(0, 100) : undefined,
    deviceCategory,
    referrer: referrer ? String(referrer).substring(0, 500) : undefined,
    engagementSeconds:
      typeof engagementSeconds === 'number' && engagementSeconds > 0 && engagementSeconds < 3600
        ? Math.round(engagementSeconds)
        : undefined,
    metadata: typeof metadata === 'object' && metadata !== null ? metadata : undefined,
    isTest: isTest === true,
  };

  const store = loadStore();
  const existingEvents = store.analyticsEvents || [];
  const toPersist: AnalyticsEvent[] = [];

  if (
    event.eventType === 'page_view' &&
    event.isTest !== true &&
    !existingEvents.some(
      (e) => e.sessionId === cleanSessionId && e.eventType === 'session_start' && e.isTest !== true
    )
  ) {
    toPersist.push({
      id: `evt_${Date.now()}_ss_${Math.random().toString(36).substring(2, 6)}`,
      eventType: 'session_start',
      visitorId: cleanVisitorId,
      sessionId: cleanSessionId,
      timestamp: serverIso,
      deviceCategory,
      referrer: event.referrer,
      isTest: false,
    });
  }

  toPersist.push(event);

  try {
    await appendAnalyticsEventsToStore(toPersist);
    res.json({
      success: true,
      eventId: event.id,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed persisting analytics event.' });
  }
});

// Track recent contact signatures to prevent rapid duplicate submissions
const recentContactSignatures = new Map<string, number>();

/**
 * POST /api/public/contact
 * Validates and records contact message submissions
 */
app.post('/api/public/contact', async (req, res) => {
  const { name, email, subject, message, hp_website } = req.body || {};
  const clientIp = getClientIp(req);

  // Silent honeypot rejection for spam bots
  if (typeof hp_website === 'string' && hp_website.trim().length > 0) {
    res.status(400).json({ error: 'Submission rejected.' });
    return;
  }

  // Rate limit: max 15 messages per 10 minutes per IP
  const now = Date.now();
  const rl = contactRateLimits.get(clientIp);
  if (rl) {
    if (now - rl.first < 10 * 60 * 1000) {
      if (rl.count >= 15) {
        res.status(429).json({
          error: 'Rate limit reached. Please wait a few minutes before submitting another message.',
        });
        return;
      }
      rl.count += 1;
    } else {
      contactRateLimits.set(clientIp, { count: 1, first: now });
    }
  } else {
    contactRateLimits.set(clientIp, { count: 1, first: now });
  }

  // Strict field validation (block CRLF header injection & overly long inputs)
  const rawName = String(name || '');
  const rawEmail = String(email || '');
  const rawSubject = String(subject || '');
  if (/[\r\n]/.test(rawName) || /[\r\n]/.test(rawEmail) || /[\r\n]/.test(rawSubject)) {
    res.status(400).json({ error: 'Invalid characters detected in contact fields.' });
    return;
  }

  const cleanName = rawName.trim();
  const cleanEmail = rawEmail.trim();
  const cleanSubject = rawSubject.trim() || 'General Portfolio Inquiry';
  const cleanMessage = String(message || '').trim();

  if (!cleanName || cleanName.length < 2 || cleanName.length > 120) {
    res.status(400).json({ error: 'Please enter your name (2–120 characters).' });
    return;
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!cleanEmail || cleanEmail.length > 200 || !emailRegex.test(cleanEmail)) {
    res.status(400).json({ error: 'Please provide a valid email address so Mayur can reply to you.' });
    return;
  }

  if (cleanSubject.length > 180) {
    res.status(400).json({ error: 'Subject must be 180 characters or fewer.' });
    return;
  }

  if (!cleanMessage || cleanMessage.length < 5 || cleanMessage.length > 5000) {
    res.status(400).json({ error: 'Message must be between 5 and 5000 characters.' });
    return;
  }

  // Duplicate submission prevention (identical payload within 8 seconds)
  const signature = `${cleanEmail.toLowerCase()}|${cleanSubject.toLowerCase()}|${cleanMessage}`;
  const lastSubmittedAt = recentContactSignatures.get(signature);
  if (lastSubmittedAt && now - lastSubmittedAt < 8000) {
    res.status(409).json({
      error: 'Duplicate submission prevented. Your message has already been received.',
      duplicate: true,
    });
    return;
  }
  recentContactSignatures.set(signature, now);
  if (recentContactSignatures.size > 200) {
    for (const [k, ts] of recentContactSignatures.entries()) {
      if (now - ts > 60000) recentContactSignatures.delete(k);
    }
  }

  const store = loadStore();
  if (!store.messages) {
    store.messages = [];
  }

  const newMsg: ContactMessage = {
    id: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    name: cleanName,
    email: cleanEmail,
    subject: cleanSubject,
    message: cleanMessage,
    timestamp: new Date().toISOString(),
    isRead: false,
    status: 'unread',
    ip: clientIp,
  };

  try {
    await persistCollectionItem('messages', newMsg.id, newMsg);
    store.messages.unshift(newMsg);
    if (store.messages.length > 200) {
      const removed = store.messages.slice(200);
      store.messages = store.messages.slice(0, 200);
      for (const old of removed) {
        await removeCollectionItem('messages', old.id).catch(() => {});
      }
    }

    // Attempt real email delivery via Resend (free tier, server-side only)
    const emailResult = await sendContactNotificationEmail({
      id: newMsg.id,
      name: newMsg.name,
      email: newMsg.email,
      subject: newMsg.subject,
      message: newMsg.message,
      timestamp: newMsg.timestamp,
    });

    newMsg.emailDeliveryStatus = emailResult.status;
    if (emailResult.provider) {
      newMsg.emailProvider = emailResult.provider;
    }
    if (emailResult.error) {
      newMsg.emailError = emailResult.error;
    }
    await persistCollectionItem('messages', newMsg.id, newMsg);
    saveStore(store);

    const unreadCount = store.messages.filter((m) => !m.isRead).length;
    broadcastAdminMessageEvent({
      type: 'new_message',
      unreadCount,
      totalCount: store.messages.length,
      message: sanitizeAdminMessage(newMsg),
    });

    const feedback =
      emailResult.status === 'sent'
        ? `Thank you, ${cleanName}! Your message has been delivered to mayurhr57@gmail.com and saved in Mayur's inbox.`
        : emailResult.status === 'failed'
        ? `Your message was saved in Mayur's Admin inbox, but email delivery failed right now. Please try emailing mayurhr57@gmail.com directly.`
        : `Your message was saved in Mayur's Admin inbox, but email delivery is not yet configured on the server. You can email mayurhr57@gmail.com directly below.`;

    res.json({
      success: true,
      saved: true,
      emailSent: emailResult.status === 'sent',
      emailStatus: emailResult.status,
      emailProvider: emailResult.provider || null,
      message: feedback,
      id: newMsg.id,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to save your message.' });
  }
});

/**
 * POST /api/mayu-ai/chat
 * Handles conversational inquiries with MAYU AI using Google Gemini Interactions API (gemini-helium)
 */
app.post('/api/mayu-ai/chat', async (req, res) => {
  const { message, history, mode } = req.body || {};
  const clientIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0].trim() ||
    req.socket.remoteAddress ||
    'unknown';

  const cleanMessage = String(message || '').trim();
  if (!cleanMessage) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }

  if (cleanMessage.length > 1000) {
    res.status(400).json({ error: 'Message is too long (maximum 1000 characters).' });
    return;
  }

  // Rate limit: max 30 chat messages per minute per IP
  const now = Date.now();
  const rl = chatRateLimits.get(clientIp);
  if (rl) {
    if (now - rl.first < 60 * 1000) {
      if (rl.count >= 30) {
        res.status(429).json({
          error: 'Slow down a bit! MAYU AI needs a quick breather. Please try again in a few seconds.',
        });
        return;
      }
      rl.count += 1;
    } else {
      chatRateLimits.set(clientIp, { count: 1, first: now });
    }
  } else {
    chatRateLimits.set(clientIp, { count: 1, first: now });
  }

  try {
    const result = await handleMayuAiChat(cleanMessage, Array.isArray(history) ? history : [], mode);
    res.json({
      success: true,
      reply: result.reply,
      usedModel: result.usedModel,
    });
  } catch (err: any) {
    if (err instanceof MayuAiError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    console.error('[MAYU AI Error]:', err);
    res.status(500).json({
      error: 'MAYU AI encountered an unexpected error. Please try again in a moment.',
    });
  }
});

// ==========================================
// Protected Admin Management Endpoints
// Enforces server-side authorization on all operations
// ==========================================

/**
 * GET /api/admin/stats
 */
app.get('/api/admin/stats', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const totalProjects = store.projects.length;
  const publishedProjects = store.projects.filter((p) => p.status === 'published').length;
  const totalCertificates = store.certificates.length;
  const publishedCertificates = store.certificates.filter((c) => c.status === 'published').length;
  const achievements = store.certificates.filter((c) => c.viewAchievement === true).length;
  const totalQualifications = store.qualifications.length;
  const publishedQualifications = store.qualifications.filter((q) => q.status === 'published' || !q.status).length;
  const totalSkillCategories = store.skillCategories.length;
  const totalSkills = store.skillCategories.reduce((acc, cat) => acc + (cat.skills?.length || 0), 0);
  const totalSocialLinks = store.socialLinks.length;
  const activeSocialLinks = store.socialLinks.filter((l) => l.isActive !== false).length;

  const totalDrafts =
    (totalProjects - publishedProjects) +
    (totalCertificates - publishedCertificates) +
    (totalQualifications - publishedQualifications);

  const totalMessages = (store.messages || []).length;
  const unreadMessages = (store.messages || []).filter((m) => !m.isRead).length;

  res.json({
    totalProjects,
    publishedProjects,
    totalCertificates,
    publishedCertificates,
    achievements,
    totalQualifications,
    publishedQualifications,
    totalSkillCategories,
    totalSkills,
    totalSocialLinks,
    activeSocialLinks,
    totalDrafts,
    totalMessages,
    unreadMessages,
    lastUpdated: store.lastUpdated,
  });
});

// ==========================================
// Cloudinary Server-Side Signing & Management
// ==========================================

// Cloudinary integration completely removed — portfolio media uses public Google Drive sharing links only.

/**
 * Projects CRUD (Protected)
 */
app.get('/api/admin/projects', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const sorted = [...store.projects].sort((a, b) => a.order - b.order);
  res.json(sorted);
});

app.post('/api/admin/projects', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<ProjectItem>;
    const store = loadStore();

    const id = item.id || `proj_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const index = store.projects.findIndex((p) => p.id === id);

    const existing = index >= 0 ? store.projects[index] : undefined;
    const nextImage = item.image || '';
    const keepExistingMedia = Boolean(nextImage && existing?.image === nextImage && !item.publicId);

    const updatedItem: ProjectItem = {
      id,
      title: item.title || 'Untitled Project',
      description: item.description || '',
      cardDescription: item.cardDescription ?? existing?.cardDescription,
      image: nextImage,
      storagePath:
        item.storagePath ||
        (keepExistingMedia ? existing?.storagePath : undefined),
      category: item.category || 'web',
      tech: Array.isArray(item.tech) ? item.tech : [],
      cardTech: Array.isArray(item.cardTech) ? item.cardTech : existing?.cardTech,
      features: Array.isArray(item.features) ? item.features : existing?.features,
      github: item.github ?? '',
      demo: item.demo ?? '',
      videoDemo: item.videoDemo ?? '',
      ...(Array.isArray(item.links)
        ? { links: sanitizeCustomLinks(item.links) }
        : existing?.links
        ? { links: existing.links }
        : {}),
      featured: Boolean(item.featured),
      status: item.status === 'draft' ? 'draft' : 'published',
      order: typeof item.order === 'number' ? item.order : store.projects.length + 1,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('projects', id, updatedItem);

    if (index >= 0) {
      store.projects[index] = updatedItem;
    } else {
      store.projects.push(updatedItem);
    }

    saveStore(store);
    res.json({ success: true, project: updatedItem, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Projects] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist project.' });
  }
});

app.delete('/api/admin/projects/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    await removeCollectionItem('projects', id);
    store.projects = store.projects.filter((p) => p.id !== id);
    saveStore(store);
    res.json({ success: true, id });
  } catch (err: any) {
    console.error('[Projects] Delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete project.' });
  }
});

/**
 * Certificates CRUD (Protected)
 */
app.get('/api/admin/certificates', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const sorted = [...store.certificates].sort((a, b) => a.order - b.order);
  res.json(sorted);
});

app.post('/api/admin/certificates', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<CertificateItem>;
    const store = loadStore();

    const id = item.id || `cert_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const index = store.certificates.findIndex((c) => c.id === id);

    const existingCert = index >= 0 ? store.certificates[index] : undefined;
    const nextLink = item.driveLink || '';
    const keepExistingMedia = Boolean(
      nextLink && existingCert?.driveLink === nextLink && !item.publicId
    );

    const updatedItem: CertificateItem = {
      id,
      title: item.title || 'Untitled Certificate',
      issuer: item.issuer || 'Unknown Issuer',
      year: String(item.year || ''),
      category: item.category || 'Activity',
      featured: Boolean(item.featured),
      viewAchievement: Boolean(item.viewAchievement),
      driveLink: nextLink,
      ...(item.thumbnailUrl !== undefined
        ? item.thumbnailUrl
          ? { thumbnailUrl: item.thumbnailUrl }
          : {}
        : keepExistingMedia && existingCert?.thumbnailUrl
        ? { thumbnailUrl: existingCert.thumbnailUrl }
        : {}),
      storagePath:
        item.storagePath ||
        (keepExistingMedia ? existingCert?.storagePath : undefined),
      github: item.github ?? '',
      presentation: item.presentation ?? '',
      offerLetter: item.offerLetter ?? '',
      demoVideo: item.demoVideo ?? '',
      ...(Array.isArray(item.links)
        ? { links: sanitizeCustomLinks(item.links) }
        : existingCert?.links
        ? { links: existingCert.links }
        : {}),
      achievement: item.achievement || null,
      ...(item.publication !== undefined
        ? item.publication
          ? { publication: item.publication }
          : {}
        : existingCert?.publication
        ? { publication: existingCert.publication }
        : {}),
      status: item.status === 'draft' ? 'draft' : 'published',
      order: typeof item.order === 'number' ? item.order : store.certificates.length + 1,
      createdAt: existingCert?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('certificates', id, updatedItem);

    if (index >= 0) {
      store.certificates[index] = updatedItem;
    } else {
      store.certificates.push(updatedItem);
    }

    saveStore(store);
    res.json({ success: true, certificate: updatedItem, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Certificates] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist certificate.' });
  }
});

app.delete('/api/admin/certificates/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    await removeCollectionItem('certificates', id);
    store.certificates = store.certificates.filter((c) => c.id !== id);
    saveStore(store);
    res.json({ success: true, id });
  } catch (err: any) {
    console.error('[Certificates] Delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete certificate.' });
  }
});

/**
 * Qualifications CRUD (Protected)
 */
app.get('/api/admin/qualifications', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const sorted = [...store.qualifications].sort((a, b) => a.order - b.order);
  res.json(sorted);
});

app.post('/api/admin/qualifications', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<QualificationItem>;
    const store = loadStore();

    if (!item.degree?.trim() || !item.institution?.trim() || !item.startYear?.trim() || !item.endYear?.trim()) {
      res.status(400).json({ error: 'Degree, institution, start year, and end year are required fields.' });
      return;
    }

    const id = item.id || `qual_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const index = store.qualifications.findIndex((q) => q.id === id);

    const existingItem = index >= 0 ? store.qualifications[index] : undefined;
    const resolvedMobileOrder =
      typeof item.mobileOrder === 'number' && Number.isFinite(item.mobileOrder)
        ? item.mobileOrder
        : typeof existingItem?.mobileOrder === 'number'
        ? existingItem.mobileOrder
        : store.qualifications.length + 1;

    const updatedItem: QualificationItem = {
      id,
      degree: item.degree.trim(),
      institution: item.institution.trim(),
      specialization: item.specialization?.trim() || '',
      startYear: item.startYear.trim(),
      endYear: item.endYear.trim(),
      grade: item.grade?.trim() || '',
      location: item.location?.trim() || '',
      description: item.description?.trim() || '',
      order: typeof item.order === 'number' && Number.isFinite(item.order) ? item.order : existingItem?.order ?? store.qualifications.length + 1,
      mobileOrder: resolvedMobileOrder,
      status: item.status === 'draft' ? 'draft' : 'published',
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('qualifications', id, updatedItem);

    if (index >= 0) {
      store.qualifications[index] = updatedItem;
    } else {
      store.qualifications.push(updatedItem);
    }

    saveStore(store);
    res.json({ success: true, qualification: updatedItem, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Qualifications] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist qualification.' });
  }
});

app.post('/api/admin/qualifications/reorder', requireAdminAuth, async (req, res) => {
  try {
    const mode = req.body?.mode === 'mobile' ? 'mobile' : req.body?.mode === 'desktop' ? 'desktop' : null;
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map((id: unknown) => String(id)).filter(Boolean)
      : null;

    if (!mode || !orderedIds || orderedIds.length === 0) {
      res.status(400).json({ error: 'Valid mode ("desktop" or "mobile") and non-empty orderedIds array are required.' });
      return;
    }

    const store = loadStore();
    const nowIso = new Date().toISOString();
    const updatedItems: QualificationItem[] = [];

    orderedIds.forEach((id: string, idx: number) => {
      const target = store.qualifications.find((q) => q.id === id);
      if (!target) return;
      if (mode === 'mobile') {
        target.mobileOrder = idx + 1;
      } else {
        target.order = idx + 1;
      }
      target.updatedAt = nowIso;
      updatedItems.push(target);
    });

    await Promise.all(updatedItems.map((q) => persistCollectionItem('qualifications', q.id, q)));
    saveStore(store);

    const sorted = [...store.qualifications].sort((a, b) =>
      mode === 'mobile'
        ? (a.mobileOrder ?? a.order ?? 999) - (b.mobileOrder ?? b.order ?? 999)
        : (a.order ?? 999) - (b.order ?? 999)
    );
    res.json({ success: true, mode, qualifications: sorted, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Qualifications] Reorder error:', err);
    res.status(500).json({ error: err?.message || 'Failed to reorder qualifications.' });
  }
});

app.delete('/api/admin/qualifications/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    await removeCollectionItem('qualifications', id);
    store.qualifications = store.qualifications.filter((q) => q.id !== id);
    saveStore(store);
    res.json({ success: true, id });
  } catch (err: any) {
    console.error('[Qualifications] Delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete qualification.' });
  }
});

/**
 * Skills Management (Protected)
 */
app.get('/api/admin/skills', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const sorted = [...store.skillCategories].sort((a, b) => a.order - b.order);
  res.json(sorted);
});

app.post('/api/admin/skills', requireAdminAuth, async (req, res) => {
  try {
    const { categories } = req.body;
    if (!Array.isArray(categories)) {
      res.status(400).json({ error: 'Categories must be an array.' });
      return;
    }
    const nowIso = new Date().toISOString();
    const stamped = categories.map((cat: SkillCategoryItem) => ({
      ...cat,
      updatedAt: nowIso,
    }));
    await replaceSkillCategoriesInStore(stamped);
    res.json({ success: true, categories: stamped });
  } catch (err: any) {
    console.error('[Skills] Replace error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist skill categories.' });
  }
});

app.post('/api/admin/skill-category', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<SkillCategoryItem>;
    const store = loadStore();

    if (!item.name?.trim()) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }

    const id = item.id || `cat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const index = store.skillCategories.findIndex((c) => c.id === id);

    const updatedItem: SkillCategoryItem = {
      id,
      name: item.name.trim(),
      icon: item.icon?.trim() || 'fas fa-code',
      order: typeof item.order === 'number' ? item.order : store.skillCategories.length + 1,
      skills: Array.isArray(item.skills) ? item.skills : [],
      status: item.status === 'draft' ? 'draft' : 'published',
      updatedAt: new Date().toISOString(),
    };

    if (index >= 0 && !item.skills && store.skillCategories[index].skills) {
      updatedItem.skills = store.skillCategories[index].skills;
    }

    await persistCollectionItem('skills', id, updatedItem);

    if (index >= 0) {
      store.skillCategories[index] = updatedItem;
    } else {
      store.skillCategories.push(updatedItem);
    }

    saveStore(store);
    res.json({ success: true, category: updatedItem, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Skills] Save category error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist skill category.' });
  }
});

app.delete('/api/admin/skill-category/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    await removeCollectionItem('skills', id);
    store.skillCategories = store.skillCategories.filter((c) => c.id !== id);
    saveStore(store);
    res.json({ success: true, id });
  } catch (err: any) {
    console.error('[Skills] Delete category error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete skill category.' });
  }
});

app.post('/api/admin/skill', requireAdminAuth, async (req, res) => {
  try {
    const { categoryId, skill } = req.body as { categoryId: string; skill: Partial<SkillItem> };
    const store = loadStore();

    if (!categoryId || !skill?.name?.trim()) {
      res.status(400).json({ error: 'Category ID and skill name are required.' });
      return;
    }

    const categoryIndex = store.skillCategories.findIndex((c) => c.id === categoryId);
    if (categoryIndex < 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    const existingCat = store.skillCategories[categoryIndex];
    const nextSkills = [...(existingCat.skills || [])];
    const skillId = skill.id || `sk_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const existingSkillIndex = nextSkills.findIndex((s) => s.id === skillId);

    const updatedSkill: SkillItem = {
      id: skillId,
      name: skill.name.trim(),
      icon: skill.icon?.trim() || 'fas fa-check-circle',
      order: typeof skill.order === 'number' ? skill.order : nextSkills.length + 1,
    };

    if (existingSkillIndex >= 0) {
      nextSkills[existingSkillIndex] = updatedSkill;
    } else {
      nextSkills.push(updatedSkill);
    }

    const updatedCategory: SkillCategoryItem = {
      ...existingCat,
      skills: nextSkills,
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('skills', categoryId, updatedCategory);
    store.skillCategories[categoryIndex] = updatedCategory;

    saveStore(store);
    res.json({ success: true, skill: updatedSkill, category: updatedCategory, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Skills] Save skill error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist skill.' });
  }
});

app.delete('/api/admin/skill', requireAdminAuth, async (req, res) => {
  try {
    const { categoryId, skillId } = req.body as { categoryId: string; skillId: string };
    const store = loadStore();

    const categoryIndex = store.skillCategories.findIndex((c) => c.id === categoryId);
    if (categoryIndex < 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    const existingCat = store.skillCategories[categoryIndex];
    const updatedCategory: SkillCategoryItem = {
      ...existingCat,
      skills: (existingCat.skills || []).filter((s) => s.id !== skillId),
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('skills', categoryId, updatedCategory);
    store.skillCategories[categoryIndex] = updatedCategory;

    saveStore(store);
    res.json({ success: true, skillId });
  } catch (err: any) {
    console.error('[Skills] Delete skill error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete skill.' });
  }
});

/**
 * Connect With Me / Social Links CRUD (Protected)
 */
app.get('/api/admin/social-links', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const sorted = [...store.socialLinks].sort((a, b) => a.order - b.order);
  res.json(sorted);
});

app.post('/api/admin/social-links', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<SocialLinkItem>;
    const store = loadStore();

    if (!item.platform?.trim() || !item.url?.trim() || !item.icon?.trim()) {
      res.status(400).json({ error: 'Platform name, URL/Contact value, and icon are required.' });
      return;
    }

    const id = item.id || `social_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const index = store.socialLinks.findIndex((l) => l.id === id);

    const updatedItem: SocialLinkItem = {
      id,
      platform: item.platform.trim(),
      url: item.url.trim(),
      icon: item.icon.trim(),
      title: item.title?.trim() || item.platform.trim(),
      order: typeof item.order === 'number' ? item.order : store.socialLinks.length + 1,
      isActive: item.isActive !== false,
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('socialLinks', id, updatedItem);

    if (index >= 0) {
      store.socialLinks[index] = updatedItem;
    } else {
      store.socialLinks.push(updatedItem);
    }

    saveStore(store);
    res.json({ success: true, link: updatedItem, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[SocialLinks] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist social link.' });
  }
});

app.delete('/api/admin/social-links/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    await removeCollectionItem('socialLinks', id);
    store.socialLinks = store.socialLinks.filter((l) => l.id !== id);
    saveStore(store);
    res.json({ success: true, id });
  } catch (err: any) {
    console.error('[SocialLinks] Delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete social link.' });
  }
});

/**
 * Experiences CRUD (Protected)
 */
app.get('/api/admin/experiences', requireAdminAuth, (req, res) => {
  const store = loadStore();
  const sorted = [...(store.experiences || [])].sort((a, b) => (a.order || 999) - (b.order || 999));
  res.json(sorted);
});

app.post('/api/admin/experiences', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<ExperienceItem>;
    const store = loadStore();
    if (!Array.isArray(store.experiences)) store.experiences = [];

    if (!item.role?.trim() || !item.organization?.trim() || !item.startDate?.trim() || (!item.current && !item.endDate?.trim())) {
      res.status(400).json({ error: 'Role, organization, start date, and end date (unless current) are required.' });
      return;
    }

    const id = item.id || `exp_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const index = store.experiences.findIndex((e) => e.id === id);
    const existing = index >= 0 ? store.experiences[index] : undefined;

    const isCurrent = Boolean(item.current);
    const updatedItem: ExperienceItem = {
      id,
      role: item.role.trim(),
      organization: item.organization.trim(),
      type: item.type?.trim() || '',
      location: item.location?.trim() || '',
      startDate: item.startDate.trim(),
      endDate: isCurrent ? 'Present' : (item.endDate?.trim() || ''),
      current: isCurrent,
      description: item.description?.trim() || '',
      highlights: Array.isArray(item.highlights)
        ? item.highlights.map((h) => String(h).trim()).filter(Boolean)
        : existing?.highlights || [],
      technologies: Array.isArray(item.technologies)
        ? item.technologies.map((t) => String(t).trim()).filter(Boolean)
        : existing?.technologies || [],
      order: typeof item.order === 'number' ? item.order : store.experiences.length + 1,
      status: item.status === 'draft' ? 'draft' : 'published',
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await persistCollectionItem('experiences', id, updatedItem);

    if (index >= 0) {
      store.experiences[index] = updatedItem;
    } else {
      store.experiences.push(updatedItem);
    }

    saveStore(store);
    res.json({ success: true, experience: updatedItem, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Experiences] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist experience.' });
  }
});

app.delete('/api/admin/experiences/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    await removeCollectionItem('experiences', id);
    store.experiences = (store.experiences || []).filter((e) => e.id !== id);
    saveStore(store);
    res.json({ success: true, id });
  } catch (err: any) {
    console.error('[Experiences] Delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete experience.' });
  }
});

/**
 * Portfolio Site Settings (Protected)
 */
app.get('/api/admin/settings', requireAdminAuth, (req, res) => {
  const store = loadStore();
  res.json(store.siteSettings || DEFAULT_SITE_SETTINGS);
});

app.post('/api/admin/settings', requireAdminAuth, async (req, res) => {
  try {
    const body = (req.body || {}) as Partial<SiteSettings>;
    const store = loadStore();
    const prev = store.siteSettings || DEFAULT_SITE_SETTINGS;
    const nextSettings: SiteSettings = {
      id: 'main',
      siteTitle: typeof body.siteTitle === 'string' ? body.siteTitle.trim().slice(0, 120) : prev.siteTitle,
      showAbout: typeof body.showAbout === 'boolean' ? body.showAbout : prev.showAbout,
      showEducation: typeof body.showEducation === 'boolean' ? body.showEducation : prev.showEducation,
      showSkills: typeof body.showSkills === 'boolean' ? body.showSkills : prev.showSkills,
      showExperience: typeof body.showExperience === 'boolean' ? body.showExperience : prev.showExperience,
      showCertificates: typeof body.showCertificates === 'boolean' ? body.showCertificates : prev.showCertificates,
      showProjects: typeof body.showProjects === 'boolean' ? body.showProjects : prev.showProjects,
      showContact: typeof body.showContact === 'boolean' ? body.showContact : prev.showContact,
      showAiAssistant: typeof body.showAiAssistant === 'boolean' ? body.showAiAssistant : prev.showAiAssistant,
      updatedAt: new Date().toISOString(),
    };
    await persistSiteSettingsInStore(nextSettings);
    res.json({ success: true, settings: nextSettings, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Settings] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist site settings.' });
  }
});

/**
 * Profile Management (Protected)
 */
app.get('/api/admin/profile', requireAdminAuth, (req, res) => {
  const store = loadStore();
  res.json(store.profile);
});

app.post('/api/admin/profile', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<ProfileData>;
    const store = loadStore();
    const prev = store.profile;
    const nextUrl = item.profileImageUrl ?? prev.profileImageUrl;
    const imageChanged = Boolean(item.profileImageUrl && item.profileImageUrl !== prev.profileImageUrl);

    const updatedProfile: ProfileData = {
      ...prev,
      ...item,
      id: 'main',
      profileImageUrl: nextUrl,
      profileImagePublicId:
        item.profileImagePublicId ||
        (imageChanged ? undefined : prev.profileImagePublicId),
      profileImageResourceType:
        item.profileImageResourceType ||
        (item.profileImagePublicId
          ? 'image'
          : imageChanged
          ? undefined
          : prev.profileImageResourceType),
      profileImageStoragePath:
        item.profileImageStoragePath ||
        item.profileImagePublicId ||
        (imageChanged ? undefined : prev.profileImageStoragePath),
      updatedAt: new Date().toISOString(),
    };

    await persistProfileInStore(updatedProfile);
    res.json({ success: true, profile: updatedProfile, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Profile] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist profile.' });
  }
});

/**
 * Resume Management (Protected)
 * Automatically preserves previous resume records in history unless explicitly replaced/deleted.
 */
app.get('/api/admin/resume', requireAdminAuth, (req, res) => {
  const store = loadStore();
  res.json(store.resume);
});

app.post('/api/admin/resume', requireAdminAuth, async (req, res) => {
  try {
    const item = req.body as Partial<ResumeData>;
    const store = loadStore();
    const prev = store.resume;

    let nextHistory: ResumeHistoryEntry[] = Array.isArray(item.history)
      ? item.history
      : Array.isArray(prev.history)
      ? [...prev.history]
      : [];

    const urlChanged =
      Boolean(item.resumePdfUrl && prev.resumePdfUrl && item.resumePdfUrl !== prev.resumePdfUrl);

    if (urlChanged && !Array.isArray(item.history)) {
      const alreadySaved = nextHistory.some((h) => h.resumePdfUrl === prev.resumePdfUrl);
      if (!alreadySaved) {
        const source: ResumeHistoryEntry['source'] = prev.resumePdfUrl.includes('drive.google.com')
          ? 'drive'
          : 'url';
        nextHistory = [
          {
            id: `res_hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
            fileName:
              prev.fileName ||
              (source === 'drive' ? 'Previous Resume (Google Drive)' : 'Previous Resume PDF'),
            resumePdfUrl: prev.resumePdfUrl,
            downloadUrl: prev.downloadUrl || prev.resumePdfUrl,
            source,
            savedAt: prev.updatedAt || new Date().toISOString(),
          },
          ...nextHistory,
        ].slice(0, 20);
      }
    }

    const updatedResume: ResumeData = {
      ...prev,
      ...item,
      id: 'main',
      history: nextHistory,
      updatedAt: new Date().toISOString(),
    };

    await persistResumeInStore(updatedResume);
    res.json({ success: true, resume: updatedResume, persistedTo: getStorageStatus().mode });
  } catch (err: any) {
    console.error('[Resume] Save error:', err);
    res.status(500).json({ error: err?.message || 'Failed to persist resume.' });
  }
});

// Device media upload endpoints removed — use public Google Drive sharing links only.

/**
 * Backup Export (Protected)
 */
app.get('/api/admin/backup', requireAdminAuth, (req, res) => {
  const store = loadStore();
  res.setHeader('Content-Disposition', `attachment; filename="portfolio-backup-${Date.now()}.json"`);
  res.setHeader('Content-Type', 'application/json');
  res.json(store);
});

/**
 * Data Reset / Reseed (Protected)
 */
app.post('/api/admin/seed', requireAdminAuth, async (req, res) => {
  try {
    const force = Boolean(req.body?.force);
    const store = await seedPortfolioStoreToFirestore(force);
    const status = getStorageStatus();
    res.json({
      success: true,
      persistenceMode: status.mode,
      projectsCount: store.projects.length,
      certificatesCount: store.certificates.length,
      qualificationsCount: store.qualifications.length,
      skillsCount: store.skillCategories.length,
      socialLinksCount: store.socialLinks.length,
      message:
        status.mode === 'firestore'
          ? 'Cloud Firestore database synchronized successfully.'
          : 'Portfolio data synchronized in local persistence mode.',
    });
  } catch (err: any) {
    console.error('[Seed] Sync error:', err);
    res.status(500).json({ error: err?.message || 'Failed to synchronize portfolio store.' });
  }
});

/**
 * Visitor Contact Messages Inbox & Real-Time Notifications (Protected)
 */
app.get('/api/admin/messages', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const store = loadStore();
  const list = [...(store.messages || [])]
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .map(sanitizeAdminMessage);

  const dayAgoMs = Date.now() - 24 * 60 * 60 * 1000;
  const unreadCount = list.filter((m) => !m.isRead).length;
  const readCount = list.length - unreadCount;
  const recentCount = list.filter((m) => new Date(m.timestamp).getTime() >= dayAgoMs).length;

  res.json({
    messages: list,
    totalCount: list.length,
    unreadCount,
    readCount,
    recentCount,
  });
});

app.get('/api/admin/messages/unread-count', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const store = loadStore();
  const list = store.messages || [];
  const unreadCount = list.filter((m) => !m.isRead).length;
  res.json({
    unreadCount,
    totalCount: list.length,
  });
});

app.get('/api/admin/messages/stream', (req, res) => {
  const token = extractAdminToken(req, true);
  const session = getAdminSession(token);
  if (!session) {
    res.status(401).json({
      error: 'Unauthorized: Administrator authentication required.',
      authenticated: false,
    });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  const store = loadStore();
  const list = store.messages || [];
  const unreadCount = list.filter((m) => !m.isRead).length;

  res.write(
    `data: ${JSON.stringify({
      type: 'init',
      unreadCount,
      totalCount: list.length,
    })}\n\n`
  );

  adminMessageSseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(heartbeat);
      adminMessageSseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    adminMessageSseClients.delete(res);
  });
});

app.patch('/api/admin/messages/:id/read', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const { isRead } = req.body || {};
    const store = loadStore();
    if (!store.messages) store.messages = [];

    const idx = store.messages.findIndex((m) => m.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    const nextRead = typeof isRead === 'boolean' ? isRead : true;
    const updatedMsg: ContactMessage = {
      ...store.messages[idx],
      isRead: nextRead,
      status: nextRead ? 'read' : 'unread',
      readAt: nextRead ? new Date().toISOString() : undefined,
    };

    await persistCollectionItem('messages', id, updatedMsg);
    store.messages[idx] = updatedMsg;
    saveStore(store);

    const unreadCount = store.messages.filter((m) => !m.isRead).length;
    broadcastAdminMessageEvent({
      type: 'messages_updated',
      unreadCount,
      totalCount: store.messages.length,
    });

    res.json({
      success: true,
      message: sanitizeAdminMessage(updatedMsg),
      unreadCount,
      totalCount: store.messages.length,
    });
  } catch (err: any) {
    console.error('[Messages] Update error:', err);
    res.status(500).json({ error: err?.message || 'Failed to update message status.' });
  }
});

app.get('/api/admin/messages/email-status', requireAdminAuth, (_req, res) => {
  const cfg = getContactEmailConfig();
  const maskedTo = cfg.toEmail
    ? cfg.toEmail.replace(/(^[^@]{2})[^@]*(@.*$)/, '$1***$2')
    : null;
  res.json({
    configured: cfg.configured,
    activeProvider: cfg.activeProvider,
    resendConfigured: cfg.resendConfigured,
    usesDefaultOnboardingSender: cfg.usesDefaultOnboardingSender,
    missing: cfg.missing,
    fromConfigured: Boolean(process.env.CONTACT_FROM_EMAIL && !cfg.usesDefaultOnboardingSender),
    toEmailMasked: maskedTo,
    note: cfg.note || null,
  });
});

app.post('/api/admin/messages/:id/retry-email', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    if (!store.messages) store.messages = [];
    const idx = store.messages.findIndex((m) => m.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    const msg = store.messages[idx];
    const emailResult = await sendContactNotificationEmail({
      id: msg.id,
      name: msg.name,
      email: msg.email,
      subject: msg.subject,
      message: msg.message,
      timestamp: msg.timestamp,
    });

    const updatedMsg: ContactMessage = {
      ...msg,
      emailDeliveryStatus: emailResult.status,
      emailProvider: emailResult.provider || msg.emailProvider,
      emailError: emailResult.error || undefined,
    };

    await persistCollectionItem('messages', id, updatedMsg);
    store.messages[idx] = updatedMsg;
    saveStore(store);

    res.json({
      success: true,
      emailSent: emailResult.status === 'sent',
      emailStatus: emailResult.status,
      emailProvider: emailResult.provider || null,
      emailError: emailResult.error || null,
      message: sanitizeAdminMessage(updatedMsg),
    });
  } catch (err: any) {
    console.error('[Messages] Retry email error:', err);
    res.status(500).json({ error: err?.message || 'Failed to retry email delivery.' });
  }
});

app.patch('/api/admin/messages/:id/notified', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    if (!store.messages) store.messages = [];
    const idx = store.messages.findIndex((m) => m.id === id);
    if (idx < 0) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    const updatedMsg: ContactMessage = {
      ...store.messages[idx],
      notifiedAt: store.messages[idx].notifiedAt || new Date().toISOString(),
    };
    await persistCollectionItem('messages', id, updatedMsg);
    store.messages[idx] = updatedMsg;
    saveStore(store);

    res.json({ success: true, id, notifiedAt: updatedMsg.notifiedAt });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to record notification state.' });
  }
});

app.delete('/api/admin/messages/:id', requireAdminAuth, async (req, res) => {
  try {
    const id = String(req.params.id);
    const store = loadStore();
    if (!store.messages) store.messages = [];

    const exists = store.messages.some((m) => m.id === id);
    if (!exists) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }

    await removeCollectionItem('messages', id);
    store.messages = store.messages.filter((m) => m.id !== id);
    saveStore(store);

    const unreadCount = store.messages.filter((m) => !m.isRead).length;
    broadcastAdminMessageEvent({
      type: 'messages_updated',
      unreadCount,
      totalCount: store.messages.length,
    });

    res.json({
      success: true,
      deletedId: id,
      unreadCount,
      totalCount: store.messages.length,
    });
  } catch (err: any) {
    console.error('[Messages] Delete error:', err);
    res.status(500).json({ error: err?.message || 'Failed to delete message.' });
  }
});

// ==========================================
// Admin Analytics System (Protected)
// ==========================================

/**
 * GET /api/admin/analytics/overview
 * Returns verifiable metrics calculated from actual stored events.
 */
app.get('/api/admin/analytics/overview', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const store = loadStore();
  const events = store.analyticsEvents || [];

  const range = String(req.query.range || '7d');
  const customStart = req.query.startDate ? String(req.query.startDate) : undefined;
  const customEnd = req.query.endDate ? String(req.query.endDate) : undefined;
  const includeTest = req.query.includeTest === 'true';

  const eligibleEvents = includeTest ? events : events.filter((e) => e.isTest !== true);

  const { filtered, rangeDesc } = filterEventsByDateRange(
    events,
    range,
    customStart,
    customEnd,
    includeTest
  );

  const metrics = calculateAnalyticsMetrics(filtered, rangeDesc, eligibleEvents);
  res.json({
    metrics,
    totalRawEvents: events.length,
    testEventsCount: events.filter((e) => e.isTest === true).length,
    analyticsResetAt: store.analyticsResetAt || null,
  });
});

/**
 * GET /api/admin/analytics/events
 * Returns recent raw events for transparency and inspection.
 */
app.get('/api/admin/analytics/events', requireAdminAuth, (req, res) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  const store = loadStore();
  let events = [...(store.analyticsEvents || [])];

  const includeTest = req.query.includeTest === 'true';
  if (!includeTest) {
    events = events.filter((e) => e.isTest !== true);
  }

  const type = req.query.type ? String(req.query.type) : undefined;
  if (type) {
    events = events.filter((e) => e.eventType === type);
  }

  // Sort newest first
  events.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
  res.json(events.slice(0, limit));
});

/**
 * POST /api/admin/analytics/test-event
 * Injects a clearly marked test event to verify end-to-end tracking.
 */
app.post('/api/admin/analytics/test-event', requireAdminAuth, async (req, res) => {
  try {
    const { eventType, targetId, targetType } = req.body || {};

    const testEvent: AnalyticsEvent = {
      id: `test_evt_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      eventType: eventType || 'page_view',
      visitorId: 'test_admin_verifier',
      sessionId: `test_session_${Date.now()}`,
      timestamp: new Date().toISOString(),
      targetId: targetId || 'home',
      targetType: targetType || 'test_verification',
      deviceCategory: 'desktop',
      referrer: 'admin_dashboard_test',
      isTest: true,
    };

    await appendAnalyticsEventsToStore([testEvent]);

    res.json({
      success: true,
      message: 'Test event generated successfully for analytics verification.',
      event: testEvent,
    });
  } catch (err: any) {
    console.error('[Analytics] Test event error:', err);
    res.status(500).json({ error: err?.message || 'Failed to store test analytics event.' });
  }
});

/**
 * POST /api/admin/analytics/clear-test-data
 * Removes test events while preserving production analytics.
 */
app.post('/api/admin/analytics/clear-test-data', requireAdminAuth, async (req, res) => {
  try {
    const store = loadStore();
    const testIds = (store.analyticsEvents || [])
      .filter((e) => e.isTest === true)
      .map((e) => e.id);
    await deleteAnalyticsEventsByIds(testIds);

    res.json({
      success: true,
      clearedCount: testIds.length,
      message: `Cleared ${testIds.length} test event(s). Production analytics remain intact.`,
    });
  } catch (err: any) {
    console.error('[Analytics] Clear test events error:', err);
    res.status(500).json({ error: err?.message || 'Failed to clear test analytics events.' });
  }
});

/**
 * POST /api/admin/analytics/reset
 * Permanently resets all stored analytics events to zero while preserving all portfolio content & messages.
 */
app.post('/api/admin/analytics/reset', requireAdminAuth, async (req, res) => {
  try {
    const { confirm } = req.body || {};
    if (confirm !== true) {
      res.status(400).json({
        error: 'Explicit confirmation is required to reset analytics data.',
      });
      return;
    }

    const resetAt = Date.now();
    const clearedCount = await resetAnalyticsEventsInStore(resetAt);

    res.json({
      success: true,
      clearedCount,
      resetAt,
      message: `Analytics reset complete (${clearedCount} historical event(s) cleared). Fresh visitor tracking is active.`,
    });
  } catch (err: any) {
    console.error('[Analytics] Reset error:', err);
    res.status(500).json({ error: err?.message || 'Failed to reset analytics events.' });
  }
});

/**
 * Protected storage & persistence diagnostics endpoint
 */
app.get('/api/admin/storage-status', requireAdminAuth, (req, res) => {
  const storageStatus = getStorageStatus();
  res.json({
    ...storageStatus,
    ephemeralWarning: storageStatus.mode !== 'firestore',
    authConfigured: isAuthConfigured(),
    mediaStorage: 'google-drive-links',
  });
});

/**
 * Health check endpoint
 */
app.get('/api/health', (req, res) => {
  const storageStatus = getStorageStatus();
  res.json({
    status: 'ok',
    time: new Date().toISOString(),
    persistenceMode: storageStatus.mode,
    authConfigured: isAuthConfigured(),
    mediaStorage: 'google-drive-links',
  });
});

// ==========================================
// Vite Dev Server / Static File Serving
// ==========================================

async function startServer() {
  await initStorage();
  await initAuth();

  if (!isProduction) {
    // Development mode: Vite middleware
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });

    app.use(vite.middlewares);
  } else {
    // Production mode: Serve built assets
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath, { index: false }));

    app.use((req, res) => {
      const indexPath = path.resolve(distPath, 'index.html');
      res.sendFile(indexPath);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const status = getStorageStatus();
    console.log(
      `[Portfolio Server] Listening on http://0.0.0.0:${PORT} (${isProduction ? 'production' : 'development'}, persistence: ${status.mode})`
    );
  });
}

startServer().catch((err) => {
  console.error('[Portfolio Server] Failed to start:', err);
  process.exit(1);
});
