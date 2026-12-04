import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  LogOut,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';

const ACCOUNT_TYPES = [
  'Personal Live',
  'Prop Firm / Funded',
  'Demo / Paper',
  'Challenge / Evaluation',
  'Backtesting',
] as const;

const CURRENCIES = [
  { code: 'USD', label: 'USD ($)' },
  { code: 'EUR', label: 'EUR (€)' },
  { code: 'GBP', label: 'GBP (£)' },
  { code: 'INR', label: 'INR (₹)' },
  { code: 'JPY', label: 'JPY (¥)' },
  { code: 'AUD', label: 'AUD (A$)' },
  { code: 'CAD', label: 'CAD (C$)' },
] as const;

export default function AccountOnboardingPage() {
  const navigate = useNavigate();
  const {
    user,
    createDashboard,
    setActiveDashboard,
    logout,
    accountsLoadError,
    retryLoadAccounts,
    dashboards,
  } = useAuth();

  const [name, setName] = useState('');
  const [accountType, setAccountType] = useState<string>('Personal Live');
  const [broker, setBroker] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [initialBalance, setInitialBalance] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // If the user already has at least one active account (e.g. after retry), take them to dashboard
  React.useEffect(() => {
    if (dashboards.length > 0 && !accountsLoadError) {
      navigate('/dashboard', { replace: true });
    }
  }, [dashboards.length, accountsLoadError, navigate]);

  const handleRetry = async () => {
    setRetrying(true);
    try {
      await retryLoadAccounts();
    } finally {
      setRetrying(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('Please enter a name for your trading account.');
      return;
    }

    const parsedBalance = parseFloat(initialBalance);
    if (Number.isNaN(parsedBalance) || parsedBalance <= 0) {
      setError('Please enter a valid positive starting balance.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createDashboard(trimmedName, currency, parsedBalance, {
        accountType,
        broker: broker.trim() || undefined,
        description: description.trim() || undefined,
      });
      setActiveDashboard(created);
      navigate('/dashboard', { replace: true });
    } catch (err: any) {
      setError(err?.message || 'Unable to create your trading account. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#141414] text-slate-900 dark:text-slate-100 flex flex-col justify-between px-4 py-8 sm:py-12">
      {/* Top Minimal Brand & Sign Out Bar (NO Skip / Close button) */}
      <div className="w-full max-w-2xl mx-auto flex items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shadow-sm">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          </div>
          <div>
            <span className="font-bold text-base tracking-tight text-slate-900 dark:text-white block leading-none">
              TradeVault
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {user?.email || 'Account Setup'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Center Content */}
      <div className="w-full max-w-2xl mx-auto my-auto">
        {accountsLoadError ? (
          <div className="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-[#1f1f1f] p-6 sm:p-8 shadow-xl space-y-5 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/12 border border-rose-500/30 text-rose-500 flex items-center justify-center">
              <AlertCircle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                Could Not Load Your Trading Accounts
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto">
                {accountsLoadError}
              </p>
            </div>
            <div className="flex justify-center gap-3">
              <Button
                type="button"
                onClick={handleRetry}
                disabled={retrying}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`} />
                <span>{retrying ? 'Retrying...' : 'Retry Connection'}</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-3xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#1e1e1e] p-6 sm:p-8 shadow-xl space-y-6">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-[11px] font-bold uppercase tracking-wider">
                <Wallet className="w-3.5 h-3.5" />
                Required Setup
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
                Create Your First Trading Account
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Set up your trading account before adding trades to your journal.
              </p>
            </div>

            {error && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="onboard-account-name" className="text-xs font-semibold">
                    Account Name *
                  </Label>
                  <Input
                    id="onboard-account-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Main Live Account, FTMO 50K, Futures Paper"
                    maxLength={80}
                    required
                    autoFocus
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboard-account-type" className="text-xs font-semibold">
                    Account Type *
                  </Label>
                  <select
                    id="onboard-account-type"
                    value={accountType}
                    onChange={(e) => setAccountType(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#252525] text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboard-broker" className="text-xs font-semibold">
                    Broker / Prop Firm (Optional)
                  </Label>
                  <div className="relative">
                    <Building2 className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <Input
                      id="onboard-broker"
                      type="text"
                      value={broker}
                      onChange={(e) => setBroker(e.target.value)}
                      placeholder="e.g. IC Markets, FTMO, Interactive Brokers"
                      className="pl-9"
                      maxLength={60}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboard-currency" className="text-xs font-semibold">
                    Base Currency *
                  </Label>
                  <select
                    id="onboard-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#252525] text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="onboard-balance" className="text-xs font-semibold">
                    Initial Balance *
                  </Label>
                  <Input
                    id="onboard-balance"
                    type="number"
                    min="1"
                    step="any"
                    value={initialBalance}
                    onChange={(e) => setInitialBalance(e.target.value)}
                    placeholder="e.g. 10000"
                    className="font-mono font-semibold"
                    required
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="onboard-description" className="text-xs font-semibold">
                    Notes / Description (Optional)
                  </Label>
                  <Textarea
                    id="onboard-description"
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional trading goals, risk rules, or market focus for this account..."
                    maxLength={240}
                  />
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/80 dark:border-white/[0.06] p-3.5 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300">
                <ShieldCheck className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                <span>
                  Your account balance, currency, and trades stay isolated to this account. You can add additional trading accounts anytime in Settings.
                </span>
              </div>

              <Button
                type="submit"
                disabled={isSubmitting}
                className="w-full h-11 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold text-sm rounded-xl gap-2 cursor-pointer"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Creating Account...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Create Trading Account & Enter Journal</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </Button>
            </form>
          </div>
        )}
      </div>

      <div className="w-full max-w-2xl mx-auto text-center text-[11px] text-slate-400 mt-6">
        Every trade in TradeVault is tied to a real trading account for accurate drawdown, equity, and risk analytics.
      </div>
    </div>
  );
}
