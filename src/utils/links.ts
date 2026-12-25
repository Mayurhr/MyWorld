import { Certificate, CustomLink, Project } from '../types';
import { getGoogleDriveFileId, isSafeHttpOrLocalUrl } from './drive';

export function sanitizeLinkUrl(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  return isSafeHttpOrLocalUrl(trimmed) ? trimmed : '';
}

function normalizeDedupeKey(rawUrl: string): string {
  const driveId = getGoogleDriveFileId(rawUrl);
  if (driveId) {
    return `drive:${driveId.toLowerCase()}`;
  }
  return rawUrl.trim().toLowerCase().replace(/\/+$/, '');
}

export function getLinkIconClass(link: Pick<CustomLink, 'headline' | 'url'>): string {
  const h = (link.headline || '').toLowerCase();
  const u = (link.url || '').toLowerCase();

  if (h.includes('github') || u.includes('github.com')) return 'fab fa-github';
  if (h.includes('doi') || h.includes('paper') || h.includes('publication') || u.includes('doi.org')) {
    return 'fas fa-book-open';
  }
  if (h.includes('certificate') || h.includes('pdf') || u.endsWith('.pdf')) {
    return 'fas fa-file-pdf';
  }
  if (
    h.includes('video') ||
    h.includes('watch') ||
    u.includes('youtube.com') ||
    u.includes('youtu.be') ||
    u.includes('vimeo.com') ||
    u.endsWith('.mp4')
  ) {
    return 'fas fa-play-circle';
  }
  if (h.includes('presentation') || h.includes('slide') || h.includes('deck') || h.includes('ppt')) {
    return 'fas fa-file-powerpoint';
  }
  if (h.includes('offer') || h.includes('letter')) {
    return 'fas fa-envelope-open-text';
  }
  if (h.includes('doc') || h.includes('guide') || h.includes('readme')) {
    return 'fas fa-file-alt';
  }
  if (h.includes('demo') || h.includes('live') || h.includes('website') || h.includes('app')) {
    return 'fas fa-globe';
  }
  if (h.includes('verify') || h.includes('credential') || h.includes('badge')) {
    return 'fas fa-shield-alt';
  }
  return 'fas fa-external-link-alt';
}

