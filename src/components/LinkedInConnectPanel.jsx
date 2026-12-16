import React, { useState, useEffect } from 'react';
import {
  Linkedin,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Unplug,
  ShieldCheck,
  Info,
  Loader2,
  ExternalLink,
  Copy,
  Check,
  Wrench,
} from 'lucide-react';
import { api } from '../api';

export default function LinkedInConnectPanel({ settings, onToast, onRefresh }) {
  const [busy, setBusy] = useState(false);
  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [copiedUri, setCopiedUri] = useState(false);

  const connected = Boolean(settings?.linkedin_connected);
  const oauthConfigured = Boolean(settings?.linkedin_oauth_configured);
  const profileName = settings?.linkedin_profile_name || '';
  const profileEmail = settings?.linkedin_profile_email || '';
  const profilePicture = settings?.linkedin_profile_picture || '';
  const expiresAt = settings?.linkedin_token_expires_at || '';
  const scopes = settings?.linkedin_scopes || 'openid profile email';
  const redirectUri = `${window.location.origin}/api/settings/linkedin/callback`;

  useEffect(() => {
    const onMessage = async (event) => {
      if (event.origin !== window.location.origin) return;
      if (event.data?.type !== 'rkoutreach:linkedin-oauth' && event.data?.type !== 'reachflow:linkedin-oauth') return;
      setBusy(false);
      if (event.data.ok) {
        onToast('LinkedIn connected successfully!', 'success');
        if (onRefresh) await onRefresh();
      } else {
        onToast(event.data.error || 'LinkedIn authorization was cancelled.', 'error');
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [onToast, onRefresh]);

  const openOAuthPopup = (authUrl) => {
    const w = 560;
    const h = 700;
    const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - w) / 2));
    const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - h) / 2));
    const popup = window.open(
      authUrl,
      'rkoutreach_linkedin_oauth',
      `width=${w},height=${h},left=${left},top=${top},popup=yes,resizable=yes,scrollbars=yes`
    );

    if (!popup) {
      // Fallback to same-tab redirect if popup is blocked
      window.location.href = authUrl;
      return;
    }

    const pollClosed = setInterval(() => {
      if (popup.closed) {
        clearInterval(pollClosed);
        setBusy(false);
        if (onRefresh) onRefresh();
      }
    }, 600);
  };

  const handleConnect = async () => {
    setBusy(true);
    try {
      const res = await api.getLinkedInAuthUrl(true);
      openOAuthPopup(res.authUrl);
    } catch (err) {
      onToast(err.message, 'error');
      setBusy(false);
      if (!oauthConfigured) setShowAdminSetup(true);
    }
  };

  const handleSaveServerAppAndConnect = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.saveLinkedInAppConfig({ clientId, clientSecret });
      setClientId('');
      setClientSecret('');
      setShowAdminSetup(false);
      if (onRefresh) await onRefresh();
      const res = await api.getLinkedInAuthUrl(true);
      openOAuthPopup(res.authUrl);
    } catch (err) {
      onToast(err.message, 'error');
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setBusy(true);
    try {
      const res = await api.verifyLinkedIn();
      onToast(`LinkedIn connection verified: ${res.name || res.email}`, 'success');
      if (onRefresh) await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
      if (onRefresh) await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await api.disconnectLinkedIn();
      onToast('LinkedIn account disconnected.', 'info');
      if (onRefresh) await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const copyRedirectUri = async () => {
    try {
      await navigator.clipboard.writeText(redirectUri);
      setCopiedUri(true);
      setTimeout(() => setCopiedUri(false), 2000);
    } catch {}
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
        <div className="flex items-center gap-3.5">
          {connected && profilePicture ? (
            <img
              src={profilePicture}
              alt={profileName || 'LinkedIn Profile'}
              className="w-12 h-12 rounded-full object-cover border-2 border-sky-500 shadow-xs"
            />
          ) : (
            <div
              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                connected
                  ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300'
                  : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
              }`}
            >
              <Linkedin className="w-6 h-6" />
            </div>
          )}

          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                {connected ? profileName || 'LinkedIn Account' : 'LinkedIn Account'}
              </span>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  connected
                    ? 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 border-sky-200 dark:border-sky-800'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                }`}
              >
                {connected ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" /> Connected
                  </>
                ) : (
                  <>
                    <XCircle className="w-3 h-3" /> Disconnected
                  </>
                )}
              </span>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {connected
                ? `${profileEmail ? `${profileEmail} • ` : ''}Scopes: ${scopes}${
                    expiresAt ? ` • Expires ${new Date(expiresAt).toLocaleDateString()}` : ''
                  }`
                : 'Click Connect LinkedIn to sign in with your LinkedIn email & password in a popup.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connected ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleVerify}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-sky-600" />
                Verify Connection
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleConnect}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reconnect LinkedIn
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
              >
                <Unplug className="w-3.5 h-3.5" />
                Disconnect LinkedIn
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleConnect}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[#0A66C2] text-white hover:bg-[#004182] disabled:opacity-60 shadow-xs transition"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Linkedin className="w-4 h-4" />
              )}
              {busy ? 'Waiting for LinkedIn Sign-In...' : 'Connect LinkedIn'}
            </button>
          )}
        </div>
      </div>

      {!oauthConfigured && !connected && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 rounded-xl p-4 text-xs text-amber-950 dark:text-amber-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wrench className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span className="font-bold">
                One-Time Server OAuth App Setup Required Before First Sign-In
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowAdminSetup((s) => !s)}
              className="px-3 py-1 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-semibold hover:bg-amber-100 dark:hover:bg-slate-800"
            >
              {showAdminSetup ? 'Hide Setup' : 'Setup Once (2 mins)'}
            </button>
          </div>

          {showAdminSetup && (
            <form onSubmit={handleSaveServerAppAndConnect} className="space-y-3 pt-2 border-t border-amber-200 dark:border-amber-900/60">
              <p className="text-amber-900 dark:text-amber-200/90 leading-relaxed">
                LinkedIn requires one free app from{' '}
                <a
                  href="https://www.linkedin.com/developers/apps/new"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold underline inline-flex items-center gap-1"
                >
                  LinkedIn Developers <ExternalLink className="w-3 h-3" />
                </a>{' '}
                with <strong>Sign In with LinkedIn using OpenID Connect</strong> added and this
                Redirect URL:
              </p>

              <div className="flex items-center gap-2">
                <code className="flex-1 bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 text-slate-800 dark:text-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-mono truncate">
                  {redirectUri}
                </code>
                <button
                  type="button"
                  onClick={copyRedirectUri}
                  className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold inline-flex items-center gap-1"
                >
                  {copiedUri ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  placeholder="LinkedIn Client ID"
                  className="w-full text-xs border border-amber-300 dark:border-amber-800 rounded-lg px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
                <input
                  type="password"
                  required
                  value={clientSecret}
                  onChange={(e) => setClientSecret(e.target.value)}
                  placeholder="LinkedIn Client Secret"
                  className="w-full text-xs border border-amber-300 dark:border-amber-800 rounded-lg px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#0A66C2] text-white hover:bg-[#004182]"
              >
                Save Once &amp; Open LinkedIn Sign-In
              </button>
            </form>
          )}
        </div>
      )}

      <div className="bg-sky-50/70 dark:bg-sky-950/35 border border-sky-200 dark:border-sky-900/70 rounded-xl px-4 py-3 text-xs text-sky-900 dark:text-sky-200 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <div>
          <span className="font-bold">API Permission Scope Notice:</span> Official LinkedIn OAuth
          verifies your identity and profile safely without storing passwords or cookies. Because
          standard LinkedIn OAuth permissions (<code>openid profile email</code>) do not provide
          automated third-party DM sending, RK OUTREACH executes LinkedIn outreach via compliant
          user-approved profile opening and personalized message workflows.
        </div>
      </div>
    </div>
  );
}
