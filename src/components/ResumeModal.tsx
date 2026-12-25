import React, { useEffect } from 'react';
import { useResume } from '../hooks/useResume';
import { analytics } from '../services/analytics';
import {
  getDocumentDownloadUrl,
  getGoogleDriveDirectViewUrl,
  getGoogleDrivePdfPreviewUrl,
  isSafeHttpOrLocalUrl,
} from '../utils/drive';

interface ResumeModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ResumeModal: React.FC<ResumeModalProps> = ({ isOpen, onClose }) => {
  const { resume } = useResume();

  useEffect(() => {
    if (!isOpen) return;

    analytics.trackResumeView();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const rawSource = resume?.resumePdfUrl || '';
  const hasResumeUrl = Boolean(rawSource && isSafeHttpOrLocalUrl(rawSource));
  const previewUrl = hasResumeUrl ? getGoogleDrivePdfPreviewUrl(rawSource) : '';
  const viewUrl = hasResumeUrl ? getGoogleDriveDirectViewUrl(rawSource) : '';
  const rawDownloadSource = resume?.downloadUrl || rawSource;
  const downloadUrl =
    rawDownloadSource && isSafeHttpOrLocalUrl(rawDownloadSource)
      ? getDocumentDownloadUrl(rawDownloadSource)
      : '';

  return (
    <div
      id="resumeModal"
      className="resume-modal"
      style={{ display: 'flex' }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="resume-modal-content">
        <button
          type="button"
          className="resume-close"
          onClick={onClose}
          aria-label="Close Resume"
        >
          <ion-icon name="close-outline"></ion-icon>
        </button>

        <h2>My Resume</h2>

        {hasResumeUrl ? (
          <>
            <iframe
              id="resumeFrame"
              key={previewUrl}
              src={previewUrl}
              width="100%"
              height="550"
              title="Mayur H R Resume"
            />

            <div className="resume-actions">
              <a
                id="previewResumeBtn"
                href={viewUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => analytics.trackResumeView()}
              >
                View PDF
              </a>

              {downloadUrl && (
                <a
                  id="downloadResumeBtn"
                  href={downloadUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => analytics.trackResumeDownload()}
                >
                  Download PDF
                </a>
              )}
            </div>
          </>
        ) : (
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              color: '#a1a1aa',
              background: '#141418',
              borderRadius: '12px',
              border: '1px solid rgba(255,255,255,0.08)',
              marginTop: '12px',
            }}
          >
            <i
              className="fas fa-file-pdf"
              style={{ fontSize: '36px', color: '#ffdb70', marginBottom: '12px' }}
              aria-hidden="true"
            ></i>
            <p style={{ margin: '0 0 6px 0', color: '#f4f4f5', fontWeight: 600 }}>
              Resume link not added yet
            </p>
            <p style={{ margin: 0, fontSize: '0.88rem' }}>
              Add a public Google Drive sharing link in Admin &rarr; Resume PDF to enable viewing and downloads.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
