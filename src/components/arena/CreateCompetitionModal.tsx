import React, { useMemo, useState } from 'react';
import { collection, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { Arena, CompetitionScoringMode, CompetitionVisibility, PrivacyMode, FairPlayMode, WinningCriteria } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { createCompetition } from '@/lib/arenaService';
import { getVisibilityDescription } from '@/lib/arenaVisibility';
import {
  CompetitionImageUploader,
  type UploadedCompetitionImageValue
} from '@/components/arena/CompetitionImageUploader';
import {
  calculateCapitalPercentage,
  calculatePercentageFromAmount,
  getCurrencySymbol,
  formatCurrencyWithSymbol
} from '@/lib/competitionRuleEngine';
import {
  X,
  Trophy,
  Copy,
  Check,
  Globe,
  Lock,
  AlertCircle,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Percent,
  DollarSign,
  Scale
} from 'lucide-react';

interface CreateCompetitionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreated: (arena: Arena) => void;
}

export function CreateCompetitionModal({
  isOpen,
  onClose,
  onCreated
}: CreateCompetitionModalProps) {
  const { user } = useAuth();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const preGeneratedArenaId = useMemo(() => doc(collection(db, 'arenas')).id, [isOpen]);

  // Success state with generated code
  const [createdArena, setCreatedArena] = useState<Arena | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Step 1: Basics & Capital
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<CompetitionVisibility>('private');
  const [posterUpload, setPosterUpload] = useState<UploadedCompetitionImageValue | null>(null);
  const [pendingPosterUpload, setPendingPosterUpload] = useState(false);
  const [durationDays, setDurationDays] = useState(14);
  const [startingBalance, setStartingBalance] = useState('5000');
  const [currency, setCurrency] = useState('USD');
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );

  // Step 2: Scoring, Winning Criteria & Percentage/Fixed Risk Rules
  const [scoringMode, setScoringMode] = useState<CompetitionScoringMode>('Total R');
  const [winningCriteria, setWinningCriteria] = useState<WinningCriteria>('Profit Target');
  const [fairPlayMode, setFairPlayMode] = useState<FairPlayMode>('Fair Play');
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('Standard');
  const [minTrades, setMinTrades] = useState(5);
  const [maxRiskPercent, setMaxRiskPercent] = useState('2.0');

  // Profit Target Rule (% & $)
  const [profitTargetMode, setProfitTargetMode] = useState<'percent' | 'fixed'>('percent');
  const [profitTargetPercent, setProfitTargetPercent] = useState<string>('5');
  const [profitTargetAmount, setProfitTargetAmount] = useState<string>('250');

  // Max Drawdown Rule (% & $)
  const [maxDrawdownMode, setMaxDrawdownMode] = useState<'percent' | 'fixed'>('percent');
  const [maxDrawdownPercent, setMaxDrawdownPercent] = useState<string>('5');
  const [maxDrawdownAmount, setMaxDrawdownAmount] = useState<string>('250');

  // Daily Drawdown Rule (% & $)
  const [dailyDrawdownEnabled, setDailyDrawdownEnabled] = useState<boolean>(true);
  const [dailyDrawdownMode, setDailyDrawdownMode] = useState<'percent' | 'fixed'>('percent');
  const [dailyDrawdownPercent, setDailyDrawdownPercent] = useState<string>('2');
  const [dailyDrawdownAmount, setDailyDrawdownAmount] = useState<string>('100');

  // Minimum Profit Target (% & $)
  const [minProfitTargetEnabled, setMinProfitTargetEnabled] = useState<boolean>(false);
  const [minProfitTargetPercent, setMinProfitTargetPercent] = useState<string>('3');
  const [minProfitTargetAmount, setMinProfitTargetAmount] = useState<string>('150');

  // Keep rule amounts and percentages synchronized when starting capital changes
  const parsedCapital = Math.max(0, parseFloat(startingBalance) || 5000);

  const handleCapitalChange = (newCapStr: string) => {
    setStartingBalance(newCapStr);
    const cap = parseFloat(newCapStr);
    if (!isNaN(cap) && cap > 0) {
      // Recalculate amounts based on active percentages
      const ptPct = parseFloat(profitTargetPercent) || 0;
      setProfitTargetAmount(calculateCapitalPercentage(cap, ptPct).toFixed(2));
      const mdPct = parseFloat(maxDrawdownPercent) || 0;
      setMaxDrawdownAmount(calculateCapitalPercentage(cap, mdPct).toFixed(2));
      const ddPct = parseFloat(dailyDrawdownPercent) || 0;
      setDailyDrawdownAmount(calculateCapitalPercentage(cap, ddPct).toFixed(2));
      const mptPct = parseFloat(minProfitTargetPercent) || 0;
      setMinProfitTargetAmount(calculateCapitalPercentage(cap, mptPct).toFixed(2));
    }
  };

  const handleProfitTargetPercentChange = (pctStr: string) => {
    setProfitTargetPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && parsedCapital > 0) {
      const amt = calculateCapitalPercentage(parsedCapital, p);
      setProfitTargetAmount(amt.toFixed(2));
    }
  };

  const handleProfitTargetAmountChange = (amtStr: string) => {
    setProfitTargetAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && parsedCapital > 0) {
      const pct = calculatePercentageFromAmount(parsedCapital, a);
      setProfitTargetPercent(pct.toString());
    }
  };

  const handleMaxDrawdownPercentChange = (pctStr: string) => {
    setMaxDrawdownPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && parsedCapital > 0) {
      const amt = calculateCapitalPercentage(parsedCapital, p);
      setMaxDrawdownAmount(amt.toFixed(2));
    }
  };

  const handleMaxDrawdownAmountChange = (amtStr: string) => {
    setMaxDrawdownAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && parsedCapital > 0) {
      const pct = calculatePercentageFromAmount(parsedCapital, a);
      setMaxDrawdownPercent(pct.toString());
    }
  };

  const handleDailyDrawdownPercentChange = (pctStr: string) => {
    setDailyDrawdownPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && parsedCapital > 0) {
      const amt = calculateCapitalPercentage(parsedCapital, p);
      setDailyDrawdownAmount(amt.toFixed(2));
    }
  };

  const handleDailyDrawdownAmountChange = (amtStr: string) => {
    setDailyDrawdownAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && parsedCapital > 0) {
      const pct = calculatePercentageFromAmount(parsedCapital, a);
      setDailyDrawdownPercent(pct.toString());
    }
  };

  const handleMinProfitTargetPercentChange = (pctStr: string) => {
    setMinProfitTargetPercent(pctStr);
    const p = parseFloat(pctStr);
    if (!isNaN(p) && p >= 0 && parsedCapital > 0) {
      const amt = calculateCapitalPercentage(parsedCapital, p);
      setMinProfitTargetAmount(amt.toFixed(2));
    }
  };

  const handleMinProfitTargetAmountChange = (amtStr: string) => {
    setMinProfitTargetAmount(amtStr);
    const a = parseFloat(amtStr);
    if (!isNaN(a) && a >= 0 && parsedCapital > 0) {
      const pct = calculatePercentageFromAmount(parsedCapital, a);
      setMinProfitTargetPercent(pct.toString());
    }
  };

  // Inline validation for capital rules
  const maxDDPctNum = parseFloat(maxDrawdownPercent) || 0;
  const dailyDDPctNum = parseFloat(dailyDrawdownPercent) || 0;
  const isDailyDDInvalid = dailyDrawdownEnabled && dailyDDPctNum > maxDDPctNum;
  const isMaxDDInvalid = maxDDPctNum <= 0 || maxDDPctNum > 100;
  const isCapitalInvalid = parsedCapital <= 0;

  // Step 3: Permissions & Review
  const [permissions, setPermissions] = useState({
    profile: true,
    performance: true,
    tradeDetails: true,
    research: true,
    psychology: true,
    screenshots: true
  });

  if (!isOpen) return null;

  const handleCopyCodeOnly = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !user) return;

    if (isCapitalInvalid) {
      setError('Starting capital must be greater than 0.');
      return;
    }
    if (isMaxDDInvalid) {
      setError('Maximum drawdown must be between 0.1% and 100%.');
      return;
    }
    if (isDailyDDInvalid) {
      setError('Daily drawdown limit cannot exceed the maximum total drawdown.');
      return;
    }

    if (pendingPosterUpload) {
      setError('Please wait for your poster upload to complete.');
      return;
    }

    setIsSubmitting(true);
    setError(null);
    try {
      const arena = await createCompetition({
        id: preGeneratedArenaId,
        ownerId: user.uid,
        name: name.trim(),
        description: description.trim(),
        visibility,
        posterUrl: posterUpload?.url,
        posterStoragePath: posterUpload?.storagePath,
        posterMeta: posterUpload?.meta,
        durationDays,
        currency,
        startingBalance: parsedCapital,
        startingCapital: parsedCapital,
        scoringMode,
        winningCriteria,
        profitTargetPercent: profitTargetPercent ? parseFloat(profitTargetPercent) : undefined,
        profitTargetAmount: profitTargetAmount ? parseFloat(profitTargetAmount) : undefined,
        profitTargetMode,
        maxDrawdownPercent: maxDrawdownPercent ? parseFloat(maxDrawdownPercent) : undefined,
        maxDrawdownAmount: maxDrawdownAmount ? parseFloat(maxDrawdownAmount) : undefined,
        maxDrawdownMode,
        dailyDrawdownEnabled,
        dailyDrawdownPercent: dailyDrawdownEnabled && dailyDrawdownPercent ? parseFloat(dailyDrawdownPercent) : undefined,
        dailyDrawdownAmount: dailyDrawdownEnabled && dailyDrawdownAmount ? parseFloat(dailyDrawdownAmount) : undefined,
        dailyDrawdownMode,
        minProfitTargetPercent: minProfitTargetEnabled && minProfitTargetPercent ? parseFloat(minProfitTargetPercent) : undefined,
        minProfitTargetAmount: minProfitTargetEnabled && minProfitTargetAmount ? parseFloat(minProfitTargetAmount) : undefined,
        privacyMode,
        fairPlayMode,
        timezone,
        maxMembers: undefined,
        minTrades: minTrades > 0 ? minTrades : 3,
        // No market or session restrictions: All markets and all sessions supported
        allowedMarkets: [],
        allowedSessions: [],
        riskLimits: {
          maxRiskPercentPerTrade: parseFloat(maxRiskPercent) || 2.0
        },
        initialPermissions: permissions,
        ownerDisplayName: user.displayName || 'Competition Host',
        ownerPhotoURL: user.photoURL || undefined
      });

      setCreatedArena(arena);
    } catch (err: any) {
      console.error('Failed to create competition:', err);
      setError(err.message || 'Failed to create competition.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleFinishAndEnter = () => {
    if (createdArena) {
      onCreated(createdArena);
      onClose();
    }
  };

  // SUCCESS VIEW: Copy Only Code & Enter Arena
  if (createdArena) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-md overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200 p-6 text-center space-y-5">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Competition Created!
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">{createdArena.name}</span> is ready for traders.
            </p>
          </div>

          {/* Code Box with STRICT RAW CODE COPY */}
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Competition Joining Code
            </span>
            <div className="text-2xl sm:text-3xl font-mono font-black text-[var(--accent)] tracking-wider select-all">
              {createdArena.code}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Share this code with other traders to invite them to compete.
            </p>

            <Button
              type="button"
              onClick={() => handleCopyCodeOnly(createdArena.code)}
              className={`w-full py-2.5 h-11 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                copiedCode
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)]'
              }`}
            >
              {copiedCode ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Competition code copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>COPY CODE</span>
                </>
              )}
            </Button>
          </div>

          <div className="pt-2">
            <Button
              type="button"
              onClick={handleFinishAndEnter}
              variant="outline"
              className="w-full h-11 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5"
            >
              <span>Enter Competition Arena</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full max-w-2xl overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 gap-3">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center font-bold flex-shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                Create Competition Arena
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Step {step} of 3 • {step === 1 ? 'Arena & Capital' : step === 2 ? 'Scoring & Risk' : 'Review & Launch'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex-shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mx-4 sm:mx-6 mt-4 p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span className="flex-1">{error}</span>
          </div>
        )}

        {/* Step Indicator */}
        <div className="grid grid-cols-3 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-center">
          <button
            type="button"
            onClick={() => setStep(1)}
            className={`py-2.5 px-1 truncate transition-colors ${
              step === 1
                ? 'border-b-2 border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            1. Arena & Capital
          </button>
          <button
            type="button"
            onClick={() => name.trim() && setStep(2)}
            disabled={!name.trim()}
            className={`py-2.5 px-1 truncate transition-colors ${
              step === 2
                ? 'border-b-2 border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-slate-400 hover:text-slate-600 disabled:opacity-40'
            }`}
          >
            2. Scoring & Risk
          </button>
          <button
            type="button"
            onClick={() => name.trim() && setStep(3)}
            disabled={!name.trim()}
            className={`py-2.5 px-1 truncate transition-colors ${
              step === 3
                ? 'border-b-2 border-[var(--accent)] text-[var(--accent)] bg-[var(--accent-soft)]'
                : 'text-slate-400 hover:text-slate-600 disabled:opacity-40'
            }`}
          >
            3. Review & Launch
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* STEP 1: Basic Information & Capital */}
          {step === 1 && (
            <div className="space-y-4 animate-in fade-in duration-150">
              <div className="space-y-1.5">
                <Label>Competition Name *</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. TradeVault Championship 2026"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label>Description / Objective</Label>
                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Strict 1% risk discipline, high R:R setups, and transparent execution."
                  rows={2}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label>Starting Capital *</Label>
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
                      value={startingBalance}
                      onChange={(e) => handleCapitalChange(e.target.value)}
                      placeholder="5000"
                      className="pl-8"
                      required
                    />
                  </div>
                  <p className="text-[11px] text-slate-400">Baseline equity used for percentage rule calculations & rankings.</p>
                </div>

                <div className="space-y-1.5">
                  <Label>Base Currency</Label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 font-medium"
                  >
                    <option value="USD">USD ($) - US Dollar</option>
                    <option value="EUR">EUR (€) - Euro</option>
                    <option value="GBP">GBP (£) - British Pound</option>
                    <option value="JPY">JPY (¥) - Japanese Yen</option>
                    <option value="CAD">CAD (C$) - Canadian Dollar</option>
                    <option value="AUD">AUD (A$) - Australian Dollar</option>
                    <option value="CHF">CHF (Fr) - Swiss Franc</option>
                  </select>
                  <p className="text-[11px] text-slate-400">Displays throughout arena tables, leaderboards & metrics.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Duration</Label>
                  <select
                    value={durationDays}
                    onChange={(e) => setDurationDays(parseInt(e.target.value, 10))}
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value={3}>3 Days (Weekend Sprint)</option>
                    <option value={7}>7 Days (1 Week)</option>
                    <option value={14}>14 Days (2 Weeks)</option>
                    <option value={30}>30 Days (Monthly Championship)</option>
                    <option value={90}>90 Days (Quarterly League)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label>Participants</Label>
                  <div className="h-10 px-3 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center">
                    Unlimited Participants
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>Timezone Reference</Label>
                <Input
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  placeholder="e.g. Europe/London"
                />
              </div>

              <div className="space-y-2">
                <Label>Visibility & Access Rules</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      visibility === 'private'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <Lock className="w-3.5 h-3.5 text-amber-500" />
                      <span>Private</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {getVisibilityDescription('private')}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      visibility === 'public'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                        : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <Globe className="w-3.5 h-3.5 text-sky-500" />
                      <span>Public</span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                      {getVisibilityDescription('public')}
                    </p>
                  </button>
                </div>
              </div>

              <CompetitionImageUploader
                competitionId={preGeneratedArenaId}
                kind="poster"
                userId={user?.uid}
                label="Competition Poster Image (Optional)"
                helperText="Recommended 16:9 banner. JPG, JPEG, PNG, or WebP up to 5 MB."
                value={posterUpload}
                onChange={setPosterUpload}
                onPendingUploadChange={setPendingPosterUpload}
                aspect="banner"
              />

              {/* Informational Note on Universal Market & Session Support */}
              <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200">
                <Globe className="w-4 h-4 text-[var(--accent)] mt-0.5 flex-shrink-0" />
                <p>
                  <strong>Unrestricted Market & Session Freedom:</strong> Participants can trade any supported or custom market (Forex, Gold, Crypto, Indices, Stocks, Commodities) during the competition. No session restriction is applied.
                </p>
              </div>

              <div className="flex justify-end pt-4">
                <Button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={!name.trim() || pendingPosterUpload}
                  className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)]"
                >
                  {pendingPosterUpload ? 'Uploading Poster...' : 'Continue to Scoring →'}
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: Scoring & Risk Rules */}
          {step === 2 && (
            <div className="space-y-5 animate-in fade-in duration-150">
              <div className="space-y-2">
                <Label>Ranking & Scoring System</Label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['Total R', 'Avg R', 'P&L', 'ROI', 'Discipline', 'Consistency', 'Risk-adjusted', 'Custom Composite'] as CompetitionScoringMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setScoringMode(mode)}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        scoringMode === mode
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-slate-900 dark:text-slate-100 font-bold ring-2 ring-[var(--accent-ring)]'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold">{mode}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1">
                        {mode === 'Total R' && 'Fair for varying account sizes'}
                        {mode === 'Avg R' && 'Rewards quality expectancy'}
                        {mode === 'P&L' && 'Direct dollar gain'}
                        {mode === 'ROI' && 'Percentage return'}
                        {mode === 'Discipline' && 'Rule compliance & execution'}
                        {mode === 'Consistency' && 'Steady win streak & low DD'}
                        {mode === 'Risk-adjusted' && 'Sharpe/Sortino equivalent'}
                        {mode === 'Custom Composite' && 'Weighted balance metric'}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Winning Criteria */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Winning Criteria</Label>
                  <span className="text-[11px] text-slate-400">Condition for claiming victory</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {(
                    [
                      {
                        id: 'Profit Target',
                        title: 'Profit Target',
                        desc: 'First trader or traders hitting target within risk limits'
                      },
                      {
                        id: 'Highest Return at Competition End',
                        title: 'Highest Return',
                        desc: 'Top return at closing date without violating drawdowns'
                      },
                      {
                        id: 'Profit Target + Risk Compliance',
                        title: 'Target + Compliance',
                        desc: 'Must reach target with zero drawdown infractions'
                      }
                    ] as const
                  ).map((crit) => (
                    <button
                      key={crit.id}
                      type="button"
                      onClick={() => setWinningCriteria(crit.id)}
                      className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between ${
                        winningCriteria === crit.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-slate-900 dark:text-slate-100 font-bold ring-2 ring-[var(--accent-ring)]'
                          : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="text-xs font-semibold">{crit.title}</div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                        {crit.desc}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Capital & Percentage Rules */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Scale className="w-4 h-4 text-[var(--accent)]" />
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Capital & Percentage Rules</h3>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Percentages calculate automatically from starting capital ({formatCurrencyWithSymbol(parsedCapital, currency, 0)}).
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">Starting:</span>
                    <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)]">
                      {formatCurrencyWithSymbol(parsedCapital, currency, 0)}
                    </span>
                  </div>
                </div>

                {/* Instant Calculation Preview Box */}
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800">
                    <div className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400">Starting Capital</div>
                    <div className="text-sm font-mono font-black text-slate-900 dark:text-slate-100 mt-0.5">
                      {formatCurrencyWithSymbol(parsedCapital, currency, 0)}
                    </div>
                  </div>
                  <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40">
                    <div className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400">Profit Target</div>
                    <div className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-300 mt-0.5">
                      {formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency, 2)}
                    </div>
                    <div className="text-[10px] text-emerald-600 dark:text-emerald-400/80 font-mono">({profitTargetPercent}%)</div>
                  </div>
                  <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/40">
                    <div className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400">Max Allowed Loss</div>
                    <div className="text-sm font-mono font-black text-rose-700 dark:text-rose-300 mt-0.5">
                      {formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency, 2)}
                    </div>
                    <div className="text-[10px] text-rose-600 dark:text-rose-400/80 font-mono">({maxDrawdownPercent}%)</div>
                  </div>
                  <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/40">
                    <div className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400">Daily Loss Limit</div>
                    {dailyDrawdownEnabled ? (
                      <>
                        <div className="text-sm font-mono font-black text-amber-700 dark:text-amber-300 mt-0.5">
                          {formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency, 2)}
                        </div>
                        <div className="text-[10px] text-amber-600 dark:text-amber-400/80 font-mono">({dailyDrawdownPercent}%)</div>
                      </>
                    ) : (
                      <div className="text-xs font-semibold text-slate-400 mt-2">Disabled</div>
                    )}
                  </div>
                </div>

                {/* Validation Warnings */}
                {isDailyDDInvalid && (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-500 dark:text-rose-400" />
                    <span>Daily drawdown limit ({dailyDrawdownPercent}%) cannot exceed maximum total drawdown ({maxDrawdownPercent}%).</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  {/* Profit Target */}
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">Profit Target</Label>
                      <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => setProfitTargetMode('percent')}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                            profitTargetMode === 'percent'
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-950/50 border border-slate-200 dark:border-slate-800 space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">Max Total Drawdown</Label>
                      <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => setMaxDrawdownMode('percent')}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                            maxDrawdownMode === 'percent'
                              ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                  <div className={`p-3 rounded-xl bg-white dark:bg-slate-950/50 border transition-all space-y-2 ${dailyDrawdownEnabled ? 'border-slate-200 dark:border-slate-800' : 'border-slate-200/60 dark:border-slate-800/50 opacity-60'}`}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          id="enable-daily-dd"
                          checked={dailyDrawdownEnabled}
                          onChange={(e) => setDailyDrawdownEnabled(e.target.checked)}
                          className="rounded accent-[var(--accent)] focus:ring-[var(--accent)] w-3.5 h-3.5"
                        />
                        <Label htmlFor="enable-daily-dd" className="text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                          Daily Loss Limit
                        </Label>
                      </div>
                      {dailyDrawdownEnabled && (
                        <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => setDailyDrawdownMode('percent')}
                            className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all ${
                              dailyDrawdownMode === 'percent'
                                ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
                                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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

                {/* Optional Minimum Profit Target */}
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="enable-min-target"
                      checked={minProfitTargetEnabled}
                      onChange={(e) => setMinProfitTargetEnabled(e.target.checked)}
                      className="rounded accent-[var(--accent)] focus:ring-[var(--accent)] w-3.5 h-3.5"
                    />
                    <Label htmlFor="enable-min-target" className="cursor-pointer text-slate-700 dark:text-slate-300 font-medium">
                      Enable Minimum Profit Target Threshold
                    </Label>
                  </div>
                  {minProfitTargetEnabled && (
                    <div className="flex items-center gap-2">
                      <div className="relative w-24">
                        <Input
                          type="number"
                          step="0.5"
                          min="0.1"
                          value={minProfitTargetPercent}
                          onChange={(e) => handleMinProfitTargetPercentChange(e.target.value)}
                          placeholder="3.0"
                          className="h-8 text-xs font-mono pr-6"
                        />
                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] text-slate-400">%</span>
                      </div>
                      <span className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold">
                        ≈ {formatCurrencyWithSymbol(parseFloat(minProfitTargetAmount) || 0, currency, 2)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Fair Play Audit Mode</Label>
                  <select
                    value={fairPlayMode}
                    onChange={(e) => setFairPlayMode(e.target.value as FairPlayMode)}
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Fair Play">Fair Play (Timestamp checks + audit trail)</option>
                    <option value="Locked">Locked (Zero edits allowed once submitted)</option>
                    <option value="Standard">Standard (Casual rules)</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label>Privacy Exposure Mode</Label>
                  <select
                    value={privacyMode}
                    onChange={(e) => setPrivacyMode(e.target.value as PrivacyMode)}
                    className="w-full h-10 px-3 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                  >
                    <option value="Standard">Standard (Full allowed projection)</option>
                    <option value="Selective">Selective (Hide dollar amounts, show R only)</option>
                    <option value="Minimal">Minimal (Rankings & win rate only)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>Min. Trades for Podium Qualification</Label>
                  <Input
                    type="number"
                    min="1"
                    max="50"
                    value={minTrades}
                    onChange={(e) => setMinTrades(parseInt(e.target.value, 10) || 1)}
                  />
                  <p className="text-[11px] text-slate-400">Prevents 1-trade flukes from winning.</p>
                </div>

                <div className="space-y-1.5">
                  <Label>Max Risk Allowed per Trade (%)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    value={maxRiskPercent}
                    onChange={(e) => setMaxRiskPercent(e.target.value)}
                  />
                  <p className="text-[11px] text-slate-400">Flags trades exceeding this risk boundary.</p>
                </div>
              </div>

              <div className="flex justify-between pt-4">
                <Button type="button" variant="outline" onClick={() => setStep(1)}>
                  ← Back
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    if (isDailyDDInvalid) {
                      setError('Daily drawdown limit cannot exceed maximum drawdown.');
                      return;
                    }
                    setError(null);
                    setStep(3);
                  }}
                  disabled={isDailyDDInvalid || isMaxDDInvalid}
                  className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)]"
                >
                  Review & Launch →
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: Review & Launch (NO market or session restriction) */}
          {step === 3 && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Competition Freedom summary */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
                <div className="flex justify-between items-center pb-2 border-b border-slate-200 dark:border-slate-700">
                  <span className="font-bold text-slate-800 dark:text-slate-200 text-sm">{name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                    Open Market Arena
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Starting Capital</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {formatCurrencyWithSymbol(parsedCapital, currency, 0)} ({currency})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Scoring Mode</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{scoringMode}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Winning Criteria</span>
                  <span className="font-bold text-[var(--accent)]">{winningCriteria}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Profit Target</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {profitTargetPercent}% ({formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency, 2)})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Max Total Drawdown</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    {maxDrawdownPercent}% ({formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency, 2)})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Daily Drawdown Limit</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    {dailyDrawdownEnabled
                      ? `${dailyDrawdownPercent}% (${formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency, 2)})`
                      : 'Disabled'}
                  </span>
                </div>
                {minProfitTargetEnabled && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Min Profit Target Threshold</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {minProfitTargetPercent}% ({formatCurrencyWithSymbol(parseFloat(minProfitTargetAmount) || 0, currency, 2)})
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Visibility</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {visibility === 'public' ? 'Public (All TradeVault Users)' : 'Private (Invite Code Only)'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Duration</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{durationDays} Days</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Markets Allowed</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">All Markets (Forex, Crypto, Gold, Custom...)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Sessions Allowed</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">All Sessions (24/7)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Fair Play Policy</span>
                  <span className="font-bold text-[var(--accent)]">{fairPlayMode}</span>
                </div>
                {posterUpload?.url && (
                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                    <span className="text-slate-500 block mb-1.5">Competition Poster</span>
                    <img
                      src={posterUpload.url}
                      alt={name || 'Poster preview'}
                      className="w-full h-28 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                )}
              </div>

              {/* Default Sharing Permissions for Host */}
              <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                <Label className="text-xs">Your Initial Sharing Settings</Label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {[
                    { key: 'performance', label: 'Performance (P&L, R)' },
                    { key: 'tradeDetails', label: 'Trade Levels & Size' },
                    { key: 'research', label: 'Strategy & Session' },
                    { key: 'psychology', label: 'Discipline & Rules' },
                    { key: 'screenshots', label: 'Execution Charts' }
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-xs font-medium cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={(permissions as any)[item.key]}
                        onChange={(e) =>
                          setPermissions(p => ({ ...p, [item.key]: e.target.checked }))
                        }
                        className="rounded accent-[var(--accent)] focus:ring-[var(--accent)]"
                      />
                      <span>{item.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex justify-between pt-4">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  ← Back
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || pendingPosterUpload}
                  className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] min-w-[160px]"
                >
                  {isSubmitting ? 'Launching Arena...' : 'Create & Launch Arena'}
                </Button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
