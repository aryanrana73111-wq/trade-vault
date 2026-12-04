import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  calculateAbsoluteReturn,
  calculateCAGR,
  calculateInflationAdjustedRate,
  calculateLumpSum,
  calculateSIP,
  calculateSWP,
  calculateStepUpSIP,
} from '@/lib/investmentCalculators';
import { formatCurrencyWhole } from '@/lib/investmentFormat';
import { INVESTMENT_GLOSSARY_TERMS } from '@/config/investmentFeatures';
import { InvestmentWorkspaceProps } from './workspaceTypes';

const ALLOC_COLORS = [
  '#2563eb',
  '#10b981',
  '#06b6d4',
  '#f59e0b',
  '#a855f7',
  '#ec4899',
  '#64748b',
  '#ef4444',
];

export const CalculatorsPlanningWorkspace: React.FC<InvestmentWorkspaceProps> = ({
  featureId,
  savedScenarios,
  onSaveCalculatorScenario,
  onDeleteCalculatorScenario,
  onOpenHowTo,
}) => {
  const [ccy, setCcy] = useState<'INR' | 'USD'>('INR');
  const [scenarioName, setScenarioName] = useState('');

  // SIP (#41)
  const [sipMonthly, setSipMonthly] = useState(10000);
  const [sipRate, setSipRate] = useState(12);
  const [sipYears, setSipYears] = useState(15);
  const [sipFreq, setSipFreq] = useState<'monthly' | 'quarterly' | 'weekly'>('monthly');

  // Step-Up SIP (#42)
  const [stepMonthly, setStepMonthly] = useState(10000);
  const [stepPct, setStepPct] = useState(10);
  const [stepRate, setStepRate] = useState(12);
  const [stepYears, setStepYears] = useState(15);

  // SWP (#55)
  const [swpCorpus, setSwpCorpus] = useState(5000000);
  const [swpWithdraw, setSwpWithdraw] = useState(30000);
  const [swpRate, setSwpRate] = useState(8);
  const [swpYears, setSwpYears] = useState(20);

  // Lump-Sum (#56)
  const [lsAmount, setLsAmount] = useState(500000);
  const [lsRate, setLsRate] = useState(12);
  const [lsYears, setLsYears] = useState(10);

  // CAGR & Scenarios (#59)
  const [cagrInitial, setCagrInitial] = useState(100000);
  const [cagrFinal, setCagrFinal] = useState(250000);
  const [cagrYears, setCagrYears] = useState(5);
  const [inflationPct, setInflationPct] = useState(6);

  // Asset Allocation Planner (#57)
  const [allocCorpus, setAllocCorpus] = useState(1000000);
  const [allocWeights, setAllocWeights] = useState<Record<string, number>>({
    'Indian Equities': 35,
    'US Equities': 20,
    'Debt & Bonds': 20,
    'Gold / Silver': 10,
    'Crypto': 5,
    'Forex / Intl': 0,
    'Cash / Liquid': 10,
    'Commodities': 0,
  });

  // Risk & Horizon Quiz (#58)
  const [quizHorizon, setQuizHorizon] = useState(2); // 0=short,1=med,2=long
  const [quizDropReaction, setQuizDropReaction] = useState(2); // 0=sell,1=hold,2=buy more
  const [quizEmergency, setQuizEmergency] = useState(2); // 0=none,1=3m,2=6m+
  const [quizIncomeStability, setQuizIncomeStability] = useState(2);

  // Glossary Search (#60)
  const [glossaryQuery, setGlossaryQuery] = useState('');

  const HypotheticalNotice = () => (
    <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>
        Hypothetical mathematical projection assuming steady compounding. Real market investments fluctuate daily and carry risk of capital loss; past or modeled rates are not guarantees.
      </span>
    </div>
  );

  const SaveAndResetBar = ({
    type,
    inputs,
    outputs,
    onReset,
  }: {
    type: 'sip' | 'stepup_sip' | 'swp' | 'lumpsum' | 'cagr' | 'allocation';
    inputs: Record<string, any>;
    outputs: Record<string, any>;
    onReset: () => void;
  }) => (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-white/10">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const label = scenarioName.trim() || `${type.toUpperCase()} Scenario (${new Date().toLocaleDateString()})`;
          await onSaveCalculatorScenario({
            name: label,
            calculatorType: type,
            inputs,
            outputs,
          });
          setScenarioName('');
        }}
        className="flex flex-wrap items-center gap-2"
      >
        <input
          type="text"
          value={scenarioName}
          onChange={(e) => setScenarioName(e.target.value)}
          placeholder="Name scenario to save..."
          className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
        >
          <Bookmark className="w-3.5 h-3.5" /> Save Scenario
        </button>
      </form>
      <div className="flex items-center gap-2">
        <select
          value={ccy}
          onChange={(e) => setCcy(e.target.value as any)}
          className="px-2.5 py-1.5 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
        >
          <option value="INR">INR (₹)</option>
          <option value="USD">USD ($)</option>
        </select>
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 hover:border-[var(--accent)] cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
      </div>
    </div>
  );

  // Saved Scenarios List Component
  const SavedScenariosList = () =>
    savedScenarios.length > 0 ? (
      <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-2.5">
        <div className="text-xs font-bold text-slate-900 dark:text-white">
          Your Saved Scenarios ({savedScenarios.length})
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {savedScenarios.slice(0, 6).map((sc) => (
            <div
              key={sc.id}
              className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b] flex items-start justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900 dark:text-white truncate">{sc.name}</div>
                <div className="text-[10px] font-mono uppercase text-[var(--accent)]">{sc.calculatorType}</div>
              </div>
              <button
                type="button"
                onClick={() => onDeleteCalculatorScenario(sc.id)}
                className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>
    ) : null;

  // ================== FEATURE 41: SIP CALCULATOR ==================
  if (featureId === 'mf-sip-calc') {
    const res = useMemo(() => {
      try {
        return calculateSIP(sipMonthly, sipRate, sipYears, sipFreq);
      } catch {
        return null;
      }
    }, [sipMonthly, sipRate, sipYears, sipFreq]);

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">SIP Calculator (Systematic Investment Plan)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            End-of-period compounding projection with weekly, monthly & quarterly contribution schedules.
          </p>
        </div>
        <HypotheticalNotice />

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Monthly Contribution</label>
              <input
                type="number"
                value={sipMonthly}
                onChange={(e) => setSipMonthly(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Expected Annual Return (%)</label>
              <input
                type="number"
                step="0.5"
                value={sipRate}
                onChange={(e) => setSipRate(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Duration (Years)</label>
              <input
                type="number"
                min={1}
                max={50}
                value={sipYears}
                onChange={(e) => setSipYears(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Frequency</label>
              <select
                value={sipFreq}
                onChange={(e) => setSipFreq(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="weekly">Weekly</option>
              </select>
            </div>
          </div>

          {res && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Total Invested</div>
                  <div className="text-xl font-extrabold mt-0.5">{formatCurrencyWhole(res.invested, ccy)}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Hypothetical Gains</div>
                  <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrencyWhole(res.estimatedGains, ccy)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                  <div className="font-sans text-[var(--accent)] font-bold">Estimated Corpus</div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {formatCurrencyWhole(res.estimatedValue, ccy)}
                  </div>
                </div>
              </div>

              <div className="h-[250px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={res.yearlyBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="year" tickFormatter={(y) => `Yr ${y}`} tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={(v) => formatCurrencyWhole(v, ccy)} tick={{ fontSize: 10 }} width={75} />
                    <Tooltip formatter={(v: any) => formatCurrencyWhole(Number(v), ccy)} />
                    <Area type="monotone" dataKey="value" name="Total Value" stroke="#10b981" fill="#10b981" fillOpacity={0.2} />
                    <Area type="monotone" dataKey="invested" name="Invested" stroke="#2563eb" fill="#2563eb" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <SaveAndResetBar
                type="sip"
                inputs={{ sipMonthly, sipRate, sipYears, sipFreq, ccy }}
                outputs={{ invested: res.invested, estimatedValue: res.estimatedValue }}
                onReset={() => {
                  setSipMonthly(10000);
                  setSipRate(12);
                  setSipYears(15);
                  setSipFreq('monthly');
                }}
              />
            </>
          )}
        </div>
        <SavedScenariosList />
      </div>
    );
  }

  // ================== FEATURE 42: STEP-UP SIP CALCULATOR ==================
  if (featureId === 'mf-stepup-calc') {
    const res = useMemo(() => {
      try {
        return calculateStepUpSIP(stepMonthly, stepPct, stepRate, stepYears);
      } catch {
        return null;
      }
    }, [stepMonthly, stepPct, stepRate, stepYears]);

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Step-Up SIP Calculator</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Increases monthly SIP automatically each year by your chosen Step-Up percentage.
          </p>
        </div>
        <HypotheticalNotice />

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Starting Monthly SIP</label>
              <input
                type="number"
                value={stepMonthly}
                onChange={(e) => setStepMonthly(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Annual Step-Up (%)</label>
              <input
                type="number"
                min={0}
                max={100}
                value={stepPct}
                onChange={(e) => setStepPct(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Expected Return (% p.a.)</label>
              <input
                type="number"
                step="0.5"
                value={stepRate}
                onChange={(e) => setStepRate(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Years</label>
              <input
                type="number"
                min={1}
                max={50}
                value={stepYears}
                onChange={(e) => setStepYears(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
          </div>

          {res && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Total Capital Contributed</div>
                  <div className="text-xl font-extrabold mt-0.5">{formatCurrencyWhole(res.invested, ccy)}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Estimated Gains</div>
                  <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrencyWhole(res.estimatedGains, ccy)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                  <div className="font-sans text-[var(--accent)] font-bold">Final Step-Up Corpus</div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {formatCurrencyWhole(res.estimatedValue, ccy)}
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 dark:border-white/10 overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                      <th className="p-2.5 align-middle">Year</th>
                      <th className="p-2.5 text-center align-middle">Monthly SIP</th>
                      <th className="p-2.5 text-center align-middle">Cumulative Invested</th>
                      <th className="p-2.5 text-center align-middle">Projected Corpus</th>
                    </tr>
                  </thead>
                  <tbody>
                    {res.yearlyBreakdown.map((y) => (
                      <tr key={y.year} className="border-b border-slate-100 dark:border-white/5">
                        <td className="p-2.5 align-middle">Year {y.year}</td>
                        <td className="p-2.5 text-center align-middle">{formatCurrencyWhole(y.monthlyContribution, ccy)}</td>
                        <td className="p-2.5 text-center align-middle">{formatCurrencyWhole(y.invested, ccy)}</td>
                        <td className="p-2.5 text-center align-middle font-bold text-emerald-600 dark:text-emerald-400">
                          {formatCurrencyWhole(y.value, ccy)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <SaveAndResetBar
                type="stepup_sip"
                inputs={{ stepMonthly, stepPct, stepRate, stepYears, ccy }}
                outputs={{ invested: res.invested, estimatedValue: res.estimatedValue }}
                onReset={() => {
                  setStepMonthly(10000);
                  setStepPct(10);
                  setStepRate(12);
                  setStepYears(15);
                }}
              />
            </>
          )}
        </div>
        <SavedScenariosList />
      </div>
    );
  }

  // ================== FEATURE 55: SWP CALCULATOR ==================
  if (featureId === 'calc-swp') {
    const res = useMemo(() => {
      try {
        return calculateSWP(swpCorpus, swpWithdraw, swpRate, swpYears, 'monthly');
      } catch {
        return null;
      }
    }, [swpCorpus, swpWithdraw, swpRate, swpYears]);

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">SWP Calculator (Systematic Withdrawal Plan)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Simulates regular monthly withdrawals and tracks corpus sustainability or depletion month.
          </p>
        </div>
        <HypotheticalNotice />

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Initial Corpus</label>
              <input
                type="number"
                value={swpCorpus}
                onChange={(e) => setSwpCorpus(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Monthly Withdrawal</label>
              <input
                type="number"
                value={swpWithdraw}
                onChange={(e) => setSwpWithdraw(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Expected Return (% p.a.)</label>
              <input
                type="number"
                step="0.5"
                value={swpRate}
                onChange={(e) => setSwpRate(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Horizon (Years)</label>
              <input
                type="number"
                min={1}
                max={50}
                value={swpYears}
                onChange={(e) => setSwpYears(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
          </div>

          {res && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Total Withdrawn</div>
                  <div className="text-xl font-extrabold mt-0.5">{formatCurrencyWhole(res.totalWithdrawn, ccy)}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Remaining Final Corpus</div>
                  <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrencyWhole(res.remainingValue, ccy)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Corpus Longevity</div>
                  <div className={`text-sm font-bold mt-1 ${res.exhaustedMonths ? 'text-rose-600' : 'text-emerald-600'}`}>
                    {res.exhaustedMonths
                      ? `Exhausted in Month ${res.exhaustedMonths} (${(res.exhaustedMonths / 12).toFixed(1)} yrs)`
                      : `Sustained full ${swpYears} years`}
                  </div>
                </div>
              </div>

              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={res.yearlyBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="year" tickFormatter={(y) => `Yr ${y}`} tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={(v) => formatCurrencyWhole(v, ccy)} tick={{ fontSize: 10 }} width={75} />
                    <Tooltip formatter={(v: any) => formatCurrencyWhole(Number(v), ccy)} />
                    <Area type="monotone" dataKey="balance" name="Remaining Balance" stroke="#2563eb" fill="#2563eb" fillOpacity={0.2} />
                    <Area type="monotone" dataKey="withdrawn" name="Cumulative Withdrawn" stroke="#f59e0b" fill="#f59e0b" fillOpacity={0.15} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <SaveAndResetBar
                type="swp"
                inputs={{ swpCorpus, swpWithdraw, swpRate, swpYears, ccy }}
                outputs={{ totalWithdrawn: res.totalWithdrawn, remainingValue: res.remainingValue }}
                onReset={() => {
                  setSwpCorpus(5000000);
                  setSwpWithdraw(30000);
                  setSwpRate(8);
                  setSwpYears(20);
                }}
              />
            </>
          )}
        </div>
        <SavedScenariosList />
      </div>
    );
  }

  // ================== FEATURE 56: LUMP-SUM CALCULATOR ==================
  if (featureId === 'calc-lumpsum') {
    const res = useMemo(() => {
      try {
        return calculateLumpSum(lsAmount, lsRate, lsYears);
      } catch {
        return null;
      }
    }, [lsAmount, lsRate, lsYears]);

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Lump-Sum Compounding Calculator</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Projects one-time capital compounding over your chosen holding period.
          </p>
        </div>
        <HypotheticalNotice />

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">One-Time Principal</label>
              <input
                type="number"
                value={lsAmount}
                onChange={(e) => setLsAmount(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Hypothetical CAGR (%)</label>
              <input
                type="number"
                step="0.5"
                value={lsRate}
                onChange={(e) => setLsRate(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Years</label>
              <input
                type="number"
                min={1}
                max={50}
                value={lsYears}
                onChange={(e) => setLsYears(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
          </div>

          {res && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Initial Principal</div>
                  <div className="text-xl font-extrabold mt-0.5">{formatCurrencyWhole(res.invested, ccy)}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
                  <div className="font-sans text-slate-500">Projected Gains</div>
                  <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                    {formatCurrencyWhole(res.estimatedGains, ccy)}
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
                  <div className="font-sans text-[var(--accent)] font-bold">Future Value</div>
                  <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {formatCurrencyWhole(res.estimatedValue, ccy)}
                  </div>
                </div>
              </div>

              <div className="h-[240px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={res.yearlyBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                    <XAxis dataKey="year" tickFormatter={(y) => `Yr ${y}`} tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={(v) => formatCurrencyWhole(v, ccy)} tick={{ fontSize: 10 }} width={75} />
                    <Tooltip formatter={(v: any) => formatCurrencyWhole(Number(v), ccy)} />
                    <Area type="monotone" dataKey="value" name="Projected Value" stroke="#10b981" fill="#10b981" fillOpacity={0.22} />
                    <Area type="monotone" dataKey="invested" name="Principal" stroke="#64748b" fill="#64748b" fillOpacity={0.12} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <SaveAndResetBar
                type="lumpsum"
                inputs={{ lsAmount, lsRate, lsYears, ccy }}
                outputs={{ estimatedValue: res.estimatedValue }}
                onReset={() => {
                  setLsAmount(500000);
                  setLsRate(12);
                  setLsYears(10);
                }}
              />
            </>
          )}
        </div>
        <SavedScenariosList />
      </div>
    );
  }

  // ================== FEATURE 57: ASSET ALLOCATION PLANNER ==================
  if (featureId === 'calc-allocation') {
    const totalPct = Object.values(allocWeights).reduce((a, b) => a + b, 0);
    const maxSingle = Math.max(...Object.values(allocWeights));
    const highRiskPct = (allocWeights['Crypto'] || 0) + (allocWeights['Commodities'] || 0);
    const chartData = Object.entries(allocWeights)
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value, amount: (allocCorpus * value) / 100 }));

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Asset Allocation Planner (Educational Model)</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Design a hypothetical diversified mix across 8 asset classes with real-time concentration & volatility checks.
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs">
              <label className="font-semibold mr-2">Planned Capital:</label>
              <input
                type="number"
                value={allocCorpus}
                onChange={(e) => setAllocCorpus(Math.max(0, Number(e.target.value)))}
                className="px-3 py-1.5 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div
              className={`text-xs font-mono font-bold px-3 py-1 rounded-lg ${
                totalPct === 100 ? 'bg-emerald-500/10 text-emerald-600' : 'bg-amber-500/10 text-amber-600'
              }`}
            >
              Total Allocation: {totalPct}% {totalPct !== 100 ? '(Adjust sliders to equal 100%)' : '✓ Balanced 100%'}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-center">
            <div className="space-y-2.5 text-xs">
              {Object.entries(allocWeights).map(([cls, pct]) => (
                <div key={cls} className="space-y-1">
                  <div className="flex justify-between font-mono">
                    <span className="font-sans font-semibold text-slate-800 dark:text-slate-200">{cls}</span>
                    <span>
                      {pct}% ({formatCurrencyWhole((allocCorpus * pct) / 100, ccy)})
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pct}
                    onChange={(e) =>
                      setAllocWeights((w) => ({ ...w, [cls]: Number(e.target.value) }))
                    }
                    className="w-full accent-[var(--accent)]"
                  />
                </div>
              ))}
            </div>

            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={chartData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={95} paddingAngle={2}>
                    {chartData.map((_, idx) => (
                      <Cell key={idx} fill={ALLOC_COLORS[idx % ALLOC_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(val: any) => `${val}%`} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          {(maxSingle > 50 || highRiskPct > 25) && (
            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 space-y-1">
              {maxSingle > 50 && (
                <div>• Concentration Warning: A single asset class exceeds 50% ({maxSingle}%), increasing single-market exposure.</div>
              )}
              {highRiskPct > 25 && (
                <div>• Volatility Warning: High-volatility sleeves (Crypto + Commodities = {highRiskPct}%) historically experience &gt;50% drawdowns.</div>
              )}
            </div>
          )}

          <SaveAndResetBar
            type="allocation"
            inputs={{ allocCorpus, allocWeights, ccy }}
            outputs={{ totalPct }}
            onReset={() =>
              setAllocWeights({
                'Indian Equities': 35,
                'US Equities': 20,
                'Debt & Bonds': 20,
                'Gold / Silver': 10,
                Crypto: 5,
                'Forex / Intl': 0,
                'Cash / Liquid': 10,
                Commodities: 0,
              })
            }
          />
        </div>
      </div>
    );
  }

  // ================== FEATURE 58: RISK & HORIZON PROFILE ==================
  if (featureId === 'calc-risk-profile') {
    const score = quizHorizon + quizDropReaction + quizEmergency + quizIncomeStability;
    const profile =
      score <= 2
        ? {
            name: 'Capital Preservation Focus (Conservative)',
            mix: '65% Debt & Liquid Funds · 20% Large-Cap Index · 10% Gold · 5% Cash',
            note: 'Shorter time horizons or limited emergency buffers leave little room for severe equity or crypto drawdowns.',
          }
        : score <= 5
          ? {
              name: 'Balanced Growth & Cushion (Moderate)',
              mix: '45% Indian/US Large-Cap Equities · 35% Debt/Hybrid · 15% Gold · 5% Liquid Cash',
              note: 'Balances long-term compounding against multi-year drawdown protection.',
            }
          : {
              name: 'Long-Horizon Growth Focus (Aggressive Educational)',
              mix: '65% Diversified Equities (India + US) · 15% Debt · 10% Gold · 10% High-Vol Alternatives',
              note: 'Suitable only when backed by a 6+ month emergency reserve and multi-year patience during 30%+ drawdowns.',
            };

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Investment Risk & Horizon Self-Assessment</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Educational questionnaire evaluating horizon, emergency liquidity & drawdown tolerance (not personalized SEBI/SEC investment advice).
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-bold mb-1">1. Primary Investment Horizon</label>
              <select
                value={quizHorizon}
                onChange={(e) => setQuizHorizon(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                <option value={0}>Under 2 Years (Short-Term)</option>
                <option value={1}>2 to 5 Years (Medium-Term)</option>
                <option value={2}>5+ Years (Long-Term Compounding)</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">2. Reaction to a 25% Portfolio Decline</label>
              <select
                value={quizDropReaction}
                onChange={(e) => setQuizDropReaction(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                <option value={0}>Sell immediately to stop further losses</option>
                <option value={1}>Hold cautiously and pause new additions</option>
                <option value={2}>Stay invested / continue systematic SIP additions</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">3. Emergency Cash Reserve Coverage</label>
              <select
                value={quizEmergency}
                onChange={(e) => setQuizEmergency(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                <option value={0}>Less than 1 month of expenses</option>
                <option value={1}>3–5 months in liquid savings</option>
                <option value={2}>6+ months dedicated emergency fund</option>
              </select>
            </div>
            <div>
              <label className="block font-bold mb-1">4. Income Stability</label>
              <select
                value={quizIncomeStability}
                onChange={(e) => setQuizIncomeStability(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                <option value={0}>Highly variable / irregular income</option>
                <option value={1}>Moderately predictable</option>
                <option value={2}>Stable recurring income with surplus savings</option>
              </select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] space-y-1.5">
            <div className="text-sm font-extrabold text-[var(--accent)]">{profile.name}</div>
            <div className="font-mono font-bold text-slate-900 dark:text-white">
              Illustrative Educational Mix: {profile.mix}
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{profile.note}</p>
          </div>
        </div>
      </div>
    );
  }

  // ================== FEATURE 59: RETURN, CAGR & SCENARIO CALCULATOR ==================
  if (featureId === 'calc-cagr') {
    const absRet = calculateAbsoluteReturn(cagrInitial, cagrFinal);
    const cagr = calculateCAGR(cagrInitial, cagrFinal, cagrYears);
    const realCagr = calculateInflationAdjustedRate(cagr, inflationPct);

    const bear = calculateLumpSum(cagrInitial, Math.max(-20, cagr - 5), cagrYears);
    const base = calculateLumpSum(cagrInitial, cagr, cagrYears);
    const bull = calculateLumpSum(cagrInitial, cagr + 4, cagrYears);

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Return, CAGR, Real Return & Scenario Calculator</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Compute CAGR, absolute gain, inflation-adjusted purchasing power return, and Bear/Base/Bull projections.
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <label className="block font-semibold mb-1">Initial Value</label>
              <input
                type="number"
                value={cagrInitial}
                onChange={(e) => setCagrInitial(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Final Value</label>
              <input
                type="number"
                value={cagrFinal}
                onChange={(e) => setCagrFinal(Math.max(0, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Period (Years)</label>
              <input
                type="number"
                min={0.5}
                step="0.5"
                value={cagrYears}
                onChange={(e) => setCagrYears(Math.max(0.5, Number(e.target.value)))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Annual Inflation (%)</label>
              <input
                type="number"
                step="0.5"
                value={inflationPct}
                onChange={(e) => setInflationPct(Number(e.target.value))}
                className="w-full px-3 py-2 font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
              <div className="font-sans text-slate-500">Absolute Return</div>
              <div className="text-xl font-extrabold mt-0.5">{absRet.toFixed(2)}%</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#171d2b]">
              <div className="font-sans text-slate-500">Nominal CAGR</div>
              <div className="text-xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">
                {cagr.toFixed(2)}% p.a.
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)]">
              <div className="font-sans text-[var(--accent)] font-bold">Inflation-Adjusted Real CAGR</div>
              <div className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                {realCagr.toFixed(2)}% p.a.
              </div>
            </div>
          </div>

          {/* Best / Base / Worst Scenario Comparison */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
            <div className="p-3 rounded-xl border border-rose-500/25 bg-rose-500/5">
              <div className="font-sans font-bold text-rose-600 dark:text-rose-400">
                Conservative Case ({Math.max(-20, cagr - 5).toFixed(1)}%)
              </div>
              <div className="text-base font-bold mt-1">{formatCurrencyWhole(bear.estimatedValue, ccy)}</div>
            </div>
            <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]">
              <div className="font-sans font-bold">Base Case ({cagr.toFixed(1)}%)</div>
              <div className="text-base font-bold mt-1">{formatCurrencyWhole(base.estimatedValue, ccy)}</div>
            </div>
            <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5">
              <div className="font-sans font-bold text-emerald-600 dark:text-emerald-400">
                Optimistic Case ({(cagr + 4).toFixed(1)}%)
              </div>
              <div className="text-base font-bold mt-1">{formatCurrencyWhole(bull.estimatedValue, ccy)}</div>
            </div>
          </div>

          <SaveAndResetBar
            type="cagr"
            inputs={{ cagrInitial, cagrFinal, cagrYears, inflationPct }}
            outputs={{ cagr: Number(cagr.toFixed(2)), realCagr: Number(realCagr.toFixed(2)) }}
            onReset={() => {
              setCagrInitial(100000);
              setCagrFinal(250000);
              setCagrYears(5);
              setInflationPct(6);
            }}
          />
        </div>
        <SavedScenariosList />
      </div>
    );
  }

  // ================== FEATURE 60: EDUCATION & GLOSSARY ==================
  const terms = INVESTMENT_GLOSSARY_TERMS.filter(
    (t) =>
      !glossaryQuery.trim() ||
      t.term.toLowerCase().includes(glossaryQuery.toLowerCase()) ||
      t.explanation.toLowerCase().includes(glossaryQuery.toLowerCase())
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Investment Education & Glossary</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Plain-language definitions and practical numeric examples for beginning & intermediate investors.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenHowTo}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
        >
          <BookOpen className="w-3.5 h-3.5" /> Open Step-by-Step How-To Guides
        </button>
      </div>

      <input
        type="text"
        value={glossaryQuery}
        onChange={(e) => setGlossaryQuery(e.target.value)}
        placeholder="Filter glossary terms (CAGR, NAV, SIP, Max Drawdown, Spread)..."
        className="w-full max-w-md px-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {terms.map((item) => (
          <div
            key={item.term}
            className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-1.5"
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{item.term}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{item.explanation}</p>
            <div className="text-[11px] font-mono text-[var(--accent)] pt-1">Example: {item.example}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
