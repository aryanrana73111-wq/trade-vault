import React, { useEffect, useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  BellPlus,
  Bot,
  Calendar,
  Plus,
  Radar,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { PREDEFINED_STRATEGIES, PredefinedStrategyDef } from '@/config/investmentModulesConfig';
import {
  calculateDCFValuation,
  computePerformanceMetrics,
} from '@/lib/investmentCalculators';
import { formatAssetPrice } from '@/lib/investmentFormat';
import { marketDataService } from '@/services/marketDataProvider';
import {
  InvestmentInsiderEntry,
  MarketQuote,
  StockResearchBundle,
} from '@/types/investment';
import {
  DataDisclosureBar,
  MetricCard,
  MonochromeBarChart,
  MonochromeMultiLineChart,
  MotionReveal,
  SectionHeader,
  SortableDataTable,
  UnavailableFeedPanel,
} from '@/components/investment/monochrome/MonochromePrimitives';
import { MonochromeWorkspaceProps } from './monochromeTypes';

interface AdvisorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  structured?: {
    answer: string;
    dataSources: string[];
    reportingPeriod: string;
    calculationMethod: string;
    assumptions: string[];
    uncertainty: string;
    missingData: string[];
  };
  contextSymbols?: string[];
  error?: string;
}

interface MarketIntelPayload {
  fetchedAt: string;
  indices: MarketQuote[];
  breadth: {
    universeLabel: string;
    totalEvaluated: number;
    advancers: number;
    decliners: number;
    unchanged: number;
    advanceDeclineRatio: number;
  };
  sectors: {
    sector: string;
    stockCount: number;
    advancers: number;
    decliners: number;
    avgChangePct: number;
  }[];
  upcomingEconomicEvents: {
    id?: string;
    title: string;
    country?: string;
    currency?: string;
    date?: string;
    time?: string;
    impact?: string;
  }[];
  macroFeeds: {
    fiiDii: { available: boolean; status: string; reason: string };
    rbiPolicy: { available: boolean; status: string; reason: string };
    insiderTrades: { available: boolean; status: string; reason: string };
  };
}

const ADVISOR_QUICK_PROMPTS = [
  'Analyze my current portfolio concentration, XIRR, and sector weight risks.',
  'Compare RELIANCE, TCS, and HDFCBANK valuation and recent price action using available data.',
  'What data is currently available or missing to run a full DCF fair value check on INFY?',
  'Explain key risk controls for a concentrated Indian equity portfolio when INDIAVIX spikes.',
];

