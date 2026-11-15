import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { Request, Response, NextFunction } from 'express';
import {
  initFirestoreAdmin,
  isFirestoreAdminReady,
  readFirestoreDoc,
  upsertFirestoreDoc,
} from './firestoreDb.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../../data');
const AUTH_FILE = path.resolve(DATA_DIR, 'admin-auth.json');
const SESSION_SECRET_FILE = path.resolve(DATA_DIR, '.session-secret');

interface PersistedAdminCredentials {
  username: string;
  passwordHash: string;
  updatedAt: string;
  tokenValidAfter: number;
  envFingerprint?: string;
  migrationKey?: string;
  sessionSecret?: string;
  revokedTokens?: Record<string, number>;
}

const ADMIN_CREDENTIALS_MIGRATION_KEY = 'admin_creds_mayurhr_v1_2026_11_15';
const DEFAULT_ADMIN_USERNAME = 'mayurhr';
const DEFAULT_ADMIN_PASSWORD_HASH =
  '$2b$12$8DO99gCvDe9eL9G.FAZbRO8JXZN4PlmCTGqiJ6SLJg.T6tqN/0.MW';

const RESERVED_USERNAMES = new Set([
  'root',
  'system',
  'superuser',
  'administrator',
  'anonymous',
  'guest',
  'null',
  'undefined',
  'support',
  'security',
  'postmaster',
  'webmaster',
]);

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,64}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidAdminIdentifier(value: string): boolean {
  if (!value || value.length > 160) return false;
  return EMAIL_PATTERN.test(value) || USERNAME_PATTERN.test(value);
}

function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf-8').digest('hex');
}

function constantTimeStringMatch(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a, 'utf-8').digest();
  const hashB = crypto.createHash('sha256').update(b, 'utf-8').digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function getEnvCredentialSpec(): {
  configured: boolean;
  username: string;
  passwordHash: string;
  plainPassword: string;
  fingerprint: string;
} {
  const username = (process.env.ADMIN_EMAIL || process.env.ADMIN_USERNAME || '').trim();
  const passwordHash = (process.env.ADMIN_PASSWORD_HASH || '').trim();
  const plainPassword = process.env.ADMIN_PASSWORD || '';

  const hasValidHash = passwordHash.startsWith('$2');
  const hasSecret = hasValidHash || plainPassword.length > 0;

  if (!username || !hasSecret) {
    return {
      configured: false,
      username: '',
      passwordHash: '',
      plainPassword: '',
      fingerprint: '',
    };
  }

  const fingerprint = sha256Hex(`${username.toLowerCase()}|${hasValidHash ? passwordHash : plainPassword}`);
  return {
    configured: true,
    username,
    passwordHash: hasValidHash ? passwordHash : '',
    plainPassword,
    fingerprint,
  };
}

let cachedCreds: PersistedAdminCredentials | null = null;
let cachedSessionSecret: string | null = null;
let authInitialized = false;

function readLocalAuthFile(): PersistedAdminCredentials | null {
  try {
    if (fs.existsSync(AUTH_FILE)) {
      const raw = fs.readFileSync(AUTH_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<PersistedAdminCredentials>;
      if (
        typeof parsed.username === 'string' &&
        parsed.username.trim().length > 0 &&
        typeof parsed.passwordHash === 'string' &&
        parsed.passwordHash.startsWith('$2')
      ) {
        return {
          username: parsed.username.trim(),
          passwordHash: parsed.passwordHash,
          updatedAt: parsed.updatedAt || new Date().toISOString(),
          tokenValidAfter:
            typeof parsed.tokenValidAfter === 'number' ? parsed.tokenValidAfter : 0,
          ...(parsed.envFingerprint ? { envFingerprint: parsed.envFingerprint } : {}),
          ...(parsed.migrationKey ? { migrationKey: parsed.migrationKey } : {}),
          ...(parsed.sessionSecret ? { sessionSecret: parsed.sessionSecret } : {}),
          revokedTokens:
            parsed.revokedTokens && typeof parsed.revokedTokens === 'object'
              ? parsed.revokedTokens
              : {},
        };
      }
    }
  } catch (err) {
    console.warn('[AdminAuth] Failed reading local auth file:', err);
  }
  return null;
}

function writeLocalAuthFile(creds: PersistedAdminCredentials): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AUTH_FILE, JSON.stringify(creds, null, 2), {
      encoding: 'utf-8',
      mode: 0o600,
    });
  } catch (err) {
    console.warn('[AdminAuth] Non-fatal local auth write failure:', err);
  }
}

