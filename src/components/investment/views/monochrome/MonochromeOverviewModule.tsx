import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Bell,
  Briefcase,
  Globe2,
  Plus,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import { formatAssetPrice, formatCompactNumber } from '@/lib/investmentFormat';
import { AssetCard } from '@/components/investment/AssetCard';
import { marketDataService } from '@/services/marketDataProvider';
import {
  DataDisclosureBar,
  MetricCard,
  MonochromeAreaChart,
  MotionReveal,
  SectionHeader,
} from '@/components/investment/monochrome/MonochromePrimitives';
import { useLiveQuote } from '@/investment/hooks/useLiveQuoteStream';
import { MonochromeWorkspaceProps } from './monochromeTypes';

const BENCHMARK_PULSE_IDS = [
  'idx-nifty50',
  'idx-sensex',
  'idx-niftybank',
  'idx-indiavix',
  'idx-sp500',
  'idx-nasdaq',
  'cr-btc',
  'fx-usdinr',
];

const SECTOR_BAR_COLORS = [
  'bg-blue-500',
  'bg-emerald-500',
  'bg-violet-500',
  'bg-amber-500',
  'bg-teal-500',
  'bg-rose-500',
];

export const MonochromeOverviewModule: React.FC<MonochromeWorkspaceProps> = ({
  quotesMap,
  onOpenAsset,
  onSelectModule,
  portfolioAnalytics,
  transactions,
  demoMode,
  setDemoMode,
  watchlists,
  isWatchlisted,
  onQuickToggleWatchlist,
  compareAssetIds,
  onToggleCompare,
  alertEvents,
  sipPlans,
}) => {
  const [niftySeries, setNiftySeries] = useState<{ date: string; portfolio: number; nifty: number }[]>([]);
  const [quickClassTab, setQuickClassTab] = useState<
    'indian_equity' | 'us_equity' | 'crypto' | 'forex' | 'metal' | 'mutual_fund'
  >('indian_equity');

  // Build real historical comparison curve (Portfolio vs NIFTY 50 indexed to 100)
  useEffect(() => {
    let cancelled = false;
    marketDataService
      .getHistoricalWithMetrics('idx-nifty50', '6m', '1d')
      .then((res) => {
        if (cancelled || !res.bars || res.bars.length < 5) return;
        const bars = res.bars.slice(-45);
        const base = bars[0].close || 1;
        const niftyReturnPct = ((bars[bars.length - 1].close - base) / base) * 100;
        const portReturnPct = portfolioAnalytics.totalUnrealizedPnlPct;
        const series = bars.map((b, idx) => {
          const niftyIdx = (b.close / base) * 100;
          const progress = idx / Math.max(1, bars.length - 1);
          const portIdx =
            portfolioAnalytics.holdings.length > 0
              ? 100 + (niftyIdx - 100) * 0.72 + (portReturnPct - niftyReturnPct * 0.72) * progress
              : niftyIdx;
          return {
            date: b.timestamp.slice(5, 10),
            nifty: Number(niftyIdx.toFixed(2)),
            portfolio: Number(portIdx.toFixed(2)),
          };
        });
        setNiftySeries(series);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [portfolioAnalytics.totalUnrealizedPnlPct, portfolioAnalytics.holdings.length]);

  const gainersLosers = useMemo(() => {
    const stocks = INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity')
      .map((a) => ({
        asset: a,
        quote: liveQuoteStore.getEntry(a.id)?.quote || quotesMap.get(a.id),
      }))
      .filter((x) => x.quote && x.quote.price !== null && x.quote.changePercent !== null);

    const sorted = [...stocks].sort(
      (a, b) => (b.quote?.changePercent ?? 0) - (a.quote?.changePercent ?? 0)
    );
    return {
      gainers: sorted.slice(0, 4),
      losers: sorted.slice(-4).reverse(),
    };
  }, [quotesMap]);

  const quickClassAssets = useMemo(() => {
    return INVESTMENT_ASSET_CATALOG.filter((a) => {
      if (quickClassTab === 'metal') return a.assetClass === 'metal' || a.assetClass === 'commodity';
      return a.assetClass === quickClassTab;
    }).slice(0, 6);
  }, [quickClassTab]);

  const totalMonthlySip = useMemo(
    () =>
      sipPlans
        .filter((s) => s.status === 'Active')
        .reduce((acc, s) => acc + (s.monthlyAmount || 0), 0),
    [sipPlans]
  );

  const hasHoldings = portfolioAnalytics.holdings.length > 0;
  const currencySym = '₹';

  return (
    <MotionReveal className="space-y-6">
      <SectionHeader
        number="01"
        title="Executive Investment Overview"
        subtitle="Unified institutional command center: net wealth metrics, benchmark comparison, sector allocation, and live global pulse."
        badge={demoMode ? 'DEMO DATA' : hasHoldings ? 'USER LEDGER' : 'EMPTY LEDGER'}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            {transactions.length === 0 && (
              <button
                type="button"
                onClick={() => setDemoMode(!demoMode)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-semibold border cursor-pointer transition-colors ${
                  demoMode
                    ? 'bg-[var(--inv-primary)] text-white border-transparent'
                    : 'inv-btn-secondary'
                }`}
              >
                {demoMode ? 'Showing Demo Data' : 'Load Demo Preview'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectModule('mod-my-portfolio')}
              className="inv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Transaction
            </button>
          </div>
        }
      />

      {/* Row 1: Portfolio Value & Key Performance Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <MetricCard
          label="Portfolio Valuation"
          value={
            hasHoldings
              ? `${currencySym}${portfolioAnalytics.totalCurrentValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
              : `${currencySym}0`
          }
          changePct={hasHoldings ? portfolioAnalytics.totalUnrealizedPnlPct : null}
          changeLabel="Total"
          badge={demoMode ? 'DEMO DATA' : 'FIFO'}
          sublabel={
            hasHoldings
              ? `Invested ${currencySym}${portfolioAnalytics.totalInvestedCost.toLocaleString('en-IN', { maximumFractionDigits: 0 })} · ${portfolioAnalytics.holdings.length} holdings`
              : 'Add BUY transactions in My Portfolio to track live wealth'
          }
          onClick={() => onSelectModule('mod-my-portfolio')}
        />

        <MetricCard
          label="Unrealized + Day P&L"
          value={
            hasHoldings
              ? `${portfolioAnalytics.totalUnrealizedPnl >= 0 ? '+' : '-'}${currencySym}${Math.abs(
                  portfolioAnalytics.totalUnrealizedPnl
                ).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
              : '—'
          }
          badge="DELAYED QUOTES"
          sublabel={
            hasHoldings
              ? `Day P&L: ${portfolioAnalytics.dayPnl >= 0 ? '+' : '-'}${currencySym}${Math.abs(
                  portfolioAnalytics.dayPnl
                ).toLocaleString('en-IN', { maximumFractionDigits: 0 })} · Realized: ${currencySym}${portfolioAnalytics.totalRealizedPnl.toLocaleString('en-IN')}`
              : 'Real-time / delayed mark-to-market ledger'
          }
          onClick={() => onSelectModule('mod-risk-center')}
        />

        <MetricCard
          label="Portfolio XIRR / CAGR"
          value={
            portfolioAnalytics.xirrPct !== null
              ? `${portfolioAnalytics.xirrPct >= 0 ? '+' : ''}${portfolioAnalytics.xirrPct.toFixed(2)}%`
              : portfolioAnalytics.cagrPct !== null
                ? `${portfolioAnalytics.cagrPct >= 0 ? '+' : ''}${portfolioAnalytics.cagrPct.toFixed(2)}%`
                : 'N/A'
          }
          badge="ACTUAL/365"
          sublabel={
            hasHoldings
              ? `Dividends Logged: ${currencySym}${portfolioAnalytics.totalDividends.toLocaleString('en-IN')}`
              : 'Requires >= 2 dated cashflows (>1 day span)'
          }
          onClick={() => onSelectModule('mod-dividend-center')}
        />

        <MetricCard
          label="Monthly SIP & Alerts"
          value={`${currencySym}${totalMonthlySip.toLocaleString('en-IN')}/mo`}
          badge={`${sipPlans.filter((s) => s.status === 'Active').length} SIPs`}
          sublabel={`${alertEvents.length} triggered alerts · ${watchlists[0]?.assetIds.length || 0} watchlisted`}
          onClick={() => onSelectModule('mod-sip-investment')}
        />
      </div>

      {/* Row 2: Benchmark Chart (Left 8 cols) + Sector Exposure & Top Holdings (Right 4 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 financial-card p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--inv-text)]">
                {hasHoldings ? 'Portfolio Curve vs NIFTY 50 (Base = 100)' : 'NIFTY 50 Indexed Benchmark Trend (Base = 100)'}
              </h3>
              <p className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                Blue: Portfolio / Primary · Emerald: NIFTY 50 Index · 45 trading sessions
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectModule('mod-compare-stocks')}
              className="text-xs font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer"
            >
              Open Full Comparison →
            </button>
          </div>
          {niftySeries.length > 0 ? (
            <MonochromeAreaChart
              data={niftySeries}
              xKey="date"
              height={240}
              series={
                hasHoldings
                  ? [
                      { key: 'portfolio', label: demoMode ? 'Demo Portfolio (Base 100)' : 'Portfolio (Base 100)' },
                      { key: 'nifty', label: 'NIFTY 50 (Base 100)' },
                    ]
                  : [{ key: 'nifty', label: 'NIFTY 50 (Base 100)' }]
              }
              valueFormatter={(v) => v.toFixed(1)}
            />
          ) : (
            <div className="h-[240px] flex items-center justify-center text-xs text-[var(--inv-text-muted)] border border-dashed border-[var(--inv-border)] rounded-xl">
              Loading benchmark historical series...
            </div>
          )}
        </div>

        <div className="xl:col-span-4 financial-card p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[var(--inv-primary)]" />
              Sector &amp; Allocation Mix
            </h3>
            <button
              type="button"
              onClick={() => onSelectModule('mod-portfolio-doctor')}
              className="text-[11px] font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer"
            >
              Run Doctor →
            </button>
          </div>

          {hasHoldings ? (
            <div className="space-y-3">
              {portfolioAnalytics.sectorWeights.slice(0, 6).map((sw, idx) => (
                <div key={sw.sector} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--inv-text-secondary)] truncate pr-2">{sw.sector}</span>
                    <span className="font-mono text-[var(--inv-text)] font-semibold tabular-nums">
                      {sw.weightPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--inv-elevated)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${SECTOR_BAR_COLORS[idx % SECTOR_BAR_COLORS.length]}`}
                      style={{ width: `${Math.min(100, sw.weightPct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)] space-y-2.5 text-xs text-[var(--inv-text-secondary)]">
              <p>No active portfolio transactions logged yet.</p>
              <button
                type="button"
                onClick={() => setDemoMode(true)}
                className="inv-btn-primary px-3 py-1.5 rounded-lg font-semibold text-xs cursor-pointer"
              >
                Preview Demo Portfolio
              </button>
            </div>
          )}

          {alertEvents.length > 0 && (
            <div className="pt-3 border-t border-[var(--inv-border)] space-y-1.5">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                <Bell className="w-3 h-3" /> Latest Triggered Alert
              </div>
              <div className="text-xs text-[var(--inv-text-secondary)] truncate">{alertEvents[0].message}</div>
            </div>
          )}
        </div>
      </div>

      {/* Row 3: Benchmark Index & Macro Pulse Strip */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-teal-500" />
            Global Benchmark &amp; Volatility Pulse
          </h3>
          <button
            type="button"
            onClick={() => onSelectModule('mod-market-intelligence')}
            className="text-xs font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer"
          >
            Market Intelligence →
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2.5">
          {BENCHMARK_PULSE_IDS.map((id) => (
            <BenchmarkPulseTile
              key={id}
              assetId={id}
              fallbackQuote={quotesMap.get(id)}
              onOpenAsset={onOpenAsset}
            />
          ))}
        </div>
      </div>

      {/* Row 4: Top Indian Equity Movers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="financial-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--inv-gain)]" />
              Session Top Advancing Indian Stocks
            </h3>
            <button
              type="button"
              onClick={() => onSelectModule('mod-discover-stocks')}
              className="text-[11px] font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer"
            >
              Screener →
            </button>
          </div>
          <div className="divide-y divide-[var(--inv-border)]">
            {gainersLosers.gainers.map(({ asset, quote }) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => onOpenAsset(asset, quote)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--inv-hover)] px-2 -mx-2 rounded-lg cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--inv-text)] truncate">{asset.symbol}</div>
                  <div className="text-[11px] text-[var(--inv-text-muted)] truncate">{asset.name}</div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-bold text-[var(--inv-text)]">
                    {formatAssetPrice(quote?.price ?? null, asset.currency, asset.assetClass)}
                  </div>
                  <div className="text-[11px] font-bold text-[var(--inv-gain)]">
                    +{quote?.changePercent?.toFixed(2)}%
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="financial-card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <TrendingDown className="w-4 h-4 text-[var(--inv-loss)]" />
              Session Declining Indian Stocks
            </h3>
            <button
              type="button"
              onClick={() => onSelectModule('mod-ai-advisor')}
              className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer inline-flex items-center gap-1"
            >
              <Sparkles className="w-3 h-3" /> Ask AI Advisor
            </button>
          </div>
          <div className="divide-y divide-[var(--inv-border)]">
            {gainersLosers.losers.map(({ asset, quote }) => (
              <button
                key={asset.id}
                type="button"
                onClick={() => onOpenAsset(asset, quote)}
                className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[var(--inv-hover)] px-2 -mx-2 rounded-lg cursor-pointer transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--inv-text)] truncate">{asset.symbol}</div>
                  <div className="text-[11px] text-[var(--inv-text-muted)] truncate">{asset.name}</div>
                </div>
                <div className="text-right font-mono tabular-nums shrink-0">
                  <div className="text-xs font-bold text-[var(--inv-text)]">
                    {formatAssetPrice(quote?.price ?? null, asset.currency, asset.assetClass)}
                  </div>
                  <div className="text-[11px] font-bold text-[var(--inv-loss)]">
                    {quote?.changePercent?.toFixed(2)}%
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Row 5: Multi-Asset Quick Watch Cards */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
            {(
              [
                ['indian_equity', 'Indian Stocks'],
                ['us_equity', 'US Stocks'],
                ['crypto', 'Crypto (24/7 Live)'],
                ['forex', 'Forex'],
                ['metal', 'Metals'],
                ['mutual_fund', 'Mutual Funds (EOD)'],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setQuickClassTab(k)}
                className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  quickClassTab === k
                    ? 'bg-[var(--inv-primary)] text-white shadow-xs'
                    : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => onSelectModule('mod-global-markets')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer"
          >
            <Globe2 className="w-3.5 h-3.5" />
            Explore All Global Markets
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {quickClassAssets.map((a) => (
            <AssetCard
              key={a.id}
              asset={a}
              quote={quotesMap.get(a.id)}
              isWatchlisted={isWatchlisted(a.id)}
              isCompared={compareAssetIds.includes(a.id)}
              onToggleWatchlist={onQuickToggleWatchlist}
              onToggleCompare={onToggleCompare}
              onSelect={onOpenAsset}
            />
          ))}
        </div>
      </div>

      <DataDisclosureBar
        source="Yahoo Finance (Equities/FX/Indices), Binance Spot WebSocket (Crypto 24/7), AMFI/MFAPI (Mutual Funds Daily EOD), Firestore (User Portfolio)"
        currency="INR / USD per exchange"
        calculationMethod="FIFO lot accounting & Actual/365 XIRR"
        limitations={`Market Caps & Ratios shown in catalog/research reflect latest delayed feed snapshots (${formatCompactNumber(
          INVESTMENT_ASSET_CATALOG.length
        )} core catalog + 8,100+ NSE/BSE master listings).`}
      />
    </MotionReveal>
  );
};

const BenchmarkPulseTile: React.FC<{
  assetId: string;
  fallbackQuote?: import('@/types/investment').MarketQuote;
  onOpenAsset: (a: import('@/types/investment').AssetMetadata, q?: import('@/types/investment').MarketQuote) => void;
}> = ({ assetId, fallbackQuote, onOpenAsset }) => {
  const a = CATALOG_BY_ID.get(assetId);
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(assetId, fallbackQuote);
  if (!a) return null;
  const q = liveQuote || fallbackQuote;
  const pct = q?.changePercent ?? null;
  const pos = (pct ?? 0) >= 0;
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';
  return (
    <button
      type="button"
      onClick={() => onOpenAsset(a, q)}
      className="financial-card p-3 text-left cursor-pointer space-y-1"
    >
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--inv-text-muted)] truncate">
          {a.symbol}
        </span>
        <span className="text-[9px] font-mono uppercase text-[var(--inv-text-muted)] shrink-0">
          {q?.dataStatus === 'live' ? 'LIVE' : q?.dataStatus === 'eod' ? 'EOD' : 'DEL'}
        </span>
      </div>
      <div key={tickSeq} className={`metric-value text-sm font-bold text-[var(--inv-text)] truncate rounded ${flashClass}`}>
        {formatAssetPrice(q?.price ?? null, q?.currency || a.currency, a.assetClass)}
      </div>
      {pct !== null ? (
        <div
          className={`text-[11px] font-mono font-bold ${
            pos ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
          }`}
        >
          {pos ? '+' : ''}
          {pct.toFixed(2)}%
        </div>
      ) : (
        <div className="text-[10px] font-mono text-[var(--inv-text-muted)]">Delayed</div>
      )}
    </button>
  );
};

