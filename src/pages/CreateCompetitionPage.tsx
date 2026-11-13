import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Arena,
  CompetitionRuleType,
  CompetitionScoringMode,
  CompetitionVisibility,
  FairPlayMode,
  PrivacyMode,
  TieBreakRule,
  WinningCriteria
} from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { createCompetition } from '@/lib/arenaService';
import {
  calculateCapitalPercentage,
  calculatePercentageFromAmount,
  formatCurrencyWithSymbol,
  getCurrencyDecimals,
  getCurrencySymbol
} from '@/lib/competitionRuleEngine';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  Trophy,
  Scale,
  ShieldCheck,
  AlertCircle,
  Pencil,
  Lock,
  Globe,
  Sparkles
} from 'lucide-react';

type WizardStep = 1 | 2 | 3 | 4 | 5;

const STEPS: { step: WizardStep; title: string; subtitle: string }[] = [
  { step: 1, title: 'Basic Info', subtitle: 'Name, schedule & visibility' },
  { step: 2, title: 'Capital Rules', subtitle: 'Starting balance, target & DD' },
  { step: 3, title: 'Winning Criteria', subtitle: 'Victory, min trades & tie-break' },
  { step: 4, title: 'Governance Rules', subtitle: 'Fair play & supported checks' },
  { step: 5, title: 'Review & Create', subtitle: 'Verify settings & launch' }
];

