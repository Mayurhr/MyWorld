import React, { useState, useEffect } from 'react';
import {
  getProfile,
  saveProfile,
  isFirestoreCloudConnected,
  ProfileData,
} from '../../services/portfolioService';
import {
  checkGoogleDriveAccessibility,
  getGoogleDriveImageUrl,
  getGoogleDriveUrlValidation,
  DriveAccessibilityCheck,
} from '../../utils/drive';

export const AdminProfile: React.FC = () => {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [imgPreviewError, setImgPreviewError] = useState<boolean>(false);
  const [checkingDrive, setCheckingDrive] = useState<boolean>(false);
  const [driveCheck, setDriveCheck] = useState<DriveAccessibilityCheck | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        const data = await getProfile(true);
        setProfile(data);
      } catch (err) {
        console.error('Failed to load profile:', err);
      } finally {
        setLoading(false);
      }
    };
    load();
  }, []);

  const handleParagraphChange = (index: number, text: string) => {
    if (!profile) return;
    const updated = [...profile.aboutParagraphs];
    updated[index] = text;
    setProfile({ ...profile, aboutParagraphs: updated });
  };

  const handleAddParagraph = () => {
    if (!profile) return;
    setProfile({
      ...profile,
      aboutParagraphs: [...profile.aboutParagraphs, ''],
    });
  };

  const handleRemoveParagraph = (index: number) => {
    if (!profile) return;
    const updated = profile.aboutParagraphs.filter((_, idx) => idx !== index);
    setProfile({ ...profile, aboutParagraphs: updated });
  };

  const handleCheckDriveAccess = async () => {
    const rawUrl = profile?.profileImageUrl?.trim() || '';
    if (!rawUrl) return;
    setCheckingDrive(true);
    setSaveError(null);
    try {
      const token = sessionStorage.getItem('admin_session_token');
      const result = await checkGoogleDriveAccessibility(
        rawUrl,
        token ? `Bearer ${token}` : undefined
      );
      setDriveCheck(result);
      if (result.accessible) {
        setImgPreviewError(false);
      }
    } catch (err: any) {
      setSaveError(err?.message || 'Could not verify Google Drive link.');
    } finally {
      setCheckingDrive(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const rawImg = profile.profileImageUrl?.trim() || '';
    if (rawImg) {
      const v = getGoogleDriveUrlValidation(rawImg);
      if (!v.valid) {
        setSaveError(v.reason || 'Please enter a valid Google Drive sharing link or image URL.');
        return;
      }
    }

    try {
      setIsSaving(true);
      setSaveSuccess(null);
      setSaveError(null);
      const saved = await saveProfile({
        ...profile,
        profileImageUrl: rawImg,
        profileImagePublicId: undefined,
        profileImageResourceType: undefined,
        profileImageStoragePath: undefined,
      });
      setProfile(saved);
      const cloudSaved = isFirestoreCloudConnected();
      setSaveSuccess(
        cloudSaved
          ? 'About Me profile saved to Cloud Firestore and updated live.'
          : 'Profile saved in local preview mode. Connect Google Cloud Sync above to persist across redeploys.'
      );
      setTimeout(() => setSaveSuccess(null), 5000);
    } catch (err: any) {
      setSaveError(`Failed to save profile: ${err.message}`);
    } finally {
      setIsSaving(false);
    }
  };

  if (loading || !profile) {
    return (
      <div style={{ textAlign: 'center', padding: '60px 0', color: '#a1a1aa' }}>
        <i className="fas fa-spinner fa-spin" style={{ fontSize: '2rem', marginBottom: '12px' }}></i>
        <p>Loading profile...</p>
      </div>
    );
  }

  const urlValidation = getGoogleDriveUrlValidation(profile.profileImageUrl || '');
  const previewSrc = profile.profileImageUrl?.trim()
    ? getGoogleDriveImageUrl(profile.profileImageUrl.trim(), 400)
    : '';

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>
      <div style={{ marginBottom: '24px' }}>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 6px 0', color: '#fff' }}>
          About Me &amp; Profile
        </h1>
        <p style={{ margin: 0, color: '#a1a1aa', fontSize: '0.9rem' }}>
          Manage your name, tagline, biography paragraphs, and Google Drive profile photo.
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
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <i className="fas fa-check-circle"></i>
            <span>{saveSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveSuccess(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          style={{
            padding: '14px 18px',
            backgroundColor: 'rgba(239, 68, 68, 0.15)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: '12px',
            color: '#fca5a5',
            fontSize: '0.9rem',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <i className="fas fa-exclamation-circle"></i>
            <span>{saveError}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '22px' }}>
        {/* Name, Tagline & Google Drive Photo */}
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
          <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: '#fff' }}>
            Basic Information
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '6px' }}>
                Full Name
              </label>
              <input
                type="text"
                value={profile.name}
                onChange={(e) => setProfile({ ...profile, name: e.target.value })}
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
                Profile Tagline
              </label>
              <input
                type="text"
                value={profile.tagline}
                onChange={(e) => setProfile({ ...profile, tagline: e.target.value })}
                placeholder='"Passionate about Learning & Growth"'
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
          </div>

          {/* Google Drive Profile Photo URL */}
          <div>
            <label style={{ display: 'block', fontSize: '0.82rem', fontWeight: 500, color: '#d4d4d8', marginBottom: '6px' }}>
              Profile Photo URL (Google Drive Sharing Link)
            </label>

            <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
              {previewSrc && !imgPreviewError && !(driveCheck && driveCheck.isPrivate) ? (
                <img
                  src={previewSrc}
                  alt="Profile Preview"
                  referrerPolicy="no-referrer"
                  style={{
                    width: '60px',
                    height: '60px',
                    borderRadius: '12px',
                    objectFit: 'cover',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    flexShrink: 0,
                  }}
                  onError={() => setImgPreviewError(true)}
                />
              ) : (
                <div
                  style={{
                    width: '60px',
                    height: '60px',
                    borderRadius: '12px',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#71717a',
                    fontSize: '20px',
                    flexShrink: 0,
                  }}
                >
                  <i className="fas fa-user"></i>
                </div>
              )}

              <input
                type="text"
                value={profile.profileImageUrl}
                onChange={(e) => {
                  setImgPreviewError(false);
                  setDriveCheck(null);
                  setProfile({ ...profile, profileImageUrl: e.target.value });
                }}
                placeholder="https://drive.google.com/file/d/FILE_ID/view?usp=sharing"
                style={{
                  flex: '1 1 240px',
                  padding: '10px 14px',
                  backgroundColor: '#18181b',
                  border:
                    profile.profileImageUrl?.trim() && !urlValidation.valid
                      ? '1px solid #ef4444'
                      : '1px solid #3f3f46',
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

            <div style={{ marginTop: '6px', fontSize: '0.74rem', color: '#a1a1aa' }}>
              Set sharing on Google Drive to <strong style={{ color: '#e4e4e7' }}>Anyone with the link – Viewer</strong>.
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
                  fontSize: '0.78rem',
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
          </div>
        </div>

        {/* Biography Paragraphs */}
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
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 600, color: '#fff' }}>
              About Me Biography
            </h2>
            <button
              type="button"
              onClick={handleAddParagraph}
              style={{
                padding: '4px 10px',
                backgroundColor: '#27272a',
                border: '1px solid #3f3f46',
                borderRadius: '6px',
                color: '#fff',
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              + Add Paragraph
            </button>
          </div>

          {profile.aboutParagraphs.map((para, idx) => (
            <div key={idx} style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
              <textarea
                rows={3}
                value={para}
                onChange={(e) => handleParagraphChange(idx, e.target.value)}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  backgroundColor: '#18181b',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#fff',
                  outline: 'none',
                  fontSize: '0.9rem',
                  lineHeight: 1.5,
                }}
              />
              {profile.aboutParagraphs.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveParagraph(idx)}
                  style={{
                    padding: '8px 10px',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    borderRadius: '8px',
                    color: '#f87171',
                    cursor: 'pointer',
                  }}
                  title="Remove paragraph"
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              )}
            </div>
          ))}
        </div>

        {/* Publishing Status */}
        <div
          style={{
            backgroundColor: '#121214',
            border: '1px solid #27272a',
            borderRadius: '16px',
            padding: '20px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, color: '#fff', marginBottom: '4px' }}>Publishing Status</div>
            <div style={{ fontSize: '0.8rem', color: '#a1a1aa' }}>
              {profile.status === 'published'
                ? 'Profile is currently Published and visible to visitors.'
                : 'Profile is saved as a Draft.'}
            </div>
          </div>

          <select
            value={profile.status}
            onChange={(e) => setProfile({ ...profile, status: e.target.value as any })}
            style={{
              padding: '8px 14px',
              backgroundColor: '#18181b',
              border: '1px solid #3f3f46',
              borderRadius: '8px',
              color: '#fff',
              fontSize: '0.85rem',
            }}
          >
            <option value="published">Published</option>
            <option value="draft">Draft</option>
          </select>
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button
            type="submit"
            disabled={isSaving}
            style={{
              padding: '12px 28px',
              background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
              border: 'none',
              borderRadius: '10px',
              color: '#fff',
              fontWeight: 600,
              fontSize: '0.95rem',
              cursor: isSaving ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)',
            }}
          >
            {isSaving ? 'Saving Changes...' : 'Save Profile Changes'}
          </button>
        </div>
      </form>
    </div>
  );
};
