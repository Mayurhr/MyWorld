import React, { useState, useEffect, useRef } from 'react';
import { getGoogleDriveImageFallbacks } from '../utils/drive';

interface QuickImageOverlayProps {
  isOpen: boolean;
  onClose: () => void;
  items: string[];
  initialIndex?: number;
}

export const QuickImageOverlay: React.FC<QuickImageOverlayProps> = ({
  isOpen,
  onClose,
  items,
  initialIndex = 0,
}) => {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [fallbackIndex, setFallbackIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStartRef = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

  const resetTransform = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
    dragStartRef.current = null;
  };

  useEffect(() => {
    setCurrentIndex(initialIndex);
    setFallbackIndex(0);
    resetTransform();
  }, [initialIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        e.stopImmediatePropagation();
      } else if (e.key === 'ArrowLeft' && items.length > 1) {
        setCurrentIndex((prev) => (prev - 1 + items.length) % items.length);
        setFallbackIndex(0);
        resetTransform();
        e.stopImmediatePropagation();
      } else if (e.key === 'ArrowRight' && items.length > 1) {
        setCurrentIndex((prev) => (prev + 1) % items.length);
        setFallbackIndex(0);
        resetTransform();
        e.stopImmediatePropagation();
      } else if (e.key === '+' || e.key === '=') {
        setZoom((z) => Math.min(4, Number((z + 0.35).toFixed(2))));
      } else if (e.key === '-') {
        setZoom((z) => {
          const next = Math.max(1, Number((z - 0.35).toFixed(2)));
          if (next === 1) setOffset({ x: 0, y: 0 });
          return next;
        });
      } else if (e.key === '0') {
        resetTransform();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, items.length, onClose]);

  if (!isOpen || !items.length) return null;

  const currentItem = items[currentIndex];
  const fallbacks = getGoogleDriveImageFallbacks(currentItem, 2500);
  const src = fallbacks[fallbackIndex] || currentItem;

  const handleZoomIn = (e: React.MouseEvent) => {
    e.stopPropagation();
    setZoom((z) => Math.min(4, Number((z + 0.4).toFixed(2))));
  };

  const handleZoomOut = (e: React.MouseEvent) => {
    e.stopPropagation();
    setZoom((z) => {
      const next = Math.max(1, Number((z - 0.4).toFixed(2)));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handleZoomReset = (e: React.MouseEvent) => {
    e.stopPropagation();
    resetTransform();
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => {
      const next = Math.min(4, Math.max(1, Number((z + delta).toFixed(2))));
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (zoom <= 1) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!isDragging || !dragStartRef.current || zoom <= 1) return;
    setOffset({
      x: dragStartRef.current.startX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.startY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (zoom > 1) {
      resetTransform();
    } else {
      setZoom(2);
    }
  };

  return (
    <div
      id="quickImageOverlay"
      className="quick-image-overlay"
      aria-hidden="false"
      onWheel={handleWheel}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <button
        type="button"
        className="quick-image-close"
        aria-label="Close enlarged image"
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
      >
        ✕
      </button>

      {/* Zoom Controls Toolbar */}
      <div
        className="quick-image-zoom-controls"
        role="toolbar"
        aria-label="Image zoom controls"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="quick-zoom-btn"
          onClick={handleZoomOut}
          disabled={zoom <= 1}
          aria-label="Zoom out"
          title="Zoom out (-)"
        >
          <i className="fas fa-search-minus" aria-hidden="true"></i>
        </button>
        <span className="quick-zoom-level" aria-live="polite">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          className="quick-zoom-btn"
          onClick={handleZoomIn}
          disabled={zoom >= 4}
          aria-label="Zoom in"
          title="Zoom in (+)"
        >
          <i className="fas fa-search-plus" aria-hidden="true"></i>
        </button>
        {zoom > 1 && (
          <button
            type="button"
            className="quick-zoom-btn quick-zoom-reset"
            onClick={handleZoomReset}
            aria-label="Reset zoom"
            title="Reset zoom (0)"
          >
            Reset
          </button>
        )}
      </div>

      {items.length > 1 && (
        <>
          <button
            type="button"
            className="quick-image-nav quick-image-prev"
            aria-label="Previous image"
            onClick={(e) => {
              e.stopPropagation();
              setCurrentIndex((prev) => (prev - 1 + items.length) % items.length);
              setFallbackIndex(0);
              resetTransform();
            }}
          >
            &#8249;
          </button>

          <button
            type="button"
            className="quick-image-nav quick-image-next"
            aria-label="Next image"
            onClick={(e) => {
              e.stopPropagation();
              setCurrentIndex((prev) => (prev + 1) % items.length);
              setFallbackIndex(0);
              resetTransform();
            }}
          >
            &#8250;
          </button>

          <div className="quick-image-counter" aria-live="polite">
            {currentIndex + 1} / {items.length}
          </div>
        </>
      )}

      <img
        id="quickImageOverlayImg"
        key={src}
        src={src}
        alt="Enlarged view"
        referrerPolicy="no-referrer"
        onDoubleClick={handleDoubleClick}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onError={() => {
          if (fallbackIndex < fallbacks.length - 1) {
            setFallbackIndex((prev) => prev + 1);
          }
        }}
        draggable={false}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        style={{
          transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})`,
          cursor: zoom > 1 ? (isDragging ? 'grabbing' : 'grab') : 'zoom-in',
          transition: isDragging ? 'none' : 'transform 0.16s ease-out',
          touchAction: zoom > 1 ? 'none' : 'auto',
        }}
      />
    </div>
  );
};
