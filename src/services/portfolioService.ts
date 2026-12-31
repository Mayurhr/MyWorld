import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  query,
  where,
  writeBatch,
} from 'firebase/firestore';
import { Certificate, Project } from '../types';
import bundledCertificates from '../data/certificates.json';
import { projects as bundledProjects } from '../data/projects';
import { sortCertificatesByPriority } from './certificateService';
import {
  DEFAULT_QUALIFICATIONS,
  DEFAULT_SKILL_CATEGORIES,
  DEFAULT_SOCIAL_LINKS,
  DEFAULT_EXPERIENCES,
  DEFAULT_SITE_SETTINGS,
  QualificationItem,
  SkillCategoryItem,
  SkillItem,
  SocialLinkItem,
  ExperienceItem,
  SiteSettings,
} from '../data/portfolioDefaults';
import {
  auth,
  db,
  isFirebaseAuthorizedAdmin,
  OperationType,
  handleFirestoreError,
} from './firebase';

export type {
  QualificationItem,
  SkillCategoryItem,
  SkillItem,
  SocialLinkItem,
  ExperienceItem,
  SiteSettings,
};

export { DEFAULT_SITE_SETTINGS };

export const PORTFOLIO_UPDATED_EVENT = 'portfolio-data-updated';

export function dispatchPortfolioUpdated(scope = 'all'): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PORTFOLIO_UPDATED_EVENT, {
        detail: { scope, at: Date.now() },
      })
    );
  }
}

export function isFirestoreCloudConnected(): boolean {
  return isFirebaseAuthorizedAdmin(auth.currentUser);
}

export function getPersistenceSummary(): {
  cloudConnected: boolean;
  email: string | null;
} {
  const user = auth.currentUser;
  const connected = isFirebaseAuthorizedAdmin(user);
  return {
    cloudConnected: connected,
    email: connected ? user?.email || null : null,
  };
}

