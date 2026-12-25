import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { dispatchPortfolioUpdated } from './portfolioService';

/**
 * Starts bounded real-time Cloud Firestore listeners for published portfolio data.
 * Initial snapshots are skipped to avoid duplicate fetches on first render;
 * subsequent server-side or admin edits dispatch `portfolio-data-updated`
 * so open visitor tabs update immediately without a reload or redeploy.
 */
export function startLiveFirestoreSync(): () => void {
  const unsubscribers: Unsubscribe[] = [];

  const watchDoc = (collectionName: string, docId: string, scope: string) => {
    let initialized = false;
    try {
      const unsub = onSnapshot(
        doc(db, collectionName, docId),
        () => {
          if (!initialized) {
            initialized = true;
            return;
          }
          dispatchPortfolioUpdated(scope);
        },
        () => {
          // Non-fatal: keep API/cached content if Firestore listener is unavailable
        }
      );
      unsubscribers.push(unsub);
    } catch {
      // Ignore setup errors in restricted offline environments
    }
  };

  const watchPublishedCollection = (
    collectionName: string,
    scope: string,
    activeField = 'status',
    activeValue: string | boolean = 'published'
  ) => {
    let initialized = false;
    try {
      const q = query(
        collection(db, collectionName),
        where(activeField, '==', activeValue),
        limit(100)
      );
      const unsub = onSnapshot(
        q,
        () => {
          if (!initialized) {
            initialized = true;
            return;
          }
          dispatchPortfolioUpdated(scope);
        },
        () => {
          // Non-fatal fallback
        }
      );
      unsubscribers.push(unsub);
    } catch {
      // Ignore setup errors
    }
  };

  watchDoc('profile', 'main', 'profile');
  watchDoc('resume', 'main', 'resume');
  watchDoc('site_settings', 'main', 'settings');
  watchPublishedCollection('projects', 'projects');
  watchPublishedCollection('certificates', 'certificates');
  watchPublishedCollection('qualifications', 'qualifications');
  watchPublishedCollection('skills', 'skills');
  watchPublishedCollection('experiences', 'experiences');
  watchPublishedCollection('socialLinks', 'socialLinks', 'isActive', true);

  return () => {
    for (const unsub of unsubscribers) {
      try {
        unsub();
      } catch {
        // Ignore cleanup errors
      }
    }
  };
}