async function saveAdminCredentials(creds: PersistedAdminCredentials): Promise<void> {
  // Prune expired revoked tokens before saving
  const now = Date.now();
  const prunedRevoked: Record<string, number> = {};
  if (creds.revokedTokens) {
    for (const [jti, exp] of Object.entries(creds.revokedTokens)) {
      if (typeof exp === 'number' && exp > now) {
        prunedRevoked[jti] = exp;
      }
    }
  }
  const cleanCreds: PersistedAdminCredentials = {
    ...creds,
    revokedTokens: prunedRevoked,
  };

  if (isFirestoreAdminReady()) {
    await upsertFirestoreDoc('system_config', 'admin_auth', cleanCreds);
  }
  cachedCreds = cleanCreds;
  writeLocalAuthFile(cleanCreds);
}

function isValidSessionSecret(value?: string): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  if (trimmed.length < 32) return false;
  if (/your_random|placeholder|change_me|example/i.test(trimmed)) return false;
  return true;
}

function resolveSessionSecretSync(persistedSecret?: string): string {
  const envSecret = (process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16 && !/your_random|placeholder|change_me|example/i.test(envSecret)) {
    cachedSessionSecret = envSecret;
    return envSecret;
  }

  if (cachedSessionSecret && isValidSessionSecret(cachedSessionSecret)) {
    return cachedSessionSecret;
  }

  if (isValidSessionSecret(persistedSecret)) {
    cachedSessionSecret = persistedSecret.trim();
    return cachedSessionSecret;
  }

  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const diskSecret = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
      if (isValidSessionSecret(diskSecret)) {
        cachedSessionSecret = diskSecret;
        return diskSecret;
      }
    }
  } catch {
    // ignore
  }

  const generated = crypto.randomBytes(32).toString('hex');
  cachedSessionSecret = generated;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
  } catch {
    // ignore
  }
  if (process.env.NODE_ENV === 'production') {
    console.warn(
      '[AdminAuth] SESSION_SECRET env var is not set; using persisted server-generated signing secret.'
    );
  }
  return generated;
}