export interface ProjectItem extends Project {
  id: string;
  publicId?: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  storagePath?: string;
  status: 'draft' | 'published';
  order: number;
  featured?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CertificateItem extends Certificate {
  id: string;
  cloudinaryUrl?: string;
  publicId?: string;
  cloudinaryResourceType?: 'image' | 'raw' | 'video';
  directPdfDelivery?: boolean;
  storagePath?: string;
  status: 'draft' | 'published';
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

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

function getAuthHeaders(): Record<string, string> {
  const token = sessionStorage.getItem('admin_session_token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return value;
}

function canWriteFirestoreAsAdmin(): boolean {
  return isFirebaseAuthorizedAdmin(auth.currentUser);
}

/**
 * Ensures a Firestore collection has the baseline records from the backend store
 * before single-item admin edits are written, preventing partial-collection shadowing.
 */
async function ensureCollectionSeededInFirestore(
  collectionName:
    | 'projects'
    | 'certificates'
    | 'qualifications'
    | 'skills'
    | 'socialLinks'
    | 'experiences'
): Promise<void> {
  if (!canWriteFirestoreAsAdmin()) return;

  try {
    const existingSnap = await getDocs(collection(db, collectionName));
    if (!existingSnap.empty) return;

    const endpointMap: Record<typeof collectionName, string> = {
      projects: '/api/admin/projects',
      certificates: '/api/admin/certificates',
      qualifications: '/api/admin/qualifications',
      skills: '/api/admin/skills',
      socialLinks: '/api/admin/social-links',
      experiences: '/api/admin/experiences',
    };

    const res = await fetch(endpointMap[collectionName], {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) return;

    const items = await res.json();
    if (!Array.isArray(items) || items.length === 0) return;

    const batch = writeBatch(db);
    for (const item of items) {
      if (item?.id) {
        batch.set(doc(db, collectionName, item.id), stripUndefinedDeep(item));
      }
    }
    await batch.commit();
  } catch (err) {
    console.warn(`[Firestore] Pre-seed check for ${collectionName} skipped:`, err);
  }
}

function getMaxUpdatedTime(items: Array<{ updatedAt?: string; createdAt?: string }>): number {
  let maxTs = 0;
  for (const item of items) {
    const raw = item?.updatedAt || item?.createdAt;
    if (raw) {
      const ts = new Date(raw).getTime();
      if (Number.isFinite(ts) && ts > maxTs) {
        maxTs = ts;
      }
    }
  }
  return maxTs;
}

function shouldPreferApiList<T extends { updatedAt?: string; createdAt?: string }>(
  fsList: T[],
  apiList: T[],
  apiResOk = false
): boolean {
  if (apiList.length === 0 && fsList.length === 0) {
    return apiResOk;
  }
  if (fsList.length === 0 && apiList.length > 0) {
    return true;
  }
  if (apiList.length === 0 && fsList.length > 0) {
    // Never let an empty/ephemeral server fallback hide populated Firestore records
    return false;
  }
  const fsMax = getMaxUpdatedTime(fsList);
  const apiMax = getMaxUpdatedTime(apiList);
  // Only prefer the server list when it has a strictly newer updatedAt timestamp.
  // Never fall back to apiList just because apiList.length > fsList.length,
  // which would resurrect items deleted from Cloud Firestore from stale local JSON.
  return apiMax > fsMax;
}

export interface StorageStatus {
  mode: 'firestore' | 'local-fallback';
  configured: boolean;
  projectId: string | null;
  databaseId: string | null;
  reason?: string;
  authConfigured?: boolean;
  mediaStorage?: string;
}

export async function getStorageStatus(): Promise<StorageStatus> {
  const res = await fetch('/api/admin/storage-status', {
    method: 'GET',
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error('Failed to fetch persistence status');
  }
  return res.json();
}

// ==========================================
// Projects API
// ==========================================

export async function getProjects(includeDrafts = false): Promise<ProjectItem[]> {
  let fsList: ProjectItem[] = [];
  let apiList: ProjectItem[] = [];
  let apiResOk = false;

  await Promise.all([
    (async () => {
      try {
        const isAdminReader = includeDrafts && canWriteFirestoreAsAdmin();
        const q = isAdminReader
          ? collection(db, 'projects')
          : query(collection(db, 'projects'), where('status', '==', 'published'));
        const snap = await getDocs(q);
        if (!snap.empty) {
          fsList = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ProjectItem, 'id'>),
            }))
            .sort((a, b) => (a.order || 999) - (b.order || 999));
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.LIST, 'projects');
        }
        console.warn('[getProjects] Firestore read fallback to API:', err);
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/projects' : '/api/public/projects';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.ok) {
          apiResOk = true;
          const data = await res.json();
          if (Array.isArray(data)) {
            apiList = data;
          }
        }
      } catch (err) {
        console.warn('[getProjects] API fetch failed:', err);
      }
    })(),
  ]);

  if (shouldPreferApiList(fsList, apiList, apiResOk)) {
    return apiList;
  }
  if (fsList.length > 0) {
    return fsList;
  }
  if (apiList.length > 0) {
    return apiList;
  }
  if (apiResOk) {
    return [];
  }

  return bundledProjects.map((p, idx) => ({
    id: `bundled-proj-${idx}`,
    ...p,
    status: 'published',
    order: idx + 1,
    featured: typeof p.featured === 'boolean' ? p.featured : idx < 3,
  }));
}

export async function saveProject(project: Partial<ProjectItem>): Promise<string> {
  const res = await fetch('/api/admin/projects', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(project),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save project' }));
    throw new Error(err.error || 'Failed to save project');
  }

  const data = await res.json();
  const savedProject: ProjectItem = data.project;
  const id = savedProject?.id || project.id || '';

  if (canWriteFirestoreAsAdmin() && id) {
    await ensureCollectionSeededInFirestore('projects');
    try {
      await setDoc(doc(db, 'projects', id), stripUndefinedDeep(savedProject));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `projects/${id}`);
    }
  }

  dispatchPortfolioUpdated('projects');
  return id;
}

