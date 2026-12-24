import React from 'react';
import { ArrowDown, ArrowUp, ExternalLink, Link2, Plus, Trash2 } from 'lucide-react';
import { CustomLink } from '../../types';
import { sanitizeLinkUrl } from '../../utils/links';

interface DynamicLinksEditorProps {
  title: string;
  description?: string;
  links: CustomLink[];
  onChange: (nextLinks: CustomLink[]) => void;
  addButtonLabel?: string;
  headlinePlaceholder?: string;
  urlPlaceholder?: string;
  maxLinks?: number;
}

const createLinkId = (): string =>
  `link_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export const DynamicLinksEditor: React.FC<DynamicLinksEditorProps> = ({
  title,
  description,
  links,
  onChange,
  addButtonLabel = 'Add Another Link',
  headlinePlaceholder = 'e.g. Published Paper, GitHub Repo, Live Demo',
  urlPlaceholder = 'https://... or /assets/...',
  maxLinks = 20,
}) => {
  const handleAdd = () => {
    if (links.length >= maxLinks) return;
    onChange([...links, { id: createLinkId(), headline: '', url: '' }]);
  };

  const handleUpdate = (index: number, field: 'headline' | 'url', value: string) => {
    const next = links.map((item, i) => (i === index ? { ...item, [field]: value } : item));
    onChange(next);
  };

  const handleRemove = (index: number) => {
    onChange(links.filter((_, i) => i !== index));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= links.length) return;
    const next = [...links];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onChange(next);
  };

  return (
    <div
      style={{
        background: '#17171c',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '12px',
        padding: '16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              color: '#fafafa',
              fontSize: '0.92rem',
              fontWeight: 600,
            }}
          >
            <Link2 size={16} color="#ffdb70" aria-hidden="true" />
            <span>{title}</span>
            <span
              style={{
                fontSize: '0.72rem',
                color: '#a1a1aa',
                fontWeight: 500,
                background: 'rgba(255,255,255,0.06)',
                padding: '1px 7px',
                borderRadius: '6px',
              }}
            >
              {links.length}
            </span>
          </div>
          {description && (
            <p style={{ margin: '4px 0 0', fontSize: '0.78rem', color: '#9ca3af', lineHeight: 1.4 }}>
              {description}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleAdd}
          disabled={links.length >= maxLinks}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '7px 12px',
            borderRadius: '8px',
            background: 'rgba(255, 219, 112, 0.14)',
            border: '1px solid rgba(255, 219, 112, 0.4)',
            color: '#ffdb70',
            fontSize: '0.78rem',
            fontWeight: 600,
            cursor: links.length >= maxLinks ? 'not-allowed' : 'pointer',
            whiteSpace: 'nowrap',
            opacity: links.length >= maxLinks ? 0.5 : 1,
          }}
        >
          <Plus size={14} aria-hidden="true" />
          <span>{addButtonLabel}</span>
        </button>
      </div>

      {links.length === 0 ? (
        <div
          style={{
            padding: '14px',
            borderRadius: '8px',
            border: '1px dashed rgba(255, 255, 255, 0.14)',
            color: '#9ca3af',
            fontSize: '0.8rem',
            textAlign: 'center',
          }}
        >
          No links added yet. Click &ldquo;{addButtonLabel}&rdquo; to add a custom button or document link.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {links.map((link, idx) => {
            const rawUrl = (link.url || '').trim();
            const safeUrl = rawUrl ? sanitizeLinkUrl(rawUrl) : '';
            const hasInvalidUrl = Boolean(rawUrl) && !safeUrl;

            return (
              <div
                key={link.id || idx}
                style={{
                  background: '#111115',
                  border: `1px solid ${hasInvalidUrl ? 'rgba(239,68,68,0.5)' : 'rgba(255,255,255,0.08)'}`,
                  borderRadius: '10px',
                  padding: '10px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(140px, 0.85fr) minmax(180px, 1.45fr) auto',
                    gap: '8px',
                    alignItems: 'center',
                  }}
                >
                  <input
                    type="text"
                    value={link.headline}
                    onChange={(e) => handleUpdate(idx, 'headline', e.target.value)}
                    placeholder={headlinePlaceholder}
                    aria-label={`Link ${idx + 1} headline`}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: '#1c1c22',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#fafafa',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />

                  <input
                    type="text"
                    value={link.url}
                    onChange={(e) => handleUpdate(idx, 'url', e.target.value)}
                    placeholder={urlPlaceholder}
                    aria-label={`Link ${idx + 1} URL`}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: '#1c1c22',
                      border: `1px solid ${hasInvalidUrl ? 'rgba(239,68,68,0.65)' : 'rgba(255,255,255,0.1)'}`,
                      color: '#fafafa',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Test link in new tab"
                        aria-label={`Open link ${idx + 1} in new tab`}
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '7px',
                          border: '1px solid rgba(255,255,255,0.1)',
                          background: '#1c1c22',
                          color: '#ffdb70',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          textDecoration: 'none',
                        }}
                      >
                        <ExternalLink size={13} aria-hidden="true" />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => handleMove(idx, -1)}
                      disabled={idx === 0}
                      title="Move up"
                      aria-label={`Move link ${idx + 1} up`}
                      style={{
                        width: '28px',
                        height: '30px',
                        borderRadius: '7px',
                        border: '1px solid rgba(255,255,255,0.08)',
                        background: '#1c1c22',
                        color: idx === 0 ? '#52525b' : '#d4d4d8',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: idx === 0 ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <ArrowUp size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(idx, 1)}
                      disabled={idx === links.length - 1}
                      title="Move down"
                      aria-label={`Move link ${idx + 1} down`}
                      style={{
                        width: '28px',
                        height: '30px',
                        borderRadius: '7px',
                        border: '1px solid rgba(255,255,255,0.08)',
                        background: '#1c1c22',
                        color: idx === links.length - 1 ? '#52525b' : '#d4d4d8',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: idx === links.length - 1 ? 'not-allowed' : 'pointer',
                      }}
                    >
                      <ArrowDown size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(idx)}
                      title="Remove link"
                      aria-label={`Remove link ${idx + 1}`}
                      style={{
                        width: '30px',
                        height: '30px',
                        borderRadius: '7px',
                        border: '1px solid rgba(239,68,68,0.28)',
                        background: 'rgba(239,68,68,0.1)',
                        color: '#f87171',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <Trash2 size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {hasInvalidUrl && (
                  <div style={{ fontSize: '0.74rem', color: '#f87171' }}>
                    Enter a valid URL starting with <code>https://</code>, <code>http://</code>, or <code>/</code>.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
