import React, { useState, useEffect } from 'react';
import {
  getResume,
  saveResume,
  isFirestoreCloudConnected,
  ResumeData,
  ResumeHistoryEntry,
} from '../../services/portfolioService';
import {
  checkGoogleDriveAccessibility,
  getDocumentDownloadUrl,
  getGoogleDriveDirectViewUrl,
  getGoogleDriveFileId,
  getGoogleDrivePdfPreviewUrl,
  getGoogleDriveUrlValidation,
  isSafeHttpOrLocalUrl,
  DriveAccessibilityCheck,
} from '../../utils/drive';

export const AdminResume: React.FC = () => {
  const [resume, setResume] = useState<ResumeData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [checkingDrive, setCheckingDrive] = useState<boolean>(false);
  const [driveCheck, setDriveCheck] = useState<DriveAccessibilityCheck | null>(null);

  // History management states
  const [previewHistoryEntry, setPreviewHistoryEntry] = useState<ResumeHistoryEntry | null>(null);
  const [deleteHistoryTarget, setDeleteHistoryTarget] = useState<ResumeHistoryEntry | null>(null);
  const [deletingHistory, setDeletingHistory] = useState<boolean>(false);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const data = await getResume(true);
        setResume(data);
      } catch (err) {
        console.error('Failed to load resume:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const buildArchiveIfChanged = (
    current: ResumeData,
    nextUrl: string
  ): ResumeHistoryEntry[] => {
    const existingHistory = Array.isArray(current.history) ? [...current.history] : [];
    if (!current.resumePdfUrl || current.resumePdfUrl === nextUrl) {
      return existingHistory;
    }
    const alreadySaved = existingHistory.some((h) => h.resumePdfUrl === current.resumePdfUrl);
    if (alreadySaved) {
      return existingHistory;
    }

    const archived: ResumeHistoryEntry = {
      id: `res_hist_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      fileName: current.fileName || 'Previous Resume (Google Drive)',
      resumePdfUrl: current.resumePdfUrl,
      downloadUrl: current.downloadUrl || current.resumePdfUrl,
      source: current.resumePdfUrl.includes('drive.google.com') ? 'drive' : 'url',
      savedAt: current.updatedAt || new Date().toISOString(),
    };

    return [archived, ...existingHistory].slice(0, 20);
  };

  const handleLinkChange = (value: string) => {
    if (!resume) return;
    setDriveCheck(null);
    const trimmed = value.trim();
    const fileId = getGoogleDriveFileId(trimmed);
    setResume({
      ...resume,
      resumePdfUrl: value,
      downloadUrl: fileId ? getDocumentDownloadUrl(trimmed) : resume.downloadUrl,
    });
  };

  const handleCheckDriveAccess = async () => {
    const rawUrl = resume?.resumePdfUrl?.trim() || '';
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
    } catch (err: any) {
      setActionError(err?.message || 'Could not validate Google Drive link.');
    } finally {
      setCheckingDrive(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resume) return;

    const rawUrl = (resume.resumePdfUrl || '').trim();
    if (rawUrl) {
      const v = getGoogleDriveUrlValidation(rawUrl);
      if (!v.valid) {
        setActionError(v.reason || 'Please enter a valid Google Drive sharing link.');
        return;
      }
    }

    const fileId = getGoogleDriveFileId(rawUrl);
    const normalizedPreview = fileId ? `https://drive.google.com/file/d/${fileId}/preview` : rawUrl;
    const normalizedDownload = fileId
      ? `https://drive.google.com/uc?export=download&id=${fileId}`
      : (resume.downloadUrl || rawUrl).trim();

    try {
      setIsSaving(true);
      setSaveSuccess(null);
      setActionError(null);

      const saved = await saveResume({
        ...resume,
        resumePdfUrl: normalizedPreview,
        downloadUrl: normalizedDownload,
        cloudinaryUrl: undefined,
        cloudinaryResourceType: undefined,
        directPdfDelivery: undefined,
        publicId: undefined,
        storagePath: undefined,
      });
      setResume(saved);
      const cloudSaved = isFirestoreCloudConnected();
      setSaveSuccess(
        cloudSaved
          ? 'Resume Google Drive link saved to Cloud Firestore and updated live.'
          : 'Resume saved in local preview mode. Connect Google Cloud Sync above to persist across redeploys.'
      );
      setTimeout(() => setSaveSuccess(null), 5000);
    } catch (err: any) {
      setActionError(`Failed to save resume: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreHistoryEntry = async (entry: ResumeHistoryEntry) => {
    if (!resume) return;
    try {
      setIsSaving(true);
      setActionError(null);
      const remaining = (resume.history || []).filter((h) => h.id !== entry.id);
      const archiveCurrent = buildArchiveIfChanged(
        { ...resume, history: remaining },
        entry.resumePdfUrl
      );

      const saved = await saveResume({
        ...resume,
        resumePdfUrl: entry.resumePdfUrl,
        downloadUrl: entry.downloadUrl || entry.resumePdfUrl,
        fileName: entry.fileName,
        history: archiveCurrent,
      });
      setResume(saved);
      setSaveSuccess(`Restored "${entry.fileName}" as the active portfolio resume.`);
      setTimeout(() => setSaveSuccess(null), 4500);
    } catch (err: any) {
      setActionError(err?.message || 'Failed restoring resume record.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeleteHistory = async () => {
    if (!resume || !deleteHistoryTarget) return;
    try {
      setDeletingHistory(true);
      setActionError(null);
      const nextHistory = (resume.history || []).filter((h) => h.id !== deleteHistoryTarget.id);
      const saved = await saveResume({
        ...resume,
        history: nextHistory,
      });
      setResume(saved);
      setSaveSuccess(`Deleted previous resume record "${deleteHistoryTarget.fileName}".`);
      setDeleteHistoryTarget(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed deleting previous resume record.');
    } finally {
      setDeletingHistory(false);
    }
  };

  if (loading || !resume) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0', color: '#a1a1aa' }}>
        <i className="fas fa-spinner fa-spin" style={{ fontSize: '2rem', marginBottom: '12px' }}></i>
        <p>Loading resume settings...</p>
      </div>
    );
  }

  const historyList = Array.isArray(resume.history) ? resume.history : [];
  const rawUrl = resume.resumePdfUrl?.trim() || '';
  const hasValidUrl = Boolean(rawUrl && isSafeHttpOrLocalUrl(rawUrl));
  const urlValidation = getGoogleDriveUrlValidation(rawUrl);
  const resolvedActivePreviewUrl = hasValidUrl ? getGoogleDrivePdfPreviewUrl(rawUrl) : '';
  const resolvedActiveViewTabUrl = hasValidUrl ? getGoogleDriveDirectViewUrl(rawUrl) : '';
  const resolvedHistoryPreviewUrl = previewHistoryEntry
    ? getGoogleDrivePdfPreviewUrl(previewHistoryEntry.resumePdfUrl)
    : '';

  return (
    <div style={{ maxWidth: '940px', margin: '0 auto' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 6px 0', color: '#fff' }}>
          Resume PDF (Google Drive)
        </h1>
        <p style={{ margin: 0, color: '#a1a1aa', fontSize: '0.9rem' }}>
          Paste a public Google Drive sharing link to your Resume PDF. No resume files are bundled in the website build.
        </p>
      </div>

      {saveSuccess && (
        <div
          role="status"
          style={{
            padding: '14px 18px',
            backgroundColor: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            borderRadius: '12px',
            color: '#6ee7b7',
            fontSize: '0.9rem',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <i className="fas fa-check-circle"></i>
          <span>{saveSuccess}</span>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          style={{
            padding: '14px 18px',
            backgroundColor: 'rgba(239, 68, 68, 0.14)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            borderRadius: '12px',
            color: '#fca5a5',
            fontSize: '0.88rem',
            marginBottom: '20px',
          }}
        >
          <i className="fas fa-exclamation-circle" style={{ marginRight: '8px' }}></i>
          {actionError}
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
        <div
          style={{
            backgroundColor: '#121214',
            border: '1px solid #27272a',
            borderRadius: '16px',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '6px' }}>
                Resume Label / File Name
              </label>
              <input
                type="text"
                value={resume.fileName || ''}
                onChange={(e) => setResume({ ...resume, fileName: e.target.value })}
                placeholder="e.g., Mayur_HR_Resume.pdf"
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  backgroundColor: '#18181b',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#fff',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '6px' }}>
                Publishing Status
              </label>
              <select
                value={resume.status}
                onChange={(e) => setResume({ ...resume, status: e.target.value as any })}
                style={{
                  width: '100%',
                  padding: '10px 14px',
                  backgroundColor: '#18181b',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#fff',
                  fontSize: '0.85rem',
                  boxSizing: 'border-box',
                }}
              >
                <option value="published">Published (Visible via Portfolio Resume Button)</option>
                <option value="draft">Hidden / Draft</option>
              </select>
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '6px' }}>
              Google Drive Sharing Link (PDF)
            </label>
            <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
              <input
                type="text"
                value={resume.resumePdfUrl}
                onChange={(e) => handleLinkChange(e.target.value)}
                placeholder="https://drive.google.com/file/d/FILE_ID/view?usp=sharing"
                style={{
                  flex: '1 1 260px',
                  padding: '10px 14px',
                  backgroundColor: '#18181b',
                  border:
                    rawUrl && !urlValidation.valid ? '1px solid #ef4444' : '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#fff',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {urlValidation.isGoogleDrive && urlValidation.valid && (
                <button
                  type="button"
                  onClick={handleCheckDriveAccess}
                  disabled={checkingDrive}
                  style={{
                    padding: '10px 14px',
                    borderRadius: '8px',
                    border: '1px solid rgba(59, 130, 246, 0.45)',
                    backgroundColor: 'rgba(37, 99, 235, 0.15)',
                    color: '#93c5fd',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    cursor: checkingDrive ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {checkingDrive ? 'Checking...' : 'Check Public Access'}
                </button>
              )}
            </div>
            <div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#a1a1aa' }}>
              Share the PDF in Google Drive as <strong style={{ color: '#e4e4e7' }}>Anyone with the link – Viewer</strong>.
              {urlValidation.fileId && (
                <span style={{ marginLeft: '8px', color: '#93c5fd', fontFamily: 'monospace' }}>
                  ID: {urlValidation.fileId}
                </span>
              )}
            </div>

            {driveCheck && (
              <div
                style={{
                  marginTop: '8px',
                  padding: '10px 12px',
                  borderRadius: '8px',
                  fontSize: '0.8rem',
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
                  ? `Public access verified (${driveCheck.fileKind.toUpperCase()}). Ready for visitors.`
                  : driveCheck.warning ||
                    'This Google Drive file appears private or inaccessible. Set sharing to "Anyone with the link – Viewer".'}
              </div>
            )}
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '6px' }}>
              Direct Download URL (auto-filled for Google Drive links)
            </label>
            <input
              type="text"
              value={resume.downloadUrl}
              onChange={(e) => setResume({ ...resume, downloadUrl: e.target.value })}
              placeholder="https://drive.google.com/uc?export=download&id=FILE_ID"
              style={{
                width: '100%',
                padding: '10px 14px',
                backgroundColor: '#18181b',
                border: '1px solid #3f3f46',
                borderRadius: '8px',
                color: '#fff',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '6px' }}>
            <button
              type="submit"
              disabled={isSaving}
              style={{
                padding: '10px 24px',
                background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                border: 'none',
                borderRadius: '10px',
                color: '#fff',
                fontWeight: 600,
                fontSize: '0.9rem',
                cursor: isSaving ? 'not-allowed' : 'pointer',
                boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
              }}
            >
              {isSaving ? 'Saving Resume...' : 'Save Resume Link'}
            </button>
          </div>
        </div>

        {/* Live Active Resume Preview Box */}
        <div
          style={{
            backgroundColor: '#121214',
            border: '1px solid #27272a',
            borderRadius: '16px',
            padding: '24px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#fff' }}>
              Live Resume Preview
            </h3>
            {hasValidUrl && (
              <a
                href={resolvedActiveViewTabUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.82rem',
                  color: '#60a5fa',
                  textDecoration: 'none',
                  fontWeight: 500,
                }}
              >
                <i className="fas fa-external-link-alt"></i>
                <span>Open PDF in New Tab</span>
              </a>
            )}
          </div>

          {hasValidUrl && !(driveCheck && driveCheck.isPrivate) ? (
            <div style={{ height: '520px', borderRadius: '12px', overflow: 'hidden', border: '1px solid #27272a', backgroundColor: '#09090b' }}>
              <iframe
                key={resolvedActivePreviewUrl}
                src={resolvedActivePreviewUrl}
                title="Resume Preview"
                style={{ width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          ) : (
            <div
              style={{
                padding: '44px 20px',
                borderRadius: '12px',
                border: '1px dashed #3f3f46',
                backgroundColor: '#18181b',
                textAlign: 'center',
                color: '#a1a1aa',
                fontSize: '0.88rem',
              }}
            >
              {driveCheck && driveCheck.isPrivate
                ? 'Preview hidden because this Google Drive file appears private. Change sharing to "Anyone with the link – Viewer".'
                : 'No Resume PDF linked yet. Paste a public Google Drive sharing link above to preview it before saving.'}
            </div>
          )}
        </div>

        {/* Previous Resume Records */}
        {historyList.length > 0 && (
          <div
            style={{
              backgroundColor: '#121214',
              border: '1px solid #27272a',
              borderRadius: '16px',
              padding: '24px',
            }}
          >
            <h3 style={{ margin: '0 0 12px 0', fontSize: '1.05rem', fontWeight: 600, color: '#fff' }}>
              Previous Resume Links ({historyList.length})
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {historyList.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    backgroundColor: '#18181b',
                    border: '1px solid #27272a',
                    borderRadius: '10px',
                    padding: '12px 16px',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ minWidth: '180px', flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#fff' }}>
                      {entry.fileName}
                    </div>
                    <div style={{ fontSize: '0.76rem', color: '#a1a1aa', marginTop: '2px' }}>
                      {entry.source === 'drive' ? 'Google Drive' : 'External URL'} • Saved{' '}
                      {new Date(entry.savedAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      onClick={() => setPreviewHistoryEntry(entry)}
                      style={{
                        padding: '6px 12px',
                        backgroundColor: '#121214',
                        border: '1px solid #3f3f46',
                        borderRadius: '7px',
                        color: '#d4d4d8',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRestoreHistoryEntry(entry)}
                      disabled={isSaving}
                      style={{
                        padding: '6px 12px',
                        backgroundColor: 'rgba(59, 130, 246, 0.15)',
                        border: '1px solid rgba(59, 130, 246, 0.3)',
                        borderRadius: '7px',
                        color: '#60a5fa',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Set Active
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteHistoryTarget(entry)}
                      disabled={isSaving}
                      style={{
                        padding: '6px 10px',
                        backgroundColor: 'rgba(239, 68, 68, 0.1)',
                        border: '1px solid rgba(239, 68, 68, 0.25)',
                        borderRadius: '7px',
                        color: '#f87171',
                        fontSize: '0.78rem',
                        cursor: 'pointer',
                      }}
                      title="Delete archived resume record"
                    >
                      <i className="fas fa-trash-alt"></i>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Archived Resume Preview Modal */}
      {previewHistoryEntry && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.85)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setPreviewHistoryEntry(null)}
        >
          <div
            style={{
              backgroundColor: '#18181b',
              borderRadius: '14px',
              border: '1px solid #27272a',
              width: '100%',
              maxWidth: '850px',
              maxHeight: '90vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '16px 20px',
                borderBottom: '1px solid #27272a',
              }}
            >
              <div style={{ fontWeight: 600, color: '#fff' }}>{previewHistoryEntry.fileName}</div>
              <button
                type="button"
                onClick={() => setPreviewHistoryEntry(null)}
                style={{ background: 'none', border: 'none', color: '#a1a1aa', fontSize: '20px', cursor: 'pointer' }}
              >
                &times;
              </button>
            </div>
            <iframe
              src={resolvedHistoryPreviewUrl}
              title={previewHistoryEntry.fileName}
              style={{ width: '100%', height: '70vh', border: 'none', backgroundColor: '#fff' }}
            />
          </div>
        </div>
      )}

      {/* Confirm Delete Archived Resume Modal */}
      {deleteHistoryTarget && (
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
              padding: '26px',
              maxWidth: '440px',
              width: '100%',
              textAlign: 'center',
              color: '#fff',
            }}
          >
            <i className="fas fa-exclamation-triangle" style={{ fontSize: '2.2rem', color: '#ef4444', marginBottom: '12px' }}></i>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '1.15rem' }}>Delete Previous Resume Record?</h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.88rem', marginBottom: '22px', lineHeight: 1.5 }}>
              Are you sure you want to remove <strong style={{ color: '#fff' }}>{deleteHistoryTarget.fileName}</strong>?
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setDeleteHistoryTarget(null)}
                disabled={deletingHistory}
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
                onClick={handleConfirmDeleteHistory}
                disabled={deletingHistory}
                style={{
                  padding: '8px 18px',
                  backgroundColor: '#ef4444',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: deletingHistory ? 'not-allowed' : 'pointer',
                }}
              >
                {deletingHistory ? 'Deleting...' : 'Delete Record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