export async function deleteProject(projectId: string): Promise<void> {
  const res = await fetch(`/api/admin/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete project' }));
    throw new Error(err.error || 'Failed to delete project');
  }

  if (canWriteFirestoreAsAdmin() && projectId) {
    await ensureCollectionSeededInFirestore('projects');
    try {
      await deleteDoc(doc(db, 'projects', projectId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
    }
  }
  dispatchPortfolioUpdated('projects');
}

// ==========================================
// Certificates API
// ==========================================

export async function getCertificates(includeDrafts = false): Promise<CertificateItem[]> {
  let fsList: CertificateItem[] = [];
  let apiList: CertificateItem[] = [];
  let apiResOk = false;

  await Promise.all([
    (async () => {
      try {
        const isAdminReader = includeDrafts && canWriteFirestoreAsAdmin();
        const q = isAdminReader
          ? collection(db, 'certificates')
          : query(collection(db, 'certificates'), where('status', '==', 'published'));
        const snap = await getDocs(q);
        if (!snap.empty) {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CertificateItem, 'id'>),
          }));
          fsList = sortCertificatesByPriority(list) as CertificateItem[];
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.LIST, 'certificates');
        }
        console.warn('[getCertificates] Firestore read fallback to API:', err);
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/certificates' : '/api/public/certificates';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });

        if (res.ok) {
          apiResOk = true;
          const data = await res.json();
          if (Array.isArray(data)) {
            apiList = sortCertificatesByPriority(data) as CertificateItem[];
          }
        }
      } catch (err) {
        console.warn('[getCertificates] API fetch failed:', err);
      }
    })(),
  ]);

  if (shouldPreferApiList(fsList, apiList, apiResOk)) {
    return apiList;
  }
  if (fsList.length > 0) {
    return fsList;
  }
  if (apiList.length > 0) {
    return apiList;
  }
  if (apiResOk) {
    return [];
  }

  const authoritative = sortCertificatesByPriority(bundledCertificates as Certificate[]);
  return authoritative.map((c, idx) => ({
    id: `bundled-cert-${idx}`,
    ...c,
    status: 'published',
    order: idx + 1,
  }));
}

export async function saveCertificate(cert: Partial<CertificateItem>): Promise<string> {
  const res = await fetch('/api/admin/certificates', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(cert),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save certificate' }));
    throw new Error(err.error || 'Failed to save certificate');
  }

  const data = await res.json();
  const savedCert: CertificateItem = data.certificate;
  const id = savedCert?.id || cert.id || '';

  if (canWriteFirestoreAsAdmin() && id) {
    await ensureCollectionSeededInFirestore('certificates');
    try {
      await setDoc(doc(db, 'certificates', id), stripUndefinedDeep(savedCert));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `certificates/${id}`);
    }
  }

  dispatchPortfolioUpdated('certificates');
  return id;
}

export async function deleteCertificate(certId: string): Promise<void> {
  const res = await fetch(`/api/admin/certificates/${encodeURIComponent(certId)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete certificate' }));
    throw new Error(err.error || 'Failed to delete certificate');
  }

  if (canWriteFirestoreAsAdmin() && certId) {
    await ensureCollectionSeededInFirestore('certificates');
    try {
      await deleteDoc(doc(db, 'certificates', certId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `certificates/${certId}`);
    }
  }
  dispatchPortfolioUpdated('certificates');
}

// ==========================================
// Qualifications Management API
// ==========================================

export async function getQualifications(includeDrafts = false): Promise<QualificationItem[]> {
  let fsList: QualificationItem[] = [];
  let apiList: QualificationItem[] = [];
  let apiResOk = false;

  await Promise.all([
    (async () => {
      try {
        const isAdminReader = includeDrafts && canWriteFirestoreAsAdmin();
        const q = isAdminReader
          ? collection(db, 'qualifications')
          : query(collection(db, 'qualifications'), where('status', '==', 'published'));
        const snap = await getDocs(q);
        if (!snap.empty) {
          fsList = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<QualificationItem, 'id'>),
            }))
            .sort((a, b) => (a.order || 999) - (b.order || 999));
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.LIST, 'qualifications');
        }
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/qualifications' : '/api/public/qualifications';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });

        if (res.ok) {
          apiResOk = true;
          const data = await res.json();
          if (Array.isArray(data)) {
            apiList = data;
          }
        }
      } catch (err) {
        console.warn('[getQualifications] API fetch failed:', err);
      }
    })(),
  ]);

  if (shouldPreferApiList(fsList, apiList, apiResOk)) {
    return apiList;
  }
  if (fsList.length > 0) {
    return fsList;
  }
  if (apiList.length > 0) {
    return apiList;
  }
  if (apiResOk) {
    return [];
  }

  return DEFAULT_QUALIFICATIONS;
}

export async function saveQualification(qualification: Partial<QualificationItem>): Promise<QualificationItem> {
  const res = await fetch('/api/admin/qualifications', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(qualification),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save qualification' }));
    throw new Error(err.error || 'Failed to save qualification');
  }

  const data = await res.json();
  const saved: QualificationItem = data.qualification;

  if (canWriteFirestoreAsAdmin() && saved?.id) {
    await ensureCollectionSeededInFirestore('qualifications');
    try {
      await setDoc(doc(db, 'qualifications', saved.id), stripUndefinedDeep(saved));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `qualifications/${saved.id}`);
    }
  }

  dispatchPortfolioUpdated('qualifications');
  return saved;
}

