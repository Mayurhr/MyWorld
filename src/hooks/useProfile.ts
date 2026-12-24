import { useState, useEffect, useCallback } from 'react';
import { getProfile, ProfileData, PORTFOLIO_UPDATED_EVENT } from '../services/portfolioService';

export function useProfile() {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getProfile();
      setProfile(data);
    } catch (err) {
      console.warn('Error loading profile:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'profile') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [load]);

  return { profile, loading, refresh: load };
}
