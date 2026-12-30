import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  initFirestoreAdmin,
  isFirestoreAdminReady,
  readFirestoreDoc,
  readFirestoreCollection,
  upsertFirestoreDoc,
  commitFirestoreBatchOps,
  getPersistenceStatus,
  type PersistenceStatus,
} from './firestoreDb.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DATA_DIR = path.resolve(__dirname, '../../data');
const STORE_FILE = path.resolve(DATA_DIR, 'portfolio-store.json');

// Bundled sources
const certificatesFilePath = path.resolve(__dirname, '../../certificates.json');
let bundledCerts: any[] = [];
try {
  if (fs.existsSync(certificatesFilePath)) {
    bundledCerts = JSON.parse(fs.readFileSync(certificatesFilePath, 'utf-8'));
  }
} catch (e) {
  console.warn('Failed reading certificates.json:', e);
}
import { projects as bundledProjects } from '../data/projects.ts';

export interface CustomLinkItem {
  id: string;
  headline: string;
  url: string;
}

export interface ProjectItem {
  id: string;
  title: string;
  description: string;
  cardDescription?: string;
  image: string;
  publicId?: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  storagePath?: string;
  category: string;
  tech: string[];
  cardTech?: string[];
  features?: string[];
  github?: string;
  demo?: string;
  videoDemo?: string;
  links?: CustomLinkItem[];
  featured?: boolean;
  status: 'draft' | 'published';
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CertificateItem {
  id: string;
  title: string;
  issuer: string;
  year: string;
  category: string;
  featured: boolean;
  viewAchievement: boolean;
  driveLink: string;
  thumbnailUrl?: string;
  cloudinaryUrl?: string;
  publicId?: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  directPdfDelivery?: boolean;
  storagePath?: string;
  github?: string;
  presentation?: string;
  offerLetter?: string;
  demoVideo?: string;
  links?: CustomLinkItem[];
  achievement?: any;
  publication?: {
    manuscriptTitle?: string;
    journal?: string;
    volume?: string;
    issue?: string;
    year?: string;
    publicationDate?: string;
    publisher?: string;
    eIssn?: string;
    doi?: string;
    signedBy?: string;
  };
  status: 'draft' | 'published';
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

import {
  type QualificationItem,
  type SkillCategoryItem,
  type SkillItem,
  type SocialLinkItem,
  type ExperienceItem,
  type SiteSettings,
  DEFAULT_QUALIFICATIONS,
  DEFAULT_SKILL_CATEGORIES,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_EXPERIENCES,
  DEFAULT_SITE_SETTINGS,
} from '../data/portfolioDefaults.ts';

export type {
  QualificationItem,
  SkillCategoryItem,
  SkillItem,
  SocialLinkItem,
  ExperienceItem,
  SiteSettings,
};
export {
  DEFAULT_QUALIFICATIONS,
  DEFAULT_SKILL_CATEGORIES,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_EXPERIENCES,
  DEFAULT_SITE_SETTINGS,
};

export interface ProfileData {
  id: string;
  name: string;
  tagline: string;
  aboutParagraphs: string[];
  profileImageUrl: string;
  profileImagePublicId?: string;
  profileImageResourceType?: 'image' | 'raw' | 'video';
  profileImageStoragePath?: string;
  status: 'draft' | 'published';
  updatedAt?: string;
}

export interface ResumeHistoryEntry {
  id: string;
  fileName: string;
  resumePdfUrl: string;
  downloadUrl: string;
  cloudinaryUrl?: string;
  publicId?: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  directPdfDelivery?: boolean;
  storagePath?: string;
  sizeBytes?: number;
  source: 'cloudinary' | 'firebase' | 'drive' | 'url';
  savedAt: string;
}

export interface ResumeData {
  id: string;
  resumePdfUrl: string;
  downloadUrl: string;
  cloudinaryUrl?: string;
  fileName?: string;
  publicId?: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  directPdfDelivery?: boolean;
  storagePath?: string;
  sizeBytes?: number;
  history?: ResumeHistoryEntry[];
  status: 'draft' | 'published';
  updatedAt?: string;
}

export interface MediaAssetRecord {
  id: string;
  name: string;
  category: 'Profile' | 'Certificates' | 'Projects' | 'Events' | 'Resume' | 'Other';
  downloadUrl: string;
  cloudinaryUrl?: string;
  publicId: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  directPdfDelivery?: boolean;
  format?: string;
  storagePath?: string;
  mimeType: string;
  sizeBytes: number;
  status: 'draft' | 'published';
  linkedEntityType?: string;
  linkedEntityId?: string;
  uploadedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  timestamp: string;
  isRead: boolean;
  status: 'unread' | 'read';
  readAt?: string;
  notifiedAt?: string;
  emailDeliveryStatus?: 'sent' | 'not_configured' | 'failed';
  emailProvider?: 'resend';
  emailError?: string;
  ip?: string;
}

export interface AnalyticsEvent {
  id: string;
  eventType:
    | 'session_start'
    | 'page_view'
    | 'section_view'
    | 'engagement_heartbeat'
    | 'resume_view'
    | 'resume_download'
    | 'project_view'
    | 'project_link_click'
    | 'certificate_view'
    | 'social_click'
    | 'contact_submit_success'
    | 'contact_submit_error';
  visitorId: string;
  sessionId: string;
  timestamp: string; // ISO 8601 server timestamp
  targetId?: string; // e.g. section id, project title, certificate title, social platform
  targetType?: string; // e.g. 'section', 'project', 'certificate', 'social', 'resume'
  deviceCategory: 'desktop' | 'tablet' | 'mobile';
  referrer?: string;
  engagementSeconds?: number;
  metadata?: Record<string, any>;
  isTest?: boolean;
}

export interface PortfolioStore {
  projects: ProjectItem[];
  certificates: CertificateItem[];
  qualifications: QualificationItem[];
  skillCategories: SkillCategoryItem[];
  socialLinks: SocialLinkItem[];
  experiences?: ExperienceItem[];
  siteSettings?: SiteSettings;
  profile: ProfileData;
  resume: ResumeData;
  mediaAssets?: MediaAssetRecord[];
  messages?: ContactMessage[];
  analyticsEvents?: AnalyticsEvent[];
  analyticsResetAt?: number;
  lastUpdated: string;
}

const DEFAULT_PROFILE: ProfileData = {
  id: 'main',
  name: 'Mayur H R',
  tagline: '"Passionate about Learning & Growth"',
  aboutParagraphs: [
    "I'm a Web Developer from Shimoga, passionate about creating functional and user-friendly websites. I enjoy turning ideas into reality through clean code and intuitive designs.",
    "My focus is on building responsive websites that deliver great user experiences. I pay attention to details and ensure my work meets both technical requirements and design standards.",
  ],
  profileImageUrl:
    'https://drive.google.com/thumbnail?id=1EUeICFZ7u0iSG1M5HDmMMpz19uExqvo-&sz=w2000',
  status: 'published',
};

const DEFAULT_RESUME: ResumeData = {
  id: 'main',
  resumePdfUrl: '',
  downloadUrl: '',
  fileName: 'Mayur_HR_resume.pdf',
  status: 'published',
};

/**
 * Initializes store from bundled data if not already existing.
 */
function initializeDefaultStore(): PortfolioStore {
  const initialProjects: ProjectItem[] = bundledProjects.map((p, idx) => ({
    id: `proj_${String(idx + 1).padStart(3, '0')}`,
    ...p,
    status: 'published',
    order: idx + 1,
    featured: typeof p.featured === 'boolean' ? p.featured : idx < 3,
  }));

  const initialCertificates: CertificateItem[] = (bundledCerts as any[]).map((c, idx) => ({
    id: `cert_${String(idx + 1).padStart(3, '0')}`,
    title: c.title,
    issuer: c.issuer,
    year: String(c.year),
    category: c.category || 'Activity',
    featured: Boolean(c.featured),
    viewAchievement: Boolean(c.viewAchievement),
    driveLink: c.driveLink || '',
    github: c.github || c.achievement?.github || '',
    presentation: c.presentation || c.achievement?.presentation || '',
    offerLetter: c.offerLetter || c.achievement?.offerLetter || '',
    demoVideo: c.demoVideo || c.achievement?.demoVideo || '',
    achievement: c.achievement || null,
    ...(c.publication ? { publication: c.publication } : {}),
    status: 'published',
    order: idx + 1,
  }));

  return {
    projects: initialProjects,
    certificates: initialCertificates,
    qualifications: DEFAULT_QUALIFICATIONS,
    skillCategories: DEFAULT_SKILL_CATEGORIES,
    socialLinks: DEFAULT_SOCIAL_LINKS,
    experiences: DEFAULT_EXPERIENCES,
    siteSettings: { ...DEFAULT_SITE_SETTINGS },
    profile: DEFAULT_PROFILE,
    resume: DEFAULT_RESUME,
    lastUpdated: new Date().toISOString(),
  };
}

let _activeStore: PortfolioStore | null = null;
let _storageInitialized = false;

function normalizeStoreFields(parsed: any): { store: PortfolioStore; repaired: boolean } {
  let repaired = false;

  if (!Array.isArray(parsed.projects)) {
    parsed.projects = [];
    repaired = true;
  }
  if (!Array.isArray(parsed.certificates)) {
    parsed.certificates = [];
    repaired = true;
  }
  if (!parsed.qualifications || !Array.isArray(parsed.qualifications) || parsed.qualifications.length === 0) {
    parsed.qualifications = DEFAULT_QUALIFICATIONS;
    repaired = true;
  }
  if (!parsed.skillCategories || !Array.isArray(parsed.skillCategories) || parsed.skillCategories.length === 0) {
    parsed.skillCategories = DEFAULT_SKILL_CATEGORIES;
    repaired = true;
  }
  if (!parsed.socialLinks || !Array.isArray(parsed.socialLinks) || parsed.socialLinks.length === 0) {
    parsed.socialLinks = DEFAULT_SOCIAL_LINKS;
    repaired = true;
  }
  if (!Array.isArray(parsed.experiences)) {
    parsed.experiences = [];
    repaired = true;
  }
  if (!parsed.siteSettings || typeof parsed.siteSettings !== 'object') {
    parsed.siteSettings = { ...DEFAULT_SITE_SETTINGS };
    repaired = true;
  } else {
    parsed.siteSettings = { ...DEFAULT_SITE_SETTINGS, ...parsed.siteSettings, id: 'main' };
  }
  if (!parsed.profile || !parsed.profile.name) {
    parsed.profile = DEFAULT_PROFILE;
    repaired = true;
  }
  if (!parsed.resume || !parsed.resume.resumePdfUrl) {
    parsed.resume = DEFAULT_RESUME;
    repaired = true;
  }

  if (!Array.isArray(parsed.mediaAssets)) {
    parsed.mediaAssets = [];
    repaired = true;
  } else {
    parsed.mediaAssets = parsed.mediaAssets.map((m: any) => {
      const publicId = m?.publicId || m?.storagePath || m?.id;
      if (!m?.publicId && publicId) {
        repaired = true;
      }
      return {
        ...m,
        publicId,
      };
    });
  }

  if (!Array.isArray(parsed.messages)) {
    parsed.messages = [];
    repaired = true;
  } else {
    parsed.messages = parsed.messages.map((m: any) => {
      const readFlag = Boolean(m?.isRead) || m?.status === 'read';
      if (typeof m?.isRead !== 'boolean' || (m?.status !== 'read' && m?.status !== 'unread')) {
        repaired = true;
      }
      return {
        ...m,
        isRead: readFlag,
        status: readFlag ? 'read' : 'unread',
        readAt: readFlag ? (m.readAt || m.timestamp) : undefined,
      };
    });
  }

  if (!Array.isArray(parsed.analyticsEvents)) {
    parsed.analyticsEvents = [];
  }

  if (!parsed.lastUpdated) {
    parsed.lastUpdated = new Date().toISOString();
    repaired = true;
  }

  return { store: parsed as PortfolioStore, repaired };
}

const LEGACY_RESUME_IDS = ['1P2JhppV_rbaSUr1n4SApDIlYIkR03dpH', '1mQIj4WNOSE7aTStKP8wON80vGggYgZeY'];
const ATTACHED_RESUME_URL = '';
const FEATURED_PROJECTS_MIGRATION_KEY = 'featured_projects_v1_2026_11';
const ATTACHED_RESUME_MIGRATION_KEY = 'attached_resume_mayur_hr_v1_2026_11_15';
const PUBLICATION_DVC_MIGRATION_KEY = 'hbrp_publication_dvc_v1_2026_12';
const ACADEMIC_CONTENT_UPDATE_KEY = 'academic_content_update_v1_2026_12';
const ACADEMIC_DUAL_ORDER_KEY = 'academic_dual_order_v1_2026_12';

const DVC_PUBLICATION_CERT_ID = 'cert_pub_dvc_hbrp_2027';

function buildDvcPublicationCertificate(order = 1): CertificateItem {
  return {
    id: DVC_PUBLICATION_CERT_ID,
    title: 'Digital Vision Companion paper publication',
    issuer: 'HBRP Publication Pvt. Ltd.',
    year: '2027',
    category: 'Research Publication',
    featured: true,
    viewAchievement: true,
    driveLink: '',
    thumbnailUrl: '',
    github: 'https://github.com/bharath2957s/Digital-Vision-Companion.git',
    links: [
      {
        id: 'dvc_link_doi',
        headline: 'Published Paper (DOI)',
        url: 'https://doi.org/10.5281/zenodo.24998721',
      },
      {
        id: 'dvc_link_github',
        headline: 'Source Code on GitHub',
        url: 'https://github.com/bharath2957s/Digital-Vision-Companion.git',
      },
    ],
    achievement: {
      experience:
        'Successfully published my mini-project research paper, Digital Vision Companion, in Recent Trends in Computer Graphics and Multimedia Technology. The project explores an AI-powered assistive vision system integrating object detection, text reading and audio guidance to support visually impaired individuals. This achievement represents my practical project development and research experience.',
      eventPhotos: [],
      github: 'https://github.com/bharath2957s/Digital-Vision-Companion.git',
    },
    publication: {
      manuscriptTitle:
        'Digital Vision Companion: A Browser-Based AI Assistive Vision System for Object Detection, Text Reading and Audio Guidance for Visually Impaired Users',
      journal: 'Recent Trends in Computer Graphics and Multimedia Technology',
      volume: '9',
      issue: '01',
      year: '2027',
      publicationDate: '09/12/2026',
      publisher: 'HBRP Publication Pvt. Ltd.',
      eIssn: '3049-0804',
      doi: 'https://doi.org/10.5281/zenodo.24998721',
      signedBy: 'Poonam Barla, Publication Team',
    },
    status: 'published',
    order,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

function applyContentMigrationsInMemory(
  store: PortfolioStore,
  appliedKeys: Set<string>
): {
  changedResume: boolean;
  changedProfile: boolean;
  changedSocialLinks: SocialLinkItem[];
  changedQualifications: QualificationItem[];
  changedProjects: ProjectItem[];
  changedCertificates: CertificateItem[];
  newlyAppliedKeys: string[];
} {
  const nowIso = new Date().toISOString();
  let changedResume = false;
  let changedProfile = false;
  const changedSocialLinks: SocialLinkItem[] = [];
  const changedQualifications: QualificationItem[] = [];
  const changedProjects: ProjectItem[] = [];
  const changedCertificates: CertificateItem[] = [];
  const newlyAppliedKeys: string[] = [];

  // 1. Clean legacy local resume path migration (do not force local personal files)
  if (!appliedKeys.has(ATTACHED_RESUME_MIGRATION_KEY)) {
    appliedKeys.add(ATTACHED_RESUME_MIGRATION_KEY);
    newlyAppliedKeys.push(ATTACHED_RESUME_MIGRATION_KEY);
  }
  const rUrl = store.resume?.resumePdfUrl || '';
  const dUrl = store.resume?.downloadUrl || '';
  if (
    rUrl.includes('/assets/aistudio/Mayur_HR_resume_44a21ff2.pdf') ||
    dUrl.includes('/assets/aistudio/Mayur_HR_resume_44a21ff2.pdf')
  ) {
    store.resume = {
      ...store.resume,
      id: 'main',
      resumePdfUrl: '',
      downloadUrl: '',
      fileName: store.resume?.fileName || 'Mayur_HR_resume.pdf',
      status: store.resume?.status || 'published',
      updatedAt: nowIso,
    };
    changedResume = true;
  }

  // 2. Update academic background entries (one-time migration preserving IDs, marks, institutions, and order)
  if (!appliedKeys.has(ACADEMIC_CONTENT_UPDATE_KEY)) {
    const sslc = store.qualifications.find(
      (q) =>
        q.id === 'qual_001' ||
        (q.degree || '').toLowerCase().includes('sslc') ||
        (q.institution || '').toLowerCase().includes('swamy vivekananda')
    );
    if (sslc) {
      sslc.description =
        '• Fundamental concepts of Mathematics and Science.\n• Participation in science exhibitions and extracurricular activities.';
      sslc.updatedAt = nowIso;
      changedQualifications.push(sslc);
    }

    const puc = store.qualifications.find(
      (q) =>
        q.id === 'qual_002' ||
        (q.degree || '').toLowerCase().includes('pre-university') ||
        (q.institution || '').toLowerCase().includes('sri vijaya')
    );
    if (puc) {
      puc.specialization = 'PCMB';
      puc.description =
        '• Studied Physics, Chemistry, Mathematics & Biology.\n• Appeared for the Karnataka Common Entrance Test (KCET).';
      puc.updatedAt = nowIso;
      changedQualifications.push(puc);
    }

    const be = store.qualifications.find(
      (q) =>
        q.id === 'qual_003' ||
        (q.degree || '').toLowerCase().includes('bachelor of engineering') ||
        (q.institution || '').toLowerCase().includes('pes institute')
    );
    if (be) {
      be.degree = 'Bachelor of Engineering';
      be.specialization = 'Information Science & Engineering';
      be.startYear = '2023';
      be.endYear = '2027';
      be.description =
        '• Published research papers in technical and academic domains.\n• Actively participated in hackathons and coding competitions.';
      be.updatedAt = nowIso;
      changedQualifications.push(be);
    }

    appliedKeys.add(ACADEMIC_CONTENT_UPDATE_KEY);
    newlyAppliedKeys.push(ACADEMIC_CONTENT_UPDATE_KEY);
  }

  // 2b. Ensure SSLC grade says "79.36% Aggregate" and seed default independent mobileOrder (Engineering -> PUC -> SSLC)
  if (!appliedKeys.has(ACADEMIC_DUAL_ORDER_KEY)) {
    const getDefaultMobileOrder = (q: QualificationItem): number => {
      const text = `${q.degree || ''} ${q.institution || ''}`.toLowerCase();
      if (text.includes('bachelor') || text.includes('b.e') || text.includes('engineering') || text.includes('pes')) return 1;
      if (text.includes('puc') || text.includes('pre-university') || text.includes('sri vijaya') || text.includes('pcmb')) return 2;
      if (text.includes('sslc') || text.includes('swamy') || text.includes('s.v.m.e') || text.includes('secondary school')) return 3;
      return q.order || 99;
    };

    for (const q of store.qualifications) {
      let modified = false;
      const isSslc =
        q.id === 'qual_001' ||
        (q.degree || '').toLowerCase().includes('sslc') ||
        (q.institution || '').toLowerCase().includes('swamy vivekananda');
      if (isSslc && (q.grade || '').trim() === '79.36%') {
        q.grade = '79.36% Aggregate';
        modified = true;
      }
      if (typeof q.mobileOrder !== 'number' || !Number.isFinite(q.mobileOrder)) {
        q.mobileOrder = getDefaultMobileOrder(q);
        modified = true;
      }
      if (modified) {
        q.updatedAt = nowIso;
        if (!changedQualifications.some((existing) => existing.id === q.id)) {
          changedQualifications.push(q);
        }
      }
    }

    appliedKeys.add(ACADEMIC_DUAL_ORDER_KEY);
    newlyAppliedKeys.push(ACADEMIC_DUAL_ORDER_KEY);
  }

  // 3. One-time featured projects update (top 3 featured with full titles, no duplicates/deletions)
  if (!appliedKeys.has(FEATURED_PROJECTS_MIGRATION_KEY) && store.projects.length > 0) {
    const featuredSpecs = [
      {
        matchPrefix: 'smart ai travel planner',
        fullTitle: 'Smart AI Travel Planner – Intelligent Travel & Booking Management System',
        order: 1,
      },
      {
        matchPrefix: 'digital vision companion',
        fullTitle: 'Digital Vision Companion – AI Assistive Vision System',
        order: 2,
      },
      {
        matchPrefix: 'medscript ai',
        fullTitle: 'MedScript AI – AI-Powered Prescription Validator',
        order: 3,
      },
    ];

    const matchedIds = new Set<string>();
    for (const spec of featuredSpecs) {
      const proj = store.projects.find((p) =>
        (p.title || '').toLowerCase().startsWith(spec.matchPrefix)
      );
      if (proj) {
        matchedIds.add(proj.id);
        proj.title = spec.fullTitle;
        proj.featured = true;
        proj.order = spec.order;
        proj.updatedAt = nowIso;
        changedProjects.push(proj);
      }
    }

    let nextOrder = 4;
    const remaining = store.projects
      .filter((p) => !matchedIds.has(p.id))
      .sort((a, b) => (a.order || 999) - (b.order || 999));

    for (const proj of remaining) {
      if (proj.featured !== false || proj.order !== nextOrder) {
        proj.featured = false;
        proj.order = nextOrder;
        proj.updatedAt = nowIso;
        changedProjects.push(proj);
      } else {
        proj.featured = false;
      }
      nextOrder++;
    }

    store.projects.sort((a, b) => (a.order || 999) - (b.order || 999));
    appliedKeys.add(FEATURED_PROJECTS_MIGRATION_KEY);
    newlyAppliedKeys.push(FEATURED_PROJECTS_MIGRATION_KEY);
  }

  // 4. One-time seed for Digital Vision Companion HBRP research paper publication certificate
  if (!appliedKeys.has(PUBLICATION_DVC_MIGRATION_KEY)) {
    const alreadyExists = store.certificates.some(
      (c) =>
        c.id === DVC_PUBLICATION_CERT_ID ||
        c.publication?.doi === 'https://doi.org/10.5281/zenodo.24998721' ||
        (c.title || '').toLowerCase().includes('research paper publication') &&
          (c.title || '').toLowerCase().includes('digital vision companion')
    );
    if (!alreadyExists) {
      const pubCert = buildDvcPublicationCertificate(1);
      // Shift existing order values up by 1 only if needed so publication sits neatly at top
      store.certificates.forEach((c) => {
        if (typeof c.order === 'number') c.order += 1;
      });
      store.certificates.unshift(pubCert);
      changedCertificates.push(pubCert);
    }
    appliedKeys.add(PUBLICATION_DVC_MIGRATION_KEY);
    newlyAppliedKeys.push(PUBLICATION_DVC_MIGRATION_KEY);
  }

  // Strip deleted local personal media paths from existing DVC publication record and normalize title
  const dvcCert = store.certificates.find((c) => c.id === DVC_PUBLICATION_CERT_ID);
  if (dvcCert) {
    let dvcChanged = false;
    if (
      dvcCert.title === 'Research Paper Publication – Digital Vision Companion' ||
      dvcCert.title ===
        'Digital Vision Companion: A Browser-Based AI Assistive Vision System for Object Detection, Text Reading and Audio Guidance for Visually Impaired Users'
    ) {
      dvcCert.title = 'Digital Vision Companion paper publication';
      dvcChanged = true;
    }
    if ((dvcCert.driveLink || '').includes('/assets/aistudio/hbrp_publication_')) {
      dvcCert.driveLink = '';
      dvcChanged = true;
    }
    if ((dvcCert.thumbnailUrl || '').includes('/assets/aistudio/hbrp_publication_')) {
      dvcCert.thumbnailUrl = '';
      dvcChanged = true;
    }
    if (!Array.isArray(dvcCert.links) || dvcCert.links.length === 0) {
      const defaults = buildDvcPublicationCertificate(dvcCert.order || 1).links || [];
      dvcCert.links = defaults;
      dvcChanged = true;
    } else {
      const filteredLinks = dvcCert.links.filter(
        (lnk) =>
          lnk.id !== 'dvc_link_cert' &&
          !(
            (lnk.url || '').trim() === (dvcCert.driveLink || '').trim() &&
            /^(publication certificate|view certificate)$/i.test((lnk.headline || '').trim())
          )
      );
      if (filteredLinks.length !== dvcCert.links.length) {
        dvcCert.links = filteredLinks;
        dvcChanged = true;
      }
    }
    if (dvcChanged) {
      dvcCert.updatedAt = nowIso;
      changedCertificates.push(dvcCert);
    }
  }

  // 5. Update About Me location & social_location link from Honnali, Davanagere -> Shimoga (leave academic records untouched)
  if (store.profile && Array.isArray(store.profile.aboutParagraphs)) {
    let profileUpdated = false;
    store.profile.aboutParagraphs = store.profile.aboutParagraphs.map((p) => {
      if (typeof p === 'string' && /Honnali,\s*Davanagere/i.test(p)) {
        profileUpdated = true;
        return p.replace(/Honnali,\s*Davanagere/gi, 'Shimoga');
      }
      return p;
    });
    if (profileUpdated) {
      store.profile.updatedAt = nowIso;
      changedProfile = true;
    }
  }
  const locLink = (store.socialLinks || []).find((l) => l.id === 'social_location');
  if (
    locLink &&
    (/Honnali/i.test(locLink.title || '') || /Honnali/i.test(locLink.url || ''))
  ) {
    locLink.title = 'Shimoga, Karnataka, India';
    locLink.url = 'https://www.google.com/maps/search/?api=1&query=Shimoga+Karnataka+India';
    locLink.updatedAt = nowIso;
    changedSocialLinks.push(locLink);
  }

  if (
    changedResume ||
    changedProfile ||
    changedSocialLinks.length > 0 ||
    changedQualifications.length > 0 ||
    changedProjects.length > 0 ||
    changedCertificates.length > 0
  ) {
    store.lastUpdated = nowIso;
  }

  return {
    changedResume,
    changedProfile,
    changedSocialLinks,
    changedQualifications,
    changedProjects,
    changedCertificates,
    newlyAppliedKeys,
  };
}

function loadLocalStoreFile(): PortfolioStore {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (fs.existsSync(STORE_FILE)) {
      const content = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed.projects && parsed.certificates) {
        const { store, repaired } = normalizeStoreFields(parsed);
        const appliedKeys = new Set<string>(
          Array.isArray(parsed.appliedMigrations) ? parsed.appliedMigrations : []
        );
        const migrated = applyContentMigrationsInMemory(store, appliedKeys);
        if (
          repaired ||
          migrated.changedResume ||
          migrated.changedProfile ||
          migrated.changedSocialLinks.length > 0 ||
          migrated.changedQualifications.length > 0 ||
          migrated.changedProjects.length > 0 ||
          migrated.changedCertificates.length > 0 ||
          migrated.newlyAppliedKeys.length > 0
        ) {
          (store as any).appliedMigrations = Array.from(appliedKeys);
          writeLocalStoreFile(store);
        }
        return store;
      }
    }
  } catch (err) {
    console.error('[Store] Error reading local store file:', err);
  }

  const store = initializeDefaultStore();
  (store as any).appliedMigrations = [
    FEATURED_PROJECTS_MIGRATION_KEY,
    ATTACHED_RESUME_MIGRATION_KEY,
    PUBLICATION_DVC_MIGRATION_KEY,
  ];
  writeLocalStoreFile(store);
  return store;
}

function writeLocalStoreFile(store: PortfolioStore): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STORE_FILE, JSON.stringify(store, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Store] Non-fatal local cache write failure:', err);
  }
}