const SUPPORTED_RULE_OPTIONS: {
  type: CompetitionRuleType;
  label: string;
  description: string;
}[] = [
  {
    type: 'MAX_RISK_PER_TRADE',
    label: 'Max Risk Per Trade Guardrail',
    description: 'Reject or flag individual trades risking above limit.'
  },
  {
    type: 'MAX_TRADES_PER_DAY',
    label: 'Max Trades Per Day Cap',
    description: 'Warn against excessive daily trade frequency / overtrading.'
  },
  {
    type: 'NO_WEEKEND_TRADING',
    label: 'No Weekend Trading',
    description: 'Disallow holding or opening positions during weekend closure.'
  },
  {
    type: 'NO_NEWS_TRADING',
    label: 'High-Impact News Restriction',
    description: 'Flag or restrict executions within restricted news windows.'
  }
];

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CreateCompetitionPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [step, setStep] = useState<WizardStep>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdArena, setCreatedArena] = useState<Arena | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Step 1: Basic Information
  const now = Date.now();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDateInput, setStartDateInput] = useState(() => toDatetimeLocalValue(now));
  const [endDateInput, setEndDateInput] = useState(() => toDatetimeLocalValue(now + 14 * 86400000));
  const [visibility, setVisibility] = useState<CompetitionVisibility>('private');
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );
  const [maxMembers, setMaxMembers] = useState<string>('');

  // Step 2: Capital & Account Rules
  const [currency, setCurrency] = useState('USD');
  const [startingCapital, setStartingCapital] = useState('5000');
  const [profitTargetMode, setProfitTargetMode] = useState<'percent' | 'fixed'>('percent');
  const [profitTargetPercent, setProfitTargetPercent] = useState('5');
  const [profitTargetAmount, setProfitTargetAmount] = useState('250.00');
  const [maxDrawdownMode, setMaxDrawdownMode] = useState<'percent' | 'fixed'>('percent');
  const [maxDrawdownPercent, setMaxDrawdownPercent] = useState('5');
  const [maxDrawdownAmount, setMaxDrawdownAmount] = useState('250.00');
  const [dailyDrawdownEnabled, setDailyDrawdownEnabled] = useState(true);
  const [dailyDrawdownMode, setDailyDrawdownMode] = useState<'percent' | 'fixed'>('percent');
  const [dailyDrawdownPercent, setDailyDrawdownPercent] = useState('2');
  const [dailyDrawdownAmount, setDailyDrawdownAmount] = useState('100.00');
  const [minProfitTargetEnabled, setMinProfitTargetEnabled] = useState(false);
  const [minProfitTargetPercent, setMinProfitTargetPercent] = useState('3');
  const [minProfitTargetAmount, setMinProfitTargetAmount] = useState('150.00');

  // Step 3: Winning Criteria
  const [winningCriteria, setWinningCriteria] = useState<WinningCriteria>('Profit Target');
  const [scoringMode, setScoringMode] = useState<CompetitionScoringMode>('Total R');
  const [minTrades, setMinTrades] = useState('5');
  const [tieBreakRule, setTieBreakRule] = useState<TieBreakRule>('HIGHEST_WIN_RATE');

  // Step 4: Competition Rules
  const [fairPlayMode, setFairPlayMode] = useState<FairPlayMode>('Fair Play');
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('Standard');
  const [allowRuleChangesDuringCompetition, setAllowRuleChangesDuringCompetition] = useState(false);
  const [selectedRuleTypes, setSelectedRuleTypes] = useState<CompetitionRuleType[]>([
    'MAX_RISK_PER_TRADE',
    'MAX_TRADES_PER_DAY'
  ]);

  const decimals = getCurrencyDecimals(currency);
  const parsedCapital = Math.max(0, parseFloat(startingCapital) || 0);
  const effectiveCapital = parsedCapital > 0 ? parsedCapital : 5000;

  const recalculateAmountsForCurrency = (cap: number, curr: string) => {
    const dec = getCurrencyDecimals(curr);
    setProfitTargetAmount(calculateCapitalPercentage(cap, parseFloat(profitTargetPercent) || 0, curr).toFixed(dec));
    setMaxDrawdownAmount(calculateCapitalPercentage(cap, parseFloat(maxDrawdownPercent) || 0, curr).toFixed(dec));
    setDailyDrawdownAmount(calculateCapitalPercentage(cap, parseFloat(dailyDrawdownPercent) || 0, curr).toFixed(dec));
    setMinProfitTargetAmount(calculateCapitalPercentage(cap, parseFloat(minProfitTargetPercent) || 0, curr).toFixed(dec));
  };

  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency);
    if (effectiveCapital > 0) {
      recalculateAmountsForCurrency(effectiveCapital, nextCurrency);
    }
  };

  const handleCapitalChange = (val: string) => {
    setStartingCapital(val);
    const num = parseFloat(val);
    if (!isNaN(num) && num > 0) {
      recalculateAmountsForCurrency(num, currency);
    }
  };

  const toggleRuleType = (ruleType: CompetitionRuleType) => {
    setSelectedRuleTypes((prev) =>
      prev.includes(ruleType) ? prev.filter((r) => r !== ruleType) : [...prev, ruleType]
    );
  };

  const startMs = new Date(startDateInput).getTime();
  const endMs = new Date(endDateInput).getTime();
  const computedDurationDays =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? Math.max(1, Math.ceil((endMs - startMs) / 86400000))
      : 14;

  const maxDDPctNum = parseFloat(maxDrawdownPercent) || 0;
  const dailyDDPctNum = parseFloat(dailyDrawdownPercent) || 0;
  const isDailyDDInvalid = dailyDrawdownEnabled && dailyDDPctNum > maxDDPctNum;

  const validateStep = (targetStep: WizardStep): string | null => {
    if (targetStep >= 2) {
      if (!name.trim()) return 'Competition name is required.';
      if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
        return 'End date must be strictly after start date.';
      }
    }
    if (targetStep >= 3) {
      if (parsedCapital <= 0) return 'Starting capital must be greater than 0.';
      if (maxDDPctNum <= 0 || maxDDPctNum > 100) {
        return 'Maximum drawdown must be between 0.1% and 100%.';
      }
      if (isDailyDDInvalid) {
        return 'Daily drawdown limit cannot exceed maximum total drawdown.';
      }
    }
    if (targetStep >= 4) {
      const mt = parseInt(minTrades, 10);
      if (isNaN(mt) || mt < 1) return 'Minimum required trades must be at least 1.';
    }
    return null;
  };

  const goToStep = (nextStep: WizardStep) => {
    setError(null);
    if (nextStep > step) {
      const validationError = validateStep(nextStep);
      if (validationError) {
        setError(validationError);
        return;
      }
    }
    setStep(nextStep);
  };

  const handleSubmit = async () => {
    if (isSubmitting) return;
    if (!user) {
      setError('You must be signed in to create a competition.');
      return;
    }

    const validationError = validateStep(5);
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const ptPct = parseFloat(profitTargetPercent) || 0;
      const mdPct = parseFloat(maxDrawdownPercent) || 5;
      const ddPct = dailyDrawdownEnabled ? (parseFloat(dailyDrawdownPercent) || 0) : undefined;
      const mptPct = minProfitTargetEnabled ? (parseFloat(minProfitTargetPercent) || 0) : undefined;
      const parsedMaxMembers = maxMembers.trim() ? parseInt(maxMembers.trim(), 10) : undefined;

      const created = await createCompetition({
        ownerId: user.uid,
        name: name.trim(),
        description: description.trim(),
        visibility,
        durationDays: computedDurationDays,
        startDate: startMs,
        endDate: endMs,
        scoringMode,
        startingMode: 'Normalized R',
        privacyMode,
        fairPlayMode,
        timezone,
        currency,
        startingBalance: parsedCapital,
        startingCapital: parsedCapital,
        winningCriteria,
        tieBreakRule,
        profitTargetPercent: ptPct,
        profitTargetAmount: parseFloat(profitTargetAmount) || calculateCapitalPercentage(parsedCapital, ptPct, currency),
        profitTargetMode,
        maxDrawdownPercent: mdPct,
        maxDrawdownAmount: parseFloat(maxDrawdownAmount) || calculateCapitalPercentage(parsedCapital, mdPct, currency),
        maxDrawdownMode,
        dailyDrawdownEnabled,
        dailyDrawdownPercent: ddPct,
        dailyDrawdownAmount: ddPct !== undefined ? (parseFloat(dailyDrawdownAmount) || calculateCapitalPercentage(parsedCapital, ddPct, currency)) : undefined,
        dailyDrawdownMode: dailyDrawdownEnabled ? dailyDrawdownMode : undefined,
        minProfitTargetPercent: mptPct,
        minProfitTargetAmount: mptPct !== undefined ? (parseFloat(minProfitTargetAmount) || calculateCapitalPercentage(parsedCapital, mptPct, currency)) : undefined,
        minProfitTargetMode: 'percent',
        allowRuleChangesDuringCompetition,
        supportedRuleTypes: selectedRuleTypes,
        maxMembers: parsedMaxMembers && parsedMaxMembers > 0 ? parsedMaxMembers : undefined,
        minTrades: Math.max(1, parseInt(minTrades, 10) || 5),
        ownerDisplayName: user.displayName || user.email?.split('@')[0] || 'Competition Host',
        ownerPhotoURL: user.photoURL || undefined
      });

      setCreatedArena(created);
    } catch (err: any) {
      console.error('Failed to create competition:', err);
      setError(err.message || 'Failed to create competition.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const copyCode = () => {
    if (!createdArena) return;
    navigator.clipboard.writeText(createdArena.code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  if (createdArena) {
    return (
      <div className="max-w-2xl mx-auto py-8">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-6 shadow-sm">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Competition Created
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {createdArena.name} is initialized with locked percentage rules and ready for traders.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
              Invite Code
            </span>
            <div className="flex items-center justify-center gap-3">
              <span className="text-3xl font-mono font-black tracking-[0.25em] text-slate-900 dark:text-white select-all">
                {createdArena.code}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={copyCode} className="gap-1.5 text-xs">
                {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedCode ? 'Copied' : 'Copy Code'}
              </Button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/arena')}
              className="text-xs"
            >
              Back to Arenas Directory
            </Button>
            <Button
              type="button"
              onClick={() => navigate(`/competitions/${createdArena.id}/overview`)}
              className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs font-bold gap-1.5"
            >
              <span>Enter Competition Overview</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/arena')}
            className="gap-1.5 text-xs shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </Button>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">
              Create Competition
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              5-step structured competition setup with percentage-based capital rules
            </p>
          </div>
        </div>
      </div>

      {/* Stepper */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {STEPS.map((item) => {
          const isCurrent = step === item.step;
          const isCompletedStep = step > item.step;
          return (
            <button
              key={item.step}
              type="button"
              onClick={() => goToStep(item.step)}
              className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                isCurrent
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                  : isCompletedStep
                  ? 'border-emerald-500/40 bg-emerald-500/5'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-0.5">
                <span>Step {item.step}</span>
                {isCompletedStep && <Check className="w-3.5 h-3.5 text-emerald-500" />}
              </div>
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                {item.title}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {item.subtitle}
              </div>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Step Container */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-7 space-y-6 shadow-xs">
        {/* STEP 1: BASIC INFORMATION */}
        {step === 1 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Step 1 — Basic Information & Schedule
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Define competition identity, dates, visibility, and participant capacity.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Competition Name *</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Q4 Precision Discipline Cup"
                maxLength={80}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Description & Goals</Label>
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional rules overview, trading focus, or accountability objectives..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Start Date & Time</Label>
                <Input
                  type="datetime-local"
                  value={startDateInput}
                  onChange={(e) => setStartDateInput(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">End Date & Time</Label>
                <Input
                  type="datetime-local"
                  value={endDateInput}
                  onChange={(e) => setEndDateInput(e.target.value)}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Visibility</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setVisibility('private')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      visibility === 'private'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <Lock className="w-3.5 h-3.5" /> Private
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility('public')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      visibility === 'public'
                        ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" /> Public
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Timezone</Label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-medium"
                >
                  <option value={Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'}>
                    Local ({Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'})
                  </option>
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">America/New_York</option>
                  <option value="Europe/London">Europe/London</option>
                  <option value="Asia/Tokyo">Asia/Tokyo</option>
                  <option value="Asia/Kolkata">Asia/Kolkata</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Max Participants (Optional)</Label>
                <Input
                  type="number"
                  min="2"
                  placeholder="Unlimited"
                  value={maxMembers}
                  onChange={(e) => setMaxMembers(e.target.value)}
                />
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: CAPITAL & ACCOUNT RULES */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Step 2 — Capital & Percentage Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Percentage is primary; fixed amounts automatically calculate from original starting capital.
              </p>
            </div>

            {/* Instant Preview Banner */}
            <div className="p-4 rounded-xl bg-slate-950 text-white border border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <span className="text-[10px] uppercase font-bold text-slate-400 block">Starting Capital</span>
                <span className="text-sm font-mono font-black mt-0.5 block">
                  {formatCurrencyWithSymbol(parsedCapital, currency, 0)}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-emerald-950/40 border border-emerald-800/50">
                <span className="text-[10px] uppercase font-bold text-emerald-400 block">Profit Target ({profitTargetPercent}%)</span>
                <span className="text-sm font-mono font-black text-emerald-300 mt-0.5 block">
                  {formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency)}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-rose-950/40 border border-rose-800/50">
                <span className="text-[10px] uppercase font-bold text-rose-400 block">Max Drawdown ({maxDrawdownPercent}%)</span>
                <span className="text-sm font-mono font-black text-rose-300 mt-0.5 block">
                  {formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency)}
                </span>
              </div>
              <div className="p-2.5 rounded-lg bg-amber-950/40 border border-amber-800/50">
                <span className="text-[10px] uppercase font-bold text-amber-400 block">
                  {dailyDrawdownEnabled ? `Daily Limit (${dailyDrawdownPercent}%)` : 'Daily Limit'}
                </span>
                <span className="text-sm font-mono font-black text-amber-300 mt-0.5 block">
                  {dailyDrawdownEnabled ? formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency) : 'Disabled'}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Starting Capital *</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                    {getCurrencySymbol(currency)}
                  </span>
                  <Input
                    type="number"
                    min="1"
                    step={decimals === 0 ? '1000' : '100'}
                    value={startingCapital}
                    onChange={(e) => handleCapitalChange(e.target.value)}
                    className="pl-8 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Account Currency</Label>
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="USD">USD ($)</option>
                  <option value="EUR">EUR (€)</option>
                  <option value="GBP">GBP (£)</option>
                  <option value="JPY">JPY (¥ — 0 decimals)</option>
                  <option value="AUD">AUD (A$)</option>
                  <option value="CAD">CAD (C$)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Profit Target */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Profit Target</Label>
                  <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setProfitTargetMode('percent')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        profitTargetMode === 'percent' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => setProfitTargetMode('fixed')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        profitTargetMode === 'fixed' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                      }`}
                    >
                      {getCurrencySymbol(currency)}
                    </button>
                  </div>
                </div>
                {profitTargetMode === 'percent' ? (
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={profitTargetPercent}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfitTargetPercent(val);
                      const p = parseFloat(val);
                      if (!isNaN(p) && p >= 0) {
                        setProfitTargetAmount(calculateCapitalPercentage(effectiveCapital, p, currency).toFixed(decimals));
                      }
                    }}
                    className="font-mono font-semibold"
                  />
                ) : (
                  <Input
                    type="number"
                    step={decimals === 0 ? '100' : '25'}
                    min="0"
                    value={profitTargetAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setProfitTargetAmount(val);
                      const a = parseFloat(val);
                      if (!isNaN(a) && a >= 0) {
                        setProfitTargetPercent(calculatePercentageFromAmount(effectiveCapital, a, currency).toString());
                      }
                    }}
                    className="font-mono font-semibold"
                  />
                )}
                <div className="text-[11px] text-slate-500 flex justify-between">
                  <span>Calculated:</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    {formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency)} ({profitTargetPercent}%)
                  </span>
                </div>
              </div>

              {/* Max Total Drawdown */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-bold">Maximum Drawdown</Label>
                  <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setMaxDrawdownMode('percent')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        maxDrawdownMode === 'percent' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => setMaxDrawdownMode('fixed')}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        maxDrawdownMode === 'fixed' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                      }`}
                    >
                      {getCurrencySymbol(currency)}
                    </button>
                  </div>
                </div>
                {maxDrawdownMode === 'percent' ? (
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    max="100"
                    value={maxDrawdownPercent}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMaxDrawdownPercent(val);
                      const p = parseFloat(val);
                      if (!isNaN(p) && p >= 0) {
                        setMaxDrawdownAmount(calculateCapitalPercentage(effectiveCapital, p, currency).toFixed(decimals));
                      }
                    }}
                    className="font-mono font-semibold"
                  />
                ) : (
                  <Input
                    type="number"
                    step={decimals === 0 ? '100' : '25'}
                    min="1"
                    value={maxDrawdownAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMaxDrawdownAmount(val);
                      const a = parseFloat(val);
                      if (!isNaN(a) && a >= 0) {
                        setMaxDrawdownPercent(calculatePercentageFromAmount(effectiveCapital, a, currency).toString());
                      }
                    }}
                    className="font-mono font-semibold"
                  />
                )}
                <div className="text-[11px] text-slate-500 flex justify-between">
                  <span>Max Loss:</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    {formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency)} ({maxDrawdownPercent}%)
                  </span>
                </div>
              </div>

              {/* Daily Drawdown */}
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dailyDrawdownEnabled}
                      onChange={(e) => setDailyDrawdownEnabled(e.target.checked)}
                      className="accent-[var(--accent)]"
                    />
                    <span>Daily Limit</span>
                  </label>
                  {dailyDrawdownEnabled && (
                    <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setDailyDrawdownMode('percent')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          dailyDrawdownMode === 'percent' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setDailyDrawdownMode('fixed')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          dailyDrawdownMode === 'fixed' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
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
                      <Input
                        type="number"
                        step="0.5"
                        min="0.1"
                        value={dailyDrawdownPercent}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDailyDrawdownPercent(val);
                          const p = parseFloat(val);
                          if (!isNaN(p) && p >= 0) {
                            setDailyDrawdownAmount(calculateCapitalPercentage(effectiveCapital, p, currency).toFixed(decimals));
                          }
                        }}
                        className="font-mono font-semibold"
                      />
                    ) : (
                      <Input
                        type="number"
                        step={decimals === 0 ? '100' : '25'}
                        min="1"
                        value={dailyDrawdownAmount}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDailyDrawdownAmount(val);
                          const a = parseFloat(val);
                          if (!isNaN(a) && a >= 0) {
                            setDailyDrawdownPercent(calculatePercentageFromAmount(effectiveCapital, a, currency).toString());
                          }
                        }}
                        className="font-mono font-semibold"
                      />
                    )}
                    <div className="text-[11px] text-slate-500 flex justify-between">
                      <span>Daily Cap:</span>
                      <span className="font-mono font-bold text-amber-600 dark:text-amber-400">
                        {formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency)} ({dailyDrawdownPercent}%)
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-[11px] text-slate-400 italic py-3">Daily drawdown limit disabled.</p>
                )}
              </div>
            </div>

            {/* Optional Minimum Profit Target */}
            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={minProfitTargetEnabled}
                    onChange={(e) => setMinProfitTargetEnabled(e.target.checked)}
                    className="accent-[var(--accent)]"
                  />
                  <span>Enable Minimum Profit Target Threshold</span>
                </label>
                {minProfitTargetEnabled && (
                  <span className="text-xs font-mono font-bold text-emerald-500">
                    {formatCurrencyWithSymbol(parseFloat(minProfitTargetAmount) || 0, currency)}
                  </span>
                )}
              </div>
              {minProfitTargetEnabled && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={minProfitTargetPercent}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMinProfitTargetPercent(val);
                      const p = parseFloat(val);
                      if (!isNaN(p) && p >= 0) {
                        setMinProfitTargetAmount(calculateCapitalPercentage(effectiveCapital, p, currency).toFixed(decimals));
                      }
                    }}
                    placeholder="3.0 (%)"
                  />
                  <Input
                    type="number"
                    step={decimals === 0 ? '100' : '25'}
                    min="1"
                    value={minProfitTargetAmount}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMinProfitTargetAmount(val);
                      const a = parseFloat(val);
                      if (!isNaN(a) && a >= 0) {
                        setMinProfitTargetPercent(calculatePercentageFromAmount(effectiveCapital, a, currency).toString());
                      }
                    }}
                    placeholder="Fixed amount"
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {/* STEP 3: WINNING CRITERIA */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Step 3 — Winning Criteria & Tie-Break Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose how winners are determined and how ties are resolved cleanly.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {(
                [
                  {
                    id: 'Profit Target',
                    title: 'Profit Target',
                    desc: 'First qualified participant achieving the profit target within drawdown limits.'
                  },
                  {
                    id: 'Highest Return at Competition End',
                    title: 'Highest Return at End',
                    desc: 'Highest verified return percentage when the competition reaches its closing date.'
                  },
                  {
                    id: 'Profit Target + Risk Compliance',
                    title: 'Target + Risk Compliance',
                    desc: 'Must achieve the profit target with zero rule infractions and meet minimum trades.'
                  }
                ] as const
              ).map((crit) => (
                <button
                  key={crit.id}
                  type="button"
                  onClick={() => setWinningCriteria(crit.id)}
                  className={`p-4 rounded-xl border text-left transition-all cursor-pointer ${
                    winningCriteria === crit.id
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{crit.title}</div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">{crit.desc}</p>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Primary Scoring Metric</Label>
                <select
                  value={scoringMode}
                  onChange={(e) => setScoringMode(e.target.value as CompetitionScoringMode)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="Total R">Total R</option>
                  <option value="Avg R">Average R</option>
                  <option value="Net P&L ($)">Net P&L</option>
                  <option value="Composite Score">Composite Score</option>
                  <option value="Consistency">Consistency</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Minimum Trades for Podium</Label>
                <Input
                  type="number"
                  min="1"
                  max="100"
                  value={minTrades}
                  onChange={(e) => setMinTrades(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Tie-Break Rule</Label>
                <select
                  value={tieBreakRule}
                  onChange={(e) => setTieBreakRule(e.target.value as TieBreakRule)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="HIGHEST_WIN_RATE">Highest Win Rate</option>
                  <option value="LOWEST_DRAWDOWN">Lowest Max Drawdown</option>
                  <option value="EARLIEST_TARGET">Earliest Completion Time</option>
                  <option value="MOST_TRADES">Most Verified Trades</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: COMPETITION GOVERNANCE RULES */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Step 4 — Governance & Supported Competition Rules
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Configure fair play enforcement and select which platform rules are active at launch.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Fair Play Mode</Label>
                <select
                  value={fairPlayMode}
                  onChange={(e) => setFairPlayMode(e.target.value as FairPlayMode)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="Fair Play">Fair Play (Standard Timestamp Audit)</option>
                  <option value="Strict Fair Play">Strict Fair Play (Real-Time Lock & Audit)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Trade Sharing Privacy Mode</Label>
                <select
                  value={privacyMode}
                  onChange={(e) => setPrivacyMode(e.target.value as PrivacyMode)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                >
                  <option value="Standard">Standard (R, Market & P&L Shared)</option>
                  <option value="Strict Competition">Strict Competition (R-Multiples Shared)</option>
                  <option value="Flexible Journal">Flexible Journal (Full Notes & Charts)</option>
                </select>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 cursor-pointer">
              <input
                type="checkbox"
                checked={!allowRuleChangesDuringCompetition}
                onChange={(e) => setAllowRuleChangesDuringCompetition(!e.target.checked)}
                className="mt-0.5 accent-[var(--accent)]"
              />
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Lock capital & winning rules once competition starts (Recommended)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Prevents mid-competition goal post shifts after traders submit live executions.
                </p>
              </div>
            </label>

            <div className="space-y-2.5">
              <Label className="text-xs font-semibold">Supported Enforcement Rules</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {SUPPORTED_RULE_OPTIONS.map((opt) => {
                  const checked = selectedRuleTypes.includes(opt.type);
                  return (
                    <label
                      key={opt.type}
                      className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-all ${
                        checked
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleRuleType(opt.type)}
                        className="mt-0.5 accent-[var(--accent)]"
                      />
                      <div>
                        <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{opt.label}</div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.description}</p>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* STEP 5: REVIEW & CREATE */}
        {step === 5 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Step 5 — Review & Create Competition
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Confirm your settings below or jump back to edit any section before publishing.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-slate-400">1. Basic Info</span>
                  <button type="button" onClick={() => setStep(1)} className="text-[var(--accent)] font-bold flex items-center gap-1 cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                </div>
                <p><strong>Name:</strong> {name}</p>
                <p><strong>Duration:</strong> {computedDurationDays} days • {visibility.toUpperCase()}</p>
                <p><strong>Timezone:</strong> {timezone}</p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-slate-400">2. Capital Rules</span>
                  <button type="button" onClick={() => setStep(2)} className="text-[var(--accent)] font-bold flex items-center gap-1 cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                </div>
                <p><strong>Starting Capital:</strong> {formatCurrencyWithSymbol(parsedCapital, currency, 0)} ({currency})</p>
                <p><strong>Profit Target:</strong> {profitTargetPercent}% ({formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency)})</p>
                <p><strong>Max Drawdown:</strong> {maxDrawdownPercent}% ({formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency)})</p>
                <p><strong>Daily Drawdown:</strong> {dailyDrawdownEnabled ? `${dailyDrawdownPercent}% (${formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency)})` : 'Disabled'}</p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-slate-400">3. Winning Criteria</span>
                  <button type="button" onClick={() => setStep(3)} className="text-[var(--accent)] font-bold flex items-center gap-1 cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                </div>
                <p><strong>Method:</strong> {winningCriteria}</p>
                <p><strong>Scoring:</strong> {scoringMode}</p>
                <p><strong>Min Trades:</strong> {minTrades} • Tie-break: {tieBreakRule}</p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase tracking-wider text-[11px] text-slate-400">4. Governance</span>
                  <button type="button" onClick={() => setStep(4)} className="text-[var(--accent)] font-bold flex items-center gap-1 cursor-pointer">
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                </div>
                <p><strong>Fair Play:</strong> {fairPlayMode}</p>
                <p><strong>Privacy:</strong> {privacyMode}</p>
                <p><strong>Active Add-on Rules:</strong> {selectedRuleTypes.length} selected</p>
              </div>
            </div>
          </div>
        )}

        {/* Wizard Navigation Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-200 dark:border-slate-800">
          <Button
            type="button"
            variant="outline"
            onClick={() => (step === 1 ? navigate('/arena') : goToStep((step - 1) as WizardStep))}
            disabled={isSubmitting}
          >
            {step === 1 ? 'Cancel' : 'Previous'}
          </Button>

          {step < 5 ? (
            <Button
              type="button"
              onClick={() => goToStep((step + 1) as WizardStep)}
              className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] gap-1.5"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </Button>
          ) : (
            <Button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold gap-1.5 min-w-[170px]"
            >
              <Sparkles className="w-4 h-4" />
              <span>{isSubmitting ? 'Creating...' : 'Launch Competition'}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
