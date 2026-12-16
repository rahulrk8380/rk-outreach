import React, { useState, useRef } from 'react';
import {
  Upload,
  Download,
  Search,
  Plus,
  Trash2,
  Edit3,
  CopyX,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
  X,
  Send,
  ArrowUpDown,
  Globe2,
} from 'lucide-react';
import { api } from '../api';

export default function LeadsPage({
  leads,
  filters,
  onChangeFilters,
  onRefresh,
  onToast,
  onNavigateWithLeads,
}) {
  const fileInputRef = useRef(null);
  const [selectedIds, setSelectedIds] = useState([]);
  const [uploadState, setUploadState] = useState(null);
  const [mapping, setMapping] = useState({});
  const [defaultOptIn, setDefaultOptIn] = useState(false);
  const [autoCheckWhatsApp, setAutoCheckWhatsApp] = useState(true);
  const [importing, setImporting] = useState(false);

  const [dupModal, setDupModal] = useState(null);
  const [editModal, setEditModal] = useState(null);

  const duplicateCount = leads.filter((l) => l.is_duplicate).length;

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedIds.length === leads.length) setSelectedIds([]);
    else setSelectedIds(leads.map((l) => l.id));
  };

  const handleFileSelected = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = await api.parseUpload(file);
      setUploadState(data);
      setMapping(data.detectedMapping || {});
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleConfirmImport = async () => {
    if (!uploadState) return;
    setImporting(true);
    try {
      const res = await api.importLeads({
        rows: uploadState.rows,
        mapping,
        defaultOptIn,
        autoCheckWhatsApp,
        fileName: uploadState.fileName,
      });
      setUploadState(null);
      const verifyMsg =
        res.checkedCount > 0
          ? ` WhatsApp check: ${res.deliverableCount} Deliverable (Ready), ${res.undeliverableCount} Undeliverable.`
          : '';
      onToast(
        `Imported ${res.imported} lead(s).${
          res.flaggedDuplicates > 0 ? ` ${res.flaggedDuplicates} duplicate(s) flagged.` : ''
        }${verifyMsg}`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setImporting(false);
    }
  };

  const openDuplicatesModal = async () => {
    try {
      const data = await api.getDuplicates();
      setDupModal(data);
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleAutoMergeDuplicates = async () => {
    try {
      const res = await api.resolveDuplicates({ mode: 'auto_merge' });
      setDupModal(null);
      onToast(
        `Merged ${res.mergedGroups} group(s) and removed ${res.removed} duplicate record(s).`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleDeleteDuplicateId = async (id) => {
    try {
      await api.resolveDuplicates({ mode: 'delete_ids', deleteIds: [id] });
      const data = await api.getDuplicates();
      setDupModal(data.groups.length ? data : null);
      onToast('Duplicate record removed.', 'success');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleSaveLead = async (e) => {
    e.preventDefault();
    try {
      if (editModal.id) {
        await api.updateLead(editModal.id, editModal);
        onToast('Lead updated.', 'success');
      } else {
        await api.createLead(editModal);
        onToast('Lead added.', 'success');
      }
      setEditModal(null);
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleDeleteLead = async (lead) => {
    try {
      await api.deleteLead(lead.id);
      setSelectedIds((prev) => prev.filter((id) => id !== lead.id));
      onToast(`Deleted "${lead.name}".`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleBulkDelete = async () => {
    if (!selectedIds.length) return;
    try {
      const res = await api.bulkDeleteLeads({ ids: selectedIds });
      setSelectedIds([]);
      onToast(`Deleted ${res.deleted} selected lead(s).`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const triggerBlobDownload = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleExport = async (format = 'xlsx') => {
    try {
      const blob = await api.exportLeadsExcel({ ...filters, format });
      const ext = format === 'csv' ? 'csv' : 'xlsx';
      triggerBlobDownload(blob, `rk-outreach-leads-${new Date().toISOString().slice(0, 10)}.${ext}`);
      onToast(`Exported filtered leads to ${ext.toUpperCase()}.`, 'success');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleDownloadSample = async () => {
    try {
      const blob = await api.downloadSampleTemplate();
      triggerBlobDownload(blob, 'rk-outreach-sample-template.xlsx');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const toggleSort = (col) => {
    const isSame = filters.sortBy === col;
    const nextDir = isSame && filters.sortDir === 'asc' ? 'desc' : 'asc';
    onChangeFilters({ ...filters, sortBy: col, sortDir: nextDir });
  };

  const openAddModal = () =>
    setEditModal({
      name: '',
      first_name: '',
      last_name: '',
      company: '',
      designation: '',
      email: '',
      whatsapp_number: '',
      linkedin_url: '',
      country: '',
      state: '',
      lead_source: 'Manual Entry',
      verification_status: 'Unverified',
      whatsapp_opt_in: false,
      notes: '',
    });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Lead Database
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Import spreadsheets, track decision makers, verify contacts, remove duplicates, and export to Excel or CSV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileSelected}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:brightness-110 shadow-xs transition"
          >
            <Upload className="w-4 h-4" />
            Upload Excel / CSV
          </button>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Plus className="w-4 h-4" />
            Add Lead
          </button>

          <button
            type="button"
            onClick={openDuplicatesModal}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold border transition ${
              duplicateCount > 0
                ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200 hover:bg-amber-100'
                : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <CopyX className="w-4 h-4" />
            Duplicates ({duplicateCount})
          </button>

          <button
            type="button"
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            Export Excel
          </button>

          <button
            type="button"
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            Export CSV
          </button>

          <button
            type="button"
            onClick={handleDownloadSample}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-white dark:hover:bg-slate-900 border border-transparent hover:border-slate-200 dark:hover:border-slate-800 transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Sample Template
          </button>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={filters.q || ''}
            onChange={(e) => onChangeFilters({ ...filters, q: e.target.value })}
            placeholder="Search name, designation, company, country, email, phone..."
            className="w-full pl-10 pr-4 py-2 text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filters.channel || 'all'}
            onChange={(e) => onChangeFilters({ ...filters, channel: e.target.value })}
            className="text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="all">All Channels</option>
            <option value="whatsapp">Has WhatsApp</option>
            <option value="linkedin">Has LinkedIn</option>
          </select>

          <select
            value={filters.verificationStatus || 'all'}
            onChange={(e) => onChangeFilters({ ...filters, verificationStatus: e.target.value })}
            className="text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="all">Verification: All</option>
            <option value="Verified">Verified</option>
            <option value="Unverified">Unverified</option>
            <option value="Bounced">Invalid / Bounced</option>
          </select>

          <select
            value={filters.whatsappStatus || 'all'}
            onChange={(e) => onChangeFilters({ ...filters, whatsappStatus: e.target.value })}
            className="text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="all">WhatsApp: Any Status</option>
            <option value="Not Started">Not Started</option>
            <option value="Pending">Pending</option>
            <option value="Sent">Sent</option>
            <option value="Failed">Failed</option>
          </select>

          <select
            value={`${filters.sortBy || 'id'}:${filters.sortDir || 'desc'}`}
            onChange={(e) => {
              const [sortBy, sortDir] = e.target.value.split(':');
              onChangeFilters({ ...filters, sortBy, sortDir });
            }}
            className="text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <option value="id:desc">Sort: Newest First</option>
            <option value="name:asc">Sort: Name (A–Z)</option>
            <option value="company:asc">Sort: Company (A–Z)</option>
            <option value="country:asc">Sort: Country (A–Z)</option>
            <option value="verification_status:desc">Sort: Verification</option>
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(filters.duplicatesOnly)}
              onChange={(e) =>
                onChangeFilters({ ...filters, duplicatesOnly: e.target.checked ? 'true' : '' })
              }
              className="rounded text-indigo-600"
            />
            Duplicates Only
          </label>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200">
            {selectedIds.length} lead(s) selected
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigateWithLeads('messages', selectedIds)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
            >
              <Send className="w-3.5 h-3.5" />
              Prepare Outreach Batch
            </button>
            <button
              type="button"
              onClick={handleBulkDelete}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Selected
            </button>
          </div>
        </div>
      )}

      {/* Leads Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 w-10">
                  <input
                    type="checkbox"
                    checked={leads.length > 0 && selectedIds.length === leads.length}
                    onChange={toggleSelectAll}
                    className="rounded text-indigo-600"
                  />
                </th>
                <th className="py-3 px-3">
                  <button type="button" onClick={() => toggleSort('name')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white">
                    Contact &amp; Decision Maker <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">
                  <button type="button" onClick={() => toggleSort('country')} className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white">
                    Location &amp; Source <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-3">WhatsApp</th>
                <th className="py-3 px-3">LinkedIn</th>
                <th className="py-3 px-3">Verification &amp; Outreach</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No leads match your filter. Upload an Excel/CSV file or add a lead to get started.
                  </td>
                </tr>
              ) : (
                leads.map((lead) => (
                  <tr
                    key={lead.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition ${
                      lead.is_duplicate ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''
                    }`}
                  >
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(lead.id)}
                        onChange={() => toggleSelect(lead.id)}
                        className="rounded text-indigo-600"
                      />
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">{lead.name}</span>
                        {lead.is_duplicate === 1 && (
                          <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800">
                            Duplicate
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {lead.designation ? `${lead.designation} • ` : ''}
                        <span className="font-medium">{lead.company || 'No company'}</span>
                      </p>
                      {lead.email && (
                        <p className="text-[11px] text-slate-400 truncate max-w-[220px]">{lead.email}</p>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-1">
                        <Globe2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span>
                          {[lead.state, lead.country].filter(Boolean).join(', ') || '—'}
                        </span>
                      </div>
                      <span className="inline-block mt-1 text-[10px] font-medium px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                        {lead.lead_source || 'Database'}
                      </span>
                    </td>
                    <td className="py-3 px-3">
                      {lead.whatsapp_number ? (
                        <div>
                          <span className="text-xs font-mono text-slate-800 dark:text-slate-200">
                            {lead.whatsapp_number}
                          </span>
                          <div className="mt-0.5 flex flex-wrap gap-1">
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                lead.whatsapp_deliverability === 'Deliverable'
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                                  : lead.whatsapp_deliverability === 'Undeliverable'
                                    ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {lead.whatsapp_deliverability || 'Not Checked'}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {lead.linkedin_url ? (
                        <a
                          href={lead.linkedin_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline max-w-[180px] truncate"
                        >
                          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{lead.linkedin_url.replace(/^https?:\/\/(www\.)?/, '')}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex flex-col gap-1">
                        <span
                          className={`inline-block w-fit text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            lead.verification_status === 'Verified' || lead.whatsapp_deliverability === 'Deliverable'
                              ? 'bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300'
                              : lead.verification_status === 'Bounced'
                                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {lead.verification_status === 'Verified' || lead.whatsapp_deliverability === 'Deliverable'
                            ? 'Verified'
                            : lead.verification_status || 'Unverified'}
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-400">
                          WA:{' '}
                          <strong
                            className={
                              lead.whatsapp_status === 'Sent'
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : lead.whatsapp_status === 'Failed'
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : lead.whatsapp_status === 'Pending'
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : ''
                            }
                          >
                            {lead.whatsapp_status}
                          </strong>{' '}
                          • LI:{' '}
                          <strong className="text-sky-600 dark:text-sky-400">
                            {lead.linkedin_status}
                          </strong>
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setEditModal({
                              ...lead,
                              first_name: lead.first_name || '',
                              last_name: lead.last_name || '',
                              designation: lead.designation || '',
                              country: lead.country || '',
                              state: lead.state || '',
                              lead_source: lead.lead_source || '',
                              verification_status: lead.verification_status || 'Unverified',
                              whatsapp_opt_in: Boolean(lead.whatsapp_opt_in),
                            })
                          }
                          title="Edit lead"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteLead(lead)}
                          title="Delete lead"
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Column Mapping Import Modal */}
      {uploadState && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="rk-modal-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  Confirm Column Mapping ({uploadState.totalRows} rows)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  File: <span className="font-semibold">{uploadState.fileName}</span> • Auto-detected columns below
                </p>
              </div>
              <button
                type="button"
                onClick={() => setUploadState(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  ['name', 'Full Name'],
                  ['first_name', 'First Name'],
                  ['last_name', 'Last Name'],
                  ['company', 'Company Name'],
                  ['designation', 'Designation / Role'],
                  ['email', 'Email Address'],
                  ['whatsapp_number', 'WhatsApp / Mobile'],
                  ['linkedin_url', 'LinkedIn URL'],
                  ['country', 'Country'],
                  ['state', 'State / Region'],
                  ['lead_source', 'Lead Source'],
                  ['verification_status', 'Verification Status'],
                  ['whatsapp_opt_in', 'WhatsApp Opt-In'],
                  ['notes', 'Notes'],
                ].map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                      {label}
                    </label>
                    <select
                      value={mapping[field] || ''}
                      onChange={(e) => setMapping({ ...mapping, [field]: e.target.value })}
                      className="w-full text-xs border border-slate-300 dark:border-slate-700 rounded-lg px-2.5 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                    >
                      <option value="">-- Not Mapped --</option>
                      {uploadState.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <label className="flex items-center gap-2 text-xs font-medium text-emerald-900 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/50 p-3 rounded-xl border border-emerald-200 dark:border-emerald-900">
                  <input
                    type="checkbox"
                    checked={autoCheckWhatsApp}
                    onChange={(e) => setAutoCheckWhatsApp(e.target.checked)}
                    className="rounded text-emerald-600"
                  />
                  Automatically check WhatsApp accounts on upload (keeps Deliverable numbers Ready to send)
                </label>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                  <input
                    type="checkbox"
                    checked={defaultOptIn}
                    onChange={(e) => setDefaultOptIn(e.target.checked)}
                    className="rounded text-indigo-600"
                  />
                  Mark imported leads as WhatsApp opted-in (when no opt-in column is present)
                </label>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase text-slate-500 dark:text-slate-400 mb-2">
                  Preview (First {uploadState.previewRows.length} rows)
                </h3>
                <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="p-2">Name</th>
                        <th className="p-2">Company</th>
                        <th className="p-2">WhatsApp</th>
                        <th className="p-2">LinkedIn</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-800 dark:text-slate-200">
                      {uploadState.previewRows.map((r, idx) => (
                        <tr key={idx}>
                          <td className="p-2 font-medium">{r[mapping.name] || r[mapping.first_name] || '—'}</td>
                          <td className="p-2">{r[mapping.company] || '—'}</td>
                          <td className="p-2 font-mono">{r[mapping.whatsapp_number] || '—'}</td>
                          <td className="p-2 truncate max-w-[180px]">{r[mapping.linkedin_url] || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setUploadState(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing}
                onClick={handleConfirmImport}
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-60"
              >
                {importing ? 'Importing...' : `Import ${uploadState.totalRows} Leads`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Duplicate Detection Modal */}
      {dupModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <div className="rk-modal-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">Duplicate Lead Detection</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {dupModal.groups.length} duplicate group(s) detected across WhatsApp numbers &amp; LinkedIn URLs.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDupModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              {dupModal.groups.length === 0 ? (
                <div className="text-center py-8 text-slate-600 dark:text-slate-300">
                  <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
                  <p className="font-semibold">No duplicate leads detected!</p>
                </div>
              ) : (
                dupModal.groups.map((grp, i) => (
                  <div
                    key={grp.groupId}
                    className="border border-amber-200 dark:border-amber-900/70 bg-amber-50/40 dark:bg-amber-950/30 rounded-xl p-3.5 space-y-2"
                  >
                    <div className="text-xs font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Duplicate Group #{i + 1} ({grp.records.length} matching records)
                    </div>
                    <div className="divide-y divide-amber-200/70 dark:divide-amber-900/50 bg-white dark:bg-slate-900 rounded-lg border border-amber-200/70 dark:border-amber-900/50">
                      {grp.records.map((rec, idx) => (
                        <div key={rec.id} className="p-2.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white">{rec.name}</span>{' '}
                            <span className="text-slate-500 dark:text-slate-400">
                              ({rec.company || 'No company'})
                            </span>
                            {idx === 0 && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 font-semibold text-[10px]">
                                Primary
                              </span>
                            )}
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              WA: {rec.whatsapp_number || '—'} • LI: {rec.linkedin_url || '—'}
                            </p>
                          </div>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDuplicateId(rec.id)}
                              className="px-2.5 py-1 rounded-md border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-semibold shrink-0"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center">
              <button
                type="button"
                onClick={() => setDupModal(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Close
              </button>
              {dupModal.groups.length > 0 && (
                <button
                  type="button"
                  onClick={handleAutoMergeDuplicates}
                  className="px-5 py-2 rounded-xl text-sm font-semibold bg-amber-600 text-white hover:bg-amber-700"
                >
                  Auto-Merge &amp; Remove All Duplicates
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Add / Edit Lead Modal */}
      {editModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveLead}
            className="rk-modal-enter bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden"
          >
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                {editModal.id ? 'Edit Lead Record' : 'Add New Lead'}
              </h2>
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 overflow-y-auto">
              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    First Name
                  </label>
                  <input
                    type="text"
                    value={editModal.first_name || ''}
                    onChange={(e) => {
                      const fn = e.target.value;
                      setEditModal({
                        ...editModal,
                        first_name: fn,
                        name: `${fn} ${editModal.last_name || ''}`.trim() || editModal.name,
                      });
                    }}
                    placeholder="Priya"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Last Name
                  </label>
                  <input
                    type="text"
                    value={editModal.last_name || ''}
                    onChange={(e) => {
                      const ln = e.target.value;
                      setEditModal({
                        ...editModal,
                        last_name: ln,
                        name: `${editModal.first_name || ''} ${ln}`.trim() || editModal.name,
                      });
                    }}
                    placeholder="Sharma"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={editModal.name}
                    onChange={(e) => setEditModal({ ...editModal, name: e.target.value })}
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Company
                  </label>
                  <input
                    type="text"
                    value={editModal.company}
                    onChange={(e) => setEditModal({ ...editModal, company: e.target.value })}
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Decision-Maker Designation
                  </label>
                  <input
                    type="text"
                    value={editModal.designation || ''}
                    onChange={(e) => setEditModal({ ...editModal, designation: e.target.value })}
                    placeholder="VP Growth / Founder"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={editModal.email}
                    onChange={(e) => setEditModal({ ...editModal, email: e.target.value })}
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    WhatsApp Number (local or with country code)
                  </label>
                  <input
                    type="text"
                    value={editModal.whatsapp_number}
                    onChange={(e) => setEditModal({ ...editModal, whatsapp_number: e.target.value })}
                    placeholder="9876543210 or +919876543210"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Country
                  </label>
                  <input
                    type="text"
                    value={editModal.country || ''}
                    onChange={(e) => setEditModal({ ...editModal, country: e.target.value })}
                    placeholder="India / USA"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    State / Region
                  </label>
                  <input
                    type="text"
                    value={editModal.state || ''}
                    onChange={(e) => setEditModal({ ...editModal, state: e.target.value })}
                    placeholder="Maharashtra"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Lead Source
                  </label>
                  <input
                    type="text"
                    value={editModal.lead_source || ''}
                    onChange={(e) => setEditModal({ ...editModal, lead_source: e.target.value })}
                    placeholder="Inbound / Event"
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Verification
                  </label>
                  <select
                    value={editModal.verification_status || 'Unverified'}
                    onChange={(e) =>
                      setEditModal({ ...editModal, verification_status: e.target.value })
                    }
                    className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-lg px-3 py-2"
                  >
                    <option value="Unverified">Unverified</option>
                    <option value="Verified">Verified</option>
                    <option value="Bounced">Bounced</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  LinkedIn Profile URL
                </label>
                <input
                  type="text"
                  value={editModal.linkedin_url}
                  onChange={(e) => setEditModal({ ...editModal, linkedin_url: e.target.value })}
                  placeholder="https://www.linkedin.com/in/username"
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Notes</label>
                <textarea
                  rows={2}
                  value={editModal.notes}
                  onChange={(e) => setEditModal({ ...editModal, notes: e.target.value })}
                  className="w-full text-sm border border-slate-300 rounded-lg px-3 py-2"
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(editModal.whatsapp_opt_in)}
                  onChange={(e) => setEditModal({ ...editModal, whatsapp_opt_in: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                Valid WhatsApp Opt-In Consent Recorded
              </label>
            </div>
            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditModal(null)}
                className="px-4 py-2 rounded-xl text-sm font-semibold border border-slate-300 text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700"
              >
                Save Lead
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
