import { useState, useEffect, useCallback } from 'react';
import {
  getSocialLinks,
  SocialLinkItem,
  PORTFOLIO_UPDATED_EVENT,
} from '../services/portfolioService';
import { DEFAULT_SOCIAL_LINKS } from '../data/portfolioDefaults';

export function useSocialLinks() {
  const [socialLinks, setSocialLinks] = useState<SocialLinkItem[]>(DEFAULT_SOCIAL_LINKS);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getSocialLinks(false);
      if (Array.isArray(data)) {
        setSocialLinks(data);
      }
    } catch (err) {
      console.warn('Error loading social links:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'socialLinks') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [load]);

  return { socialLinks, loading, refresh: load };
}
