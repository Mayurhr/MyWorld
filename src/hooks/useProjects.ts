import { useState, useEffect, useCallback } from 'react';
import { getProjects, ProjectItem, PORTFOLIO_UPDATED_EVENT } from '../services/portfolioService';
import { projects as bundledProjects } from '../data/projects';

interface UseProjectsResult {
  projects: ProjectItem[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useProjects(): UseProjectsResult {
  const [projects, setProjects] = useState<ProjectItem[]>(() => {
    return bundledProjects.map((p, idx) => ({
      id: `bundled-proj-${idx}`,
      ...p,
      status: 'published',
      order: idx + 1,
      featured: typeof p.featured === 'boolean' ? p.featured : idx < 3,
    }));
  });
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getProjects(false);
      if (Array.isArray(data)) {
        setProjects(data);
      }
    } catch (err) {
      console.error('Error fetching projects:', err);
      setError('Failed to fetch live projects. Using local data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    const handler = (e: Event) => {
      const scope = (e as CustomEvent<{ scope?: string }>).detail?.scope;
      if (!scope || scope === 'all' || scope === 'projects') {
        loadData();
      }
    };
    window.addEventListener(PORTFOLIO_UPDATED_EVENT, handler);
    return () => window.removeEventListener(PORTFOLIO_UPDATED_EVENT, handler);
  }, [loadData]);

  return { projects, loading, error, refresh: loadData };
}
