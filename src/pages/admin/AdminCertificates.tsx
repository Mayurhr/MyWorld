import React, { useState, useEffect, useMemo } from 'react';
import {
  getCertificates,
  saveCertificate,
  deleteCertificate,
  isFirestoreCloudConnected,
  CertificateItem,
} from '../../services/portfolioService';
import { DriveImage } from '../../components/DriveImage';
import { FullscreenImageModal } from '../../components/FullscreenImageModal';
import { PdfModal } from '../../components/PdfModal';
import {
  checkGoogleDriveAccessibility,
  isPdfCertificate,
  getGoogleDriveFileId,
  getGoogleDriveUrlValidation,
  DriveAccessibilityCheck,
} from '../../utils/drive';
import { isPublicationCertificate } from '../../services/certificateService';
import { DynamicLinksEditor } from '../../components/admin/DynamicLinksEditor';
import { getEditableCertificateLinks, sanitizeLinkUrl } from '../../utils/links';

export const AdminCertificates: React.FC = () => {
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'published' | 'draft'>('all');

  // Modal form states
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [editingCert, setEditingCert] = useState<Partial<CertificateItem> | null>(null);
  const [originalDriveLink, setOriginalDriveLink] = useState<string>('');
  const [eventPhotoInput, setEventPhotoInput] = useState<string>('');
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [thumbStatus, setThumbStatus] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [checkingDrive, setCheckingDrive] = useState<boolean>(false);
  const [driveCheck, setDriveCheck] = useState<DriveAccessibilityCheck | null>(null);

  // Delete confirmation modal
  const [deleteTarget, setDeleteTarget] = useState<CertificateItem | null>(null);

  // Preview modals
  const [previewCert, setPreviewCert] = useState<CertificateItem | null>(null);

  const loadAllCertificates = async () => {
    try {
      setLoading(true);
      const list = await getCertificates(true);
      setCertificates(list);
    } catch (err) {
      console.error('Error loading certificates:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAllCertificates();
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>();
    certificates.forEach((c) => {
      if (c.category) set.add(c.category);
    });
    return Array.from(set).sort();
  }, [certificates]);

  const urlValidation = useMemo(
    () => getGoogleDriveUrlValidation(editingCert?.driveLink || ''),
    [editingCert?.driveLink]
  );

  useEffect(() => {
    if (!editingCert?.driveLink?.trim()) {
      setThumbStatus('idle');
    } else if (!urlValidation.valid) {
      setThumbStatus('error');
    }
  }, [editingCert?.driveLink, urlValidation.valid]);

  const handleOpenAdd = () => {
    setEditingCert({
      title: '',
      issuer: '',
      year: new Date().getFullYear().toString(),
      category: 'Certificate',
      featured: false,
      viewAchievement: false,
      driveLink: '',
      links: [],
      status: 'published',
      order: certificates.length + 1,
      achievement: {
        experience: '',
        eventPhotos: [],
        github: '',
        presentation: '',
        demoVideo: '',
      },
      publication: {
        doi: '',
      },
    });
    setOriginalDriveLink('');
    setEventPhotoInput('');
    setShowAdvanced(false);
    setThumbStatus('idle');
    setDriveCheck(null);
    setActionError(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (cert: CertificateItem) => {
    setEditingCert({
      ...cert,
      links: getEditableCertificateLinks(cert, isPublicationCertificate(cert)),
      achievement: cert.achievement
        ? {
            ...cert.achievement,
            eventPhotos: cert.achievement.eventPhotos || [],
          }
        : {
            experience: '',
            eventPhotos: [],
            github: '',
            presentation: '',
            demoVideo: '',
          },
      publication: cert.publication ? { ...cert.publication } : { doi: '' },
    });
    setOriginalDriveLink(cert.driveLink || '');
    setEventPhotoInput('');
    setShowAdvanced(isPublicationCertificate(cert));
    setThumbStatus('idle');
    setDriveCheck(null);
    setActionError(null);
    setIsFormOpen(true);
  };

  const showSuccessNotice = (message: string) => {
    setActionSuccess(message);
    window.setTimeout(() => {
      setActionSuccess((curr) => (curr === message ? null : curr));
    }, 5000);
  };

  const handleDriveLinkChange = (value: string) => {
    if (!editingCert) return;
    setDriveCheck(null);
    const isChanged = value.trim() !== originalDriveLink.trim();
    const nextFileId = getGoogleDriveFileId(value);
    setEditingCert({
      ...editingCert,
      driveLink: value,
      thumbnailUrl: isChanged && nextFileId ? '' : isChanged ? '' : editingCert.thumbnailUrl,
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCert || !editingCert.title?.trim()) {
      setActionError('Please enter a Certificate Title.');
      return;
    }

    const rawLinks = editingCert.links || [];
    const cleanedLinks = [];
    for (const item of rawLinks) {
      const headline = (item.headline || '').trim();
      const rawUrl = (item.url || '').trim();
      if (!headline && !rawUrl) continue;
      if (!headline || !rawUrl) {
        setActionError('Each link row needs both a Link Headline and a URL.');
        return;
      }
      const safeUrl = sanitizeLinkUrl(rawUrl);
      if (!safeUrl) {
        setActionError(`Invalid URL for "${headline}". Use https://, http://, or a relative / path.`);
        return;
      }
      cleanedLinks.push({
        id: item.id || `link_${Date.now().toString(36)}_${cleanedLinks.length}`,
        headline,
        url: safeUrl,
      });
    }

    const driveRaw = (editingCert.driveLink || '').trim();
    if (driveRaw) {
      const validation = getGoogleDriveUrlValidation(driveRaw);
      if (!validation.valid) {
        setActionError(validation.reason || 'Please enter a valid Google Drive certificate URL.');
        return;
      }
    }

    const doiValue = editingCert.publication?.doi?.trim() || '';
    if (doiValue && !/^https?:\/\//i.test(doiValue)) {
      setActionError('Publication DOI / Verification URL must start with https:// or http://');
      return;
    }

    try {
      setActionError(null);
      setActionSuccess(null);
      setIsSaving(true);

      const hasPubData = Boolean(
        doiValue ||
          editingCert.publication?.journal?.trim() ||
          editingCert.publication?.manuscriptTitle?.trim() ||
          editingCert.publication?.publisher?.trim() ||
          editingCert.publication?.volume?.trim() ||
          editingCert.publication?.issue?.trim() ||
          editingCert.publication?.eIssn?.trim()
      );

      const cleanedPublication = hasPubData
        ? {
            ...editingCert.publication,
            doi: doiValue || undefined,
          }
        : undefined;

      const shortDescription = editingCert.achievement?.experience?.trim() || '';
      const hasEventPhotos = (editingCert.achievement?.eventPhotos || []).length > 0;
      const shouldShowAchievement =
        Boolean(editingCert.viewAchievement) ||
        Boolean(shortDescription) ||
        hasEventPhotos ||
        hasPubData ||
        cleanedLinks.length > 0;

      const driveFileId = getGoogleDriveFileId(driveRaw);
      const payload: Partial<CertificateItem> = {
        ...editingCert,
        title: editingCert.title.trim(),
        issuer: editingCert.issuer?.trim() || '',
        year: editingCert.year?.trim() || '',
        category: editingCert.category?.trim() || 'Certificate',
        driveLink: driveRaw,
        thumbnailUrl: driveFileId ? '' : editingCert.thumbnailUrl || '',
        links: cleanedLinks,
        // Clear legacy fixed external link fields so removals inside Links & Documents stick
        github: '',
        presentation: '',
        offerLetter: '',
        demoVideo: '',
        viewAchievement: shouldShowAchievement,
        achievement: {
          ...editingCert.achievement,
          experience: shortDescription,
          eventPhotos: editingCert.achievement?.eventPhotos || [],
          github: '',
          presentation: '',
          offerLetter: '',
          demoVideo: '',
        },
        ...(cleanedPublication ? { publication: cleanedPublication } : { publication: undefined }),
      };

      await saveCertificate(payload);
      const savedToCloud = isFirestoreCloudConnected();
      setIsFormOpen(false);
      setEditingCert(null);
      await loadAllCertificates();
      showSuccessNotice(
        `${editingCert.id ? 'Certificate updated' : 'Certificate added'} (${
          savedToCloud ? 'saved to Cloud Firestore' : 'saved locally — connect Google to persist across redeploys'
        }).`
      );
    } catch (err: any) {
      setActionError(`Failed to save certificate: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleCheckDriveAccess = async () => {
    const rawUrl = editingCert?.driveLink?.trim() || '';
    if (!rawUrl) return;
    setCheckingDrive(true);
    setActionError(null);
    try {
      const token = sessionStorage.getItem('admin_session_token');
      const result = await checkGoogleDriveAccessibility(
        rawUrl,
        token ? `Bearer ${token}` : undefined
      );
      setDriveCheck(result);
      if (result.accessible) {
        setThumbStatus('loaded');
      } else {
        setThumbStatus('error');
      }
    } catch (err: any) {
      setActionError(err?.message || 'Could not validate Google Drive link.');
    } finally {
      setCheckingDrive(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setActionError(null);
      setActionSuccess(null);
      await deleteCertificate(deleteTarget.id);
      const deletedTitle = deleteTarget.title;
      setDeleteTarget(null);
      await loadAllCertificates();
      showSuccessNotice(`Deleted "${deletedTitle}".`);
    } catch (err: any) {
      setActionError(`Failed to delete certificate: ${err.message}`);
    }
  };

  const handleTogglePublish = async (cert: CertificateItem) => {
    const nextStatus = cert.status === 'published' ? 'draft' : 'published';
    try {
      setActionError(null);
      setActionSuccess(null);
      await saveCertificate({ ...cert, status: nextStatus });
      await loadAllCertificates();
      showSuccessNotice(`Marked as ${nextStatus}.`);
    } catch (err: any) {
      setActionError(`Failed to update status: ${err.message}`);
    }
  };

  const handleAddEventPhoto = (url: string) => {
    if (!url.trim() || !editingCert) return;
    const currentPhotos = editingCert.achievement?.eventPhotos || [];
    setEditingCert({
      ...editingCert,
      achievement: {
        ...editingCert.achievement,
        eventPhotos: [...currentPhotos, url.trim()],
      },
    });
    setEventPhotoInput('');
  };

  const handleRemoveEventPhoto = (photoUrl: string) => {
    if (!editingCert) return;
    const currentPhotos = editingCert.achievement?.eventPhotos || [];
    setEditingCert({
      ...editingCert,
      achievement: {
        ...editingCert.achievement,
        eventPhotos: currentPhotos.filter((p) => p !== photoUrl),
      },
    });
  };

  const filteredCertificates = certificates.filter((c) => {
    if (filterStatus !== 'all' && c.status !== filterStatus) return false;
    if (filterCategory !== 'all' && c.category !== filterCategory) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchTitle = c.title.toLowerCase().includes(q);
      const matchIssuer = (c.issuer || '').toLowerCase().includes(q);
      if (!matchTitle && !matchIssuer) return false;
    }
    return true;
  });

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '10px 14px',
    backgroundColor: '#121214',
    border: '1px solid #3f3f46',
    borderRadius: '8px',
    color: '#fff',
    fontSize: '0.88rem',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '20px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 6px 0', color: '#fff' }}>
            Certificates &amp; Achievements
          </h1>
          <p style={{ margin: 0, color: '#a1a1aa', fontSize: '0.9rem' }}>
            Paste a public Google Drive link (Anyone with the link – Viewer) to automatically generate the thumbnail and preview.
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          style={{
            padding: '10px 20px',
            background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
            color: '#fff',
            border: 'none',
            borderRadius: '10px',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
          }}
        >
          <i className="fas fa-plus"></i>
          <span>Add Certificate</span>
        </button>
      </div>

      {actionSuccess && (
        <div
          role="status"
          style={{
            padding: '12px 16px',
            marginBottom: '18px',
            borderRadius: '10px',
            backgroundColor: 'rgba(16, 185, 129, 0.14)',
            border: '1px solid rgba(16, 185, 129, 0.35)',
            color: '#6ee7b7',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{actionSuccess}</span>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {actionError && !isFormOpen && (
        <div
          role="alert"
          style={{
            padding: '12px 16px',
            marginBottom: '18px',
            borderRadius: '10px',
            backgroundColor: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            color: '#fca5a5',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Filters Toolbar */}
      <div
        style={{
          backgroundColor: '#121214',
          border: '1px solid #27272a',
          borderRadius: '14px',
          padding: '16px',
          marginBottom: '22px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '12px',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', flex: 1, minWidth: '220px' }}>
          <input
            type="text"
            placeholder="Search by title or issuer..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              flex: '1 1 200px',
              padding: '8px 14px',
              backgroundColor: '#18181b',
              border: '1px solid #3f3f46',
              borderRadius: '8px',
              color: '#fff',
              fontSize: '0.85rem',
              outline: 'none',
            }}
          />

          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            style={{
              padding: '8px 14px',
              backgroundColor: '#18181b',
              border: '1px solid #3f3f46',
              borderRadius: '8px',
              color: '#fff',
              fontSize: '0.85rem',
              outline: 'none',
            }}
          >
            <option value="all">All Categories</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as any)}
            style={{
              padding: '8px 14px',
              backgroundColor: '#18181b',
              border: '1px solid #3f3f46',
              borderRadius: '8px',
              color: '#fff',
              fontSize: '0.85rem',
              outline: 'none',
            }}
          >
            <option value="all">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>

        <div style={{ fontSize: '0.82rem', color: '#a1a1aa' }}>
          Showing <strong>{filteredCertificates.length}</strong> of <strong>{certificates.length}</strong> records
        </div>
      </div>

      {/* Certificates List */}
      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#a1a1aa' }}>
          <i className="fas fa-spinner fa-spin" style={{ fontSize: '2rem', marginBottom: '12px' }}></i>
          <p>Loading certificate collection...</p>
        </div>
      ) : filteredCertificates.length === 0 ? (
        <div
          style={{
            backgroundColor: '#121214',
            border: '1px solid #27272a',
            borderRadius: '16px',
            padding: '48px 20px',
            textAlign: 'center',
            color: '#a1a1aa',
          }}
        >
          <i className="fas fa-award" style={{ fontSize: '2.5rem', marginBottom: '12px', opacity: 0.5 }}></i>
          <p>No certificates found matching your search or filters.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {filteredCertificates.map((c, idx) => (
            <div
              key={c.id || idx}
              style={{
                backgroundColor: '#121214',
                border: '1px solid #27272a',
                borderRadius: '14px',
                padding: '14px 18px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: '1 1 260px', minWidth: 0 }}>
                <div
                  style={{
                    width: '72px',
                    height: '54px',
                    borderRadius: '8px',
                    overflow: 'hidden',
                    backgroundColor: '#18181b',
                    flexShrink: 0,
                  }}
                >
                  <DriveImage
                    driveUrl={c.driveLink}
                    thumbnailUrl={c.thumbnailUrl}
                    alt={c.title}
                    className="certificate-thumb"
                    size={260}
                    isPublication={isPublicationCertificate(c)}
                  />
                </div>

                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#fff' }}>
                      {c.title}
                    </h3>
                    {isPublicationCertificate(c) && (
                      <span style={{ fontSize: '0.68rem', color: '#ffdb70', background: 'rgba(255, 219, 112, 0.14)', padding: '2px 6px', borderRadius: '4px' }}>
                        Publication
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: '0.68rem',
                        fontWeight: 600,
                        color: c.status === 'published' ? '#34d399' : '#f59e0b',
                        background: c.status === 'published' ? 'rgba(52, 211, 153, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                        padding: '2px 6px',
                        borderRadius: '4px',
                      }}
                    >
                      {c.status.toUpperCase()}
                    </span>
                  </div>

                  <div style={{ color: '#a1a1aa', fontSize: '0.8rem' }}>
                    {c.issuer} • {c.year} • {c.category}
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setPreviewCert(c)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#d4d4d8',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <i className="fas fa-eye"></i>
                  <span>Preview</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleTogglePublish(c)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: c.status === 'published' ? '#f59e0b' : '#34d399',
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                  }}
                >
                  {c.status === 'published' ? 'Draft' : 'Publish'}
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenEdit(c)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#60a5fa',
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <i className="fas fa-edit"></i>
                  <span>Edit</span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteTarget(c)}
                  style={{
                    padding: '6px 10px',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    borderRadius: '8px',
                    color: '#f87171',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                  title="Delete certificate"
                  aria-label={`Delete ${c.title}`}
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Simplified Add / Edit Certificate Modal */}
      {isFormOpen && editingCert && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFormOpen(false);
          }}
        >
          <div
            style={{
              backgroundColor: '#18181b',
              border: '1px solid #27272a',
              borderRadius: '16px',
              width: '100%',
              maxWidth: '640px',
              maxHeight: '92vh',
              overflowY: 'auto',
              padding: '24px',
              color: '#f4f4f5',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.8)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>
                {editingCert.id ? 'Edit Certificate' : 'Add Certificate'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                aria-label="Close modal"
                style={{ background: 'none', border: 'none', color: '#a1a1aa', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            {actionError && (
              <div
                role="alert"
                style={{
                  padding: '10px 14px',
                  marginBottom: '14px',
                  borderRadius: '8px',
                  backgroundColor: 'rgba(239, 68, 68, 0.14)',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  color: '#fca5a5',
                  fontSize: '0.84rem',
                }}
              >
                {actionError}
              </div>
            )}

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {/* 1. Certificate Title */}
              <div>
                <label htmlFor="cert-title-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '5px' }}>
                  Certificate Title *
                </label>
                <input
                  id="cert-title-input"
                  type="text"
                  required
                  value={editingCert.title || ''}
                  onChange={(e) => setEditingCert({ ...editingCert, title: e.target.value })}
                  placeholder="e.g., Research Paper Publication – Digital Vision Companion"
                  style={inputStyle}
                />
              </div>

              {/* 2. Issuing Organization, 3. Issue Date / Year & Category */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '12px' }}>
                <div>
                  <label htmlFor="cert-issuer-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '5px' }}>
                    Issuing Organization
                  </label>
                  <input
                    id="cert-issuer-input"
                    type="text"
                    value={editingCert.issuer || ''}
                    onChange={(e) => setEditingCert({ ...editingCert, issuer: e.target.value })}
                    placeholder="e.g., HBRP Publication Pvt. Ltd."
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label htmlFor="cert-year-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '5px' }}>
                    Year / Date
                  </label>
                  <input
                    id="cert-year-input"
                    type="text"
                    value={editingCert.year || ''}
                    onChange={(e) => setEditingCert({ ...editingCert, year: e.target.value })}
                    placeholder="e.g., 2027 or 09/12/2026"
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label htmlFor="cert-category-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '5px' }}>
                    Category
                  </label>
                  <input
                    id="cert-category-input"
                    type="text"
                    value={editingCert.category || ''}
                    onChange={(e) => setEditingCert({ ...editingCert, category: e.target.value })}
                    placeholder="Certificate, Hackathon, Research Publication"
                    style={inputStyle}
                  />
                </div>
              </div>

              {/* 4. Short Description */}
              <div>
                <label htmlFor="cert-desc-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '5px' }}>
                  Short Description
                </label>
                <textarea
                  id="cert-desc-input"
                  rows={3}
                  value={editingCert.achievement?.experience || ''}
                  onChange={(e) =>
                    setEditingCert({
                      ...editingCert,
                      achievement: {
                        ...editingCert.achievement,
                        experience: e.target.value,
                      },
                    })
                  }
                  placeholder="Brief summary of this certificate or achievement..."
                  style={{ ...inputStyle, resize: 'vertical', fontFamily: 'inherit' }}
                />
              </div>

              {/* 5. Certificate Preview / Google Drive URL + Live Thumbnail Preview */}
              <div>
                <label htmlFor="cert-drive-input" style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '5px' }}>
                  Certificate / Preview Source URL (Google Drive link or local path)
                </label>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <input
                    id="cert-drive-input"
                    type="text"
                    value={editingCert.driveLink || ''}
                    onChange={(e) => handleDriveLinkChange(e.target.value)}
                    placeholder="https://drive.google.com/file/d/FILE_ID/view?usp=sharing"
                    style={{
                      ...inputStyle,
                      flex: '1 1 260px',
                      borderColor:
                        editingCert.driveLink?.trim() && !urlValidation.valid
                          ? '#ef4444'
                          : '#3f3f46',
                    }}
                  />
                  {urlValidation.isGoogleDrive && urlValidation.valid && (
                    <button
                      type="button"
                      onClick={handleCheckDriveAccess}
                      disabled={checkingDrive}
                      data-testid="check-cert-drive-btn"
                      style={{
                        padding: '10px 14px',
                        borderRadius: '8px',
                        border: '1px solid rgba(59, 130, 246, 0.5)',
                        backgroundColor: 'rgba(37, 99, 235, 0.16)',
                        color: '#93c5fd',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        cursor: checkingDrive ? 'not-allowed' : 'pointer',
                        whiteSpace: 'nowrap',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '7px',
                      }}
                    >
                      <i className={checkingDrive ? 'fas fa-spinner fa-spin' : 'fas fa-shield-alt'}></i>
                      <span>{checkingDrive ? 'Checking...' : 'Check Public Access'}</span>
                    </button>
                  )}
                </div>
                {driveCheck && (
                  <div
                    style={{
                      marginTop: '6px',
                      padding: '8px 10px',
                      borderRadius: '8px',
                      fontSize: '0.76rem',
                      backgroundColor: driveCheck.accessible
                        ? 'rgba(16, 185, 129, 0.12)'
                        : 'rgba(245, 158, 11, 0.12)',
                      border: driveCheck.accessible
                        ? '1px solid rgba(16, 185, 129, 0.35)'
                        : '1px solid rgba(245, 158, 11, 0.4)',
                      color: driveCheck.accessible ? '#6ee7b7' : '#fcd34d',
                    }}
                  >
                    {driveCheck.accessible
                      ? `Public access verified (${driveCheck.fileKind.toUpperCase()}). Preview is ready.`
                      : driveCheck.warning ||
                        'This Google Drive file appears private or inaccessible. Set sharing to "Anyone with the link – Viewer".'}
                  </div>
                )}
                <div style={{ marginTop: '6px', fontSize: '0.74rem', color: '#a1a1aa' }}>
                  Paste a public Google Drive sharing link (<strong style={{ color: '#e4e4e7' }}>Anyone with the link – Viewer</strong>). Thumbnails and PDF previews load directly from Google Drive.
                </div>

                {/* Live Thumbnail Validation & Preview Box */}
                {editingCert.driveLink?.trim() && (
                  <div
                    style={{
                      marginTop: '10px',
                      padding: '12px',
                      borderRadius: '10px',
                      backgroundColor: '#121214',
                      border: !urlValidation.valid || thumbStatus === 'error'
                        ? '1px solid rgba(239, 68, 68, 0.45)'
                        : thumbStatus === 'loaded'
                        ? '1px solid rgba(16, 185, 129, 0.4)'
                        : '1px solid #27272a',
                      display: 'flex',
                      gap: '14px',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                    }}
                  >
                    {urlValidation.valid ? (
                      <>
                        <div
                          style={{
                            width: '120px',
                            height: '86px',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            backgroundColor: '#18181b',
                            border: '1px solid #3f3f46',
                            flexShrink: 0,
                          }}
                        >
                          <DriveImage
                            driveUrl={editingCert.driveLink}
                            thumbnailUrl={editingCert.thumbnailUrl}
                            alt={editingCert.title || 'Certificate Preview'}
                            className="certificate-thumb"
                            size={400}
                            isPublication={isPublicationCertificate(editingCert as CertificateItem)}
                            onStatusChange={setThumbStatus}
                          />
                        </div>
                        <div style={{ flex: 1, minWidth: '180px', fontSize: '0.8rem' }}>
                          {urlValidation.fileId && (
                            <div style={{ color: '#93c5fd', marginBottom: '4px', fontFamily: 'monospace', fontSize: '0.74rem' }}>
                              File ID: {urlValidation.fileId}
                            </div>
                          )}
                          {thumbStatus === 'loaded' && (
                            <div style={{ color: '#34d399', fontWeight: 600 }}>
                              <i className="fas fa-check-circle" style={{ marginRight: '6px' }}></i>
                              Thumbnail preview verified
                            </div>
                          )}
                          {thumbStatus === 'loading' && (
                            <div style={{ color: '#a1a1aa' }}>
                              <i className="fas fa-spinner fa-spin" style={{ marginRight: '6px' }}></i>
                              Loading thumbnail preview...
                            </div>
                          )}
                          {thumbStatus === 'error' && (
                            <div style={{ color: '#fca5a5', lineHeight: 1.4 }}>
                              <i className="fas fa-exclamation-triangle" style={{ marginRight: '6px' }}></i>
                              Could not load thumbnail. Confirm the Google Drive file is shared as &ldquo;Anyone with the link – Viewer&rdquo;.
                            </div>
                          )}
                        </div>
                      </>
                    ) : (
                      <div style={{ color: '#fca5a5', fontSize: '0.8rem' }}>
                        <i className="fas fa-exclamation-circle" style={{ marginRight: '6px' }}></i>
                        {urlValidation.reason}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 6. Flexible Links & Documents */}
              <DynamicLinksEditor
                title="Links & Documents"
                description="Add any links to show inside this achievement modal (DOI paper, certificate PDF, GitHub repo, presentation, demo video)."
                links={editingCert.links || []}
                onChange={(nextLinks) => setEditingCert({ ...editingCert, links: nextLinks })}
                addButtonLabel="Add Another Link"
                headlinePlaceholder="e.g. Published Paper (DOI), Publication Certificate, Source Code"
                urlPlaceholder="https://... or /assets/..."
              />

              {/* Collapsible Advanced Options (preserves category, featured, publication metadata, event photos) */}
              <div style={{ borderTop: '1px solid #27272a', paddingTop: '10px' }}>
                <button
                  type="button"
                  onClick={() => setShowAdvanced((v) => !v)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#a1a1aa',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: 0,
                  }}
                >
                  <i className={`fas fa-chevron-${showAdvanced ? 'down' : 'right'}`} style={{ fontSize: '11px' }}></i>
                  <span>More Options (Category, Publication Metadata, Photos &amp; Links)</span>
                </button>

                {showAdvanced && (
                  <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '12px', padding: '14px', backgroundColor: '#121214', borderRadius: '10px', border: '1px solid #27272a' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', color: '#d4d4d8', marginBottom: '4px' }}>
                          Category
                        </label>
                        <input
                          type="text"
                          value={editingCert.category || ''}
                          onChange={(e) => setEditingCert({ ...editingCert, category: e.target.value })}
                          placeholder="Certificate, Hackathon, Research Publication"
                          style={{ ...inputStyle, padding: '8px 10px', fontSize: '0.82rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.76rem', color: '#d4d4d8', marginBottom: '4px' }}>
                          Status
                        </label>
                        <select
                          value={editingCert.status || 'published'}
                          onChange={(e) => setEditingCert({ ...editingCert, status: e.target.value as any })}
                          style={{ ...inputStyle, padding: '8px 10px', fontSize: '0.82rem' }}
                        >
                          <option value="published">Published</option>
                          <option value="draft">Draft</option>
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '0.82rem' }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(editingCert.featured)}
                          onChange={(e) => setEditingCert({ ...editingCert, featured: e.target.checked })}
                        />
                        <span>Featured badge</span>
                      </label>
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(editingCert.viewAchievement)}
                          onChange={(e) => setEditingCert({ ...editingCert, viewAchievement: e.target.checked })}
                        />
                        <span>Open detail view modal on click</span>
                      </label>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '8px' }}>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', color: '#a1a1aa', marginBottom: '3px' }}>Journal</label>
                        <input
                          type="text"
                          value={editingCert.publication?.journal || ''}
                          onChange={(e) =>
                            setEditingCert({
                              ...editingCert,
                              publication: { ...editingCert.publication, journal: e.target.value },
                            })
                          }
                          style={{ ...inputStyle, padding: '7px 10px', fontSize: '0.8rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', color: '#a1a1aa', marginBottom: '3px' }}>Volume</label>
                        <input
                          type="text"
                          value={editingCert.publication?.volume || ''}
                          onChange={(e) =>
                            setEditingCert({
                              ...editingCert,
                              publication: { ...editingCert.publication, volume: e.target.value },
                            })
                          }
                          style={{ ...inputStyle, padding: '7px 10px', fontSize: '0.8rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', color: '#a1a1aa', marginBottom: '3px' }}>Issue</label>
                        <input
                          type="text"
                          value={editingCert.publication?.issue || ''}
                          onChange={(e) =>
                            setEditingCert({
                              ...editingCert,
                              publication: { ...editingCert.publication, issue: e.target.value },
                            })
                          }
                          style={{ ...inputStyle, padding: '7px 10px', fontSize: '0.8rem' }}
                        />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: '0.74rem', color: '#a1a1aa', marginBottom: '3px' }}>e-ISSN</label>
                        <input
                          type="text"
                          value={editingCert.publication?.eIssn || ''}
                          onChange={(e) =>
                            setEditingCert({
                              ...editingCert,
                              publication: { ...editingCert.publication, eIssn: e.target.value },
                            })
                          }
                          style={{ ...inputStyle, padding: '7px 10px', fontSize: '0.8rem' }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', color: '#a1a1aa', marginBottom: '3px' }}>GitHub Repository URL</label>
                      <input
                        type="url"
                        value={editingCert.github || ''}
                        onChange={(e) => setEditingCert({ ...editingCert, github: e.target.value })}
                        placeholder="https://github.com/..."
                        style={{ ...inputStyle, padding: '7px 10px', fontSize: '0.8rem' }}
                      />
                    </div>

                    <div>
                      <label style={{ display: 'block', fontSize: '0.74rem', color: '#a1a1aa', marginBottom: '4px' }}>
                        Event Photos ({editingCert.achievement?.eventPhotos?.length || 0})
                      </label>
                      <div style={{ display: 'flex', gap: '8px', marginBottom: '6px' }}>
                        <input
                          type="url"
                          value={eventPhotoInput}
                          onChange={(e) => setEventPhotoInput(e.target.value)}
                          placeholder="Paste Google Drive photo URL..."
                          style={{ ...inputStyle, padding: '6px 10px', fontSize: '0.8rem', flex: 1 }}
                        />
                        <button
                          type="button"
                          onClick={() => handleAddEventPhoto(eventPhotoInput)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: '#27272a',
                            border: 'none',
                            color: '#fff',
                            borderRadius: '6px',
                            fontSize: '0.8rem',
                            cursor: 'pointer',
                          }}
                        >
                          Add
                        </button>
                      </div>
                      {(editingCert.achievement?.eventPhotos || []).length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {(editingCert.achievement?.eventPhotos || []).map((photoUrl, pIdx) => (
                            <span
                              key={pIdx}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '6px',
                                padding: '3px 8px',
                                borderRadius: '6px',
                                background: '#18181b',
                                border: '1px solid #3f3f46',
                                fontSize: '0.72rem',
                              }}
                            >
                              Photo {pIdx + 1}
                              <button
                                type="button"
                                onClick={() => handleRemoveEventPhoto(photoUrl)}
                                style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0 }}
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 7. Save Button */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', paddingTop: '14px', borderTop: '1px solid #27272a' }}>
                <button
                  type="button"
                  onClick={() => setIsFormOpen(false)}
                  style={{
                    padding: '9px 18px',
                    backgroundColor: '#27272a',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#d4d4d8',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  style={{
                    padding: '9px 24px',
                    background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                    border: 'none',
                    borderRadius: '8px',
                    color: '#fff',
                    fontWeight: 600,
                    cursor: isSaving ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isSaving ? 'Saving...' : 'Save Certificate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
        >
          <div
            style={{
              backgroundColor: '#18181b',
              border: '1px solid #ef4444',
              borderRadius: '16px',
              padding: '28px',
              maxWidth: '420px',
              width: '100%',
              textAlign: 'center',
              color: '#fff',
            }}
          >
            <i className="fas fa-exclamation-triangle" style={{ fontSize: '2.2rem', color: '#ef4444', marginBottom: '12px' }}></i>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '1.15rem' }}>Confirm Delete</h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.88rem', marginBottom: '22px' }}>
              Are you sure you want to delete <strong style={{ color: '#fff' }}>{deleteTarget.title}</strong>?
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={{
                  padding: '8px 18px',
                  backgroundColor: '#27272a',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#d4d4d8',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                style={{
                  padding: '8px 18px',
                  backgroundColor: '#ef4444',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Delete Certificate
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewCert && (
        isPdfCertificate(previewCert.driveLink) && !previewCert.thumbnailUrl ? (
          <PdfModal
            isOpen={Boolean(previewCert)}
            onClose={() => setPreviewCert(null)}
            certificate={previewCert}
          />
        ) : (
          <FullscreenImageModal
            isOpen={Boolean(previewCert)}
            onClose={() => setPreviewCert(null)}
            certificates={[previewCert]}
            initialIndex={0}
            showNavigation={false}
          />
        )
      )}
    </div>
  );
};
