import React, { useEffect, useState } from 'react';
import {
  X,
  Star,
  Bell,
  FileText,
  ExternalLink,
  CandlestickChart,
  TrendingUp,
  Scale,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  AssetMetadata,
  HistoricalBar,
  InvestmentAlertRule,
  InvestmentResearchNote,
  InvestmentWatchlist,
  MarketQuote,
  PerformanceAnalytics,
} from '@/types/investment';
import { marketDataService } from '@/services/marketDataProvider';
import { AssetLogo } from './AssetLogo';
import { InvestmentChart } from './InvestmentChart';
import {
  formatAssetPrice,
  formatCompactNumber,
  formatShortTimestamp,
  getFreshnessMeta,
} from '@/lib/investmentFormat';

interface AssetDetailDrawerModalProps {
  asset: AssetMetadata;
  initialQuote?: MarketQuote;
  onClose: () => void;
  watchlists: InvestmentWatchlist[];
  onToggleWatchlistAsset: (watchlistId: string, assetId: string) => void;
  onRecordView: (asset: AssetMetadata) => void;
  onSaveAlertRule?: (rule: Omit<InvestmentAlertRule, 'id' | 'userId' | 'createdAt' | 'lastEvaluatedAt' | 'triggeredCount'>) => Promise<void>;
  existingNote?: InvestmentResearchNote;
  onSaveNote?: (note: Omit<InvestmentResearchNote, 'id' | 'userId' | 'createdAt' | 'updatedAt'>) => Promise<void>;
  onJumpToFeature?: (featureId: string, assetId: string) => void;
  isCompared?: boolean;
  onToggleCompare?: (assetId: string) => void;
}

const RANGES = [
  { key: '1d', label: '1D' },
  { key: '1w', label: '1W' },
  { key: '1m', label: '1M' },
  { key: '6m', label: '6M' },
  { key: '1y', label: '1Y' },
  { key: '5y', label: '5Y' },
];

