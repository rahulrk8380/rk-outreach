import React from 'react';
import {
  LayoutDashboard,
  Users,
  Linkedin,
  MessageCircle,
  Send,
  Settings,
  LogOut,
  X,
  ShieldCheck,
  Sun,
  Moon,
} from 'lucide-react';
import BrandLogo from './BrandLogo';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'leads', label: 'Lead Database', icon: Users },
  { id: 'linkedin', label: 'LinkedIn Outreach', icon: Linkedin },
  { id: 'whatsapp', label: 'WhatsApp Outreach', icon: MessageCircle },
  { id: 'messages', label: 'Message Manager', icon: Send },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function Sidebar({
  activeTab,
  onSelectTab,
  user,
  stats,
  settings,
  waStatus,
  onOpenQuickConnect,
  onLogout,
  theme = 'light',
  onToggleTheme,
  mobileOpen,
  onCloseMobile,
}) {
  const waConnected = Boolean(waStatus?.connected);
  const liConnected = Boolean(settings?.linkedin_connected);
  const getBadge = (id) => {
    if (id === 'leads' && stats?.duplicates > 0) {
      return { text: `${stats.duplicates} dup`, cls: 'bg-amber-500/20 text-amber-300' };
    }
    if (id === 'messages' && stats?.pendingMessages > 0) {
      return { text: `${stats.pendingMessages}`, cls: 'bg-indigo-500/30 text-indigo-200' };
    }
    return null;
  };

  const content = (
    <div className="flex flex-col h-full bg-[#0B1120] text-slate-100 w-64 border-r border-slate-800/90">
      <div className="p-5 flex items-center justify-between border-b border-slate-800/90">
        <BrandLogo size="md" darkText />
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          const badge = getBadge(item.id);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 ${
                active
                  ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-indigo-950/60'
                  : 'text-slate-300 hover:bg-slate-800/75 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3">
                <Icon className="w-4 h-4 shrink-0" />
                {item.label}
              </span>
              {badge && (
                <span className={`text-[11px] px-2 py-0.5 rounded-full font-semibold ${badge.cls}`}>
                  {badge.text}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-slate-800/90 space-y-2.5">
        {onToggleTheme && (
          <button
            type="button"
            onClick={onToggleTheme}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 transition"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Moon className="w-3.5 h-3.5 text-indigo-400" />
              ) : (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              )}
              {theme === 'dark' ? 'Dark Theme' : 'Light Theme'}
            </span>
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Switch
            </span>
          </button>
        )}
        <div className="bg-slate-800/70 rounded-xl p-3 border border-slate-700/60 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Channel Connections
          </p>
          <button
            type="button"
            onClick={() => onOpenQuickConnect('whatsapp')}
            className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-900 border border-slate-700/60 transition"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <MessageCircle className="w-3.5 h-3.5 text-emerald-400" />
              WhatsApp
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                waConnected
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : waStatus?.status === 'Waiting for QR Scan'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'bg-slate-700 text-slate-300'
              }`}
            >
              {waConnected
                ? 'Connected'
                : waStatus?.status === 'Waiting for QR Scan'
                ? 'Scan QR'
                : 'Pair QR'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onOpenQuickConnect('linkedin')}
            className="w-full flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-900 border border-slate-700/60 transition"
          >
            <span className="flex items-center gap-2 text-slate-200">
              <Linkedin className="w-3.5 h-3.5 text-sky-400" />
              LinkedIn
            </span>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                liConnected
                  ? 'bg-sky-500/20 text-sky-300'
                  : 'bg-slate-700 text-slate-300'
              }`}
            >
              {liConnected ? 'Connected' : 'Not Connected'}
            </span>
          </button>
        </div>

        <div className="bg-slate-800/40 rounded-xl px-3 py-2 border border-slate-800 flex items-center gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Approval gate active before sending</span>
        </div>

        <div className="flex items-center justify-between gap-2 px-2 py-1.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">{user?.name}</p>
            <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Sign out"
            className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-slate-800 transition shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{content}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-950/60" onClick={onCloseMobile} />
          <div className="relative z-10 flex">{content}</div>
        </div>
      )}
    </>
  );
}