export async function reorderQualifications(
  mode: 'desktop' | 'mobile',
  orderedIds: string[]
): Promise<QualificationItem[]> {
  const res = await fetch('/api/admin/qualifications/reorder', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ mode, orderedIds }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to reorder qualifications' }));
    throw new Error(err.error || 'Failed to reorder qualifications');
  }

  const data = await res.json();
  const updatedList: QualificationItem[] = Array.isArray(data.qualifications)
    ? data.qualifications
    : [];

  if (canWriteFirestoreAsAdmin() && updatedList.length > 0) {
    await ensureCollectionSeededInFirestore('qualifications');
    try {
      const batch = writeBatch(db);
      for (const q of updatedList) {
        if (!q?.id) continue;
        batch.set(doc(db, 'qualifications', q.id), stripUndefinedDeep(q));
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'qualifications');
    }
  }

  dispatchPortfolioUpdated('qualifications');
  return updatedList;
}

export async function deleteQualification(id: string): Promise<void> {
  const res = await fetch(`/api/admin/qualifications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete qualification' }));
    throw new Error(err.error || 'Failed to delete qualification');
  }

  if (canWriteFirestoreAsAdmin() && id) {
    await ensureCollectionSeededInFirestore('qualifications');
    try {
      await deleteDoc(doc(db, 'qualifications', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `qualifications/${id}`);
    }
  }
  dispatchPortfolioUpdated('qualifications');
}

// ==========================================
// Skills Management API
// ==========================================

export async function getSkills(includeDrafts = false): Promise<SkillCategoryItem[]> {
  let fsList: SkillCategoryItem[] = [];
  let apiList: SkillCategoryItem[] = [];
  let apiResOk = false;

  await Promise.all([
    (async () => {
      try {
        const isAdminReader = includeDrafts && canWriteFirestoreAsAdmin();
        const q = isAdminReader
          ? collection(db, 'skills')
          : query(collection(db, 'skills'), where('status', '==', 'published'));
        const snap = await getDocs(q);
        if (!snap.empty) {
          fsList = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SkillCategoryItem, 'id'>),
            }))
            .sort((a, b) => (a.order || 999) - (b.order || 999));
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.LIST, 'skills');
        }
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/skills' : '/api/public/skills';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });

        if (res.ok) {
          apiResOk = true;
          const data = await res.json();
          if (Array.isArray(data)) {
            apiList = data;
          }
        }
      } catch (err) {
        console.warn('[getSkills] API fetch failed:', err);
      }
    })(),
  ]);

  if (shouldPreferApiList(fsList, apiList, apiResOk)) {
    return apiList;
  }
  if (fsList.length > 0) {
    return fsList;
  }
  if (apiList.length > 0) {
    return apiList;
  }
  if (apiResOk) {
    return [];
  }

  return DEFAULT_SKILL_CATEGORIES;
}

export async function saveSkillCategory(category: Partial<SkillCategoryItem>): Promise<SkillCategoryItem> {
  const res = await fetch('/api/admin/skill-category', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(category),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save skill category' }));
    throw new Error(err.error || 'Failed to save skill category');
  }

  const data = await res.json();
  const saved: SkillCategoryItem = data.category;

  if (canWriteFirestoreAsAdmin() && saved?.id) {
    await ensureCollectionSeededInFirestore('skills');
    try {
      await setDoc(doc(db, 'skills', saved.id), stripUndefinedDeep(saved));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `skills/${saved.id}`);
    }
  }

  dispatchPortfolioUpdated('skills');
  return saved;
}

export async function deleteSkillCategory(id: string): Promise<void> {
  const res = await fetch(`/api/admin/skill-category/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete skill category' }));
    throw new Error(err.error || 'Failed to delete skill category');
  }

  if (canWriteFirestoreAsAdmin() && id) {
    await ensureCollectionSeededInFirestore('skills');
    try {
      await deleteDoc(doc(db, 'skills', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `skills/${id}`);
    }
  }
  dispatchPortfolioUpdated('skills');
}

export async function saveSkill(categoryId: string, skill: Partial<SkillItem>): Promise<SkillItem> {
  const res = await fetch('/api/admin/skill', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ categoryId, skill }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save skill' }));
    throw new Error(err.error || 'Failed to save skill');
  }

  const data = await res.json();
  if (canWriteFirestoreAsAdmin() && data.category?.id) {
    await ensureCollectionSeededInFirestore('skills');
    try {
      await setDoc(doc(db, 'skills', data.category.id), stripUndefinedDeep(data.category));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `skills/${data.category.id}`);
    }
  }

  dispatchPortfolioUpdated('skills');
  return data.skill;
}