export const AssetDetailDrawerModal: React.FC<AssetDetailDrawerModalProps> = ({
  asset,
  initialQuote,
  onClose,
  watchlists,
  onToggleWatchlistAsset,
  onRecordView,
  onSaveAlertRule,
  existingNote,
  onSaveNote,
  onJumpToFeature,
  isCompared = false,
  onToggleCompare,
}) => {
  const [quote, setQuote] = useState<MarketQuote | undefined>(initialQuote);
  const [range, setRange] = useState<string>('1y');
  const [chartType, setChartType] = useState<'area' | 'candlestick'>('area');
  const [bars, setBars] = useState<HistoricalBar[]>([]);
  const [historySource, setHistorySource] = useState<string>('');
  const [metrics, setMetrics] = useState<PerformanceAnalytics | null>(null);
  const [loadingHist, setLoadingHist] = useState(true);

  const [activeTab, setActiveTab] = useState<'chart' | 'alert' | 'note'>('chart');

  // Quick Alert Form
  const [alertCondition, setAlertCondition] = useState<InvestmentAlertRule['conditionType']>('price_above');
  const [alertThreshold, setAlertThreshold] = useState<string>(() =>
    initialQuote?.price ? String(Number((initialQuote.price * 1.05).toFixed(2))) : ''
  );
  const [alertSavedMsg, setAlertSavedMsg] = useState<string | null>(null);

  // Quick Research Note Form
  const [thesis, setThesis] = useState(existingNote?.thesis || '');
  const [risks, setRisks] = useState(existingNote?.risks || '');
  const [horizon, setHorizon] = useState(existingNote?.expectedHorizon || '3–5 Years');
  const [conviction, setConviction] = useState<'High' | 'Medium' | 'Speculative'>(
    existingNote?.conviction || 'Medium'
  );
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    onRecordView(asset);
  }, [asset.id]);

  // Refresh live quote on open if missing
  useEffect(() => {
    let active = true;
    if (!initialQuote) {
      marketDataService.getQuote(asset.id).then((q) => {
        if (active && q) {
          setQuote(q);
          if (!alertThreshold && q.price) {
            setAlertThreshold(String(Number((q.price * 1.05).toFixed(2))));
          }
        }
      });
    }
    return () => {
      active = false;
    };
  }, [asset.id]);

  // Fetch historical OHLCV/NAV
  useEffect(() => {
    let active = true;
    setLoadingHist(true);
    marketDataService
      .getHistoricalWithMetrics(asset.id, range)
      .then((res) => {
        if (!active) return;
        setBars(res.bars);
        setHistorySource(res.source);
        setMetrics(res.metrics);
      })
      .catch(() => {
        if (active) setBars([]);
      })
      .finally(() => {
        if (active) setLoadingHist(false);
      });
    return () => {
      active = false;
    };
  }, [asset.id, range]);

  const freshness = getFreshnessMeta(quote?.dataStatus ?? 'unavailable', quote?.delayMinutes);
  const primaryWatchlist = watchlists[0];
  const isInAnyWatchlist = watchlists.some((w) => w.assetIds.includes(asset.id));

  // 52-week progress indicator
  const w52Low = quote?.fiftyTwoWeekLow;
  const w52High = quote?.fiftyTwoWeekHigh;
  const curPrice = quote?.price;
  const w52Pct =
    w52Low && w52High && curPrice && w52High > w52Low
      ? Math.max(0, Math.min(100, ((curPrice - w52Low) / (w52High - w52Low)) * 100))
      : null;

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveAlertRule) return;
    const val = parseFloat(alertThreshold);
    if (!Number.isFinite(val) || val <= 0) return;
    await onSaveAlertRule({
      assetId: asset.id,
      symbol: asset.symbol,
      assetName: asset.name,
      conditionType: alertCondition,
      thresholdValue: val,
      active: true,
      dataSource: quote?.provider || asset.exchange,
    });
    setAlertSavedMsg('Alert rule saved to your Firestore account.');
    setTimeout(() => setAlertSavedMsg(null), 3500);
  };

  const handleSaveQuickNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveNote || !thesis.trim()) return;
    await onSaveNote({
      assetId: asset.id,
      symbol: asset.symbol,
      assetName: asset.name,
      thesis: thesis.trim(),
      reasonForInterest: existingNote?.reasonForInterest || '',
      supportingEvidence: existingNote?.supportingEvidence || '',
      risks: risks.trim(),
      valuationNotes: existingNote?.valuationNotes || '',
      expectedHorizon: horizon,
      invalidationConditions: existingNote?.invalidationConditions || '',
      sourceLinks: existingNote?.sourceLinks || '',
      reviewDate: existingNote?.reviewDate || '',
      conviction,
    });
    setNoteSavedMsg('Research note saved securely.');
    setTimeout(() => setNoteSavedMsg(null), 3500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2b] shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="flex items-start justify-between gap-3 p-4 sm:p-5 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <AssetLogo
              assetId={asset.id}
              symbol={asset.symbol}
              name={asset.name}
              assetClass={asset.assetClass}
              providerLogoUrl={quote?.logoUrl || asset.logoUrl}
              size="lg"
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                  {asset.symbol}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold font-mono border ${freshness.badgeClass}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${freshness.dotClass}`} />
                  {freshness.label}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {asset.exchange} · {quote?.currency || asset.currency}
                  {asset.sector ? ` · ${asset.sector}` : ''}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 truncate mt-0.5">
                {asset.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
            aria-label="Close detail modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-5 flex-1">
          {/* Price Banner + Quick Actions */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638]">
            <div>
              <div className="flex items-baseline gap-3">
                <span className="text-2xl sm:text-3xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatAssetPrice(quote?.price ?? null, quote?.currency || asset.currency, asset.assetClass)}
                </span>
                {quote?.changePercent !== null && quote?.changePercent !== undefined && (
                  <span
                    className={`text-sm font-bold font-mono tabular-nums ${
                      quote.changePercent >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {quote.changePercent >= 0 ? '+' : ''}
                    {quote.changePercent.toFixed(2)}%
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono mt-1">
                Source: {quote?.provider || asset.exchange} · Updated:{' '}
                {quote?.navDate ? `NAV ${quote.navDate}` : formatShortTimestamp(quote?.timestamp)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {primaryWatchlist && (
                <button
                  type="button"
                  onClick={() => onToggleWatchlistAsset(primaryWatchlist.id, asset.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    isInAnyWatchlist
                      ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30'
                      : 'bg-white dark:bg-[#171d2b] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 hover:border-[var(--accent)]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isInAnyWatchlist ? 'fill-amber-500' : ''}`} />
                  {isInAnyWatchlist ? 'Watchlisted' : `Add to ${primaryWatchlist.name}`}
                </button>
              )}

              {onToggleCompare && (
                <button
                  type="button"
                  onClick={() => onToggleCompare(asset.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                    isCompared
                      ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                      : 'bg-white dark:bg-[#171d2b] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/10 hover:border-[var(--accent)]'
                  }`}
                >
                  <Scale className="w-3.5 h-3.5" />
                  {isCompared ? 'In Comparison' : 'Compare'}
                </button>
              )}

              {onJumpToFeature && (
                <button
                  type="button"
                  onClick={() => {
                    onJumpToFeature('res-technicals', asset.id);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--accent)] text-[var(--accent-foreground)] hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <CandlestickChart className="w-3.5 h-3.5" />
                  Full Technicals
                </button>
              )}
            </div>
          </div>

          {/* 52-Week Range Bar if available */}
          {w52Pct !== null && w52Low && w52High && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                <span>52W Low: {formatAssetPrice(w52Low, quote?.currency || asset.currency, asset.assetClass)}</span>
                <span>52W Range Position: {w52Pct.toFixed(0)}%</span>
                <span>52W High: {formatAssetPrice(w52High, quote?.currency || asset.currency, asset.assetClass)}</span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all"
                  style={{ width: `${w52Pct}%` }}
                />
              </div>
            </div>
          )}

          {/* Segmented Modal Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-3">
            <button
              type="button"
              onClick={() => setActiveTab('chart')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === 'chart'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Price History & Analytics
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('alert')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === 'alert'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              Create Price Alert
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('note')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                activeTab === 'note'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Research Thesis Note
            </button>
          </div>

          {activeTab === 'chart' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
                  {RANGES.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => setRange(r.key)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold cursor-pointer transition-colors ${
                        range === r.key
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {r.label}
                    </button>
                  ))}
                </div>

                {asset.assetClass !== 'mutual_fund' && (
                  <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setChartType('area')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        chartType === 'area'
                          ? 'bg-white dark:bg-[#171d2b] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      Area
                    </button>
                    <button
                      type="button"
                      onClick={() => setChartType('candlestick')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                        chartType === 'candlestick'
                          ? 'bg-white dark:bg-[#171d2b] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500'
                      }`}
                    >
                      Candles
                    </button>
                  </div>
                )}
              </div>

              {loadingHist ? (
                <div className="h-[280px] rounded-xl border border-slate-200 dark:border-white/10 flex items-center justify-center text-xs text-slate-500">
                  Loading historical {range.toUpperCase()} series...
                </div>
              ) : (
                <InvestmentChart
                  bars={bars}
                  chartType={asset.assetClass === 'mutual_fund' ? 'area' : chartType}
                  height={280}
                  showVolume={asset.assetClass !== 'mutual_fund' && asset.assetClass !== 'forex'}
                />
              )}

              {/* Historical Computed Metrics */}
              {metrics && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Period Total Return</div>
                    <div
                      className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                        metrics.totalReturnPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {metrics.totalReturnPct >= 0 ? '+' : ''}
                      {metrics.totalReturnPct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">CAGR (Annualized)</div>
                    <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {metrics.cagrPct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Annualized Volatility</div>
                    <div className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                      {metrics.annualizedVolatilityPct.toFixed(2)}%
                    </div>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638]">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">Max Drawdown</div>
                    <div className="text-base font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5">
                      -{metrics.maxDrawdownPct.toFixed(2)}%
                    </div>
                  </div>
                </div>
              )}

              {/* Metadata & Description */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {asset.description && (
                  <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
                    <div className="font-bold text-slate-900 dark:text-white mb-1">About {asset.symbol}</div>
                    <p className="text-slate-600 dark:text-slate-400 leading-relaxed">{asset.description}</p>
                    {asset.website && (
                      <a
                        href={asset.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[var(--accent)] font-semibold mt-2 hover:underline"
                      >
                        Official Website <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                )}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-1.5">
                  <div className="font-bold text-slate-900 dark:text-white mb-1">Key Market Telemetry</div>
                  {quote?.volume ? (
                    <div className="flex justify-between">
                      <span className="text-slate-500">24h / Session Volume</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatCompactNumber(quote.volume)}
                      </span>
                    </div>
                  ) : null}
                  {quote?.marketCap ? (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Market Cap</span>
                      <span className="font-mono tabular-nums font-semibold">
                        {formatCompactNumber(quote.marketCap, '$')}
                      </span>
                    </div>
                  ) : null}
                  {asset.expenseRatio !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">Expense Ratio</span>
                      <span className="font-mono tabular-nums font-semibold">{asset.expenseRatio}%</span>
                    </div>
                  )}
                  {asset.riskometer && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">SEBI Riskometer</span>
                      <span className="font-semibold text-amber-600 dark:text-amber-400">{asset.riskometer}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">History Source</span>
                    <span className="font-mono text-[11px] truncate max-w-[180px]">{historySource || quote?.provider}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'alert' && (
            <form onSubmit={handleCreateAlert} className="space-y-4 max-w-lg">
              <div className="text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2 p-3 rounded-xl bg-slate-50 dark:bg-[#1e2638] border border-slate-200 dark:border-white/10">
                <AlertCircle className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                <span>
                  Alerts are stored per-user in Firestore and evaluated against live or delayed quotes whenever you inspect
                  your Watchlist or Alerts Center.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Condition</label>
                  <select
                    value={alertCondition}
                    onChange={(e) => setAlertCondition(e.target.value as any)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
                  >
                    <option value="price_above">Price Above ({quote?.currency || asset.currency})</option>
                    <option value="price_below">Price Below ({quote?.currency || asset.currency})</option>
                    <option value="pct_move_abs">Daily % Move Greater Than</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Threshold {alertCondition === 'pct_move_abs' ? '(%)' : `(${quote?.currency || asset.currency})`}
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    value={alertThreshold}
                    onChange={(e) => setAlertThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer hover:opacity-90"
              >
                Save Price Alert Rule
              </button>

              {alertSavedMsg && (
                <div className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 font-semibold">
                  <Check className="w-4 h-4" /> {alertSavedMsg}
                </div>
              )}
            </form>
          )}

          {activeTab === 'note' && (
            <form onSubmit={handleSaveQuickNote} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Core Investment Thesis</label>
                <textarea
                  rows={3}
                  required
                  value={thesis}
                  onChange={(e) => setThesis(e.target.value)}
                  placeholder={`Why are you researching ${asset.symbol}?`}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Key Risks / Bear Case</label>
                  <input
                    type="text"
                    value={risks}
                    onChange={(e) => setRisks(e.target.value)}
                    placeholder="Valuation risk, macro headwinds..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Expected Horizon</label>
                    <input
                      type="text"
                      value={horizon}
                      onChange={(e) => setHorizon(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Conviction</label>
                    <select
                      value={conviction}
                      onChange={(e) => setConviction(e.target.value as any)}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
                    >
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Speculative">Speculative</option>
                    </select>
                  </div>
                </div>
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer hover:opacity-90"
              >
                Save Research Thesis Note
              </button>
              {noteSavedMsg && (
                <div className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 font-semibold">
                  <Check className="w-4 h-4" /> {noteSavedMsg}
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
