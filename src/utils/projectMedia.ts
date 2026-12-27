import smartAiTravelPlannerThumb from '../assets/images/smart_ai_travel_planner_thumb_1798356475358.jpg';

/**
 * Client-only helper that resolves the cover thumbnail for a project.
 * Bundles the Smart AI Travel Planner cover via Vite so it works reliably
 * in dev, preview, and production builds without crashing tsx server imports.
 * Any custom URL saved in Admin (e.g., a public Google Drive link) takes priority.
 */
export function resolveProjectThumbnail(project: { title?: string; image?: string }): string {
  const raw = (project.image || '').trim();
  if (raw) {
    return raw;
  }
  const normalizedTitle = (project.title || '').toLowerCase();
  if (normalizedTitle.includes('smart ai travel planner')) {
    return smartAiTravelPlannerThumb;
  }
  return '';
}
