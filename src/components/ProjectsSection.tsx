import React, { useState, useEffect } from 'react';
import { useProjects } from '../hooks/useProjects';
import { analytics } from '../services/analytics';
import { Project } from '../types';
import { getLinkIconClass, isVideoLinkUrl, resolveProjectLinks } from '../utils/links';
import { isGoogleDriveUrl } from '../utils/drive';
import { resolveProjectThumbnail } from '../utils/projectMedia';
import { DriveImage } from './DriveImage';

interface ProjectsSectionProps {
  onOpenVideo: (videoSrc: string, title: string) => void;
}

function slugifyProjectTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const ProjectsSection: React.FC<ProjectsSectionProps> = ({ onOpenVideo }) => {
  const { projects } = useProjects();
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  useEffect(() => {
    if (!selectedProject) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedProject(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedProject]);

  const handleOpenProjectDetail = (project: Project) => {
    analytics.trackProjectInteraction(project.title, 'view');
    setSelectedProject(project);
  };

  const sortedProjects = [...projects].sort((a, b) => {
    const featDiff = (b.featured ? 1 : 0) - (a.featured ? 1 : 0);
    if (featDiff !== 0) return featDiff;
    return (a.order ?? 999) - (b.order ?? 999);
  });

  return (
    <section id="projects">
      <section id="projects-sub" aria-label="Projects">
        <article className="projects active" data-page="projects">
          <header>
            <h2 className="h2 article-title">My Projects</h2>
          </header>
          <br />

          <div className="projects-grid">
            {sortedProjects.map((project, index) => {
              const displayDescription = project.cardDescription || project.description;
              const displayTech =
                project.cardTech && project.cardTech.length > 0
                  ? project.cardTech
                  : project.tech;
              const projectSlug = slugifyProjectTitle(project.title);
              const projectLinks = resolveProjectLinks(project);
              const cardLinks = projectLinks.slice(0, 3);

              return (
                <div
                  key={project.id || index}
                  id={`project-${projectSlug}`}
                  className={`project-card${project.featured ? ' featured-project-card' : ''}`}
                  data-category={project.category}
                  onClick={() => handleOpenProjectDetail(project)}
                  role="button"
                  tabIndex={0}
                  aria-label={`Inspect ${project.title} details`}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleOpenProjectDetail(project);
                    }
                  }}
                >
                  <div className="project-image">
                    {(() => {
                      const resolvedImage = resolveProjectThumbnail(project);
                      if (resolvedImage) {
                        return isGoogleDriveUrl(resolvedImage) ? (
                          <DriveImage
                            driveUrl={resolvedImage}
                            alt={project.title}
                            size={1000}
                            wrapperClassName="w-full h-full"
                          />
                        ) : (
                          <img
                            src={resolvedImage}
                            alt={project.title}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                          />
                        );
                      }
                      return (
                      <div
                        style={{
                          width: '100%',
                          height: '100%',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: '8px',
                          background: 'linear-gradient(145deg, #1b1d24 0%, #14161b 60%, #1f1a10 100%)',
                          color: 'var(--orange-yellow-crayola, #ffdb70)',
                          padding: '16px',
                          textAlign: 'center',
                        }}
                      >
                        <i
                          className={project.category === 'ai' ? 'fas fa-robot' : 'fas fa-code'}
                          style={{ fontSize: '2rem', opacity: 0.85 }}
                          aria-hidden="true"
                        ></i>
                        <span style={{ fontSize: '0.78rem', color: '#d4d4d8', fontWeight: 500 }}>
                          Preview pending Google Drive link
                        </span>
                      </div>
                      );
                    })()}
                    <span className="project-category-badge">
                      {project.category === 'ai' ? 'AI' : 'WEB'}
                    </span>
                    {project.featured && (
                      <span className="featured-indicator-badge" title="Featured Project">
                        <i className="fas fa-star" aria-hidden="true"></i>
                        <span>Featured</span>
                      </span>
                    )}
                    <div className="project-overlay">
                      <div className="project-links">
                        {cardLinks.map((link) => {
                          const isVideo = isVideoLinkUrl(link.url);
                          const isGithub = link.headline.toLowerCase().includes('github') || link.url.toLowerCase().includes('github.com');
                          if (isVideo) {
                            return (
                              <button
                                key={link.id}
                                type="button"
                                className="project-link preview-btn"
                                aria-label={`${project.title} ${link.headline}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  analytics.trackProjectInteraction(project.title, 'video');
                                  onOpenVideo(link.url, project.title);
                                }}
                              >
                                <i className="fas fa-play" aria-hidden="true"></i>
                                <span className="project-link-tooltip">{link.headline}</span>
                              </button>
                            );
                          }
                          return (
                            <a
                              key={link.id}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`project-link ${isGithub ? '' : 'live-demo-link'}`}
                              aria-label={`${project.title} ${link.headline}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                analytics.trackProjectInteraction(project.title, isGithub ? 'github' : 'live');
                              }}
                            >
                              <i className={getLinkIconClass(link)} aria-hidden="true"></i>
                              <span className="project-link-tooltip">{link.headline}</span>
                            </a>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="project-content">
                    <h3 className="project-title" title={project.title}>{project.title}</h3>
                    <p className="project-description">{displayDescription}</p>
                    <div className="project-tech">
                      {displayTech.slice(0, 3).map((t, idx) => (
                        <span key={idx} className="tech-tag">
                          {t}
                        </span>
                      ))}
                      {displayTech.length > 3 && (
                        <span className="tech-tag-more">+{displayTech.length - 3}</span>
                      )}
                    </div>

                    {/* Direct accessible action buttons for touch & mobile */}
                    {cardLinks.length > 0 && (
                      <div className="project-card-actions">
                        {cardLinks.map((link) => {
                          const isVideo = isVideoLinkUrl(link.url);
                          const isGithub = link.headline.toLowerCase().includes('github') || link.url.toLowerCase().includes('github.com');
                          if (isVideo) {
                            return (
                              <button
                                key={link.id}
                                type="button"
                                className="project-card-btn video-btn"
                                aria-label={`${project.title} ${link.headline}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  analytics.trackProjectInteraction(project.title, 'video');
                                  onOpenVideo(link.url, project.title);
                                }}
                              >
                                <i className="fas fa-play" aria-hidden="true"></i>
                                <span>{link.headline}</span>
                              </button>
                            );
                          }
                          return (
                            <a
                              key={link.id}
                              href={link.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`project-card-btn ${isGithub ? 'github-btn' : 'live-btn'}`}
                              aria-label={`${project.title} ${link.headline}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                analytics.trackProjectInteraction(project.title, isGithub ? 'github' : 'live');
                              }}
                            >
                              <i className={getLinkIconClass(link)} aria-hidden="true"></i>
                              <span>{link.headline}</span>
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </article>
      </section>

      {/* Project Detail Modal preserving complete description, features, and verified stack */}
      {selectedProject && (
        <div
          className="project-detail-backdrop"
          onClick={() => setSelectedProject(null)}
          role="presentation"
        >
          <div
            className="project-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="project-detail-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="project-detail-close"
              onClick={() => setSelectedProject(null)}
              aria-label="Close project details"
            >
              <i className="fas fa-times" aria-hidden="true"></i>
            </button>

            <div className="project-detail-banner">
              {(() => {
                const resolvedDetailImage = resolveProjectThumbnail(selectedProject);
                if (resolvedDetailImage) {
                  return isGoogleDriveUrl(resolvedDetailImage) ? (
                    <DriveImage
                      driveUrl={resolvedDetailImage}
                      alt={selectedProject.title}
                      size={1600}
                      wrapperClassName="w-full h-full"
                    />
                  ) : (
                    <img
                      src={resolvedDetailImage}
                      alt={selectedProject.title}
                      referrerPolicy="no-referrer"
                    />
                  );
                }
                return (
                <div
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '10px',
                    background: 'linear-gradient(145deg, #1b1d24 0%, #14161b 60%, #1f1a10 100%)',
                    color: 'var(--orange-yellow-crayola, #ffdb70)',
                    padding: '24px',
                    textAlign: 'center',
                  }}
                >
                  <i
                    className={selectedProject.category === 'ai' ? 'fas fa-robot' : 'fas fa-code'}
                    style={{ fontSize: '2.5rem', opacity: 0.85 }}
                    aria-hidden="true"
                  ></i>
                  <span style={{ fontSize: '0.88rem', color: '#d4d4d8', fontWeight: 500 }}>
                    Project preview image can be added via Google Drive link in Admin
                  </span>
                </div>
                );
              })()}
              <span className="project-detail-category-badge">
                {selectedProject.category.toUpperCase()}
              </span>
            </div>

            <div className="project-detail-body">
              <h3 id="project-detail-modal-title" className="project-detail-title">
                {selectedProject.title}
              </h3>

              <div className="project-detail-section">
                <h4 className="project-detail-subheading">Project Overview</h4>
                <p className="project-detail-full-desc">{selectedProject.description}</p>
              </div>

              {selectedProject.features && selectedProject.features.length > 0 && (
                <div className="project-detail-section">
                  <h4 className="project-detail-subheading">Key Capabilities</h4>
                  <ul className="project-detail-features">
                    {selectedProject.features.map((feat, idx) => (
                      <li key={idx}>
                        <i className="fas fa-check-circle" aria-hidden="true"></i>
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="project-detail-section">
                <h4 className="project-detail-subheading">Complete Technology Stack</h4>
                <div className="project-detail-tech-list">
                  {selectedProject.tech.map((t, idx) => (
                    <span key={idx} className="tech-tag">
                      {t}
                    </span>
                  ))}
                </div>
              </div>

              {(() => {
                const modalLinks = resolveProjectLinks(selectedProject);
                if (modalLinks.length === 0) return null;
                return (
                  <div className="project-detail-actions">
                    {modalLinks.map((link, idx) => {
                      const isVideo = isVideoLinkUrl(link.url);
                      const isGithub = link.headline.toLowerCase().includes('github') || link.url.toLowerCase().includes('github.com');
                      if (isVideo) {
                        return (
                          <button
                            key={link.id}
                            type="button"
                            className={`project-detail-btn ${idx === 0 ? 'primary' : 'secondary'}`}
                            onClick={() => {
                              const title = selectedProject.title;
                              setSelectedProject(null);
                              analytics.trackProjectInteraction(title, 'video');
                              onOpenVideo(link.url, title);
                            }}
                          >
                            <i className="fas fa-play" aria-hidden="true"></i>
                            <span>{link.headline}</span>
                          </button>
                        );
                      }
                      return (
                        <a
                          key={link.id}
                          href={link.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`project-detail-btn ${idx === 0 ? 'primary' : 'secondary'}`}
                          onClick={() =>
                            analytics.trackProjectInteraction(selectedProject.title, isGithub ? 'github' : 'live')
                          }
                        >
                          <i className={getLinkIconClass(link)} aria-hidden="true"></i>
                          <span>{link.headline}</span>
                        </a>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
