import React, { useState, useEffect } from 'react';
import {
  getSiteSettings,
  saveSiteSettings,
  SiteSettings,
  DEFAULT_SITE_SETTINGS,
} from '../../services/portfolioService';

const TOGGLE_ITEMS: Array<{ key: keyof SiteSettings; label: string; description: string }> = [
  { key: 'showAbout', label: 'About Section', description: 'Show your bio and introduction.' },
  { key: 'showEducation', label: 'Academic Background', description: 'Show education qualification cards.' },
  { key: 'showSkills', label: 'Technical Skills', description: 'Show your interactive two-panel skills showcase.' },
  { key: 'showExperience', label: 'Experience Section', description: 'Shown automatically when at least one published entry exists.' },
  { key: 'showCertificates', label: 'Certificates & Achievements', description: 'Show research publication, hackathons, and certificates.' },
  { key: 'showProjects', label: 'Projects Showcase', description: 'Show your portfolio projects grid.' },
  { key: 'showContact', label: 'Get In Touch', description: 'Show the contact form and social links.' },
  { key: 'showAiAssistant', label: 'MAYU AI Assistant', description: 'Show the floating portfolio chat assistant.' },
];

export const AdminSettings: React.FC = () => {
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    getSiteSettings()
      .catch(() => DEFAULT_SITE_SETTINGS)
      .then((s) => {
        setSettings({ ...DEFAULT_SITE_SETTINGS, ...s });
        setLoading(false);
      });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSaving(true);
      setNotice(null);
      const saved = await saveSiteSettings(settings);
      setSettings(saved);
      setNotice({
        type: 'success',
        text: 'Portfolio settings saved successfully.',
      });
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Failed to save portfolio settings.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ maxWidth: '920px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div>
        <h1 style={{ fontSize: '1.75rem', fontWeight: 700, margin: '0 0 6px 0', color: '#fff' }}>
          Portfolio Settings
        </h1>
        <p style={{ margin: 0, color: '#a1a1aa', fontSize: '0.9rem' }}>
          Control which sections appear on your live portfolio and update your site title.
        </p>
      </div>

      {notice && (
        <div
          role={notice.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: '12px 16px',
            borderRadius: '10px',
            backgroundColor:
              notice.type === 'success' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(239, 68, 68, 0.14)',
            border:
              notice.type === 'success'
                ? '1px solid rgba(16, 185, 129, 0.35)'
                : '1px solid rgba(239, 68, 68, 0.35)',
            color: notice.type === 'success' ? '#6ee7b7' : '#fca5a5',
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

      {/* Section Visibility Form */}
      <form
        onSubmit={handleSave}
        style={{
          backgroundColor: '#121214',
          border: '1px solid #27272a',
          borderRadius: '16px',
          padding: '24px',
          display: 'flex',
          flexDirection: 'column',
          gap: '18px',
        }}
      >
        <h2 style={{ margin: 0, fontSize: '1.1rem', color: '#fff' }}>Appearance &amp; Section Visibility</h2>

        {loading ? (
          <div style={{ color: '#a1a1aa', fontSize: '0.9rem' }}>Loading settings...</div>
        ) : (
          <>
            <div>
              <label style={{ display: 'block', fontSize: '0.82rem', color: '#d4d4d8', marginBottom: '6px' }}>
                Browser Tab / Portfolio Title
              </label>
              <input
                type="text"
                value={settings.siteTitle || ''}
                onChange={(e) => setSettings({ ...settings, siteTitle: e.target.value })}
                placeholder="Mayur H R Portfolio"
                style={{
                  width: '100%',
                  maxWidth: '420px',
                  padding: '9px 12px',
                  backgroundColor: '#18181b',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#fff',
                }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '12px' }}>
              {TOGGLE_ITEMS.map((item) => {
                const checked = settings[item.key] !== false;
                return (
                  <label
                    key={item.key}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '10px',
                      padding: '12px 14px',
                      backgroundColor: '#18181b',
                      border: checked ? '1px solid rgba(59, 130, 246, 0.35)' : '1px solid #27272a',
                      borderRadius: '10px',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => setSettings({ ...settings, [item.key]: e.target.checked })}
                      style={{ marginTop: '3px', width: '16px', height: '16px' }}
                    />
                    <span>
                      <span style={{ display: 'block', fontSize: '0.88rem', fontWeight: 600, color: '#f4f4f5' }}>
                        {item.label}
                      </span>
                      <span style={{ display: 'block', fontSize: '0.76rem', color: '#a1a1aa' }}>
                        {item.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '8px', borderTop: '1px solid #27272a' }}>
              <button
                type="submit"
                disabled={saving}
                style={{
                  padding: '10px 24px',
                  background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#fff',
                  fontWeight: 600,
                  cursor: saving ? 'not-allowed' : 'pointer',
                }}
              >
                {saving ? 'Saving...' : 'Save Settings'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  );
};
