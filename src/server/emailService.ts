export type EmailProvider = 'resend';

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
  resendConfigured: boolean;
  usesDefaultOnboardingSender: boolean;
  toEmail: string;
  fromEmail: string;
  resendApiKey: string;
  missing: string[];
  note?: string;
}

const DEFAULT_NOTIFICATION_RECIPIENT = 'mayurhr57@gmail.com';
const DEFAULT_RESEND_SENDER = 'Portfolio Contact <onboarding@resend.dev>';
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

export function getContactEmailConfig(): ContactEmailConfig {
  const resendApiKey = (process.env.RESEND_API_KEY || '').trim();
  const rawToEmail = (
    process.env.CONTACT_RECEIVER_EMAIL ||
    process.env.CONTACT_TO_EMAIL ||
    process.env.ADMIN_EMAIL ||
    DEFAULT_NOTIFICATION_RECIPIENT
  ).trim();
  const toEmail = extractEmailAddress(rawToEmail);

  const rawFrom = (process.env.CONTACT_FROM_EMAIL || '').trim();
  const fromEmail = rawFrom || DEFAULT_RESEND_SENDER;
  const usesDefaultOnboardingSender = fromEmail.toLowerCase().includes('onboarding@resend.dev');

  const missing: string[] = [];
  if (!resendApiKey) missing.push('RESEND_API_KEY');
  if (!toEmail) missing.push('CONTACT_RECEIVER_EMAIL');

  const configured = missing.length === 0;
  const note = usesDefaultOnboardingSender
    ? 'Using Resend default sender (onboarding@resend.dev). On the free tier without a verified custom domain, Resend delivers notification emails only to your Resend account email address.'
    : undefined;

  return {
    configured,
    activeProvider: configured ? 'resend' : null,
    resendConfigured: configured,
    usesDefaultOnboardingSender,
    toEmail,
    fromEmail,
    resendApiKey,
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

export async function sendContactNotificationEmail(
  payload: ContactEmailPayload
): Promise<ContactEmailResult> {
  const cfg = getContactEmailConfig();
  if (!cfg.configured) {
    return {
      status: 'not_configured',
      error: `Missing server environment variable(s): ${cfg.missing.join(', ')}`,
    };
  }

  const content = buildEmailContent(payload);

  try {
    const response = await fetchWithTimeout('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.fromEmail,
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
