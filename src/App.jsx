import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Menu, Sun, Moon } from 'lucide-react';
import { io } from 'socket.io-client';
import { api } from './api';
import AuthScreen from './components/AuthScreen';
import Sidebar from './components/Sidebar';
import BrandLogo from './components/BrandLogo';
import Dashboard from './pages/Dashboard';
import LeadsPage from './pages/LeadsPage';
import LinkedInOutreach from './pages/LinkedInOutreach';
import WhatsAppOutreach from './pages/WhatsAppOutreach';
import MessageManager from './pages/MessageManager';
import SettingsPage from './pages/SettingsPage';
import { QuickConnectModal } from './components/QuickConnectModal';

export default function App() {
  const [user, setUser] = useState(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [stats, setStats] = useState({
    totalLeads: 0,
    linkedinProfiles: 0,
    whatsappNumbers: 0,
    duplicates: 0,
    duplicateGroups: 0,
    optedInLeads: 0,
    messagesSent: 0,
    pendingMessages: 0,
    failedMessages: 0,
    approvedReady: 0,
    awaitingApproval: 0,
    whatsappSent: 0,
    linkedinSent: 0,
  });
  const [leads, setLeads] = useState([]);
  const [leadFilters, setLeadFilters] = useState({});
  const [messages, setMessages] = useState([]);
  const [activity, setActivity] = useState([]);
  const [settings, setSettings] = useState(null);
  const [waStatus, setWaStatus] = useState({
    status: 'Disconnected',
    connected: false,
    qrDataUrl: '',
    qrExpiresAt: null,
    phoneNumber: '',
    displayName: '',
    error: '',
  });
  const [liveSendProgress, setLiveSendProgress] = useState(null);
  const [preselectedLeadIds, setPreselectedLeadIds] = useState([]);
  const [quickConnectTab, setQuickConnectTab] = useState(null);
  const [toast, setToast] = useState(null);
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('rk_theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const prevWaConnectedRef = useRef(false);
  const leadFiltersRef = useRef(leadFilters);
  leadFiltersRef.current = leadFilters;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('rk_theme', theme);
    } catch {}
  }, [theme]);

  useEffect(() => {
    if (settings?.theme_preference === 'dark' || settings?.theme_preference === 'light') {
      setTheme(settings.theme_preference);
    }
  }, [settings?.theme_preference]);

  const handleToggleTheme = async () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (user) {
      try {
        const res = await api.updateSettings({ theme_preference: next });
        setSettings(res.settings);
      } catch {}
    }
  };

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
    setTimeout(() => {
      setToast((curr) => (curr && Date.now() - curr.id >= 3800 ? null : curr));
    }, 4000);
  }, []);

  const refreshAll = useCallback(
    async (customFilters = leadFilters) => {
      try {
        const [statsRes, leadsRes, msgRes, actRes, setRes, waRes] = await Promise.all([
          api.getStats(),
          api.getLeads(customFilters),
          api.getMessages(),
          api.getActivity(50),
          api.getSettings(),
          api.getWhatsAppStatus(),
        ]);
        setStats(statsRes);
        setLeads(leadsRes.leads || []);
        setMessages(msgRes.messages || []);
        setActivity(actRes.logs || []);
        setSettings(setRes.settings || null);
        setWaStatus(waRes);
      } catch (err) {
        if (err.message.includes('Authentication')) {
          setUser(null);
        }
      }
    },
    [leadFilters]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('tab')) setActiveTab(params.get('tab'));
    if (params.get('linkedin') === 'connected') {
      showToast('LinkedIn OAuth account connected!', 'success');
      window.history.replaceState({}, '', '/');
    } else if (params.get('linkedin_error')) {
      showToast(`LinkedIn OAuth error: ${params.get('linkedin_error')}`, 'error');
      window.history.replaceState({}, '', '/');
    }
  }, [showToast]);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setUser(res.user);
      })
      .catch(() => setUser(null))
      .finally(() => setCheckingAuth(false));
  }, []);

  useEffect(() => {
    if (user) {
      refreshAll(leadFilters);
    }
  }, [user, leadFilters, refreshAll]);

  useEffect(() => {
    if (!user) return undefined;
    const socket = io({ withCredentials: true });

    socket.on('connect', () => {
      api.getWhatsAppStatus().then(setWaStatus).catch(() => {});
    });

    socket.on('whatsapp:status', (next) => {
      setWaStatus(next);
      if (next.connected && !prevWaConnectedRef.current) {
        prevWaConnectedRef.current = true;
        showToast(
          `WhatsApp connected: ${next.phoneNumber || ''} (${next.displayName || 'Device'})`,
          'success'
        );
        refreshAll(leadFiltersRef.current);
      } else if (!next.connected && prevWaConnectedRef.current) {
        prevWaConnectedRef.current = false;
        refreshAll(leadFiltersRef.current);
      }
    });

    socket.on('whatsapp:send-progress', (prog) => {
      setLiveSendProgress(prog);
      if (prog && prog.done >= prog.total) {
        setTimeout(() => setLiveSendProgress(null), 1500);
      }
    });

    socket.on('linkedin:status', (nextSettings) => {
      if (nextSettings) setSettings(nextSettings);
    });

    socket.on('whatsapp:schedule-update', () => {
      refreshAll(leadFiltersRef.current);
    });

    return () => {
      socket.disconnect();
    };
    // Only reconnect socket when authenticated user changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    setActiveTab('dashboard');
  };

  const handleNavigateWithLeads = (tab, ids) => {
    setPreselectedLeadIds(ids);
    setActiveTab(tab);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center gap-4">
        <BrandLogo size="lg" showTagline />
        <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400 text-xs font-medium">
          <div className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          Initializing workspace...
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-200">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        stats={stats}
        settings={settings}
        waStatus={waStatus}
        onOpenQuickConnect={(tab) => setQuickConnectTab(tab)}
        onLogout={handleLogout}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Bar */}
        <header className="lg:hidden bg-[#0B1120] text-white px-4 py-3 flex items-center justify-between border-b border-slate-800 sticky top-0 z-30">
          <BrandLogo size="sm" darkText />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            >
              {theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800"
            >
              <Menu className="w-5 h-5" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <div key={activeTab} className="rk-page-enter">
          {activeTab === 'dashboard' && (
            <Dashboard
              stats={stats}
              messages={messages}
              activity={activity}
              settings={settings}
              waStatus={waStatus}
              onRefresh={() => refreshAll(leadFilters)}
              onToast={showToast}
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'leads' && (
            <LeadsPage
              leads={leads}
              filters={leadFilters}
              onChangeFilters={setLeadFilters}
              onRefresh={() => refreshAll(leadFilters)}
              onToast={showToast}
              onNavigateWithLeads={handleNavigateWithLeads}
            />
          )}

          {activeTab === 'linkedin' && (
            <LinkedInOutreach
              leads={leads}
              settings={settings}
              onRefresh={() => refreshAll(leadFilters)}
              onToast={showToast}
              onNavigate={setActiveTab}
              onOpenQuickConnect={(tab) => setQuickConnectTab(tab)}
            />
          )}

          {activeTab === 'whatsapp' && (
            <WhatsAppOutreach
              leads={leads}
              settings={settings}
              waStatus={waStatus}
              onRefresh={() => refreshAll(leadFilters)}
              onToast={showToast}
              onNavigate={setActiveTab}
              onOpenQuickConnect={(tab) => setQuickConnectTab(tab)}
            />
          )}

          {activeTab === 'messages' && (
            <MessageManager
              leads={leads}
              messages={messages}
              activity={activity}
              settings={settings}
              waStatus={waStatus}
              liveSendProgress={liveSendProgress}
              preselectedLeadIds={preselectedLeadIds}
              onClearPreselected={() => setPreselectedLeadIds([])}
              onRefresh={() => refreshAll(leadFilters)}
              onToast={showToast}
              onOpenQuickConnect={(tab) => setQuickConnectTab(tab)}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              user={user}
              settings={settings}
              waStatus={waStatus}
              theme={theme}
              onChangeTheme={(next) => setTheme(next)}
              onUserUpdated={setUser}
              onRefresh={() => refreshAll(leadFilters)}
              onToast={showToast}
              onOpenQuickConnect={(tab) => setQuickConnectTab(tab)}
            />
          )}
          </div>
        </main>

        <footer className="px-6 py-4 border-t border-slate-200 dark:border-slate-800/80 text-xs text-slate-500 dark:text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2 max-w-7xl w-full mx-auto">
          <span className="font-semibold text-slate-700 dark:text-slate-300">
            RK OUTREACH <span className="font-normal text-slate-400">• Smarter Connections. Better Opportunities.</span>
          </span>
          <span>AI-Powered Business Outreach &amp; Lead Management</span>
        </footer>
      </div>

      {quickConnectTab && (
        <QuickConnectModal
          initialTab={quickConnectTab}
          settings={settings}
          waStatus={waStatus}
          onClose={() => setQuickConnectTab(null)}
          onRefresh={() => refreshAll(leadFilters)}
          onToast={showToast}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 max-w-sm px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold transition ${
            toast.type === 'error'
              ? 'bg-rose-950 text-rose-100 border-rose-800'
              : toast.type === 'success'
              ? 'bg-emerald-950 text-emerald-100 border-emerald-800'
              : 'bg-slate-900 text-slate-100 border-slate-700'
          }`}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
}
