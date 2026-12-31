import React, { useState, useEffect, useMemo } from 'react';
import { NavLink, Link, Outlet, useNavigate, useLocation } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { useAdminAuth } from '../../context/AdminAuthContext';
import {
  auth,
  isFirebaseAuthorizedAdmin,
  signInToFirebaseAdmin,
} from '../../services/firebase';
import { getStorageStatus, syncPortfolioStoreToFirestore } from '../../services/portfolioService';

interface IncomingMessagePreview {
  id: string;
  name: string;
  email: string;
  subject: string;
  timestamp: string;
}

interface NavItem {
  to: string;
  label: string;
  icon: string;
  end: boolean;
  badge?: number;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

export const AdminLayout: React.FC = () => {
  const { user, logout } = useAdminAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

  // Unread messages & notification popup state
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [showMessagePopup, setShowMessagePopup] = useState<boolean>(false);
  const [latestIncoming, setLatestIncoming] = useState<IncomingMessagePreview | null>(null);

  // Honest Cloud Firestore persistence connection status
  const [cloudConnected, setCloudConnected] = useState<boolean>(() =>
    isFirebaseAuthorizedAdmin(auth.currentUser)
  );
  const [cloudEmail, setCloudEmail] = useState<string | null>(
    () => (isFirebaseAuthorizedAdmin(auth.currentUser) ? auth.currentUser?.email || null : null)
  );
  const [connectingCloud, setConnectingCloud] = useState<boolean>(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [serverFirestoreActive, setServerFirestoreActive] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (fbUser) => {
      const authorized = isFirebaseAuthorizedAdmin(fbUser);
      setCloudConnected(authorized);
      setCloudEmail(authorized ? fbUser?.email || null : null);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getStorageStatus()
      .then((status) => {
        if (!active) return;
        setServerFirestoreActive(status.mode === 'firestore');
      })
      .catch(() => {
        if (!active) return;
        setServerFirestoreActive(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleConnectCloudSync = async () => {
    if (connectingCloud) return;
    setConnectingCloud(true);
    setCloudError(null);
    setSyncNotice(null);
    try {
      const fbUser = await signInToFirebaseAdmin();
      if (fbUser && isFirebaseAuthorizedAdmin(fbUser)) {
        setCloudConnected(true);
        setCloudEmail(fbUser.email || null);
        // Non-destructive timestamp-aware sync: only pushes missing docs or strictly newer edits
        try {
          const result = await syncPortfolioStoreToFirestore(false);
          if (result.operations > 0) {
            setSyncNotice(`Synced ${result.operations} newer/missing record(s) to Cloud Firestore.`);
          } else {
            setSyncNotice('Cloud Firestore is already up to date.');
          }
        } catch (syncErr: any) {
          setCloudError(
            syncErr?.message || 'Connected to Google, but background sync encountered an error.'
          );
        }
      }
    } catch (err: any) {
      setCloudError(err?.message || 'Unable to connect Google Cloud Sync.');
    } finally {
      setConnectingCloud(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/admin/login');
  };

  const toggleGroup = (id: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Fetch initial unread message count and subscribe to real-time SSE stream
  useEffect(() => {
    if (!user) return;
    let active = true;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const token = sessionStorage.getItem('admin_session_token');
    const NOTIFIED_IDS_KEY = 'admin_notified_message_ids';

    const readNotifiedIds = (): Set<string> => {
      try {
        const raw = localStorage.getItem(NOTIFIED_IDS_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : []);
      } catch {
        return new Set();
      }
    };

    const markMessageNotified = (messageId: string) => {
      try {
        const ids = Array.from(readNotifiedIds());
        if (!ids.includes(messageId)) {
          ids.push(messageId);
          localStorage.setItem(NOTIFIED_IDS_KEY, JSON.stringify(ids.slice(-200)));
        }
      } catch {
        // Ignore storage quota issues
      }
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      fetch(`/api/admin/messages/${encodeURIComponent(messageId)}/notified`, {
        method: 'PATCH',
        headers,
        credentials: 'include',
      }).catch(() => {
        // Ignore transient failure
      });
    };

    const fetchUnreadCount = async () => {
      try {
        const headers: Record<string, string> = {};
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }
        const res = await fetch('/api/admin/messages/unread-count', {
          headers,
          credentials: 'include',
        });
        if (!res.ok) return;
        const data = await res.json();
        const count = Number(data.unreadCount || 0);
        if (!active) return;

        setUnreadCount(count);
      } catch {
        // Ignore transient failure
      }
    };

    // Only hydrate the unread badge count on page load / refresh — never pop up old messages
    fetchUnreadCount();

    const connectSse = () => {
      if (!active) return;
      const streamUrl = token
        ? `/api/admin/messages/stream?token=${encodeURIComponent(token)}`
        : '/api/admin/messages/stream';

      try {
        eventSource = new EventSource(streamUrl);
        eventSource.onmessage = (event) => {
          if (!active) return;
          try {
            const payload = JSON.parse(event.data);
            if (typeof payload.unreadCount === 'number') {
              setUnreadCount(payload.unreadCount);
            }

            // ONLY trigger popup for genuine live new_message events with a unique, un-notified ID
            if (payload.type === 'new_message' && payload.message?.id) {
              const incomingId = String(payload.message.id);
              const notifiedIds = readNotifiedIds();
              const alreadyNotified =
                Boolean(payload.message.notifiedAt) || notifiedIds.has(incomingId);

              window.dispatchEvent(new CustomEvent('admin-messages-incoming'));

              if (!alreadyNotified) {
                markMessageNotified(incomingId);
                const onMessagesRoute = window.location.pathname.startsWith('/admin/messages');
                if (!onMessagesRoute) {
                  setLatestIncoming(payload.message);
                  setShowMessagePopup(true);
                }
              }
            }
          } catch {
            // Ignore malformed payload
          }
        };

        eventSource.onerror = () => {
          eventSource?.close();
          eventSource = null;
          if (active) {
            reconnectTimer = setTimeout(connectSse, 5000);
          }
        };
      } catch {
        // Ignore if EventSource unsupported
      }
    };

    connectSse();

    const handleMessagesChanged = (e: Event) => {
      const custom = e as CustomEvent<{ unreadCount?: number }>;
      if (typeof custom.detail?.unreadCount === 'number') {
        setUnreadCount(custom.detail.unreadCount);
      } else {
        fetchUnreadCount();
      }
    };

    window.addEventListener('admin-messages-changed', handleMessagesChanged);

    return () => {
      active = false;
      window.removeEventListener('admin-messages-changed', handleMessagesChanged);
      if (reconnectTimer) clearTimeout(reconnectTimer);
      eventSource?.close();
    };
  }, [user]);

  const handlePopupViewMessages = () => {
    setShowMessagePopup(false);
    setLatestIncoming(null);
    navigate('/admin/messages');
  };

  const handlePopupLater = () => {
    setShowMessagePopup(false);
    setLatestIncoming(null);
  };

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        id: 'main',
        title: 'Portfolio',
        items: [
          { to: '/admin', label: 'Overview', icon: 'fas fa-chart-pie', end: true },
          { to: '/admin/profile', label: 'About Me', icon: 'fas fa-user-edit', end: false },
          { to: '/admin/qualifications', label: 'Academic Background', icon: 'fas fa-graduation-cap', end: false },
          { to: '/admin/skills', label: 'Technical Skills', icon: 'fas fa-tools', end: false },
          { to: '/admin/certificates', label: 'Certificates & Achievements', icon: 'fas fa-award', end: false },
          { to: '/admin/projects', label: 'Projects', icon: 'fas fa-layer-group', end: false },
        ],
      },
      {
        id: 'connect',
        title: 'Communication',
        items: [
          { to: '/admin/messages', label: 'Contact Messages', icon: 'fas fa-envelope', end: false, badge: unreadCount },
          { to: '/admin/connect', label: 'Social Links', icon: 'fas fa-share-alt', end: false },
        ],
      },
      {
        id: 'settings',
        title: 'Settings',
        items: [
          { to: '/admin/settings', label: 'Portfolio Settings', icon: 'fas fa-sliders-h', end: false },
          { to: '/admin/resume', label: 'Resume PDF', icon: 'fas fa-file-pdf', end: false },
          { to: '/admin/analytics', label: 'Analytics', icon: 'fas fa-chart-line', end: false },
          { to: '/admin/account', label: 'Account', icon: 'fas fa-user-shield', end: false },
        ],
      },
    ],
    [unreadCount]
  );

  const filteredGroups = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return navGroups;
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter(
          (item) =>
            item.label.toLowerCase().includes(q) || group.title.toLowerCase().includes(q)
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [navGroups, sidebarSearch]);

  return (
    <div
      style={{
        minHeight: '100vh',
        backgroundColor: '#09090b',
        color: '#f4f4f5',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
      }}
    >
      {/* Top Navbar */}
      <header className="admin-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="admin-mobile-toggle"
            aria-label="Toggle Navigation Menu"
          >
            <i className={mobileMenuOpen ? 'fas fa-times' : 'fas fa-bars'}></i>
          </button>

          <Link
            to="/admin"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              textDecoration: 'none',
              color: '#fff',
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#fff',
                fontSize: '14px',
                fontWeight: 'bold',
                flexShrink: 0,
              }}
            >
              M
            </div>
            <span className="admin-brand-label">Portfolio Admin</span>
          </Link>
        </div>

        <div className="admin-topbar-actions">
          {/* Unread Messages Bell */}
          <Link
            to="/admin/messages"
            data-testid="header-unread-bell"
            title={unreadCount > 0 ? `${unreadCount} unread visitor message(s)` : 'Visitor Messages'}
            onClick={() => {
              sessionStorage.setItem('admin_msg_popup_dismissed', 'true');
              setShowMessagePopup(false);
            }}
            style={{
              position: 'relative',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '34px',
              height: '34px',
              borderRadius: '8px',
              border: unreadCount > 0 ? '1px solid rgba(59, 130, 246, 0.45)' : '1px solid #27272a',
              backgroundColor: unreadCount > 0 ? 'rgba(59, 130, 246, 0.14)' : '#18181b',
              color: unreadCount > 0 ? '#93c5fd' : '#a1a1aa',
              textDecoration: 'none',
              flexShrink: 0,
            }}
          >
            <i className="fas fa-bell" style={{ fontSize: '13px' }}></i>
            {unreadCount > 0 && (
              <span
                data-testid="header-unread-badge"
                style={{
                  position: 'absolute',
                  top: '-5px',
                  right: '-5px',
                  minWidth: '17px',
                  height: '17px',
                  padding: '0 4px',
                  borderRadius: '999px',
                  backgroundColor: '#ef4444',
                  color: '#ffffff',
                  fontSize: '0.66rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 0 0 2px #121214',
                }}
              >
                {unreadCount}
              </span>
            )}
          </Link>

          {/* Public Portfolio */}
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="admin-hide-sm"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              color: '#d4d4d8',
              textDecoration: 'none',
              fontSize: '0.82rem',
              padding: '6px 10px',
              borderRadius: '8px',
              border: '1px solid #27272a',
              background: '#18181b',
            }}
          >
            <i className="fas fa-external-link-alt" style={{ fontSize: '11px' }}></i>
            <span>Live Site</span>
          </a>

          {/* Account */}
          <Link
            to="/admin/account"
            title="Account Settings"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              paddingLeft: '10px',
              borderLeft: '1px solid #27272a',
              textDecoration: 'none',
            }}
          >
            <div
              style={{
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '12px',
                color: '#ffffff',
                fontWeight: 700,
                flexShrink: 0,
              }}
            >
              {user?.username ? user.username.charAt(0).toUpperCase() : 'A'}
            </div>
            <div className="admin-hide-md" style={{ display: 'flex', flexDirection: 'column' }}>
              <span
                data-testid="header-admin-username"
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: '#f4f4f5',
                  maxWidth: '120px',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {user?.username || 'admin'}
              </span>
              <span style={{ fontSize: '0.66rem', color: '#10b981', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                Admin
              </span>
            </div>
          </Link>

          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            aria-label="Sign out"
            style={{
              background: 'none',
              border: 'none',
              color: '#ef4444',
              cursor: 'pointer',
              padding: '6px 8px',
              fontSize: '14px',
              borderRadius: '6px',
            }}
          >
            <i className="fas fa-sign-out-alt"></i>
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div style={{ display: 'flex', flex: 1, minHeight: 'calc(100vh - 64px)', position: 'relative' }}>
        {mobileMenuOpen && (
          <div
            className="admin-sidebar-backdrop"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
        )}

        {/* Sidebar */}
        <aside className={`admin-sidebar ${mobileMenuOpen ? 'open' : ''}`}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {/* Search Filter */}
            <div style={{ position: 'relative' }}>
              <i
                className="fas fa-search"
                style={{
                  position: 'absolute',
                  left: '11px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#71717a',
                  fontSize: '12px',
                  pointerEvents: 'none',
                }}
              ></i>
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Search sections..."
                aria-label="Search admin sections"
                style={{
                  width: '100%',
                  padding: '8px 10px 8px 30px',
                  backgroundColor: '#18181b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  color: '#f4f4f5',
                  fontSize: '0.82rem',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>

            <nav style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {filteredGroups.map((group) => {
                const isCollapsed = Boolean(collapsedGroups[group.id]) && !sidebarSearch.trim();
                return (
                  <div key={group.id}>
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      style={{
                        width: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'none',
                        border: 'none',
                        padding: '4px 10px',
                        fontSize: '0.68rem',
                        textTransform: 'uppercase',
                        fontWeight: 700,
                        color: '#71717a',
                        letterSpacing: '0.5px',
                        cursor: 'pointer',
                      }}
                    >
                      <span>{group.title}</span>
                      <i
                        className={`fas fa-chevron-${isCollapsed ? 'right' : 'down'}`}
                        style={{ fontSize: '9px' }}
                      ></i>
                    </button>

                    {!isCollapsed && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', marginTop: '3px' }}>
                        {group.items.map((item) => (
                          <NavLink
                            key={item.to}
                            to={item.to}
                            end={item.end}
                            onClick={() => {
                              setMobileMenuOpen(false);
                              if (item.to === '/admin/messages') {
                                sessionStorage.setItem('admin_msg_popup_dismissed', 'true');
                                setShowMessagePopup(false);
                              }
                            }}
                            style={({ isActive }) => ({
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '10px',
                              padding: '8px 12px',
                              borderRadius: '9px',
                              textDecoration: 'none',
                              fontSize: '0.84rem',
                              fontWeight: isActive ? 600 : 500,
                              color: isActive ? '#ffffff' : '#a1a1aa',
                              backgroundColor: isActive ? '#2563eb' : 'transparent',
                            })}
                          >
                            <span style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                              <i className={item.icon} style={{ width: '16px', textAlign: 'center', flexShrink: 0 }}></i>
                              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {item.label}
                              </span>
                            </span>
                            {typeof item.badge === 'number' && item.badge > 0 && (
                              <span
                                data-testid="sidebar-unread-badge"
                                style={{
                                  minWidth: '18px',
                                  height: '18px',
                                  padding: '0 5px',
                                  borderRadius: '999px',
                                  backgroundColor: location.pathname.startsWith('/admin/messages')
                                    ? '#ffffff'
                                    : '#3b82f6',
                                  color: location.pathname.startsWith('/admin/messages')
                                    ? '#1d4ed8'
                                    : '#ffffff',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                }}
                              >
                                {item.badge}
                              </span>
                            )}
                          </NavLink>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </div>
        </aside>

        {/* Content Outlet */}
        <main className="admin-main-content">
          {!cloudConnected && !serverFirestoreActive ? (
            <div
              role="alert"
              data-testid="cloud-sync-disconnected-banner"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                padding: '12px 15px',
                marginBottom: '18px',
                borderRadius: '10px',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(245, 158, 11, 0.45)',
                color: '#fde68a',
                fontSize: '0.82rem',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', maxWidth: '720px' }}>
                <span>
                  <i className="fas fa-exclamation-triangle" style={{ marginRight: '7px', color: '#f59e0b' }}></i>
                  <strong>Temporary preview storage only:</strong> Server Cloud Firestore credentials are not active, so edits made without Google Cloud Sync are written only to ephemeral container storage and may revert after a restart or redeploy. Connect Google to save permanently to Cloud Firestore.
                </span>
                {cloudError && (
                  <span style={{ color: '#fca5a5', fontSize: '0.76rem' }}>{cloudError}</span>
                )}
              </div>
              <button
                type="button"
                onClick={handleConnectCloudSync}
                disabled={connectingCloud}
                style={{
                  padding: '7px 13px',
                  borderRadius: '8px',
                  border: '1px solid rgba(255, 219, 112, 0.55)',
                  backgroundColor: 'rgba(255, 219, 112, 0.18)',
                  color: '#fef08a',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: connectingCloud ? 'not-allowed' : 'pointer',
                  whiteSpace: 'nowrap',
                }}
              >
                {connectingCloud ? 'Connecting...' : 'Connect Google for Cloud Sync'}
              </button>
            </div>
          ) : (
            <div
              data-testid="cloud-sync-connected-badge"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '8px',
                padding: '5px 11px',
                marginBottom: '14px',
                borderRadius: '6px',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.3)',
                color: '#6ee7b7',
                fontSize: '0.75rem',
                fontWeight: 600,
              }}
            >
              <i className="fas fa-check-circle"></i>
              <span>
                {cloudConnected
                  ? `Cloud Firestore Sync Active (${cloudEmail})`
                  : 'Server Cloud Firestore Persistence Active'}
              </span>
              {syncNotice && (
                <span style={{ color: '#a7f3d0', fontWeight: 500 }}>• {syncNotice}</span>
              )}
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* Unread Message Notification Popup */}
      {showMessagePopup && unreadCount > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-message-popup-title"
          data-testid="new-message-notification-popup"
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.72)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            zIndex: 130,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: '450px',
              backgroundColor: '#121214',
              border: '1px solid rgba(59, 130, 246, 0.45)',
              borderRadius: '16px',
              padding: '24px',
              boxShadow: '0 24px 60px rgba(0, 0, 0, 0.75)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <div
                style={{
                  width: '42px',
                  height: '42px',
                  borderRadius: '11px',
                  backgroundColor: 'rgba(59, 130, 246, 0.18)',
                  color: '#60a5fa',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '18px',
                }}
              >
                <i className="fas fa-envelope-open-text"></i>
              </div>
              <div>
                <h3
                  id="new-message-popup-title"
                  style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700, color: '#ffffff' }}
                >
                  New Message Received
                </h3>
                <span style={{ fontSize: '0.76rem', color: '#93c5fd', fontWeight: 600 }}>
                  {unreadCount} Unread Visitor Inquiry
                </span>
              </div>
            </div>

            <p style={{ margin: '0 0 16px 0', fontSize: '0.9rem', color: '#d4d4d8', lineHeight: 1.55 }}>
              You have <strong style={{ color: '#ffffff' }}>{unreadCount}</strong> unread{' '}
              {unreadCount === 1 ? 'message' : 'messages'} from your portfolio visitors.
            </p>

            {latestIncoming && (
              <div
                style={{
                  backgroundColor: '#18181b',
                  border: '1px solid #27272a',
                  borderRadius: '10px',
                  padding: '12px 14px',
                  marginBottom: '18px',
                  fontSize: '0.82rem',
                }}
              >
                <div style={{ color: '#ffffff', fontWeight: 600 }}>
                  {latestIncoming.name}{' '}
                  <span style={{ color: '#71717a', fontWeight: 400 }}>
                    ({latestIncoming.email})
                  </span>
                </div>
                <div style={{ color: '#93c5fd', marginTop: '3px' }}>
                  Subject: {latestIncoming.subject}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                data-testid="popup-later-btn"
                onClick={handlePopupLater}
                style={{
                  padding: '9px 16px',
                  backgroundColor: '#18181b',
                  border: '1px solid #3f3f46',
                  borderRadius: '8px',
                  color: '#d4d4d8',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Later
              </button>
              <button
                type="button"
                data-testid="popup-view-messages-btn"
                onClick={handlePopupViewMessages}
                style={{
                  padding: '9px 18px',
                  background: 'linear-gradient(135deg, #2563eb, #3b82f6)',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#ffffff',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                View Messages
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
