import React, { useState, useEffect } from 'react';
import { Certificate } from '../types';
import { DriveImage } from './DriveImage';
import {
  getGoogleDriveImageUrl,
  isPdfCertificate,
} from '../utils/drive';
import {
  getLinkIconClass,
  isVideoLinkUrl,
  resolveCertificateLinks,
} from '../utils/links';
import { isPublicationCertificate } from '../services/certificateService';

interface AchievementDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  certificate: Certificate | null;
  onOpenQuickOverlay: (items: string[], index: number) => void;
  onOpenDemoVideo: (url: string, title?: string) => void;
  onOpenPdf?: (cert: Certificate) => void;
}

export const AchievementDetailModal: React.FC<AchievementDetailModalProps> = ({
  isOpen,
  onClose,
  certificate,
  onOpenQuickOverlay,
  onOpenDemoVideo,
  onOpenPdf,
}) => {
  const [spotlightPhoto, setSpotlightPhoto] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen) {
      setSpotlightPhoto(null);
      setPreviewFailed(false);
      return;
    }
    setPreviewFailed(false);

    document.body.classList.add('modal-open');

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('modal-open');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !certificate) return null;

  const achievement = certificate.achievement || {};
  const publication = certificate.publication;
  const isPub = isPublicationCertificate(certificate);
  const experienceText = achievement.experience || '';
  const hasExperience = Boolean(experienceText.trim().length > 0);

  const eventPhotos = Array.isArray(achievement.eventPhotos)
    ? achievement.eventPhotos.filter(Boolean)
    : [];
  const hasEventPhotos = eventPhotos.length > 0;

  const resolvedLinks = resolveCertificateLinks(certificate, isPub);

  const hasPublicationMeta = Boolean(
    publication &&
      (publication.manuscriptTitle ||
        publication.journal ||
        publication.volume ||
        publication.issue ||
        publication.publicationDate ||
        publication.publisher ||
        publication.eIssn ||
        publication.doi)
  );

  // Build consistent "Achievement Details" key-value rows using ONLY existing fields
  const detailItems: Array<{ label: string; value: string; wide?: boolean; href?: string }> = [];
  if (hasPublicationMeta && publication) {
    if (publication.journal) {
      detailItems.push({ label: 'Journal', value: publication.journal, wide: true });
    }
    if (publication.volume) {
      detailItems.push({ label: 'Volume', value: publication.volume });
    }
    if (publication.issue) {
      detailItems.push({ label: 'Issue', value: publication.issue });
    }
    if (publication.year || certificate.year) {
      detailItems.push({ label: 'Year', value: publication.year || certificate.year });
    }
    if (publication.publicationDate) {
      detailItems.push({ label: 'Certificate Date', value: publication.publicationDate });
    }
    if (publication.publisher) {
      detailItems.push({ label: 'Publisher', value: publication.publisher });
    }
    if (publication.eIssn) {
      detailItems.push({ label: 'e-ISSN', value: publication.eIssn });
    }
    if (publication.doi && /^https?:\/\//i.test(publication.doi.trim())) {
      detailItems.push({
        label: 'DOI',
        value: publication.doi.trim(),
        href: publication.doi.trim(),
        wide: true,
      });
    }
  } else {
    if (certificate.issuer) {
      detailItems.push({ label: 'Organization', value: certificate.issuer });
    }
    if (certificate.year) {
      detailItems.push({ label: 'Year / Date', value: certificate.year });
    }
    if (certificate.category) {
      detailItems.push({ label: 'Category', value: certificate.category });
    }
  }

  // Build full gallery: certificate main image first (only when present), followed by all event photos
  const primaryCertMedia =
    certificate.thumbnailUrl?.trim() ||
    (certificate.driveLink?.trim() ? getGoogleDriveImageUrl(certificate.driveLink, 2000) : '');
  const allMediaItems: string[] = [
    ...(primaryCertMedia ? [primaryCertMedia] : []),
    ...eventPhotos.map((p) => getGoogleDriveImageUrl(p, 2000)).filter(Boolean),
  ];

  const renderExperienceHTML = (text: string) => {
    const parts = text.split(/(\*\*.*?\*\*)/g);
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={index} className="achievement-highlight">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <React.Fragment key={index}>{part}</React.Fragment>;
    });
  };

  const marqueeDuration = Math.max(eventPhotos.length * 6, 18);

  const handleOpenPreview = () => {
    const firstMedia = allMediaItems[0] || '';
    if (!previewFailed && firstMedia) {
      onOpenQuickOverlay(allMediaItems, 0);
      return;
    }
    if (certificate.driveLink?.trim() && isPdfCertificate(certificate.driveLink) && onOpenPdf) {
      onOpenPdf(certificate);
    } else if (firstMedia) {
      onOpenQuickOverlay(allMediaItems, 0);
    }
  };

  return (
    <div
      id="achievementModal"
      className="achievement-modal"
      role="dialog"
      aria-modal="true"
      aria-hidden="false"
    >
      <div className="achievement-backdrop" onClick={onClose}></div>
      <div className="achievement-panel">
        <div className="achievement-panel-header">
          <button
            type="button"
            className="achievement-close-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="achievement-panel-body" id="achievementBody">
          {/* Media column */}
          <div className="achievement-media">
            <div
              className={`achievement-cert-frame ${spotlightPhoto ? 'is-photo-preview-active' : ''}`}
              id="achievementCertFrame"
            >
              <div
                className={`achievement-gallery-spotlight ${spotlightPhoto ? 'is-visible' : ''}`}
                aria-hidden={!spotlightPhoto}
              >
                <div className="achievement-gallery-spotlight-stage">
                  {spotlightPhoto && (
                    <img
                      className="achievement-gallery-spotlight-img"
                      src={spotlightPhoto}
                      alt="Event Spotlight"
                      referrerPolicy="no-referrer"
                    />
                  )}
                </div>
              </div>

              <DriveImage
                driveUrl={certificate.driveLink}
                thumbnailUrl={certificate.thumbnailUrl}
                alt={certificate.title}
                className="achievement-cert-img"
                wrapperClassName="achievement-cert-img-wrapper"
                size={1600}
                isPublication={isPub}
                fitMode="contain"
                onStatusChange={(status) => setPreviewFailed(status === 'error')}
                onClick={handleOpenPreview}
              />

              {allMediaItems.length > 0 && (
                <button
                  type="button"
                  className="achievement-enlarge-btn"
                  aria-label={`Zoom and view full image for ${certificate.title}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleOpenPreview();
                  }}
                >
                  <i className="fas fa-expand" aria-hidden="true"></i>
                </button>
              )}
            </div>

            {(() => {
              const showPdfBtn = Boolean(
                certificate.driveLink?.trim() &&
                  onOpenPdf &&
                  isPdfCertificate(certificate.driveLink)
              );
              const showExternalBtn = Boolean(certificate.driveLink?.trim() && !isPub);
              if (!showPdfBtn && !showExternalBtn) return null;
              return (
                <div
                  style={{
                    marginTop: '10px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    justifyContent: 'center',
                    gap: '8px',
                  }}
                >
                  {showPdfBtn && (
                    <button
                      type="button"
                      className="achievement-link-btn is-primary"
                      style={{ display: 'inline-flex', fontSize: '0.8rem', padding: '7px 14px' }}
                      onClick={() => onOpenPdf?.(certificate)}
                    >
                      <i className="fas fa-file-pdf" aria-hidden="true"></i>
                      <span>View Original PDF</span>
                    </button>
                  )}
                  {showExternalBtn && (
                    <a
                      href={certificate.driveLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="achievement-link-btn"
                      style={{ display: 'inline-flex', fontSize: '0.8rem', padding: '7px 14px' }}
                    >
                      <i className="fas fa-external-link-alt" aria-hidden="true"></i>
                      <span>Open Original Document</span>
                    </a>
                  )}
                </div>
              );
            })()}

            {/* Event Photos Section (only shown when photos exist) */}
            {hasEventPhotos && (
              <div className="achievement-section achievement-gallery-section">
                <div className="achievement-section-header">
                  <h3 className="achievement-section-title">
                    Event Moments{' '}
                    <span className="achievement-photo-count">({eventPhotos.length})</span>
                  </h3>
                </div>

                <div
                  className={`achievement-gallery-marquee ${spotlightPhoto ? 'is-photo-hovered' : ''}`}
                >
                  <div
                    className="achievement-gallery-track"
                    style={{ animationDuration: `${marqueeDuration}s` }}
                  >
                    {eventPhotos.map((photoUrl, i) => {
                      const fullPhotoUrl = getGoogleDriveImageUrl(photoUrl, 1600);
                      return (
                        <div
                          key={`photo-a-${i}`}
                          className="achievement-gallery-photo"
                          tabIndex={0}
                          role="button"
                          aria-label={`Preview event photo ${i + 1}`}
                          onPointerEnter={(e) => {
                            if (e.pointerType && e.pointerType !== 'mouse') return;
                            setSpotlightPhoto(fullPhotoUrl);
                          }}
                          onPointerLeave={(e) => {
                            if (e.pointerType && e.pointerType !== 'mouse') return;
                            setSpotlightPhoto(null);
                          }}
                          onFocus={() => setSpotlightPhoto(fullPhotoUrl)}
                          onBlur={() => setSpotlightPhoto(null)}
                          onClick={() => {
                            const photoOffset = primaryCertMedia ? i + 1 : i;
                            onOpenQuickOverlay(allMediaItems, photoOffset);
                          }}
                        >
                          <DriveImage
                            driveUrl={photoUrl}
                            alt={`Event photo ${i + 1}`}
                            className="achievement-gallery-thumb"
                            size={400}
                          />
                        </div>
                      );
                    })}

                    {eventPhotos.map((photoUrl, i) => {
                      const fullPhotoUrl = getGoogleDriveImageUrl(photoUrl, 1600);
                      return (
                        <div
                          key={`photo-b-${i}`}
                          className="achievement-gallery-photo"
                          aria-hidden="true"
                          tabIndex={-1}
                          onPointerEnter={(e) => {
                            if (e.pointerType && e.pointerType !== 'mouse') return;
                            setSpotlightPhoto(fullPhotoUrl);
                          }}
                          onPointerLeave={(e) => {
                            if (e.pointerType && e.pointerType !== 'mouse') return;
                            setSpotlightPhoto(null);
                          }}
                          onClick={() => {
                            const photoOffset = primaryCertMedia ? i + 1 : i;
                            onOpenQuickOverlay(allMediaItems, photoOffset);
                          }}
                        >
                          <DriveImage
                            driveUrl={photoUrl}
                            alt={`Event photo ${i + 1}`}
                            className="achievement-gallery-thumb"
                            size={400}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Info column — consistent structure across ALL certificates & achievements */}
          <div className="achievement-info">
            <div className="achievement-heading">
              <h2 className="achievement-title">{certificate.title}</h2>
              <div className="achievement-meta">
                {certificate.issuer && <span>{certificate.issuer}</span>}
                {certificate.year && (
                  <>
                    <span className="achievement-dot">•</span>
                    <span>{certificate.year}</span>
                  </>
                )}
                {certificate.category && (
                  <>
                    <span className="achievement-dot">•</span>
                    <span>{certificate.category}</span>
                  </>
                )}
              </div>
            </div>

            {/* 1. Achievement Details (dynamically generated from existing fields only) */}
            {(detailItems.length > 0 || publication?.manuscriptTitle) && (
              <div className="achievement-section publication-details-card">
                <h3 className="achievement-section-title">
                  <i className={isPub ? 'fas fa-book-open' : 'fas fa-info-circle'} aria-hidden="true"></i>{' '}
                  Achievement Details
                </h3>
                {publication?.manuscriptTitle &&
                  publication.manuscriptTitle.trim().toLowerCase() !==
                    certificate.title.trim().toLowerCase() && (
                    <p className="publication-manuscript-title">
                      {publication.manuscriptTitle}
                    </p>
                  )}
                <div className="publication-meta-grid">
                  {detailItems.map((item) => (
                    <div
                      key={item.label}
                      className={`publication-meta-item ${item.wide ? 'publication-meta-wide' : ''}`}
                    >
                      <span className="pub-meta-label">{item.label}</span>
                      {item.href ? (
                        <a
                          href={item.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="pub-meta-link"
                        >
                          {item.value}
                        </a>
                      ) : (
                        <span className="pub-meta-value">{item.value}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 2. About This Achievement */}
            {hasExperience && (
              <div className="achievement-section">
                <h3 className="achievement-section-title">About This Achievement</h3>
                <p className="achievement-text">{renderExperienceHTML(experienceText)}</p>
              </div>
            )}

            {/* 3. Links & Documents (flexible custom links + backward-compatible legacy fields) */}
            {resolvedLinks.length > 0 && (
              <div className="achievement-section">
                <h3 className="achievement-section-title">Links &amp; Documents</h3>
                <div className="achievement-action-links">
                  {resolvedLinks.map((link, idx) => {
                    const iconClass = getLinkIconClass(link);
                    const isVideo = isVideoLinkUrl(link.url) || link.id === 'legacy_demo';
                    if (isVideo) {
                      return (
                        <button
                          key={link.id || idx}
                          type="button"
                          className={`achievement-link-btn ${idx === 0 ? 'is-primary' : ''}`}
                          onClick={() => onOpenDemoVideo(link.url, `${certificate.title} – ${link.headline}`)}
                        >
                          <i className={iconClass} aria-hidden="true"></i>
                          <span>{link.headline}</span>
                        </button>
                      );
                    }
                    return (
                      <a
                        key={link.id || idx}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`achievement-link-btn ${idx === 0 ? 'is-primary' : idx === 1 ? 'is-secondary' : ''}`}
                      >
                        <i className={iconClass} aria-hidden="true"></i>
                        <span>{link.headline}</span>
                      </a>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