export async function deleteSkill(categoryId: string, skillId: string): Promise<void> {
  const res = await fetch('/api/admin/skill', {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ categoryId, skillId }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete skill' }));
    throw new Error(err.error || 'Failed to delete skill');
  }

  if (canWriteFirestoreAsAdmin() && categoryId) {
    await ensureCollectionSeededInFirestore('skills');
    try {
      const catDoc = await getDoc(doc(db, 'skills', categoryId));
      if (catDoc.exists()) {
        const catData = catDoc.data() as SkillCategoryItem;
        await setDoc(
          doc(db, 'skills', categoryId),
          stripUndefinedDeep({
            ...catData,
            skills: (catData.skills || []).filter((s) => s.id !== skillId),
          })
        );
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `skills/${categoryId}`);
    }
  }
  dispatchPortfolioUpdated('skills');
}

export async function saveAllSkillCategories(categories: SkillCategoryItem[]): Promise<void> {
  const res = await fetch('/api/admin/skills', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ categories }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save skills' }));
    throw new Error(err.error || 'Failed to save skills');
  }

  if (canWriteFirestoreAsAdmin()) {
    try {
      const batch = writeBatch(db);
      for (const cat of categories) {
        if (cat.id) {
          batch.set(doc(db, 'skills', cat.id), stripUndefinedDeep(cat));
        }
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'skills');
    }
  }
  dispatchPortfolioUpdated('skills');
}

// ==========================================
// Connect With Me / Social Links API
// ==========================================

export async function getSocialLinks(includeAll = false): Promise<SocialLinkItem[]> {
  let fsList: SocialLinkItem[] = [];
  let apiList: SocialLinkItem[] = [];
  let apiResOk = false;

  await Promise.all([
    (async () => {
      try {
        const isAdminReader = includeAll && canWriteFirestoreAsAdmin();
        const q = isAdminReader
          ? collection(db, 'socialLinks')
          : query(collection(db, 'socialLinks'), where('isActive', '==', true));
        const snap = await getDocs(q);
        if (!snap.empty) {
          fsList = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<SocialLinkItem, 'id'>),
            }))
            .sort((a, b) => (a.order || 999) - (b.order || 999));
        }
      } catch (err) {
        if (includeAll && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.LIST, 'socialLinks');
        }
      }
    })(),
    (async () => {
      try {
        const url = includeAll ? '/api/admin/social-links' : '/api/public/social-links';
        const res = await fetch(url, {
          headers: includeAll ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });

        if (res.ok) {
          apiResOk = true;
          const data = await res.json();
          if (Array.isArray(data)) {
            apiList = data;
          }
        }
      } catch (err) {
        console.warn('[getSocialLinks] API fetch failed:', err);
      }
    })(),
  ]);

  if (shouldPreferApiList(fsList, apiList, apiResOk)) {
    return apiList;
  }
  if (fsList.length > 0) {
    return fsList;
  }
  if (apiList.length > 0) {
    return apiList;
  }
  if (apiResOk) {
    return [];
  }

  return DEFAULT_SOCIAL_LINKS;
}

export async function saveSocialLink(link: Partial<SocialLinkItem>): Promise<SocialLinkItem> {
  const res = await fetch('/api/admin/social-links', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(link),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save social link' }));
    throw new Error(err.error || 'Failed to save social link');
  }

  const data = await res.json();
  const saved: SocialLinkItem = data.link;

  if (canWriteFirestoreAsAdmin() && saved?.id) {
    await ensureCollectionSeededInFirestore('socialLinks');
    try {
      await setDoc(doc(db, 'socialLinks', saved.id), stripUndefinedDeep(saved));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `socialLinks/${saved.id}`);
    }
  }

  dispatchPortfolioUpdated('socialLinks');
  return saved;
}

