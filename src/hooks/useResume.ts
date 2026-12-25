import { useState, useEffect, useMemo, useCallback } from 'react';
import { getResume, ResumeData, PORTFOLIO_UPDATED_EVENT } from '../services/portfolioService';
import { getGoogleDriveDirectViewUrl, isSafeHttpOrLocalUrl } from '../utils/drive';

export const DEFAULT_RESUME_PDF_URL = '';

export function useResume() {
  const [resume, setResume] = useState<ResumeData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getResume();
      setResume(data);
    } catch (err) {
      console.warn('Error loading resume:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();

    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'resume') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);

    return () => {
      window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    };
  }, [load]);

  const resumeViewUrl = useMemo(() => {
    const rawSource = resume?.resumePdfUrl || '';
    if (!rawSource || !isSafeHttpOrLocalUrl(rawSource)) return '';
    return getGoogleDriveDirectViewUrl(rawSource);
  }, [resume]);

  return { resume, loading, resumeViewUrl };
}
