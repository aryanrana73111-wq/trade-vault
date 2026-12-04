import React, { useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  FlaskConical,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { ACADEMY_LESSONS, AcademyLessonDef } from '@/config/investmentModulesConfig';
import {
  calculateCAGR,
  calculateGoalRequiredSip,
  calculateInflationAdjustedRate,
  calculateLumpSum,
  calculateSIP,
  calculateStepUpSIP,
  calculateSWP,
  calculateXIRR,
} from '@/lib/investmentCalculators';
import { formatAssetPrice } from '@/lib/investmentFormat';
import {
  InvestmentCalculatorScenario,
  InvestmentGoal,
  InvestmentSipPlan,
} from '@/types/investment';
import {
  DataDisclosureBar,
  MetricCard,
  MonochromeAreaChart,
  MonochromeBarChart,
  MotionReveal,
  SectionHeader,
  SortableDataTable,
} from '@/components/investment/monochrome/MonochromePrimitives';
import { MonochromeWorkspaceProps } from './monochromeTypes';

export const MonochromeToolsAndAcademyModules: React.FC<MonochromeWorkspaceProps> = ({
  uid,
  activeModuleId,
  onSelectModule,
  quotesMap,
  portfolioAnalytics,
  demoMode,
  setDemoMode,
  sipPlans,
  onSaveSipPlan,
  onDeleteSipPlan,
  goals,
  onSaveGoal,
  onDeleteGoal,
  savedScenarios,
  onSaveCalculatorScenario,
  onDeleteCalculatorScenario,
  academyProgress,
  onSaveAcademyProgress,
}) => {
  // =========================================================================
  // 19. SIP INVESTMENT TRACKER STATE
  // =========================================================================
  const sipAssetChoices = useMemo(
    () =>
      INVESTMENT_ASSET_CATALOG.filter(
        (a) => a.assetClass === 'mutual_fund' || a.assetClass === 'indian_equity' || a.assetClass === 'us_etf'
      ),
    []
  );
  const [sipAssetId, setSipAssetId] = useState('mf-122639');
  const [sipMonthly, setSipMonthly] = useState('15000');
  const [sipDay, setSipDay] = useState('5');
  const [sipStartDate, setSipStartDate] = useState(() => new Date().toISOString().slice(0, 10));

  // =========================================================================
  // 20. SIP SIMULATOR & WEALTH CALCULATORS STATE
  // =========================================================================
  const [simTab, setSimTab] = useState<'sip' | 'stepup_sip' | 'swp' | 'lumpsum' | 'cagr'>('sip');
  const [simMonthly, setSimMonthly] = useState(25000);
  const [simInitialCorpus, setSimInitialCorpus] = useState(1000000);
  const [simReturnPct, setSimReturnPct] = useState(12);
  const [simInflationPct, setSimInflationPct] = useState(6);
  const [simYears, setSimYears] = useState(15);
  const [simStepUpPct, setSimStepUpPct] = useState(10);
  const [simWithdrawal, setSimWithdrawal] = useState(40000);
  const [simFinalValue, setSimFinalValue] = useState(2500000);
  const [scenarioName, setScenarioName] = useState('');

  // =========================================================================
  // 21. GOAL PLANNER STATE
  // =========================================================================
  const [goalName, setGoalName] = useState('');
  const [goalCat, setGoalCat] = useState<InvestmentGoal['category']>('Retirement');
  const [goalTargetToday, setGoalTargetToday] = useState('15000000');
  const [goalCurrentSavings, setGoalCurrentSavings] = useState('1200000');
  const [goalYear, setGoalYear] = useState(() => String(new Date().getFullYear() + 15));
  const [goalReturnPct, setGoalReturnPct] = useState('12');
  const [goalInfPct, setGoalInfPct] = useState('6');

  // =========================================================================
  // 22. WHAT-IF STRESS TEST SIMULATOR STATE
  // =========================================================================
  const [equityShockPct, setEquityShockPct] = useState(-20);
  const [rateShockBps, setRateShockBps] = useState(100); // +100 bps rate sensitivity proxy
  const [shiftAssetId, setShiftAssetId] = useState('');
  const [shiftDeltaPct, setShiftDeltaPct] = useState(10);

  // =========================================================================
  // 24. INVESTOR ACADEMY STATE
  // =========================================================================
  const [trackFilter, setTrackFilter] = useState<string>('ALL');
  const [selectedLesson, setSelectedLesson] = useState<AcademyLessonDef>(ACADEMY_LESSONS[0]);
  const [selectedAnswerIdx, setSelectedAnswerIdx] = useState<number | null>(null);
  const [quizSubmitted, setQuizSubmitted] = useState(false);

  // =========================================================================
  // 19. SIP INVESTMENT MODULE
  // =========================================================================
  if (activeModuleId === 'mod-sip-investment') {
    const computePlanMetrics = (plan: InvestmentSipPlan) => {
      const totalInvested = plan.installments.reduce((s, ins) => s + ins.amount, 0);
      const totalUnits = plan.installments.reduce((s, ins) => s + ins.units, 0);
      const q = quotesMap.get(plan.assetId);
      const latestNav = q?.price ?? (plan.installments[0]?.navOrPrice || 0);
      const currentValue = totalUnits * latestNav;
      const gain = currentValue - totalInvested;
      const xirrFlows = [
        ...plan.installments.map((ins) => ({ amount: -ins.amount, date: ins.date })),
        ...(currentValue > 0 ? [{ amount: currentValue, date: Date.now() }] : []),
      ];
      const xirr = xirrFlows.length >= 2 ? calculateXIRR(xirrFlows) : null;
      return { totalInvested, totalUnits, latestNav, currentValue, gain, xirr };
    };

    const aggregateInvested = sipPlans.reduce((s, p) => s + computePlanMetrics(p).totalInvested, 0);
    const aggregateValue = sipPlans.reduce((s, p) => s + computePlanMetrics(p).currentValue, 0);
    const activeMonthlyTotal = sipPlans
      .filter((p) => p.status === 'Active')
      .reduce((s, p) => s + p.monthlyAmount, 0);

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="19"
          title="SIP Investment Tracker"
          subtitle="Manage systematic equity/mutual fund plans, log real NAV installments, and compute exact Actual/365 SIP XIRR."
          badge={`${sipPlans.length} SIP PLANS`}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <MetricCard
            label="Active Monthly Commitment"
            value={`₹${activeMonthlyTotal.toLocaleString('en-IN')}/mo`}
            sublabel={`${sipPlans.filter((p) => p.status === 'Active').length} active plans`}
          />
          <MetricCard
            label="Logged SIP Invested"
            value={`₹${aggregateInvested.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
            sublabel="Sum of dated installments"
          />
          <MetricCard
            label="Current SIP Valuation"
            value={`₹${aggregateValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
            changePct={
              aggregateInvested > 0 ? ((aggregateValue - aggregateInvested) / aggregateInvested) * 100 : null
            }
            sublabel="Marked at latest NAV / price"
          />
        </div>

        {/* Create New SIP Form */}
        <div className="financial-card p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
            <Calculator className="w-4 h-4 text-[var(--inv-primary)]" />
            Create Systematic Investment Plan
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const asset = CATALOG_BY_ID.get(sipAssetId);
              const amt = Number(sipMonthly) || 0;
              if (!asset || amt <= 0) return;
              const liveNav = quotesMap.get(asset.id)?.price || 100;
              const firstInstallment =
                liveNav > 0
                  ? [
                      {
                        id: `ins-${Date.now()}`,
                        date: sipStartDate,
                        amount: amt,
                        navOrPrice: liveNav,
                        units: Number((amt / liveNav).toFixed(4)),
                      },
                    ]
                  : [];

              await onSaveSipPlan({
                id: `sip-${Date.now()}`,
                userId: uid || 'guest',
                assetId: asset.id,
                symbol: asset.symbol,
                assetName: asset.name,
                assetClass: asset.assetClass,
                currency: asset.currency,
                monthlyAmount: amt,
                sipDayOfMonth: Math.min(28, Math.max(1, Number(sipDay) || 5)),
                startDate: sipStartDate,
                status: 'Active',
                installments: firstInstallment,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              });
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div className="lg:col-span-2">
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Mutual Fund / Stock</label>
              <select
                value={sipAssetId}
                onChange={(e) => setSipAssetId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                {sipAssetChoices.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} · {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Monthly Amount</label>
              <input
                type="number"
                value={sipMonthly}
                onChange={(e) => setSipMonthly(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">SIP Day (1–28)</label>
              <input
                type="number"
                min={1}
                max={28}
                value={sipDay}
                onChange={(e) => setSipDay(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <button
              type="submit"
              className="inv-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add SIP Plan
            </button>
          </form>
        </div>

        {/* Active SIP Plans */}
        <div className="space-y-3">
          {sipPlans.length === 0 ? (
            <div className="financial-card p-8 text-center text-xs text-[var(--inv-text-muted)]">
              No SIP plans recorded yet. Create a plan above to begin tracking monthly installments and exact XIRR.
            </div>
          ) : (
            sipPlans.map((plan) => {
              const m = computePlanMetrics(plan);
              return (
                <div key={plan.id} className="financial-card p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[var(--inv-text)]">{plan.assetName}</span>
                        <span
                          className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${
                            plan.status === 'Active'
                              ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-[var(--inv-gain)]'
                              : 'border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)]'
                          }`}
                        >
                          {plan.status}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                        {plan.symbol} · ₹{plan.monthlyAmount.toLocaleString('en-IN')}/mo on Day {plan.sipDayOfMonth} ·{' '}
                        {plan.installments.length} installments logged
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const livePrice = quotesMap.get(plan.assetId)?.price || m.latestNav || 100;
                          const today = new Date().toISOString().slice(0, 10);
                          const newInst = {
                            id: `ins-${Date.now()}`,
                            date: today,
                            amount: plan.monthlyAmount,
                            navOrPrice: livePrice,
                            units: Number((plan.monthlyAmount / livePrice).toFixed(4)),
                          };
                          await onSaveSipPlan({
                            ...plan,
                            installments: [newInst, ...plan.installments],
                            updatedAt: Date.now(),
                          });
                        }}
                        className="inv-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        + Log Installment Today
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveSipPlan({
                            ...plan,
                            status: plan.status === 'Active' ? 'Paused' : 'Active',
                            updatedAt: Date.now(),
                          })
                        }
                        className="inv-btn-secondary px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer"
                      >
                        {plan.status === 'Active' ? 'Pause' : 'Resume'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteSipPlan(plan.id)}
                        className="p-2 text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2 border-t border-[var(--inv-border-subtle)] text-xs font-mono">
                    <div>
                      <span className="text-[var(--inv-text-muted)] block text-[10px]">INVESTED</span>
                      <span className="text-[var(--inv-text)] font-semibold">₹{m.totalInvested.toLocaleString('en-IN')}</span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] block text-[10px]">UNITS</span>
                      <span className="text-[var(--inv-text)] font-semibold">{m.totalUnits.toFixed(3)}</span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] block text-[10px]">LATEST NAV</span>
                      <span className="text-[var(--inv-text)] font-semibold">
                        {formatAssetPrice(m.latestNav, plan.currency, plan.assetClass)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] block text-[10px]">VALUE</span>
                      <span className="text-[var(--inv-text)] font-semibold">
                        ₹{m.currentValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] block text-[10px]">SIP XIRR</span>
                      <span
                        className={`font-semibold ${
                          m.xirr === null
                            ? 'text-[var(--inv-text-muted)]'
                            : m.xirr >= 0
                              ? 'text-[var(--inv-gain)]'
                              : 'text-[var(--inv-loss)]'
                        }`}
                      >
                        {m.xirr !== null ? `${m.xirr >= 0 ? '+' : ''}${m.xirr.toFixed(2)}%` : 'Need >1 day'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </MotionReveal>
    );
  }

  // =========================================================================
  // 20. SIP SIMULATOR & WEALTH WORKBENCH
  // =========================================================================
  if (activeModuleId === 'mod-sip-simulator') {
    const safeReturn = Math.max(0.1, simReturnPct);
    const safeYears = Math.max(1, simYears);
    const realRate = calculateInflationAdjustedRate(safeReturn, simInflationPct);

    const sipRes = calculateSIP(Math.max(0, simMonthly), safeReturn, safeYears);
    const stepUpRes = calculateStepUpSIP(Math.max(0, simMonthly), Math.max(0, simStepUpPct), safeReturn, safeYears);
    const swpRes = calculateSWP(Math.max(0, simInitialCorpus), Math.max(0, simWithdrawal), safeReturn, safeYears);
    const lumpRes = calculateLumpSum(Math.max(0, simInitialCorpus), safeReturn, safeYears);
    const cagrVal = calculateCAGR(Math.max(1, simInitialCorpus), Math.max(0, simFinalValue), safeYears);

    const activeChartData =
      simTab === 'sip'
        ? sipRes.yearlyBreakdown.map((r) => ({ year: `Yr ${r.year}`, invested: r.invested, value: r.value }))
        : simTab === 'stepup_sip'
          ? stepUpRes.yearlyBreakdown.map((r) => ({ year: `Yr ${r.year}`, invested: r.invested, value: r.value }))
          : simTab === 'swp'
            ? swpRes.yearlyBreakdown.map((r) => ({ year: `Yr ${r.year}`, invested: r.withdrawn, value: r.balance }))
            : lumpRes.yearlyBreakdown.map((r) => ({ year: `Yr ${r.year}`, invested: r.invested, value: r.value }));

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="20"
          title="SIP Simulator & Compounding Workbench"
          subtitle="Deterministic SIP, Step-Up SIP, SWP withdrawal sustainability, Lump-Sum, and CAGR calculators with real inflation-adjusted rate."
          badge="FINANCIAL ENGINE"
        />

        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] w-fit">
          {(
            [
              ['sip', 'Standard SIP'],
              ['stepup_sip', 'Step-Up SIP'],
              ['swp', 'SWP Withdrawal'],
              ['lumpsum', 'Lump Sum'],
              ['cagr', 'CAGR'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSimTab(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                simTab === id
                  ? 'bg-[var(--inv-primary)] text-white shadow-xs'
                  : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className="xl:col-span-5 financial-card p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[var(--inv-primary)]" />
              Simulation Inputs
            </h3>

            {(simTab === 'sip' || simTab === 'stepup_sip') && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--inv-text-secondary)]">Monthly Investment</span>
                  <span className="font-mono font-bold text-[var(--inv-primary)]">₹{simMonthly.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="range"
                  min={1000}
                  max={250000}
                  step={1000}
                  value={simMonthly}
                  onChange={(e) => setSimMonthly(Number(e.target.value))}
                  className="w-full accent-[var(--inv-primary)]"
                />
              </div>
            )}

            {simTab === 'stepup_sip' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--inv-text-secondary)]">Annual Step-Up %</span>
                  <span className="font-mono font-bold text-[var(--inv-primary)]">{simStepUpPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={simStepUpPct}
                  onChange={(e) => setSimStepUpPct(Number(e.target.value))}
                  className="w-full accent-[var(--inv-primary)]"
                />
              </div>
            )}

            {(simTab === 'swp' || simTab === 'lumpsum' || simTab === 'cagr') && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--inv-text-secondary)]">Initial Capital</span>
                  <span className="font-mono font-bold text-[var(--inv-text)]">₹{simInitialCorpus.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="number"
                  value={simInitialCorpus}
                  onChange={(e) => setSimInitialCorpus(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
                />
              </div>
            )}

            {simTab === 'swp' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--inv-text-secondary)]">Monthly Withdrawal</span>
                  <span className="font-mono font-bold text-[var(--inv-text)]">₹{simWithdrawal.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="number"
                  value={simWithdrawal}
                  onChange={(e) => setSimWithdrawal(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
                />
              </div>
            )}

            {simTab === 'cagr' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--inv-text-secondary)]">Ending Value</span>
                  <span className="font-mono font-bold text-[var(--inv-text)]">₹{simFinalValue.toLocaleString('en-IN')}</span>
                </div>
                <input
                  type="number"
                  value={simFinalValue}
                  onChange={(e) => setSimFinalValue(Number(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
                />
              </div>
            )}

            {simTab !== 'cagr' && (
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="text-[var(--inv-text-secondary)]">Expected Return % p.a.</span>
                  <span className="font-mono font-bold text-[var(--inv-gain)]">{simReturnPct}%</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={28}
                  step={0.5}
                  value={simReturnPct}
                  onChange={(e) => setSimReturnPct(Number(e.target.value))}
                  className="w-full accent-[var(--inv-primary)]"
                />
              </div>
            )}

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--inv-text-secondary)]">Horizon (Years)</span>
                <span className="font-mono font-bold text-[var(--inv-text)]">{simYears} Years</span>
              </div>
              <input
                type="range"
                min={1}
                max={40}
                step={1}
                value={simYears}
                onChange={(e) => setSimYears(Number(e.target.value))}
                className="w-full accent-[var(--inv-primary)]"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-[var(--inv-text-secondary)]">Inflation Assumption %</span>
                <span className="font-mono text-[var(--inv-text-secondary)]">
                  {simInflationPct}% (Real Rate: <strong className="text-[var(--inv-teal)]">{realRate.toFixed(2)}%</strong>)
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={12}
                step={0.5}
                value={simInflationPct}
                onChange={(e) => setSimInflationPct(Number(e.target.value))}
                className="w-full accent-[var(--inv-primary)]"
              />
            </div>

            {/* Save Scenario */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!scenarioName.trim()) return;
                await onSaveCalculatorScenario({
                  name: scenarioName.trim(),
                  calculatorType: simTab,
                  inputs: { simMonthly, simInitialCorpus, simReturnPct, simYears, simStepUpPct, simWithdrawal },
                  outputs:
                    simTab === 'sip'
                      ? { estimatedValue: sipRes.estimatedValue, invested: sipRes.invested }
                      : simTab === 'stepup_sip'
                        ? { estimatedValue: stepUpRes.estimatedValue, invested: stepUpRes.invested }
                        : simTab === 'swp'
                          ? { totalWithdrawn: swpRes.totalWithdrawn, remainingValue: swpRes.remainingValue }
                          : simTab === 'lumpsum'
                            ? { estimatedValue: lumpRes.estimatedValue }
                            : { cagrPct: cagrVal },
                });
                setScenarioName('');
              }}
              className="flex gap-2 pt-2 border-t border-[var(--inv-border)]"
            >
              <input
                type="text"
                value={scenarioName}
                onChange={(e) => setScenarioName(e.target.value)}
                placeholder="Scenario label..."
                className="flex-1 px-3 py-1.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
              <button
                type="submit"
                className="inv-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Save
              </button>
            </form>
          </div>

          <div className="xl:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {simTab === 'cagr' ? (
                <MetricCard
                  label="Computed CAGR"
                  value={`${cagrVal >= 0 ? '+' : ''}${cagrVal.toFixed(2)}% p.a.`}
                  changePct={cagrVal}
                  sublabel={`Across ${safeYears} years`}
                />
              ) : simTab === 'swp' ? (
                <>
                  <MetricCard
                    label="Total Withdrawn"
                    value={`₹${swpRes.totalWithdrawn.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                  />
                  <MetricCard
                    label="Ending Balance"
                    value={`₹${swpRes.remainingValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                    sublabel={
                      swpRes.exhaustedMonths ? `Depletes at month ${swpRes.exhaustedMonths}` : 'Corpus sustains'
                    }
                  />
                  <MetricCard
                    label="Net Wealth Generated"
                    value={`₹${swpRes.estimatedReturn.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                  />
                </>
              ) : (
                <>
                  <MetricCard
                    label="Total Invested"
                    value={`₹${(simTab === 'sip' ? sipRes.invested : simTab === 'stepup_sip' ? stepUpRes.invested : lumpRes.invested).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                  />
                  <MetricCard
                    label="Estimated Corpus"
                    value={`₹${(simTab === 'sip' ? sipRes.estimatedValue : simTab === 'stepup_sip' ? stepUpRes.estimatedValue : lumpRes.estimatedValue).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                  />
                  <MetricCard
                    label="Estimated Gains"
                    value={`₹${(simTab === 'sip' ? sipRes.estimatedGains : simTab === 'stepup_sip' ? stepUpRes.estimatedGains : lumpRes.estimatedGains).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                  />
                </>
              )}
            </div>

            {simTab !== 'cagr' && (
              <div className="financial-card p-4 sm:p-5">
                <MonochromeAreaChart
                  data={activeChartData}
                  xKey="year"
                  height={260}
                  series={[
                    { key: 'value', label: simTab === 'swp' ? 'Remaining Balance' : 'Projected Value' },
                    { key: 'invested', label: simTab === 'swp' ? 'Cumulative Withdrawn' : 'Invested Capital' },
                  ]}
                  valueFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`}
                />
              </div>
            )}

            {savedScenarios.length > 0 && (
              <div className="financial-card p-4 space-y-2">
                <div className="text-xs font-bold text-[var(--inv-text)]">Saved Calculator Scenarios ({savedScenarios.length})</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {savedScenarios.map((sc: InvestmentCalculatorScenario) => (
                    <div
                      key={sc.id}
                      className="p-2.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[var(--inv-text)]">{sc.name}</div>
                        <div className="font-mono text-[10px] text-[var(--inv-text-muted)] uppercase">{sc.calculatorType}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteCalculatorScenario(sc.id)}
                        className="p-1 text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </MotionReveal>
    );
  }

  // =========================================================================
  // 21. GOAL PLANNER
  // =========================================================================
  if (activeModuleId === 'mod-goal-planner') {
    const currentYear = new Date().getFullYear();

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="21"
          title="Inflation-Adjusted Goal Planner"
          subtitle="Translate retirement, property, education, and reserve goals into inflation-adjusted future targets and required monthly SIPs."
          badge={`${goals.length} GOALS`}
        />

        <div className="financial-card p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
            <Award className="w-4 h-4 text-[var(--inv-amber)]" />
            Add Financial Goal
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!goalName.trim()) return;
              await onSaveGoal({
                id: `goal-${Date.now()}`,
                userId: uid || 'guest',
                name: goalName.trim(),
                category: goalCat,
                targetAmount: Math.max(1000, Number(goalTargetToday) || 1000000),
                currentSavings: Math.max(0, Number(goalCurrentSavings) || 0),
                targetYear: Math.max(currentYear + 1, Number(goalYear) || currentYear + 10),
                expectedAnnualReturnPct: Number(goalReturnPct) || 12,
                inflationPct: Number(goalInfPct) || 6,
                currency: 'INR',
                createdAt: Date.now(),
                updatedAt: Date.now(),
              });
              setGoalName('');
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Goal Name</label>
              <input
                type="text"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="e.g. Financial Independence Corpus"
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Category</label>
              <select
                value={goalCat}
                onChange={(e) => setGoalCat(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                <option value="Retirement">Retirement</option>
                <option value="House">House</option>
                <option value="Education">Education</option>
                <option value="Car">Car</option>
                <option value="Emergency Fund">Emergency Fund</option>
                <option value="Custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Target Cost (Today ₹)</label>
              <input
                type="number"
                value={goalTargetToday}
                onChange={(e) => setGoalTargetToday(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Current Savings Earmarked (₹)</label>
              <input
                type="number"
                value={goalCurrentSavings}
                onChange={(e) => setGoalCurrentSavings(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Target Year</label>
              <input
                type="number"
                value={goalYear}
                onChange={(e) => setGoalYear(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Expected Return %</label>
              <input
                type="number"
                step="0.5"
                value={goalReturnPct}
                onChange={(e) => setGoalReturnPct(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Inflation %</label>
              <input
                type="number"
                step="0.5"
                value={goalInfPct}
                onChange={(e) => setGoalInfPct(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <button
              type="submit"
              className="inv-btn-primary px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer"
            >
              Calculate &amp; Save Goal
            </button>
          </form>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {goals.length === 0 ? (
            <div className="lg:col-span-2 financial-card p-8 text-center text-xs text-[var(--inv-text-muted)]">
              No wealth goals configured yet. Create a retirement, home, or education goal above.
            </div>
          ) : (
            goals.map((g) => {
              const yrs = Math.max(1, g.targetYear - currentYear);
              const calc = calculateGoalRequiredSip({
                targetAmountToday: g.targetAmount,
                currentSavings: g.currentSavings,
                years: yrs,
                expectedAnnualReturnPct: g.expectedAnnualReturnPct,
                inflationPct: g.inflationPct,
              });
              const coveragePct =
                calc.inflationAdjustedTarget > 0
                  ? Math.min(100, (calc.futureValueCurrentSavings / calc.inflationAdjustedTarget) * 100)
                  : 100;
              const barColor =
                coveragePct >= 75
                  ? 'bg-[var(--inv-gain)]'
                  : coveragePct >= 35
                    ? 'bg-[var(--inv-primary)]'
                    : 'bg-[var(--inv-amber)]';

              return (
                <div key={g.id} className="financial-card p-4 sm:p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] text-[var(--inv-primary)]">
                        {g.category} · {g.targetYear} ({yrs}Y)
                      </span>
                      <h4 className="text-sm font-bold text-[var(--inv-text)] mt-1.5">{g.name}</h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(g.id)}
                      className="p-1.5 text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs font-mono pt-2 border-t border-[var(--inv-border-subtle)]">
                    <div>
                      <span className="text-[var(--inv-text-muted)] text-[10px] block">INFLATION-ADJUSTED TARGET</span>
                      <span className="text-[var(--inv-text)] font-bold">
                        ₹{calc.inflationAdjustedTarget.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] text-[10px] block">REQUIRED MONTHLY SIP</span>
                      <span className="text-[var(--inv-primary)] font-bold">
                        ₹{calc.requiredMonthlySip.toLocaleString('en-IN')}/mo
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] text-[10px] block">FV OF CURRENT SAVINGS</span>
                      <span className="text-[var(--inv-gain)] font-semibold">
                        ₹{calc.futureValueCurrentSavings.toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--inv-text-muted)] text-[10px] block">CORPUS SHORTFALL</span>
                      <span className="text-[var(--inv-amber)] font-semibold">
                        ₹{calc.shortfall.toLocaleString('en-IN')}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono text-[var(--inv-text-muted)]">
                      <span>Existing Savings Coverage</span>
                      <span className="text-[var(--inv-text)] font-bold">{coveragePct.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[var(--inv-secondary)] overflow-hidden">
                      <div className={`h-full ${barColor} rounded-full transition-all`} style={{ width: `${coveragePct}%` }} />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </MotionReveal>
    );
  }

  // =========================================================================
  // 22. WHAT-IF STRESS TEST SIMULATOR
  // =========================================================================
  if (activeModuleId === 'mod-what-if') {
    const holdings = portfolioAnalytics.holdings;
    const baseVal = portfolioAnalytics.totalCurrentValue;
    // Approximate equity + duration/rate shock sensitivity cleanly per asset class
    const stressRows = holdings.map((h) => {
      const betaProxy =
        h.assetClass === 'crypto'
          ? 1.5
          : h.assetClass === 'indian_equity' || h.assetClass === 'us_equity'
            ? 1.0
            : h.assetClass === 'metal'
              ? 0.4
              : 0.7;
      const rateImpactPct = -(rateShockBps / 100) * (h.assetClass === 'indian_equity' || h.assetClass === 'us_equity' ? 1.8 : 0.8);
      const extraWeightMultiplier = shiftAssetId === h.assetId ? 1 + shiftDeltaPct / 100 : 1;
      const shockFactor = 1 + (equityShockPct * betaProxy + rateImpactPct) / 100;
      const preVal = h.currentValue * extraWeightMultiplier;
      const postVal = Math.max(0, preVal * shockFactor);
      return {
        symbol: h.symbol,
        preVal: Math.round(preVal),
        postVal: Math.round(postVal),
        impactPct: preVal > 0 ? ((postVal - preVal) / preVal) * 100 : 0,
      };
    });

    const totalPre = stressRows.reduce((s, r) => s + r.preVal, 0);
    const totalPost = stressRows.reduce((s, r) => s + r.postVal, 0);
    const netDelta = totalPost - totalPre;

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="22"
          title="What-If Portfolio Stress Simulator"
          subtitle="Apply market drawdown shocks, interest-rate sensitivity shifts (+bps), and single-position scaling across your holdings."
          badge={demoMode ? 'DEMO DATA' : 'LIVE LEDGER'}
          rightSlot={
            holdings.length === 0 ? (
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="inv-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Load Demo Portfolio
              </button>
            ) : undefined
          }
        />

        {holdings.length === 0 ? (
          <div className="financial-card p-8 text-center text-xs text-[var(--inv-text-muted)]">
            Add transactions in My Portfolio or enable Demo Preview to run What-If portfolio stress tests.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <MetricCard
                label="Baseline Portfolio Value"
                value={`₹${baseVal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
              />
              <MetricCard
                label="Post-Shock Valuation"
                value={`₹${totalPost.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                changePct={totalPre > 0 ? (netDelta / totalPre) * 100 : 0}
              />
              <MetricCard
                label="Projected Dollar Impact"
                value={`${netDelta >= 0 ? '+' : '-'}₹${Math.abs(netDelta).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
                changePct={totalPre > 0 ? (netDelta / totalPre) * 100 : 0}
                sublabel={`Equity shock ${equityShockPct}% · Rate ${rateShockBps >= 0 ? '+' : ''}${rateShockBps} bps`}
              />
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-5 financial-card p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
                  <FlaskConical className="w-4 h-4 text-[var(--inv-violet)]" />
                  Shock Parameters
                </h3>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--inv-text-secondary)]">Broad Equity Index Shock</span>
                    <span
                      className={`font-mono font-bold ${
                        equityShockPct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
                      }`}
                    >
                      {equityShockPct >= 0 ? '+' : ''}
                      {equityShockPct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-50}
                    max={35}
                    step={5}
                    value={equityShockPct}
                    onChange={(e) => setEquityShockPct(Number(e.target.value))}
                    className="w-full accent-[var(--inv-primary)]"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-[var(--inv-text-secondary)]">Policy Rate / Discount Yield Shift</span>
                    <span
                      className={`font-mono font-bold ${
                        rateShockBps <= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-amber)]'
                      }`}
                    >
                      {rateShockBps >= 0 ? '+' : ''}
                      {rateShockBps} bps
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-200}
                    max={300}
                    step={25}
                    value={rateShockBps}
                    onChange={(e) => setRateShockBps(Number(e.target.value))}
                    className="w-full accent-[var(--inv-primary)]"
                  />
                </div>

                <div className="pt-2 border-t border-[var(--inv-border)] space-y-2">
                  <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block">
                    Scale Single Holding Position
                  </label>
                  <select
                    value={shiftAssetId}
                    onChange={(e) => setShiftAssetId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                  >
                    <option value="">None (Current Weights)</option>
                    {holdings.map((h) => (
                      <option key={h.assetId} value={h.assetId}>
                        {h.symbol} (Current ₹{h.currentValue.toLocaleString('en-IN')})
                      </option>
                    ))}
                  </select>
                  {shiftAssetId && (
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-[var(--inv-text-secondary)]">Position Change</span>
                        <span className="font-mono font-bold text-[var(--inv-primary)]">
                          {shiftDeltaPct >= 0 ? '+' : ''}
                          {shiftDeltaPct}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-50}
                        max={100}
                        step={10}
                        value={shiftDeltaPct}
                        onChange={(e) => setShiftDeltaPct(Number(e.target.value))}
                        className="w-full accent-[var(--inv-primary)]"
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="xl:col-span-7 financial-card p-4 sm:p-5 space-y-3">
                <h3 className="text-sm font-bold text-[var(--inv-text)]">Pre-Shock vs Post-Shock Valuation by Holding</h3>
                <MonochromeBarChart
                  data={stressRows.slice(0, 10)}
                  xKey="symbol"
                  height={270}
                  bars={[
                    { key: 'preVal', label: 'Baseline Value' },
                    { key: 'postVal', label: 'Stressed Value' },
                  ]}
                  valueFormatter={(v) => `₹${v.toLocaleString('en-IN')}`}
                />
              </div>
            </div>
          </>
        )}
      </MotionReveal>
    );
  }

  // =========================================================================
  // 23. SMART PORTFOLIO DOCTOR
  // =========================================================================
  if (activeModuleId === 'mod-portfolio-doctor') {
    const holdings = portfolioAnalytics.holdings;
    const topHolding = holdings[0];
    const topSector = portfolioAnalytics.sectorWeights[0];
    const losingCount = holdings.filter((h) => h.unrealizedPnlPct < -10).length;

    const diagnostics = [
      {
        title: 'Position Diversification Breadth',
        status: holdings.length >= 6 ? 'Healthy' : holdings.length >= 3 ? 'Caution' : 'Attention Needed',
        observed: `${holdings.length} active positions`,
        benchmarkRule: '>= 6 independent securities lowers idiosyncratic single-company blowup risk.',
      },
      {
        title: 'Single-Stock Concentration Risk',
        status: !topHolding
          ? 'Caution'
          : topHolding.weightPct <= 20
            ? 'Healthy'
            : topHolding.weightPct <= 30
              ? 'Caution'
              : 'Attention Needed',
        observed: topHolding ? `${topHolding.symbol} at ${topHolding.weightPct.toFixed(1)}%` : 'No holdings',
        benchmarkRule: 'Single holding exceeding 25% of portfolio materially elevates drawdown sensitivity.',
      },
      {
        title: 'Sector Concentration Exposure',
        status: !topSector
          ? 'Caution'
          : topSector.weightPct <= 35
            ? 'Healthy'
            : topSector.weightPct <= 45
              ? 'Caution'
              : 'Attention Needed',
        observed: topSector ? `${topSector.sector} at ${topSector.weightPct.toFixed(1)}%` : 'No holdings',
        benchmarkRule: 'Holding >40% in a single cyclical or rate-sensitive sector weakens diversification.',
      },
      {
        title: 'Drawdown Position Review (>10% Underwater)',
        status: losingCount === 0 ? 'Healthy' : losingCount <= 2 ? 'Caution' : 'Attention Needed',
        observed: `${losingCount} positions down >10% vs FIFO cost`,
        benchmarkRule: 'Audit underwater positions in Thesis Tracker to confirm thesis remains intact.',
      },
      {
        title: 'Cashflow & Dividend Yield Contribution',
        status: portfolioAnalytics.totalDividends > 0 ? 'Healthy' : 'Caution',
        observed: `₹${portfolioAnalytics.totalDividends.toLocaleString('en-IN')} logged dividends`,
        benchmarkRule: 'Logging dividend cashflows ensures accurate Actual/365 XIRR return attribution.',
      },
    ];

    const healthyScore = diagnostics.filter((d) => d.status === 'Healthy').length;

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="23"
          title="Smart Portfolio Doctor"
          subtitle="Deterministic quantitative portfolio health scorecard auditing concentration, sector tilt, drawdown exposure, and cashflow completeness."
          badge={`SCORE ${healthyScore} / ${diagnostics.length}`}
          rightSlot={
            holdings.length === 0 ? (
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="inv-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Diagnose Demo Portfolio
              </button>
            ) : undefined
          }
        />

        <div className="space-y-3">
          {diagnostics.map((d, idx) => (
            <div key={idx} className="financial-card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Stethoscope className="w-4 h-4 text-[var(--inv-primary)] shrink-0" />
                  <span className="text-sm font-bold text-[var(--inv-text)]">{d.title}</span>
                </div>
                <p className="text-xs text-[var(--inv-text-secondary)]">{d.benchmarkRule}</p>
              </div>
              <div className="text-left sm:text-right shrink-0 space-y-1">
                <div className="font-mono text-xs font-semibold text-[var(--inv-text)] tabular-nums">{d.observed}</div>
                <span
                  className={`inline-block font-mono text-[10px] uppercase tracking-wider px-2.5 py-0.5 rounded-md border font-bold ${
                    d.status === 'Healthy'
                      ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-[var(--inv-gain)]'
                      : d.status === 'Caution'
                        ? 'border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)]'
                        : 'border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-[var(--inv-loss)]'
                  }`}
                >
                  {d.status}
                </span>
              </div>
            </div>
          ))}
        </div>

        <DataDisclosureBar
          source="Deterministic Rule Audit on Portfolio FIFO Holdings"
          limitations="Informational risk hygiene metrics only — does not issue personalized SEBI/SEC buy/sell recommendations."
        />
      </MotionReveal>
    );
  }

  // =========================================================================
  // 24. INVESTOR ACADEMY
  // =========================================================================
  const completedIds = academyProgress?.completedModuleIds || [];
  const filteredLessons = ACADEMY_LESSONS.filter(
    (l) => trackFilter === 'ALL' || l.track === trackFilter
  );
  const tracks = ['ALL', ...Array.from(new Set(ACADEMY_LESSONS.map((l) => l.track)))];

  const handleSaveQuizCompletion = async (lesson: AcademyLessonDef, isCorrect: boolean) => {
    const nextCompleted = Array.from(new Set([...completedIds, lesson.id]));
    const nextScores = {
      ...(academyProgress?.quizScores || {}),
      [lesson.id]: { score: isCorrect ? 1 : 0, total: 1, completedAt: Date.now() },
    };
    await onSaveAcademyProgress({
      id: 'default',
      userId: uid || 'guest',
      completedModuleIds: nextCompleted,
      quizScores: nextScores,
      updatedAt: Date.now(),
    });
  };

  return (
    <MotionReveal className="space-y-6">
      <SectionHeader
        number="24"
        title="Institutional Investor Academy"
        subtitle="Ten structured modules spanning financial statements, ROE/ROCE DuPont, DCF valuation, XIRR math, risk control, and governance."
        badge={`${completedIds.length} / ${ACADEMY_LESSONS.length} COMPLETED`}
      />

      <div className="flex flex-wrap gap-1.5">
        {tracks.map((tr) => (
          <button
            key={tr}
            type="button"
            onClick={() => setTrackFilter(tr)}
            className={`px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer border transition-colors ${
              trackFilter === tr
                ? 'bg-[var(--inv-primary)] text-white border-[var(--inv-primary)] font-bold'
                : 'bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] border-[var(--inv-border)] hover:text-[var(--inv-text)]'
            }`}
          >
            {tr}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Curriculum List */}
        <div className="xl:col-span-5 space-y-2">
          {filteredLessons.map((lesson) => {
            const done = completedIds.includes(lesson.id);
            const active = selectedLesson.id === lesson.id;
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => {
                  setSelectedLesson(lesson);
                  setSelectedAnswerIdx(null);
                  setQuizSubmitted(false);
                }}
                className={`w-full p-3.5 rounded-xl border text-left transition-colors cursor-pointer flex items-start justify-between gap-3 ${
                  active
                    ? 'border-[var(--inv-primary)] bg-[var(--inv-primary-soft)]'
                    : 'border-[var(--inv-border)] bg-[var(--inv-panel)] hover:border-[var(--inv-primary-border)]'
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 text-[10px] font-mono text-[var(--inv-text-muted)]">
                    <span className={active ? 'text-[var(--inv-primary)] font-semibold' : ''}>MODULE {lesson.number}</span>
                    <span>·</span>
                    <span>{lesson.track.toUpperCase()}</span>
                    <span>·</span>
                    <span>{lesson.readMinutes} MIN</span>
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)]">{lesson.title}</div>
                </div>
                {done && <CheckCircle2 className="w-4 h-4 text-[var(--inv-gain)] shrink-0 mt-1" />}
              </button>
            );
          })}
        </div>

        {/* Active Lesson Reader + Interactive Quiz */}
        <div className="xl:col-span-7 financial-card p-5 space-y-5">
          <div className="space-y-2 border-b border-[var(--inv-border-subtle)] pb-4">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-widest text-[var(--inv-primary)] font-semibold">
                LESSON {selectedLesson.number} · {selectedLesson.track}
              </span>
              <span
                className={`font-mono text-[11px] font-semibold ${
                  completedIds.includes(selectedLesson.id)
                    ? 'text-[var(--inv-gain)]'
                    : 'text-[var(--inv-text-secondary)]'
                }`}
              >
                {completedIds.includes(selectedLesson.id) ? 'Completed ✓' : 'In Progress'}
              </span>
            </div>
            <h3 className="text-lg font-bold text-[var(--inv-text)]">{selectedLesson.title}</h3>
            <p className="text-xs sm:text-sm text-[var(--inv-text-secondary)] leading-relaxed">{selectedLesson.summary}</p>
          </div>

          <div className="p-3.5 rounded-lg border border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] space-y-1">
            <div className="text-[10px] font-mono uppercase tracking-wider text-[var(--inv-primary)] font-semibold">
              Core Quantitative Framework
            </div>
            <div className="font-mono text-xs sm:text-sm font-bold text-[var(--inv-text)]">
              {selectedLesson.formulaOrFramework}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-[var(--inv-text)] flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[var(--inv-primary)]" />
              Key Institutional Takeaways
            </div>
            <ul className="space-y-1.5">
              {selectedLesson.keyTakeaways.map((kt, i) => (
                <li key={i} className="text-xs text-[var(--inv-text-secondary)] leading-relaxed flex items-start gap-2">
                  <span className="font-mono text-[var(--inv-primary)] font-semibold">{i + 1}.</span>
                  <span>{kt}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Interactive Knowledge Check */}
          <div className="p-4 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] space-y-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--inv-text-muted)]">
              Mastery Check Quiz
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[var(--inv-text)]">{selectedLesson.quiz.question}</div>
            <div className="space-y-1.5">
              {selectedLesson.quiz.options.map((opt, idx) => {
                const picked = selectedAnswerIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setSelectedAnswerIdx(idx);
                      setQuizSubmitted(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                      picked
                        ? 'border-[var(--inv-primary)] bg-[var(--inv-primary-soft)] text-[var(--inv-text)] font-semibold'
                        : 'border-[var(--inv-border)] bg-[var(--inv-panel)] text-[var(--inv-text-secondary)] hover:border-[var(--inv-primary-border)] hover:text-[var(--inv-text)]'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={selectedAnswerIdx === null}
                onClick={async () => {
                  if (selectedAnswerIdx === null) return;
                  setQuizSubmitted(true);
                  await handleSaveQuizCompletion(
                    selectedLesson,
                    selectedAnswerIdx === selectedLesson.quiz.correctIndex
                  );
                }}
                className="inv-btn-primary px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer disabled:opacity-40"
              >
                Verify Answer &amp; Mark Complete
              </button>
            </div>

            {quizSubmitted && (
              <div
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  selectedAnswerIdx === selectedLesson.quiz.correctIndex
                    ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)]'
                    : 'border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)]'
                }`}
              >
                <div
                  className={`font-bold ${
                    selectedAnswerIdx === selectedLesson.quiz.correctIndex
                      ? 'text-[var(--inv-gain)]'
                      : 'text-[var(--inv-amber)]'
                  }`}
                >
                  {selectedAnswerIdx === selectedLesson.quiz.correctIndex
                    ? 'Correct — Module Recorded Completed'
                    : `Review Note: Correct option is "${selectedLesson.quiz.options[selectedLesson.quiz.correctIndex]}"`}
                </div>
                <p className="text-[var(--inv-text-secondary)]">{selectedLesson.quiz.explanation}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    </MotionReveal>
  );
};
