import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  MessageCircle,
  Linkedin,
  Sliders,
  User,
  KeyRound,
  Trash2,
  Database,
  QrCode,
  ShieldAlert,
  Bell,
  Sun,
  Moon,
  Palette,
} from 'lucide-react';
import { api } from '../api';
import WhatsAppQrPanel from '../components/WhatsAppQrPanel';
import LinkedInConnectPanel from '../components/LinkedInConnectPanel';

export default function SettingsPage({
  user,
  settings,
  waStatus,
  theme = 'light',
  onChangeTheme,
  onUserUpdated,
  onRefresh,
  onToast,
}) {
  const [form, setForm] = useState({
    batch_size: 25,
    default_country_code: '1',
    duplicate_strategy: 'phone_or_linkedin',
    export_include_notes: true,
    whatsapp_daily_limit: 40,
    whatsapp_pacing_mode: 'safe',
    theme_preference: theme,
    notify_on_delivery: true,
    notify_on_failure: true,
    notify_on_schedule: true,
  });

  const [profileName, setProfileName] = useState(user?.name || '');
  const [profileCompany, setProfileCompany] = useState(user?.company || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    if (settings) {
      setForm({
        batch_size: settings.batch_size || 25,
        default_country_code: settings.default_country_code || '1',
        duplicate_strategy: settings.duplicate_strategy || 'phone_or_linkedin',
        export_include_notes: Boolean(settings.export_include_notes),
        whatsapp_daily_limit: Number(settings.whatsapp_daily_limit || 40),
        whatsapp_pacing_mode: settings.whatsapp_pacing_mode || 'safe',
        theme_preference: settings.theme_preference || 'light',
        notify_on_delivery:
          settings.notify_on_delivery !== undefined ? Boolean(settings.notify_on_delivery) : true,
        notify_on_failure:
          settings.notify_on_failure !== undefined ? Boolean(settings.notify_on_failure) : true,
        notify_on_schedule:
          settings.notify_on_schedule !== undefined ? Boolean(settings.notify_on_schedule) : true,
      });
    }
  }, [settings]);

  const handleSelectTheme = async (val) => {
    setForm((prev) => ({ ...prev, theme_preference: val }));
    if (onChangeTheme) onChangeTheme(val);
    try {
      await api.updateSettings({ theme_preference: val });
      onToast(`Switched to ${val === 'dark' ? 'Dark' : 'Light'} Mode.`, 'info');
      await onRefresh();
    } catch {}
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    try {
      await api.updateSettings(form);
      if (onChangeTheme && form.theme_preference) {
        onChangeTheme(form.theme_preference);
      }
      onToast('Settings saved successfully.', 'success');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    try {
      const res = await api.updateProfile({ name: profileName, company: profileCompany });
      onUserUpdated(res.user);
      onToast('Account profile updated.', 'success');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      await api.updatePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      onToast('Password updated securely.', 'success');
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleClearAllLeads = async () => {
    try {
      const res = await api.bulkDeleteLeads({ deleteAll: true });
      onToast(`Cleared ${res.deleted} lead(s) from database.`, 'info');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const handleLoadSample = async () => {
    try {
      await api.loadSampleLeads();
      onToast('Loaded sample lead dataset.', 'success');
      await onRefresh();
    } catch (err) {
      onToast(err.message, 'error');
    }
  };

  const waConnected = Boolean(waStatus?.connected);
  const liConnected = Boolean(settings?.linkedin_connected);

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">Settings</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Manage RK OUTREACH theme, notifications, channel connections, pacing, and account security.
        </p>
      </div>

      {/* Integration Status Summary */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
              <MessageCircle className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">WhatsApp QR Connection</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {waConnected
                  ? `Paired: ${waStatus.phoneNumber} (${waStatus.displayName})`
                  : waStatus?.status || 'Disconnected'}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
              waConnected
                ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60'
                : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
            }`}
          >
            {waConnected && <CheckCircle2 className="w-3.5 h-3.5" />}
            {waConnected ? 'Connected' : waStatus?.status || 'Disconnected'}
          </span>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400">
              <Linkedin className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">LinkedIn Connection</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {liConnected
                  ? `Connected as ${settings.linkedin_profile_name || settings.linkedin_profile_email}`
                  : 'Disconnected'}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full ${
              liConnected
                ? 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60'
                : 'text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800'
            }`}
          >
            {liConnected && <CheckCircle2 className="w-3.5 h-3.5" />}
            {liConnected ? 'Connected' : 'Disconnected'}
          </span>
        </div>
      </div>

      {/* Settings -> WhatsApp QR Pairing Section */}
      <div
        id="settings-whatsapp"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <QrCode className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              WhatsApp (QR Device Pairing)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Scan once with WhatsApp Linked Devices to send messages directly—no API tokens needed.
            </p>
          </div>
        </div>

        <WhatsAppQrPanel waStatus={waStatus} onToast={onToast} onRefresh={onRefresh} />

        {/* WhatsApp Anti-Block & Account Recovery Guide */}
        <div className="bg-amber-50/70 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-900/70 rounded-2xl p-4 space-y-2 text-xs text-amber-950 dark:text-amber-100">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="font-bold inline-flex items-center gap-1.5 text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Anti-Block Safety Guard (Sent Today: {settings?.whatsapp_sent_today || 0} /{' '}
              {settings?.whatsapp_daily_limit || 40})
            </span>
            <span className="text-[11px] font-semibold bg-white dark:bg-slate-900 dark:text-amber-200 px-2.5 py-0.5 rounded-full border border-amber-200 dark:border-amber-800">
              Pacing: {form.whatsapp_pacing_mode}
            </span>
          </div>
          <p className="text-amber-900 dark:text-amber-200/90 leading-relaxed">
            <strong>If your WhatsApp account was restricted/blocked:</strong> (1) Tap{' '}
            <strong>Request a Review</strong> inside the WhatsApp mobile app; (2) after recovery,
            wait 24–48 hours before sending again; (3) use <strong>Conservative</strong> pacing and
            a low daily limit (<strong>15–25/day</strong>) below; (4) always check{' '}
            <strong>Deliverable</strong> first and vary greetings using spintax like{' '}
            <code>{'{Hi|Hello|Hey} {{first_name}}'}</code> to opted-in contacts.
          </p>
        </div>
      </div>

      {/* Settings -> LinkedIn One-Click OAuth Section */}
      <div
        id="settings-linkedin"
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs"
      >
        <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <Linkedin className="w-5 h-5 text-[#0A66C2] dark:text-sky-400" />
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              LinkedIn (One-Click OAuth)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click Connect LinkedIn to sign in and authorize with LinkedIn—no manual tokens or Client IDs needed.
            </p>
          </div>
        </div>

        <LinkedInConnectPanel settings={settings} onToast={onToast} onRefresh={onRefresh} />
      </div>

      {/* Batch Size & Import/Export Preferences */}
      <form
        onSubmit={handleSaveSettings}
        className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 shadow-xs"
      >
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Outreach Batch Size &amp; Import / Export Preferences
          </h2>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
            Batch Size Selection (Leads Prepared per Batch)
          </label>
          <div className="grid grid-cols-3 gap-3 max-w-sm">
            {[25, 50, 100].map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => setForm({ ...form, batch_size: size })}
                className={`py-2.5 rounded-xl text-sm font-bold border transition ${
                  Number(form.batch_size) === size
                    ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {size} leads
              </button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              WhatsApp Daily Safety Cap (Anti-Ban Limit)
            </label>
            <select
              value={form.whatsapp_daily_limit}
              onChange={(e) => setForm({ ...form, whatsapp_daily_limit: Number(e.target.value) })}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value={15}>15 messages / day (New / Recovering Account)</option>
              <option value={25}>25 messages / day (Warm-Up)</option>
              <option value={40}>40 messages / day (Recommended Safe)</option>
              <option value={75}>75 messages / day (Established Account)</option>
              <option value={100}>100 messages / day (High Risk on Personal WA)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              WhatsApp Sending Pacing &amp; Cooldown
            </label>
            <select
              value={form.whatsapp_pacing_mode}
              onChange={(e) => setForm({ ...form, whatsapp_pacing_mode: e.target.value })}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="conservative">Conservative (18–30s delay + 60s break / 10 msgs)</option>
              <option value="safe">Safe Recommended (8–16s delay + 45s break / 10 msgs)</option>
              <option value="moderate">Moderate (4–8s delay + 30s break / 15 msgs)</option>
            </select>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Default Country Calling Code (used when numbers omit country code)
            </label>
            <input
              type="text"
              value={form.default_country_code}
              onChange={(e) => setForm({ ...form, default_country_code: e.target.value })}
              placeholder="1 or 91"
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 dark:text-slate-100 rounded-xl px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Duplicate Detection Strategy
            </label>
            <select
              value={form.duplicate_strategy}
              onChange={(e) => setForm({ ...form, duplicate_strategy: e.target.value })}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 bg-white dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="phone_or_linkedin">Match WhatsApp Number or LinkedIn URL</option>
              <option value="strict_all">Strict (Phone, LinkedIn, Email, or Name+Company)</option>
            </select>
          </div>
        </div>

        {/* Theme & Notification Preferences */}
        <div className="grid sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
              <Palette className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              Workspace Theme
            </label>
            <div className="grid grid-cols-2 gap-2">
              {[
                ['light', 'Light Mode', Sun],
                ['dark', 'Dark Mode', Moon],
              ].map(([val, label, Icon]) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleSelectTheme(val)}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-semibold border transition ${
                    theme === val
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                      : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Bell className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              Notification Preferences
            </label>
            <div className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.notify_on_delivery)}
                  onChange={(e) => setForm({ ...form, notify_on_delivery: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                Alert on batch delivery completion
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.notify_on_failure)}
                  onChange={(e) => setForm({ ...form, notify_on_failure: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                Alert on failed messages / disconnected channel
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.notify_on_schedule)}
                  onChange={(e) => setForm({ ...form, notify_on_schedule: e.target.checked })}
                  className="rounded text-indigo-600"
                />
                Alert on scheduled calendar campaign triggers
              </label>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={form.export_include_notes}
              onChange={(e) => setForm({ ...form, export_include_notes: e.target.checked })}
              className="rounded text-indigo-600"
            />
            Include lead notes column in Excel &amp; CSV exports
          </label>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-xl text-sm font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:brightness-110 shadow-xs transition"
          >
            Save Preferences
          </button>
        </div>
      </form>

      {/* Account & Security */}
      <div className="grid md:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveProfile}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <User className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              User Account Profile
            </h2>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Full Name
            </label>
            <input
              type="text"
              required
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Company
            </label>
            <input
              type="text"
              value={profileCompany}
              onChange={(e) => setProfileCompany(e.target.value)}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 transition"
          >
            Update Profile
          </button>
        </form>

        <form
          onSubmit={handleChangePassword}
          className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 shadow-xs"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Security &amp; Password
            </h2>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full text-sm border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded-xl px-3 py-2"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-indigo-600 text-white hover:bg-slate-800 dark:hover:bg-indigo-500 transition"
          >
            Change Password
          </button>
        </form>
      </div>

      {/* Database Utilities */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3">
          <Database className="w-5 h-5 text-slate-600 dark:text-slate-400" />
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Lead Database Management
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Load demo leads for testing or clear all leads before importing your live database.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLoadSample}
            className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition"
          >
            Load Sample Leads
          </button>
          <button
            type="button"
            onClick={handleClearAllLeads}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Clear All Leads
          </button>
        </div>
      </div>
    </div>
  );
}
