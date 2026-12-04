import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { collection, doc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  Arena,
  CompetitionRuleType,
  CompetitionScoringMode,
  CompetitionVisibility,
  FairPlayMode,
  PrivacyMode,
  PrizePoolConfig,
  PrizeType,
  TieBreakRule,
  WinningCriteria,
} from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/Button';
import { Input, Label, Textarea } from '@/components/ui/Input';
import { createCompetition } from '@/lib/arenaService';
import { getVisibilityDescription } from '@/lib/arenaVisibility';
import { validateMinimumTradingDaysConfig } from '@/lib/minimumTradingDays';
import {
  CompetitionImageUploader,
  type UploadedCompetitionImageValue,
} from '@/components/arena/CompetitionImageUploader';
import {
  calculateCapitalPercentage,
  calculatePercentageFromAmount,
  formatCurrencyWithSymbol,
  getCurrencyDecimals,
  getCurrencySymbol,
} from '@/lib/competitionRuleEngine';
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Gift,
  Globe,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
  AlertCircle,
} from 'lucide-react';

const SUPPORTED_RULE_OPTIONS: {
  type: CompetitionRuleType;
  label: string;
  description: string;
}[] = [
  {
    type: 'MAX_RISK_PER_TRADE',
    label: 'Max Risk Per Trade Guardrail',
    description: 'Reject or flag individual trades risking above limit.',
  },
  {
    type: 'MAX_TRADES_PER_DAY',
    label: 'Max Trades Per Day Cap',
    description: 'Warn against excessive daily trade frequency / overtrading.',
  },
  {
    type: 'NO_WEEKEND_TRADING',
    label: 'No Weekend Trading',
    description: 'Disallow holding or opening positions during weekend closure.',
  },
  {
    type: 'NO_NEWS_TRADING',
    label: 'High-Impact News Restriction',
    description: 'Flag or restrict executions within restricted news windows.',
  },
];

function toDatetimeLocalValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CreateCompetitionPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdArena, setCreatedArena] = useState<Arena | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const preGeneratedArenaId = useMemo(() => doc(collection(db, 'arenas')).id, []);

  // Section 1 & 2: Details & Schedule
  const initialNow = useMemo(() => Date.now(), []);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [startDateInput, setStartDateInput] = useState(() => toDatetimeLocalValue(initialNow));
  const [endDateInput, setEndDateInput] = useState(() => toDatetimeLocalValue(initialNow + 14 * 86400000));
  const [timezone, setTimezone] = useState(
    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  );

  // Section 3: Prize & Banner
  const [posterUpload, setPosterUpload] = useState<UploadedCompetitionImageValue | null>(null);
  const [pendingPosterUpload, setPendingPosterUpload] = useState(false);
  const [prizeEnabled, setPrizeEnabled] = useState(false);
  const [prizeType, setPrizeType] = useState<PrizeType>('cash');
  const [prizeTitle, setPrizeTitle] = useState('');
  const [prizeDescription, setPrizeDescription] = useState('');
  const [prizeAmount, setPrizeAmount] = useState('');
  const [prizeCurrency, setPrizeCurrency] = useState('USD');
  const [prizeWinnerCount, setPrizeWinnerCount] = useState('1');
  const [prizeImageUrl, setPrizeImageUrl] = useState('');
  const [prizeImageUpload, setPrizeImageUpload] = useState<UploadedCompetitionImageValue | null>(null);
  const [pendingPrizeUpload, setPendingPrizeUpload] = useState(false);

  // Section 4: Visibility
  const [visibility, setVisibility] = useState<CompetitionVisibility>('private');

  // Section 5: Competition Rules & Limits (Collapsible, Unlimited Participants)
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
  const [winningCriteria, setWinningCriteria] = useState<WinningCriteria>('Profit Target');
  const [scoringMode, setScoringMode] = useState<CompetitionScoringMode>('Total R');
  const [minTrades, setMinTrades] = useState('5');
  const [tieBreakRule, setTieBreakRule] = useState<TieBreakRule>('HIGHEST_WIN_RATE');
  const [minTradingDaysEnabled, setMinTradingDaysEnabled] = useState(false);
  const [minTradingDays, setMinTradingDays] = useState('3');
  const [fairPlayMode, setFairPlayMode] = useState<FairPlayMode>('Fair Play');
  const [privacyMode, setPrivacyMode] = useState<PrivacyMode>('Standard');
  const [allowRuleChangesDuringCompetition, setAllowRuleChangesDuringCompetition] = useState(false);
  const [selectedRuleTypes, setSelectedRuleTypes] = useState<CompetitionRuleType[]>([
    'MAX_RISK_PER_TRADE',
    'MAX_TRADES_PER_DAY',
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

  const validateForm = (): string | null => {
    if (!name.trim()) return 'Competition name is required.';
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return 'End date must be strictly after start date.';
    }
    if (parsedCapital <= 0) return 'Starting capital must be greater than 0.';
    if (maxDDPctNum <= 0 || maxDDPctNum > 100) {
      return 'Maximum drawdown must be between 0.1% and 100%.';
    }
    if (isDailyDDInvalid) {
      return 'Daily drawdown limit cannot exceed maximum total drawdown.';
    }
    const mt = parseInt(minTrades, 10);
    if (isNaN(mt) || mt < 1) return 'Minimum required trades must be at least 1.';
    if (minTradingDaysEnabled) {
      const mtdError = validateMinimumTradingDaysConfig(
        true,
        Number(minTradingDays),
        computedDurationDays
      );
      if (mtdError) return mtdError;
    }
    if (prizeEnabled) {
      if (!prizeTitle.trim()) return 'Please provide a prize title or disable the Prize Pool.';
      const wc = parseInt(prizeWinnerCount, 10);
      if (isNaN(wc) || wc < 1 || wc > 50) return 'Prize winner count must be between 1 and 50.';
      if (prizeAmount.trim() !== '') {
        const amt = Number(prizeAmount);
        if (!Number.isFinite(amt) || amt < 0) return 'Prize amount must be a valid non-negative number.';
      }
    }
    return null;
  };

  const handleReset = () => {
    const resetNow = Date.now();
    setName('');
    setDescription('');
    setStartDateInput(toDatetimeLocalValue(resetNow));
    setEndDateInput(toDatetimeLocalValue(resetNow + 14 * 86400000));
    setPosterUpload(null);
    setPrizeEnabled(false);
    setPrizeType('cash');
    setPrizeTitle('');
    setPrizeDescription('');
    setPrizeAmount('');
    setPrizeCurrency('USD');
    setPrizeWinnerCount('1');
    setPrizeImageUrl('');
    setPrizeImageUpload(null);
    setVisibility('private');
    setCurrency('USD');
    setStartingCapital('5000');
    setProfitTargetMode('percent');
    setProfitTargetPercent('5');
    setProfitTargetAmount('250.00');
    setMaxDrawdownMode('percent');
    setMaxDrawdownPercent('5');
    setMaxDrawdownAmount('250.00');
    setDailyDrawdownEnabled(true);
    setDailyDrawdownMode('percent');
    setDailyDrawdownPercent('2');
    setDailyDrawdownAmount('100.00');
    setMinProfitTargetEnabled(false);
    setWinningCriteria('Profit Target');
    setScoringMode('Total R');
    setMinTrades('5');
    setTieBreakRule('HIGHEST_WIN_RATE');
    setMinTradingDaysEnabled(false);
    setMinTradingDays('3');
    setFairPlayMode('Fair Play');
    setPrivacyMode('Standard');
    setAllowRuleChangesDuringCompetition(false);
    setSelectedRuleTypes(['MAX_RISK_PER_TRADE', 'MAX_TRADES_PER_DAY']);
    setError(null);
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting) return;
    if (!user) {
      setError('You must be signed in to create a competition.');
      return;
    }

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (pendingPosterUpload || pendingPrizeUpload) {
      setError('Please wait for your image upload to finish before creating the competition.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const ptPct = parseFloat(profitTargetPercent) || 0;
      const mdPct = parseFloat(maxDrawdownPercent) || 5;
      const ddPct = dailyDrawdownEnabled ? parseFloat(dailyDrawdownPercent) || 0 : undefined;
      const mptPct = minProfitTargetEnabled ? parseFloat(minProfitTargetPercent) || 0 : undefined;

      const safePrizeUrl =
        (prizeImageUpload?.url && !prizeImageUpload.url.startsWith('blob:') ? prizeImageUpload.url : undefined) ||
        (prizeImageUrl.trim() && !prizeImageUrl.trim().startsWith('blob:') ? prizeImageUrl.trim() : undefined);

      const prizePoolPayload: PrizePoolConfig | undefined = prizeEnabled
        ? {
            enabled: true,
            prizeType,
            title: prizeTitle.trim(),
            description: prizeDescription.trim(),
            amount: prizeAmount.trim() !== '' ? Number(prizeAmount) : undefined,
            currency: prizeCurrency || currency,
            winnerCount: Math.max(1, parseInt(prizeWinnerCount, 10) || 1),
            imageUrl: safePrizeUrl,
            imageStoragePath: safePrizeUrl ? prizeImageUpload?.storagePath : undefined,
            imageMeta: safePrizeUrl ? prizeImageUpload?.meta : undefined,
            imageContentType: safePrizeUrl ? prizeImageUpload?.meta?.contentType : undefined,
            imageFileSize: safePrizeUrl ? prizeImageUpload?.meta?.fileSize : undefined,
            imageUploadedBy: safePrizeUrl ? prizeImageUpload?.meta?.uploadedBy || user.uid : undefined,
            imageUploadedAt: safePrizeUrl ? prizeImageUpload?.meta?.uploadedAt || Date.now() : undefined,
            imageVersion: safePrizeUrl ? prizeImageUpload?.meta?.imageVersion || 1 : undefined,
            fulfillmentStatus: 'pending',
            version: 1,
            updatedAt: Date.now(),
            updatedBy: user.uid,
          }
        : undefined;

      const created = await createCompetition({
        id: preGeneratedArenaId,
        ownerId: user.uid,
        name: name.trim(),
        description: description.trim(),
        visibility,
        posterUrl: posterUpload?.url,
        posterStoragePath: posterUpload?.storagePath,
        posterMeta: posterUpload?.meta,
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
        dailyDrawdownAmount: ddPct !== undefined ? parseFloat(dailyDrawdownAmount) || calculateCapitalPercentage(parsedCapital, ddPct, currency) : undefined,
        dailyDrawdownMode: dailyDrawdownEnabled ? dailyDrawdownMode : undefined,
        minProfitTargetPercent: mptPct,
        minProfitTargetAmount: mptPct !== undefined ? parseFloat(minProfitTargetAmount) || calculateCapitalPercentage(parsedCapital, mptPct, currency) : undefined,
        minProfitTargetMode: 'percent',
        minTradingDaysEnabled,
        minTradingDays: minTradingDaysEnabled ? Math.floor(Number(minTradingDays)) : undefined,
        prizePool: prizePoolPayload,
        allowRuleChangesDuringCompetition,
        supportedRuleTypes: selectedRuleTypes,
        maxMembers: undefined, // Unlimited participants enforced
        minTrades: Math.max(1, parseInt(minTrades, 10) || 5),
        ownerDisplayName: user.displayName || user.email?.split('@')[0] || 'Competition Host',
        ownerPhotoURL: user.photoURL || undefined,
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
      <div className="max-w-2xl mx-auto py-8 px-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 text-center space-y-6 shadow-sm">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
              Competition Created
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {createdArena.name} is initialized with unlimited participant slots and ready for traders.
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
    <form onSubmit={handleSubmit} className="max-w-4xl mx-auto space-y-5 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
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
              Single-page setup with unlimited participants, media uploads &amp; percentage capital rules
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. COMPETITION DETAILS */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            1. Competition Details
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Give your competition a clear title and optional description.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">Competition Name *</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Q4 Precision Discipline Cup"
            maxLength={80}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">Description (Optional)</Label>
          <Textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional rules overview, trading focus, or accountability objectives..."
          />
        </div>
      </section>

      {/* 2. SCHEDULE */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              2. Schedule
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Set the competition window and reporting timezone.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
            Duration: {computedDurationDays} {computedDurationDays === 1 ? 'day' : 'days'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Start Date &amp; Time *</Label>
            <Input
              type="datetime-local"
              value={startDateInput}
              onChange={(e) => setStartDateInput(e.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">End Date &amp; Time *</Label>
            <Input
              type="datetime-local"
              value={endDateInput}
              onChange={(e) => setEndDateInput(e.target.value)}
              required
            />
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
        </div>
      </section>

      {/* 3. PRIZE & BANNER */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            3. Prize &amp; Banner
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Upload a competition banner and optionally configure winner prizes. Supports file upload, clipboard paste, or HTTPS image URL.
          </p>
        </div>

        <CompetitionImageUploader
          competitionId={preGeneratedArenaId}
          kind="poster"
          userId={user?.uid}
          label="Competition Banner / Poster (Optional)"
          helperText="Recommended 16:9 banner. JPG, JPEG, PNG, or WebP up to 5 MB."
          value={posterUpload}
          onChange={setPosterUpload}
          onPendingUploadChange={setPendingPosterUpload}
          aspect="banner"
        />

        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 mt-0.5">
                <Gift className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Competition Prize Pool (Optional)
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Add a cash prize, physical item, gift treat, or recognition award for verified winners.
                </p>
              </div>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
              <input
                type="checkbox"
                checked={prizeEnabled}
                onChange={(e) => setPrizeEnabled(e.target.checked)}
                className="w-4 h-4 rounded accent-[var(--accent)]"
              />
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {prizeEnabled ? 'Enabled' : 'None'}
              </span>
            </label>
          </div>

          {prizeEnabled && (
            <div className="space-y-3 pt-3 border-t border-amber-500/20">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'cash', label: 'Cash' },
                    { id: 'physical_item', label: 'Physical Item' },
                    { id: 'food_gift', label: 'Food / Gift' },
                    { id: 'recognition', label: 'Recognition' },
                    { id: 'custom', label: 'Custom' },
                  ] as { id: PrizeType; label: string }[]
                ).map((pt) => (
                  <button
                    key={pt.id}
                    type="button"
                    onClick={() => setPrizeType(pt.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                      prizeType === pt.id
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                        : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {pt.label}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Prize Title *</Label>
                  <Input
                    value={prizeTitle}
                    onChange={(e) => setPrizeTitle(e.target.value)}
                    placeholder={
                      prizeType === 'cash'
                        ? 'e.g. $500 Cash Reward'
                        : prizeType === 'food_gift'
                        ? 'e.g. Pizza Party or Coffee Voucher'
                        : 'e.g. Funded Challenge Account'
                    }
                    maxLength={80}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div className="space-y-1 col-span-1">
                    <Label className="text-xs font-semibold">Currency</Label>
                    <select
                      value={prizeCurrency}
                      onChange={(e) => setPrizeCurrency(e.target.value)}
                      className="w-full h-10 px-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                    >
                      <option value="USD">USD</option>
                      <option value="INR">INR</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                    </select>
                  </div>
                  <div className="space-y-1 col-span-1">
                    <Label className="text-xs font-semibold">Amount</Label>
                    <Input
                      type="number"
                      min="0"
                      step="any"
                      value={prizeAmount}
                      onChange={(e) => setPrizeAmount(e.target.value)}
                      placeholder="Optional"
                    />
                  </div>
                  <div className="space-y-1 col-span-1">
                    <Label className="text-xs font-semibold">Winners</Label>
                    <Input
                      type="number"
                      min="1"
                      max="50"
                      step="1"
                      value={prizeWinnerCount}
                      onChange={(e) => setPrizeWinnerCount(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Prize Description / Terms</Label>
                <Input
                  value={prizeDescription}
                  onChange={(e) => setPrizeDescription(e.target.value)}
                  placeholder="How and when the winner receives the prize..."
                  maxLength={240}
                />
              </div>

              <CompetitionImageUploader
                competitionId={preGeneratedArenaId}
                kind="prize"
                userId={user?.uid}
                label="Prize Pool Image (Optional)"
                helperText="Upload an award, trophy, or gift image. JPG, JPEG, PNG, or WebP up to 5 MB."
                value={prizeImageUpload}
                onChange={(next) => {
                  setPrizeImageUpload(next);
                  setPrizeImageUrl(next?.url || '');
                }}
                onPendingUploadChange={setPendingPrizeUpload}
                aspect="square"
              />
            </div>
          )}
        </div>
      </section>

      {/* 4. VISIBILITY */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-3 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            4. Visibility
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose whether anyone can discover the competition or if traders join with your 4-digit invite code.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setVisibility('private')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
              visibility === 'private'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <Lock className="w-3.5 h-3.5 text-amber-500" />
              <span>Private Competition</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {getVisibilityDescription('private')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setVisibility('public')}
            className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
              visibility === 'public'
                ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
              <Globe className="w-3.5 h-3.5 text-sky-500" />
              <span>Public Competition</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              {getVisibilityDescription('public')}
            </p>
          </button>
        </div>
      </section>

      {/* 5. COMPETITION RULES & LIMITS (UNLIMITED PARTICIPANTS + SINGLE COLLAPSIBLE PANEL) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              5. Competition Rules &amp; Limits
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Unlimited participants enabled by default. Customize capital, risk limits, winning criteria, and fair play rules.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <Users className="w-3.5 h-3.5" />
            <span>Unlimited Participants</span>
          </div>
        </div>

        {/* Summary Bar + Collapsible Trigger */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 overflow-hidden">
          <div className="p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <span className="text-[10px] uppercase font-bold text-slate-500 dark:text-slate-400 block">Starting Capital</span>
              <span className="text-sm font-mono font-black text-slate-900 dark:text-slate-100 mt-0.5 block">
                {formatCurrencyWithSymbol(parsedCapital, currency, 0)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50">
              <span className="text-[10px] uppercase font-bold text-emerald-700 dark:text-emerald-400 block">Profit Target ({profitTargetPercent}%)</span>
              <span className="text-sm font-mono font-black text-emerald-700 dark:text-emerald-300 mt-0.5 block">
                {formatCurrencyWithSymbol(parseFloat(profitTargetAmount) || 0, currency)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50">
              <span className="text-[10px] uppercase font-bold text-rose-700 dark:text-rose-400 block">Max Drawdown ({maxDrawdownPercent}%)</span>
              <span className="text-sm font-mono font-black text-rose-700 dark:text-rose-300 mt-0.5 block">
                {formatCurrencyWithSymbol(parseFloat(maxDrawdownAmount) || 0, currency)}
              </span>
            </div>
            <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50">
              <span className="text-[10px] uppercase font-bold text-amber-700 dark:text-amber-400 block">
                {dailyDrawdownEnabled ? `Daily Limit (${dailyDrawdownPercent}%)` : 'Daily Limit'}
              </span>
              <span className="text-sm font-mono font-black text-amber-700 dark:text-amber-300 mt-0.5 block">
                {dailyDrawdownEnabled ? formatCurrencyWithSymbol(parseFloat(dailyDrawdownAmount) || 0, currency) : 'Disabled'}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRulesExpanded((prev) => !prev)}
            aria-expanded={rulesExpanded}
            className="w-full px-4 py-2.5 border-t border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 hover:bg-slate-100/80 dark:hover:bg-slate-800/70 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
              Competition Rules &amp; Limits ({winningCriteria} · {minTrades} min trades{minTradingDaysEnabled ? ` · ${minTradingDays} min days` : ''})
            </span>
            <span className="inline-flex items-center gap-1 text-[var(--accent)]">
              {rulesExpanded ? 'Collapse' : 'Customize Rules'}
              {rulesExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </span>
          </button>

          {rulesExpanded && (
            <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-800 space-y-5 bg-white dark:bg-slate-900">
              {/* Capital & Currency */}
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

              {/* Targets & Drawdowns */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Profit Target */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Profit Target</Label>
                    <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setProfitTargetMode('percent')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          profitTargetMode === 'percent' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfitTargetMode('fixed')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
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
                </div>

                {/* Max Drawdown */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold">Maximum Drawdown</Label>
                    <div className="inline-flex rounded-md p-0.5 bg-slate-100 dark:bg-slate-800">
                      <button
                        type="button"
                        onClick={() => setMaxDrawdownMode('percent')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                          maxDrawdownMode === 'percent' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                        }`}
                      >
                        %
                      </button>
                      <button
                        type="button"
                        onClick={() => setMaxDrawdownMode('fixed')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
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
                </div>

                {/* Daily Drawdown */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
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
                          className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                            dailyDrawdownMode === 'percent' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                          }`}
                        >
                          %
                        </button>
                        <button
                          type="button"
                          onClick={() => setDailyDrawdownMode('fixed')}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                            dailyDrawdownMode === 'fixed' ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                          }`}
                        >
                          {getCurrencySymbol(currency)}
                        </button>
                      </div>
                    )}
                  </div>
                  {dailyDrawdownEnabled ? (
                    dailyDrawdownMode === 'percent' ? (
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
                    )
                  ) : (
                    <p className="text-[11px] text-slate-400 italic py-2">Daily drawdown limit disabled.</p>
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
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">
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

              {/* Winning Criteria */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Winning Criteria</Label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {(
                    [
                      {
                        id: 'Profit Target',
                        title: 'Profit Target',
                        desc: 'First qualified participant hitting profit target within drawdown limits.',
                      },
                      {
                        id: 'Highest Return at Competition End',
                        title: 'Highest Return at End',
                        desc: 'Highest verified return percentage when the competition ends.',
                      },
                      {
                        id: 'Profit Target + Risk Compliance',
                        title: 'Target + Risk Compliance',
                        desc: 'Must achieve profit target with zero rule infractions and meet minimum trades.',
                      },
                    ] as const
                  ).map((crit) => (
                    <button
                      key={crit.id}
                      type="button"
                      onClick={() => setWinningCriteria(crit.id)}
                      className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                        winningCriteria === crit.id
                          ? 'border-[var(--accent)] bg-[var(--accent-soft)] ring-1 ring-[var(--accent-ring)]'
                          : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">{crit.title}</div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{crit.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Scoring, Min Trades, Tie-Break */}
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
                    <option value="Net P&L ($)">Net P&amp;L</option>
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

              {/* Minimum Trading Days */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0 mt-0.5">
                      <CalendarDays className="w-4 h-4" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                        Minimum Trading Days Rule
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Require unique calendar trading days ({timezone}) before eligibility is confirmed.
                      </p>
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={minTradingDaysEnabled}
                      onChange={(e) => setMinTradingDaysEnabled(e.target.checked)}
                      className="w-4 h-4 rounded accent-[var(--accent)]"
                    />
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      {minTradingDaysEnabled ? 'Enabled' : 'Disabled'}
                    </span>
                  </label>
                </div>

                {minTradingDaysEnabled && (
                  <div className="pt-2 border-t border-slate-200/70 dark:border-slate-700/60 grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Required Minimum Trading Days *</Label>
                      <Input
                        type="number"
                        min="1"
                        max={computedDurationDays}
                        step="1"
                        value={minTradingDays}
                        onChange={(e) => setMinTradingDays(e.target.value)}
                      />
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 pt-5">
                      Must be between 1 and {computedDurationDays} days.
                    </p>
                  </div>
                )}
              </div>

              {/* Fair Play, Privacy & Enforcement (inside Competition Rules & Limits) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Fair Play Mode</Label>
                  <select
                    value={fairPlayMode}
                    onChange={(e) => setFairPlayMode(e.target.value as FairPlayMode)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="Fair Play">Fair Play (Standard Timestamp Audit)</option>
                    <option value="Strict Fair Play">Strict Fair Play (Real-Time Lock &amp; Audit)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Trade Sharing Privacy Mode</Label>
                  <select
                    value={privacyMode}
                    onChange={(e) => setPrivacyMode(e.target.value as PrivacyMode)}
                    className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
                  >
                    <option value="Standard">Standard (R, Market &amp; P&amp;L Shared)</option>
                    <option value="Strict Competition">Strict Competition (R-Multiples Shared)</option>
                    <option value="Flexible Journal">Flexible Journal (Full Notes &amp; Charts)</option>
                  </select>
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/30 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!allowRuleChangesDuringCompetition}
                  onChange={(e) => setAllowRuleChangesDuringCompetition(!e.target.checked)}
                  className="mt-0.5 accent-[var(--accent)]"
                />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Lock capital &amp; winning rules once competition starts (Recommended)
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Prevents mid-competition goal post shifts after traders submit live executions.
                  </p>
                </div>
              </label>

              <div className="space-y-2">
                <Label className="text-xs font-semibold">Supported Enforcement Guardrails</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {SUPPORTED_RULE_OPTIONS.map((opt) => {
                    const checked = selectedRuleTypes.includes(opt.type);
                    return (
                      <label
                        key={opt.type}
                        className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-all ${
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
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">{opt.description}</p>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 6. FINAL REVIEW & LAUNCH */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            6. Final Review
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Verify your competition settings before launching.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
          <div className="space-y-1.5">
            <p><strong className="text-slate-700 dark:text-slate-300">Competition:</strong> {name.trim() || 'Untitled Competition'}</p>
            <p>
              <strong className="text-slate-700 dark:text-slate-300">Schedule:</strong>{' '}
              {Number.isFinite(startMs) ? new Date(startMs).toLocaleDateString() : '—'} –{' '}
              {Number.isFinite(endMs) ? new Date(endMs).toLocaleDateString() : '—'} ({computedDurationDays} days · {timezone})
            </p>
            <p><strong className="text-slate-700 dark:text-slate-300">Participants:</strong> Unlimited Participants</p>
            <p><strong className="text-slate-700 dark:text-slate-300">Visibility:</strong> {visibility === 'public' ? 'Public' : 'Private (4-digit invite code)'}</p>
            <p>
              <strong className="text-slate-700 dark:text-slate-300">Prize:</strong>{' '}
              {prizeEnabled
                ? `${prizeTitle || 'Configured'} (${prizeType}${prizeAmount ? ` · ${prizeCurrency} ${prizeAmount}` : ''})`
                : 'No prize configured'}
            </p>
          </div>

          <div className="space-y-1.5">
            <p><strong className="text-slate-700 dark:text-slate-300">Starting Capital:</strong> {formatCurrencyWithSymbol(parsedCapital, currency, 0)} ({currency})</p>
            <p><strong className="text-slate-700 dark:text-slate-300">Winning Criteria:</strong> {winningCriteria} ({scoringMode})</p>
            <p>
              <strong className="text-slate-700 dark:text-slate-300">Risk Limits:</strong> Target {profitTargetPercent}% · Max DD {maxDrawdownPercent}%
              {dailyDrawdownEnabled ? ` · Daily ${dailyDrawdownPercent}%` : ''}
            </p>
            <p>
              <strong className="text-slate-700 dark:text-slate-300">Eligibility:</strong> Min {minTrades} trades
              {minTradingDaysEnabled ? ` · Min ${minTradingDays} trading days` : ''}
            </p>
            {(posterUpload?.url || (prizeEnabled && (prizeImageUpload?.url || prizeImageUrl))) && (
              <div className="flex items-center gap-3 pt-1.5">
                {posterUpload?.url && (
                  <img
                    src={posterUpload.url}
                    alt="Competition banner thumbnail"
                    className="h-12 w-20 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                )}
                {prizeEnabled && (prizeImageUpload?.url || prizeImageUrl) && (
                  <img
                    src={prizeImageUpload?.url || prizeImageUrl}
                    alt="Prize thumbnail"
                    className="h-12 w-12 object-cover rounded-lg border border-slate-200 dark:border-slate-700"
                  />
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/arena')}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={handleReset}
              disabled={isSubmitting || pendingPosterUpload || pendingPrizeUpload}
              className="gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </Button>
          </div>

          <Button
            type="submit"
            disabled={isSubmitting || pendingPosterUpload || pendingPrizeUpload}
            className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold gap-1.5 min-w-[180px]"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {pendingPosterUpload || pendingPrizeUpload
                ? 'Uploading Image...'
                : isSubmitting
                ? 'Creating...'
                : 'Launch Competition'}
            </span>
          </Button>
        </div>
      </section>
    </form>
  );
}
