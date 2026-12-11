import React, { useState, useEffect } from 'react';
import {
  Users,
  Linkedin,
  MessageCircle,
  ShieldCheck,
  Send,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ArrowRight,
  Upload,
  Activity,
  XCircle,
  MessageSquareReply,
  BarChart3,
  TrendingUp,
} from 'lucide-react';
import WhatsAppCalendarScheduler from '../components/WhatsAppCalendarScheduler';

function useAnimatedNumber(target) {
  const numericTarget = Number(target || 0);
  const [display, setDisplay] = useState(numericTarget);

  useEffect(() => {
    let rafId;
    const startVal = display;
    const diff = numericTarget - startVal;
    if (diff === 0) return undefined;
    const duration = 380;
    const startTime = performance.now();

    const step = (now) => {
      const t = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(startVal + diff * eased));
      if (t < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [numericTarget]);

  return display;
}

function AnimatedStatValue({ value }) {
  const animated = useAnimatedNumber(value);
  return <>{animated.toLocaleString()}</>;
}

export default function Dashboard({
  stats,
  messages,
  activity,
  settings,
  waStatus,
  onRefresh,
  onToast,
  onNavigate,
}) {
  const [hoveredDay, setHoveredDay] = useState(null);
  const [selectedChannelView, setSelectedChannelView] = useState('both');

  const verifiedCount = stats.verifiedContacts ?? stats.deliverableCount ?? 0;
  const responsesCount = stats.responsesCount ?? 0;
  const awaitingApproval = stats.awaitingApproval ?? stats.pendingMessages ?? 0;

  const kpis = [
    {
      label: 'Total Leads',
      value: stats.totalLeads || 0,
      sub: `${stats.optedInLeads || 0} WhatsApp opted-in`,
      icon: Users,
      accent: 'from-blue-600 to-indigo-600',
      badge: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900',
      action: () => onNavigate('leads'),
    },
    {
      label: 'LinkedIn Leads',
      value: stats.linkedinProfiles || 0,
      sub: `${stats.linkedinSent || 0} outreach sent`,
      icon: Linkedin,
      accent: 'from-sky-500 to-blue-600',
      badge: 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-300 border-sky-200 dark:border-sky-900',
      action: () => onNavigate('linkedin'),
    },
    {
      label: 'WhatsApp Leads',
      value: stats.whatsappNumbers || 0,
      sub: `${stats.whatsappSent || 0} dispatched`,
      icon: MessageCircle,
      accent: 'from-emerald-500 to-teal-600',
      badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900',
      action: () => onNavigate('whatsapp'),
    },
    {
      label: 'Verified Contacts',
      value: verifiedCount,
      sub: `${stats.deliverableCount || 0} WhatsApp deliverable`,
      icon: ShieldCheck,
      accent: 'from-violet-600 to-purple-600',
      badge: 'bg-violet-50 dark:bg-violet-950/60 text-violet-600 dark:text-violet-300 border-violet-200 dark:border-violet-900',
      action: () => onNavigate('whatsapp'),
    },
    {
      label: 'Pending Approvals',
      value: awaitingApproval,
      sub: `${stats.approvedReady || 0} approved in queue`,
      icon: Clock,
      accent: 'from-amber-500 to-orange-500',
      badge: 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-300 border-amber-200 dark:border-amber-900',
      action: () => onNavigate('messages'),
    },
    {
      label: 'Messages Sent',
      value: stats.messagesSent || 0,
      sub: `${stats.whatsappSent || 0} WA • ${stats.linkedinSent || 0} LI`,
      icon: Send,
      accent: 'from-emerald-600 to-green-600',
      badge: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900',
      action: () => onNavigate('messages'),
    },
    {
      label: 'Failed Messages',
      value: stats.failedMessages || 0,
      sub: 'Inspect errors & retry',
      icon: XCircle,
      accent: 'from-rose-500 to-red-600',
      badge: 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-300 border-rose-200 dark:border-rose-900',
      action: () => onNavigate('messages'),
    },
    {
      label: 'Response Tracking',
      value: responsesCount,
      sub: 'Accepted & replied leads',
      icon: MessageSquareReply,
      accent: 'from-indigo-600 to-violet-600',
      badge: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 border-indigo-200 dark:border-indigo-900',
      action: () => onNavigate('linkedin'),
    },
  ];

  const totalQueue =
    (stats.messagesSent || 0) + (stats.pendingMessages || 0) + (stats.failedMessages || 0);
  const sentPct = totalQueue > 0 ? Math.round((stats.messagesSent / totalQueue) * 100) : 0;
  const pendingPct = totalQueue > 0 ? Math.round((stats.pendingMessages / totalQueue) * 100) : 0;
  const failedPct = totalQueue > 0 ? Math.round((stats.failedMessages / totalQueue) * 100) : 0;

  const timeline =
    Array.isArray(stats.dailyTimeline) && stats.dailyTimeline.length > 0
      ? stats.dailyTimeline
      : [
          { date: '', label: 'D-6', sent: 0, pending: 0, failed: 0 },
          { date: '', label: 'D-5', sent: 0, pending: 0, failed: 0 },
          { date: '', label: 'D-4', sent: 0, pending: 0, failed: 0 },
          { date: '', label: 'D-3', sent: 0, pending: 0, failed: 0 },
          { date: '', label: 'D-2', sent: 0, pending: 0, failed: 0 },
          { date: '', label: 'D-1', sent: 0, pending: 0, failed: 0 },
          { date: '', label: 'Today', sent: 0, pending: 0, failed: 0 },
        ];

  const maxTimelineVal = Math.max(
    1,
    ...timeline.map((d) => (d.sent || 0) + (d.pending || 0) + (d.failed || 0))
  );

  const waStats = stats.channelBreakdown?.whatsapp || {
    leads: stats.whatsappNumbers || 0,
    deliverable: stats.deliverableCount || 0,
    sent: stats.whatsappSent || 0,
    pending: 0,
    failed: 0,
  };
  const liStats = stats.channelBreakdown?.linkedin || {
    leads: stats.linkedinProfiles || 0,
    pending: 0,
    approved: 0,
    actioned: 0,
    responses: responsesCount,
    sent: stats.linkedinSent || 0,
    queued: 0,
    failed: 0,
  };
  const maxChannelBar = Math.max(
    1,
    waStats.leads,
    liStats.leads,
    waStats.sent,
    liStats.sent,
    waStats.pending,
    liStats.queued
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            RK OUTREACH Executive Overview
          </span>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight mt-0.5">
            Outreach Command Dashboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time metrics across LinkedIn, WhatsApp, lead verification, and batch scheduling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('leads')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs transition"
          >
            <Upload className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            Import Leads
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 text-white hover:brightness-110 shadow-sm shadow-indigo-600/20 transition"
          >
            <Send className="w-4 h-4" />
            Review &amp; Approve ({awaitingApproval})
          </button>
        </div>
      </div>

      {/* 8-Card Real KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={kpi.action}
              className="text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 hover:border-indigo-400 dark:hover:border-indigo-600 hover:shadow-md transition-all group relative overflow-hidden"
            >
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {kpi.label}
                  </p>
                  <p className="text-3xl font-extrabold text-slate-900 dark:text-white mt-1.5 tracking-tight">
                    <AnimatedStatValue value={kpi.value} />
                  </p>
                </div>
                <div className={`p-2.5 rounded-xl border ${kpi.badge}`}>
                  <Icon className="w-5 h-5" />
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span className="truncate">{kpi.sub}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition shrink-0" />
              </div>
            </button>
          );
        })}
      </div>

      {/* Interactive Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* 7-Day Outreach Activity Timeline SVG Chart */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                Outreach Activity Timeline (Last 7 Days)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Hover bars to inspect daily sent, queued, and failed volume from your database.
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] font-semibold">
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500" /> Sent
              </span>
              <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-400">
                <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" /> Pending
              </span>
              <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400">
                <span className="w-2.5 h-2.5 rounded-xs bg-rose-500" /> Failed
              </span>
            </div>
          </div>

          <div className="relative">
            <svg viewBox="0 0 560 190" className="w-full h-48 overflow-visible" role="img" aria-label="7 day outreach activity timeline">
              {[0.25, 0.5, 0.75, 1].map((step) => {
                const y = 155 - step * 130;
                return (
                  <g key={step}>
                    <line
                      x1="28"
                      y1={y}
                      x2="548"
                      y2={y}
                      stroke="currentColor"
                      className="text-slate-100 dark:text-slate-800"
                      strokeWidth="1"
                    />
                    <text
                      x="20"
                      y={y + 3}
                      textAnchor="end"
                      className="fill-slate-400 text-[9px] font-medium"
                    >
                      {Math.round(maxTimelineVal * step)}
                    </text>
                  </g>
                );
              })}

              {timeline.map((day, i) => {
                const slotW = 510 / timeline.length;
                const barW = 28;
                const x = 42 + i * slotW + (slotW - barW) / 2;
                const sH = Math.round(((day.sent || 0) / maxTimelineVal) * 130);
                const pH = Math.round(((day.pending || 0) / maxTimelineVal) * 130);
                const fH = Math.round(((day.failed || 0) / maxTimelineVal) * 130);
                const total = (day.sent || 0) + (day.pending || 0) + (day.failed || 0);
                const isHover = hoveredDay?.index === i;

                return (
                  <g
                    key={day.date || day.label || i}
                    onMouseEnter={() => setHoveredDay({ index: i, ...day, total })}
                    onMouseLeave={() => setHoveredDay(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={x - 8}
                      y={18}
                      width={barW + 16}
                      height={145}
                      rx="8"
                      fill="currentColor"
                      className={isHover ? 'text-slate-100/80 dark:text-slate-800/70' : 'text-transparent'}
                    />
                    <rect
                      x={x}
                      y={155 - Math.max(total > 0 ? 4 : 2, sH + pH + fH)}
                      width={barW}
                      height={Math.max(total > 0 ? 4 : 2, sH + pH + fH)}
                      rx="5"
                      className="fill-slate-200 dark:fill-slate-800"
                    />
                    {pH > 0 && (
                      <rect
                        x={x}
                        y={155 - sH - pH}
                        width={barW}
                        height={pH}
                        rx="4"
                        className="fill-indigo-500 transition-all duration-300"
                      />
                    )}
                    {fH > 0 && (
                      <rect
                        x={x}
                        y={155 - sH - pH - fH}
                        width={barW}
                        height={fH}
                        rx="4"
                        className="fill-rose-500 transition-all duration-300"
                      />
                    )}
                    {sH > 0 && (
                      <rect
                        x={x}
                        y={155 - sH}
                        width={barW}
                        height={sH}
                        rx="4"
                        className="fill-emerald-500 transition-all duration-300"
                      />
                    )}
                    <text
                      x={x + barW / 2}
                      y="175"
                      textAnchor="middle"
                      className="fill-slate-500 dark:fill-slate-400 text-[10px] font-semibold"
                    >
                      {day.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {hoveredDay && (
              <div className="mt-2 px-3 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs flex items-center justify-between">
                <span className="font-semibold">{hoveredDay.date || hoveredDay.label}</span>
                <span className="flex items-center gap-3">
                  <span className="text-emerald-300">Sent: {hoveredDay.sent}</span>
                  <span className="text-indigo-300">Pending: {hoveredDay.pending}</span>
                  <span className="text-rose-300">Failed: {hoveredDay.failed}</span>
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Channel-wise Analytics */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-2 mb-4">
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-violet-600 dark:text-violet-400" />
                Channel-Wise Analytics
              </h2>
              <div className="flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-[11px] font-semibold">
                {[
                  ['both', 'All'],
                  ['whatsapp', 'WhatsApp'],
                  ['linkedin', 'LinkedIn'],
                ].map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setSelectedChannelView(k)}
                    className={`px-2 py-1 rounded-md transition ${
                      selectedChannelView === k
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {(selectedChannelView === 'both' || selectedChannelView === 'whatsapp') && (
                <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
                      <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                      WhatsApp Channel
                    </span>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {waStatus?.connected ? `Connected (${waStatus.phoneNumber})` : waStatus?.status || 'Disconnected'}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Reachable Leads / Deliverable</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {waStats.leads} / {waStats.deliverable}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-white dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.round((waStats.leads / maxChannelBar) * 100))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      <span>Sent: <strong className="text-emerald-700 dark:text-emerald-300">{waStats.sent}</strong></span>
                      <span>Pending: <strong>{waStats.pending}</strong></span>
                      <span>Failed: <strong className="text-rose-600 dark:text-rose-400">{waStats.failed}</strong></span>
                    </div>
                  </div>
                </div>
              )}

              {(selectedChannelView === 'both' || selectedChannelView === 'linkedin') && (
                <div className="p-4 rounded-2xl bg-sky-50/60 dark:bg-sky-950/30 border border-sky-200/80 dark:border-sky-900/60 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-sky-900 dark:text-sky-200">
                      <Linkedin className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      LinkedIn Channel
                    </span>
                    <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300">
                      {settings?.linkedin_connected ? 'OAuth Connected' : 'User-Approved Mode'}
                    </span>
                  </div>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex justify-between text-slate-600 dark:text-slate-300">
                      <span>Profiles / Accepted &amp; Replied</span>
                      <span className="font-bold text-slate-900 dark:text-white">
                        {liStats.leads} / {liStats.responses}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-white dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-500 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.round((liStats.leads / maxChannelBar) * 100))}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400 pt-1">
                      <span>Sent: <strong className="text-sky-700 dark:text-sky-300">{liStats.sent}</strong></span>
                      <span>Pending/Approved: <strong>{(liStats.pending || 0) + (liStats.approved || 0)}</strong></span>
                      <span>Responses: <strong className="text-indigo-600 dark:text-indigo-300">{liStats.responses}</strong></span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="mt-4 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline text-left"
          >
            Manage Batch Size ({settings?.batch_size || 25}) &amp; Integrations →
          </button>
        </div>
      </div>

      {/* Dashboard Campaign Calendar & Batch Scheduler */}
      <WhatsAppCalendarScheduler
        messages={messages}
        settings={settings}
        waStatus={waStatus}
        onRefresh={onRefresh}
        onToast={onToast}
      />

      {/* Campaign Progress + Quick Workflow Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Campaign Performance &amp; Queue Progress
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Total queued outreach items: <strong className="text-slate-700 dark:text-slate-200">{totalQueue}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('messages')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Open Message Manager →
            </button>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700 dark:text-slate-300">
                  Sent Successfully ({stats.messagesSent || 0})
                </span>
                <span className="text-emerald-600 dark:text-emerald-400">{sentPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 rounded-full transition-all duration-500"
                  style={{ width: `${sentPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700 dark:text-slate-300">
                  Pending Approval / Scheduled ({stats.pendingMessages || 0})
                </span>
                <span className="text-amber-600 dark:text-amber-400">{pendingPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded-full transition-all duration-500"
                  style={{ width: `${pendingPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1.5">
                <span className="text-slate-700 dark:text-slate-300">
                  Failed / Undeliverable ({stats.failedMessages || 0})
                </span>
                <span className="text-rose-600 dark:text-rose-400">{failedPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-rose-500 rounded-full transition-all duration-500"
                  style={{ width: `${failedPct}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white mb-3">
              Quick Workflow Actions
            </h2>
            <div className="space-y-2.5">
              {stats.duplicates > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('leads')}
                  className="w-full text-left p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 hover:bg-amber-100/70 dark:hover:bg-amber-950/60 transition flex items-start gap-2.5"
                >
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                      Clean {stats.duplicates} Duplicate Leads
                    </p>
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Review &amp; merge duplicate phone or LinkedIn entries.
                    </p>
                  </div>
                </button>
              )}

              {awaitingApproval > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('messages')}
                  className="w-full text-left p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60 transition flex items-start gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-bold text-indigo-900 dark:text-indigo-200">
                      {awaitingApproval} Messages Need Approval
                    </p>
                    <p className="text-[11px] text-indigo-700 dark:text-indigo-300">
                      Preview personalized drafts before dispatching.
                    </p>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => onNavigate('linkedin')}
                className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center justify-between"
              >
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Run LinkedIn Connection Flow
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>

              <button
                type="button"
                onClick={() => onNavigate('whatsapp')}
                className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center justify-between"
              >
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Launch WhatsApp Outreach
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity Log */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Recent Outreach Activities
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            View All Logs
          </button>
        </div>

        {!activity?.length ? (
          <p className="text-sm text-slate-500 dark:text-slate-400 py-4">No activity recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activity.slice(0, 6).map((log) => (
              <div key={log.id} className="py-3 flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                        log.channel === 'whatsapp'
                          ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300'
                          : log.channel === 'linkedin'
                            ? 'bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {log.channel}
                    </span>
                    <span className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                      {log.action}
                    </span>
                  </div>
                  {log.details && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                      {log.details}
                    </p>
                  )}
                </div>
                <span className="text-[11px] text-slate-400 shrink-0">
                  {new Date(`${log.created_at}Z`).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
