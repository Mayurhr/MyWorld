import { useState, useEffect, useCallback } from 'react';
import {
  getExperiences,
  ExperienceItem,
  PORTFOLIO_UPDATED_EVENT,
} from '../services/portfolioService';
import { DEFAULT_EXPERIENCES } from '../data/portfolioDefaults';

export function useExperiences() {
  const [experiences, setExperiences] = useState<ExperienceItem[]>(DEFAULT_EXPERIENCES);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getExperiences(false);
      if (Array.isArray(data)) {
        setExperiences(data);
      }
    } catch (err) {
      console.warn('Error loading experiences:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'experiences') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [load]);

  return { experiences, loading, refresh: load };
}