export const MonochromeIntelligenceModules: React.FC<MonochromeWorkspaceProps> = ({
  uid,
  activeModuleId,
  onSelectModule,
  quotesMap,
  marketSessions,
  onOpenAsset,
  focusedAssetId,
  setFocusedAssetId,
  portfolioAnalytics,
  demoMode,
  savedScreeners,
  onSaveScreener,
  onDeleteScreener,
  onSaveAlertRule,
  insiderLogs,
  onSaveInsiderLog,
  onDeleteInsiderLog,
}) => {
  // =========================================================================
  // 14. AI Investment Advisor State
  // =========================================================================
  const [advisorFocusId, setAdvisorFocusId] = useState(focusedAssetId || 'in-reliance');
  const [advisorInput, setAdvisorInput] = useState('');
  const [advisorMessages, setAdvisorMessages] = useState<AdvisorMessage[]>([]);
  const [advisorLoading, setAdvisorLoading] = useState(false);

  // =========================================================================
  // 15. Investment Strategies & Backtest State
  // =========================================================================
  const [selectedStrategy, setSelectedStrategy] = useState<PredefinedStrategyDef>(PREDEFINED_STRATEGIES[0]);
  const [customStratName, setCustomStratName] = useState('');
  const [customMinRoe, setCustomMinRoe] = useState('15');
  const [customMaxPe, setCustomMaxPe] = useState('25');
  const [customMaxDe, setCustomMaxDe] = useState('0.5');
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestResult, setBacktestResult] = useState<{
    series: { date: string; strategy: number; nifty: number }[];
    strategyReturnPct: number;
    niftyReturnPct: number;
    volatilityPct: number;
    maxDrawdownPct: number;
    constituents: string[];
  } | null>(null);

  // =========================================================================
  // 16. Market Intelligence State
  // =========================================================================
  const [marketIntel, setMarketIntel] = useState<MarketIntelPayload | null>(null);
  const [intelLoading, setIntelLoading] = useState(false);
  const [intelError, setIntelError] = useState<string | null>(null);

  // =========================================================================
  // 17. Insider Activity Tracker Form State
  // =========================================================================
  const [insSymbol, setInsSymbol] = useState('RELIANCE');
  const [insCompany, setInsCompany] = useState('Reliance Industries Ltd');
  const [insPerson, setInsPerson] = useState('');
  const [insCategory, setInsCategory] = useState<InvestmentInsiderEntry['category']>('Promoter');
  const [insTxType, setInsTxType] = useState<InvestmentInsiderEntry['transactionType']>('Acquisition');
  const [insShares, setInsShares] = useState('');
  const [insPrice, setInsPrice] = useState('');
  const [insDate, setInsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [insSourceNote, setInsSourceNote] = useState('NSE Exchange SAST / Reg 7(2) filing');
  const [insSearch, setInsSearch] = useState('');

  // =========================================================================
  // 18. Fair Value DCF Alerts State
  // =========================================================================
  const [dcfAssetId, setDcfAssetId] = useState(focusedAssetId || 'in-reliance');
  const [dcfResearch, setDcfResearch] = useState<StockResearchBundle | null>(null);
  const [dcfLoading, setDcfLoading] = useState(false);
  const [dcfBaseCf, setDcfBaseCf] = useState('45000'); // Cr / Million currency unit matching shares
  const [dcfGrowthPct, setDcfGrowthPct] = useState('12');
  const [dcfTerminalPct, setDcfTerminalPct] = useState('4');
  const [dcfWaccPct, setDcfWaccPct] = useState('11');
  const [dcfYears, setDcfYears] = useState('5');
  const [dcfNetDebt, setDcfNetDebt] = useState('0');
  const [dcfShares, setDcfShares] = useState('676'); // in matching scale (e.g. Cr shares if BaseCF in Cr)
  const [dcfSavedNotice, setDcfSavedNotice] = useState<string | null>(null);

  const equityCatalog = useMemo(
    () =>
      INVESTMENT_ASSET_CATALOG.filter(
        (a) => a.assetClass === 'indian_equity' || a.assetClass === 'us_equity'
      ),
    []
  );

  // Load Market Intelligence when module 16 is active
  const fetchMarketIntelligence = async () => {
    setIntelLoading(true);
    setIntelError(null);
    try {
      const res = await fetch('/api/investment/market-intelligence');
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load Market Intelligence');
      }
      setMarketIntel(json);
    } catch (err: any) {
      setIntelError(err?.message || 'Market Intelligence endpoint error');
    } finally {
      setIntelLoading(false);
    }
  };

  useEffect(() => {
    if (activeModuleId !== 'mod-market-intelligence') return;
    if (!marketIntel && !intelLoading) {
      fetchMarketIntelligence();
    }
    const indiaActive = marketSessions.some(
      (s) => s.marketId === 'india' && (s.state === 'open' || s.state === 'pre_market')
    );
    if (!indiaActive) return;
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetchMarketIntelligence();
    }, 30_000);
    return () => clearInterval(timer);
  }, [activeModuleId, marketSessions]);

  // Load Stock Research bundle for DCF module 18
  useEffect(() => {
    if (activeModuleId !== 'mod-fair-value-alerts') return;
    let cancelled = false;
    setDcfLoading(true);
    setDcfSavedNotice(null);
    fetch(`/api/investment/research?id=${encodeURIComponent(dcfAssetId)}`)
      .then((r) => r.json())
      .then((json) => {
        if (cancelled) return;
        const bundle: StockResearchBundle | null = json?.research || null;
        setDcfResearch(bundle);
        // Derive scale-consistent defaults when Market Cap and Price are available
        const cmp = bundle?.performance?.currentPrice?.value ?? quotesMap.get(dcfAssetId)?.price ?? null;
        const mcap = bundle?.fundamentals?.marketCap?.value ?? null;
        const latestYearlyProfit = bundle?.financials?.yearly?.[0]?.netProfit ?? null;
        if (cmp && cmp > 0 && mcap && mcap > 0) {
          // Work in Currency Crores/Millions consistently:
          // sharesInCrores = (mcap / cmp) / 1e7 for INR or /1e6 for USD
          const divisor = bundle?.currency === 'INR' ? 1e7 : 1e6;
          const scaledShares = mcap / cmp / divisor;
          if (Number.isFinite(scaledShares) && scaledShares > 0) {
            setDcfShares(scaledShares.toFixed(2));
          }
          if (latestYearlyProfit && latestYearlyProfit > 0) {
            setDcfBaseCf((latestYearlyProfit / divisor).toFixed(2));
          } else {
            const pe = bundle?.fundamentals?.peTtm?.value;
            if (pe && pe > 0) {
              setDcfBaseCf(((mcap / pe) / divisor).toFixed(2));
            }
          }
        }
      })
      .catch(() => {
        if (!cancelled) setDcfResearch(null);
      })
      .finally(() => {
        if (!cancelled) setDcfLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeModuleId, dcfAssetId]);

  // =========================================================================
  // Handlers
  // =========================================================================
  const handleAskAdvisor = async (customPrompt?: string) => {
    const q = (customPrompt ?? advisorInput).trim();
    if (!q || advisorLoading) return;
    const userMsg: AdvisorMessage = { id: `u-${Date.now()}`, role: 'user', content: q };
    const nextHistory = [...advisorMessages, userMsg];
    setAdvisorMessages(nextHistory);
    if (!customPrompt) setAdvisorInput('');
    setAdvisorLoading(true);

    try {
      const portfolioSummary =
        portfolioAnalytics.holdings.length > 0
          ? {
              mode: demoMode ? 'DEMO DATA' : 'USER PORTFOLIO',
              totalInvestedCost: portfolioAnalytics.totalInvestedCost,
              totalCurrentValue: portfolioAnalytics.totalCurrentValue,
              unrealizedPnlPct: portfolioAnalytics.totalUnrealizedPnlPct,
              xirrPct: portfolioAnalytics.xirrPct,
              totalDividends: portfolioAnalytics.totalDividends,
              topHoldings: portfolioAnalytics.holdings.slice(0, 8).map((h) => ({
                symbol: h.symbol,
                weightPct: h.weightPct,
                qty: h.quantity,
                avgCost: h.avgCost,
                currentPrice: h.currentPrice,
                unrealizedPnlPct: h.unrealizedPnlPct,
              })),
              sectorWeights: portfolioAnalytics.sectorWeights,
            }
          : null;

      const res = await fetch('/api/investment/ai/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          focusAssetId: advisorFocusId,
          assetIds: portfolioAnalytics.holdings.slice(0, 8).map((h) => h.assetId),
          portfolioSummary,
          history: nextHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'AI Advisor request failed.');
      }
      setAdvisorMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: json.result.answer,
          structured: json.result,
          contextSymbols: json.contextAssetSymbols,
        },
      ]);
    } catch (err: any) {
      setAdvisorMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: '',
          error: err?.message || 'Unable to contact AI Investment Advisor.',
        },
      ]);
    } finally {
      setAdvisorLoading(false);
    }
  };

  const handleRunBacktest = async (strat: PredefinedStrategyDef) => {
    setSelectedStrategy(strat);
    setBacktestLoading(true);
    setBacktestError(null);
    try {
      const targetIds = strat.sampleAssetIds.slice(0, 5);
      const [niftyRes, ...assetResList] = await Promise.all([
        marketDataService.getHistoricalWithMetrics('idx-nifty50', '1y', '1d'),
        ...targetIds.map((id) => marketDataService.getHistoricalWithMetrics(id, '1y', '1d')),
      ]);

      if (!niftyRes.bars || niftyRes.bars.length < 20) {
        throw new Error('Insufficient historical bars for NIFTY 50 benchmark.');
      }

      const validAssets = assetResList
        .map((r, i) => ({ id: targetIds[i], bars: r.bars }))
        .filter((x) => x.bars && x.bars.length >= 20);

      if (validAssets.length === 0) {
        throw new Error('No historical bars retrieved for strategy constituents.');
      }

      // Align dates against NIFTY 50 dates and build equal-weight base-100 basket
      const niftyMap = new Map(niftyRes.bars.map((b) => [b.timestamp.slice(0, 10), b.close]));
      const assetMaps = validAssets.map((va) => ({
        id: va.id,
        firstClose: va.bars[0].close,
        map: new Map(va.bars.map((b) => [b.timestamp.slice(0, 10), b.close])),
      }));

      const commonDates = niftyRes.bars
        .map((b) => b.timestamp.slice(0, 10))
        .filter((d) => assetMaps.every((am) => am.map.has(d)));

      if (commonDates.length < 15) {
        throw new Error('Insufficient overlapping trading sessions across strategy basket.');
      }

      const d0 = commonDates[0];
      const nifty0 = niftyMap.get(d0) || 1;
      const bases = assetMaps.map((am) => am.map.get(d0) || am.firstClose || 1);

      const series = commonDates.map((d) => {
        const niftyVal = ((niftyMap.get(d)! / nifty0) * 100);
        const eqWeightSum = assetMaps.reduce((acc, am, idx) => {
          return acc + (am.map.get(d)! / bases[idx]) * 100;
        }, 0);
        return {
          date: d.slice(5),
          timestamp: d,
          strategy: Number((eqWeightSum / assetMaps.length).toFixed(2)),
          nifty: Number(niftyVal.toFixed(2)),
        };
      });

      const metrics = computePerformanceMetrics(
        series.map((s) => ({ timestamp: s.timestamp, close: s.strategy }))
      );
      const lastPt = series[series.length - 1];

      setBacktestResult({
        series: series.map(({ date, strategy, nifty }) => ({ date, strategy, nifty })),
        strategyReturnPct: Number((lastPt.strategy - 100).toFixed(2)),
        niftyReturnPct: Number((lastPt.nifty - 100).toFixed(2)),
        volatilityPct: metrics?.annualizedVolatilityPct ?? 0,
        maxDrawdownPct: metrics?.maxDrawdownPct ?? 0,
        constituents: validAssets.map((v) => CATALOG_BY_ID.get(v.id)?.symbol || v.id),
      });
    } catch (err: any) {
      setBacktestError(err?.message || 'Backtest execution failed.');
    } finally {
      setBacktestLoading(false);
    }
  };

  // =========================================================================
  // MODULE 14: AI INVESTMENT ADVISOR
  // =========================================================================
  if (activeModuleId === 'mod-ai-advisor') {
    const advisorFocusAsset = CATALOG_BY_ID.get(advisorFocusId);
    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="14"
          title="AI Investment Advisor"
          subtitle="Gemini-powered institutional research copilot strictly grounded in live TradeVault market feeds and your portfolio ledger."
          badge="GEMINI GROUNDED"
          rightSlot={
            <select
              value={advisorFocusId}
              onChange={(e) => {
                setAdvisorFocusId(e.target.value);
                setFocusedAssetId(e.target.value);
              }}
              className="px-3 py-1.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
            >
              {equityCatalog.map((a) => (
                <option key={a.id} value={a.id}>
                  Focus: {a.symbol} ({a.exchange})
                </option>
              ))}
            </select>
          }
        />

        {/* Quick Prompts */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {ADVISOR_QUICK_PROMPTS.map((qp, idx) => (
            <button
              key={idx}
              type="button"
              disabled={advisorLoading}
              onClick={() => handleAskAdvisor(qp)}
              className="p-3 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-panel)] hover:bg-[var(--inv-hover)] hover:border-[var(--inv-primary-border)] text-left text-xs text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)] flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50 transition-colors"
            >
              <span>{qp}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[var(--inv-primary)] shrink-0" />
            </button>
          ))}
        </div>

        {/* Conversation Feed */}
        <div className="financial-card p-4 sm:p-5 space-y-4">
          {advisorMessages.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[var(--inv-violet-soft)] border border-[var(--inv-violet-border)] flex items-center justify-center mx-auto">
                <Bot className="w-6 h-6 text-[var(--inv-violet)]" />
              </div>
              <div className="text-sm font-bold text-[var(--inv-text)]">Ask Any Quantitative Equity or Portfolio Question</div>
              <p className="text-xs text-[var(--inv-text-muted)] max-w-xl mx-auto">
                Active Context: <span className="font-semibold text-[var(--inv-primary)]">{advisorFocusAsset?.symbol || 'NIFTY 50'}</span> ·{' '}
                {portfolioAnalytics.holdings.length} active portfolio holdings ({demoMode ? 'DEMO DATA' : 'USER LEDGER'}).
                Every answer cites exact data sources, reporting periods, assumptions, and missing fields.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {advisorMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-xl border p-4 space-y-3 ${
                    msg.role === 'user'
                      ? 'border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] ml-auto max-w-3xl'
                      : 'border-[var(--inv-violet-border)] bg-[var(--inv-elevated)]'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-[var(--inv-text-muted)]">
                    <span className={msg.role === 'user' ? 'text-[var(--inv-primary)] font-bold' : 'text-[var(--inv-violet)] font-bold'}>
                      {msg.role === 'user' ? 'ANALYST QUERY' : 'TRADEVAULT AI ADVISOR'}
                    </span>
                    {msg.contextSymbols && msg.contextSymbols.length > 0 && (
                      <span>Context: {msg.contextSymbols.join(', ')}</span>
                    )}
                  </div>

                  {msg.error ? (
                    <div className="text-xs text-[var(--inv-loss)] flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 text-[var(--inv-loss)] shrink-0 mt-0.5" />
                      <span>{msg.error}</span>
                    </div>
                  ) : msg.structured ? (
                    <div className="space-y-3">
                      <p className="text-xs sm:text-sm text-[var(--inv-text)] leading-relaxed whitespace-pre-wrap">
                        {msg.structured.answer}
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--inv-border)] text-[11px]">
                        <div className="space-y-1">
                          <div className="font-mono uppercase text-[var(--inv-text-muted)]">Data Sources &amp; Period</div>
                          <div className="text-[var(--inv-text-secondary)]">{msg.structured.dataSources.join(' · ') || 'None'}</div>
                          <div className="font-mono text-[var(--inv-text-muted)]">As of: {msg.structured.reportingPeriod}</div>
                        </div>
                        <div className="space-y-1">
                          <div className="font-mono uppercase text-[var(--inv-text-muted)]">Calculation Method</div>
                          <div className="text-[var(--inv-text-secondary)]">{msg.structured.calculationMethod}</div>
                        </div>
                        {msg.structured.assumptions.length > 0 && (
                          <div className="space-y-1">
                            <div className="font-mono uppercase text-[var(--inv-text-muted)]">Key Assumptions</div>
                            <ul className="list-disc pl-4 text-[var(--inv-text-secondary)] space-y-0.5">
                              {msg.structured.assumptions.map((a, i) => (
                                <li key={i}>{a}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="space-y-1">
                          <div className="font-mono uppercase text-[var(--inv-text-muted)]">Uncertainty &amp; Missing Data</div>
                          <div className="text-[var(--inv-text-secondary)]">{msg.structured.uncertainty}</div>
                          {msg.structured.missingData.length > 0 && (
                            <div className="font-mono text-[var(--inv-amber)]">
                              Missing: {msg.structured.missingData.join(', ')}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs sm:text-sm text-[var(--inv-text)] leading-relaxed">{msg.content}</p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Prompt Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskAdvisor();
            }}
            className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[var(--inv-border)]"
          >
            <input
              type="text"
              value={advisorInput}
              onChange={(e) => setAdvisorInput(e.target.value)}
              placeholder="Ask about valuation, portfolio XIRR, sector exposure, or balance-sheet risks..."
              className="flex-1 px-3.5 py-2.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            />
            <button
              type="submit"
              disabled={advisorLoading || !advisorInput.trim()}
              className="inv-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {advisorLoading ? 'Analyzing...' : 'Ask Advisor'}
            </button>
          </form>
        </div>

        <DataDisclosureBar
          source="Gemini AI Server Service + Live TradeVault Market Quotes + Portfolio FIFO Ledger"
          limitations="Educational research only. Never provides SEBI/SEC personalized investment advice or executes orders."
        />
      </MotionReveal>
    );
  }

  // =========================================================================
  // 15. INVESTMENT STRATEGIES & HISTORICAL BACKTESTING
  // =========================================================================
  if (activeModuleId === 'mod-investment-strategies') {
    const customStrategies = savedScreeners.filter((s) => s.filters?.strategyMode === true);
    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="15"
          title="Investment Strategies & Backtest Lab"
          subtitle="Seven institutional equity factor playbooks with real equal-weight 1-year historical performance attribution vs NIFTY 50."
          badge="7 FACTOR PLAYBOOKS"
        />

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {PREDEFINED_STRATEGIES.map((st) => {
            const active = selectedStrategy.id === st.id;
            return (
              <div
                key={st.id}
                className={`financial-card p-4 flex flex-col justify-between gap-3 ${
                  active ? 'border-[var(--inv-primary)] bg-[var(--inv-primary-soft)]' : ''
                }`}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--inv-violet-border)] bg-[var(--inv-violet-soft)] text-[var(--inv-violet)]">
                      {st.factor}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--inv-text-muted)]">
                      {st.horizon} · {st.riskProfile}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-[var(--inv-text)]">{st.name}</h3>
                  <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">{st.summary}</p>
                  <ul className="space-y-1 pt-1">
                    {st.rules.map((r, i) => (
                      <li key={i} className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                        • {r}
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-[var(--inv-border-subtle)] flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono text-[var(--inv-text-muted)] truncate">
                    Basket: {st.sampleAssetIds.map((id) => CATALOG_BY_ID.get(id)?.symbol || id).join(', ')}
                  </span>
                  <button
                    type="button"
                    disabled={backtestLoading}
                    onClick={() => handleRunBacktest(st)}
                    className="inv-btn-primary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    {backtestLoading && active ? 'Running...' : 'Backtest 1Y'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Real Historical Backtest Output */}
        {backtestError && (
          <div className="p-4 rounded-xl border border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-xs text-[var(--inv-loss)]">
            Backtest Notice: {backtestError}
          </div>
        )}

        {backtestResult && (
          <div className="financial-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--inv-text)]">
                  1-Year Historical Backtest: {selectedStrategy.name} vs NIFTY 50 (Base = 100)
                </h3>
                <p className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                  Equal-weight constituents: {backtestResult.constituents.join(', ')} · Aligned daily closes
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <MetricCard
                label="Strategy 1Y Return"
                value={`${backtestResult.strategyReturnPct >= 0 ? '+' : ''}${backtestResult.strategyReturnPct.toFixed(2)}%`}
                changePct={backtestResult.strategyReturnPct}
                badge={selectedStrategy.factor}
              />
              <MetricCard
                label="NIFTY 50 1Y Return"
                value={`${backtestResult.niftyReturnPct >= 0 ? '+' : ''}${backtestResult.niftyReturnPct.toFixed(2)}%`}
                changePct={backtestResult.niftyReturnPct}
                badge="BENCHMARK"
              />
              <MetricCard
                label="Annualized Volatility"
                value={`${backtestResult.volatilityPct.toFixed(2)}%`}
                sublabel="252-day annualized StdDev"
              />
              <MetricCard
                label="Max Drawdown"
                value={`-${backtestResult.maxDrawdownPct.toFixed(2)}%`}
                sublabel="Peak-to-trough 1Y"
              />
            </div>

            <MonochromeMultiLineChart
              data={backtestResult.series}
              xKey="date"
              height={260}
              series={[
                { key: 'strategy', label: `${selectedStrategy.name} (Base 100)` },
                { key: 'nifty', label: 'NIFTY 50 Benchmark (Base 100)' },
              ]}
              valueFormatter={(v) => v.toFixed(1)}
            />
          </div>
        )}

        {/* Custom Factor Rule Builder */}
        <div className="financial-card p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--inv-text)]">Save Custom Factor Playbook to Screener Library</h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!customStratName.trim()) return;
              await onSaveScreener({
                name: customStratName.trim(),
                market: 'india',
                filters: {
                  strategyMode: true,
                  minRoe: Number(customMinRoe) || null,
                  maxPe: Number(customMaxPe) || null,
                  maxDebtToEquity: Number(customMaxDe) || null,
                },
              });
              setCustomStratName('');
            }}
            className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
          >
            <div className="sm:col-span-2">
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Strategy Name</label>
              <input
                type="text"
                value={customStratName}
                onChange={(e) => setCustomStratName(e.target.value)}
                placeholder="e.g. Low-Debt Compounders"
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Min ROE %</label>
              <input
                type="number"
                value={customMinRoe}
                onChange={(e) => setCustomMinRoe(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Max P/E (x)</label>
              <input
                type="number"
                value={customMaxPe}
                onChange={(e) => setCustomMaxPe(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <button
              type="submit"
              className="inv-btn-primary px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer"
            >
              Save Strategy
            </button>
          </form>

          {customStrategies.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-[var(--inv-border)]">
              {customStrategies.map((cs) => (
                <div
                  key={cs.id}
                  className="p-3 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="font-bold text-[var(--inv-text)]">{cs.name}</div>
                    <div className="font-mono text-[11px] text-[var(--inv-text-muted)]">
                      ROE &gt;= {cs.filters.minRoe ?? '—'}% · P/E &lt;= {cs.filters.maxPe ?? '—'}x
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteScreener(cs.id)}
                    className="p-1.5 text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <DataDisclosureBar
          source="Yahoo Finance 1Y Daily OHLCV Historical Bars + Firestore Saved Playbooks"
          limitations="Equal-weight historical backtests reflect past constituent prices without transaction fees, slippage, or survivor bias adjustment."
        />
      </MotionReveal>
    );
  }

  // =========================================================================
  // 16. MARKET INTELLIGENCE
  // =========================================================================
  if (activeModuleId === 'mod-market-intelligence') {
    const sectorChartData = (marketIntel?.sectors || []).map((s) => ({
      sector: s.sector.slice(0, 14),
      avgChangePct: s.avgChangePct,
    }));

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="16"
          title="Market Intelligence & Breadth Desk"
          subtitle="Benchmark indices, India VIX volatility regime, live sector advance/decline breadth, and transparent macro feed status."
          badge="MACRO & BREADTH"
          rightSlot={
            <button
              type="button"
              disabled={intelLoading}
              onClick={fetchMarketIntelligence}
              className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--inv-primary)] ${intelLoading ? 'animate-spin' : ''}`} />
              Refresh Desk
            </button>
          }
        />

        {intelError && (
          <div className="p-4 rounded-xl border border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-xs text-[var(--inv-loss)]">
            {intelError}
          </div>
        )}

        {/* Index Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          {(marketIntel?.indices || []).map((idxQ) => {
            const liveOrBatch = quotesMap.get(idxQ.id) || idxQ;
            const meta = CATALOG_BY_ID.get(idxQ.id);
            return (
              <MetricCard
                key={idxQ.id}
                label={liveOrBatch.symbol}
                value={formatAssetPrice(liveOrBatch.price, liveOrBatch.currency, liveOrBatch.assetClass)}
                changePct={liveOrBatch.changePercent}
                sublabel={liveOrBatch.name}
                onClick={meta ? () => onOpenAsset(meta, liveOrBatch) : undefined}
              />
            );
          })}
        </div>

        {/* Market Breadth & Sector Chart */}
        {marketIntel && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            <div className="xl:col-span-5 financial-card p-4 sm:p-5 space-y-4">
              <div>
                <h3 className="text-sm font-bold text-[var(--inv-text)]">Market Advance / Decline Breadth</h3>
                <p className="text-[11px] font-mono text-[var(--inv-text-muted)]">{marketIntel.breadth.universeLabel}</p>
              </div>
              <div className="grid grid-cols-3 gap-2.5 text-center">
                <div className="p-3 rounded-lg border border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--inv-gain)] font-semibold">Advancers</div>
                  <div className="text-lg font-mono font-bold text-[var(--inv-gain)]">{marketIntel.breadth.advancers}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--inv-loss)] font-semibold">Decliners</div>
                  <div className="text-lg font-mono font-bold text-[var(--inv-loss)]">{marketIntel.breadth.decliners}</div>
                </div>
                <div className="p-3 rounded-lg border border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)]">
                  <div className="text-[10px] font-mono uppercase text-[var(--inv-primary)] font-semibold">A/D Ratio</div>
                  <div className="text-lg font-mono font-bold text-[var(--inv-primary)]">
                    {marketIntel.breadth.advanceDeclineRatio.toFixed(2)}
                  </div>
                </div>
              </div>
              <div className="space-y-2 pt-2">
                {marketIntel.sectors.slice(0, 7).map((sec) => (
                  <div
                    key={sec.sector}
                    className="flex items-center justify-between text-xs py-1 border-b border-[var(--inv-border-subtle)]"
                  >
                    <span className="text-[var(--inv-text-secondary)] truncate">{sec.sector}</span>
                    <span className="font-mono text-[var(--inv-text-muted)] text-[11px]">
                      <span className="text-[var(--inv-gain)]">{sec.advancers}↑</span> /{' '}
                      <span className="text-[var(--inv-loss)]">{sec.decliners}↓</span>
                    </span>
                    <span className={`font-mono font-semibold ${sec.avgChangePct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'}`}>
                      {sec.avgChangePct >= 0 ? '+' : ''}
                      {sec.avgChangePct.toFixed(2)}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="xl:col-span-7 financial-card p-4 sm:p-5 space-y-3">
              <h3 className="text-sm font-bold text-[var(--inv-text)]">Sector Average Session Performance (%)</h3>
              <MonochromeBarChart
                data={sectorChartData}
                xKey="sector"
                height={260}
                bars={[{ key: 'avgChangePct', label: 'Avg Session %' }]}
                valueFormatter={(v) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`}
              />
            </div>
          </div>
        )}

        {/* Economic Calendar + Institutional Unavailable Macro Feeds */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <UnavailableFeedPanel
            title="FII / DII Cash Flow Activity Feed"
            sourceName="NSE / CDSL Provisional Institutional Flow"
            reason={
              marketIntel?.macroFeeds.fiiDii.reason ||
              'Daily NSE/CDSL provisional FII & DII cash flow feed is not connected in this runtime without an institutional data subscription.'
            }
          />
          <UnavailableFeedPanel
            title="RBI MPC Policy & Yield Curve Stream"
            sourceName="RBI DBIE / CCIL Sovereign Bond Feed"
            reason={
              marketIntel?.macroFeeds.rbiPolicy.reason ||
              'Live RBI MPC press release & policy rate stream is not connected without an institutional macro feed.'
            }
          />
        </div>

        {/* Upcoming Economic Events */}
        {marketIntel && marketIntel.upcomingEconomicEvents.length > 0 && (
          <div className="financial-card p-4 sm:p-5 space-y-3">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--inv-primary)]" />
              Upcoming Scheduled Economic Releases
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {marketIntel.upcomingEconomicEvents.slice(0, 8).map((ev, i) => (
                <div
                  key={ev.id || i}
                  className="p-3 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-[var(--inv-text)] truncate">{ev.title}</div>
                    <div className="font-mono text-[11px] text-[var(--inv-text-muted)]">
                      {ev.country || ev.currency || 'Global'} · {ev.date || 'Scheduled'}
                    </div>
                  </div>
                  {ev.impact && (
                    <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded border border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)] shrink-0">
                      {ev.impact}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </MotionReveal>
    );
  }

  // =========================================================================
  // 17. INSIDER ACTIVITY TRACKER
  // =========================================================================
  if (activeModuleId === 'mod-insider-tracker') {
    const filteredInsider = insiderLogs.filter((row) => {
      if (!insSearch.trim()) return true;
      const q = insSearch.toLowerCase();
      return (
        row.symbol.toLowerCase().includes(q) ||
        row.companyName.toLowerCase().includes(q) ||
        row.personName.toLowerCase().includes(q)
      );
    });

    const columns: ColumnDef<InvestmentInsiderEntry, any>[] = [
      {
        accessorKey: 'disclosureDate',
        header: 'Date',
        cell: ({ row }) => <span className="font-mono text-[var(--inv-text-secondary)]">{row.original.disclosureDate}</span>,
      },
      {
        accessorKey: 'symbol',
        header: 'Security',
        cell: ({ row }) => (
          <div>
            <div className="font-bold text-[var(--inv-text)]">{row.original.symbol}</div>
            <div className="text-[10px] text-[var(--inv-text-muted)]">{row.original.companyName}</div>
          </div>
        ),
      },
      {
        accessorKey: 'personName',
        header: 'Insider / Entity',
        cell: ({ row }) => (
          <div>
            <div className="text-[var(--inv-text-secondary)]">{row.original.personName}</div>
            <div className="text-[10px] font-mono text-[var(--inv-text-muted)]">{row.original.category}</div>
          </div>
        ),
      },
      {
        accessorKey: 'transactionType',
        header: 'Type',
        cell: ({ row }) => {
          const t = row.original.transactionType;
          const badgeCls =
            t === 'Acquisition'
              ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-[var(--inv-gain)]'
              : t === 'Disposal'
                ? 'border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-[var(--inv-loss)]'
                : 'border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)]';
          return (
            <span className={`font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${badgeCls}`}>
              {t}
            </span>
          );
        },
      },
      {
        accessorKey: 'shares',
        header: 'Shares',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums text-[var(--inv-text)]">
            {row.original.shares.toLocaleString('en-IN')}
          </span>
        ),
      },
      {
        accessorKey: 'valueTotal',
        header: 'Gross Value',
        cell: ({ row }) => (
          <span className="font-mono tabular-nums font-semibold text-[var(--inv-text)]">
            ₹{row.original.valueTotal.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Remove',
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => onDeleteInsiderLog(row.original.id)}
            className="p-1 text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        ),
      },
    ];

    return (
      <MotionReveal className="space-y-6">
        <SectionHeader
          number="17"
          title="Insider Activity & Bulk Deal Tracker"
          subtitle="Exchange filing status transparency alongside a persistent user-verified Promoter, Director, & Bulk Deal disclosure ledger."
          badge="USER FILING LOG"
        />

        <UnavailableFeedPanel
          title="Automated NSE / BSE Reg 7(2) & SAST Live Feed"
          sourceName="NSE Corporate Filings / SEBI Insider SAST Stream"
          reason="Real-time automated exchange insider & bulk/block deal streaming requires a licensed corporate filings subscription. TradeVault does not fabricate synthetic insider records; record verified exchange filings in your private ledger below."
        />

        <div className="financial-card p-4 sm:p-5 space-y-4">
          <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-[var(--inv-teal)]" />
            Log Verified Exchange Filing (SAST / Reg 7(2) / Bulk Deal)
          </h3>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const shares = Number(insShares) || 0;
              const price = Number(insPrice) || 0;
              if (!insSymbol.trim() || !insPerson.trim() || shares <= 0) return;
              await onSaveInsiderLog({
                id: `ins-${Date.now()}`,
                userId: uid || 'guest',
                symbol: insSymbol.trim().toUpperCase(),
                companyName: insCompany.trim() || insSymbol.trim().toUpperCase(),
                personName: insPerson.trim(),
                category: insCategory,
                transactionType: insTxType,
                shares,
                pricePerShare: price,
                valueTotal: shares * price,
                disclosureDate: insDate,
                sourceNote: insSourceNote.trim(),
                createdAt: Date.now(),
              });
              setInsPerson('');
              setInsShares('');
              setInsPrice('');
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Symbol</label>
              <input
                type="text"
                value={insSymbol}
                onChange={(e) => setInsSymbol(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Company Name</label>
              <input
                type="text"
                value={insCompany}
                onChange={(e) => setInsCompany(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Promoter / Entity Name</label>
              <input
                type="text"
                value={insPerson}
                onChange={(e) => setInsPerson(e.target.value)}
                placeholder="e.g. Promoter Group"
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Category</label>
              <select
                value={insCategory}
                onChange={(e) => setInsCategory(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                <option value="Promoter">Promoter</option>
                <option value="Director / KMP">Director / KMP</option>
                <option value="Bulk Deal">Bulk Deal</option>
                <option value="Block Deal">Block Deal</option>
                <option value="Institutional Ownership">Institutional Ownership</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Transaction Type</label>
              <select
                value={insTxType}
                onChange={(e) => setInsTxType(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                <option value="Acquisition">Acquisition (Buy)</option>
                <option value="Disposal">Disposal (Sell)</option>
                <option value="Pledge">Pledge</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Shares Count</label>
              <input
                type="number"
                value={insShares}
                onChange={(e) => setInsShares(e.target.value)}
                placeholder="e.g. 50000"
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Execution Price</label>
              <input
                type="number"
                step="any"
                value={insPrice}
                onChange={(e) => setInsPrice(e.target.value)}
                placeholder="e.g. 1290"
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <button
              type="submit"
              className="inv-btn-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Save Filing
            </button>
          </form>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--inv-text)]">Recorded Disclosure Ledger ({filteredInsider.length})</h3>
            <input
              type="text"
              value={insSearch}
              onChange={(e) => setInsSearch(e.target.value)}
              placeholder="Filter symbol or insider..."
              className="px-3 py-1.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] w-56"
            />
          </div>
          <SortableDataTable
            data={filteredInsider}
            columns={columns}
            emptyMessage="No insider or bulk deal filings logged yet. Add verified exchange filings above."
          />
        </div>
      </MotionReveal>
    );
  }

  // =========================================================================
  // 18. STOCK FAIR VALUE ALERTS (DCF MODEL + 1-CLICK ALERT)
  // =========================================================================
  const dcfAsset = CATALOG_BY_ID.get(dcfAssetId);
  const dcfQuote = quotesMap.get(dcfAssetId);
  const cmp = dcfResearch?.performance?.currentPrice?.value ?? dcfQuote?.price ?? null;
  const dcfResult = useMemo(() => {
    return calculateDCFValuation({
      baseCashFlow: Number(dcfBaseCf) || 0,
      growthRatePct: Number(dcfGrowthPct) || 0,
      terminalGrowthPct: Number(dcfTerminalPct) || 0,
      discountRatePct: Number(dcfWaccPct) || 10,
      projectionYears: Number(dcfYears) || 5,
      netDebt: Number(dcfNetDebt) || 0,
      sharesOutstanding: Math.max(0.01, Number(dcfShares) || 1),
      currentPrice: cmp,
    });
  }, [dcfBaseCf, dcfGrowthPct, dcfTerminalPct, dcfWaccPct, dcfYears, dcfNetDebt, dcfShares, cmp]);

  return (
    <MotionReveal className="space-y-6">
      <SectionHeader
        number="18"
        title="Stock Fair Value & Margin of Safety Alerts"
        subtitle="Transparent Discounted Cash Flow (DCF) intrinsic value workbench with 1-click price threshold alert creation."
        badge="DCF VALUATION"
        rightSlot={
          <select
            value={dcfAssetId}
            onChange={(e) => {
              setDcfAssetId(e.target.value);
              setFocusedAssetId(e.target.value);
            }}
            className="px-3 py-1.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
          >
            {equityCatalog.map((a) => (
              <option key={a.id} value={a.id}>
                {a.symbol} · {a.name}
              </option>
            ))}
          </select>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <MetricCard
          label="Intrinsic Fair Value / Share"
          value={
            dcfResult
              ? formatAssetPrice(dcfResult.intrinsicValuePerShare, dcfAsset?.currency || 'INR', dcfAsset?.assetClass || 'indian_equity')
              : 'Invalid WACC <= g'
          }
          badge={dcfLoading ? 'SYNCING' : 'DCF OUTPUT'}
          sublabel="Equity Value / Diluted Shares"
        />
        <MetricCard
          label="Current Market Price"
          value={formatAssetPrice(cmp, dcfAsset?.currency || 'INR', dcfAsset?.assetClass || 'indian_equity')}
          sublabel={dcfQuote?.provider || dcfResearch?.provider || 'Delayed Exchange'}
        />
        <MetricCard
          label="Margin of Safety"
          value={
            dcfResult?.marginOfSafetyPct !== null && dcfResult?.marginOfSafetyPct !== undefined
              ? `${dcfResult.marginOfSafetyPct >= 0 ? '+' : ''}${dcfResult.marginOfSafetyPct.toFixed(1)}%`
              : '—'
          }
          changePct={dcfResult?.marginOfSafetyPct ?? null}
          badge={
            dcfResult?.marginOfSafetyPct !== null && dcfResult?.marginOfSafetyPct !== undefined
              ? dcfResult.marginOfSafetyPct >= 15
                ? 'DISCOUNTED'
                : dcfResult.marginOfSafetyPct >= 0
                  ? 'FAIRLY PRICED'
                  : 'PREMIUM'
              : undefined
          }
          sublabel="(Intrinsic − CMP) / Intrinsic"
        />
        <MetricCard
          label="Terminal Value Share"
          value={
            dcfResult && dcfResult.enterpriseValue > 0
              ? `${((dcfResult.pvTerminalValue / dcfResult.enterpriseValue) * 100).toFixed(1)}%`
              : '—'
          }
          sublabel="PV(Terminal Value) / EV"
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Explicit DCF Model Inputs */}
        <div className="xl:col-span-5 financial-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <Radar className="w-4 h-4 text-[var(--inv-primary)]" />
              DCF Assumptions (Editable)
            </h3>
            <span className="font-mono text-[10px] text-[var(--inv-text-muted)]">Unit: {dcfAsset?.currency === 'INR' ? '₹ Cr' : '$ Mn'}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Base Annual FCF / PAT</label>
              <input
                type="number"
                step="any"
                value={dcfBaseCf}
                onChange={(e) => setDcfBaseCf(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Shares ({dcfAsset?.currency === 'INR' ? 'Cr' : 'Mn'})</label>
              <input
                type="number"
                step="any"
                value={dcfShares}
                onChange={(e) => setDcfShares(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">FCF Growth % (CAGR)</label>
              <input
                type="number"
                step="0.5"
                value={dcfGrowthPct}
                onChange={(e) => setDcfGrowthPct(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Discount Rate / WACC %</label>
              <input
                type="number"
                step="0.5"
                value={dcfWaccPct}
                onChange={(e) => setDcfWaccPct(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Terminal Growth %</label>
              <input
                type="number"
                step="0.25"
                value={dcfTerminalPct}
                onChange={(e) => setDcfTerminalPct(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="text-[11px] font-mono text-[var(--inv-text-secondary)] block mb-1">Net Debt (Debt - Cash)</label>
              <input
                type="number"
                step="any"
                value={dcfNetDebt}
                onChange={(e) => setDcfNetDebt(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] font-mono text-[var(--inv-text)]"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--inv-border)] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={!dcfResult || dcfResult.intrinsicValuePerShare <= 0 || !dcfAsset}
              onClick={async () => {
                if (!dcfResult || !dcfAsset) return;
                await onSaveAlertRule({
                  assetId: dcfAsset.id,
                  symbol: dcfAsset.symbol,
                  assetName: dcfAsset.name,
                  conditionType: 'fair_value_below',
                  thresholdValue: Number((dcfResult.intrinsicValuePerShare * 0.85).toFixed(2)),
                  active: true,
                  dataSource: 'DCF Intrinsic Model (-15% Margin of Safety)',
                });
                setDcfSavedNotice(
                  `Alert saved: Notify when ${dcfAsset.symbol} trades below ${formatAssetPrice(
                    dcfResult.intrinsicValuePerShare * 0.85,
                    dcfAsset.currency,
                    dcfAsset.assetClass
                  )} (15% Margin of Safety).`
                );
              }}
              className="inv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-lg font-semibold text-xs cursor-pointer disabled:opacity-50"
            >
              <BellPlus className="w-3.5 h-3.5" />
              Save 15% Margin-of-Safety Alert
            </button>

            <button
              type="button"
              onClick={() => onSelectModule('mod-watchlist-alerts')}
              className="text-xs font-mono text-[var(--inv-primary)] hover:underline cursor-pointer"
            >
              View All Alert Rules →
            </button>
          </div>

          {dcfSavedNotice && (
            <div className="p-3 rounded-lg border border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-xs font-mono text-[var(--inv-gain)]">
              {dcfSavedNotice}
            </div>
          )}
        </div>

        {/* PV Projection Bar Chart */}
        <div className="xl:col-span-7 financial-card p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-[var(--inv-text)]">Projected Cash Flows vs Discounted Present Value</h3>
          {dcfResult ? (
            <MonochromeBarChart
              data={dcfResult.projectedCashFlows.map((r) => ({
                year: `Yr ${r.year}`,
                cashFlow: r.cashFlow,
                presentValue: r.presentValue,
              }))}
              xKey="year"
              height={260}
              bars={[
                { key: 'cashFlow', label: 'Projected FCF' },
                { key: 'presentValue', label: 'Discounted PV' },
              ]}
              valueFormatter={(v) => v.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
            />
          ) : (
            <div className="h-[260px] flex items-center justify-center text-xs text-[var(--inv-amber)] border border-dashed border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] rounded-lg">
              Discount Rate (WACC) must exceed Terminal Growth Rate to compute Gordon Growth Terminal Value.
            </div>
          )}
        </div>
      </div>

      <DataDisclosureBar
        source="TradeVault Fundamentals Endpoint + User-Adjusted DCF Assumptions"
        calculationMethod="Gordon Growth Discounted Cash Flow"
        limitations="Intrinsic value estimates are highly sensitive to WACC, margin sustainability, and terminal growth inputs; informational only."
      />
    </MotionReveal>
  );
};
