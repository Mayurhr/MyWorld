import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, cert, type App as FirebaseAdminApp, type ServiceAccount } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CONFIG_PATH = path.resolve(__dirname, '../../firebase-applet-config.json');

export interface PersistenceStatus {
  mode: 'firestore' | 'local-fallback';
  firestoreConfigured: boolean;
  projectId: string;
  databaseId: string;
  reason?: string;
}

interface AppletConfig {
  projectId?: string;
  firestoreDatabaseId?: string;
}

function readAppletConfig(): AppletConfig {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      return JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf-8')) as AppletConfig;
    }
  } catch (err) {
    console.warn('[FirestoreAdmin] Failed reading firebase-applet-config.json:', err);
  }
  return {};
}

function parseServiceAccountFromEnv(): {
  serviceAccount: ServiceAccount | null;
  projectIdOverride?: string;
  error?: string;
} {
  const rawJsonEnv = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJsonEnv) {
    const candidates: string[] = [rawJsonEnv];
    if (!rawJsonEnv.startsWith('{')) {
      try {
        const decoded = Buffer.from(rawJsonEnv, 'base64').toString('utf-8').trim();
        if (decoded.startsWith('{')) {
          candidates.push(decoded);
        }
      } catch {
        // Ignore base64 decode failure
      }
    }

    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate) as ServiceAccount & {
          project_id?: string;
          client_email?: string;
          private_key?: string;
        };
        if (parsed.private_key) {
          parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
        }
        if (parsed.client_email && parsed.private_key) {
          return {
            serviceAccount: parsed,
            projectIdOverride: parsed.project_id,
          };
        }
      } catch {
        // Try next candidate
      }
    }
    return {
      serviceAccount: null,
      error: 'FIREBASE_SERVICE_ACCOUNT_JSON is set but could not be parsed as valid service account JSON.',
    };
  }

  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || '').trim();
  const privateKeyRaw = (process.env.FIREBASE_PRIVATE_KEY || '').trim();
  const envProjectId = (process.env.FIREBASE_PROJECT_ID || '').trim();
  if (clientEmail && privateKeyRaw) {
    return {
      serviceAccount: {
        projectId: envProjectId || readAppletConfig().projectId,
        clientEmail,
        privateKey: privateKeyRaw.replace(/\\n/g, '\n'),
      },
      projectIdOverride: envProjectId || undefined,
    };
  }

  const gacPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || '').trim();
  if (gacPath) {
    try {
      if (fs.existsSync(gacPath)) {
        const parsed = JSON.parse(fs.readFileSync(gacPath, 'utf-8')) as ServiceAccount & {
          project_id?: string;
          private_key?: string;
        };
        if (parsed.private_key) {
          parsed.private_key = parsed.private_key.replace(/\\n/g, '\n');
        }
        return {
          serviceAccount: parsed,
          projectIdOverride: parsed.project_id,
        };
      }
      return {
        serviceAccount: null,
        error: `GOOGLE_APPLICATION_CREDENTIALS points to missing file: ${gacPath}`,
      };
    } catch (err: any) {
      return {
        serviceAccount: null,
        error: `Failed reading GOOGLE_APPLICATION_CREDENTIALS: ${err?.message || err}`,
      };
    }
  }

  return {
    serviceAccount: null,
    error: 'Missing FIREBASE_SERVICE_ACCOUNT_JSON environment secret.',
  };
}

let adminApp: FirebaseAdminApp | null = null;
let adminDb: Firestore | null = null;
let initAttempted = false;
let initErrorReason: string | undefined;

const appletCfg = readAppletConfig();
const resolvedDatabaseId = (
  process.env.FIREBASE_DATABASE_ID ||
  appletCfg.firestoreDatabaseId ||
  '(default)'
).trim();
let resolvedProjectId = (
  process.env.FIREBASE_PROJECT_ID ||
  appletCfg.projectId ||
  ''
).trim();