export async function deleteSocialLink(id: string): Promise<void> {
  const res = await fetch(`/api/admin/social-links/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete social link' }));
    throw new Error(err.error || 'Failed to delete social link');
  }

  if (canWriteFirestoreAsAdmin() && id) {
    await ensureCollectionSeededInFirestore('socialLinks');
    try {
      await deleteDoc(doc(db, 'socialLinks', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `socialLinks/${id}`);
    }
  }
  dispatchPortfolioUpdated('socialLinks');
}

// ==========================================
// Profile & Resume API
// ==========================================

export async function getProfile(includeDrafts = false): Promise<ProfileData> {
  let fsProfile: ProfileData | null = null;
  let apiProfile: ProfileData | null = null;

  await Promise.all([
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'profile', 'main'));
        if (snap.exists()) {
          const data = snap.data() as ProfileData;
          if (data && data.name && (includeDrafts || data.status === 'published')) {
            fsProfile = { ...data, id: 'main' };
          }
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.GET, 'profile/main');
        }
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/profile' : '/api/public/profile';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.name && (includeDrafts || data.status === 'published')) {
            apiProfile = data;
          }
        }
      } catch (err) {
        console.warn('[getProfile] API fetch failed:', err);
      }
    })(),
  ]);

  if (fsProfile && apiProfile) {
    const fsTime = new Date((fsProfile as ProfileData).updatedAt || 0).getTime();
    const apiTime = new Date((apiProfile as ProfileData).updatedAt || 0).getTime();
    return apiTime > fsTime ? apiProfile : fsProfile;
  }

  return fsProfile || apiProfile || DEFAULT_PROFILE;
}

export async function saveProfile(profile: Partial<ProfileData>): Promise<ProfileData> {
  const res = await fetch('/api/admin/profile', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(profile),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save profile' }));
    throw new Error(err.error || 'Failed to save profile');
  }

  const data = await res.json();
  const savedProfile: ProfileData = { ...(data.profile || profile), id: 'main' };

  if (canWriteFirestoreAsAdmin()) {
    try {
      await setDoc(doc(db, 'profile', 'main'), stripUndefinedDeep(savedProfile));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'profile/main');
    }
  }

  dispatchPortfolioUpdated('profile');
  return savedProfile;
}

export async function getResume(includeDrafts = false): Promise<ResumeData> {
  let fsResume: ResumeData | null = null;
  let apiResume: ResumeData | null = null;

  await Promise.all([
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'resume', 'main'));
        if (snap.exists()) {
          const data = snap.data() as ResumeData;
          if (data && data.resumePdfUrl && (includeDrafts || data.status === 'published')) {
            fsResume = { ...data, id: 'main' };
          }
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          handleFirestoreError(err, OperationType.GET, 'resume/main');
        }
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/resume' : '/api/public/resume';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.resumePdfUrl && (includeDrafts || data.status === 'published')) {
            apiResume = data;
          }
        }
      } catch (err) {
        console.warn('[getResume] API fetch failed:', err);
      }
    })(),
  ]);

  if (fsResume && apiResume) {
    const fsTime = new Date((fsResume as ResumeData).updatedAt || 0).getTime();
    const apiTime = new Date((apiResume as ResumeData).updatedAt || 0).getTime();
    return apiTime > fsTime ? apiResume : fsResume;
  }

  return fsResume || apiResume || DEFAULT_RESUME;
}

export async function saveResume(resume: Partial<ResumeData>): Promise<ResumeData> {
  const res = await fetch('/api/admin/resume', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(resume),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save resume' }));
    throw new Error(err.error || 'Failed to save resume');
  }

  const data = await res.json();
  const savedResume: ResumeData = { ...(data.resume || resume), id: 'main' };

  if (canWriteFirestoreAsAdmin()) {
    try {
      await setDoc(doc(db, 'resume', 'main'), stripUndefinedDeep(savedResume));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'resume/main');
    }
  }

  dispatchPortfolioUpdated('resume');
  return savedResume;
}

// ==========================================
// Experience API
// ==========================================

export async function getExperiences(includeDrafts = false): Promise<ExperienceItem[]> {
  let fsList: ExperienceItem[] = [];
  let apiList: ExperienceItem[] = [];
  let apiResOk = false;

  await Promise.all([
    (async () => {
      try {
        const isAdminReader = includeDrafts && canWriteFirestoreAsAdmin();
        const q = isAdminReader
          ? collection(db, 'experiences')
          : query(collection(db, 'experiences'), where('status', '==', 'published'));
        const snap = await getDocs(q);
        if (!snap.empty) {
          fsList = snap.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<ExperienceItem, 'id'>),
            }))
            .sort((a, b) => (a.order || 999) - (b.order || 999));
        }
      } catch (err) {
        if (includeDrafts && canWriteFirestoreAsAdmin()) {
          console.warn('[getExperiences] Firestore read fallback to API:', err);
        }
      }
    })(),
    (async () => {
      try {
        const url = includeDrafts ? '/api/admin/experiences' : '/api/public/experiences';
        const res = await fetch(url, {
          headers: includeDrafts ? getAuthHeaders() : {},
          credentials: 'include',
          cache: 'no-store',
        });
        if (res.ok) {
          apiResOk = true;
          const data = await res.json();
          if (Array.isArray(data)) {
            apiList = data;
          }
        }
      } catch (err) {
        console.warn('[getExperiences] API fetch failed:', err);
      }
    })(),
  ]);

  if (shouldPreferApiList(fsList, apiList, apiResOk)) {
    return apiList;
  }
  if (fsList.length > 0) return fsList;
  if (apiList.length > 0) return apiList;
  return DEFAULT_EXPERIENCES;
}

export async function saveExperience(exp: Partial<ExperienceItem>): Promise<ExperienceItem> {
  const res = await fetch('/api/admin/experiences', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(exp),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save experience' }));
    throw new Error(err.error || 'Failed to save experience');
  }

  const data = await res.json();
  const saved: ExperienceItem = data.experience;

  if (canWriteFirestoreAsAdmin() && saved?.id) {
    await ensureCollectionSeededInFirestore('experiences');
    try {
      await setDoc(doc(db, 'experiences', saved.id), stripUndefinedDeep(saved));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `experiences/${saved.id}`);
    }
  }

  dispatchPortfolioUpdated('experiences');
  return saved;
}

export async function deleteExperience(id: string): Promise<void> {
  const res = await fetch(`/api/admin/experiences/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
    credentials: 'include',
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to delete experience' }));
    throw new Error(err.error || 'Failed to delete experience');
  }

  if (canWriteFirestoreAsAdmin() && id) {
    await ensureCollectionSeededInFirestore('experiences');
    try {
      await deleteDoc(doc(db, 'experiences', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `experiences/${id}`);
    }
  }

  dispatchPortfolioUpdated('experiences');
}

// ==========================================
// Site Settings API
// ==========================================

export async function getSiteSettings(): Promise<SiteSettings> {
  let fsSettings: SiteSettings | null = null;
  let apiSettings: SiteSettings | null = null;

  await Promise.all([
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'site_settings', 'main'));
        if (snap.exists()) {
          const data = snap.data() as SiteSettings;
          if (data) {
            fsSettings = { ...DEFAULT_SITE_SETTINGS, ...data, id: 'main' };
          }
        }
      } catch {
        // Fallback to API
      }
    })(),
    (async () => {
      try {
        const res = await fetch('/api/public/settings', {
          cache: 'no-store',
        });
        if (res.ok) {
          const data = await res.json();
          if (data) {
            apiSettings = { ...DEFAULT_SITE_SETTINGS, ...data, id: 'main' };
          }
        }
      } catch (err) {
        console.warn('[getSiteSettings] API fetch failed:', err);
      }
    })(),
  ]);

  if (fsSettings && apiSettings) {
    const fsTime = new Date((fsSettings as SiteSettings).updatedAt || 0).getTime();
    const apiTime = new Date((apiSettings as SiteSettings).updatedAt || 0).getTime();
    return apiTime > fsTime ? apiSettings : fsSettings;
  }

  return fsSettings || apiSettings || DEFAULT_SITE_SETTINGS;
}

