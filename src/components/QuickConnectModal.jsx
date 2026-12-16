import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, ExternalLink, Linkedin, MessageCircle } from 'lucide-react';
import WhatsAppQrPanel from './WhatsAppQrPanel';
import LinkedInConnectPanel from './LinkedInConnectPanel';

export function QrPreviewModal({ title, subtitle, targetUrl, onClose }) {
  const [dataUrl, setDataUrl] = useState('');

  useEffect(() => {
    if (!targetUrl) return;
    QRCode.toDataURL(targetUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setDataUrl)
      .catch(() => setDataUrl(''));
  }, [targetUrl]);

  if (!targetUrl) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
      <div className="rk-modal-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-sm w-full p-6 shadow-2xl text-center space-y-4">
        <div className="flex items-center justify-between text-left">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 inline-flex items-center justify-center">
          {dataUrl ? (
            <img src={dataUrl} alt="WhatsApp QR Code" className="w-56 h-56 rounded-lg" />
          ) : (
            <div className="w-56 h-56 flex items-center justify-center text-xs text-slate-400">
              Generating QR...
            </div>
          )}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Point your phone camera at this QR code to open the pre-filled WhatsApp chat directly on
          your device.
        </p>

        <div className="flex gap-2">
          <a
            href={targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open on Desktop
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function QuickConnectModal({
  initialTab = 'whatsapp',
  settings,
  waStatus,
  onClose,
  onRefresh,
  onToast,
}) {
  const [tab, setTab] = useState(initialTab);
  const waConnected = Boolean(waStatus?.connected);
  const liConnected = Boolean(settings?.linkedin_connected);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="rk-modal-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900 dark:text-white">Channel Connections</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Pair WhatsApp via QR code or connect LinkedIn with one click.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 pt-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-200 dark:border-slate-800 flex gap-2">
          <button
            type="button"
            onClick={() => setTab('whatsapp')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-xl border-b-2 transition ${
              tab === 'whatsapp'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp QR {waConnected ? '✓' : ''}
          </button>
          <button
            type="button"
            onClick={() => setTab('linkedin')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-xl border-b-2 transition ${
              tab === 'linkedin'
                ? 'border-sky-600 text-sky-700 dark:text-sky-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 dark:text-slate-400'
            }`}
          >
            <Linkedin className="w-4 h-4" />
            LinkedIn {liConnected ? '✓' : ''}
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {tab === 'whatsapp' ? (
            <WhatsAppQrPanel
              waStatus={waStatus}
              onToast={onToast}
              onRefresh={onRefresh}
              compact
            />
          ) : (
            <LinkedInConnectPanel
              settings={settings}
              onToast={onToast}
              onRefresh={onRefresh}
            />
          )}
        </div>
      </div>
    </div>
  );
}