export function getStorageStatus(): PersistenceStatus {
  return getPersistenceStatus();
}

export async function initStorage(): Promise<PortfolioStore> {
  if (_storageInitialized && _activeStore) {
    return _activeStore;
  }

  initFirestoreAdmin();
  const localSeed = loadLocalStoreFile();

  if (!isFirestoreAdminReady()) {
    _activeStore = localSeed;
    _storageInitialized = true;
    return _activeStore;
  }

  try {
    const [
      metaDoc,
      migrationsDoc,
      profileDoc,
      resumeDoc,
      projectsDocs,
      certificatesDocs,
      qualificationsDocs,
      skillsDocs,
      socialLinksDocs,
      experiencesDocs,
      siteSettingsDoc,
      mediaDocs,
      messagesDocs,
      analyticsDocs,
    ] = await Promise.all([
      readFirestoreDoc<{ lastUpdated?: string; analyticsResetAt?: number; seededAt?: string }>(
        'system_config',
        'portfolio_meta'
      ),
      readFirestoreDoc<{ keys?: string[] }>('system_config', 'content_migrations'),
      readFirestoreDoc<ProfileData>('profile', 'main'),
      readFirestoreDoc<ResumeData>('resume', 'main'),
      readFirestoreCollection<ProjectItem>('projects'),
      readFirestoreCollection<CertificateItem>('certificates'),
      readFirestoreCollection<QualificationItem>('qualifications'),
      readFirestoreCollection<SkillCategoryItem>('skills'),
      readFirestoreCollection<SocialLinkItem>('socialLinks'),
      readFirestoreCollection<ExperienceItem>('experiences'),
      readFirestoreDoc<SiteSettings>('site_settings', 'main'),
      readFirestoreCollection<MediaAssetRecord>('media_assets'),
      readFirestoreCollection<ContactMessage>('messages'),
      readFirestoreCollection<AnalyticsEvent>('analytics_events'),
    ]);

    const hasExistingFirestoreData = Boolean(
      metaDoc ||
        profileDoc ||
        resumeDoc ||
        projectsDocs.length > 0 ||
        certificatesDocs.length > 0 ||
        qualificationsDocs.length > 0 ||
        skillsDocs.length > 0 ||
        socialLinksDocs.length > 0 ||
        experiencesDocs.length > 0 ||
        siteSettingsDoc ||
        mediaDocs.length > 0 ||
        messagesDocs.length > 0
    );

    if (hasExistingFirestoreData) {
      const hydratedRaw: any = {
        projects: projectsDocs.sort((a, b) => (a.order || 999) - (b.order || 999)),
        certificates: certificatesDocs.sort((a, b) => (a.order || 999) - (b.order || 999)),
        qualifications:
          qualificationsDocs.length > 0
            ? qualificationsDocs.sort((a, b) => (a.order || 999) - (b.order || 999))
            : localSeed.qualifications,
        skillCategories:
          skillsDocs.length > 0
            ? skillsDocs.sort((a, b) => (a.order || 999) - (b.order || 999))
            : localSeed.skillCategories,
        socialLinks:
          socialLinksDocs.length > 0
            ? socialLinksDocs.sort((a, b) => (a.order || 999) - (b.order || 999))
            : localSeed.socialLinks,
        experiences: experiencesDocs.sort((a, b) => (a.order || 999) - (b.order || 999)),
        siteSettings: siteSettingsDoc
          ? { ...DEFAULT_SITE_SETTINGS, ...siteSettingsDoc, id: 'main' }
          : localSeed.siteSettings || { ...DEFAULT_SITE_SETTINGS },
        profile: profileDoc ? { ...profileDoc, id: 'main' } : localSeed.profile,
        resume: resumeDoc ? { ...resumeDoc, id: 'main' } : localSeed.resume,
        mediaAssets: mediaDocs.sort(
          (a, b) =>
            new Date(b.updatedAt || b.createdAt || 0).getTime() -
            new Date(a.updatedAt || a.createdAt || 0).getTime()
        ),
        messages: messagesDocs.sort(
          (a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime()
        ),
        analyticsEvents: analyticsDocs
          .sort((a, b) => new Date(a.timestamp || 0).getTime() - new Date(b.timestamp || 0).getTime())
          .slice(-5000),
        ...(typeof metaDoc?.analyticsResetAt === 'number'
          ? { analyticsResetAt: metaDoc.analyticsResetAt }
          : {}),
        lastUpdated: metaDoc?.lastUpdated || new Date().toISOString(),
      };

      const { store } = normalizeStoreFields(hydratedRaw);
      const appliedKeys = new Set<string>(
        Array.isArray(migrationsDoc?.keys) ? migrationsDoc.keys : []
      );
      const migrated = applyContentMigrationsInMemory(store, appliedKeys);

      if (
        migrated.changedResume ||
        migrated.changedProfile ||
        migrated.changedSocialLinks.length > 0 ||
        migrated.changedQualifications.length > 0 ||
        migrated.changedProjects.length > 0 ||
        migrated.changedCertificates.length > 0 ||
        migrated.newlyAppliedKeys.length > 0
      ) {
        const ops: Array<
          | { type: 'set'; collection: string; id: string; data: Record<string, any> }
          | { type: 'delete'; collection: string; id: string }
        > = [];
        if (migrated.changedResume) {
          ops.push({ type: 'set', collection: 'resume', id: 'main', data: store.resume });
        }
        if (migrated.changedProfile) {
          ops.push({ type: 'set', collection: 'profile', id: 'main', data: store.profile });
        }
        for (const sl of migrated.changedSocialLinks) {
          ops.push({ type: 'set', collection: 'socialLinks', id: sl.id, data: sl });
        }
        for (const q of migrated.changedQualifications) {
          ops.push({ type: 'set', collection: 'qualifications', id: q.id, data: q });
        }
        for (const p of migrated.changedProjects) {
          ops.push({ type: 'set', collection: 'projects', id: p.id, data: p });
        }
        for (const c of migrated.changedCertificates) {
          ops.push({ type: 'set', collection: 'certificates', id: c.id, data: c });
        }
        ops.push({
          type: 'set',
          collection: 'system_config',
          id: 'content_migrations',
          data: { keys: Array.from(appliedKeys), updatedAt: store.lastUpdated },
        });
        ops.push({
          type: 'set',
          collection: 'system_config',
          id: 'portfolio_meta',
          data: {
            lastUpdated: store.lastUpdated,
            ...(typeof store.analyticsResetAt === 'number'
              ? { analyticsResetAt: store.analyticsResetAt }
              : {}),
          },
        });
        await commitFirestoreBatchOps(ops);
        console.log(
          `[Store] Applied Cloud Firestore content updates (resume=${migrated.changedResume}, quals=${migrated.changedQualifications.length}, projects=${migrated.changedProjects.length}, certs=${migrated.changedCertificates.length}).`
        );
      }

      (store as any).appliedMigrations = Array.from(appliedKeys);
      _activeStore = store;
      _storageInitialized = true;
      writeLocalStoreFile(store);
      console.log(
        `[Store] Hydrated from Cloud Firestore (${store.projects.length} projects, ${store.certificates.length} certificates, ${store.mediaAssets?.length || 0} media assets).`
      );
      return store;
    }

    // Fresh Cloud Firestore instance: seed once from initial defaults/local seed
    await syncStoreToFirestoreInternal(localSeed, true);
    await upsertFirestoreDoc('system_config', 'content_migrations', {
      keys: [
        FEATURED_PROJECTS_MIGRATION_KEY,
        ATTACHED_RESUME_MIGRATION_KEY,
        PUBLICATION_DVC_MIGRATION_KEY,
      ],
      updatedAt: localSeed.lastUpdated,
    });
    _activeStore = localSeed;
    _storageInitialized = true;
    console.log('[Store] Seeded fresh Cloud Firestore database from portfolio defaults.');
    return localSeed;
  } catch (err) {
    console.error('[Store] Failed hydrating from Cloud Firestore, falling back to local file:', err);
    _activeStore = localSeed;
    _storageInitialized = true;
    return localSeed;
  }
}

async function syncStoreToFirestoreInternal(store: PortfolioStore, forceAll = false): Promise<void> {
  if (!isFirestoreAdminReady()) return;

  const ops: Array<
    | { type: 'set'; collection: string; id: string; data: Record<string, any> }
    | { type: 'delete'; collection: string; id: string }
  > = [];

  if (forceAll) {
    ops.push({ type: 'set', collection: 'profile', id: 'main', data: { ...store.profile, id: 'main' } });
    ops.push({ type: 'set', collection: 'resume', id: 'main', data: { ...store.resume, id: 'main' } });
    if (store.siteSettings) {
      ops.push({ type: 'set', collection: 'site_settings', id: 'main', data: { ...store.siteSettings, id: 'main' } });
    }
    for (const p of store.projects) {
      if (p.id) ops.push({ type: 'set', collection: 'projects', id: p.id, data: p });
    }
    for (const c of store.certificates) {
      if (c.id) ops.push({ type: 'set', collection: 'certificates', id: c.id, data: c });
    }
    for (const q of store.qualifications) {
      if (q.id) ops.push({ type: 'set', collection: 'qualifications', id: q.id, data: q });
    }
    for (const e of store.experiences || []) {
      if (e.id) ops.push({ type: 'set', collection: 'experiences', id: e.id, data: e });
    }
    for (const s of store.skillCategories) {
      if (s.id) ops.push({ type: 'set', collection: 'skills', id: s.id, data: s });
    }
    for (const l of store.socialLinks) {
      if (l.id) ops.push({ type: 'set', collection: 'socialLinks', id: l.id, data: l });
    }
    for (const m of store.mediaAssets || []) {
      if (m.id) ops.push({ type: 'set', collection: 'media_assets', id: m.id, data: m });
    }
    for (const msg of store.messages || []) {
      if (msg.id) ops.push({ type: 'set', collection: 'messages', id: msg.id, data: msg });
    }
    ops.push({
      type: 'set',
      collection: 'system_config',
      id: 'portfolio_meta',
      data: {
        lastUpdated: store.lastUpdated || new Date().toISOString(),
        ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
        seededAt: new Date().toISOString(),
      },
    });
    await commitFirestoreBatchOps(ops);
    return;
  }

  // Non-destructive sync: only fill missing collections/docs
  const [profileDoc, resumeDoc, siteSettingsDoc, projDocs, certDocs, qualDocs, expDocs, skillDocs, socialDocs] = await Promise.all([
    readFirestoreDoc('profile', 'main'),
    readFirestoreDoc('resume', 'main'),
    readFirestoreDoc('site_settings', 'main'),
    readFirestoreCollection('projects'),
    readFirestoreCollection('certificates'),
    readFirestoreCollection('qualifications'),
    readFirestoreCollection('experiences'),
    readFirestoreCollection('skills'),
    readFirestoreCollection('socialLinks'),
  ]);

  if (!profileDoc && store.profile) {
    ops.push({ type: 'set', collection: 'profile', id: 'main', data: { ...store.profile, id: 'main' } });
  }
  if (!resumeDoc && store.resume) {
    ops.push({ type: 'set', collection: 'resume', id: 'main', data: { ...store.resume, id: 'main' } });
  }
  if (!siteSettingsDoc && store.siteSettings) {
    ops.push({ type: 'set', collection: 'site_settings', id: 'main', data: { ...store.siteSettings, id: 'main' } });
  }
  if (projDocs.length === 0) {
    for (const p of store.projects) {
      if (p.id) ops.push({ type: 'set', collection: 'projects', id: p.id, data: p });
    }
  }
  if (certDocs.length === 0) {
    for (const c of store.certificates) {
      if (c.id) ops.push({ type: 'set', collection: 'certificates', id: c.id, data: c });
    }
  }
  if (qualDocs.length === 0) {
    for (const q of store.qualifications) {
      if (q.id) ops.push({ type: 'set', collection: 'qualifications', id: q.id, data: q });
    }
  }
  if (expDocs.length === 0) {
    for (const e of store.experiences || []) {
      if (e.id) ops.push({ type: 'set', collection: 'experiences', id: e.id, data: e });
    }
  }
  if (skillDocs.length === 0) {
    for (const s of store.skillCategories) {
      if (s.id) ops.push({ type: 'set', collection: 'skills', id: s.id, data: s });
    }
  }
  if (socialDocs.length === 0) {
    for (const l of store.socialLinks) {
      if (l.id) ops.push({ type: 'set', collection: 'socialLinks', id: l.id, data: l });
    }
  }

  ops.push({
    type: 'set',
    collection: 'system_config',
    id: 'portfolio_meta',
    data: {
      lastUpdated: store.lastUpdated || new Date().toISOString(),
      ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
    },
  });

  await commitFirestoreBatchOps(ops);
}

export async function seedPortfolioStoreToFirestore(force = false): Promise<PortfolioStore> {
  const store = loadStore();
  if (force) {
    const defaults = initializeDefaultStore();
    store.projects = defaults.projects;
    store.certificates = defaults.certificates;
    store.qualifications = defaults.qualifications;
    store.skillCategories = defaults.skillCategories;
    store.socialLinks = defaults.socialLinks;
  }
  store.lastUpdated = new Date().toISOString();
  await syncStoreToFirestoreInternal(store, force);
  writeLocalStoreFile(store);
  return store;
}

export function loadStore(): PortfolioStore {
  if (_activeStore) {
    return _activeStore;
  }
  const local = loadLocalStoreFile();
  _activeStore = local;
  return local;
}

export function saveStore(store: PortfolioStore): void {
  store.lastUpdated = new Date().toISOString();
  _activeStore = store;
  writeLocalStoreFile(store);
}

async function touchFirestoreMeta(store: PortfolioStore): Promise<void> {
  if (!isFirestoreAdminReady()) return;
  await upsertFirestoreDoc('system_config', 'portfolio_meta', {
    lastUpdated: store.lastUpdated,
    ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
  });
}

export async function persistCollectionItem(
  collectionName:
    | 'projects'
    | 'certificates'
    | 'qualifications'
    | 'skills'
    | 'socialLinks'
    | 'experiences'
    | 'media_assets'
    | 'messages',
  docId: string,
  data: Record<string, any>
): Promise<void> {
  const store = loadStore();
  const nextUpdated = new Date().toISOString();
  if (isFirestoreAdminReady()) {
    await commitFirestoreBatchOps([
      { type: 'set', collection: collectionName, id: docId, data },
      {
        type: 'set',
        collection: 'system_config',
        id: 'portfolio_meta',
        data: {
          lastUpdated: nextUpdated,
          ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
        },
      },
    ]);
  }
  store.lastUpdated = nextUpdated;
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function removeCollectionItem(
  collectionName:
    | 'projects'
    | 'certificates'
    | 'qualifications'
    | 'skills'
    | 'socialLinks'
    | 'experiences'
    | 'media_assets'
    | 'messages',
  docId: string
): Promise<void> {
  const store = loadStore();
  const nextUpdated = new Date().toISOString();
  if (isFirestoreAdminReady()) {
    await commitFirestoreBatchOps([
      { type: 'delete', collection: collectionName, id: docId },
      {
        type: 'set',
        collection: 'system_config',
        id: 'portfolio_meta',
        data: {
          lastUpdated: nextUpdated,
          ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
        },
      },
    ]);
  }
  store.lastUpdated = nextUpdated;
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function persistProfileInStore(profile: ProfileData): Promise<void> {
  const store = loadStore();
  const nextUpdated = new Date().toISOString();
  const cleanProfile = { ...profile, id: 'main' };
  if (isFirestoreAdminReady()) {
    await commitFirestoreBatchOps([
      { type: 'set', collection: 'profile', id: 'main', data: cleanProfile },
      {
        type: 'set',
        collection: 'system_config',
        id: 'portfolio_meta',
        data: {
          lastUpdated: nextUpdated,
          ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
        },
      },
    ]);
  }
  store.profile = cleanProfile;
  store.lastUpdated = nextUpdated;
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function persistResumeInStore(resume: ResumeData): Promise<void> {
  const store = loadStore();
  const nextUpdated = new Date().toISOString();
  const cleanResume = { ...resume, id: 'main' };
  if (isFirestoreAdminReady()) {
    await commitFirestoreBatchOps([
      { type: 'set', collection: 'resume', id: 'main', data: cleanResume },
      {
        type: 'set',
        collection: 'system_config',
        id: 'portfolio_meta',
        data: {
          lastUpdated: nextUpdated,
          ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
        },
      },
    ]);
  }
  store.resume = cleanResume;
  store.lastUpdated = nextUpdated;
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function persistSiteSettingsInStore(settings: SiteSettings): Promise<void> {
  const store = loadStore();
  const nextUpdated = new Date().toISOString();
  const cleanSettings: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    ...settings,
    id: 'main',
    updatedAt: nextUpdated,
  };
  if (isFirestoreAdminReady()) {
    await commitFirestoreBatchOps([
      { type: 'set', collection: 'site_settings', id: 'main', data: cleanSettings },
      {
        type: 'set',
        collection: 'system_config',
        id: 'portfolio_meta',
        data: {
          lastUpdated: nextUpdated,
          ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
        },
      },
    ]);
  }
  store.siteSettings = cleanSettings;
  store.lastUpdated = nextUpdated;
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function replaceSkillCategoriesInStore(
  categories: SkillCategoryItem[]
): Promise<void> {
  const store = loadStore();
  const nextUpdated = new Date().toISOString();
  if (isFirestoreAdminReady()) {
    const existing = await readFirestoreCollection<SkillCategoryItem>('skills');
    const keepIds = new Set(categories.map((c) => c.id));
    const ops: Array<
      | { type: 'set'; collection: string; id: string; data: Record<string, any> }
      | { type: 'delete'; collection: string; id: string }
    > = [];
    for (const oldCat of existing) {
      if (!keepIds.has(oldCat.id)) {
        ops.push({ type: 'delete', collection: 'skills', id: oldCat.id });
      }
    }
    for (const cat of categories) {
      if (cat.id) {
        ops.push({ type: 'set', collection: 'skills', id: cat.id, data: cat });
      }
    }
    ops.push({
      type: 'set',
      collection: 'system_config',
      id: 'portfolio_meta',
      data: {
        lastUpdated: nextUpdated,
        ...(typeof store.analyticsResetAt === 'number' ? { analyticsResetAt: store.analyticsResetAt } : {}),
      },
    });
    await commitFirestoreBatchOps(ops);
  }
  store.skillCategories = categories;
  store.lastUpdated = nextUpdated;
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function appendAnalyticsEventsToStore(newEvents: AnalyticsEvent[]): Promise<void> {
  const store = loadStore();
  if (!store.analyticsEvents) store.analyticsEvents = [];

  if (isFirestoreAdminReady() && newEvents.length > 0) {
    await commitFirestoreBatchOps(
      newEvents.map((evt) => ({
        type: 'set' as const,
        collection: 'analytics_events',
        id: evt.id,
        data: evt,
      }))
    );
  }

  store.analyticsEvents.push(...newEvents);
  if (store.analyticsEvents.length > 5000) {
    store.analyticsEvents = store.analyticsEvents.slice(-5000);
  }
  store.lastUpdated = new Date().toISOString();
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function deleteAnalyticsEventsByIds(ids: string[]): Promise<void> {
  const store = loadStore();
  if (isFirestoreAdminReady() && ids.length > 0) {
    await commitFirestoreBatchOps(
      ids.map((id) => ({
        type: 'delete' as const,
        collection: 'analytics_events',
        id,
      }))
    );
  }
  const idSet = new Set(ids);
  store.analyticsEvents = (store.analyticsEvents || []).filter((e) => !idSet.has(e.id));
  store.lastUpdated = new Date().toISOString();
  _activeStore = store;
  writeLocalStoreFile(store);
}

export async function resetAnalyticsEventsInStore(resetAt: number): Promise<number> {
  const store = loadStore();
  const prevEvents = store.analyticsEvents || [];
  const clearedCount = prevEvents.length;

  if (isFirestoreAdminReady()) {
    const existingDocs = await readFirestoreCollection<{ id: string }>('analytics_events');
    const ops: Array<
      | { type: 'set'; collection: string; id: string; data: Record<string, any> }
      | { type: 'delete'; collection: string; id: string }
    > = existingDocs.map((d) => ({
      type: 'delete',
      collection: 'analytics_events',
      id: d.id,
    }));
    ops.push({
      type: 'set',
      collection: 'system_config',
      id: 'portfolio_meta',
      data: {
        lastUpdated: new Date().toISOString(),
        analyticsResetAt: resetAt,
      },
    });
    await commitFirestoreBatchOps(ops);
  }

  store.analyticsEvents = [];
  store.analyticsResetAt = resetAt;
  store.lastUpdated = new Date().toISOString();
  _activeStore = store;
  writeLocalStoreFile(store);
  await touchFirestoreMeta(store).catch(() => {});
  return clearedCount;
}

export async function deleteMediaByPublicIdInStore(cleanPublicId: string): Promise<void> {
  const store = loadStore();
  const list = store.mediaAssets || [];
  const matchingIds = list
    .filter((m) => m.publicId === cleanPublicId || m.storagePath === cleanPublicId)
    .map((m) => m.id);

  if (matchingIds.length === 0) return;

  if (isFirestoreAdminReady()) {
    await commitFirestoreBatchOps(
      matchingIds.map((id) => ({
        type: 'delete' as const,
        collection: 'media_assets',
        id,
      }))
    );
  }

  store.mediaAssets = list.filter(
    (m) => m.publicId !== cleanPublicId && m.storagePath !== cleanPublicId
  );
  store.lastUpdated = new Date().toISOString();
  _activeStore = store;
  writeLocalStoreFile(store);
}

