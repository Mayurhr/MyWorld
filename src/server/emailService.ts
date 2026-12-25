export type EmailProvider = 'brevo' | 'resend';

export interface ContactEmailPayload {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  timestamp: string;
}

export interface ContactEmailResult {
  status: 'sent' | 'not_configured' | 'failed';
  provider?: EmailProvider;
  messageId?: string;
  error?: string;
}

export interface ContactEmailConfig {
  configured: boolean;
  activeProvider: EmailProvider | null;
  requestedProvider: 'auto' | EmailProvider;
  brevoConfigured: boolean;
  resendConfigured: boolean;
  resendUsesRestrictedOnboardingSender: boolean;
  toEmail: string;
  brevoSenderEmail: string;
  brevoSenderName: string;
  resendApiKey: string;
  brevoApiKey: string;
  resendFromEmail: string;
  missing: string[];
  note?: string;
}

const DEFAULT_NOTIFICATION_RECIPIENT = 'mayurhr57@gmail.com';
const RESTRICTED_RESEND_SENDER = 'onboarding@resend.dev';
const REQUEST_TIMEOUT_MS = 10_000;

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderNewlines(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email);
}

function extractEmailAddress(raw: string): string {
  const cleaned = stripHeaderNewlines(raw);
  const angleMatch = cleaned.match(/<([^<>]+)>/);
  const candidate = (angleMatch ? angleMatch[1] : cleaned).trim();
  return isValidEmail(candidate) ? candidate : '';
}

