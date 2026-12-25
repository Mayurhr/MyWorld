import React from 'react';
import { useQualifications } from '../hooks/useQualifications';

export const ResumeSection: React.FC = () => {
  const { qualifications } = useQualifications();

  // Display qualifications strictly in chronological order: SSLC (1) -> PU / Pre-University (2) -> Engineering (3).
  const sortedQualifications = [...qualifications].sort((a, b) => {
    const getOrderPriority = (q: typeof a) => {
      const name = (q.degree + ' ' + q.institution).toLowerCase();
      if (name.includes('sslc') || name.includes('swamy') || name.includes('s.v.m.e') || name.includes('secondary school')) return 1;
      if (name.includes('puc') || name.includes('pre-university') || name.includes('sri vijaya') || name.includes('pcmb')) return 2;
      if (name.includes('bachelor') || name.includes('b.e') || name.includes('engineering') || name.includes('pes')) return 3;
      return q.order || 99;
    };
    return getOrderPriority(a) - getOrderPriority(b);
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
              const durationText = [q.startYear, q.endYear].filter(Boolean).join(' – ');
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

                  {q.description && (
                    <p className="academic-description">{q.description}</p>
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
