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
  provider?: 'resend';
  messageId?: string;
  error?: string;
}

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

export function getContactEmailConfig(): {
  configured: boolean;
  apiKey: string;
  toEmail: string;
  fromEmail: string;
  missing: string[];
} {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const toEmail = (
    process.env.CONTACT_TO_EMAIL ||
    process.env.ADMIN_EMAIL ||
    ''
  ).trim();
  const fromEmail = (
    process.env.CONTACT_FROM_EMAIL || 'Portfolio Contact <onboarding@resend.dev>'
  ).trim();

  const missing: string[] = [];
  if (!apiKey) missing.push('RESEND_API_KEY');
  if (!toEmail) missing.push('CONTACT_TO_EMAIL');

  return {
    configured: Boolean(apiKey && toEmail),
    apiKey,
    toEmail,
    fromEmail,
    missing,
  };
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

  const safeSubject = stripHeaderNewlines(payload.subject || 'New Portfolio Inquiry').slice(0, 180);
  const safeName = stripHeaderNewlines(payload.name || 'Visitor').slice(0, 120);
  const safeReplyTo = stripHeaderNewlines(payload.email || '');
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

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: cfg.fromEmail,
        to: [cfg.toEmail],
        reply_to: safeReplyTo,
        subject: `[Portfolio] ${safeSubject} — from ${safeName}`,
        html,
        text,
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
    const errMsg = err?.message || 'Network error while sending email.';
    console.error('[ContactEmail] Resend request error:', errMsg);
    return {
      status: 'failed',
      provider: 'resend',
      error: String(errMsg).slice(0, 300),
    };
  }
}
