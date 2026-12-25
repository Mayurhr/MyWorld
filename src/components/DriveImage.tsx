import React, { useState, useEffect, useRef } from 'react';
import {
  getGoogleDriveImageFallbacks,
  isPdfCertificate,
  getGoogleDriveFileId,
} from '../utils/drive';

interface DriveImageProps {
  driveUrl: string;
  thumbnailUrl?: string;
  alt: string;
  className?: string;
  wrapperClassName?: string;
  size?: number;
  isPublication?: boolean;
  subtitle?: string;
  fitMode?: 'cover' | 'contain';
  onClick?: () => void;
  onStatusChange?: (status: 'loading' | 'loaded' | 'error') => void;
}

export const DriveImage: React.FC<DriveImageProps> = ({
  driveUrl,
  thumbnailUrl,
  alt,
  className = '',
  wrapperClassName = '',
  size = 1000,
  isPublication = false,
  subtitle,
  fitMode,
  onClick,
  onStatusChange,
}) => {
  const [sources, setSources] = useState<string[]>([]);
  const [sourceIndex, setSourceIndex] = useState<number>(0);
  const [loaded, setLoaded] = useState<boolean>(false);
  const [error, setError] = useState<boolean>(false);
  const imgRef = useRef<HTMLImageElement>(null);

  const isPdf = isPdfCertificate(driveUrl);
  const fileId = getGoogleDriveFileId(driveUrl);
  const hasAnySource = Boolean(driveUrl?.trim() || thumbnailUrl?.trim());
  const resolvedLocalThumb = !fileId && thumbnailUrl ? thumbnailUrl : '';

  // Fall back to clean icon card if PDF has no Drive file ID/thumbnail or no link is added yet
  const isDirectPdfWithoutThumbnail = !hasAnySource || (isPdf && !fileId && !resolvedLocalThumb);
  const effectiveFitMode: 'cover' | 'contain' =
    fitMode || (isPublication || isPdf ? 'contain' : 'cover');

  useEffect(() => {
    if (isDirectPdfWithoutThumbnail) {
      setSources([]);
      setSourceIndex(0);
      setLoaded(true);
      setError(false);
      onStatusChange?.('error');
      return;
    }

    const candidates: string[] = [];
    if (fileId) {
      candidates.push(...getGoogleDriveImageFallbacks(driveUrl, size));
    } else if (resolvedLocalThumb) {
      candidates.push(resolvedLocalThumb);
    } else {
      candidates.push(...getGoogleDriveImageFallbacks(driveUrl, size));
    }

    setSources(candidates);
    setSourceIndex(0);
    setLoaded(false);
    setError(false);
    onStatusChange?.('loading');
  }, [driveUrl, resolvedLocalThumb, size, isDirectPdfWithoutThumbnail, fileId]);

  const currentSrc = sources[sourceIndex] || resolvedLocalThumb || driveUrl;

  // Check if image already loaded (e.g. from browser cache)
  useEffect(() => {
    if (isDirectPdfWithoutThumbnail) return;
    if (imgRef.current && imgRef.current.complete) {
      if (imgRef.current.naturalWidth > 0) {
        setLoaded(true);
        setError(false);
        onStatusChange?.('loaded');
      } else if (imgRef.current.src && sourceIndex < sources.length - 1) {
        setSourceIndex((prev) => prev + 1);
      } else if (imgRef.current.src) {
        setError(true);
        setLoaded(false);
        onStatusChange?.('error');
      }
    }
  }, [currentSrc, sources.length, sourceIndex, isDirectPdfWithoutThumbnail]);

  const handleLoad = () => {
    setLoaded(true);
    setError(false);
    onStatusChange?.('loaded');
  };

  const handleError = () => {
    if (sourceIndex < sources.length - 1) {
      setSourceIndex((prev) => prev + 1);
    } else {
      setLoaded(false);
      setError(true);
      onStatusChange?.('error');
    }
  };

  const handleRetry = (e: React.MouseEvent) => {
    e.stopPropagation();
    setError(false);
    setLoaded(false);
    setSourceIndex(0);
    onStatusChange?.('loading');
  };

  if (isDirectPdfWithoutThumbnail) {
    const accentColor = isPublication ? 'var(--orange-yellow-crayola, #ffdb70)' : '#f87171';
    const borderColor = isPublication ? 'rgba(255, 219, 112, 0.35)' : 'rgba(239, 68, 68, 0.28)';
    const iconBg = isPublication ? 'rgba(255, 219, 112, 0.14)' : 'rgba(239, 68, 68, 0.14)';
    const iconBorder = isPublication ? 'rgba(255, 219, 112, 0.38)' : 'rgba(239, 68, 68, 0.35)';
    return (
      <div
        className={`drive-img-wrapper loaded ${wrapperClassName} ${isPublication ? 'publication-pdf-preview' : ''}`}
        onClick={onClick}
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          background: isPublication
            ? 'linear-gradient(145deg, #1b1d24 0%, #14161b 55%, #1d1a14 100%)'
            : 'linear-gradient(145deg, #18181b 0%, #111827 100%)',
          border: `1px solid ${borderColor}`,
          gap: '8px',
          padding: '16px 14px',
          textAlign: 'center',
        }}
      >
        <span className={`pdf-corner-badge ${isPublication ? 'pub-badge' : ''}`} title={hasAnySource ? 'PDF Document' : 'Google Drive Link Pending'}>
          <i className={isPublication ? 'fas fa-book-open' : hasAnySource ? 'fas fa-file-pdf' : 'fab fa-google-drive'}></i>{' '}
          {isPublication ? 'PUBLICATION' : hasAnySource ? 'PDF' : 'DRIVE PENDING'}
        </span>
        <div
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '12px',
            backgroundColor: iconBg,
            border: `1px solid ${iconBorder}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: accentColor,
            fontSize: '21px',
          }}
        >
          <i className={isPublication ? 'fas fa-scroll' : hasAnySource ? 'fas fa-file-pdf' : 'fas fa-image'}></i>
        </div>
        <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#f4f4f5', lineHeight: 1.3 }}>
          {isPublication
            ? 'Publication Certificate'
            : hasAnySource
            ? 'PDF Certificate Document'
            : alt || 'Preview Pending'}
        </span>
        <span style={{ fontSize: '0.68rem', color: '#a1a1aa', lineHeight: 1.3 }}>
          {subtitle ||
            (hasAnySource
              ? isPublication
                ? 'Click to View Details'
                : 'Click to View PDF'
              : 'Add Google Drive link in Admin')}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`drive-img-wrapper ${!loaded && !error ? 'skeleton' : 'loaded'} ${error ? 'error-state' : ''} ${isPublication ? 'publication-thumb-frame' : ''} ${wrapperClassName}`}
      onClick={onClick}
    >
      {isPdf && !error && (
        <span className={`pdf-corner-badge ${isPublication ? 'pub-badge' : ''}`} title="PDF Document">
          <i className={isPublication ? 'fas fa-book-open' : 'fas fa-file-pdf'}></i>{' '}
          {isPublication ? 'PDF' : 'PDF'}
        </span>
      )}

      {error ? (
        <div className="img-error-placeholder">
          <i className={isPdf ? 'fas fa-file-pdf' : 'fas fa-image'}></i>
          <span className="img-error-msg">
            {fileId ? 'Thumbnail unavailable (check Drive sharing)' : 'Thumbnail unavailable'}
          </span>
          {fileId && (
            <span className="img-error-sub" style={{ fontSize: '0.72rem', opacity: 0.75 }}>
              ID: {fileId}
            </span>
          )}
          <div className="img-error-actions">
            <button type="button" className="img-retry-btn" onClick={handleRetry}>
              Retry
            </button>
          </div>
        </div>
      ) : (
        <img
          ref={imgRef}
          key={currentSrc}
          src={currentSrc}
          alt={alt}
          className={`${className} ${loaded ? 'img-visible' : 'img-hidden'} ${effectiveFitMode === 'contain' ? 'thumb-fit-contain' : ''}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onLoad={handleLoad}
          onError={handleError}
        />
      )}
    </div>
  );
};
