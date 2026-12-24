import { useState, useEffect, useCallback } from 'react';
import {
  getSiteSettings,
  SiteSettings,
  DEFAULT_SITE_SETTINGS,
  PORTFOLIO_UPDATED_EVENT,
} from '../services/portfolioService';

export function useSiteSettings() {
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getSiteSettings();
      if (data) {
        setSettings({ ...DEFAULT_SITE_SETTINGS, ...data });
      }
    } catch (err) {
      console.warn('Error loading site settings:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'settings') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [load]);

  return { settings, loading, refresh: load };
}
