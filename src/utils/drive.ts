export function getCertificateBadgeLabel(category?: string): string {
  if (!category) return '🌟 Featured';
  const cat = category.toLowerCase();
  if (cat.includes('research') || cat.includes('publication')) return '📄 Publication';
  if (cat.includes('activity')) return '💼 Activity';
  if (cat.includes('entrepreneurship') || cat.includes('boot camp')) return '💡 Entrepreneurship';
  if (cat.includes('hackathon')) return '🏆 Hackathon';
  if (cat.includes('quiz')) return '🧠 Quiz';
  if (cat.includes('course')) return '🎓 Course';
  if (cat.includes('workshop')) return '📜 Workshop';
  if (cat.includes('cyber')) return '🛡️ Cyber Security';
  if (cat.includes('ai') || cat.includes('generative')) return '🤖 Generative AI';
  return `🌟 ${category}`;
}

export function isSafeHttpOrLocalUrl(url?: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isGoogleDriveUrl(url?: string): boolean {
  if (!url) return false;
  return /https?:\/\/(?:drive|docs|lh3\.googleusercontent)\.google(?:usercontent)?\.com\//i.test(url.trim());
}

export function getGoogleDriveFileId(url?: string): string {
  if (!url) return '';

  // Pattern: /file/d/FILE_ID or /d/FILE_ID
  const matchD = url.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/);
  if (matchD) return matchD[1];

  // Pattern: ?id=FILE_ID or &id=FILE_ID
  const matchId = url.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (matchId) return matchId[1];

  // Pattern: thumbnail?id=...
  const matchThumb = url.match(/thumbnail\?id=([a-zA-Z0-9_-]{10,})/);
  if (matchThumb) return matchThumb[1];

  return '';
}

export const PDF_FILE_IDS = new Set<string>();

export function isPdfCertificate(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  return (
    /\.pdf($|[?#&])/.test(lower) ||
    lower.includes('format=pdf') ||
    lower.includes('application/pdf') ||
    lower.includes('application%2fpdf')
  );
}

export function getAchievementSlug(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/**
 * Generates the authoritative Google Drive thumbnail preview URL.
 * Returns direct URL unchanged for non-Drive external URLs.
 */
export function getGoogleDriveThumbnailUrl(driveUrl?: string, size: number = 2000): string {
  if (!driveUrl) return '';

  const fileId = getGoogleDriveFileId(driveUrl);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${fileId}=w${size}`;
  }

  return driveUrl;
}

export function getGoogleDriveImageUrl(driveUrl?: string, size: number = 2000): string {
  return getGoogleDriveThumbnailUrl(driveUrl, size);
}

/**
 * Returns prioritized fallback endpoints for Google Drive images,
 * or `[driveUrl]` directly for external URLs.
 */
export function getGoogleDriveImageFallbacks(driveUrl?: string, size: number = 2000): string[] {
  if (!driveUrl) return [];

  const fileId = getGoogleDriveFileId(driveUrl);
  if (!fileId) return [driveUrl];

  const isPdf = isPdfCertificate(driveUrl);
  if (isPdf) {
    return [
      `https://drive.google.com/thumbnail?id=${fileId}&sz=w${size}`,
      `https://lh3.googleusercontent.com/d/${fileId}=w${size}`,
    ];
  }

  return [
    `https://drive.google.com/thumbnail?id=${fileId}&sz=w${size}`,
    `https://lh3.googleusercontent.com/d/${fileId}=w${size}`,
    `https://drive.google.com/uc?export=view&id=${fileId}`,
  ];
}

export interface DriveValidationResult {
  valid: boolean;
  isGoogleDrive: boolean;
  fileId: string;
  thumbnailUrl: string;
  previewUrl: string;
  directViewUrl: string;
  reason?: string;
}

export interface DriveAccessibilityCheck {
  valid: boolean;
  accessible: boolean;
  isPrivate: boolean;
  mimeType: string;
  fileKind: 'image' | 'pdf' | 'unknown';
  fileId: string;
  thumbnailUrl: string;
  previewUrl: string;
  directViewUrl: string;
  warning?: string;
  error?: string;
}

export function getGoogleDriveUrlValidation(url?: string): DriveValidationResult {
  const trimmed = (url || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      isGoogleDrive: false,
      fileId: '',
      thumbnailUrl: '',
      previewUrl: '',
      directViewUrl: '',
      reason: 'Paste a public Google Drive sharing link.',
    };
  }

  const fileId = getGoogleDriveFileId(trimmed);
  if (trimmed.includes('drive.google.com') || trimmed.includes('docs.google.com')) {
    if (!fileId) {
      return {
        valid: false,
        isGoogleDrive: true,
        fileId: '',
        thumbnailUrl: '',
        previewUrl: '',
        directViewUrl: '',
        reason:
          'Could not extract a Google Drive file ID. Use a sharing link like https://drive.google.com/file/d/FILE_ID/view',
      };
    }
    return {
      valid: true,
      isGoogleDrive: true,
      fileId,
      thumbnailUrl: `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200`,
      previewUrl: `https://drive.google.com/file/d/${fileId}/preview`,
      directViewUrl: `https://drive.google.com/file/d/${fileId}/view`,
    };
  }

  if (isSafeHttpOrLocalUrl(trimmed)) {
    return {
      valid: true,
      isGoogleDrive: false,
      fileId: '',
      thumbnailUrl: trimmed,
      previewUrl: trimmed,
      directViewUrl: trimmed,
    };
  }

  return {
    valid: false,
    isGoogleDrive: false,
    fileId: '',
    thumbnailUrl: '',
    previewUrl: '',
    directViewUrl: '',
    reason: 'Enter a valid http(s) URL or Google Drive sharing link.',
  };
}

