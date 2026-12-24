import { useState, useEffect, useMemo, useCallback } from 'react';
import { getResume, ResumeData, PORTFOLIO_UPDATED_EVENT } from '../services/portfolioService';
import { getPublicCloudinaryStatus, resolvePlayablePdfUrl } from '../utils/drive';

export const DEFAULT_RESUME_PDF_URL = '/assets/aistudio/Mayur_HR_resume_44a21ff2.pdf';

export function useResume() {
  const [resume, setResume] = useState<ResumeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [directPdfAllowed, setDirectPdfAllowed] = useState<boolean | null>(null);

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
    let mounted = true;
    load();

    getPublicCloudinaryStatus()
      .then((status) => {
        if (!mounted) return;
        if (typeof status.directPdfAllowed === 'boolean') {
          setDirectPdfAllowed(status.directPdfAllowed);
        }
      })
      .catch(() => {});

    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'resume') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);

    return () => {
      mounted = false;
      window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    };
  }, [load]);

  const resumeViewUrl = useMemo(() => {
    const effectiveDirectAllowed =
      directPdfAllowed !== null
        ? directPdfAllowed
        : typeof resume?.directPdfDelivery === 'boolean'
        ? resume.directPdfDelivery
        : null;

    const rawSource =
      effectiveDirectAllowed === true && resume?.cloudinaryUrl
        ? resume.cloudinaryUrl
        : resume?.resumePdfUrl || DEFAULT_RESUME_PDF_URL;

    return (
      resolvePlayablePdfUrl(rawSource, {
        directPdfAllowed: effectiveDirectAllowed,
        cloudinaryUrl: resume?.cloudinaryUrl,
        fileName: resume?.fileName,
        download: false,
        forIframeEmbed: false,
      }) || DEFAULT_RESUME_PDF_URL
    );
  }, [resume, directPdfAllowed]);

  return { resume, loading, resumeViewUrl };
}
