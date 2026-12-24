import { useState, useEffect, useCallback } from 'react';
import { Certificate } from '../types';
import { getCertificates, PORTFOLIO_UPDATED_EVENT } from '../services/portfolioService';
import { fetchAllCertificates, sanitizeCertificates } from '../services/certificateService';
import bundledCertificates from '../data/certificates.json';

interface UseCertificatesResult {
  certificates: Certificate[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useCertificates(): UseCertificatesResult {
  const [certificates, setCertificates] = useState<Certificate[]>(() => {
    const initial = sanitizeCertificates(bundledCertificates as Certificate[]);
    return initial;
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      // Load published certificates from live Firestore/backend (do NOT resurrect deleted items if empty array is returned)
      const liveCerts = await getCertificates(false);
      if (Array.isArray(liveCerts)) {
        setCertificates(liveCerts);
        return;
      }

      const data = await fetchAllCertificates();
      setCertificates(data);
    } catch (err) {
      console.warn('Error fetching live certificates, using local authoritative records:', err);
      try {
        const data = await fetchAllCertificates();
        setCertificates(data);
      } catch {
        setError('Failed to fetch certificates.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'certificates') {
        loadData();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [loadData]);

  return { certificates, loading, error, refresh: loadData };
}
