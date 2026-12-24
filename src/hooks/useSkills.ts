import { useState, useEffect, useCallback } from 'react';
import {
  getSkills,
  SkillCategoryItem,
  PORTFOLIO_UPDATED_EVENT,
} from '../services/portfolioService';
import { DEFAULT_SKILL_CATEGORIES } from '../data/portfolioDefaults';

export function useSkills() {
  const [skillCategories, setSkillCategories] = useState<SkillCategoryItem[]>(DEFAULT_SKILL_CATEGORIES);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const data = await getSkills(false);
      if (Array.isArray(data)) {
        setSkillCategories(data);
      }
    } catch (err) {
      console.warn('Error loading skills:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'skills') {
        load();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [load]);

  return { skillCategories, loading, refresh: load };
}
