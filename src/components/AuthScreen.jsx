import React, { useState } from 'react';
import {
  ShieldCheck,
  Linkedin,
  MessageCircle,
  FileSpreadsheet,
  ArrowRight,
  Lock,
  Mail,
  User,
  Building2,
  Sparkles,
} from 'lucide-react';
import { api } from '../api';
import BrandLogo from './BrandLogo';

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res =
        mode === 'login'
          ? await api.login({ email, password })
          : await api.register({ name, company, email, password });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const loginDemo = async () => {
    setMode('login');
    setError('');
    setLoading(true);
    try {
      const res = await api.demoLogin();
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B1120] flex flex-col lg:flex-row">
      {/* Left Brand Panel */}
      <div className="lg:w-1/2 bg-gradient-to-br from-[#0B1120] via-indigo-950 to-[#111827] text-white p-8 lg:p-14 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800/80 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-28 -right-24 w-96 h-96 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute bottom-0 left-0 w-80 h-80 rounded-full bg-blue-600/15 blur-3xl" />

        <div className="relative z-10">
          <div className="mb-10">
            <BrandLogo size="lg" darkText showTagline />
          </div>

          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/15 border border-indigo-400/25 text-indigo-200 text-xs font-semibold mb-4">
            <Sparkles className="w-3.5 h-3.5 text-violet-300" />
            AI-Powered Business Outreach
          </div>

          <h1 className="text-3xl lg:text-4xl font-extrabold tracking-tight leading-tight mb-4">
            Smarter Connections. <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-violet-300 bg-clip-text text-transparent">Better Opportunities.</span>
          </h1>
          <p className="text-slate-300 text-base max-w-lg mb-8 leading-relaxed">
            Import your Excel or CSV lead database, verify WhatsApp deliverability, personalize
            multi-channel campaigns, and schedule outreach with full approval governance.
          </p>

          <div className="grid sm:grid-cols-2 gap-4 max-w-xl">
            <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-4 hover:bg-white/[0.07] transition">
              <FileSpreadsheet className="w-5 h-5 text-emerald-400 mb-2" />
              <h3 className="font-semibold text-sm mb-1">Smart Lead Intelligence</h3>
              <p className="text-xs text-slate-300">
                Auto-detects columns from .xlsx, .xls, and .csv with instant duplicate cleanup.
              </p>
            </div>
            <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-4 hover:bg-white/[0.07] transition">
              <ShieldCheck className="w-5 h-5 text-indigo-400 mb-2" />
              <h3 className="font-semibold text-sm mb-1">Approval Governance</h3>
              <p className="text-xs text-slate-300">
                Every personalized message requires explicit user approval before dispatch.
              </p>
            </div>
            <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-4 hover:bg-white/[0.07] transition">
              <Linkedin className="w-5 h-5 text-sky-400 mb-2" />
              <h3 className="font-semibold text-sm mb-1">LinkedIn OAuth Flow</h3>
              <p className="text-xs text-slate-300">
                Prepare personalized connection requests &amp; follow-ups using permitted actions.
              </p>
            </div>
            <div className="bg-white/5 backdrop-blur border border-white/10 rounded-2xl p-4 hover:bg-white/[0.07] transition">
              <MessageCircle className="w-5 h-5 text-green-400 mb-2" />
              <h3 className="font-semibold text-sm mb-1">WhatsApp QR &amp; Calendar</h3>
              <p className="text-xs text-slate-300">
                Pair via QR, verify number deliverability, and schedule staggered batches.
              </p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400 mt-8">
          RK OUTREACH SaaS Platform • Encrypted backend credentials • Persistent SQLite storage
        </p>
      </div>

      {/* Right Auth Form */}
      <div className="lg:w-1/2 flex items-center justify-center p-6 sm:p-12 bg-slate-50 dark:bg-slate-950">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl shadow-xl shadow-slate-200/70 dark:shadow-black/40 border border-slate-200 dark:border-slate-800 p-8">
          <div className="lg:hidden mb-6 flex justify-center">
            <BrandLogo size="md" showTagline />
          </div>

          <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-medium rounded-lg transition ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-1">
            {mode === 'login' ? 'Welcome back' : 'Create your workspace'}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            {mode === 'login'
              ? 'Sign in to manage your leads and outreach campaigns.'
              : 'Set up a secure RK OUTREACH account for your team.'}
          </p>

          {error && (
            <div className="mb-4 rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-sm text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Company Name (Optional)
                  </label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={company}
                      onChange={(e) => setCompany(e.target.value)}
                      placeholder="Acme Growth"
                      className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600 hover:brightness-110 disabled:opacity-60 text-white font-semibold py-2.5 px-4 rounded-xl text-sm flex items-center justify-center gap-2 transition shadow-md shadow-indigo-600/20"
            >
              {loading
                ? 'Please wait...'
                : mode === 'login'
                ? 'Sign In to RK OUTREACH'
                : 'Create Workspace Account'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {mode === 'login' && (
            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3.5">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  <p className="font-semibold text-slate-800 dark:text-white">Demo Workspace Ready</p>
                  <p className="text-slate-500 dark:text-slate-400">One-click workspace access with sample data</p>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={loginDemo}
                  className="px-3.5 py-1.5 text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200 shrink-0 transition"
                >
                  Launch Demo
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
