import React, { useState, useEffect } from 'react';
import {
  getExperiences,
  saveExperience,
  deleteExperience,
  isFirestoreCloudConnected,
  ExperienceItem,
} from '../../services/portfolioService';

const EMPTY_FORM: Partial<ExperienceItem> = {
  role: '',
  organization: '',
  location: '',
  type: 'Internship',
  startDate: '',
  endDate: '',
  current: false,
  description: '',
  highlights: [],
  status: 'published',
  order: 1,
};

export const AdminExperience: React.FC = () => {
  const [items, setItems] = useState<ExperienceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<ExperienceItem>>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ExperienceItem | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'warning' | 'error'; text: string } | null>(null);

  const load = async () => {
    try {
      setLoading(true);
      const data = await getExperiences(true);
      setItems(data);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to load experience entries.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const notifySaved = (msg: string) => {
    const cloud = isFirestoreCloudConnected();
    setNotice({
      type: cloud ? 'success' : 'warning',
      text: cloud
        ? `${msg} Saved to Cloud Firestore.`
        : `${msg} Saved to local server store — connect Google Cloud Sync for permanent cross-device persistence.`,
    });
  };

  const handleOpenAdd = () => {
    setEditing({ ...EMPTY_FORM, order: items.length + 1 });
    setIsFormOpen(true);
  };

  const handleOpenEdit = (item: ExperienceItem) => {
    setEditing({ ...item });
    setIsFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing.role?.trim() || !editing.organization?.trim()) {
      setNotice({ type: 'error', text: 'Role and organization are required.' });
      return;
    }

    try {
      setIsSaving(true);
      setNotice(null);
      await saveExperience({
        ...editing,
        role: editing.role.trim(),
        organization: editing.organization.trim(),
        location: (editing.location || '').trim(),
        type: (editing.type || '').trim(),
        startDate: (editing.startDate || '').trim(),
        endDate: editing.current ? '' : (editing.endDate || '').trim(),
        description: (editing.description || '').trim(),
      });
      setIsFormOpen(false);
      await load();
      notifySaved(editing.id ? 'Experience updated!' : 'Experience added!');
    } catch (err: any) {
      setNotice({ type: 'error', text: `Failed to save: ${err?.message || 'Unknown error'}` });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      setNotice(null);
      await deleteExperience(deleteTarget.id);
      const label = deleteTarget.role;
      setDeleteTarget(null);
      await load();
      notifySaved(`Deleted "${label}".`);
    } catch (err: any) {
      setNotice({ type: 'error', text: `Failed to delete: ${err?.message || 'Unknown error'}` });
    }
  };

  const handleToggleStatus = async (item: ExperienceItem) => {
    const nextStatus = item.status === 'published' ? 'draft' : 'published';
    try {
      setNotice(null);
      await saveExperience({ ...item, status: nextStatus });
      await load();
      notifySaved(`Marked as ${nextStatus}.`);
    } catch (err: any) {
      setNotice({ type: 'error', text: `Failed to update status: ${err?.message || 'Unknown error'}` });
    }
  };

  return (
    <div style={{ maxWidth: '1080px', margin: '0 auto' }}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '16px',
          marginBottom: '24px',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 6px 0', color: '#fff' }}>
            Experience Management
          </h1>
          <p style={{ margin: 0, color: '#a1a1aa', fontSize: '0.9rem' }}>
            Add internships, roles, or research experience. The public Experience section stays hidden until you publish at least one entry.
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
          }}
        >
          <i className="fas fa-plus"></i>
          <span>Add Experience</span>
        </button>
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '12px 16px',
            marginBottom: '18px',
            borderRadius: '10px',
            backgroundColor:
              notice.type === 'success'
                ? 'rgba(16, 185, 129, 0.14)'
                : notice.type === 'warning'
                ? 'rgba(245, 158, 11, 0.14)'
                : 'rgba(239, 68, 68, 0.14)',
            border:
              notice.type === 'success'
                ? '1px solid rgba(16, 185, 129, 0.35)'
                : notice.type === 'warning'
                ? '1px solid rgba(245, 158, 11, 0.35)'
                : '1px solid rgba(239, 68, 68, 0.35)',
            color:
              notice.type === 'success'
                ? '#6ee7b7'
                : notice.type === 'warning'
                ? '#fcd34d'
                : '#fca5a5',
            fontSize: '0.86rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer' }}
          >
            ✕
          </button>
        </div>
      )}

      {loading ? (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#a1a1aa' }}>
          <i className="fas fa-spinner fa-spin" style={{ fontSize: '2rem', marginBottom: '12px' }}></i>
          <p>Loading experience entries...</p>
        </div>
      ) : items.length === 0 ? (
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
          <i className="fas fa-briefcase" style={{ fontSize: '2.4rem', marginBottom: '12px', opacity: 0.45 }}></i>
          <h3 style={{ margin: '0 0 6px 0', color: '#fff', fontSize: '1.05rem' }}>No experience entries yet</h3>
          <p style={{ margin: '0 0 18px 0', fontSize: '0.88rem' }}>
            Click &ldquo;Add Experience&rdquo; to add an internship, job, or research role whenever you are ready.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {items.map((item) => (
            <div
              key={item.id}
              style={{
                backgroundColor: '#121214',
                border: '1px solid #27272a',
                borderRadius: '14px',
                padding: '18px 20px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: '16px',
              }}
            >
              <div style={{ flex: 1, minWidth: '240px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                  <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 600, color: '#fff' }}>{item.role}</h3>
                  {item.type && (
                    <span
                      style={{
                        fontSize: '0.7rem',
                        color: '#93c5fd',
                        backgroundColor: 'rgba(59, 130, 246, 0.14)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                      }}
                    >
                      {item.type}
                    </span>
                  )}
                  <span
                    style={{
                      fontSize: '0.68rem',
                      fontWeight: 600,
                      color: item.status === 'published' ? '#34d399' : '#f59e0b',
                      background:
                        item.status === 'published' ? 'rgba(52, 211, 153, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                      padding: '2px 8px',
                      borderRadius: '4px',
                    }}
                  >
                    {item.status.toUpperCase()}
                  </span>
                </div>
                <div style={{ fontSize: '0.86rem', color: '#d4d4d8', marginBottom: '4px' }}>
                  {item.organization}
                  {item.location ? ` • ${item.location}` : ''}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#a1a1aa', marginBottom: item.description ? '8px' : 0 }}>
                  {item.startDate} – {item.current ? 'Present' : item.endDate || 'Present'}
                </div>
                {item.description && (
                  <p style={{ margin: 0, fontSize: '0.84rem', color: '#a1a1aa', lineHeight: 1.5 }}>
                    {item.description}
                  </p>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => handleToggleStatus(item)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: item.status === 'published' ? '#f59e0b' : '#34d399',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  {item.status === 'published' ? 'Draft' : 'Publish'}
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenEdit(item)}
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#18181b',
                    border: '1px solid #3f3f46',
                    borderRadius: '8px',
                    color: '#60a5fa',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                >
                  <i className="fas fa-edit" style={{ marginRight: '5px' }}></i>Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(item)}
                  style={{
                    padding: '6px 10px',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    border: '1px solid rgba(239, 68, 68, 0.25)',
                    borderRadius: '8px',
                    color: '#f87171',
                    fontSize: '0.8rem',
                    cursor: 'pointer',
                  }}
                  title="Delete experience"
                >
                  <i className="fas fa-trash-alt"></i>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {isFormOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            backdropFilter: 'blur(8px)',
            zIndex: 9999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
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
              maxWidth: '580px',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
              color: '#f4f4f5',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 600 }}>
                {editing.id ? 'Edit Experience' : 'Add Experience'}
              </h2>
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                style={{ background: 'none', border: 'none', color: '#a1a1aa', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                    Role / Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={editing.role || ''}
                    onChange={(e) => setEditing({ ...editing, role: e.target.value })}
                    placeholder="e.g., Web Development Intern"
                    style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                    Organization *
                  </label>
                  <input
                    type="text"
                    required
                    value={editing.organization || ''}
                    onChange={(e) => setEditing({ ...editing, organization: e.target.value })}
                    placeholder="e.g., Company or Institute"
                    style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                    Type
                  </label>
                  <input
                    type="text"
                    value={editing.type || ''}
                    onChange={(e) => setEditing({ ...editing, type: e.target.value })}
                    placeholder="Internship, Full-Time, Research"
                    style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                    Location
                  </label>
                  <input
                    type="text"
                    value={editing.location || ''}
                    onChange={(e) => setEditing({ ...editing, location: e.target.value })}
                    placeholder="Remote / City"
                    style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '12px', alignItems: 'end' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                    Start Date
                  </label>
                  <input
                    type="text"
                    value={editing.startDate || ''}
                    onChange={(e) => setEditing({ ...editing, startDate: e.target.value })}
                    placeholder="e.g., Jan 2026"
                    style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff' }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                    End Date
                  </label>
                  <input
                    type="text"
                    disabled={Boolean(editing.current)}
                    value={editing.current ? 'Present' : editing.endDate || ''}
                    onChange={(e) => setEditing({ ...editing, endDate: e.target.value })}
                    placeholder="e.g., Jun 2026"
                    style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff', opacity: editing.current ? 0.6 : 1 }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', paddingBottom: '10px', cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(editing.current)}
                    onChange={(e) => setEditing({ ...editing, current: e.target.checked })}
                  />
                  <span>Currently working here</span>
                </label>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', color: '#d4d4d8', marginBottom: '5px' }}>
                  Description
                </label>
                <textarea
                  rows={3}
                  value={editing.description || ''}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  placeholder="Summarize responsibilities, technologies used, and outcomes..."
                  style={{ width: '100%', padding: '9px 12px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '8px', color: '#fff', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px', paddingTop: '8px', borderTop: '1px solid #27272a' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem' }}>
                  <span>Status:</span>
                  <select
                    value={editing.status || 'published'}
                    onChange={(e) => setEditing({ ...editing, status: e.target.value as 'draft' | 'published' })}
                    style={{ padding: '6px 10px', backgroundColor: '#121214', border: '1px solid #3f3f46', borderRadius: '6px', color: '#fff' }}
                  >
                    <option value="published">Published</option>
                    <option value="draft">Draft</option>
                  </select>
                </label>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setIsFormOpen(false)}
                    style={{ padding: '9px 18px', backgroundColor: '#27272a', border: 'none', borderRadius: '8px', color: '#d4d4d8', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    style={{ padding: '9px 22px', background: 'linear-gradient(135deg, #2563eb, #3b82f6)', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: 600, cursor: isSaving ? 'not-allowed' : 'pointer' }}
                  >
                    {isSaving ? 'Saving...' : 'Save Experience'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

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
              padding: '26px',
              maxWidth: '420px',
              width: '100%',
              textAlign: 'center',
              color: '#fff',
            }}
          >
            <h3 style={{ margin: '0 0 8px 0' }}>Delete Experience?</h3>
            <p style={{ color: '#a1a1aa', fontSize: '0.9rem', marginBottom: '22px' }}>
              Remove <strong style={{ color: '#fff' }}>{deleteTarget.role}</strong> at {deleteTarget.organization}?
            </p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                style={{ padding: '8px 18px', backgroundColor: '#27272a', border: '1px solid #3f3f46', borderRadius: '8px', color: '#d4d4d8', cursor: 'pointer' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                style={{ padding: '8px 18px', backgroundColor: '#ef4444', border: 'none', borderRadius: '8px', color: '#fff', fontWeight: 600, cursor: 'pointer' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
