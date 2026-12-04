import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  ExternalLink,
  FileText,
  Info,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import { INVESTMENT_ASSET_CATALOG, CATALOG_BY_ID } from '@/config/investmentCatalog';
import { CompanyProfileResponse, HistoricalBar, PerformanceAnalytics } from '@/types/investment';
import { AssetLogo } from '../AssetLogo';
import { InvestmentChart, calcMACD, calcRSI14 } from '../InvestmentChart';
import { formatAssetPrice, formatCompactNumber } from '@/lib/investmentFormat';
import { marketDataService } from '@/services/marketDataProvider';
import { computePerformanceMetrics } from '@/lib/investmentCalculators';
import { InvestmentWorkspaceProps } from './workspaceTypes';

const COMPARE_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#a855f7', '#ef4444'];

export const ResearchAnalysisWorkspace: React.FC<InvestmentWorkspaceProps> = ({
  featureId,
  quotesMap,
  focusedAssetId,
  setFocusedAssetId,
  compareAssetIds,
  onToggleCompare,
  savedComparisons,
  onSaveComparison,
  researchNotes,
  onSaveResearchNote,
  onDeleteResearchNote,
}) => {
  const activeAsset = useMemo(
    () => CATALOG_BY_ID.get(focusedAssetId) || CATALOG_BY_ID.get('in-reliance') || INVESTMENT_ASSET_CATALOG[0],
    [focusedAssetId]
  );

  // Company Profile & Statements (#49, #50, #51)
  const [profileData, setProfileData] = useState<CompanyProfileResponse | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [stmtTab, setStmtTab] = useState<'income' | 'balance' | 'cash'>('income');

  // Technical Workspace (#52)
  const [techRange, setTechRange] = useState('1y');
  const [techChartType, setTechChartType] = useState<'candlestick' | 'line' | 'area'>('candlestick');
  const [showSma20, setShowSma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showSma200, setShowSma200] = useState(false);
  const [showBollinger, setShowBollinger] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRsi, setShowRsi] = useState(true);
  const [techBars, setTechBars] = useState<HistoricalBar[]>([]);
  const [techMetrics, setTechMetrics] = useState<PerformanceAnalytics | null>(null);
  const [loadingTech, setLoadingTech] = useState(false);

  // Multi-Asset Comparison (#53)
  const [compPeriod, setCompPeriod] = useState<'3m' | '6m' | '1y' | '5y'>('1y');
  const [compSeries, setCompSeries] = useState<any[]>([]);
  const [compSummary, setCompSummary] = useState<{ id: string; symbol: string; currency: string; analytics: PerformanceAnalytics }[]>([]);
  const [loadingComp, setLoadingComp] = useState(false);
  const [compSaveName, setCompSaveName] = useState('');

  // Research Notes Form (#54)
  const [noteForm, setNoteForm] = useState({
    assetId: activeAsset.id,
    thesis: '',
    reasonForInterest: '',
    supportingEvidence: '',
    risks: '',
    valuationNotes: '',
    expectedHorizon: '3–5 Years',
    invalidationConditions: '',
    sourceLinks: '',
    reviewDate: '',
    conviction: 'Medium' as 'High' | 'Medium' | 'Speculative',
  });
  const [editingNoteId, setEditingNoteId] = useState<string | undefined>(undefined);

  useEffect(() => {
    if (!['res-profile', 'res-financials', 'res-valuation'].includes(featureId)) return;
    let active = true;
    setLoadingProfile(true);
    marketDataService
      .getCompanyProfile(activeAsset.id)
      .then((p) => {
        if (active) setProfileData(p);
      })
      .finally(() => {
        if (active) setLoadingProfile(false);
      });
    return () => {
      active = false;
    };
  }, [featureId, activeAsset.id]);

  useEffect(() => {
    if (featureId !== 'res-technicals') return;
    let active = true;
    setLoadingTech(true);
    marketDataService
      .getHistoricalWithMetrics(activeAsset.id, techRange)
      .then((res) => {
        if (!active) return;
        setTechBars(res.bars);
        setTechMetrics(res.metrics);
      })
      .finally(() => {
        if (active) setLoadingTech(false);
      });
    return () => {
      active = false;
    };
  }, [featureId, activeAsset.id, techRange]);

  useEffect(() => {
    if (featureId !== 'res-compare') return;
    const ids = compareAssetIds.length >= 2 ? compareAssetIds : ['in-reliance', 'us-aapl', 'met-gold'];
    let active = true;
    setLoadingComp(true);
    Promise.all(
      ids.map(async (id) => {
        const asset = CATALOG_BY_ID.get(id);
        if (!asset) return null;
        const { bars } = await marketDataService.getHistoricalWithMetrics(id, compPeriod);
        const m = computePerformanceMetrics(bars);
        return { asset, bars, metrics: m };
      })
    )
      .then((results) => {
        if (!active) return;
        const valid = results.filter((r): r is NonNullable<typeof r> => Boolean(r && r.bars.length >= 2));
        // Build date-indexed normalized % return table
        const dateMap = new Map<string, any>();
        valid.forEach(({ asset, bars }) => {
          const base = bars[0].close;
          bars.forEach((b) => {
            const dt = b.timestamp.split('T')[0];
            const row = dateMap.get(dt) || { date: dt };
            row[asset.symbol] = Number((((b.close - base) / base) * 100).toFixed(2));
            dateMap.set(dt, row);
          });
        });
        const rows = Array.from(dateMap.values()).sort((a, b) => a.date.localeCompare(b.date));
        // Subsample for crisp rendering
        const step = Math.max(1, Math.floor(rows.length / 120));
        setCompSeries(rows.filter((_, idx) => idx % step === 0 || idx === rows.length - 1));
        setCompSummary(
          valid
            .filter((v) => v.metrics)
            .map((v) => ({
              id: v.asset.id,
              symbol: v.asset.symbol,
              currency: v.asset.currency,
              analytics: v.metrics as any,
            }))
        );
      })
      .finally(() => {
        if (active) setLoadingComp(false);
      });
    return () => {
      active = false;
    };
  }, [featureId, compareAssetIds, compPeriod]);

  const AssetPickerBar = () => (
    <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
      <div className="flex items-center gap-2.5 min-w-0">
        <AssetLogo
          assetId={activeAsset.id}
          symbol={activeAsset.symbol}
          name={activeAsset.name}
          assetClass={activeAsset.assetClass}
          providerLogoUrl={profileData?.logoUrl || quotesMap.get(activeAsset.id)?.logoUrl}
          size="sm"
        />
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
            {activeAsset.symbol} — {activeAsset.name}
          </div>
          <div className="text-[11px] font-mono text-slate-500">
            {formatAssetPrice(quotesMap.get(activeAsset.id)?.price ?? null, activeAsset.currency, activeAsset.assetClass)} · {activeAsset.exchange}
          </div>
        </div>
      </div>
      <select
        value={activeAsset.id}
        onChange={(e) => setFocusedAssetId(e.target.value)}
        className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b] max-w-xs"
      >
        {INVESTMENT_ASSET_CATALOG.map((a) => (
          <option key={a.id} value={a.id}>
            {a.symbol} — {a.name}
          </option>
        ))}
      </select>
    </div>
  );

  // FEATURE 49: COMPANY PROFILE & REAL LOGO
  if (featureId === 'res-profile') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Company Profile & Verified Identity</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Official entity metadata, exchange, industry, website & verified logo (with clean initials fallback).
          </p>
        </div>
        <AssetPickerBar />
        {loadingProfile ? (
          <div className="py-10 text-center text-xs text-slate-500">Fetching profile metadata...</div>
        ) : (
          <div className="p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
            <div className="flex items-start gap-4">
              <AssetLogo
                assetId={activeAsset.id}
                symbol={activeAsset.symbol}
                name={activeAsset.name}
                assetClass={activeAsset.assetClass}
                providerLogoUrl={profileData?.logoUrl || quotesMap.get(activeAsset.id)?.logoUrl}
                providerLogoSource={profileData?.logoSource}
                size="lg"
              />
              <div className="space-y-1">
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  {profileData?.name || activeAsset.name}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {profileData?.exchange || activeAsset.exchange} · {profileData?.sector || activeAsset.sector || 'Asset'} ·{' '}
                  {profileData?.industry || activeAsset.industry || activeAsset.marketCapTier} · {profileData?.country}
                </div>
                {profileData?.website && (
                  <a
                    href={profileData.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    {profileData.website} <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>

            {profileData?.description && (
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {profileData.description}
              </p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100 dark:border-white/5">
              <div>
                <div className="text-slate-500">Market Cap</div>
                <div className="font-mono font-bold">
                  {formatCompactNumber(profileData?.marketCap || quotesMap.get(activeAsset.id)?.marketCap, activeAsset.currency === 'INR' ? '₹' : '$')}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Logo Verification</div>
                <div className="font-semibold">{profileData?.logoSource || 'Initials Fallback'}</div>
              </div>
              <div>
                <div className="text-slate-500">Metadata Provider</div>
                <div className="font-semibold">{profileData?.provider}</div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // FEATURE 50: COMPANY FINANCIAL STATEMENTS
  if (featureId === 'res-financials') {
    const rows =
      stmtTab === 'income'
        ? profileData?.incomeStatements
        : stmtTab === 'balance'
          ? profileData?.balanceSheets
          : profileData?.cashFlows;

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Company Financial Statements</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Audited Income Statement, Balance Sheet & Cash Flow Statement periods.
          </p>
        </div>
        <AssetPickerBar />

        {!profileData?.financialStatementsAvailable ? (
          <div className="p-5 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs space-y-2">
            <div className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Info className="w-4 h-4 text-amber-500" />
              Financial Statements Provider Not Configured
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              {profileData?.statementsReason ||
                'Full GAAP/IFRS Income Statement, Balance Sheet, and Cash Flow filings require an active FMP_API_KEY configured on the backend. TradeVault never invents or estimates accounting statements.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-2">
              {(['income', 'balance', 'cash'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setStmtTab(t)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    stmtTab === t
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'bg-white dark:bg-[#1b2232] border border-slate-200 dark:border-white/10'
                  }`}
                >
                  {t === 'income' ? 'Income Statement' : t === 'balance' ? 'Balance Sheet' : 'Cash Flow'}
                </button>
              ))}
            </div>
            <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                    <th className="p-3 align-middle">Period</th>
                    <th className="p-3 text-center align-middle">Revenue / Assets / Operating CF</th>
                    <th className="p-3 text-center align-middle">Net Income / Debt / Free CF</th>
                  </tr>
                </thead>
                <tbody>
                  {(rows || []).map((r: any, idx: number) => (
                    <tr key={idx} className="border-b border-slate-100 dark:border-white/5">
                      <td className="p-3 align-middle">{r.date} ({r.period})</td>
                      <td className="p-3 text-center align-middle">
                        {formatCompactNumber(r.revenue ?? r.totalAssets ?? r.operatingCashFlow)}
                      </td>
                      <td className="p-3 text-center align-middle">
                        {formatCompactNumber(r.netIncome ?? r.totalDebt ?? r.freeCashFlow)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    );
  }

  // FEATURE 51: VALUATION & FINANCIAL HEALTH
  if (featureId === 'res-valuation') {
    const metricsList = [
      {
        label: 'P/E Ratio (TTM)',
        val: profileData?.peRatio,
        explain: 'Price divided by Earnings Per Share. Measures market price per unit of annual profit.',
      },
      {
        label: 'P/B Ratio (TTM)',
        val: profileData?.pbRatio,
        explain: 'Share price compared against net accounting book value per share.',
      },
      {
        label: 'EV / EBITDA',
        val: profileData?.evEbitda,
        explain: 'Enterprise Value relative to operating cash earnings before interest, taxes & depreciation.',
      },
      {
        label: 'Return on Equity (ROE %)',
        val: profileData?.roe,
        suffix: '%',
        explain: 'Net income generated per unit of shareholders’ equity capital.',
      },
      {
        label: 'Debt-to-Equity',
        val: profileData?.debtToEquity,
        explain: 'Total debt divided by shareholders’ equity; measures financial leverage.',
      },
      {
        label: 'Price-to-Sales (P/S)',
        val: profileData?.psRatio,
        explain: 'Market value relative to trailing 12-month corporate revenue.',
      },
    ];

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Valuation & Financial Health</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Institutional valuation multiples with beginner explanations (unavailable metrics display N/A rather than guesses).
          </p>
        </div>
        <AssetPickerBar />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {metricsList.map((m) => (
            <div
              key={m.label}
              className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-1.5"
            >
              <div className="text-xs text-slate-500">{m.label}</div>
              <div className="text-xl font-extrabold font-mono text-slate-900 dark:text-white">
                {m.val !== null && m.val !== undefined ? `${Number(m.val).toFixed(2)}${m.suffix || 'x'}` : 'N/A (Requires FMP Key)'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">{m.explain}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // FEATURE 52: TECHNICAL ANALYSIS WORKSPACE (LIGHTWEIGHT CHARTS)
  if (featureId === 'res-technicals') {
    const rsiSeries = calcRSI14(techBars);
    const latestRsi = rsiSeries.length > 0 ? rsiSeries[rsiSeries.length - 1].value : null;
    const macd = calcMACD(techBars);
    const recentBars = techBars.slice(-30);
    const support = recentBars.length > 0 ? Math.min(...recentBars.map((b) => b.low)) : null;
    const resistance = recentBars.length > 0 ? Math.max(...recentBars.map((b) => b.high)) : null;

    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Technical Analysis Workspace</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Interactive Lightweight Charts candlesticks, SMA 20/50/200, Bollinger Bands, RSI-14, MACD & ATR-14.
          </p>
        </div>
        <AssetPickerBar />

        {/* Chart & Indicator Controls */}
        <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {['1w', '1m', '3m', '6m', '1y', '5y'].map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setTechRange(r)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer ${
                  techRange === r ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'bg-slate-100 dark:bg-white/5 text-slate-500'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={techChartType}
              onChange={(e) => setTechChartType(e.target.value as any)}
              className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b] font-semibold"
            >
              <option value="candlestick">Candlesticks</option>
              <option value="area">Area</option>
              <option value="line">Line</option>
            </select>
            {[
              { label: 'SMA 20', val: showSma20, set: setShowSma20 },
              { label: 'SMA 50', val: showSma50, set: setShowSma50 },
              { label: 'SMA 200', val: showSma200, set: setShowSma200 },
              { label: 'BB(20,2)', val: showBollinger, set: setShowBollinger },
              { label: 'Volume', val: showVolume, set: setShowVolume },
              { label: 'RSI 14', val: showRsi, set: setShowRsi },
            ].map((ind) => (
              <button
                key={ind.label}
                type="button"
                onClick={() => ind.set(!ind.val)}
                className={`px-2 py-1 rounded-lg font-mono text-[11px] font-semibold border cursor-pointer ${
                  ind.val
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                    : 'border-slate-200 dark:border-white/10 text-slate-500'
                }`}
              >
                {ind.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
          {loadingTech ? (
            <div className="h-[340px] flex items-center justify-center text-xs text-slate-500">
              Loading market OHLCV candlesticks...
            </div>
          ) : (
            <InvestmentChart
              bars={techBars}
              chartType={activeAsset.assetClass === 'mutual_fund' ? 'area' : techChartType}
              height={340}
              showSma20={showSma20}
              showSma50={showSma50}
              showSma200={showSma200}
              showBollinger={showBollinger}
              showVolume={showVolume && activeAsset.assetClass !== 'mutual_fund'}
              showRsiPanel={showRsi}
            />
          )}
        </div>

        {/* Indicator Readout Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs font-mono tabular-nums">
          <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
            <div className="font-sans text-slate-500">RSI (14)</div>
            <div className="text-base font-bold mt-0.5">{latestRsi !== null ? latestRsi.toFixed(1) : '—'}</div>
          </div>
          <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
            <div className="font-sans text-slate-500">MACD (12,26,9)</div>
            <div className="text-base font-bold mt-0.5">{macd ? macd.macd.toFixed(2) : '—'}</div>
          </div>
          <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
            <div className="font-sans text-slate-500">ATR (14)</div>
            <div className="text-base font-bold mt-0.5">{techMetrics?.atr14 ? techMetrics.atr14.toFixed(2) : '—'}</div>
          </div>
          <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
            <div className="font-sans text-slate-500">30-Bar Support</div>
            <div className="text-base font-bold mt-0.5">{formatAssetPrice(support, activeAsset.currency, activeAsset.assetClass)}</div>
          </div>
          <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
            <div className="font-sans text-slate-500">30-Bar Resistance</div>
            <div className="text-base font-bold mt-0.5">{formatAssetPrice(resistance, activeAsset.currency, activeAsset.assetClass)}</div>
          </div>
        </div>
      </div>
    );
  }

  // FEATURE 53: MULTI-ASSET COMPARISON
  if (featureId === 'res-compare') {
    const activeIds = compareAssetIds.length >= 2 ? compareAssetIds : ['in-reliance', 'us-aapl', 'met-gold'];
    const activeCurrencies = new Set(activeIds.map((id) => CATALOG_BY_ID.get(id)?.currency).filter(Boolean));

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Multi-Asset Cumulative Comparison</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Compare percentage returns, volatility & drawdowns across Indian, US, Crypto, Forex & Metals.
            </p>
          </div>
          <div className="flex gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
            {(['3m', '6m', '1y', '5y'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setCompPeriod(p)}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer ${
                  compPeriod === p ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                }`}
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Selector */}
        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold mr-1">Comparing:</span>
              {activeIds.map((id) => {
                const a = CATALOG_BY_ID.get(id);
                if (!a) return null;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onToggleCompare(id)}
                    className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] cursor-pointer"
                  >
                    {a.symbol} ×
                  </button>
                );
              })}
            </div>
            <select
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) onToggleCompare(e.target.value);
                e.target.value = '';
              }}
              className="px-2.5 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            >
              <option value="">+ Add asset to compare...</option>
              {INVESTMENT_ASSET_CATALOG.filter((a) => !activeIds.includes(a.id)).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol} — {a.name}
                </option>
              ))}
            </select>
          </div>

          {activeCurrencies.size > 1 && (
            <div className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              Mixed currencies ({Array.from(activeCurrencies).join(' + ')}): Returns show percentage change in each asset’s native quotation currency.
            </div>
          )}

          {/* Save Comparison View */}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!compSaveName.trim()) return;
              await onSaveComparison({
                name: compSaveName.trim(),
                type: 'multi-asset',
                assetIds: activeIds,
                period: compPeriod,
              });
              setCompSaveName('');
            }}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-white/5"
          >
            <input
              type="text"
              value={compSaveName}
              onChange={(e) => setCompSaveName(e.target.value)}
              placeholder="Save comparison name..."
              className="px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
            >
              <Bookmark className="w-3.5 h-3.5" /> Save Comparison
            </button>
            {savedComparisons.slice(0, 4).map((sc) => (
              <span key={sc.id} className="text-[11px] text-slate-500 font-mono">
                Saved: {sc.name} ({sc.assetIds.length})
              </span>
            ))}
          </form>
        </div>

        {/* Recharts Cumulative % Overlay Chart */}
        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
          {loadingComp ? (
            <div className="h-[300px] flex items-center justify-center text-xs text-slate-500">
              Aligning historical timelines...
            </div>
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={compSeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                  <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={30} />
                  <YAxis tickFormatter={(v) => `${v}%`} tick={{ fontSize: 10 }} width={46} />
                  <Tooltip formatter={(v: any) => [`${v}%`, 'Return']} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  {compSummary.map((item, idx) => (
                    <Line
                      key={item.id}
                      type="monotone"
                      dataKey={item.symbol}
                      stroke={COMPARE_COLORS[idx % COMPARE_COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Summary Metrics Table */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Asset</th>
                <th className="p-3 text-center align-middle">Currency</th>
                <th className="p-3 text-center align-middle">Period Return</th>
                <th className="p-3 text-center align-middle">CAGR</th>
                <th className="p-3 text-center align-middle">Volatility</th>
                <th className="p-3 text-center align-middle">Max Drawdown</th>
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {compSummary.map((c) => (
                <tr key={c.id} className="border-b border-slate-100 dark:border-white/5">
                  <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{c.symbol}</td>
                  <td className="p-3 text-center align-middle">{c.currency}</td>
                  <td className={`p-3 text-center align-middle font-bold ${c.analytics.totalReturnPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                    {c.analytics.totalReturnPct.toFixed(2)}%
                  </td>
                  <td className="p-3 text-center align-middle">{c.analytics.cagrPct.toFixed(2)}%</td>
                  <td className="p-3 text-center align-middle">{c.analytics.annualizedVolatilityPct.toFixed(1)}%</td>
                  <td className="p-3 text-center align-middle text-rose-600">-{c.analytics.maxDrawdownPct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // FEATURE 54: RESEARCH NOTES & INVESTMENT THESIS (FIRESTORE CRUD)
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Research Notes & Investment Thesis</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Document conviction, evidence, valuation notes, risks & invalidation criteria privately in Firestore.
        </p>
      </div>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const a = CATALOG_BY_ID.get(noteForm.assetId) || INVESTMENT_ASSET_CATALOG[0];
          await onSaveResearchNote(
            {
              assetId: a.id,
              symbol: a.symbol,
              assetName: a.name,
              thesis: noteForm.thesis,
              reasonForInterest: noteForm.reasonForInterest,
              supportingEvidence: noteForm.supportingEvidence,
              risks: noteForm.risks,
              valuationNotes: noteForm.valuationNotes,
              expectedHorizon: noteForm.expectedHorizon,
              invalidationConditions: noteForm.invalidationConditions,
              sourceLinks: noteForm.sourceLinks,
              reviewDate: noteForm.reviewDate,
              conviction: noteForm.conviction,
            },
            editingNoteId
          );
          setEditingNoteId(undefined);
          setNoteForm({
            assetId: activeAsset.id,
            thesis: '',
            reasonForInterest: '',
            supportingEvidence: '',
            risks: '',
            valuationNotes: '',
            expectedHorizon: '3–5 Years',
            invalidationConditions: '',
            sourceLinks: '',
            reviewDate: '',
            conviction: 'Medium',
          });
        }}
        className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-3"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Target Asset</label>
            <select
              value={noteForm.assetId}
              onChange={(e) => setNoteForm((f) => ({ ...f, assetId: e.target.value }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            >
              {INVESTMENT_ASSET_CATALOG.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol} — {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Conviction Level</label>
            <select
              value={noteForm.conviction}
              onChange={(e) => setNoteForm((f) => ({ ...f, conviction: e.target.value as any }))}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            >
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Speculative">Speculative</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Expected Horizon & Review Date</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={noteForm.expectedHorizon}
                onChange={(e) => setNoteForm((f) => ({ ...f, expectedHorizon: e.target.value }))}
                placeholder="3-5 Years"
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
              <input
                type="date"
                value={noteForm.reviewDate}
                onChange={(e) => setNoteForm((f) => ({ ...f, reviewDate: e.target.value }))}
                className="px-2 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block font-semibold mb-1">Core Thesis *</label>
            <textarea
              rows={2}
              required
              value={noteForm.thesis}
              onChange={(e) => setNoteForm((f) => ({ ...f, thesis: e.target.value }))}
              placeholder="Core structural thesis..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Key Risks & Invalidation Conditions</label>
            <textarea
              rows={2}
              value={noteForm.risks}
              onChange={(e) => setNoteForm((f) => ({ ...f, risks: e.target.value }))}
              placeholder="What would break this thesis?"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            {editingNoteId ? 'Update Research Thesis' : 'Save Research Note'}
          </button>
          {editingNoteId && (
            <button
              type="button"
              onClick={() => setEditingNoteId(undefined)}
              className="px-3 py-2 rounded-xl text-xs border border-slate-200 dark:border-white/10 cursor-pointer"
            >
              Cancel Edit
            </button>
          )}
        </div>
      </form>

      {/* Saved Notes List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {researchNotes.length === 0 ? (
          <div className="md:col-span-2 p-8 text-center rounded-xl border border-dashed border-slate-200 dark:border-white/10 text-xs text-slate-500">
            No private research notes saved yet. Document your first investment thesis above.
          </div>
        ) : (
          researchNotes.map((n) => (
            <div
              key={n.id}
              className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[var(--accent)]" />
                  <span className="font-bold text-sm text-slate-900 dark:text-white">{n.symbol}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[var(--accent-soft)] text-[var(--accent)] font-bold">
                    {n.conviction}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingNoteId(n.id);
                      setNoteForm({
                        assetId: n.assetId,
                        thesis: n.thesis,
                        reasonForInterest: n.reasonForInterest,
                        supportingEvidence: n.supportingEvidence,
                        risks: n.risks,
                        valuationNotes: n.valuationNotes,
                        expectedHorizon: n.expectedHorizon,
                        invalidationConditions: n.invalidationConditions,
                        sourceLinks: n.sourceLinks,
                        reviewDate: n.reviewDate,
                        conviction: n.conviction,
                      });
                    }}
                    className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteResearchNote(n.id)}
                    className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">{n.thesis}</p>
              {n.risks && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  <span className="font-semibold">Risks: </span>
                  {n.risks}
                </p>
              )}
              <div className="text-[11px] font-mono text-slate-500">
                Horizon: {n.expectedHorizon || 'Unspecified'} {n.reviewDate ? `· Review: ${n.reviewDate}` : ''}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
