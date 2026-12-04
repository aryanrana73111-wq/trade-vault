import React, { useState, useEffect } from 'react';
import { Arena, WinningCriteria, TieBreakRule } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Label } from '@/components/ui/Input';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { updateCompetitionCapitalRules } from '@/lib/arenaService';
import {
  resolveMinimumTradingDaysRule,
  validateMinimumTradingDaysConfig
} from '@/lib/minimumTradingDays';
import {
  calculateCapitalPercentage,
  calculatePercentageFromAmount,
  getCurrencyDecimals,
  getCurrencySymbol,
  formatCurrencyWithSymbol,
  hasLegacyCapitalRuleMismatch
} from '@/lib/competitionRuleEngine';
import {
  X,
  Scale,
  AlertCircle,
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Lock
} from 'lucide-react';

interface EditCapitalRulesModalProps {
  isOpen: boolean;
  onClose: () => void;
  arena: Arena;
  onUpdated: () => void;
}

export function EditCapitalRulesModal({
  isOpen,
  onClose,
  arena,
  onUpdated
}: EditCapitalRulesModalProps) {
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const currency = arena.currency || 'USD';
  const decimals = getCurrencyDecimals(currency);
  const initialCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;

  const [startingCapital, setStartingCapital] = useState(initialCap.toString());
  const [profitTargetMode, setProfitTargetMode] = useState<'percent' | 'fixed'>(
    arena.profitTargetMode || 'percent'
  );
  const [profitTargetPercent, setProfitTargetPercent] = useState<string>(
    (arena.profitTargetPercent ?? 5).toString()
  );
  const [profitTargetAmount, setProfitTargetAmount] = useState<string>(
    (arena.profitTargetAmount ?? calculateCapitalPercentage(initialCap, arena.profitTargetPercent ?? 5, currency)).toFixed(decimals)
  );

  const [maxDrawdownMode, setMaxDrawdownMode] = useState<'percent' | 'fixed'>(
    arena.maxDrawdownMode || 'percent'
  );
  const [maxDrawdownPercent, setMaxDrawdownPercent] = useState<string>(
    (arena.maxDrawdownPercent ?? 5).toString()
  );
  const [maxDrawdownAmount, setMaxDrawdownAmount] = useState<string>(
    (arena.maxDrawdownAmount ?? calculateCapitalPercentage(initialCap, arena.maxDrawdownPercent ?? 5, currency)).toFixed(decimals)
  );

  const [dailyDrawdownEnabled, setDailyDrawdownEnabled] = useState<boolean>(
    arena.dailyDrawdownEnabled !== undefined ? arena.dailyDrawdownEnabled : true
  );
  const [dailyDrawdownMode, setDailyDrawdownMode] = useState<'percent' | 'fixed'>(
    arena.dailyDrawdownMode || 'percent'
  );
  const [dailyDrawdownPercent, setDailyDrawdownPercent] = useState<string>(
    (arena.dailyDrawdownPercent ?? 2).toString()
  );
  const [dailyDrawdownAmount, setDailyDrawdownAmount] = useState<string>(
    (arena.dailyDrawdownAmount ?? calculateCapitalPercentage(initialCap, arena.dailyDrawdownPercent ?? 2, currency)).toFixed(decimals)
  );

  const [minProfitTargetEnabled, setMinProfitTargetEnabled] = useState<boolean>(
    arena.minProfitTargetPercent !== undefined && arena.minProfitTargetPercent > 0
  );
  const [minProfitTargetPercent, setMinProfitTargetPercent] = useState<string>(
    (arena.minProfitTargetPercent ?? 3).toString()
  );
  const [minProfitTargetAmount, setMinProfitTargetAmount] = useState<string>(
    (arena.minProfitTargetAmount ?? calculateCapitalPercentage(initialCap, arena.minProfitTargetPercent ?? 3, currency)).toFixed(decimals)
  );

  const initialMtdRule = resolveMinimumTradingDaysRule(arena);
  const [winningCriteria, setWinningCriteria] = useState<WinningCriteria>(
    arena.winningCriteria || 'Profit Target'
  );
  const [tieBreakRule, setTieBreakRule] = useState<TieBreakRule>(
    arena.tieBreakRule || 'HIGHEST_WIN_RATE'
  );
  const [minTradingDaysEnabled, setMinTradingDaysEnabled] = useState<boolean>(initialMtdRule.enabled);
  const [minTradingDays, setMinTradingDays] = useState<string>(
    String(initialMtdRule.requiredDays || 3)
  );
  const [showConfirmSave, setShowConfirmSave] = useState(false);

  // Sync modal state whenever arena updates or modal opens (prevents stale cancelled edits)
  useEffect(() => {
    if (!isOpen) return;
    const curr = arena.currency || 'USD';
    const dec = getCurrencyDecimals(curr);
    const cap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
    const ptPct = arena.profitTargetPercent ?? 5;
    const mdPct = arena.maxDrawdownPercent ?? 5;
    const ddPct = arena.dailyDrawdownPercent ?? 2;
    const mptPct = arena.minProfitTargetPercent ?? 3;

    setError(null);
    setSuccess(false);
    setStartingCapital(cap.toString());
    setProfitTargetMode(arena.profitTargetMode || 'percent');
    setProfitTargetPercent(ptPct.toString());
    setProfitTargetAmount(
      (arena.profitTargetAmount ?? calculateCapitalPercentage(cap, ptPct, curr)).toFixed(dec)
    );
    setMaxDrawdownMode(arena.maxDrawdownMode || 'percent');
    setMaxDrawdownPercent(mdPct.toString());
    setMaxDrawdownAmount(
      (arena.maxDrawdownAmount ?? calculateCapitalPercentage(cap, mdPct, curr)).toFixed(dec)
    );
    setDailyDrawdownEnabled(arena.dailyDrawdownEnabled !== undefined ? arena.dailyDrawdownEnabled : true);
    setDailyDrawdownMode(arena.dailyDrawdownMode || 'percent');
    setDailyDrawdownPercent(ddPct.toString());
    setDailyDrawdownAmount(
      (arena.dailyDrawdownAmount ?? calculateCapitalPercentage(cap, ddPct, curr)).toFixed(dec)
    );
    setMinProfitTargetEnabled(arena.minProfitTargetPercent !== undefined && arena.minProfitTargetPercent > 0);
    setMinProfitTargetPercent(mptPct.toString());
    setMinProfitTargetAmount(
      (arena.minProfitTargetAmount ?? calculateCapitalPercentage(cap, mptPct, curr)).toFixed(dec)
    );
    setWinningCriteria(arena.winningCriteria || 'Profit Target');
    setTieBreakRule(arena.tieBreakRule || 'HIGHEST_WIN_RATE');
    const mtd = resolveMinimumTradingDaysRule(arena);
    setMinTradingDaysEnabled(mtd.enabled);
    setMinTradingDays(String(mtd.requiredDays || 3));
    setShowConfirmSave(false);
  }, [arena, isOpen]);

  if (!isOpen) return null;

  const parsedCapital = Math.max(0, parseFloat(startingCapital) || 0);
  const effectiveCap = parsedCapital > 0 ? parsedCapital : initialCap;
  const isHost = Boolean(user && arena.ownerId === user.uid);
  const hasEnded = arena.status === 'completed' || arena.status === 'closed' || arena.state === 'ENDED';
  const hasStarted = arena.status === 'active' && Date.now() >= (arena.startDate || 0);
  const isRulesLocked = hasEnded || (hasStarted && !arena.allowRuleChangesDuringCompetition);
  const showLegacyWarning = hasLegacyCapitalRuleMismatch(arena);

  const handleCapitalChange = (newCapStr: string) => {
    setStartingCapital(newCapStr);
    const cap = parseFloat(newCapStr);
    if (!isNaN(cap) && cap > 0) {
      const ptPct = parseFloat(profitTargetPercent) || 0;
      setProfitTargetAmount(calculateCapitalPercentage(cap, ptPct, currency).toFixed(decimals));
      const mdPct = parseFloat(maxDrawdownPercent) || 0;
      setMaxDrawdownAmount(calculateCapitalPercentage(cap, mdPct, currency).toFixed(decimals));
      const ddPct = parseFloat(dailyDrawdownPercent) || 0;
      setDailyDrawdownAmount(calculateCapitalPercentage(cap, ddPct, currency).toFixed(decimals));
      const mptPct = parseFloat(minProfitTargetPercent) || 0;
      setMinProfitTargetAmount(calculateCapitalPercentage(cap, mptPct, currency).toFixed(decimals));
    }
  };

  const handleProfitTargetPercentChange = (pctStr: string) => {
    setProfitTargetPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && effectiveCap > 0) {
      setProfitTargetAmount(calculateCapitalPercentage(effectiveCap, p, currency).toFixed(decimals));
    }
  };

  const handleProfitTargetAmountChange = (amtStr: string) => {
    setProfitTargetAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && effectiveCap > 0) {
      setProfitTargetPercent(calculatePercentageFromAmount(effectiveCap, a, currency).toString());
    }
  };

  const handleMaxDrawdownPercentChange = (pctStr: string) => {
    setMaxDrawdownPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && effectiveCap > 0) {
      setMaxDrawdownAmount(calculateCapitalPercentage(effectiveCap, p, currency).toFixed(decimals));
    }
  };

  const handleMaxDrawdownAmountChange = (amtStr: string) => {
    setMaxDrawdownAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && effectiveCap > 0) {
      setMaxDrawdownPercent(calculatePercentageFromAmount(effectiveCap, a, currency).toString());
    }
  };

  const handleDailyDrawdownPercentChange = (pctStr: string) => {
    setDailyDrawdownPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && effectiveCap > 0) {
      setDailyDrawdownAmount(calculateCapitalPercentage(effectiveCap, p, currency).toFixed(decimals));
    }
  };

  const handleDailyDrawdownAmountChange = (amtStr: string) => {
    setDailyDrawdownAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && effectiveCap > 0) {
      setDailyDrawdownPercent(calculatePercentageFromAmount(effectiveCap, a, currency).toString());
    }
  };

  const handleMinProfitTargetPercentChange = (pctStr: string) => {
    setMinProfitTargetPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && effectiveCap > 0) {
      setMinProfitTargetAmount(calculateCapitalPercentage(effectiveCap, p, currency).toFixed(decimals));
    }
  };

  const handleMinProfitTargetAmountChange = (amtStr: string) => {
    setMinProfitTargetAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && effectiveCap > 0) {
      setMinProfitTargetPercent(calculatePercentageFromAmount(effectiveCap, a, currency).toString());
    }
  };

  const maxDDPctNum = parseFloat(maxDrawdownPercent) || 0;
  const dailyDDPctNum = parseFloat(dailyDrawdownPercent) || 0;
  const isDailyDDInvalid = dailyDrawdownEnabled && dailyDDPctNum > maxDDPctNum;
  const isMaxDDInvalid = maxDDPctNum <= 0 || maxDDPctNum > 100;
  const isCapitalInvalid = parsedCapital <= 0;
  const competitionDurationDays = Math.max(
    1,
    arena.durationDays ||
      (arena.startDate && arena.endDate && arena.endDate > arena.startDate
        ? Math.ceil((arena.endDate - arena.startDate) / 86400000)
        : 14)
  );
  const mtdError = minTradingDaysEnabled
    ? validateMinimumTradingDaysConfig(
        true,
        Number(minTradingDays),
        competitionDurationDays
      )
    : null;
  const isMtdInvalid = minTradingDaysEnabled && Boolean(mtdError);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !isHost) {
      setError('Only the competition host is authorized to modify capital and percentage rules.');
      return;
    }
    if (isRulesLocked) {
      setError('Capital & winning criteria rules are locked because this competition has already started or ended.');
      return;
    }
    if (isCapitalInvalid) {
      setError('Starting capital must be greater than 0.');
      return;
    }
    if (isMaxDDInvalid) {
      setError('Maximum total drawdown must be between 0.1% and 100%.');
      return;
    }
    if (isDailyDDInvalid) {
      setError('Daily drawdown limit cannot exceed the maximum total drawdown.');
      return;
    }
    if (isMtdInvalid) {
      setError(mtdError || 'Invalid Minimum Trading Days value.');
      return;
    }

    setError(null);
    setShowConfirmSave(true);
  };

  const executeSaveRules = async () => {
    if (!user || !isHost) return;
    setIsSubmitting(true);
    setError(null);
    setSuccess(false);

    try {
      await updateCompetitionCapitalRules(
        arena.id,
        user.uid,
        {
          startingCapital: parsedCapital,
          currency,
          profitTargetPercent: profitTargetPercent !== '' ? parseFloat(profitTargetPercent) : undefined,
          profitTargetAmount: profitTargetAmount !== '' ? parseFloat(profitTargetAmount) : undefined,
          profitTargetMode,
          maxDrawdownPercent: maxDrawdownPercent !== '' ? parseFloat(maxDrawdownPercent) : undefined,
          maxDrawdownAmount: maxDrawdownAmount !== '' ? parseFloat(maxDrawdownAmount) : undefined,
          maxDrawdownMode,
          dailyDrawdownEnabled,
          dailyDrawdownPercent: dailyDrawdownEnabled && dailyDrawdownPercent !== '' ? parseFloat(dailyDrawdownPercent) : undefined,
          dailyDrawdownAmount: dailyDrawdownEnabled && dailyDrawdownAmount !== '' ? parseFloat(dailyDrawdownAmount) : undefined,
          dailyDrawdownMode,
          minProfitTargetPercent: minProfitTargetEnabled && minProfitTargetPercent !== '' ? parseFloat(minProfitTargetPercent) : undefined,
          minProfitTargetAmount: minProfitTargetEnabled && minProfitTargetAmount !== '' ? parseFloat(minProfitTargetAmount) : undefined,
          minTradingDaysEnabled,
          minTradingDays: minTradingDaysEnabled ? Math.floor(Number(minTradingDays)) : 0,
          winningCriteria,
          tieBreakRule
        },
        { displayName: user.displayName || 'Host' }
      );

      setShowConfirmSave(false);
      setSuccess(true);
      onUpdated();
      setTimeout(() => {
        onClose();
      }, 750);
    } catch (err: any) {
      console.error('Failed to update capital rules:', err);
      setError(err.message || 'Failed to update capital rules.');
      throw err;
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center justify-center font-bold">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                Edit Capital & Percentage Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {arena.name} • Host Security & Audit Mode
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 dark:text-rose-400" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        {success && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span className="flex-1">Capital & Percentage Rules updated successfully!</span>
          </div>
        )}

        {!isHost ? (
          <div className="p-8 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <Lock className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-200">Host Permissions Required</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Only the competition host ({arena.members[arena.ownerId]?.displayName || 'Creator'}) can configure competition capital bounds and risk rules.
            </p>
            <Button onClick={onClose} variant="outline" className="mt-2 text-xs">
              Close
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto">
            
            {/* Post-Start Rule Lock Banner */}
            {isRulesLocked && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/80 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2.5">
                <Lock className="w-4 h-4 flex-shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                <div>
                  <div className="font-bold">Rules Locked After Competition Start</div>
                  <p className="text-[11px] text-amber-700 dark:text-amber-200/80 mt-0.5">
                    {hasEnded
                      ? 'This competition has ended. Capital rules and winning criteria are permanently locked.'
                      : 'Eligibility, starting capital, drawdown limits, and winning criteria cannot be modified once trading has begun.'}
                  </p>
                </div>
              </div>
            )}

            {/* Legacy Fixed-Amount Migration Warning */}
            {showLegacyWarning && !isRulesLocked && (
              <div className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-700/60 text-indigo-800 dark:text-indigo-200 text-xs flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 flex-shrink-0 text-indigo-600 dark:text-indigo-400 mt-0.5" />
                <div>
                  <div className="font-bold">Legacy Fixed-Dollar Rule Detected</div>
                  <p className="text-[11px] text-indigo-700 dark:text-indigo-200/80 mt-0.5">
                    One or more thresholds on this competition do not match percentage calculations from original starting capital ({formatCurrencyWithSymbol(initialCap, currency)}). Saving will normalize and synchronize them.
                  </p>
                </div>
              </div>
            )}

            {/* Instant Calculation Preview Box */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/80 border border-slate-200 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Starting Capital</div>
                <div className="text-sm font-mono font-black text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrencyWithSymbol(parsedCapital, currency, 0)}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40">
                <div className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Profit Target</div>
                <div className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                  {formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency)}
                </div>
                <div className="text-[10px] text-emerald-600 dark:text-emerald-400/80 font-mono">({profitTargetPercent}%)</div>
              </div>
              <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40">
                <div className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400">Max Allowed Loss</div>
                <div className="text-sm font-mono font-black text-rose-700 dark:text-rose-300 mt-0.5">
                  {formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency)}
                </div>
                <div className="text-[10px] text-rose-600 dark:text-rose-400/80 font-mono">({maxDrawdownPercent}%)</div>
              </div>
              <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40">
                <div className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">Daily Loss Limit</div>
                {dailyDrawdownEnabled ? (
                  <>
                    <div className="text-sm font-mono font-black text-amber-700 dark:text-amber-300 mt-0.5">
                      {formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency)}
                    </div>
                    <div className="text-[10px] text-amber-600 dark:text-amber-400/80 font-mono">({dailyDrawdownPercent}%)</div>
                  </>
                ) : (
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 mt-2">Disabled</div>
                )}
              </div>
            </div>

            {/* Validation Warnings */}
            {isDailyDDInvalid && (
              <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-600 dark:text-rose-400" />
                <span>Daily drawdown limit ({dailyDrawdownPercent}%) cannot exceed maximum total drawdown ({maxDrawdownPercent}%).</span>
              </div>
            )}

            {/* Starting Capital Input */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Starting Capital ({currency})</Label>
                <span className="text-[11px] font-mono text-[var(--accent)] font-semibold">
                  {formatCurrencyWithSymbol(parsedCapital, currency, 0)}
                </span>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  {getCurrencySymbol(currency)}
                </span>
                <Input
                  type="number"
                  min="100"
                  step="100"
                  value={startingCapital}
                  onChange={(e) => handleCapitalChange(e.target.value)}
                  placeholder="5000"
                  className="pl-8 font-mono font-semibold"
                  required
                />
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Base balance from which percentage targets and drawdown dollar limits are calculated.
              </p>
            </div>

            {/* Synchronized Rules Matrix */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Profit Target */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Profit Target</Label>
                  <div className="inline-flex rounded-md p-0.5 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setProfitTargetMode('percent')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                        profitTargetMode === 'percent'
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfitTargetMode('fixed')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                        profitTargetMode === 'fixed'
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {getCurrencySymbol(currency)}
                    </button>
                  </div>
                </div>
                {profitTargetMode === 'percent' ? (
                  <div className="relative">
                    <Input
                      type="number"
                      step="0.5"
                      min="0.1"
                      value={profitTargetPercent}
                      onChange={(e) => handleProfitTargetPercentChange(e.target.value)}
                      placeholder="5.0"
                      className="pr-7 font-mono font-semibold"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">%</span>
                  </div>
                ) : (
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{getCurrencySymbol(currency)}</span>
                    <Input
                      type="number"
                      step="25"
                      min="1"
                      value={profitTargetAmount}
                      onChange={(e) => handleProfitTargetAmountChange(e.target.value)}
                      placeholder="250"
                      className="pl-7 font-mono font-semibold"
                    />
                  </div>
                )}
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Calculated Target:</span>
                  <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency, 2)}
                  </span>
                </div>
              </div>

              {/* Maximum Drawdown */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Max Total Drawdown</Label>
                  <div className="inline-flex rounded-md p-0.5 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setMaxDrawdownMode('percent')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                        maxDrawdownMode === 'percent'
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaxDrawdownMode('fixed')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                        maxDrawdownMode === 'fixed'
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {getCurrencySymbol(currency)}
                    </button>
                  </div>
                </div>
                {maxDrawdownMode === 'percent' ? (
                  <div className="relative">
                    <Input
                      type="number"
                      step="0.5"
                      min="0.1"
                      max="100"
                      value={maxDrawdownPercent}
                      onChange={(e) => handleMaxDrawdownPercentChange(e.target.value)}
                      placeholder="5.0"
                      className="pr-7 font-mono font-semibold"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">%</span>
                  </div>
                ) : (
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{getCurrencySymbol(currency)}</span>
                    <Input
                      type="number"
                      step="25"
                      min="1"
                      value={maxDrawdownAmount}
                      onChange={(e) => handleMaxDrawdownAmountChange(e.target.value)}
                      placeholder="250"
                      className="pl-7 font-mono font-semibold"
                    />
                  </div>
                )}
                <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Max Allowed Loss:</span>
                  <span className="font-mono font-semibold text-rose-600 dark:text-rose-400">
                    {formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency, 2)}
                  </span>
                </div>
              </div>

              {/* Daily Drawdown */}
              <div className={`p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border transition-all space-y-2 ${dailyDrawdownEnabled ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200/60 dark:border-slate-800/50 opacity-60'}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      id="edit-enable-daily-dd"
                      checked={dailyDrawdownEnabled}
                      onChange={(e) => setDailyDrawdownEnabled(e.target.checked)}
                      className="rounded accent-[var(--accent)] focus:ring-[var(--accent)] w-3.5 h-3.5"
                    />
                    <Label htmlFor="edit-enable-daily-dd" className="text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                      Daily Loss Limit
                    </Label>
                  </div>
                  {dailyDrawdownEnabled && (
                    <div className="inline-flex rounded-md p-0.5 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => setDailyDrawdownMode('percent')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                          dailyDrawdownMode === 'percent'
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setDailyDrawdownMode('fixed')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                          dailyDrawdownMode === 'fixed'
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        {getCurrencySymbol(currency)}
                      </button>
                    </div>
                  )}
                </div>
                {dailyDrawdownEnabled ? (
                  <>
                    {dailyDrawdownMode === 'percent' ? (
                      <div className="relative">
                        <Input
                          type="number"
                          step="0.5"
                          min="0.1"
                          value={dailyDrawdownPercent}
                          onChange={(e) => handleDailyDrawdownPercentChange(e.target.value)}
                          placeholder="2.0"
                          className="pr-7 font-mono font-semibold"
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">%</span>
                      </div>
                    ) : (
                      <div className="relative">
                        <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{getCurrencySymbol(currency)}</span>
                        <Input
                          type="number"
                          step="25"
                          min="1"
                          value={dailyDrawdownAmount}
                          onChange={(e) => handleDailyDrawdownAmountChange(e.target.value)}
                          placeholder="100"
                          className="pl-7 font-mono font-semibold"
                        />
                      </div>
                    )}
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                      <span>Daily Loss Limit:</span>
                      <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                        {formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency, 2)}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-slate-500 py-4 text-center italic">
                    Daily drawdown tracking disabled
                  </div>
                )}
              </div>
            </div>

            {/* Minimum Profit Target */}
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="edit-enable-min-target"
                    checked={minProfitTargetEnabled}
                    onChange={(e) => setMinProfitTargetEnabled(e.target.checked)}
                    className="rounded accent-[var(--accent)] focus:ring-[var(--accent)] w-3.5 h-3.5"
                  />
                  <Label htmlFor="edit-enable-min-target" className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Enable Minimum Profit Target Threshold
                  </Label>
                </div>
                {minProfitTargetEnabled && (
                  <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                    ≈ {formatCurrencyWithSymbol(parseFloat(minProfitTargetAmount) || 0, currency, 2)}
                  </span>
                )}
              </div>
              {minProfitTargetEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="relative">
                    <Input
                      type="number"
                      step="0.5"
                      min="0.1"
                      value={minProfitTargetPercent}
                      onChange={(e) => handleMinProfitTargetPercentChange(e.target.value)}
                      placeholder="3.0"
                      className="pr-7 text-xs font-mono font-semibold"
                    />
                    <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">%</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">{getCurrencySymbol(currency)}</span>
                    <Input
                      type="number"
                      step="25"
                      min="1"
                      value={minProfitTargetAmount}
                      onChange={(e) => handleMinProfitTargetAmountChange(e.target.value)}
                      placeholder="150"
                      className="pl-7 text-xs font-mono font-semibold"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Winning Criteria */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Winning Criteria</Label>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Podium victory determination method</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {(
                  [
                    {
                      id: 'Profit Target',
                      title: 'Method A: Profit Target',
                      desc: 'First participant reaching target within maximum allowed drawdown'
                    },
                    {
                      id: 'Highest Return at Competition End',
                      title: 'Method B: Highest Return',
                      desc: 'Highest percentage return at closing date without disqualification'
                    },
                    {
                      id: 'Profit Target + Risk Compliance',
                      title: 'Method C: Target + Compliance',
                      desc: 'Reaches target with 0 drawdown infractions and meets min trades'
                    }
                  ] as const
                ).map((crit) => (
                  <button
                    key={crit.id}
                    type="button"
                    disabled={isRulesLocked}
                    onClick={() => setWinningCriteria(crit.id)}
                    className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between ${
                      winningCriteria === crit.id
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-slate-900 dark:text-slate-100 font-bold ring-2 ring-[var(--accent-ring)]'
                        : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 text-slate-700 dark:text-slate-300'
                    } ${isRulesLocked ? 'opacity-60 cursor-not-allowed' : ''}`}
                  >
                    <div className="text-xs font-semibold">{crit.title}</div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {crit.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Tie-Break Rule */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700 dark:text-slate-200">Tie-Break Rule</Label>
              <select
                value={tieBreakRule}
                disabled={isRulesLocked}
                onChange={(e) => setTieBreakRule(e.target.value as TieBreakRule)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium text-slate-900 dark:text-slate-100 disabled:opacity-60"
              >
                <option value="HIGHEST_WIN_RATE">Highest Win Rate</option>
                <option value="LOWEST_DRAWDOWN">Lowest Max Drawdown</option>
                <option value="EARLIEST_TARGET">Earliest Completion Timestamp</option>
                <option value="MOST_TRADES">Most Verified Trades</option>
              </select>
            </div>

            {/* Minimum Trading Days Requirement */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id="edit-enable-min-trading-days"
                    disabled={isRulesLocked}
                    checked={minTradingDaysEnabled}
                    onChange={(e) => setMinTradingDaysEnabled(e.target.checked)}
                    className="rounded accent-[var(--accent)] focus:ring-[var(--accent)] w-3.5 h-3.5"
                  />
                  <Label htmlFor="edit-enable-min-trading-days" className="cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <CalendarDays className="w-3.5 h-3.5 text-[var(--accent)]" />
                    Minimum Trading Days Requirement
                  </Label>
                </div>
                {minTradingDaysEnabled && (
                  <span className="text-[11px] font-mono text-[var(--accent)] font-semibold">
                    {minTradingDays || 0} / {competitionDurationDays}d max
                  </span>
                )}
              </div>
              {minTradingDaysEnabled && (
                <div className="space-y-1.5 pt-1">
                  <Input
                    type="number"
                    min="1"
                    max={competitionDurationDays}
                    step="1"
                    disabled={isRulesLocked}
                    value={minTradingDays}
                    onChange={(e) => setMinTradingDays(e.target.value)}
                    placeholder="e.g. 5"
                    className="text-xs font-mono font-semibold"
                  />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Counts unique eligible calendar dates in competition timezone ({arena.timezone || 'UTC'}).
                  </p>
                  {isMtdInvalid && mtdError && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">{mtdError}</p>
                  )}
                </div>
              )}
            </div>

            {/* Footer Buttons */}
            <div className="flex justify-between items-center pt-3 border-t border-slate-200 dark:border-slate-800">
              <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isRulesLocked || isSubmitting || isDailyDDInvalid || isMaxDDInvalid || isCapitalInvalid || isMtdInvalid}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] min-w-[150px]"
              >
                {isRulesLocked ? 'Rules Locked' : isSubmitting ? 'Saving Rules...' : 'Save Capital Rules'}
              </Button>
            </div>
          </form>
        )}
      </div>

      <ConfirmDialog
        isOpen={showConfirmSave}
        onClose={() => setShowConfirmSave(false)}
        onConfirm={executeSaveRules}
        title="Save Competition Rule Changes?"
        description="Participant eligibility and leaderboard evaluation will recalculate immediately. Opted-in participants will be notified."
        confirmLabel="Confirm & Save"
        variant="warning"
        isLoading={isSubmitting}
        details={[
          { label: 'Starting Capital', value: formatCurrencyWithSymbol(parsedCapital, currency, 0) },
          { label: 'Profit Target', value: `${profitTargetPercent}% (${formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency)})` },
          { label: 'Max Drawdown', value: `${maxDrawdownPercent}%` },
          {
            label: 'Min Trading Days',
            value: minTradingDaysEnabled ? `${minTradingDays} unique day(s)` : 'Disabled'
          },
          { label: 'Winning Criteria', value: winningCriteria }
        ]}
      />
    </div>
  );
}
