import { useState, useEffect, useCallback } from 'react';
import {
  getQualifications,
  QualificationItem,
  PORTFOLIO_UPDATED_EVENT,
} from '../services/portfolioService';
import { DEFAULT_QUALIFICATIONS } from '../data/portfolioDefaults';

export function useQualifications() {
  const [qualifications, setQualifications] = useState<QualificationItem[]>(DEFAULT_QUALIFICATIONS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getQualifications(false);
      if (Array.isArray(data)) {
        setQualifications(data);
      }
    } catch (err) {
      console.warn('Error loading qualifications:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'qualifications') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [load]);

  return { qualifications, loading, refresh: load };
}
