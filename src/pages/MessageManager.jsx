import React, { useState, useMemo } from 'react';
import {
  Linkedin,
  MessageCircle,
  Send,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Edit3,
  Trash2,
  ExternalLink,
  CheckCheck,
  Activity,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  Download,
  Calendar,
} from 'lucide-react';
import { api } from '../api';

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
    .replace(/\{\{\s*email\s*\}\}/gi, lead?.email || '')
    .replace(/\{([^{}]+)\}/g, (_m, grp) => grp.split('|')[0]);
}

export default function MessageManager({
  leads,
  messages,
  activity,
  settings,
  waStatus,
  liveSendProgress,
  preselectedLeadIds,
  onClearPreselected,
  onRefresh,
  onToast,
  onOpenQuickConnect,
}) {
  const [editorTab, setEditorTab] = useState('whatsapp');
  const [waBody, setWaBody] = useState(
    'Hi {{first_name}}, reaching out from our team regarding {{company}}. Would you like a quick overview?'
  );
  const [waWorkflow] = useState('whatsapp_direct');

  const [liBody, setLiBody] = useState(
    'Hi {{first_name}}, saw your work at {{company}} and would love to connect!'
  );
  const [liWorkflow, setLiWorkflow] = useState('connection_note');

  const [previewLeadId, setPreviewLeadId] = useState('');
  const [queueFilter, setQueueFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [selectedMsgIds, setSelectedMsgIds] = useState([]);
  const [editingMsg, setEditingMsg] = useState(null);
  const [sendingProgress, setSendingProgress] = useState(null);
  const [checkingDeliv, setCheckingDeliv] = useState(false);
  const [busy, setBusy] = useState(false);

  const batchSize = settings?.batch_size || 25;

  const eligibleLeads = useMemo(() => {
    if (preselectedLeadIds?.length) {
      return leads.filter((l) => preselectedLeadIds.includes(l.id));
    }
    return leads.filter((l) =>
      editorTab === 'whatsapp' ? Boolean(l.whatsapp_normalized) : Boolean(l.linkedin_normalized)
    );
  }, [leads, editorTab, preselectedLeadIds]);

  const previewLead =
    eligibleLeads.find((l) => String(l.id) === String(previewLeadId)) ||
    eligibleLeads[0] || { name: 'Priya Sharma', company: 'FinStack Solutions', email: 'priya@finstack.io' };

  const activeTemplate = editorTab === 'whatsapp' ? waBody : liBody;
  const setActiveTemplate = editorTab === 'whatsapp' ? setWaBody : setLiBody;
  const previewText = personalize(activeTemplate, previewLead);

  const filteredMessages = useMemo(() => {
    return messages.filter((m) => {
      if (channelFilter !== 'all' && m.channel !== channelFilter) return false;
      if (queueFilter === 'draft') return m.approval_status === 'draft' && m.delivery_status === 'pending';
      if (queueFilter === 'approved')
        return m.approval_status === 'approved' && m.delivery_status === 'pending';
      if (queueFilter === 'sent') return m.delivery_status === 'sent';
      if (queueFilter === 'failed') return m.delivery_status === 'failed';
      return true;
    });
  }, [messages, queueFilter, channelFilter]);

  const counts = useMemo(() => {
    const total = messages.length;
    const drafts = messages.filter(
      (m) => m.approval_status === 'draft' && m.delivery_status === 'pending'
    ).length;
    const approved = messages.filter(
      (m) => m.approval_status === 'approved' && m.delivery_status === 'pending'
    ).length;
    const sent = messages.filter((m) => m.delivery_status === 'sent').length;
    const failed = messages.filter((m) => m.delivery_status === 'failed').length;
    return { total, drafts, approved, sent, failed };
  }, [messages]);

  const handlePrepare = async (individualLeadId = null) => {
    setBusy(true);
    try {
      const targetIds = individualLeadId
        ? [individualLeadId]
        : preselectedLeadIds?.length
        ? preselectedLeadIds
        : [];
      const res = await api.prepareMessages({
        channel: editorTab,
        workflowType: editorTab === 'whatsapp' ? waWorkflow : liWorkflow,
        templateBody: activeTemplate,
        leadIds: targetIds,
        useBatchLimit: true,
      });
      if (preselectedLeadIds?.length && !individualLeadId) onClearPreselected();
      onToast(
        `Prepared ${res.preparedCount} personalized ${editorTab} draft(s) awaiting your approval.`,
        'success'
      );
      setQueueFilter('draft');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleSelectMsg = (id) => {
    setSelectedMsgIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectableVisibleIds = useMemo(
    () => filteredMessages.filter((m) => m.delivery_status !== 'sent').map((m) => m.id),
    [filteredMessages]
  );

  const allVisibleSelected =
    selectableVisibleIds.length > 0 &&
    selectableVisibleIds.every((id) => selectedMsgIds.includes(id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedMsgIds((prev) => prev.filter((id) => !selectableVisibleIds.includes(id)));
    } else {
      setSelectedMsgIds((prev) => Array.from(new Set([...prev, ...selectableVisibleIds])));
    }
  };

  const draftIdsAll = useMemo(
    () =>
      filteredMessages
        .filter((m) => m.approval_status === 'draft' && m.delivery_status !== 'sent')
        .map((m) => m.id),
    [filteredMessages]
  );

  const approvedReadyIdsAll = useMemo(
    () =>
      filteredMessages
        .filter((m) => m.approval_status === 'approved' && m.delivery_status === 'pending')
        .map((m) => m.id),
    [filteredMessages]
  );

  const selectedDraftIds = useMemo(
    () =>
      messages
        .filter(
          (m) =>
            selectedMsgIds.includes(m.id) &&
            m.approval_status === 'draft' &&
            m.delivery_status !== 'sent'
        )
        .map((m) => m.id),
    [messages, selectedMsgIds]
  );

  const selectedApprovedIds = useMemo(
    () =>
      messages
        .filter(
          (m) =>
            selectedMsgIds.includes(m.id) &&
            m.approval_status === 'approved' &&
            m.delivery_status !== 'sent'
        )
        .map((m) => m.id),
    [messages, selectedMsgIds]
  );

  const handleApprove = async (ids) => {
    try {
      const res = await api.approveMessages(ids);
      setSelectedMsgIds([]);
      onToast(`Approved ${res.approved} message(s) for sending.`, 'success');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleReject = async (ids) => {
    try {
      const res = await api.rejectMessages(ids);
      setSelectedMsgIds([]);
      onToast(`Removed ${res.removed} draft message(s).`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    try {
      await api.updateMessage(editingMsg.id, { body: editingMsg.body });
      setEditingMsg(null);
      onToast('Message updated (review and approve before sending).', 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleExecuteSend = async (ids, confirmManualSent = false) => {
    if (!ids.length) return;
    setSendingProgress({ total: ids.length, done: 0 });
    try {
      const res = await api.sendMessages({ messageIds: ids, confirmManualSent });
      setSendingProgress({ total: ids.length, done: ids.length });

      const sentCnt = res.results.filter((r) => r.status === 'sent').length;
      const failedCnt = res.results.filter((r) => r.status === 'failed').length;
      const manualReady = res.results.filter(
        (r) => r.status === 'ready_for_direct_chat' || r.status === 'ready_for_linkedin_action'
      );

      if (manualReady.length === 1 && (manualReady[0].chatUrl || manualReady[0].profileUrl)) {
        window.open(manualReady[0].chatUrl || manualReady[0].profileUrl, '_blank', 'noopener,noreferrer');
      }

      if (res.abortedForSafety) {
        onToast(res.abortReason || 'Batch paused for account safety.', 'error');
      } else if (failedCnt > 0) {
        onToast(`Processed: ${sentCnt} sent, ${failedCnt} failed. Check logs for details.`, 'error');
      } else if (sentCnt > 0) {
        onToast(`Successfully dispatched ${sentCnt} approved message(s).`, 'success');
      } else {
        onToast(
          `Opened outreach link. Click "Confirm Sent" once you finish sending in the app.`,
          'info'
        );
      }

      setSelectedMsgIds([]);
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setTimeout(() => setSendingProgress(null), 1200);
    }
  };

  const handleMarkStatus = async (id, status) => {
    try {
      await api.markMessageStatus(id, { status });
      onToast(`Marked message as ${status}.`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleCheckQueuedDeliverability = async () => {
    const waLeadIds = Array.from(
      new Set(
        filteredMessages
          .filter((m) => m.channel === 'whatsapp' && m.delivery_status !== 'sent')
          .map((m) => m.lead_id)
      )
    );
    if (!waLeadIds.length) {
      onToast('No pending WhatsApp messages in view to check.', 'info');
      return;
    }
    if (!waStatus?.connected) {
      onToast('Pair your WhatsApp device via QR first to verify Deliverable / Undeliverable numbers.', 'error');
      onOpenQuickConnect('whatsapp');
      return;
    }
    setCheckingDeliv(true);
    try {
      const res = await api.checkWhatsAppNumbers(waLeadIds);
      onToast(
        `Checked ${res.checked} number(s): ${res.deliverable} Deliverable, ${res.undeliverable} Undeliverable.`,
        res.undeliverable > 0 ? 'info' : 'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setCheckingDeliv(false);
    }
  };

  const handleDownloadReport = async () => {
    try {
      const blob = await api.exportReportExcel({ channel: channelFilter });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rk-outreach-report-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('Downloaded Excel Outreach Report (.xlsx).', 'success');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const progressPct = counts.total > 0 ? Math.round((counts.sent / counts.total) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Message Manager
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Separate LinkedIn &amp; WhatsApp editors, live personalization preview, approval gate, and logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadReport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400 dark:text-white" />
            Excel Report
          </button>
          <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900 text-xs font-semibold text-amber-900 dark:text-amber-200">
            Sent Today: {settings?.whatsapp_sent_today || 0} / {settings?.whatsapp_daily_limit || 40}
          </div>
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Approval Required • Batch Size: {batchSize}
          </div>
        </div>
      </div>

      {preselectedLeadIds?.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 flex items-center justify-between text-xs">
          <span className="font-semibold text-indigo-900">
            Targeting {preselectedLeadIds.length} lead(s) selected from Lead Database
          </span>
          <button
            type="button"
            onClick={onClearPreselected}
            className="text-indigo-700 font-semibold hover:underline"
          >
            Clear selection
          </button>
        </div>
      )}

      {/* Separate Editors */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 px-5 pt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditorTab('whatsapp')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-xl border-b-2 transition ${
              editorTab === 'whatsapp'
                ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp Editor
          </button>
          <button
            type="button"
            onClick={() => setEditorTab('linkedin')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-t-xl border-b-2 transition ${
              editorTab === 'linkedin'
                ? 'border-sky-600 text-sky-700 dark:text-sky-400 bg-white dark:bg-slate-900'
                : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white'
            }`}
          >
            <Linkedin className="w-4 h-4" />
            LinkedIn Editor
          </button>
        </div>

        <div className="p-5 grid lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {editorTab === 'whatsapp' ? 'WhatsApp Message Template' : 'LinkedIn Message Template'}
              </span>

              {editorTab === 'whatsapp' ? (
                <span
                  className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                    waStatus?.connected
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {waStatus?.connected
                    ? `Paired: ${waStatus.phoneNumber}`
                    : 'WhatsApp Not Paired'}
                </span>
              ) : (
                <select
                  value={liWorkflow}
                  onChange={(e) => setLiWorkflow(e.target.value)}
                  className="text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
                >
                  <option value="connection_note">Connection Note (≤300 chars)</option>
                  <option value="follow">Follow &amp; Engage Note</option>
                  <option value="direct_message">Direct Follow-up Message</option>
                </select>
              )}
            </div>

            <textarea
              rows={4}
              value={activeTemplate}
              onChange={(e) => setActiveTemplate(e.target.value)}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {['{{first_name}}', '{{name}}', '{{company}}', '{{designation}}', '{{email}}', '{Hi|Hello|Hey}'].map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    onClick={() => setActiveTemplate((t) => `${t} ${tok}`.trim())}
                    className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 text-slate-700 dark:text-slate-200 hover:text-indigo-700 dark:hover:text-indigo-300 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700"
                  >
                    + {tok}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                {previewLead?.id && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handlePrepare(previewLead.id)}
                    className="px-3 py-2 rounded-xl text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50"
                  >
                    Prepare for {previewLead.name.split(' ')[0]}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handlePrepare(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Prepare Batch (up to {batchSize})
                </button>
              </div>
            </div>
          </div>

          {/* Preview Panel */}
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Personalized Preview
                </span>
                <select
                  value={previewLeadId}
                  onChange={(e) => setPreviewLeadId(e.target.value)}
                  className="text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1 bg-white dark:bg-slate-900 dark:text-slate-100 max-w-[200px]"
                >
                  {eligibleLeads.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.company || 'No company'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-4 text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed min-h-[110px]">
                {previewText}
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span>{previewText.length} characters</span>
              <span>Prepared drafts always require your approval before sending.</span>
            </div>
          </div>
        </div>
      </div>

      {/* Progress Bar & Queue Controls */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex-1">
            <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
              <span className="text-slate-700 dark:text-slate-200">
                Campaign Queue Progress: {counts.sent} sent / {counts.total} prepared ({counts.failed} failed)
              </span>
              <span className="text-indigo-600 dark:text-indigo-400">{progressPct}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-indigo-600 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
            {(sendingProgress || liveSendProgress) && (
              <p className="text-xs text-indigo-600 font-semibold mt-1">
                {(liveSendProgress || sendingProgress).note
                  ? (liveSendProgress || sendingProgress).note
                  : `Sending batch: ${(liveSendProgress || sendingProgress).done}/${
                      (liveSendProgress || sendingProgress).total
                    } (safe anti-block pacing)...`}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {filteredMessages.some((m) => m.channel === 'whatsapp' && m.delivery_status !== 'sent') && (
              <button
                type="button"
                disabled={checkingDeliv}
                onClick={handleCheckQueuedDeliverability}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingDeliv ? 'animate-spin' : ''}`} />
                {checkingDeliv ? 'Checking...' : 'Check Deliverability'}
              </button>
            )}

            {draftIdsAll.length > 0 && selectedMsgIds.length === 0 && (
              <button
                type="button"
                onClick={() => handleApprove(draftIdsAll)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Approve All Drafts ({draftIdsAll.length})
              </button>
            )}

            {approvedReadyIdsAll.length > 0 && selectedMsgIds.length === 0 && (
              <button
                type="button"
                onClick={() => handleExecuteSend(approvedReadyIdsAll, false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
              >
                <Send className="w-3.5 h-3.5" />
                Send All Approved ({approvedReadyIdsAll.length})
              </button>
            )}

            {selectedMsgIds.length > 0 && (
              <>
                {selectedDraftIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleApprove(selectedDraftIds)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    Approve Selected ({selectedDraftIds.length})
                  </button>
                )}
                {selectedApprovedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExecuteSend(selectedApprovedIds, false)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send Selected Approved ({selectedApprovedIds.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleReject(selectedMsgIds)}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-rose-300 text-rose-700 hover:bg-rose-50"
                >
                  Discard ({selectedMsgIds.length})
                </button>
              </>
            )}
          </div>
        </div>

        {/* Campaign Queue Progress */}
        {counts.total > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
              <span>Campaign Queue Progress</span>
              <span>
                {counts.sent} sent / {counts.total} total (
                {Math.round((counts.sent / Math.max(1, counts.total)) * 100)}%)
              </span>
            </div>
            <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full transition-all duration-500"
                style={{ width: `${(counts.sent / Math.max(1, counts.total)) * 100}%` }}
              />
              <div
                className="bg-indigo-500 h-full transition-all duration-500"
                style={{ width: `${(counts.approved / Math.max(1, counts.total)) * 100}%` }}
              />
              <div
                className="bg-amber-400 h-full transition-all duration-500"
                style={{ width: `${(counts.drafts / Math.max(1, counts.total)) * 100}%` }}
              />
              <div
                className="bg-rose-500 h-full transition-all duration-500"
                style={{ width: `${(counts.failed / Math.max(1, counts.total)) * 100}%` }}
              />
            </div>
          </div>
        )}

        {/* Queue Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap gap-1.5">
            {[
              ['all', `All (${counts.total})`],
              ['draft', `Pending Approval (${counts.drafts})`],
              ['approved', `Approved (${counts.approved})`],
              ['sent', `Sent (${counts.sent})`],
              ['failed', `Failed (${counts.failed})`],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setQueueFilter(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                  queueFilter === id
                    ? 'bg-slate-900 dark:bg-indigo-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-1.5 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100"
          >
            <option value="all">All Channels</option>
            <option value="whatsapp">WhatsApp Only</option>
            <option value="linkedin">LinkedIn Only</option>
          </select>
        </div>

        {/* Messages List */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          {filteredMessages.length > 0 && (
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  disabled={selectableVisibleIds.length === 0}
                  onChange={toggleSelectAllVisible}
                  className="rounded text-indigo-600"
                />
                Select All ({selectableVisibleIds.length} actionable in view)
              </label>

              {selectedMsgIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedMsgIds([])}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Clear selection ({selectedMsgIds.length})
                </button>
              )}
            </div>
          )}

          {filteredMessages.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No messages in this view. Prepare a batch above to review and approve personalized messages.
            </div>
          ) : (
            filteredMessages.map((msg) => {
              const waUrl =
                msg.channel === 'whatsapp' && msg.whatsapp_normalized
                  ? `https://wa.me/${msg.whatsapp_normalized}?text=${encodeURIComponent(msg.body)}`
                  : null;
              return (
                <div
                  key={msg.id}
                  className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/70"
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={selectedMsgIds.includes(msg.id)}
                      onChange={() => toggleSelectMsg(msg.id)}
                      className="mt-1 rounded text-indigo-600"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                            msg.channel === 'whatsapp'
                              ? 'bg-emerald-100 text-emerald-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {msg.channel}
                        </span>
                        <span className="font-bold text-sm text-slate-900">{msg.lead_name}</span>
                        <span className="text-xs text-slate-500">
                          {msg.lead_company || 'No company'}
                        </span>

                        {msg.channel === 'whatsapp' && (
                          <span
                            title={msg.whatsapp_deliverability_note || ''}
                            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              msg.whatsapp_deliverability === 'Deliverable'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : msg.whatsapp_deliverability === 'Undeliverable'
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {msg.whatsapp_deliverability === 'Undeliverable' && (
                              <AlertTriangle className="w-3 h-3" />
                            )}
                            {msg.whatsapp_deliverability || 'Not Checked'}
                          </span>
                        )}

                        {msg.approval_status === 'approved' ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                            Approved ✓
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            Awaiting Approval
                          </span>
                        )}

                        {msg.delivery_status === 'sent' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" /> Sent
                          </span>
                        )}
                        {msg.delivery_status === 'failed' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                            <XCircle className="w-3 h-3" /> Failed
                          </span>
                        )}
                        {msg.delivery_status === 'pending' && msg.scheduled_at && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 text-violet-800">
                            <Calendar className="w-3 h-3" />
                            Scheduled:{' '}
                            {new Date(msg.scheduled_at).toLocaleString([], {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        )}
                        {msg.delivery_status === 'pending' && !msg.scheduled_at && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            <Clock className="w-3 h-3" /> Pending
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-700 dark:text-slate-200 mt-1.5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 rounded-lg p-2.5 whitespace-pre-wrap">
                        {msg.body}
                      </p>

                      {msg.error_message && (
                        <p className="text-xs text-rose-600 font-medium mt-1">
                          Error: {msg.error_message}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {msg.delivery_status !== 'sent' && (
                      <button
                        type="button"
                        onClick={() => setEditingMsg({ ...msg })}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100"
                        title="Edit personalized message"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {msg.approval_status === 'draft' && msg.delivery_status !== 'sent' && (
                      <button
                        type="button"
                        onClick={() => handleApprove([msg.id])}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                      >
                        Approve
                      </button>
                    )}

                    {msg.approval_status === 'approved' && msg.delivery_status !== 'sent' && (
                      <>
                        {msg.channel === 'whatsapp' ? (
                          waStatus?.connected ? (
                            <button
                              type="button"
                              onClick={() => handleExecuteSend([msg.id], false)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                            >
                              <Send className="w-3.5 h-3.5" />
                              Send via WhatsApp
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenQuickConnect('whatsapp')}
                                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                              >
                                Pair QR to Send
                              </button>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Direct Chat
                              </a>
                            </>
                          )
                        ) : (
                          <>
                            <a
                              href={msg.linkedin_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              Open LinkedIn
                            </a>
                            <button
                              type="button"
                              onClick={() => handleMarkStatus(msg.id, 'sent')}
                              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                            >
                              Confirm Sent
                            </button>
                          </>
                        )}
                      </>
                    )}

                    {msg.delivery_status !== 'sent' && (
                      <button
                        type="button"
                        onClick={() => handleReject([msg.id])}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Discard"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Activity Logs */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 shadow-xs">
        <div className="flex items-center gap-2 mb-3">
          <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Activity Logs</h2>
        </div>
        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {activity.map((log) => (
            <div key={log.id} className="py-2.5 flex items-start justify-between gap-4 text-xs">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200">{log.action}</span>
                {log.details && <p className="text-slate-500 dark:text-slate-400 mt-0.5">{log.details}</p>}
              </div>
              <span className="text-slate-400 shrink-0">
                {new Date(log.created_at + 'Z').toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Inline Edit Message Modal */}
      {editingMsg && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEdit}
            className="rk-modal-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
          >
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Edit Message for {editingMsg.lead_name}
            </h3>
            <textarea
              rows={5}
              required
              value={editingMsg.body}
              onChange={(e) => setEditingMsg({ ...editingMsg, body: e.target.value })}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-xl p-3"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingMsg(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white"
              >
                Save Changes
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
