import React, { useState } from 'react';
import { RefreshCw, LogOut, Settings, Users, FolderOpen, Brain, CheckSquare } from 'lucide-react';

export default function Sidebar({ activeView, threadCounts, userSettings, syncing, session, onNavigate, onSync, onSignOut }) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const fullName = session?.user?.user_metadata?.full_name || '';
  const initials = fullName
    ? fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : (session?.user?.email?.[0] || '?').toUpperCase();

  const NavItem = ({ view, icon, label, badge }) => (
    <button
      className={`db-nav-item${activeView === view ? ' db-nav-item-on' : ''}`}
      onClick={() => onNavigate(view)}
    >
      {icon}
      <span className="db-nav-label">{label}</span>
      {badge > 0 && <span className="db-nav-badge">{badge}</span>}
    </button>
  );

  return (
    <aside className="db-sidebar">
      {/* Brand */}
      <div className="db-brand">
        <img src="/icons/logo.png" alt="Tasker AI" className="db-brand-logo" />
        <span className="db-brand-name">Tasker AI</span>
      </div>

      {/* Main nav */}
      <nav className="db-nav">
        <NavItem view="tasks"    icon={<CheckSquare size={16}/>} label="Tasks"    badge={threadCounts.inbox} />
        <NavItem view="people"   icon={<Users size={16}/>}       label="People"   badge={0} />
        <NavItem view="projects" icon={<FolderOpen size={16}/>}  label="Projects" badge={0} />
      </nav>

      {/* AI Tools section */}
      <div className="db-nav-section-label">AI Tools</div>
      <nav className="db-nav">
        <NavItem view="askai" icon={<Brain size={16}/>} label="Ask AI" badge={0} />
      </nav>

      {/* Bottom row: sync + settings + avatar */}
      <div className="db-sidebar-bottom">
        <button
          className={`db-sync-btn${syncing ? ' db-sync-spinning' : ''}`}
          onClick={onSync}
          disabled={syncing}
          title={syncing ? 'Syncing...' : 'Sync Gmail'}
        >
          <RefreshCw size={15} />
        </button>

        <div className="db-settings-wrap">
          <button className="db-settings-btn" onClick={() => setSettingsOpen(o => !o)} title="Settings">
            <Settings size={15} />
          </button>

          {settingsOpen && (
            <>
              <div className="db-settings-overlay" onClick={() => setSettingsOpen(false)} />
              <div className="db-settings-popup">
                <div className="db-settings-email">
                  {userSettings?.gmail_email || session?.user?.email || 'Unknown'}
                </div>
                {userSettings?.last_synced_at && (
                  <div className="db-settings-sync">
                    Last synced:{' '}
                    {new Date(userSettings.last_synced_at).toLocaleTimeString([], {
                      hour: '2-digit', minute: '2-digit',
                    })}
                  </div>
                )}
                <button
                  className="db-signout-btn"
                  onClick={() => { setSettingsOpen(false); onSignOut(); }}
                >
                  <LogOut size={14} /> Sign Out
                </button>
              </div>
            </>
          )}
        </div>

        <div className="db-avatar" title={session?.user?.email}>{initials}</div>
      </div>
    </aside>
  );
}
