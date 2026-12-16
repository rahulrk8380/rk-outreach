import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Upload,
  Play,
  Pause,
  Square,
  Download,
  ExternalLink,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  Users,
  Send,
  UserCheck,
  Plus,
  Trash2,
  FileSpreadsheet,
  Sparkles,
  Loader2,
  Search,
} from 'lucide-react';
import { api } from '../api';

function previewRender(tpl, row) {
  const full = String(row?.prospect_name || row?.name || '').trim();
  const first = full ? full.split(/\s+/)[0] : 'there';
  const company = String(row?.company || '').trim() || 'your team';
  const role = String(row?.job_title || row?.designation || '').trim() || 'leader';
  return String(tpl || '')
    .replace(/\{\{\s*name\s*\}\}/gi, full || 'there')
    .replace(/\{\{\s*first_name\s*\}\}/gi, first)
    .replace(/\{\{\s*company\s*\}\}/gi, company)
    .replace(/\{\{\s*job_title\s*\}\}/gi, role)
    .replace(/\{\{\s*designation\s*\}\}/gi, role);
}

const ITEM_BADGE_CLASS = {
  Pending: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  Processing: 'bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-200 ring-1 ring-sky-400',
  Sent: 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300',
  'Already connected': 'bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300',
  'Pending on LinkedIn': 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300',
  'Connect unavailable': 'bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-300',
  Failed: 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300',
  'Invalid URL': 'bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300',
  'Duplicate URL': 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300',
};

