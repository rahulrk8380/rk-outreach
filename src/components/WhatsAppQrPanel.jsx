import React, { useState, useEffect } from 'react';
import {
  QrCode,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Loader2,
  Smartphone,
  Unplug,
  Send,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api';

const STATUS_STYLES = {
  Connected: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  'Waiting for QR Scan': 'bg-amber-100 text-amber-800 border-amber-200',
  Connecting: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  'QR Code Expired': 'bg-orange-100 text-orange-800 border-orange-200',
  'Authentication Failed': 'bg-rose-100 text-rose-800 border-rose-200',
  Disconnected: 'bg-slate-100 text-slate-700 border-slate-200',
};

export default function WhatsAppQrPanel({ waStatus, onToast, onRefresh, compact = false }) {
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(null);
  const [testPhone, setTestPhone] = useState('');
  const [testMsg, setTestMsg] = useState(
    'Hello from RK OUTREACH! Your WhatsApp QR connection is working.'
  );
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const status = waStatus?.status || 'Disconnected';
  const connected = Boolean(waStatus?.connected);

  useEffect(() => {
    if (!waStatus?.qrExpiresAt || status !== 'Waiting for QR Scan') {
      setSecondsLeft(null);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((waStatus.qrExpiresAt - Date.now()) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [waStatus?.qrExpiresAt, status]);

  const handleGenerateQr = async (fresh = false) => {
    setBusy(true);
    try {
      await api.connectWhatsApp(fresh);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReconnect = async () => {
    setBusy(true);
    try {
      await api.reconnectWhatsApp();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      await api.disconnectWhatsApp();
      onToast('WhatsApp device disconnected and session cleared.', 'info');
      if (onRefresh) await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSendTest = async (e) => {
    e.preventDefault();
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await api.sendWhatsAppTest({ phoneNumber: testPhone, message: testMsg });
      setTestResult({ ok: true, message: `Delivered! Message ID: ${res.messageId || 'sent'}` });
      onToast('Test WhatsApp message sent!', 'success');
      if (onRefresh) await onRefresh();
    } catch (err) {
      setTestResult({ ok: false, message: err.message });
      onToast(err.message, 'error');
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Status Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <div
            className={`p-2.5 rounded-xl ${
              connected
                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-slate-900 dark:text-white">
                WhatsApp Web Device Pairing
              </span>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                  STATUS_STYLES[status] || STATUS_STYLES.Disconnected
                }`}
              >
                {status}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {connected
                ? `Connected account: ${waStatus.phoneNumber || 'WhatsApp'} (${waStatus.displayName || 'Paired Device'})`
                : 'Scan the QR code below using WhatsApp → Linked Devices on your phone.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {connected ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={handleReconnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reconnect
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100"
              >
                <Unplug className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy || status === 'Connecting'}
                onClick={() => handleGenerateQr(status === 'Authentication Failed' || status === 'QR Code Expired')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
              >
                {status === 'Connecting' || busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <QrCode className="w-3.5 h-3.5" />
                )}
                {waStatus?.qrDataUrl ? 'Regenerate QR' : 'Generate QR Code'}
              </button>
              {status !== 'Disconnected' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDisconnect}
                  className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50"
                >
                  Reset Session
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {waStatus?.error && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 text-xs text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{waStatus.error}</span>
        </div>
      )}

      {/* QR Pairing Area or Connected Account Card */}
      {!connected ? (
        <div className={`grid ${compact ? 'grid-cols-1' : 'md:grid-cols-2'} gap-5 items-center`}>
          <div className="bg-slate-50 border border-slate-200 rounded-2xl p-6 flex flex-col items-center justify-center min-h-[280px]">
            {status === 'Connecting' && !waStatus?.qrDataUrl && (
              <div className="text-center space-y-2 text-slate-600">
                <Loader2 className="w-10 h-10 text-emerald-600 animate-spin mx-auto" />
                <p className="text-sm font-semibold">Connecting to WhatsApp Web...</p>
                <p className="text-xs text-slate-500">Generating your pairing QR code</p>
              </div>
            )}

            {waStatus?.qrDataUrl && status === 'Waiting for QR Scan' && (
              <div className="text-center space-y-2.5">
                <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-xs inline-block">
                  <img
                    src={waStatus.qrDataUrl}
                    alt="WhatsApp Pairing QR Code"
                    className="w-56 h-56"
                  />
                </div>
                <p className="text-xs font-semibold text-amber-700">
                  Waiting for QR Scan
                  {secondsLeft !== null ? ` • Refreshes in ${secondsLeft}s` : ''}
                </p>
              </div>
            )}

            {!waStatus?.qrDataUrl && status !== 'Connecting' && (
              <div className="text-center space-y-3 max-w-xs">
                <div className="w-14 h-14 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center mx-auto">
                  {status === 'QR Code Expired' || status === 'Authentication Failed' ? (
                    <XCircle className="w-7 h-7 text-rose-500" />
                  ) : (
                    <QrCode className="w-7 h-7" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-900">
                    {status === 'QR Code Expired'
                      ? 'QR Code Expired'
                      : status === 'Authentication Failed'
                      ? 'Authentication Failed'
                      : 'Ready to Pair WhatsApp'}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Click <strong>Generate QR Code</strong> to link your phone via WhatsApp Linked
                    Devices.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleGenerateQr(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  Generate QR Code
                </button>
              </div>
            )}
          </div>

          <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
            <h3 className="text-sm font-bold text-slate-900">How to Connect Your WhatsApp</h3>
            <ol className="space-y-2.5 list-decimal list-inside">
              <li>
                Open <strong>WhatsApp</strong> on your mobile phone.
              </li>
              <li>
                Go to <strong>Settings → Linked Devices</strong> (or Menu ⋮ → Linked Devices).
              </li>
              <li>
                Tap <strong>Link a Device</strong>.
              </li>
              <li>
                Point your phone camera at the QR code shown here.
              </li>
              <li>
                RK OUTREACH automatically pairs and saves your session securely on the backend—no API
                keys or tokens required.
              </li>
            </ol>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/70 rounded-2xl p-4 flex items-center gap-3">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <div className="text-xs text-emerald-900 dark:text-emerald-100">
              <p className="font-bold text-sm">
                WhatsApp Connected: {waStatus.phoneNumber} ({waStatus.displayName})
              </p>
              <p className="mt-0.5 text-emerald-800 dark:text-emerald-300">
                Session persisted securely on the backend. Refreshing or restarting RK OUTREACH keeps
                your device connected automatically.
              </p>
            </div>
          </div>

          {/* Send Test Message */}
          <form
            onSubmit={handleSendTest}
            className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3"
          >
            <p className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Send Test WhatsApp Message
            </p>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Recipient Mobile Number (with or without country code)
                </label>
                <input
                  type="text"
                  required
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="9876543210 or +919876543210"
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Test Message
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    required
                    value={testMsg}
                    onChange={(e) => setTestMsg(e.target.value)}
                    className="flex-1 text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={sendingTest}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingTest ? 'Sending...' : 'Send Test'}
                  </button>
                </div>
              </div>
            </div>
            {testResult && (
              <p
                className={`text-xs font-semibold ${
                  testResult.ok ? 'text-emerald-700' : 'text-rose-600'
                }`}
              >
                {testResult.message}
              </p>
            )}
          </form>
        </div>
      )}
    </div>
  );
}