export async function initAuth(): Promise<void> {
  if (authInitialized && cachedCreds) return;

  initFirestoreAdmin();

  let persisted: PersistedAdminCredentials | null = null;
  if (isFirestoreAdminReady()) {
    try {
      const fsDoc = await readFirestoreDoc<Partial<PersistedAdminCredentials>>(
        'system_config',
        'admin_auth'
      );
      if (
        fsDoc &&
        typeof fsDoc.username === 'string' &&
        fsDoc.username.trim().length > 0 &&
        typeof fsDoc.passwordHash === 'string' &&
        fsDoc.passwordHash.startsWith('$2')
      ) {
        persisted = {
          username: fsDoc.username.trim(),
          passwordHash: fsDoc.passwordHash,
          updatedAt: fsDoc.updatedAt || new Date().toISOString(),
          tokenValidAfter: typeof fsDoc.tokenValidAfter === 'number' ? fsDoc.tokenValidAfter : 0,
          ...(fsDoc.envFingerprint ? { envFingerprint: fsDoc.envFingerprint } : {}),
          ...(fsDoc.migrationKey ? { migrationKey: fsDoc.migrationKey } : {}),
          ...(fsDoc.sessionSecret ? { sessionSecret: fsDoc.sessionSecret } : {}),
          revokedTokens:
            fsDoc.revokedTokens && typeof fsDoc.revokedTokens === 'object'
              ? fsDoc.revokedTokens
              : {},
        };
      }
    } catch (err) {
      console.warn('[AdminAuth] Failed reading admin_auth from Firestore:', err);
    }
  }

  if (!persisted) {
    persisted = readLocalAuthFile();
  }

  const envSpec = getEnvCredentialSpec();
  const sessionSecret = resolveSessionSecretSync(persisted?.sessionSecret);

  if (envSpec.configured) {
    if (!persisted || persisted.envFingerprint !== envSpec.fingerprint) {
      const resolvedHash = envSpec.passwordHash || bcrypt.hashSync(envSpec.plainPassword, 12);
      const nextCreds: PersistedAdminCredentials = {
        username: envSpec.username,
        passwordHash: resolvedHash,
        updatedAt: new Date().toISOString(),
        tokenValidAfter: Date.now(),
        envFingerprint: envSpec.fingerprint,
        migrationKey: ADMIN_CREDENTIALS_MIGRATION_KEY,
        sessionSecret,
        revokedTokens: {},
      };
      await saveAdminCredentials(nextCreds);
      authInitialized = true;
      console.log(`[AdminAuth] Configured administrator credentials from environment (${envSpec.username}).`);
      return;
    }
  }

  if (!persisted || persisted.migrationKey !== ADMIN_CREDENTIALS_MIGRATION_KEY) {
    const nextCreds: PersistedAdminCredentials = {
      username: DEFAULT_ADMIN_USERNAME,
      passwordHash: DEFAULT_ADMIN_PASSWORD_HASH,
      updatedAt: new Date().toISOString(),
      tokenValidAfter: Date.now(),
      migrationKey: ADMIN_CREDENTIALS_MIGRATION_KEY,
      sessionSecret,
      revokedTokens: {},
    };
    await saveAdminCredentials(nextCreds);
    authInitialized = true;
    console.log(`[AdminAuth] Configured administrator credentials (${DEFAULT_ADMIN_USERNAME}).`);
    return;
  }

  cachedCreds = {
    ...persisted,
    sessionSecret: isValidSessionSecret(persisted.sessionSecret)
      ? persisted.sessionSecret
      : sessionSecret,
  };
  if (!isValidSessionSecret(persisted.sessionSecret)) {
    await saveAdminCredentials(cachedCreds).catch(() => {});
  }
  authInitialized = true;
}

function getActiveCredentialsSync(): PersistedAdminCredentials | null {
  if (cachedCreds) return cachedCreds;

  const envSpec = getEnvCredentialSpec();
  if (envSpec.configured) {
    const local = readLocalAuthFile();
    if (local && local.envFingerprint === envSpec.fingerprint) {
      cachedCreds = local;
      resolveSessionSecretSync(local.sessionSecret);
      return local;
    }
    const resolvedHash = envSpec.passwordHash || bcrypt.hashSync(envSpec.plainPassword, 12);
    const created: PersistedAdminCredentials = {
      username: envSpec.username,
      passwordHash: resolvedHash,
      updatedAt: new Date().toISOString(),
      tokenValidAfter: Date.now(),
      envFingerprint: envSpec.fingerprint,
      sessionSecret: resolveSessionSecretSync(),
      revokedTokens: {},
    };
    cachedCreds = created;
    writeLocalAuthFile(created);
    return created;
  }

  const local = readLocalAuthFile();
  if (local && local.migrationKey === ADMIN_CREDENTIALS_MIGRATION_KEY) {
    cachedCreds = local;
    resolveSessionSecretSync(local.sessionSecret);
    return local;
  }

  const created: PersistedAdminCredentials = {
    username: DEFAULT_ADMIN_USERNAME,
    passwordHash: DEFAULT_ADMIN_PASSWORD_HASH,
    updatedAt: new Date().toISOString(),
    tokenValidAfter: Date.now(),
    migrationKey: ADMIN_CREDENTIALS_MIGRATION_KEY,
    sessionSecret: resolveSessionSecretSync(local?.sessionSecret),
    revokedTokens: {},
  };
  cachedCreds = created;
  writeLocalAuthFile(created);
  return created;
}