export default function LinkedInCampaignRunner({ leads = [], onRefreshLeads, onToast }) {
  const fileRef = useRef(null);
  const [campaigns, setCampaigns] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [activeCampaign, setActiveCampaign] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Builder state
  const [showBuilder, setShowBuilder] = useState(false);
  const [uploadPreview, setUploadPreview] = useState(null);
  const [campaignName, setCampaignName] = useState(
    `LinkedIn Outreach ${new Date().toISOString().slice(0, 10)}`
  );
  const [templateBody, setTemplateBody] = useState(
    'Hi {{first_name}}, I saw your work as {{job_title}} at {{company}} and would love to connect here on LinkedIn!'
  );
  const [saveToLeads, setSaveToLeads] = useState(true);

  // Active item & list filter state
  const [copiedNote, setCopiedNote] = useState(false);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');

  const loadCampaignList = async (selectId = null) => {
    try {
      const res = await api.getLinkedInCampaigns();
      const list = res.campaigns || [];
      setCampaigns(list);
      const targetId = selectId || (activeId && list.some((c) => c.id === activeId) ? activeId : list[0]?.id);
      if (targetId) {
        setActiveId(targetId);
        const detail = await api.getLinkedInCampaign(targetId);
        setActiveCampaign(detail.campaign);
        setItems(detail.items || []);
      } else {
        setActiveId(null);
        setActiveCampaign(null);
        setItems([]);
        setShowBuilder(true);
      }
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCampaignList();
  }, []);

  const handleSelectCampaign = async (id) => {
    setActiveId(id);
    try {
      const detail = await api.getLinkedInCampaign(id);
      setActiveCampaign(detail.campaign);
      setItems(detail.items || []);
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleUploadFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setBusy(true);
    try {
      const res = await api.previewLinkedInCampaignUpload(file);
      setUploadPreview(res);
      setShowBuilder(true);
      setCampaignName(`${file.name.replace(/\.[^.]+$/, '')} Campaign`);
      onToast(
        `Validated ${res.totalRows} rows: ${res.eligibleCount} eligible, ${res.duplicateCount} duplicate(s), ${res.invalidCount} invalid URL(s).`,
        res.eligibleCount > 0 ? 'success' : 'error'
      );
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUseExistingLeads = () => {
    const liLeads = leads.filter((l) => l.linkedin_url || l.linkedin_normalized);
    if (!liLeads.length) {
      onToast('No leads with LinkedIn profile URLs in your Lead Database.', 'error');
      return;
    }
    setUploadPreview({
      fileName: 'Lead Database Import',
      totalRows: liLeads.length,
      eligibleCount: liLeads.length,
      invalidCount: 0,
      duplicateCount: 0,
      prospects: liLeads.map((l) => ({
        lead_id: l.id,
        prospect_name: l.name,
        company: l.company,
        job_title: l.designation || '',
        linkedin_url: l.linkedin_url,
        status: 'Pending',
      })),
    });
    setShowBuilder(true);
    setCampaignName(`Database LinkedIn Batch (${liLeads.length})`);
  };

  const handleCreateCampaign = async (e) => {
    e.preventDefault();
    if (!uploadPreview?.prospects?.length) {
      onToast('Upload an Excel/CSV file or import existing leads first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.createLinkedInCampaign({
        name: campaignName,
        templateBody,
        prospects: uploadPreview.prospects,
        saveToLeads,
      });
      setUploadPreview(null);
      setShowBuilder(false);
      onToast(
        `Campaign "${res.campaign.name}" created (${res.campaign.eligible_count} eligible prospects).`,
        'success'
      );
      await loadCampaignList(res.campaign.id);
      if (onRefreshLeads) await onRefreshLeads();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleControl = async (action) => {
    if (!activeCampaign) return;
    setBusy(true);
    try {
      const res = await api.controlLinkedInCampaign(activeCampaign.id, action);
      setActiveCampaign(res.campaign);
      setItems(res.items || []);
      await loadCampaignList(activeCampaign.id);
      const actionLabels = { start: 'started', pause: 'paused', resume: 'resumed', stop: 'stopped' };
      onToast(`Campaign ${actionLabels[action] || action}.`, 'info');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleResolveItem = async (itemId, status, note = '') => {
    if (!activeCampaign) return;
    setBusy(true);
    setCopiedNote(false);
    try {
      const res = await api.resolveLinkedInCampaignItem(activeCampaign.id, itemId, { status, note });
      setActiveCampaign(res.campaign);
      setItems(res.items || []);
      setCampaigns((prev) => prev.map((c) => (c.id === res.campaign.id ? res.campaign : c)));
      if (onRefreshLeads) await onRefreshLeads();
      onToast(`Marked "${status}" and moved to next eligible profile.`, 'success');
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = async () => {
    if (!activeCampaign) return;
    try {
      const blob = await api.exportLinkedInCampaignExcel(activeCampaign.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `rk-outreach-linkedin-campaign-${activeCampaign.id}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('Downloaded LinkedIn Campaign Excel Report (.xlsx).', 'success');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleDeleteCampaign = async () => {
    if (!activeCampaign) return;
    setBusy(true);
    try {
      await api.deleteLinkedInCampaign(activeCampaign.id);
      onToast('Campaign deleted.', 'info');
      await loadCampaignList(null);
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const processingItem = useMemo(
    () => items.find((i) => i.status === 'Processing') || null,
    [items]
  );

  const handleCopyAndOpen = async (item) => {
    if (item.personalized_note) {
      try {
        await navigator.clipboard.writeText(item.personalized_note);
        setCopiedNote(true);
        setTimeout(() => setCopiedNote(false), 3000);
      } catch {}
    }
    window.open(item.linkedin_url, '_blank', 'noopener,noreferrer');
    onToast('Invitation note copied! Connect on LinkedIn tab, then confirm status below.', 'info');
  };

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (statusFilter !== 'all' && it.status !== statusFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          it.prospect_name.toLowerCase().includes(q) ||
          it.company.toLowerCase().includes(q) ||
          it.job_title.toLowerCase().includes(q) ||
          it.linkedin_url.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, statusFilter, search]);

  const previewSamples = useMemo(() => {
    if (!uploadPreview?.prospects) return [];
    return uploadPreview.prospects.filter((p) => p.status === 'Pending').slice(0, 3);
  }, [uploadPreview]);

  const stats = activeCampaign?.stats || {
    total: 0,
    processed: 0,
    sent: 0,
    pending: 0,
    processing: 0,
    alreadyConnected: 0,
    failedSkipped: 0,
  };
  const progressPct = stats.total > 0 ? Math.round((stats.processed / stats.total) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleUploadFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:brightness-110 shadow-xs transition"
          >
            <Upload className="w-3.5 h-3.5" />
            Upload Excel / CSV Prospects
          </button>

          <button
            type="button"
            onClick={handleUseExistingLeads}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <Users className="w-3.5 h-3.5 text-sky-600" />
            Load from Lead Database
          </button>

          {campaigns.length > 0 && (
            <button
              type="button"
              onClick={() => setShowBuilder((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
            >
              <Plus className="w-3.5 h-3.5" />
              {showBuilder ? 'Hide Campaign Builder' : 'New Campaign'}
            </button>
          )}
        </div>

        {campaigns.length > 0 && (
          <div className="flex items-center gap-2">
            <select
              value={activeId || ''}
              onChange={(e) => handleSelectCampaign(Number(e.target.value))}
              className="text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 max-w-[240px]"
            >
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.stats?.sent || 0}/{c.stats?.total || 0} sent)
                </option>
              ))}
            </select>
            {activeCampaign && (
              <button
                type="button"
                disabled={busy}
                onClick={handleDeleteCampaign}
                title="Delete campaign"
                className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600 hover:border-rose-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Step 1-3: Upload Validation & Campaign Configuration */}
      {showBuilder && (
        <form
          onSubmit={handleCreateCampaign}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-sky-600" />
                Configure LinkedIn Connection Campaign
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Upload .xlsx or .csv with Prospect Name, Company Name, Job Title &amp; LinkedIn URL (email not required).
              </p>
            </div>
            {uploadPreview && (
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <span className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                  Total: {uploadPreview.totalRows}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                  Eligible: {uploadPreview.eligibleCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
                  Duplicates Removed: {uploadPreview.duplicateCount}
                </span>
                <span className="px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300">
                  Invalid URLs: {uploadPreview.invalidCount}
                </span>
              </div>
            )}
          </div>

          {!uploadPreview ? (
            <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-8 text-center space-y-3 bg-slate-50/50 dark:bg-slate-800/30">
              <Upload className="w-8 h-8 text-indigo-500 mx-auto" />
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Upload an Excel (.xlsx / .xls) or CSV file to start validating LinkedIn URLs
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Automatically checks LinkedIn profile URLs, removes duplicate URLs, and prepares personalized notes.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                >
                  Choose Spreadsheet File
                </button>
                <button
                  type="button"
                  onClick={handleUseExistingLeads}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200"
                >
                  Use Existing Lead Database
                </button>
              </div>
            </div>
          ) : (
            <div className="grid lg:grid-cols-2 gap-5">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Campaign Name
                  </label>
                  <input
                    type="text"
                    required
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Connection Message Template (≤300 chars)
                  </label>
                  <textarea
                    rows={4}
                    required
                    value={templateBody}
                    onChange={(e) => setTemplateBody(e.target.value)}
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl p-3"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {['{{first_name}}', '{{name}}', '{{company}}', '{{job_title}}'].map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => setTemplateBody((t) => `${t} ${tok}`.trim())}
                        className="text-[11px] font-mono bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                      >
                        + {tok}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={saveToLeads}
                    onChange={(e) => setSaveToLeads(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  Also sync eligible prospects into Lead Database
                </label>

                <button
                  type="submit"
                  disabled={busy || uploadPreview.eligibleCount === 0}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-sky-600 to-indigo-600 text-white hover:brightness-110 disabled:opacity-50"
                >
                  <Sparkles className="w-4 h-4" />
                  Create Campaign ({uploadPreview.eligibleCount} Eligible)
                </button>
              </div>

              {/* Invitation Notes Review */}
              <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Review Personalized Invitation Notes
                </p>
                {previewSamples.length === 0 ? (
                  <p className="text-xs text-rose-600">No eligible LinkedIn profile URLs detected.</p>
                ) : (
                  <div className="space-y-2.5">
                    {previewSamples.map((p, idx) => {
                      const txt = previewRender(templateBody, p);
                      return (
                        <div
                          key={idx}
                          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl p-3 text-xs space-y-1"
                        >
                          <div className="flex justify-between font-bold text-slate-900 dark:text-white">
                            <span>{p.prospect_name}</span>
                            <span className={txt.length > 300 ? 'text-rose-600' : 'text-slate-400'}>
                              {txt.length}/300
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            {p.job_title ? `${p.job_title} • ` : ''}
                            {p.company || 'No company'}
                          </p>
                          <p className="text-slate-700 dark:text-slate-300 pt-1">{txt}</p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </form>
      )}

      {/* LinkedIn Campaign Dashboard */}
      {loading ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500">
          Loading LinkedIn campaigns...
        </div>
      ) : activeCampaign ? (
        <div className="space-y-5">
          {/* 4 Campaign KPIs matching Dashboard Design */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Total prospects',
                value: stats.total,
                sub: `${stats.pending + stats.processing} remaining`,
                icon: Users,
                cls: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 dark:text-indigo-300',
              },
              {
                label: 'Processed',
                value: stats.processed,
                sub: `${progressPct}% complete`,
                icon: Clock,
                cls: 'text-sky-600 bg-sky-50 dark:bg-sky-950/60 dark:text-sky-300',
              },
              {
                label: 'Invitations sent',
                value: stats.sent,
                sub: `${stats.alreadyConnected} already connected`,
                icon: Send,
                cls: 'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/60 dark:text-emerald-300',
              },
              {
                label: 'Failed / Skipped',
                value: stats.failedSkipped,
                sub: 'Invalid, duplicate, or failed',
                icon: AlertTriangle,
                cls: 'text-rose-600 bg-rose-50 dark:bg-rose-950/60 dark:text-rose-300',
              },
            ].map((k) => {
              const Icon = k.icon;
              return (
                <div
                  key={k.label}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        {k.label}
                      </p>
                      <p className="text-2xl font-extrabold text-slate-900 dark:text-white mt-1">
                        {k.value}
                      </p>
                    </div>
                    <div className={`p-2 rounded-xl ${k.cls}`}>
                      <Icon className="w-4 h-4" />
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2">{k.sub}</p>
                </div>
              );
            })}
          </div>

          {/* Controls & Progress */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-xs">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">
                    {activeCampaign.name}
                  </h2>
                  <span className="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300">
                    {activeCampaign.status}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Process profiles sequentially: open profile, verify Connect / Already Connected / Pending, and confirm before moving to next.
                </p>
              </div>

              {/* Start / Pause / Resume / Stop / Export Controls */}
              <div className="flex flex-wrap items-center gap-2">
                {(activeCampaign.status === 'draft' || activeCampaign.status === 'stopped') && (
                  <button
                    type="button"
                    disabled={busy || stats.pending === 0}
                    onClick={() => handleControl('start')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Start Campaign
                  </button>
                )}
                {activeCampaign.status === 'running' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleControl('pause')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-white hover:bg-amber-600"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    Pause
                  </button>
                )}
                {activeCampaign.status === 'paused' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleControl('resume')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Resume
                  </button>
                )}
                {(activeCampaign.status === 'running' || activeCampaign.status === 'paused') && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleControl('stop')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Stop
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleExportReport}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400 dark:text-white" />
                  Export Excel Report
                </button>
              </div>
            </div>

            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-indigo-600 rounded-full transition-all duration-500"
                style={{ width: `${progressPct}%` }}
              />
            </div>

            {/* Active Processing Profile Panel */}
            {activeCampaign.status === 'running' && processingItem && (
              <div className="bg-sky-50/70 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Processing Active Prospect
                    </span>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white mt-0.5">
                      {processingItem.prospect_name}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300">
                      {processingItem.job_title ? `${processingItem.job_title} • ` : ''}
                      {processingItem.company || 'No company'}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopyAndOpen(processingItem)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-[#0A66C2] text-white hover:bg-[#004182] shadow-sm transition"
                  >
                    {copiedNote ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <ExternalLink className="w-3.5 h-3.5" />
                    {copiedNote ? 'Copied! Opened Profile' : 'Copy Note & Open LinkedIn Profile'}
                  </button>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-sky-200 dark:border-slate-700 rounded-xl p-3.5 text-xs text-slate-800 dark:text-slate-200 space-y-1">
                  <p className="font-bold uppercase tracking-wider text-[10px] text-slate-400">
                    Prepared Personalized Invitation Note ({processingItem.personalized_note.length}/300)
                  </p>
                  <p className="text-sm leading-relaxed">{processingItem.personalized_note}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleResolveItem(processingItem.id, 'Sent')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Confirm Invitation Sent → Next
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleResolveItem(processingItem.id, 'Already connected')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    Already Connected
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleResolveItem(processingItem.id, 'Pending on LinkedIn')}
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                  >
                    Invitation Pending
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleResolveItem(processingItem.id, 'Connect unavailable', 'No Connect button shown')
                    }
                    className="px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50"
                  >
                    Follow Only / No Connect
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleResolveItem(processingItem.id, 'Failed', 'Skipped by user')}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 ml-auto"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    Mark Failed / Skip
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Prospect Status Table */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-xs">
            <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search prospects in campaign..."
                  className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100 rounded-xl"
                />
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 rounded-xl px-3 py-1.5"
              >
                <option value="all">All Statuses ({items.length})</option>
                {[
                  'Pending',
                  'Processing',
                  'Sent',
                  'Already connected',
                  'Pending on LinkedIn',
                  'Connect unavailable',
                  'Invalid URL',
                  'Duplicate URL',
                  'Failed',
                ].map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto max-h-[420px]">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4">Prospect</th>
                    <th className="py-2.5 px-3">Company &amp; Title</th>
                    <th className="py-2.5 px-3">Profile URL</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {filteredItems.map((it) => (
                    <tr
                      key={it.id}
                      className={
                        it.status === 'Processing'
                          ? 'bg-sky-50/70 dark:bg-sky-950/30'
                          : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                      }
                    >
                      <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-white">
                        {it.prospect_name}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {it.company || '—'}
                        {it.job_title ? ` • ${it.job_title}` : ''}
                      </td>
                      <td className="py-2.5 px-3 max-w-[200px] truncate">
                        {it.linkedin_url ? (
                          <a
                            href={it.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            {it.linkedin_url.replace(/^https?:\/\/(www\.)?/, '')}
                          </a>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          title={it.error_note || ''}
                          className={`inline-block text-[10px] font-bold px-2.5 py-0.5 rounded-full ${
                            ITEM_BADGE_CLASS[it.status] || ITEM_BADGE_CLASS.Pending
                          }`}
                        >
                          {it.status}
                        </span>
                        {it.error_note && (
                          <p className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[160px]">
                            {it.error_note}
                          </p>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {it.status === 'Pending' || it.status === 'Processing' ? (
                          <button
                            type="button"
                            onClick={() => handleCopyAndOpen(it)}
                            className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline"
                          >
                            Open Profile
                          </button>
                        ) : (
                          <span className="text-[10px] text-slate-400">
                            {it.processed_at ? new Date(`${it.processed_at}Z`).toLocaleTimeString() : 'Skipped'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