export function initFirestoreAdmin(): Firestore | null {
  if (initAttempted) return adminDb;
  initAttempted = true;

  const { serviceAccount, projectIdOverride, error } = parseServiceAccountFromEnv();
  if (!serviceAccount) {
    initErrorReason = error || 'Firebase Admin service account credentials not configured.';
    console.warn(`[FirestoreAdmin] ${initErrorReason} Running in local-fallback storage mode.`);
    return null;
  }

  try {
    resolvedProjectId =
      (process.env.FIREBASE_PROJECT_ID || projectIdOverride || appletCfg.projectId || '').trim();

    const existingApp = getApps().find((a) => a.name === 'portfolio-admin');
    adminApp =
      existingApp ||
      initializeApp(
        {
          credential: cert(serviceAccount),
          ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        },
        'portfolio-admin'
      );

    adminDb =
      resolvedDatabaseId && resolvedDatabaseId !== '(default)'
        ? getFirestore(adminApp, resolvedDatabaseId)
        : getFirestore(adminApp);

    try {
      adminDb.settings({ ignoreUndefinedProperties: true });
    } catch {
      // settings() may throw if already called on reused instance
    }

    initErrorReason = undefined;
    console.log(
      `[FirestoreAdmin] Connected to Cloud Firestore (project=${resolvedProjectId}, database=${resolvedDatabaseId}).`
    );
    return adminDb;
  } catch (err: any) {
    initErrorReason = err?.message || 'Failed initializing Firebase Admin SDK.';
    console.error('[FirestoreAdmin] Initialization failed:', initErrorReason);
    adminDb = null;
    return null;
  }
}

export function getAdminFirestore(): Firestore | null {
  if (!initAttempted) {
    return initFirestoreAdmin();
  }
  return adminDb;
}

export function isFirestoreAdminReady(): boolean {
  return Boolean(getAdminFirestore());
}

export function getPersistenceStatus(): PersistenceStatus {
  const db = getAdminFirestore();
  return {
    mode: db ? 'firestore' : 'local-fallback',
    firestoreConfigured: Boolean(db),
    projectId: resolvedProjectId,
    databaseId: resolvedDatabaseId,
    ...(db ? {} : { reason: initErrorReason || 'FIREBASE_SERVICE_ACCOUNT_JSON not configured.' }),
  };
}

export function stripUndefinedDeep<T>(value: T): T {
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

export async function commitFirestoreBatchOps(
  ops: Array<
    | { type: 'set'; collection: string; id: string; data: Record<string, any> }
    | { type: 'delete'; collection: string; id: string }
  >
): Promise<void> {
  const db = getAdminFirestore();
  if (!db || ops.length === 0) return;

  const CHUNK_SIZE = 420;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = db.batch();
    for (const op of chunk) {
      const ref = db.collection(op.collection).doc(op.id);
      if (op.type === 'set') {
        batch.set(ref, stripUndefinedDeep(op.data));
      } else {
        batch.delete(ref);
      }
    }
    await batch.commit();
  }
}

export async function upsertFirestoreDoc(
  collectionName: string,
  docId: string,
  data: Record<string, any>
): Promise<void> {
  const db = getAdminFirestore();
  if (!db) return;
  await db.collection(collectionName).doc(docId).set(stripUndefinedDeep(data));
}

export async function deleteFirestoreDoc(collectionName: string, docId: string): Promise<void> {
  const db = getAdminFirestore();
  if (!db) return;
  await db.collection(collectionName).doc(docId).delete();
}

export async function readFirestoreDoc<T = Record<string, any>>(
  collectionName: string,
  docId: string
): Promise<T | null> {
  const db = getAdminFirestore();
  if (!db) return null;
  const snap = await db.collection(collectionName).doc(docId).get();
  if (!snap.exists) return null;
  return snap.data() as T;
}

export async function readFirestoreCollection<T = Record<string, any>>(
  collectionName: string
): Promise<Array<T & { id: string }>> {
  const db = getAdminFirestore();
  if (!db) return [];
  const snap = await db.collection(collectionName).get();
  return snap.docs.map((d) => ({
    ...(d.data() as T),
    id: d.id,
  }));
}
