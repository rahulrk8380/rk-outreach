import React, { useState, useMemo } from 'react';
import {
  MessageCircle,
  ExternalLink,
  Send,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  QrCode,
  RefreshCw,
  Download,
  Calendar,
} from 'lucide-react';
import { api } from '../api';
import { QrPreviewModal } from '../components/QuickConnectModal';

function personalize(tpl, lead) {
  const full = (lead?.name || '').trim();
  const first = (lead?.first_name || '').trim() || (full ? full.split(/\s+/)[0] : 'there');
  const company = (lead?.company || '').trim() || 'your team';
  const designation = (lead?.designation || '').trim() || 'leader';
  return String(tpl || '')
    .replace(/\{\{\s*name\s*\}\}/gi, full || 'there')
    .replace(/\{\{\s*first_name\s*\}\}/gi, first)
    .replace(/\{\{\s*company\s*\}\}/gi, company)
    .replace(/\{\{\s*designation\s*\}\}/gi, designation)
    .replace(/\{\{\s*email\s*\}\}/gi, lead?.email || '');
}

export default function WhatsAppOutreach({
  leads,
  settings,
  waStatus,
  onRefresh,
  onToast,
  onNavigate,
  onOpenQuickConnect,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [deliverabilityFilter, setDeliverabilityFilter] = useState('all');
  const [template, setTemplate] = useState(
    'Hi {{first_name}}, reaching out regarding {{company}}. Would you be open to a quick chat this week?'
  );
  const [busy, setBusy] = useState(false);
  const [checkingNumbers, setCheckingNumbers] = useState(false);
  const [qrLead, setQrLead] = useState(null);

  const waLeads = useMemo(() => {
    return leads.filter((l) => {
      if (!l.whatsapp_normalized) return false;
      if (statusFilter !== 'all' && l.whatsapp_status !== statusFilter) return false;
      const deliv = l.whatsapp_deliverability || 'Not Checked';
      if (deliverabilityFilter !== 'all' && deliv !== deliverabilityFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          l.name.toLowerCase().includes(q) ||
          l.company.toLowerCase().includes(q) ||
          l.whatsapp_number.toLowerCase().includes(q) ||
          l.whatsapp_normalized.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [leads, search, statusFilter, deliverabilityFilter]);

  const previewSample = waLeads[0] || { name: 'Priya Sharma', company: 'FinStack Solutions' };
  const previewText = personalize(template, previewSample);
  const waConnected = Boolean(waStatus?.connected);

  const handleQueueBatch = async (leadIds = []) => {
    setBusy(true);
    try {
      const res = await api.prepareMessages({
        channel: 'whatsapp',
        workflowType: 'whatsapp_direct',
        templateBody: template,
        leadIds,
        useBatchLimit: true,
      });
      onToast(
        `Prepared ${res.preparedCount} WhatsApp message(s). Approve or schedule on Calendar.`,
        'success'
      );
      await onRefresh();
      onNavigate('messages');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (lead, nextStatus) => {
    try {
      await api.updateLead(lead.id, { whatsapp_status: nextStatus });
      onToast(`Marked ${lead.name} as ${nextStatus}.`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleCheckNumbers = async (leadIds = []) => {
    if (!waConnected) {
      onToast(
        'Pair your WhatsApp device via QR first to verify Deliverable / Undeliverable numbers.',
        'error'
      );
      onOpenQuickConnect('whatsapp');
      return;
    }
    setCheckingNumbers(true);
    try {
      const targetIds = leadIds.length ? leadIds : waLeads.map((l) => l.id);
      const res = await api.checkWhatsAppNumbers(targetIds);
      onToast(
        `Verified ${res.checked} number(s): ${res.deliverable} Deliverable, ${res.undeliverable} Undeliverable.`,
        res.undeliverable > 0 ? 'info' : 'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setCheckingNumbers(false);
    }
  };

  const handleDownloadReport = async () => {
    try {
      const blob = await api.exportReportExcel({ channel: 'whatsapp' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rk-outreach-whatsapp-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('Downloaded WhatsApp Excel Report (.xlsx).', 'success');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const deliverabilityBadge = (lead) => {
    const d = lead.whatsapp_deliverability || 'Not Checked';
    if (d === 'Deliverable') {
      return (
        <span
          title={lead.whatsapp_deliverability_note || 'Registered on WhatsApp'}
          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800"
        >
          <ShieldCheck className="w-3 h-3" /> Deliverable
        </span>
      );
    }
    if (d === 'Undeliverable') {
      return (
        <span
          title={lead.whatsapp_deliverability_note || 'Not registered on WhatsApp'}
          className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700"
        >
          <AlertTriangle className="w-3 h-3" /> Undeliverable
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600">
        <HelpCircle className="w-3 h-3" /> Not Checked
      </span>
    );
  };

  const statusBadge = (status) => {
    if (status === 'Sent') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="w-3 h-3" /> Sent
        </span>
      );
    }
    if (status === 'Failed') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
          <XCircle className="w-3 h-3" /> Failed
        </span>
      );
    }
    if (status === 'Pending') {
      return (
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
          <Clock className="w-3 h-3" /> Pending
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
        Not Started
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            WhatsApp Outreach
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Verify WhatsApp deliverability, queue batches, schedule on Dashboard Calendar, and export Excel reports.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenQuickConnect('whatsapp')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition ${
              waConnected
                ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <QrCode className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            {waConnected ? `Connected: ${waStatus.phoneNumber}` : 'Pair WhatsApp QR'}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('dashboard')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            Calendar Scheduler
          </button>

          <button
            type="button"
            onClick={handleDownloadReport}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Excel Report
          </button>

          <button
            type="button"
            disabled={checkingNumbers || waLeads.length === 0}
            onClick={() => handleCheckNumbers([])}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 disabled:opacity-50 transition"
          >
            <RefreshCw className={`w-4 h-4 ${checkingNumbers ? 'animate-spin' : ''}`} />
            {checkingNumbers ? 'Checking Numbers...' : 'Check Deliverability'}
          </button>

          <button
            type="button"
            disabled={busy || waLeads.length === 0}
            onClick={() => handleQueueBatch([])}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 shadow-xs transition"
          >
            <Send className="w-4 h-4" />
            Queue Next {settings?.batch_size || 25} for Approval
          </button>
        </div>
      </div>

      {/* Mode Banner */}
      <div
        className={`rounded-2xl p-4 border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          waConnected
            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/70 text-emerald-900 dark:text-emerald-100'
            : 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
        }`}
      >
        <div className="text-xs leading-relaxed">
          <span className="font-bold">
            WhatsApp Status:{' '}
            {waConnected
              ? `Paired via QR (${waStatus.phoneNumber} • ${waStatus.displayName})`
              : waStatus?.status || 'Disconnected'}
          </span>
          <p className="mt-0.5 opacity-90">
            {waConnected
              ? 'Queue personalized messages, approve them, and either send now or schedule them on the Dashboard Calendar (+10s apart).'
              : 'Pair your WhatsApp via QR code in Settings → WhatsApp to verify numbers and send or schedule batches automatically.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('settings')}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
        >
          {waConnected ? 'Manage Device' : 'Pair QR in Settings'}
        </button>
      </div>

      {/* Message Composer */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 grid lg:grid-cols-2 gap-5 shadow-xs">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Personalized WhatsApp Message
            </label>
          </div>

          <textarea
            rows={4}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            placeholder="Write your custom WhatsApp message using {{first_name}}, {{name}}, {{company}}, {{designation}}..."
          />

          <div className="flex flex-wrap gap-1.5">
            {['{{first_name}}', '{{name}}', '{{company}}', '{{designation}}', '{Hi|Hello|Hey}'].map((tok) => (
              <button
                key={tok}
                type="button"
                onClick={() => setTemplate((t) => `${t} ${tok}`.trim())}
                className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/60 text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-300 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700"
              >
                + {tok}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
            Live Personalization Preview ({previewSample.name})
          </p>
          <div className="bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/70 rounded-xl p-3.5 text-sm text-slate-800 dark:text-emerald-100 whitespace-pre-wrap leading-relaxed">
            {previewText}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search WhatsApp contacts..."
            className="w-full pl-10 pr-4 py-2 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={deliverabilityFilter}
            onChange={(e) => setDeliverabilityFilter(e.target.value)}
            className="text-xs font-semibold bg-white dark:bg-slate-900 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5"
          >
            <option value="all">All Deliverability</option>
            <option value="Deliverable">Deliverable</option>
            <option value="Undeliverable">Undeliverable</option>
            <option value="Not Checked">Not Checked</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs font-semibold bg-white dark:bg-slate-900 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5"
          >
            <option value="all">All Statuses ({waLeads.length})</option>
            <option value="Not Started">Not Started</option>
            <option value="Pending">Pending</option>
            <option value="Sent">Sent</option>
            <option value="Failed">Failed</option>
          </select>
        </div>
      </div>

      {/* WhatsApp Lead Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Lead &amp; Company</th>
                <th className="py-3 px-3">WhatsApp Number</th>
                <th className="py-3 px-3">Deliverability</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Direct &amp; Approval Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {waLeads.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No leads with WhatsApp numbers match your filter.
                  </td>
                </tr>
              ) : (
                waLeads.map((lead) => {
                  const personalized = personalize(template, lead);
                  const chatHref = `https://wa.me/${lead.whatsapp_normalized}?text=${encodeURIComponent(
                    personalized
                  )}`;
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-white">{lead.name}</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{lead.company || 'No company'}</p>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-mono text-xs text-slate-800 dark:text-slate-200">{lead.whatsapp_number}</p>
                        {lead.whatsapp_normalized && (
                          <p className="text-[10px] font-mono text-slate-400">
                            +{lead.whatsapp_normalized}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          {deliverabilityBadge(lead)}
                          <button
                            type="button"
                            disabled={checkingNumbers}
                            onClick={() => handleCheckNumbers([lead.id])}
                            title="Check if this number is registered on WhatsApp"
                            className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            Check
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-3">{statusBadge(lead.whatsapp_status)}</td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                          <a
                            href={chatHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            Direct Chat
                            <ExternalLink className="w-3 h-3" />
                          </a>
                          <button
                            type="button"
                            onClick={() =>
                              setQrLead({
                                title: `Scan to Chat: ${lead.name}`,
                                subtitle: `${lead.company || ''} • ${lead.whatsapp_number}`,
                                targetUrl: chatHref,
                              })
                            }
                            title="Show scannable QR code for mobile WhatsApp"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            QR
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQueueBatch([lead.id])}
                            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
                          >
                            Queue
                          </button>
                          <select
                            value={lead.whatsapp_status}
                            onChange={(e) => handleStatusChange(lead, e.target.value)}
                            className="text-[11px] font-semibold border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1.5 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                          >
                            <option value="Not Started">Not Started</option>
                            <option value="Pending">Pending</option>
                            <option value="Sent">Sent</option>
                            <option value="Failed">Failed</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {qrLead && (
        <QrPreviewModal
          title={qrLead.title}
          subtitle={qrLead.subtitle}
          targetUrl={qrLead.targetUrl}
          onClose={() => setQrLead(null)}
        />
      )}
    </div>
  );
}
