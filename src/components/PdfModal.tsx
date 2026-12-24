import React, { useEffect, useState } from 'react';
import { Certificate } from '../types';
import { CertificateItem } from '../services/portfolioService';
import {
  getGoogleDriveFileId,
  getPublicCloudinaryStatus,
  resolvePlayablePdfUrl,
} from '../utils/drive';

interface PdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  certificate: Certificate | null;
}

export const PdfModal: React.FC<PdfModalProps> = ({ isOpen, onClose, certificate }) => {
  const [directPdfAllowed, setDirectPdfAllowed] = useState<boolean | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [viewMode, setViewMode] = useState<'preview' | 'image'>('preview');

  useEffect(() => {
    if (!isOpen) return;

    setZoom(1);
    // If a crisp local first-page thumbnail image exists and there's no Drive file ID, allow switching between zoomable image & PDF viewer
    setViewMode('preview');

    document.body.classList.add('modal-open');
    let active = true;
    getPublicCloudinaryStatus()
      .then((status) => {
        if (!active) return;
        if (typeof status.directPdfAllowed === 'boolean') {
          setDirectPdfAllowed(status.directPdfAllowed);
        }
      })
      .catch(() => {});

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      active = false;
      document.body.classList.remove('modal-open');
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !certificate) return null;

  const certItem = certificate as CertificateItem;
  const fileId = getGoogleDriveFileId(certificate.driveLink);
  const zoomableThumbUrl = fileId
    ? `https://drive.google.com/thumbnail?id=${fileId}&sz=w2000`
    : certificate.thumbnailUrl ||
      (certificate.driveLink?.includes('hbrp_publication_822305c3.pdf')
        ? '/assets/aistudio/hbrp_publication_thumb.png'
        : '');

  const previewUrl = resolvePlayablePdfUrl(certificate.driveLink, {
    directPdfAllowed,
    cloudinaryUrl: certItem.cloudinaryUrl,
    fileName: certificate.title,
    download: false,
    forIframeEmbed: true,
  });
  const directViewUrl = resolvePlayablePdfUrl(certificate.driveLink, {
    directPdfAllowed,
    cloudinaryUrl: certItem.cloudinaryUrl,
    fileName: certificate.title,
    download: false,
    forIframeEmbed: false,
  });

  const handleZoomOut = () => setZoom((z) => Math.max(0.75, Number((z - 0.25).toFixed(2))));
  const handleZoomIn = () => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
  const handleResetZoom = () => setZoom(1);

  return (
    <div
      id="pdfModal"
      className="pdf-modal active"
      role="dialog"
      aria-modal="true"
      aria-label={`Certificate Preview for ${certificate.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pdf-modal-backdrop" onClick={onClose}></div>
      <div className="pdf-modal-box">
        <div className="pdf-modal-header">
          <div className="pdf-modal-title-wrap">
            <i className="fas fa-file-pdf" style={{ color: '#ffdb70', fontSize: '18px' }}></i>
            <span className="pdf-modal-title">{certificate.title}</span>
            <span className="pdf-modal-badge">Certificate Preview</span>
          </div>

          <div className="pdf-modal-actions">
            {zoomableThumbUrl && (
              <div className="pdf-mode-switch" role="group" aria-label="Preview mode">
                <button
                  type="button"
                  className={`pdf-action-btn ${viewMode === 'image' ? 'is-active' : ''}`}
                  onClick={() => {
                    setViewMode('image');
                    setZoom(1);
                  }}
                >
                  <i className="fas fa-search-plus"></i>
                  <span>Zoom View</span>
                </button>
                <button
                  type="button"
                  className={`pdf-action-btn ${viewMode === 'preview' ? 'is-active' : ''}`}
                  onClick={() => setViewMode('preview')}
                >
                  <i className="fas fa-file-alt"></i>
                  <span>Document</span>
                </button>
              </div>
            )}

            {viewMode === 'image' && zoomableThumbUrl && (
              <div className="pdf-zoom-controls" aria-label="Zoom controls">
                <button type="button" className="pdf-action-btn" onClick={handleZoomOut} aria-label="Zoom out">
                  <i className="fas fa-minus"></i>
                </button>
                <button type="button" className="pdf-action-btn" onClick={handleResetZoom} aria-label="Reset zoom">
                  <span>{Math.round(zoom * 100)}%</span>
                </button>
                <button type="button" className="pdf-action-btn" onClick={handleZoomIn} aria-label="Zoom in">
                  <i className="fas fa-plus"></i>
                </button>
              </div>
            )}

            {directViewUrl && (
              <a
                href={directViewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="pdf-action-btn"
                title="Open Certificate in New Tab"
              >
                <i className="fas fa-external-link-alt"></i>
                <span>Open Full</span>
              </a>
            )}
            <button
              type="button"
              className="pdf-modal-close"
              onClick={onClose}
              aria-label="Close certificate preview"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="pdf-modal-body">
          {viewMode === 'image' && zoomableThumbUrl ? (
            <div className="pdf-image-zoom-stage">
              <img
                src={zoomableThumbUrl}
                alt={certificate.title}
                referrerPolicy="no-referrer"
                className="pdf-zoomable-img"
                style={{
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top center',
                }}
              />
            </div>
          ) : (
            <iframe
              key={previewUrl}
              src={previewUrl}
              title={certificate.title}
              className="pdf-modal-iframe"
              allow="autoplay"
            ></iframe>
          )}
        </div>
      </div>
    </div>
  );
};