export function isVideoLinkUrl(url?: string): boolean {
  if (!url) return false;
  const u = url.toLowerCase();
  return (
    u.includes('youtube.com/') ||
    u.includes('youtu.be/') ||
    u.includes('vimeo.com/') ||
    /\.mp4($|[?#])/.test(u) ||
    /\.webm($|[?#])/.test(u)
  );
}

/**
 * Resolves all displayable links for a certificate/achievement.
 * Does NOT auto-generate a duplicate "View Certificate" link from `cert.driveLink`
 * because the certificate itself is already displayed in the preview viewer.
 */
export function resolveCertificateLinks(cert: Certificate, _isPublication?: boolean): CustomLink[] {
  const result: CustomLink[] = [];
  const seenKeys = new Set<string>();
  const certDriveId = getGoogleDriveFileId(cert.driveLink || '');
  const certDriveKey = certDriveId ? `drive:${certDriveId.toLowerCase()}` : '';

  const pushUnique = (
    id: string,
    headline: string,
    rawUrl?: string,
    skipIfSameAsPrimaryCert = false
  ) => {
    const cleanUrl = sanitizeLinkUrl(rawUrl);
    if (!cleanUrl) return;
    const dedupeKey = normalizeDedupeKey(cleanUrl);
    if (skipIfSameAsPrimaryCert && certDriveKey && dedupeKey === certDriveKey) return;
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    result.push({
      id,
      headline: headline.trim() || 'View Link',
      url: cleanUrl,
    });
  };

  // 1. User-configured flexible links take top priority (preserves custom headlines & ordering)
  if (Array.isArray(cert.links) && cert.links.length > 0) {
    cert.links.forEach((item, idx) => {
      pushUnique(item.id || `custom_${idx}`, item.headline, item.url, false);
    });
  }

  // 2. Include genuine legacy fixed links (DOI, GitHub, Presentation, Offer Letter, Demo Video)
  //    without duplicating any URL or auto-generating a "View Certificate" link.
  const doiUrl = cert.publication?.doi;
  if (doiUrl) {
    pushUnique('legacy_doi', 'Publication DOI', doiUrl, true);
  }

  const githubUrl = cert.github || cert.achievement?.github;
  if (githubUrl) {
    pushUnique('legacy_github', 'Source Code on GitHub', githubUrl, true);
  }

  const presentationUrl = cert.presentation || cert.achievement?.presentation;
  if (presentationUrl) {
    pushUnique('legacy_presentation', 'View Presentation', presentationUrl, true);
  }

  const offerLetterUrl = cert.offerLetter || cert.achievement?.offerLetter;
  if (offerLetterUrl) {
    pushUnique('legacy_offer', 'View Offer Letter', offerLetterUrl, true);
  }

  const demoVideoUrl = cert.demoVideo || cert.achievement?.demoVideo;
  if (demoVideoUrl) {
    pushUnique('legacy_demo', 'Watch Demo Video', demoVideoUrl, true);
  }

  return result;
}

/**
 * Resolves initial editable link rows for AdminCertificates so real legacy links
 * are preserved without auto-seeding a duplicate "View Certificate" row from `driveLink`.
 */
export function getEditableCertificateLinks(
  cert: Partial<Certificate>,
  _isPublication?: boolean
): CustomLink[] {
  if (Array.isArray(cert.links) && cert.links.length > 0) {
    return cert.links.map((l, idx) => ({
      id: l.id || `link_${Date.now()}_${idx}`,
      headline: l.headline || '',
      url: l.url || '',
    }));
  }

  const seeded: CustomLink[] = [];
  const seen = new Set<string>();
  const add = (headline: string, url?: string) => {
    const clean = (url || '').trim();
    if (!clean) return;
    const key = normalizeDedupeKey(clean);
    if (seen.has(key)) return;
    seen.add(key);
    seeded.push({
      id: `seed_${seeded.length}_${Date.now()}`,
      headline,
      url: clean,
    });
  };

  add('Publication DOI', cert.publication?.doi);
  add('Source Code on GitHub', cert.github || cert.achievement?.github);
  add('View Presentation', cert.presentation || cert.achievement?.presentation);
  add('View Offer Letter', cert.offerLetter || cert.achievement?.offerLetter);
  add('Watch Demo Video', cert.demoVideo || cert.achievement?.demoVideo);

  return seeded;
}

/**
 * Resolves all displayable links for a project, combining custom `project.links`
 * with legacy fixed fields (`github`, `demo`, `videoDemo`) without duplicates.
 */
export function resolveProjectLinks(project: Project): CustomLink[] {
  const result: CustomLink[] = [];
  const seenKeys = new Set<string>();

  const pushUnique = (id: string, headline: string, rawUrl?: string) => {
    const cleanUrl = sanitizeLinkUrl(rawUrl);
    if (!cleanUrl) return;
    const dedupeKey = normalizeDedupeKey(cleanUrl);
    if (seenKeys.has(dedupeKey)) return;
    seenKeys.add(dedupeKey);
    result.push({
      id,
      headline: headline.trim() || 'View Link',
      url: cleanUrl,
    });
  };

  if (Array.isArray(project.links) && project.links.length > 0) {
    project.links.forEach((item, idx) => {
      pushUnique(item.id || `proj_link_${idx}`, item.headline, item.url);
    });
  }

  if (project.demo) pushUnique('legacy_demo', 'Live Demo', project.demo);
  if (project.github) pushUnique('legacy_github', 'GitHub Repository', project.github);
  if (project.videoDemo) pushUnique('legacy_video', 'Watch Demo Video', project.videoDemo);

  return result;
}

export function getEditableProjectLinks(project: Partial<Project>): CustomLink[] {
  if (Array.isArray(project.links) && project.links.length > 0) {
    return project.links.map((l, idx) => ({
      id: l.id || `plink_${Date.now()}_${idx}`,
      headline: l.headline || '',
      url: l.url || '',
    }));
  }

  const seeded: CustomLink[] = [];
  const seen = new Set<string>();
  const add = (headline: string, url?: string) => {
    const clean = (url || '').trim();
    if (!clean) return;
    const key = normalizeDedupeKey(clean);
    if (seen.has(key)) return;
    seen.add(key);
    seeded.push({
      id: `pseed_${seeded.length}_${Date.now()}`,
      headline,
      url: clean,
    });
  };

  add('GitHub Repository', project.github);
  add('Live Demo', project.demo);
  add('Watch Demo Video', project.videoDemo);

  return seeded;
}
