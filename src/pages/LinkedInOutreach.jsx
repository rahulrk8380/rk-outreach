import React, { useState, useMemo } from 'react';
import {
  Linkedin,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
  Send,
  Search,
  UserPlus,
  MessageSquare,
  CheckSquare,
  Square,
  CheckCheck,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import LinkedInCampaignRunner from '../components/LinkedInCampaignRunner';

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

const DEFAULT_TEMPLATES = {
  connection_note:
    'Hi {{first_name}}, I noticed your role as {{designation}} at {{company}} and would love to connect on LinkedIn!',
  direct_message:
    'Hi {{first_name}}, thanks for connecting! Wanted to share how RK OUTREACH helps teams at {{company}} streamline qualified B2B conversations.',
  follow:
    'Hi {{first_name}}, following your updates at {{company}} — looking forward to staying connected here.',
};

const LINKEDIN_STATUSES = [
  'Not Started',
  'Pending',
  'Approved',
  'Connection Prepared',
  'Followed',
  'Sent',
  'Accepted',
  'Replied',
  'Failed',
];

export default function LinkedInOutreach({
  leads,
  settings,
  onRefresh,
  onToast,
  onNavigate,
  onOpenQuickConnect,
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [workflowType, setWorkflowType] = useState('connection_note');
  const [templates, setTemplates] = useState(DEFAULT_TEMPLATES);
  const [selectedIds, setSelectedIds] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [viewMode, setViewMode] = useState('campaign');

  const template = templates[workflowType] || '';
  const setTemplate = (valOrUpdater) => {
    setTemplates((prev) => ({
      ...prev,
      [workflowType]:
        typeof valOrUpdater === 'function' ? valOrUpdater(prev[workflowType]) : valOrUpdater,
    }));
  };

  const linkedinLeads = useMemo(() => {
    return leads.filter((l) => {
      if (!l.linkedin_normalized) return false;
      if (statusFilter !== 'all' && l.linkedin_status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          (l.name || '').toLowerCase().includes(q) ||
          (l.company || '').toLowerCase().includes(q) ||
          (l.designation || '').toLowerCase().includes(q) ||
          (l.linkedin_url || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [leads, search, statusFilter]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allVisibleSelected =
    linkedinLeads.length > 0 && linkedinLeads.every((l) => selectedSet.has(l.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(linkedinLeads.map((l) => l.id));
    }
  };

  const toggleOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const previewSample = linkedinLeads[0] || {
    name: 'Priya Sharma',
    first_name: 'Priya',
    company: 'FinStack Solutions',
    designation: 'VP Growth',
  };
  const previewText = personalize(template, previewSample);
  const overConnectionLimit = workflowType === 'connection_note' && previewText.length > 300;

  const handleCopy = async (lead) => {
    const text = personalize(template, lead);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(lead.id);
      setTimeout(() => setCopiedId(null), 2000);
      onToast(`Copied personalized message for ${lead.name}.`, 'success');
    } catch {
      onToast('Clipboard access denied by browser.', 'error');
    }
  };

  const handleUpdateStatus = async (lead, nextStatus) => {
    try {
      await api.updateLead(lead.id, { linkedin_status: nextStatus });
      onToast(`Updated ${lead.name} LinkedIn status to "${nextStatus}".`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleBulkStatus = async (nextStatus) => {
    if (!selectedIds.length) return;
    setBusy(true);
    try {
      for (const id of selectedIds) {
        await api.updateLead(id, { linkedin_status: nextStatus });
      }
      onToast(`Marked ${selectedIds.length} lead(s) as "${nextStatus}".`, 'success');
      setSelectedIds([]);
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePrepareBatch = async (leadIds = []) => {
    setBusy(true);
    try {
      const res = await api.prepareMessages({
        channel: 'linkedin',
        workflowType,
        templateBody: template,
        leadIds,
        useBatchLimit: true,
      });
      onToast(
        `Prepared ${res.preparedCount} LinkedIn message(s) in approval queue.`,
        'success'
      );
      setSelectedIds([]);
      await onRefresh();
      onNavigate('messages');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            LinkedIn Outreach
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Prepare personalized connection requests and follow-ups with OAuth &amp; user-approved workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenQuickConnect('linkedin')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition ${
              settings?.linkedin_connected
                ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-200 hover:bg-sky-100'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {settings?.linkedin_connected && settings?.linkedin_profile_picture ? (
              <img
                src={settings.linkedin_profile_picture}
                alt={settings.linkedin_profile_name || 'LinkedIn'}
                className="w-5 h-5 rounded-full object-cover"
              />
            ) : (
              <Linkedin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            )}
            {settings?.linkedin_connected
              ? `Connected: ${settings?.linkedin_profile_name || settings?.linkedin_profile_email}`
              : 'Connect LinkedIn'}
          </button>

          <button
            type="button"
            disabled={busy || linkedinLeads.length === 0}
            onClick={() => handlePrepareBatch(selectedIds)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-sky-600 to-blue-600 text-white hover:brightness-110 disabled:opacity-50 shadow-xs transition"
          >
            <Send className="w-4 h-4" />
            {selectedIds.length > 0
              ? `Prepare ${selectedIds.length} Selected for Approval`
              : `Prepare Next ${settings?.batch_size || 25} for Approval`}
          </button>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => setViewMode('campaign')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              viewMode === 'campaign'
                ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Campaign Dashboard &amp; Excel Flow
          </button>
          <button
            type="button"
            onClick={() => setViewMode('directory')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition ${
              viewMode === 'directory'
                ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Linkedin className="w-3.5 h-3.5" />
            Lead Directory ({linkedinLeads.length})
          </button>
        </div>
      </div>

      {/* Compliance Notice */}
      <div className="bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/70 rounded-2xl p-4 flex items-start gap-3">
        <ShieldCheck className="w-5 h-5 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
        <div className="text-xs text-sky-900 dark:text-sky-200 leading-relaxed">
          <span className="font-bold">Authorized &amp; User-Approved Workflow:</span> RK OUTREACH
          validates LinkedIn URLs, removes duplicates, prepares personalized connection invitations,
          and advances sequentially once you confirm each invite on LinkedIn—no bots or prohibited
          scraping.
        </div>
      </div>

      {viewMode === 'campaign' ? (
        <LinkedInCampaignRunner
          leads={leads}
          onRefreshLeads={onRefresh}
          onToast={onToast}
        />
      ) : (
        <>

      {/* Template Mode Switcher + Live Preview */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 grid lg:grid-cols-2 gap-5 shadow-xs">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              LinkedIn Template Type
            </label>
            <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
              {[
                ['connection_note', 'Connection Note'],
                ['direct_message', 'Follow-up'],
                ['follow', 'Follow + Note'],
              ].map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setWorkflowType(k)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    workflowType === k
                      ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <textarea
            rows={4}
            value={template}
            onChange={(e) => setTemplate(e.target.value)}
            className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-xl p-3 focus:outline-none focus:ring-2 focus:ring-sky-500"
            placeholder="Write your LinkedIn message using {{first_name}}, {{name}}, {{company}}, {{designation}}..."
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5">
              {['{{first_name}}', '{{name}}', '{{company}}', '{{designation}}'].map((tok) => (
                <button
                  key={tok}
                  type="button"
                  onClick={() => setTemplate((t) => `${t} ${tok}`.trim())}
                  className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 dark:hover:bg-sky-950/60 text-slate-700 dark:text-slate-200 hover:text-sky-700 dark:hover:text-sky-300 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700"
                >
                  + {tok}
                </button>
              ))}
            </div>
            <span
              className={`text-xs font-semibold ${
                overConnectionLimit ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              {previewText.length} chars {workflowType === 'connection_note' ? '/ 300 max' : ''}
            </span>
          </div>
        </div>

        <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              Live Personalization Preview ({previewSample.name})
            </p>
            <p className="text-sm text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed bg-white dark:bg-slate-900 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700">
              {previewText}
            </p>
          </div>
          {overConnectionLimit && (
            <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-2">
              Note exceeds LinkedIn&apos;s 300-character connection invitation limit.
            </p>
          )}
        </div>
      </div>

      {/* Filter & Bulk Selection Bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by name, company, designation..."
              className="w-full pl-10 pr-4 py-2 text-sm bg-white dark:bg-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-sky-500"
            />
          </div>

          <button
            type="button"
            onClick={toggleSelectAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {allVisibleSelected ? (
              <CheckSquare className="w-4 h-4 text-sky-600" />
            ) : (
              <Square className="w-4 h-4 text-slate-400" />
            )}
            {allVisibleSelected ? 'Deselect All' : `Select All (${linkedinLeads.length})`}
          </button>

          {selectedIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleBulkStatus('Approved')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                Approve Selected ({selectedIds.length})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleBulkStatus('Sent')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Mark Sent
              </button>
            </div>
          )}
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="text-xs font-semibold bg-white dark:bg-slate-900 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-xl px-3.5 py-2.5"
        >
          <option value="all">All LinkedIn Statuses ({linkedinLeads.length})</option>
          {LINKEDIN_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* Lead Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {linkedinLeads.length === 0 ? (
          <div className="md:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-slate-500 dark:text-slate-400 text-sm">
            No leads with LinkedIn profile URLs match your filter.
          </div>
        ) : (
          linkedinLeads.map((lead) => {
            const personalized = personalize(template, lead);
            const checked = selectedSet.has(lead.id);
            return (
              <div
                key={lead.id}
                className={`bg-white dark:bg-slate-900 rounded-2xl border p-5 flex flex-col justify-between gap-4 transition ${
                  checked
                    ? 'border-sky-500 ring-1 ring-sky-500/40'
                    : 'border-slate-200 dark:border-slate-800 hover:border-sky-300 dark:hover:border-sky-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleOne(lead.id)}
                        aria-label={`Select ${lead.name}`}
                        className="mt-1 rounded text-sky-600"
                      />
                      <div>
                        <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
                          <Linkedin className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                          {lead.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {lead.designation ? `${lead.designation} • ` : ''}
                          {lead.company || 'No company'}
                        </p>
                      </div>
                    </div>
                    <select
                      value={lead.linkedin_status}
                      onChange={(e) => handleUpdateStatus(lead, e.target.value)}
                      className="text-[11px] font-semibold border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
                    >
                      {LINKEDIN_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-xl p-3 mt-3 border border-slate-100 dark:border-slate-800 line-clamp-3">
                    {personalized}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <a
                    href={lead.linkedin_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open Profile
                  </a>

                  <button
                    type="button"
                    onClick={() => handleCopy(lead)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                  >
                    {copiedId === lead.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        Copy Note
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handlePrepareBatch([lead.id])}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Queue
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      handleUpdateStatus(
                        lead,
                        workflowType === 'follow' ? 'Followed' : 'Sent'
                      )
                    }
                    className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    Mark Done
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
        </>
      )}
    </div>
  );
}