export async function saveSiteSettings(settings: Partial<SiteSettings>): Promise<SiteSettings> {
  const res = await fetch('/api/admin/settings', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify(settings),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Failed to save portfolio settings' }));
    throw new Error(err.error || 'Failed to save portfolio settings');
  }

  const data = await res.json();
  const saved: SiteSettings = {
    ...DEFAULT_SITE_SETTINGS,
    ...(data.settings || settings),
    id: 'main',
  };

  if (canWriteFirestoreAsAdmin()) {
    try {
      await setDoc(doc(db, 'site_settings', 'main'), stripUndefinedDeep(saved));
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'site_settings/main');
    }
  }

  dispatchPortfolioUpdated('settings');
  return saved;
}

function parseTimestamp(value?: string): number {
  if (!value) return 0;
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : 0;
}

/**
 * Timestamp-aware merge sync from the backend store into Cloud Firestore.
 * - Uploads any missing records (such as the new publication certificate).
 * - When a record exists in both places, updates Firestore only if force=true
 *   or if the server copy has a strictly newer updatedAt timestamp.
 * - Never overwrites newer Cloud Firestore edits with older defaults.
 */
export async function syncPortfolioStoreToFirestore(
  force = false
): Promise<{ operations: number; collectionsUpdated: string[] }> {
  if (!canWriteFirestoreAsAdmin()) {
    return { operations: 0, collectionsUpdated: [] };
  }

  const collectionsUpdated = new Set<string>();
  let ops = 0;

  try {
    const backupRes = await fetch('/api/admin/backup', {
      headers: getAuthHeaders(),
      credentials: 'include',
      cache: 'no-store',
    });
    if (!backupRes.ok) {
      return { operations: 0, collectionsUpdated: [] };
    }
    const store = await backupRes.json();

    const batch = writeBatch(db);

    const mergeSingleton = async (
      col: string,
      docId: string,
      serverData: any
    ) => {
      if (!serverData) return;
      const ref = doc(db, col, docId);
      const snap = await getDoc(ref);
      const normalized = stripUndefinedDeep({ ...serverData, id: docId });
      if (!snap.exists() || force) {
        batch.set(ref, normalized);
        ops++;
        collectionsUpdated.add(col);
        return;
      }
      const fsTs = parseTimestamp((snap.data() as any)?.updatedAt);
      const apiTs = parseTimestamp(serverData?.updatedAt);
      if (apiTs > fsTs) {
        batch.set(ref, normalized);
        ops++;
        collectionsUpdated.add(col);
      }
    };

    const mergeCollection = async (col: string, items: any[]) => {
      if (!Array.isArray(items) || items.length === 0) return;
      const snap = await getDocs(collection(db, col));
      const existingById = new Map<string, any>();
      snap.forEach((d) => {
        existingById.set(d.id, d.data());
      });

      for (const item of items) {
        if (!item?.id) continue;
        const normalized = stripUndefinedDeep(item);
        const existing = existingById.get(item.id);
        if (!existing || force) {
          batch.set(doc(db, col, item.id), normalized);
          ops++;
          collectionsUpdated.add(col);
          continue;
        }
        const fsTs = parseTimestamp(existing?.updatedAt || existing?.createdAt);
        const apiTs = parseTimestamp(item?.updatedAt || item?.createdAt);
        if (apiTs > fsTs) {
          batch.set(doc(db, col, item.id), normalized);
          ops++;
          collectionsUpdated.add(col);
        }
      }
    };

    await mergeSingleton('profile', 'main', store.profile);
    await mergeSingleton('resume', 'main', store.resume);
    await mergeSingleton('site_settings', 'main', store.siteSettings);
    await mergeCollection('projects', store.projects);
    await mergeCollection('certificates', store.certificates);
    await mergeCollection('qualifications', store.qualifications);
    await mergeCollection('skills', store.skillCategories);
    await mergeCollection('socialLinks', store.socialLinks);
    await mergeCollection('experiences', store.experiences);

    if (ops > 0) {
      await batch.commit();
      dispatchPortfolioUpdated('all');
    }
  } catch (err) {
    console.warn('[Firestore] Background store sync warning:', err);
    throw err;
  }

  return {
    operations: ops,
    collectionsUpdated: Array.from(collectionsUpdated),
  };
}

