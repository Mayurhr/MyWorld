import { useState, useEffect, useMemo } from 'react';
import { getResume, ResumeData } from '../services/portfolioService';
import { getPublicCloudinaryStatus, resolvePlayablePdfUrl } from '../utils/drive';

export const DEFAULT_RESUME_PDF_URL = '/assets/aistudio/Mayur_HR_resume_44a21ff2.pdf';

export function useResume() {
  const [resume, setResume] = useState<ResumeData | null>(null);
  const [loading, setLoading] = useState(true);
  const [directPdfAllowed, setDirectPdfAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    getResume()
      .then((data) => {
        if (mounted) {
          setResume(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        console.warn('Error loading resume:', err);
        if (mounted) setLoading(false);
      });

    getPublicCloudinaryStatus()
      .then((status) => {
        if (!mounted) return;
        if (typeof status.directPdfAllowed === 'boolean') {
          setDirectPdfAllowed(status.directPdfAllowed);
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
    };
  }, []);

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