/**
 * Generates preview URL for embedding PDF documents in an iframe.
 */
export function getGoogleDrivePdfPreviewUrl(url?: string): string {
  if (!url) return '';
  const fileId = getGoogleDriveFileId(url);
  if (!fileId) return url;
  return `https://drive.google.com/file/d/${fileId}/preview`;
}

/**
 * Generates direct view URL for opening full document in new tab.
 */
export function getGoogleDriveDirectViewUrl(url?: string): string {
  if (!url) return '';
  const fileId = getGoogleDriveFileId(url);
  if (!fileId) return url;
  return `https://drive.google.com/file/d/${fileId}/view`;
}

/**
 * Generates direct download URL for Google Drive documents.
 */
export function getDocumentDownloadUrl(url?: string): string {
  if (!url) return '';
  const fileId = getGoogleDriveFileId(url);
  if (fileId) {
    return `https://drive.google.com/uc?export=download&id=${fileId}`;
  }
  return url;
}

/**
 * Resolves a playable/downloadable URL for Google Drive or external PDFs.
 */
export function resolvePlayablePdfUrl(
  url?: string,
  options?: {
    fileName?: string;
    download?: boolean;
    forIframeEmbed?: boolean;
  }
): string {
  if (!url) return '';
  if (options?.download) return getDocumentDownloadUrl(url);
  return options?.forIframeEmbed === false
    ? getGoogleDriveDirectViewUrl(url)
    : getGoogleDrivePdfPreviewUrl(url);
}

/**
 * Calls the admin backend to verify whether a Google Drive sharing link is publicly
 * accessible ("Anyone with the link – Viewer") and detects whether it is an image or PDF.
 */
export async function checkGoogleDriveAccessibility(
  url: string,
  authHeader?: string
): Promise<DriveAccessibilityCheck> {
  const localCheck = getGoogleDriveUrlValidation(url);
  if (!localCheck.valid || !localCheck.isGoogleDrive) {
    return {
      valid: localCheck.valid,
      accessible: false,
      isPrivate: false,
      mimeType: '',
      fileKind: isPdfCertificate(url) ? 'pdf' : 'unknown',
      fileId: localCheck.fileId,
      thumbnailUrl: localCheck.thumbnailUrl,
      previewUrl: localCheck.previewUrl,
      directViewUrl: localCheck.directViewUrl,
      error: localCheck.reason,
    };
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authHeader) headers.Authorization = authHeader;

  const res = await fetch('/api/admin/drive/validate', {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify({ url: url.trim() }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Could not validate Google Drive link.');
  }

  return data as DriveAccessibilityCheck;
}

export function getEmbedInfo(url?: string): { type: 'iframe' | 'video'; src: string } | null {
  if (!url) return null;

  if (url.endsWith('.mp4') || url.endsWith('.webm') || url.endsWith('.ogg')) {
    const cleanUrl = url.startsWith('/') || url.startsWith('http') ? url : `/${url}`;
    return { type: 'video', src: cleanUrl };
  }

  const yt = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
  if (yt) return { type: 'iframe', src: `https://www.youtube.com/embed/${yt[1]}?autoplay=1&rel=0` };

  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return { type: 'iframe', src: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1` };

  const driveMatch = url.match(/\/(?:file\/)?d\/([a-zA-Z0-9_-]+)/) || url.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (driveMatch && url.includes('drive.google.com')) {
    return { type: 'iframe', src: `https://drive.google.com/file/d/${driveMatch[1]}/preview` };
  }

  return { type: 'iframe', src: url };
}