function buildEmailContent(payload: ContactEmailPayload) {
  const safeSubject = stripHeaderNewlines(payload.subject || 'New Portfolio Inquiry').slice(0, 180);
  const safeName = stripHeaderNewlines(payload.name || 'Visitor').slice(0, 120);
  const safeReplyTo = extractEmailAddress(payload.email || '');
  const formattedTime = new Date(payload.timestamp).toUTCString();

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background:#0f1014; color:#f4f4f5; padding:24px; border-radius:12px;">
      <div style="max-width:600px; margin:0 auto; background:#18181c; border:1px solid #2e2e36; border-radius:12px; padding:24px;">
        <h2 style="margin:0 0 8px 0; color:#ffdb70; font-size:20px;">New Portfolio Contact Message</h2>
        <p style="margin:0 0 18px 0; color:#a1a1aa; font-size:13px;">Received ${escapeHtml(formattedTime)} • ID: ${escapeHtml(payload.id)}</p>
        <table style="width:100%; border-collapse:collapse; margin-bottom:18px; font-size:14px;">
          <tr>
            <td style="padding:8px 0; color:#a1a1aa; width:90px;"><strong>From:</strong></td>
            <td style="padding:8px 0; color:#ffffff;">${escapeHtml(safeName)}</td>
          </tr>
          <tr>
            <td style="padding:8px 0; color:#a1a1aa;"><strong>Email:</strong></td>
            <td style="padding:8px 0;"><a href="mailto:${escapeHtml(safeReplyTo)}" style="color:#60a5fa;">${escapeHtml(safeReplyTo)}</a></td>
          </tr>
          <tr>
            <td style="padding:8px 0; color:#a1a1aa;"><strong>Subject:</strong></td>
            <td style="padding:8px 0; color:#ffffff;">${escapeHtml(safeSubject)}</td>
          </tr>
        </table>
        <div style="background:#111115; border:1px solid #27272f; border-radius:10px; padding:16px; color:#f4f4f5; font-size:14px; line-height:1.65; white-space:pre-wrap;">${escapeHtml(payload.message)}</div>
      </div>
    </div>
  `;

  const text = [
    `New Portfolio Contact Message`,
    `Message ID: ${payload.id}`,
    `Received: ${formattedTime}`,
    ``,
    `From: ${safeName}`,
    `Email: ${safeReplyTo}`,
    `Subject: ${safeSubject}`,
    ``,
    `Message:`,
    payload.message,
  ].join('\n');

  return {
    safeSubject,
    safeName,
    safeReplyTo,
    emailSubject: `[Portfolio] ${safeSubject} — from ${safeName}`,
    html,
    text,
  };
}

function isFreeConsumerEmailDomain(email: string): boolean {
  const domain = (email.split('@')[1] || '').toLowerCase();
  return ['gmail.com', 'googlemail.com', 'yahoo.com', 'outlook.com', 'hotmail.com', 'live.com', 'icloud.com'].includes(domain);
}

export function getContactEmailConfig(): ContactEmailConfig {
  const requestedRaw = (process.env.EMAIL_PROVIDER || 'auto').trim().toLowerCase();
  const requestedProvider: 'auto' | EmailProvider =
    requestedRaw === 'brevo' || requestedRaw === 'resend' ? requestedRaw : 'auto';

  // Recipient defaults to the portfolio owner's public contact email if not overridden
  const rawToEmail = (
    process.env.CONTACT_TO_EMAIL ||
    process.env.ADMIN_EMAIL ||
    DEFAULT_NOTIFICATION_RECIPIENT
  ).trim();
  const toEmail = extractEmailAddress(rawToEmail);

  // Brevo free-tier transactional API v3 configuration
  const brevoApiKey = (process.env.BREVO_API_KEY || '').trim();
  const rawContactFrom = (process.env.CONTACT_FROM_EMAIL || '').trim();
  const rawBrevoSender = (process.env.BREVO_SENDER_EMAIL || '').trim();
  const fallbackSender =
    rawContactFrom && !rawContactFrom.toLowerCase().includes(RESTRICTED_RESEND_SENDER)
      ? extractEmailAddress(rawContactFrom)
      : '';
  const brevoSenderEmail = extractEmailAddress(rawBrevoSender) || fallbackSender;
  const brevoSenderName =
    stripHeaderNewlines(process.env.BREVO_SENDER_NAME || 'Portfolio Contact').slice(0, 80) ||
    'Portfolio Contact';
  const brevoConfigured = Boolean(brevoApiKey && brevoSenderEmail && toEmail);

  // Existing Resend configuration (preserved, not dependent on restricted onboarding sender)
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const resendFromEmail =
    rawContactFrom || `Portfolio Contact <${RESTRICTED_RESEND_SENDER}>`;
  const resendUsesRestrictedOnboardingSender = resendFromEmail
    .toLowerCase()
    .includes(RESTRICTED_RESEND_SENDER);
  const resendConfigured = Boolean(resendApiKey && toEmail);

  let activeProvider: EmailProvider | null = null;
  const missing: string[] = [];
  let note: string | undefined;

  if (requestedProvider === 'brevo') {
    if (brevoConfigured) {
      activeProvider = 'brevo';
    } else {
      if (!brevoApiKey) missing.push('BREVO_API_KEY');
      if (!brevoSenderEmail) missing.push('BREVO_SENDER_EMAIL');
      if (!toEmail) missing.push('CONTACT_TO_EMAIL');
    }
  } else if (requestedProvider === 'resend') {
    if (resendConfigured) {
      activeProvider = 'resend';
      if (resendUsesRestrictedOnboardingSender) {
        note =
          'Resend is using onboarding@resend.dev, which is restricted for production sending. Configure Brevo or a verified domain sender.';
      }
    } else {
      if (!resendApiKey) missing.push('RESEND_API_KEY');
      if (!toEmail) missing.push('CONTACT_TO_EMAIL');
    }
  } else {
    // Auto mode: prefer Brevo; use Resend only if configured with a non-onboarding sender
    if (brevoConfigured) {
      activeProvider = 'brevo';
      if (isFreeConsumerEmailDomain(brevoSenderEmail)) {
        note =
          'Using a free email sender with Brevo. For DMARC compliance, Brevo rewrites the sender domain automatically (e.g., to brevosend.com / t-sender-sib.com) without requiring a custom domain. Check Spam once and mark "Not spam" if needed.';
      }
    } else if (resendConfigured && !resendUsesRestrictedOnboardingSender) {
      activeProvider = 'resend';
    } else {
      if (!brevoApiKey) missing.push('BREVO_API_KEY');
      if (!brevoSenderEmail) missing.push('BREVO_SENDER_EMAIL');
      if (!toEmail) missing.push('CONTACT_TO_EMAIL');
      if (resendConfigured && resendUsesRestrictedOnboardingSender) {
        note =
          'Resend key is set, but onboarding@resend.dev is restricted for production delivery. Add BREVO_API_KEY + BREVO_SENDER_EMAIL (free, no domain required) or a verified domain in CONTACT_FROM_EMAIL.';
      }
    }
  }

  return {
    configured: Boolean(activeProvider),
    activeProvider,
    requestedProvider,
    brevoConfigured,
    resendConfigured,
    resendUsesRestrictedOnboardingSender,
    toEmail,
    brevoSenderEmail,
    brevoSenderName,
    resendApiKey,
    brevoApiKey,
    resendFromEmail,
    missing,
    note,
  };
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function sendViaBrevo(
  cfg: ContactEmailConfig,
  payload: ContactEmailPayload
): Promise<ContactEmailResult> {
  const content = buildEmailContent(payload);

  const body: Record<string, unknown> = {
    sender: {
      name: cfg.brevoSenderName,
      email: cfg.brevoSenderEmail,
    },
    to: [
      {
        email: cfg.toEmail,
        name: 'Mayur H R',
      },
    ],
    subject: content.emailSubject,
    htmlContent: content.html,
    textContent: content.text,
  };

  if (content.safeReplyTo) {
    body.replyTo = {
      email: content.safeReplyTo,
      name: content.safeName,
    };
  }

  try {
    const response = await fetchWithTimeout('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': cfg.brevoApiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const bodyText = await response.text().catch(() => '');
    let parsed: any = null;
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errDetail =
        parsed?.message || parsed?.code || bodyText || `HTTP ${response.status}`;
      console.error('[ContactEmail] Brevo delivery failed:', response.status, errDetail);
      return {
        status: 'failed',
        provider: 'brevo',
        error: String(errDetail).slice(0, 300),
      };
    }

    return {
      status: 'sent',
      provider: 'brevo',
      messageId: typeof parsed?.messageId === 'string' ? parsed.messageId : undefined,
    };
  } catch (err: any) {
    const errMsg =
      err?.name === 'AbortError'
        ? 'Brevo API request timed out.'
        : err?.message || 'Network error while sending email via Brevo.';
    console.error('[ContactEmail] Brevo request error:', errMsg);
    return {
      status: 'failed',
      provider: 'brevo',
      error: String(errMsg).slice(0, 300),
    };
  }
}

async function sendViaResend(
  cfg: ContactEmailConfig,
  payload: ContactEmailPayload
): Promise<ContactEmailResult> {
  const content = buildEmailContent(payload);

  try {
    const response = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.resendFromEmail,
        to: [cfg.toEmail],
        ...(content.safeReplyTo ? { reply_to: content.safeReplyTo } : {}),
        subject: content.emailSubject,
        html: content.html,
        text: content.text,
      }),
    });

    const bodyText = await response.text().catch(() => '');
    let parsed: any = null;
    try {
      parsed = bodyText ? JSON.parse(bodyText) : null;
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const errDetail = parsed?.message || parsed?.error || bodyText || `HTTP ${response.status}`;
      console.error('[ContactEmail] Resend delivery failed:', response.status, errDetail);
      return {
        status: 'failed',
        provider: 'resend',
        error: String(errDetail).slice(0, 300),
      };
    }

    return {
      status: 'sent',
      provider: 'resend',
      messageId: typeof parsed?.id === 'string' ? parsed.id : undefined,
    };
  } catch (err: any) {
    const errMsg =
      err?.name === 'AbortError'
        ? 'Resend API request timed out.'
        : err?.message || 'Network error while sending email via Resend.';
    console.error('[ContactEmail] Resend request error:', errMsg);
    return {
      status: 'failed',
      provider: 'resend',
      error: String(errMsg).slice(0, 300),
    };
  }
}

export async function sendContactNotificationEmail(
  payload: ContactEmailPayload
): Promise<ContactEmailResult> {
  const cfg = getContactEmailConfig();
  if (!cfg.configured || !cfg.activeProvider) {
    const reason =
      cfg.missing.length > 0
        ? `Missing server environment variable(s): ${cfg.missing.join(', ')}`
        : cfg.note || 'No production email provider is configured.';
    return {
      status: 'not_configured',
      error: reason,
    };
  }

  if (cfg.activeProvider === 'brevo') {
    return sendViaBrevo(cfg, payload);
  }

  return sendViaResend(cfg, payload);
}