export async function seedInitialPortfolioData(force = false): Promise<{
  certificatesSeeded: number;
  projectsSeeded: number;
  qualificationsSeeded: number;
  skillsSeeded: number;
  socialLinksSeeded: number;
}> {
  const res = await fetch('/api/admin/seed', {
    method: 'POST',
    headers: getAuthHeaders(),
    credentials: 'include',
    body: JSON.stringify({ force }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Synchronization failed' }));
    throw new Error(err.error || 'Synchronization failed');
  }

  const data = await res.json();

  if (canWriteFirestoreAsAdmin()) {
    await syncPortfolioStoreToFirestore(force);
  }

  dispatchPortfolioUpdated('all');

  return {
    certificatesSeeded: data.certificatesCount || 50,
    projectsSeeded: data.projectsCount || 8,
    qualificationsSeeded: data.qualificationsCount || 3,
    skillsSeeded: data.skillsCount || 9,
    socialLinksSeeded: data.socialLinksCount || 7,
  };
}

export async function exportPortfolioBackup(): Promise<string> {
  const res = await fetch('/api/admin/backup', {
    headers: getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error('Failed to generate portfolio backup');
  }

  const data = await res.json();
  return JSON.stringify(data, null, 2);
}

export const portfolioService = {
  getQualifications,
  saveQualification,
  deleteQualification,
  getSkills,
  saveSkillCategory,
  deleteSkillCategory,
  saveSkill,
  deleteSkill,
  saveAllSkillCategories,
  getSocialLinks,
  saveSocialLink,
  deleteSocialLink,
  getProjects,
  saveProject,
  deleteProject,
  getCertificates,
  saveCertificate,
  deleteCertificate,
  getExperiences,
  saveExperience,
  deleteExperience,
  getSiteSettings,
  saveSiteSettings,
  getProfile,
  saveProfile,
  getResume,
  saveResume,
  seedInitialPortfolioData,
  syncPortfolioStoreToFirestore,
  exportPortfolioBackup,
  getStorageStatus,
  isFirestoreCloudConnected,
  getPersistenceSummary,
  getAdminQualifications: () => getQualifications(true),
  getAdminSkills: () => getSkills(true),
  getAdminSocialLinks: () => getSocialLinks(true),
  getAdminExperiences: () => getExperiences(true),
};
