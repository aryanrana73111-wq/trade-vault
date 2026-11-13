import React, { useState, useRef, useEffect } from 'react';
import {
  ChevronDown,
  Wallet,
  Check,
  Sparkles,
  Building2,
  ShieldCheck,
  Plus,
  X,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { Dashboard } from '@/types';
import { formatCurrency } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';

export interface MobileDashboardAccountSwitcherProps {
  dashboards: Dashboard[];
  activeDashboard: Dashboard | null;
  selectedAccountId: string;
  onSelectAccount: (accountId: string, dashboard?: Dashboard | null) => void;
  availableAccounts?: string[];
}

const SUPPORTED_CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'CHF'] as const;

export const MobileDashboardAccountSwitcher: React.FC<MobileDashboardAccountSwitcherProps> = ({
  dashboards = [],
  activeDashboard,
  selectedAccountId,
  onSelectAccount,
  availableAccounts = [],
}) => {
  const { createDashboard } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Mobile Create Account modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [currency, setCurrency] = useState<string>('USD');
  const [startingBalance, setStartingBalance] = useState<string>('10000');
  const [switchImmediately, setSwitchImmediately] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const activeName = (() => {
    if (selectedAccountId === 'ALL') return 'All Accounts';
    if (selectedAccountId === 'MANUAL') return 'Manual Trades';
    if (activeDashboard) return activeDashboard.name;
    const foundDash = dashboards.find((d) => d.id === selectedAccountId);
    if (foundDash) return foundDash.name;
    return selectedAccountId || 'Default Account';
  })();

  const activeBalance = (() => {
    const b = activeDashboard?.balance ?? activeDashboard?.startingBalance;
    if (typeof b === 'number') {
      return formatCurrency(b, activeDashboard?.currency || 'USD');
    }
    const foundDash = dashboards.find((d) => d.id === selectedAccountId);
    const fb = foundDash?.balance ?? foundDash?.startingBalance;
    if (typeof fb === 'number') {
      return formatCurrency(fb, foundDash?.currency || 'USD');
    }
    return null;
  })();

  const activeCurrency = activeDashboard?.currency || 'USD';

  const openCreateModal = () => {
    setIsOpen(false);
    setAccountName('');
    setCurrency(activeDashboard?.currency || 'USD');
    setStartingBalance('10000');
    setSwitchImmediately(true);
    setFormError(null);
    setIsCreateOpen(true);
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isCreating) return;

    const trimmed = accountName.trim();
    if (!trimmed) {
      setFormError('Please enter an account name.');
      return;
    }
    if (trimmed.length > 48) {
      setFormError('Account name must be 48 characters or fewer.');
      return;
    }

    const normalizedTarget = trimmed.toLowerCase();
    const isDuplicate =
      dashboards.some((d) => d.name.trim().toLowerCase() === normalizedTarget) ||
      availableAccounts.some((a) => a.trim().toLowerCase() === normalizedTarget);
    if (isDuplicate) {
      setFormError(`An account named "${trimmed}" already exists.`);
      return;
    }

    const parsedBalance = Number(startingBalance);
    if (!Number.isFinite(parsedBalance) || parsedBalance <= 0) {
      setFormError('Starting balance must be greater than 0.');
      return;
    }

    setFormError(null);
    setIsCreating(true);
    try {
      const created = await createDashboard(trimmed, currency, parsedBalance);
      if (switchImmediately && created) {
        onSelectAccount(created.id, created);
      }
      setIsCreateOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Unable to create account. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div
      ref={dropdownRef}
      className="mobile-dashboard-account-switcher md:hidden mb-4 relative z-30"
      aria-label="Mobile Trading Account Switcher"
    >
      {/* Compact single-row Account Switcher + "+ Create Account" action */}
      <div className="flex items-stretch gap-2">
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          style={{
            borderColor: 'var(--accent-border)',
            boxShadow: '0 4px 20px var(--accent-soft)',
          }}
          className="flex-1 min-w-0 text-left px-3 py-2.5 rounded-xl bg-gradient-to-r from-slate-900/95 via-slate-900/90 to-slate-900/95 border active:scale-[0.99] transition-all flex items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent-border)',
                color: 'var(--accent)',
              }}
              className="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 shadow-inner"
            >
              <Wallet className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span
                  style={{ color: 'var(--accent)' }}
                  className="text-[9px] font-bold uppercase tracking-wider truncate"
                >
                  Account
                </span>
                <span className="inline-flex items-center px-1.5 rounded-full text-[9px] font-semibold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 shrink-0">
                  Live
                </span>
              </div>
              <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                <span className="truncate">{activeName}</span>
                {activeBalance && (
                  <span className="text-[11px] font-mono font-medium text-emerald-400 shrink-0">
                    {activeBalance}
                  </span>
                )}
              </div>
            </div>
          </div>

          <ChevronDown
            style={{ color: 'var(--accent)' }}
            className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {/* Mobile Quick "+ Create Account" Button */}
        <button
          type="button"
          onClick={openCreateModal}
          aria-label="Create Account"
          style={{
            backgroundColor: 'var(--accent-soft)',
            borderColor: 'var(--accent-border)',
            color: 'var(--accent)',
          }}
          className="shrink-0 px-3 py-2 rounded-xl border font-bold text-xs flex items-center gap-1 active:scale-95 transition-transform whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>Create Account</span>
        </button>
      </div>

      {/* Dropdown menu */}
      {isOpen && (
        <div
          style={{ borderColor: 'var(--accent-border)' }}
          className="absolute top-full left-0 right-0 mt-2 p-2 rounded-xl bg-slate-900/98 dark:bg-[#0c1222]/98 border shadow-2xl backdrop-blur-xl z-50 animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="px-2 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 border-b border-white/5 flex items-center justify-between">
            <span>Select Account Scope</span>
            <span
              style={{ color: 'var(--accent)' }}
              className="flex items-center gap-1 text-[10px] lowercase font-normal"
            >
              <Sparkles className="w-2.5 h-2.5" /> updates live metrics
            </span>
          </div>

          <div className="max-h-64 overflow-y-auto mt-1 space-y-1 overscroll-contain">
            <button
              type="button"
              onClick={() => {
                onSelectAccount('ALL', null);
                setIsOpen(false);
              }}
              style={
                selectedAccountId === 'ALL'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }
                  : undefined
              }
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left text-xs transition-colors ${
                selectedAccountId === 'ALL'
                  ? 'border font-bold'
                  : 'text-slate-300 hover:bg-white/5 active:bg-white/10'
              }`}
            >
              <div className="flex items-center gap-2 truncate">
                <Building2 style={{ color: 'var(--accent)' }} className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">All Accounts (Consolidated)</span>
              </div>
              {selectedAccountId === 'ALL' && (
                <Check style={{ color: 'var(--accent)' }} className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>

            {dashboards.map((dash) => {
              const isSelected = selectedAccountId === dash.id;
              return (
                <button
                  key={dash.id}
                  type="button"
                  onClick={() => {
                    onSelectAccount(dash.id, dash);
                    setIsOpen(false);
                  }}
                  style={
                    isSelected
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent)',
                        }
                      : undefined
                  }
                  className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-left text-xs transition-colors ${
                    isSelected
                      ? 'border font-bold'
                      : 'text-slate-300 hover:bg-white/5 active:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate min-w-0">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="truncate">{dash.name}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {typeof (dash.balance ?? dash.startingBalance) === 'number' && (
                      <span className="text-[11px] font-mono text-emerald-400 font-medium">
                        {formatCurrency((dash.balance ?? dash.startingBalance)!, dash.currency || activeCurrency)}
                      </span>
                    )}
                    {isSelected && <Check style={{ color: 'var(--accent)' }} className="w-3.5 h-3.5" />}
                  </div>
                </button>
              );
            })}

            {availableAccounts
              .filter(
                (acc) =>
                  acc !== 'ALL' &&
                  acc !== 'Default' &&
                  !dashboards.some((d) => d.id === acc || d.name === acc)
              )
              .map((acc) => {
                const isSelected = selectedAccountId === acc;
                return (
                  <button
                    key={acc}
                    type="button"
                    onClick={() => {
                      onSelectAccount(acc, null);
                      setIsOpen(false);
                    }}
                    style={
                      isSelected
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            borderColor: 'var(--accent-border)',
                            color: 'var(--accent)',
                          }
                        : undefined
                    }
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left text-xs transition-colors ${
                      isSelected
                        ? 'border font-bold'
                        : 'text-slate-300 hover:bg-white/5 active:bg-white/10'
                    }`}
                  >
                    <span className="truncate">{acc}</span>
                    {isSelected && <Check style={{ color: 'var(--accent)' }} className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })}
          </div>

          <div className="mt-2 pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={openCreateModal}
              style={{
                backgroundColor: 'var(--accent-soft)',
                color: 'var(--accent)',
              }}
              className="w-full py-2 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create New Account</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile Create Account Drawer / Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-[9999] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-create-account-title"
        >
          <div className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white dark:bg-[#131926] border border-slate-200 dark:border-white/10 shadow-2xl p-4 pb-6 space-y-4 animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <div
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                  className="w-8 h-8 rounded-lg flex items-center justify-center"
                >
                  <Wallet className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="mobile-create-account-title"
                    className="text-sm font-bold text-slate-900 dark:text-white"
                  >
                    Create Trading Account
                  </h2>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Add a dedicated account for isolated metrics
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isCreating && setIsCreateOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleCreateAccount} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Account Name
                </label>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  placeholder="e.g. FTMO 100k Funded"
                  maxLength={48}
                  disabled={isCreating}
                  className="w-full px-3 py-2.5 rounded-xl border text-sm"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Currency
                  </label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    disabled={isCreating}
                    className="w-full px-3 py-2.5 rounded-xl border text-sm"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Starting Balance
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="any"
                    value={startingBalance}
                    onChange={(e) => setStartingBalance(e.target.value)}
                    disabled={isCreating}
                    className="w-full px-3 py-2.5 rounded-xl border text-sm font-mono"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={switchImmediately}
                  onChange={(e) => setSwitchImmediately(e.target.checked)}
                  disabled={isCreating}
                  className="w-4 h-4 rounded"
                />
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Switch to new account immediately
                </span>
              </label>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(false)}
                  disabled={isCreating}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="primary-button flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  {isCreating ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Creating...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" />
                      <span>Create Account</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