export function isAuthConfigured(): boolean {
  return Boolean(getActiveCredentialsSync());
}

export interface AdminUser {
  username: string;
  role: 'admin';
}

export interface SessionData {
  token: string;
  user: AdminUser;
  createdAt: number;
  expiresAt: number;
  ip: string;
  jti: string;
}

interface SignedTokenPayload {
  u: string;
  r: 'admin';
  iat: number;
  exp: number;
  jti: string;
}

// Rate Limiter Store (key -> { count: number, firstAttempt: number, lockUntil: number })
interface RateLimitRecord {
  count: number;
  firstAttempt: number;
  lockUntil: number;
}
const rateLimits = new Map<string, RateLimitRecord>();

const MAX_FAILED_ATTEMPTS = 5;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const LOCKOUT_DURATION_MS = 15 * 60 * 1000; // 15 minutes lockout
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Dummy hash used strictly for timing equalization when credentials aren't matched/configured
const TIMING_EQUALIZATION_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKxGhu6P0M9v5xXJx5b4y0J4sL8E5c5z5H5K2';

export function checkRateLimit(key: string): { allowed: boolean; message?: string } {
  const now = Date.now();
  const record = rateLimits.get(key);

  if (!record) {
    return { allowed: true };
  }

  if (record.lockUntil > now) {
    const remainingMinutes = Math.ceil((record.lockUntil - now) / 60000);
    return {
      allowed: false,
      message: `Too many failed login attempts. Access is locked for security. Please try again in ${remainingMinutes} minute(s).`,
    };
  }

  if (now - record.firstAttempt > ATTEMPT_WINDOW_MS) {
    rateLimits.delete(key);
    return { allowed: true };
  }

  return { allowed: true };
}

export function recordFailedAttempt(key: string): { locked: boolean; remaining: number } {
  const now = Date.now();
  const record = rateLimits.get(key) || { count: 0, firstAttempt: now, lockUntil: 0 };

  record.count += 1;
  const remaining = Math.max(0, MAX_FAILED_ATTEMPTS - record.count);

  if (record.count >= MAX_FAILED_ATTEMPTS) {
    record.lockUntil = now + LOCKOUT_DURATION_MS;
    rateLimits.set(key, record);
    return { locked: true, remaining: 0 };
  }

  rateLimits.set(key, record);
  return { locked: false, remaining };
}

export function resetRateLimit(key: string): void {
  rateLimits.delete(key);
}

/**
 * Validates admin credentials using constant-time identifier comparison and bcrypt password hash check.
 */
export async function verifyAdminCredentials(
  username: unknown,
  password: unknown
): Promise<{ success: boolean; canonicalUsername?: string; notConfigured?: boolean; error?: string }> {
  if (typeof username !== 'string' || typeof password !== 'string') {
    return { success: false, error: 'Username/email and password are required' };
  }

  const cleanUser = username.trim();
  if (!cleanUser || !password) {
    return { success: false, error: 'Username/email and password cannot be empty' };
  }

  const creds = getActiveCredentialsSync();
  if (!creds) {
    await bcrypt.compare(password, TIMING_EQUALIZATION_HASH).catch(() => {});
    return {
      success: false,
      notConfigured: true,
      error:
        'Administrator credentials are not configured on the server. Set ADMIN_EMAIL and ADMIN_PASSWORD environment variables.',
    };
  }

  const storedUser = creds.username;
  const isEmail = storedUser.includes('@');
  const isUserMatch = isEmail
    ? constantTimeStringMatch(cleanUser.toLowerCase(), storedUser.toLowerCase())
    : constantTimeStringMatch(cleanUser, storedUser);

  if (!isUserMatch) {
    await bcrypt.compare(password, creds.passwordHash).catch(() => {});
    return { success: false, error: 'Invalid username/email or password' };
  }

  const isPasswordMatch = await bcrypt.compare(password, creds.passwordHash);
  if (!isPasswordMatch) {
    return { success: false, error: 'Invalid username/email or password' };
  }

  return { success: true, canonicalUsername: storedUser };
}

