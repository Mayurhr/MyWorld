import React, { useEffect, useState } from 'react';
import { useQualifications } from '../hooks/useQualifications';
import { QualificationItem } from '../data/portfolioDefaults';

const getDefaultDesktopPriority = (q: QualificationItem): number => {
  const name = `${q.degree} ${q.institution}`.toLowerCase();
  if (name.includes('sslc') || name.includes('swamy') || name.includes('s.v.m.e') || name.includes('secondary school')) return 1;
  if (name.includes('puc') || name.includes('pre-university') || name.includes('sri vijaya') || name.includes('pcmb')) return 2;
  if (name.includes('bachelor') || name.includes('b.e') || name.includes('engineering') || name.includes('pes')) return 3;
  return 99;
};

const getDefaultMobilePriority = (q: QualificationItem): number => {
  const name = `${q.degree} ${q.institution}`.toLowerCase();
  if (name.includes('bachelor') || name.includes('b.e') || name.includes('engineering') || name.includes('pes')) return 1;
  if (name.includes('puc') || name.includes('pre-university') || name.includes('sri vijaya') || name.includes('pcmb')) return 2;
  if (name.includes('sslc') || name.includes('swamy') || name.includes('s.v.m.e') || name.includes('secondary school')) return 3;
  return 99;
};

export const ResumeSection: React.FC = () => {
  const { qualifications } = useQualifications();
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 767px)');
    const handleChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsMobileViewport(mq.matches);
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => mq.removeEventListener('change', handleChange);
    }
    mq.addListener(handleChange);
    return () => mq.removeListener(handleChange);
  }, []);

  // Sort strictly by independent Admin ordering: mobileOrder on <768px, order on >=768px.
  const sortedQualifications = [...qualifications].sort((a, b) => {
    if (isMobileViewport) {
      const aOrd = typeof a.mobileOrder === 'number' && Number.isFinite(a.mobileOrder) ? a.mobileOrder : getDefaultMobilePriority(a);
      const bOrd = typeof b.mobileOrder === 'number' && Number.isFinite(b.mobileOrder) ? b.mobileOrder : getDefaultMobilePriority(b);
      if (aOrd !== bOrd) return aOrd - bOrd;
      return getDefaultMobilePriority(a) - getDefaultMobilePriority(b);
    }
    const aOrd = typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : getDefaultDesktopPriority(a);
    const bOrd = typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : getDefaultDesktopPriority(b);
    if (aOrd !== bOrd) return aOrd - bOrd;
    return getDefaultDesktopPriority(a) - getDefaultDesktopPriority(b);
  });

  const getFullInstitutionName = (name: string) => {
    if (name.includes('PES')) {
      return 'PES Institute of Technology and Management';
    }
    if (name.includes('Sri Vijaya')) {
      return 'Sri Vijaya PU College';
    }
    if (name.includes('S.V.M.E') || name.includes('Swamy Vivekananda')) {
      return 'Swamy Vivekananda Memorial English School';
    }
    return name;
  };

  return (
    <section id="resume">
      <section id="resume-sub" aria-label="Academic Background">
        <article className="resume active" data-page="resume">
          <header>
            <h2 className="h2 article-title">Academic Background</h2>
          </header>

          <div className="academic-cards-grid" role="list" aria-label="Academic qualifications">
            {sortedQualifications.map((q) => {
              const durationText = [q.startYear, q.endYear].filter(Boolean).join(' - ');
              const descLines = (q.description || '')
                .split('\n')
                .map((line) => line.replace(/^[•\-*]\s*/, '').trim())
                .filter(Boolean);
              return (
                <div key={q.id} className="academic-static-card" role="listitem">
                  <div className="academic-card-header">
                    <div className="academic-card-icon" aria-hidden="true">
                      <i className="fas fa-graduation-cap"></i>
                    </div>
                    {durationText && (
                      <span className="academic-duration">
                        <i className="far fa-calendar-alt" aria-hidden="true"></i>
                        <span>{durationText}</span>
                      </span>
                    )}
                  </div>

                  <h3 className="academic-degree">{q.degree}</h3>

                  <div className="academic-institution">
                    <i className="fas fa-university" aria-hidden="true"></i>
                    <span>
                      <span className="institution-name">{getFullInstitutionName(q.institution)}</span>
                      {q.location && <span className="institution-loc"> • {q.location}</span>}
                    </span>
                  </div>

                  {q.specialization && (
                    <div className="academic-specialization">
                      <span className="spec-label">Specialization:</span>{' '}
                      <strong className="spec-value">{q.specialization}</strong>
                    </div>
                  )}

                  {descLines.length > 0 && (
                    <ul className="academic-description academic-description-list">
                      {descLines.map((line, idx) => (
                        <li key={idx}>{line}</li>
                      ))}
                    </ul>
                  )}

                  {q.grade && (
                    <div className="academic-card-footer">
                      <span className="academic-grade-badge">
                        <i className="fas fa-award" aria-hidden="true"></i>
                        <span>{q.grade}</span>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </article>
      </section>
    </section>
  );
};
