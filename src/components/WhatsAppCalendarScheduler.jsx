import React, { useState, useMemo } from 'react';
import {
  Calendar as CalendarIcon,
  Clock,
  ChevronLeft,
  ChevronRight,
  Download,
  CheckCircle2,
  XCircle,
  Trash2,
  Send,
  AlertTriangle,
} from 'lucide-react';
import { api } from '../api';

function toLocalDateStr(d) {
  const yr = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${yr}-${mo}-${da}`;
}

function toLocalTimeStr(d) {
  const hr = String(d.getHours()).padStart(2, '0');
  const mn = String(d.getMinutes()).padStart(2, '0');
  return `${hr}:${mn}`;
}

export default function WhatsAppCalendarScheduler({
  messages = [],
  settings,
  waStatus,
  onRefresh,
  onToast,
}) {
  const defaultStart = useMemo(() => {
    const d = new Date(Date.now() + 2 * 60 * 1000);
    return { date: toLocalDateStr(d), time: toLocalTimeStr(d) };
  }, []);

  const [selectedDate, setSelectedDate] = useState(defaultStart.date);
  const [startTime, setStartTime] = useState(defaultStart.time);
  const [batchOption, setBatchOption] = useState(String(settings?.batch_size || 25));
  const [intervalSec, setIntervalSec] = useState(
    Number(settings?.whatsapp_schedule_interval_sec || 10)
  );
  const [approveDraftsToo, setApproveDraftsToo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [viewTab, setViewTab] = useState('day');

  const initialMonth = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, []);
  const [calMonth, setCalMonth] = useState(initialMonth);

  const waMessages = useMemo(
    () => messages.filter((m) => m.channel === 'whatsapp'),
    [messages]
  );

  const approvedPending = useMemo(
    () =>
      waMessages.filter(
        (m) =>
          m.approval_status === 'approved' &&
          m.delivery_status === 'pending' &&
          m.whatsapp_deliverability !== 'Undeliverable'
      ),
    [waMessages]
  );

  const draftPending = useMemo(
    () =>
      waMessages.filter(
        (m) =>
          m.approval_status === 'draft' &&
          m.delivery_status === 'pending' &&
          m.whatsapp_deliverability !== 'Undeliverable'
      ),
    [waMessages]
  );

  const scheduledMessages = useMemo(
    () =>
      waMessages
        .filter((m) => m.scheduled_at && m.delivery_status === 'pending')
        .sort((a, b) => new Date(a.scheduled_at) - new Date(b.scheduled_at)),
    [waMessages]
  );

  const completedMessages = useMemo(
    () =>
      waMessages
        .filter((m) => m.delivery_status === 'sent' || m.delivery_status === 'failed')
        .sort(
          (a, b) =>
            new Date(b.sent_at ? `${b.sent_at}Z` : b.updated_at || 0) -
            new Date(a.sent_at ? `${a.sent_at}Z` : a.updated_at || 0)
        ),
    [waMessages]
  );

  // Group messages by local YYYY-MM-DD for calendar badges
  const byDate = useMemo(() => {
    const map = new Map();
    for (const m of waMessages) {
      const refIso = m.scheduled_at || (m.sent_at ? `${m.sent_at}Z` : null);
      if (!refIso) continue;
      const d = new Date(refIso);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDateStr(d);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(m);
    }
    return map;
  }, [waMessages]);

  const selectedDayItems = useMemo(() => {
    const items = byDate.get(selectedDate) || [];
    return [...items].sort((a, b) => {
      const ta = new Date(a.scheduled_at || `${a.sent_at}Z`).getTime();
      const tb = new Date(b.scheduled_at || `${b.sent_at}Z`).getTime();
      return ta - tb;
    });
  }, [byDate, selectedDate]);

  const calendarCells = useMemo(() => {
    const first = new Date(calMonth.year, calMonth.month, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(calMonth.year, calMonth.month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(calMonth.year, calMonth.month, day);
      cells.push({ day, dateStr: toLocalDateStr(d) });
    }
    return cells;
  }, [calMonth]);

  const monthTitle = new Date(calMonth.year, calMonth.month, 1).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const candidatePoolCount = approveDraftsToo
    ? approvedPending.length + draftPending.length
    : approvedPending.length;
  const targetBatchCount =
    batchOption === 'all'
      ? candidatePoolCount
      : Math.min(Number(batchOption) || 25, candidatePoolCount);

  const previewStartDate = useMemo(() => {
    const d = new Date(`${selectedDate}T${startTime}:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }, [selectedDate, startTime]);

  const previewFinishDate = useMemo(() => {
    if (!previewStartDate || targetBatchCount <= 0) return null;
    return new Date(previewStartDate.getTime() + (targetBatchCount - 1) * intervalSec * 1000);
  }, [previewStartDate, targetBatchCount, intervalSec]);

  const totalDurationLabel = useMemo(() => {
    if (targetBatchCount <= 1) return 'Instant (~0s)';
    const secs = (targetBatchCount - 1) * intervalSec;
    if (secs < 60) return `~${secs} sec`;
    const mins = Math.floor(secs / 60);
    const rem = secs % 60;
    return rem > 0 ? `~${mins}m ${rem}s` : `~${mins} min`;
  }, [targetBatchCount, intervalSec]);

  const applyQuickPreset = (minutesFromNow, fixedHour = null) => {
    const d = new Date();
    if (fixedHour !== null) {
      if (minutesFromNow > 0) d.setDate(d.getDate() + 1);
      d.setHours(fixedHour, 0, 0, 0);
    } else {
      d.setMinutes(d.getMinutes() + minutesFromNow);
    }
    setSelectedDate(toLocalDateStr(d));
    setStartTime(toLocalTimeStr(d));
    setCalMonth({ year: d.getFullYear(), month: d.getMonth() });
  };

  const handleScheduleBatch = async (e) => {
    e.preventDefault();
    if (!previewStartDate) {
      onToast('Choose a valid date and time.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.scheduleMessages({
        startAt: previewStartDate.toISOString(),
        intervalSeconds: intervalSec,
        batchSize: batchOption === 'all' ? undefined : Number(batchOption),
        includeAllApproved: batchOption === 'all',
        approveDrafts: approveDraftsToo,
      });
      onToast(
        `Scheduled ${res.scheduledCount} WhatsApp message(s) starting ${new Date(
          res.startAt
        ).toLocaleTimeString()} (+${res.intervalSeconds}s apart).`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUnschedule = async (ids, unscheduleAll = false) => {
    setBusy(true);
    try {
      const res = await api.unscheduleMessages({ messageIds: ids, unscheduleAll });
      onToast(`Cancelled schedule for ${res.unscheduled} message(s).`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRescheduleItem = async (id) => {
    if (!previewStartDate) {
      onToast('Choose a target date and start time on the left first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const res = await api.scheduleMessages({
        startAt: previewStartDate.toISOString(),
        intervalSeconds: intervalSec,
        messageIds: [id],
      });
      onToast(
        `Rescheduled message to ${new Date(res.startAt).toLocaleString()}.`,
        'success'
      );
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadReport = async () => {
    try {
      const blob = await api.exportReportExcel({ channel: 'all' });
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

  const pendingScheduledCount = scheduledMessages.length;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-6 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-900">
            <CalendarIcon className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Campaign Calendar &amp; Batch Scheduler
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Select batch size, date &amp; start time — RK OUTREACH auto-schedules each message at{' '}
              {intervalSec}s intervals.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {pendingScheduledCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => handleUnschedule([], true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Cancel Scheduled ({pendingScheduledCount})
            </button>
          )}
          <button
            type="button"
            onClick={handleDownloadReport}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 shadow-xs transition"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400 dark:text-white" />
            Download Excel Report
          </button>
        </div>
      </div>

      {!waStatus?.connected && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/70 rounded-xl px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            Pair your WhatsApp device via QR in <strong>Settings → WhatsApp</strong> before scheduled
            times arrive so messages dispatch automatically.
          </span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Batch & Time Controls */}
        <form onSubmit={handleScheduleBatch} className="lg:col-span-5 space-y-4">
          <div className="bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
                1. Batch Size per Schedule
              </label>
              <div className="grid grid-cols-4 gap-2">
                {[
                  ['25', '25'],
                  ['50', '50'],
                  ['100', '100'],
                  ['all', 'All'],
                ].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setBatchOption(val)}
                    className={`py-2 rounded-xl text-xs font-bold border transition ${
                      batchOption === val
                        ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  2. Start Date
                </label>
                <input
                  type="date"
                  required
                  value={selectedDate}
                  onChange={(e) => {
                    setSelectedDate(e.target.value);
                    const [y, m] = e.target.value.split('-').map(Number);
                    if (y && m) setCalMonth({ year: y, month: m - 1 });
                  }}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  3. Start Time
                </label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyQuickPreset(1)}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                In 1 min
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset(0, 10)}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Today 10:00 AM
              </button>
              <button
                type="button"
                onClick={() => applyQuickPreset(1, 9)}
                className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Tomorrow 9:00 AM
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                4. Message Interval
              </label>
              <select
                value={intervalSec}
                onChange={(e) => setIntervalSec(Number(e.target.value))}
                className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={10}>10 seconds per message (Auto Default)</option>
                <option value={15}>15 seconds per message</option>
                <option value={20}>20 seconds per message</option>
                <option value={30}>30 seconds per message (Extra Safe)</option>
              </select>
            </div>

            {draftPending.length > 0 && (
              <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <input
                  type="checkbox"
                  checked={approveDraftsToo}
                  onChange={(e) => setApproveDraftsToo(e.target.checked)}
                  className="rounded text-indigo-600"
                />
                Approve &amp; schedule {draftPending.length} pending draft(s) too
              </label>
            )}

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Ready to schedule:</span>
                <span className="font-bold text-slate-900 dark:text-white">
                  {targetBatchCount} message(s)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500 dark:text-slate-400">Estimated completion:</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {totalDurationLabel}
                </span>
              </div>
              {previewStartDate && previewFinishDate && (
                <div className="flex justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Assigned window:</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {previewStartDate.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}{' '}
                    →{' '}
                    {previewFinishDate.toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy || targetBatchCount === 0}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:brightness-110 disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm transition"
            >
              <Send className="w-4 h-4" />
              {busy
                ? 'Scheduling...'
                : `Schedule ${targetBatchCount} Message(s) (+${intervalSec}s)`}
            </button>
          </div>
        </form>

        {/* Right: Interactive Calendar + Campaigns Lists */}
        <div className="lg:col-span-7 space-y-4">
          <div className="border border-slate-200 dark:border-slate-800 rounded-2xl p-4 bg-white dark:bg-slate-900">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">{monthTitle}</h3>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setCalMonth((c) =>
                      c.month === 0
                        ? { year: c.year - 1, month: 11 }
                        : { year: c.year, month: c.month - 1 }
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    setCalMonth({ year: now.getFullYear(), month: now.getMonth() });
                    setSelectedDate(toLocalDateStr(now));
                  }}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalMonth((c) =>
                      c.month === 11
                        ? { year: c.year + 1, month: 0 }
                        : { year: c.year, month: c.month + 1 }
                    )
                  }
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-slate-400 mb-1.5">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="h-14" />;
                const items = byDate.get(cell.dateStr) || [];
                const pend = items.filter((m) => m.delivery_status === 'pending').length;
                const sent = items.filter((m) => m.delivery_status === 'sent').length;
                const isSelected = cell.dateStr === selectedDate;
                return (
                  <button
                    key={cell.dateStr}
                    type="button"
                    onClick={() => {
                      setSelectedDate(cell.dateStr);
                      setViewTab('day');
                    }}
                    className={`h-14 rounded-xl border p-1.5 flex flex-col items-start justify-between text-left transition ${
                      isSelected
                        ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/50 ring-1 ring-indigo-600'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span
                      className={`text-xs font-bold ${
                        isSelected ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {cell.day}
                    </span>
                    <div className="flex flex-wrap gap-0.5 w-full">
                      {pend > 0 && (
                        <span className="text-[9px] font-bold px-1 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200">
                          {pend}q
                        </span>
                      )}
                      {sent > 0 && (
                        <span className="text-[9px] font-bold px-1 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200">
                          {sent}s
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Campaign Queue Tabs */}
          <div className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden bg-white dark:bg-slate-900">
            <div className="bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {[
                  ['day', `Day (${selectedDayItems.length})`],
                  ['scheduled', `Scheduled (${scheduledMessages.length})`],
                  ['completed', `Completed (${completedMessages.length})`],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setViewTab(k)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                      viewTab === k
                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-slate-200 dark:border-slate-700'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {viewTab === 'day'
                  ? `${selectedDate} • +${intervalSec}s gap`
                  : viewTab === 'scheduled'
                    ? 'Use date/time on left to reschedule'
                    : 'Sent & failed dispatch log'}
              </span>
            </div>

            {(() => {
              const list =
                viewTab === 'scheduled'
                  ? scheduledMessages
                  : viewTab === 'completed'
                    ? completedMessages.slice(0, 40)
                    : selectedDayItems;

              if (list.length === 0) {
                return (
                  <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {viewTab === 'scheduled'
                      ? 'No upcoming scheduled campaigns yet.'
                      : viewTab === 'completed'
                        ? 'No completed WhatsApp campaigns yet.'
                        : `No WhatsApp messages scheduled on ${selectedDate}.`}
                  </p>
                );
              }

              return (
                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                  {list.map((m) => {
                    const refDate = m.scheduled_at
                      ? new Date(m.scheduled_at)
                      : m.sent_at
                        ? new Date(`${m.sent_at}Z`)
                        : null;
                    const slotLabel = refDate
                      ? viewTab === 'day'
                        ? refDate.toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                          })
                        : refDate.toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                      : '—';

                    return (
                      <div
                        key={m.id}
                        className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="inline-flex items-center gap-1 font-mono font-bold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 px-2 py-1 rounded-md shrink-0">
                            <Clock className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                            {slotLabel}
                          </span>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 dark:text-white truncate">
                              {m.lead_name}
                            </p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {m.whatsapp_number} • {m.lead_company || 'No company'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {m.delivery_status === 'sent' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" /> Sent
                            </span>
                          )}
                          {m.delivery_status === 'failed' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-700 dark:text-rose-300">
                              <XCircle className="w-3 h-3" /> Failed
                            </span>
                          )}
                          {m.delivery_status === 'pending' && (
                            <>
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-300">
                                Scheduled
                              </span>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRescheduleItem(m.id)}
                                className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                              >
                                Reschedule
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleUnschedule([m.id], false)}
                                className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </div>
  );
}