function signTokenPayload(payload: SignedTokenPayload): string {
  const secret = resolveSessionSecretSync(cachedCreds?.sessionSecret);
  const body = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifySignedToken(token: string): SignedTokenPayload | null {
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const secret = resolveSessionSecretSync(cachedCreds?.sessionSecret);
  const expectedSig = crypto.createHmac('sha256', secret).update(body).digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf-8');
  const expectedBuf = Buffer.from(expectedSig, 'utf-8');
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as SignedTokenPayload;
    if (
      !parsed ||
      typeof parsed.u !== 'string' ||
      parsed.r !== 'admin' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number' ||
      typeof parsed.jti !== 'string'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Creates a persistent HMAC-signed cryptographic session surviving server restarts.
 */
export function createAdminSession(user: AdminUser, ip: string): SessionData {
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  const jti = crypto.randomBytes(16).toString('hex');
  const token = signTokenPayload({
    u: user.username,
    r: 'admin',
    iat: now,
    exp: expiresAt,
    jti,
  });

  return {
    token,
    user,
    createdAt: now,
    expiresAt,
    ip,
    jti,
  };
}

/**
 * Validates a persistent signed session token against expiry, tokenValidAfter, and revocations.
 */
export function getAdminSession(token?: string): SessionData | null {
  if (!token) return null;
  const payload = verifySignedToken(token);
  if (!payload) return null;

  const now = Date.now();
  if (payload.exp <= now) {
    return null;
  }

  const creds = getActiveCredentialsSync();
  if (!creds) return null;

  if (payload.iat < (creds.tokenValidAfter || 0)) {
    return null;
  }

  if (creds.revokedTokens && creds.revokedTokens[payload.jti]) {
    return null;
  }

  return {
    token,
    user: {
      username: creds.username,
      role: 'admin',
    },
    createdAt: payload.iat,
    expiresAt: payload.exp,
    ip: 'verified',
    jti: payload.jti,
  };
}

/**
 * Revokes a session token so it cannot be reused after logout.
 */
export async function destroyAdminSession(token?: string): Promise<void> {
  if (!token) return;
  const payload = verifySignedToken(token);
  if (!payload) return;

  const creds = getActiveCredentialsSync();
  if (!creds) return;

  const nextCreds: PersistedAdminCredentials = {
    ...creds,
    revokedTokens: {
      ...(creds.revokedTokens || {}),
      [payload.jti]: payload.exp,
    },
  };
  await saveAdminCredentials(nextCreds).catch((err) => {
    console.warn('[AdminAuth] Failed persisting revoked session token:', err);
  });
}

/**
 * Extracts admin token from cookie, Authorization header, or optional query parameter (for SSE).
 */
export function extractAdminToken(req: Request, allowQueryToken = false): string | undefined {
  const cookieToken = (req as any).cookies?.admin_session;
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }

  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  if (allowQueryToken && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }

  return undefined;
}

/**
 * Express middleware to enforce admin authentication on protected endpoints.
 */
export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const token = extractAdminToken(req, false);
  const session = getAdminSession(token);
  if (!session) {
    res.status(401).json({
      error: 'Unauthorized: Administrator authentication required.',
      authenticated: false,
    });
    return;
  }

  (req as any).adminSession = session;
  (req as any).adminToken = token;
  next();
}

/**
 * Returns public-safe metadata for the currently configured admin account.
 */
export function getAdminAccountInfo(): { username: string; updatedAt: string; configured: boolean } {
  const creds = getActiveCredentialsSync();
  return {
    username: creds?.username || '',
    updatedAt: creds?.updatedAt || '',
    configured: Boolean(creds),
  };
}

/**
 * Updates the administrator username/email with format and conflict validation,
 * persists to Firestore/disk, invalidates old sessions, and issues a refreshed session.
 */
export async function updateAdminUsername(
  newUsername: unknown,
  clientIp: string = 'unknown'
): Promise<{ user: AdminUser; token: string; updatedAt: string }> {
  if (typeof newUsername !== 'string') {
    throw new Error('New username or email is required.');
  }

  const cleanUsername = newUsername.trim();
  if (!cleanUsername) {
    throw new Error('Username or email cannot be empty.');
  }

  if (!isValidAdminIdentifier(cleanUsername)) {
    throw new Error(
      'Enter a valid email address or a 3–64 character username using letters, numbers, dots, underscores, or hyphens.'
    );
  }

  if (RESERVED_USERNAMES.has(cleanUsername.toLowerCase())) {
    throw new Error('This identifier is reserved and cannot be used.');
  }

  const creds = getActiveCredentialsSync();
  if (!creds) {
    throw new Error('Administrator credentials are not configured on the server.');
  }

  if (cleanUsername.toLowerCase() === creds.username.toLowerCase()) {
    throw new Error(
      'New username/email matches your current identifier. Please choose a different one.'
    );
  }

  const now = Date.now();
  const updatedAt = new Date(now).toISOString();
  const nextCreds: PersistedAdminCredentials = {
    ...creds,
    username: cleanUsername,
    updatedAt,
    tokenValidAfter: now,
    migrationKey: ADMIN_CREDENTIALS_MIGRATION_KEY,
    revokedTokens: {},
  };

  await saveAdminCredentials(nextCreds);

  const refreshedSession = createAdminSession(
    { username: cleanUsername, role: 'admin' },
    clientIp
  );

  return {
    user: refreshedSession.user,
    token: refreshedSession.token,
    updatedAt,
  };
}

/**
 * Updates the administrator password after verifying current password,
 * enforcing strength & confirmation match, hashing with bcrypt, persisting to Firestore/disk,
 * invalidating prior sessions, and issuing a refreshed session.
 */
export async function updateAdminPassword(
  currentPassword: unknown,
  newPassword: unknown,
  confirmPassword: unknown,
  clientIp: string = 'unknown'
): Promise<{ user: AdminUser; token: string; updatedAt: string }> {
  if (
    typeof currentPassword !== 'string' ||
    typeof newPassword !== 'string' ||
    typeof confirmPassword !== 'string'
  ) {
    throw new Error('Current password, new password, and confirm password are required.');
  }

  if (!currentPassword || !newPassword || !confirmPassword) {
    throw new Error('All password fields are required.');
  }

  const creds = getActiveCredentialsSync();
  if (!creds) {
    throw new Error('Administrator credentials are not configured on the server.');
  }

  const isCurrentValid = await bcrypt.compare(currentPassword, creds.passwordHash);
  if (!isCurrentValid) {
    throw new Error('Current password is incorrect.');
  }

  if (newPassword !== confirmPassword) {
    throw new Error('New password and confirm password do not match.');
  }

  if (newPassword === currentPassword) {
    throw new Error('New password must be different from your current password.');
  }

  if (newPassword.length < 8 || newPassword.length > 128) {
    throw new Error('New password must be between 8 and 128 characters long.');
  }

  if (!/[a-zA-Z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
    throw new Error('New password must include at least one letter and one number.');
  }

  const nextHash = await bcrypt.hash(newPassword, 12);
  const now = Date.now();
  const updatedAt = new Date(now).toISOString();
  const nextCreds: PersistedAdminCredentials = {
    ...creds,
    passwordHash: nextHash,
    updatedAt,
    tokenValidAfter: now,
    migrationKey: ADMIN_CREDENTIALS_MIGRATION_KEY,
    revokedTokens: {},
  };

  await saveAdminCredentials(nextCreds);

  const refreshedSession = createAdminSession(
    { username: creds.username, role: 'admin' },
    clientIp
  );

  return {
    user: refreshedSession.user,
    token: refreshedSession.token,
    updatedAt,
  };
}
