import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bell,
  Bot,
  ChevronRight,
  Compass,
  Download,
  Send,
} from 'lucide-react';
import { CATALOG_BY_ID } from '@/config/investmentCatalog';
import { useLiveQuote } from '@/investment/hooks/useLiveQuoteStream';
import {
  PortfolioAnalyticsComputed,
  PortfolioHoldingComputed,
} from '@/lib/investmentCalculators';
import {
  formatAssetPrice,
  formatCurrencyWhole,
  formatRelativeAge,
} from '@/lib/investmentFormat';
import {
  PortfolioHistoryPoint,
  PortfolioHistoryRange,
} from '@/lib/investmentPortfolioHistory';
import {
  AssetMetadata,
  HistoricalBar,
  InvestmentAlertEvent,
  InvestmentRecentlyViewed,
  InvestmentTransaction,
  MarketQuote,
} from '@/types/investment';
import { AssetLogo } from '@/components/investment/AssetLogo';
import { InvestmentGlobalSearch } from '@/components/investment/InvestmentGlobalSearch';
import { UserAvatar } from '@/components/UserAvatar';
import { MicroSparkline } from './MicroSparkline';
import { PortfolioValueCard } from './PortfolioValueCard';
import { InvestmentWalletTab } from './InvestmentBottomNav';

interface InvestmentWalletHomeProps {
  avatarUrl?: string | null;
  displayName: string;
  portfolioName: string;
  portfolioCurrency: 'INR' | 'USD';
  demoMode: boolean;
  portfolioAnalytics: PortfolioAnalyticsComputed;
  transactions: InvestmentTransaction[];
  historyPoints: PortfolioHistoryPoint[];
  loadingHistory: boolean;
  historyRange: PortfolioHistoryRange;
  onSelectHistoryRange: (r: PortfolioHistoryRange) => void;
  assetSparklines: Record<string, HistoricalBar[]>;
  quotesMap: Map<string, MarketQuote>;
  lastUpdatedAt: number | null;
  alertEvents: InvestmentAlertEvent[];
  recentlyViewed: InvestmentRecentlyViewed[];
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  onOpenAiAdvisor: () => void;
  onQuickAction: (action: 'buy' | 'sell' | 'send' | 'receive') => void;
  onSelectTab: (tab: InvestmentWalletTab) => void;
  onOpenWatchlistAlertsModule: () => void;
}

const EXPLORE_PREVIEW_IDS = [
  'idx-nifty50',
  'cr-btc',
  'cr-eth',
  'in-reliance',
  'us-aapl',
  'met-gold',
];

export const InvestmentWalletHome: React.FC<InvestmentWalletHomeProps> = ({
  avatarUrl,
  displayName,
  portfolioName,
  portfolioCurrency,
  demoMode,
  portfolioAnalytics,
  transactions,
  historyPoints,
  loadingHistory,
  historyRange,
  onSelectHistoryRange,
  assetSparklines,
  quotesMap,
  lastUpdatedAt,
  alertEvents,
  recentlyViewed,
  onOpenAsset,
  onOpenAiAdvisor,
  onQuickAction,
  onSelectTab,
  onOpenWatchlistAlertsModule,
}) => {
  const [showAlerts, setShowAlerts] = useState(false);

  const exploreAssets = useMemo(
    () =>
      EXPLORE_PREVIEW_IDS.map((id) => CATALOG_BY_ID.get(id)).filter(
        (a): a is AssetMetadata => Boolean(a)
      ),
    []
  );

  return (
    <div className="space-y-5">
      {/* A. Personalized Welcome Header (clears global mobile #navToggle on <1024px) */}
      <header className="space-y-3">
        <div className="flex items-center justify-between gap-3 pl-12 lg:pl-0">
          <div className="flex items-center gap-3 min-w-0">
            <UserAvatar avatarUrl={avatarUrl} size="md" className="border-[var(--inv-border)]" />
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-[var(--inv-text-muted)] leading-tight">
                Welcome back!
              </p>
              <h1 className="text-base sm:text-lg font-extrabold text-[var(--inv-text)] tracking-tight truncate">
                {displayName}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 relative">
            {/* Existing AI Investment Advisor Quick Button beside Bell */}
            <button
              type="button"
              onClick={onOpenAiAdvisor}
              aria-label="Open AI Investment Advisor"
              title="AI Investment Advisor"
              className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] hover:brightness-95 transition-all cursor-pointer text-xs font-bold"
            >
              <Bot className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">AI Advisor</span>
            </button>

            {/* Notification Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowAlerts((v) => !v)}
                aria-label="Investment alert notifications"
                className="relative w-[42px] h-[42px] rounded-2xl border border-[var(--investment-glass-border)] bg-[var(--investment-glass-background)] backdrop-blur-xl text-[var(--inv-text)] hover:border-[var(--accent-border)] flex items-center justify-center transition-colors cursor-pointer shadow-2xs"
              >
                <Bell className="w-4 h-4" />
                {alertEvents.length > 0 && (
                  <span className="absolute top-2 right-2.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-[var(--app-background)]" />
                )}
              </button>

              {showAlerts && (
                <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-[var(--investment-glass-border)] bg-[var(--investment-glass-background-strong)] backdrop-blur-2xl shadow-2xl p-3.5 z-50 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-bold text-[var(--inv-text)] border-b border-[var(--inv-border-subtle)] pb-2">
                    <span>Alert Notifications ({alertEvents.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        setShowAlerts(false);
                        onOpenWatchlistAlertsModule();
                      }}
                      className="text-[11px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Manage Rules
                    </button>
                  </div>
                  {alertEvents.length === 0 ? (
                    <div className="text-xs text-[var(--inv-text-muted)] py-4 text-center">
                      No triggered price alerts yet.
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {alertEvents.slice(0, 8).map((ev) => (
                        <div
                          key={ev.id}
                          className="p-2.5 rounded-xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] text-[11px]"
                        >
                          <div className="font-bold text-[var(--inv-text)]">{ev.symbol}</div>
                          <div className="text-[var(--inv-text-secondary)]">{ev.message}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Universal Multi-Asset Glass Search (Full-width mobile, balanced max width desktop) */}
        <div className="w-full lg:max-w-2xl">
          <InvestmentGlobalSearch />
        </div>
      </header>

      {/* Main Responsive Asymmetric Layout: 2-Column Desktop / Stacked Mobile */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Main Wallet Column */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-5 min-w-0">
          {/* B. Portfolio Value Card */}
          <PortfolioValueCard
            portfolioName={portfolioName}
            currency={portfolioCurrency}
            demoMode={demoMode}
            portfolioAnalytics={portfolioAnalytics}
            hasTransactions={transactions.length > 0}
            historyPoints={historyPoints}
            loadingHistory={loadingHistory}
            range={historyRange}
            onSelectRange={onSelectHistoryRange}
            lastUpdatedAt={lastUpdatedAt}
            onAddFirstInvestment={() => onQuickAction('buy')}
          />

          {/* C. Quick Action Buttons — 4 compact frosted glass cards on 1 row */}
          <section aria-label="Quick Portfolio Actions" className="grid grid-cols-4 gap-2.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onQuickAction('buy')}
              className="flex flex-col items-center justify-center gap-1.5 min-h-[72px] rounded-2xl border border-[var(--accent-border)] bg-[var(--accent-soft)] backdrop-blur-lg text-[var(--inv-text)] hover:brightness-95 transition-all cursor-pointer p-2 shadow-2xs"
            >
              <span className="w-8 h-8 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] flex items-center justify-center shadow-xs">
                <ArrowDownLeft className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold">Buy</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickAction('sell')}
              className="investment-glass-card investment-glass-card--interactive flex flex-col items-center justify-center gap-1.5 min-h-[72px] !rounded-2xl text-[var(--inv-text)] hover:bg-[var(--inv-hover)] transition-all cursor-pointer p-2"
            >
              <span className="w-8 h-8 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] text-[var(--inv-text)] flex items-center justify-center">
                <ArrowUpRight className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold">Sell</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickAction('send')}
              className="investment-glass-card investment-glass-card--interactive flex flex-col items-center justify-center gap-1.5 min-h-[72px] !rounded-2xl text-[var(--inv-text)] hover:bg-[var(--inv-hover)] transition-all cursor-pointer p-2"
            >
              <span className="w-8 h-8 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] text-[var(--inv-text)] flex items-center justify-center">
                <Send className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold">Send</span>
            </button>

            <button
              type="button"
              onClick={() => onQuickAction('receive')}
              className="investment-glass-card investment-glass-card--interactive flex flex-col items-center justify-center gap-1.5 min-h-[72px] !rounded-2xl text-[var(--inv-text)] hover:bg-[var(--inv-hover)] transition-all cursor-pointer p-2"
            >
              <span className="w-8 h-8 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] text-[var(--inv-text)] flex items-center justify-center">
                <Download className="w-4 h-4" />
              </span>
              <span className="text-xs font-semibold">Receive</span>
            </button>
          </section>

          {/* D. Your Assets */}
          <section className="investment-glass-card p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
                  Your Assets
                </h2>
                {portfolioAnalytics.holdings.length > 0 && (
                  <span className="text-xs font-mono text-[var(--inv-text-muted)]">
                    · {portfolioAnalytics.holdings.length}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('portfolio')}
                className="text-xs font-bold text-[var(--accent)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                See All <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {portfolioAnalytics.holdings.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)]/60 p-6 text-center space-y-3">
                <div className="text-sm font-bold text-[var(--inv-text)]">No investments yet</div>
                <p className="text-xs text-[var(--inv-text-secondary)] max-w-sm mx-auto">
                  Start exploring stocks, ETFs, crypto, forex, metals, or mutual funds, or record your existing positions.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onSelectTab('explore')}
                    className="inv-btn-primary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    Explore Investments
                  </button>
                  <button
                    type="button"
                    onClick={() => onQuickAction('buy')}
                    className="inv-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    Record Position
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[var(--inv-border-subtle)]">
                {portfolioAnalytics.holdings.slice(0, 6).map((holding) => (
                  <HoldingWalletRow
                    key={holding.assetId}
                    holding={holding}
                    portfolioCurrency={portfolioCurrency}
                    fallbackQuote={quotesMap.get(holding.assetId)}
                    sparkBars={assetSparklines[holding.assetId]}
                    onOpen={() => {
                      const meta = CATALOG_BY_ID.get(holding.assetId) || {
                        id: holding.assetId,
                        symbol: holding.symbol,
                        providerSymbol: holding.symbol,
                        name: holding.name,
                        assetClass: (holding.assetClass as any) || 'indian_equity',
                        exchange: holding.exchange,
                        currency: holding.currency,
                      };
                      onOpenAsset(meta, quotesMap.get(holding.assetId));
                    }}
                  />
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right Side Rail: Explore Preview + Recently Viewed */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-5 min-w-0">
          {/* E. Explore Preview */}
          <section className="investment-glass-card p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
                  Explore
                </h2>
                <p className="text-[11px] text-[var(--inv-text-muted)]">
                  Live markets &amp; trending instruments
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTab('explore')}
                className="text-xs font-bold text-[var(--accent)] hover:underline inline-flex items-center gap-0.5 cursor-pointer shrink-0"
              >
                See All <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="divide-y divide-[var(--inv-border-subtle)]">
              {exploreAssets.map((asset) => (
                <ExploreLiveRow
                  key={asset.id}
                  asset={asset}
                  fallbackQuote={quotesMap.get(asset.id)}
                  onOpenAsset={onOpenAsset}
                />
              ))}
            </div>
          </section>

          {/* Recently Viewed (Synced per UID) */}
          {recentlyViewed.length > 0 && (
            <section className="investment-glass-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-extrabold text-[var(--inv-text)] tracking-tight">
                  Recently Viewed
                </h2>
                <button
                  type="button"
                  onClick={() => onSelectTab('watchlist')}
                  className="text-xs font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                >
                  Watchlist
                </button>
              </div>
              <div className="space-y-2">
                {recentlyViewed.slice(0, 4).map((item) => {
                  const q = quotesMap.get(item.assetId);
                  const meta = CATALOG_BY_ID.get(item.assetId) || {
                    id: item.assetId,
                    symbol: item.symbol,
                    providerSymbol: item.symbol,
                    name: item.name,
                    assetClass: item.assetClass,
                    exchange: item.assetClass === 'us_equity' ? 'NASDAQ' : 'NSE',
                    currency: item.assetClass === 'us_equity' || item.assetClass === 'crypto' ? 'USD' : 'INR',
                  };
                  const pct = q?.changePercent ?? null;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenAsset(meta, q)}
                      className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/60 hover:border-[var(--accent-border)] transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AssetLogo
                          assetId={item.assetId}
                          symbol={item.symbol}
                          name={item.name}
                          assetClass={item.assetClass}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[var(--inv-text)] truncate">
                            {item.symbol}
                          </div>
                          <div className="text-[11px] text-[var(--inv-text-muted)] truncate">
                            {item.name}
                          </div>
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums shrink-0">
                        <div className="text-xs font-bold text-[var(--inv-text)]">
                          {formatAssetPrice(q?.price ?? null, q?.currency || meta.currency, item.assetClass)}
                        </div>
                        {pct !== null && (
                          <div
                            className={`text-[10px] font-bold ${
                              pct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
                            }`}
                          >
                            {pct >= 0 ? '+' : ''}
                            {pct.toFixed(2)}%
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};

const HoldingWalletRow: React.FC<{
  holding: PortfolioHoldingComputed;
  portfolioCurrency: 'INR' | 'USD';
  fallbackQuote?: MarketQuote;
  sparkBars?: HistoricalBar[];
  onOpen: () => void;
}> = ({ holding, portfolioCurrency, fallbackQuote, sparkBars, onOpen }) => {
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(holding.assetId, fallbackQuote);
  const q = liveQuote || fallbackQuote;
  const cmp = q?.price ?? holding.currentPrice ?? holding.avgCost;
  const liveMarketVal = holding.quantity * cmp;
  const livePnl = liveMarketVal - holding.investedCost;
  const livePnlPct = holding.investedCost > 0 ? (livePnl / holding.investedCost) * 100 : 0;
  const isGain = livePnl >= 0;
  const dayPct = q?.changePercent ?? holding.dayChangePct;
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full py-3 px-1.5 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--inv-hover)] rounded-xl transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-3 min-w-0">
        <AssetLogo
          assetId={holding.assetId}
          symbol={holding.symbol}
          name={holding.name}
          assetClass={(holding.assetClass as any) || 'indian_equity'}
          size="md"
        />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs sm:text-sm font-bold text-[var(--inv-text)] truncate">
              {holding.symbol}
            </span>
            {dayPct !== null && (
              <span
                className={`text-[10px] font-mono font-semibold ${
                  dayPct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
                }`}
              >
                {dayPct >= 0 ? '+' : ''}
                {dayPct.toFixed(1)}%
              </span>
            )}
          </div>
          <div className="text-[11px] font-mono text-[var(--inv-text-muted)] truncate">
            {holding.quantity.toLocaleString('en-US', { maximumFractionDigits: 4 })} · Avg{' '}
            {formatAssetPrice(holding.avgCost, holding.currency, holding.assetClass as any)}
          </div>
        </div>
      </div>

      <div className="hidden sm:flex items-center justify-center px-2">
        <MicroSparkline bars={sparkBars} positiveHint={isGain} />
      </div>

      <div key={tickSeq} className={`text-right font-mono tabular-nums shrink-0 rounded px-1 ${flashClass}`}>
        <div className="text-xs sm:text-sm font-extrabold text-[var(--inv-text)]">
          {formatCurrencyWhole(liveMarketVal, portfolioCurrency)}
        </div>
        <div
          className={`text-[11px] font-bold ${
            isGain ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
          }`}
        >
          {isGain ? '+' : ''}
          {formatCurrencyWhole(livePnl, portfolioCurrency)} ({isGain ? '+' : ''}
          {livePnlPct.toFixed(1)}%)
        </div>
      </div>
    </button>
  );
};

const ExploreLiveRow: React.FC<{
  asset: AssetMetadata;
  fallbackQuote?: MarketQuote;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
}> = ({ asset, fallbackQuote, onOpenAsset }) => {
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(asset.id, fallbackQuote);
  const q = liveQuote || fallbackQuote;
  const pct = q?.changePercent ?? null;
  const isUp = (pct ?? 0) >= 0;
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';

  return (
    <button
      type="button"
      onClick={() => onOpenAsset(asset, q)}
      className="w-full py-2.5 px-1.5 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--inv-hover)] rounded-xl transition-colors cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AssetLogo
          assetId={asset.id}
          symbol={asset.symbol}
          name={asset.name}
          assetClass={asset.assetClass}
          size="sm"
        />
        <div className="min-w-0">
          <div className="text-xs font-bold text-[var(--inv-text)] truncate">{asset.name}</div>
          <div className="text-[11px] font-mono text-[var(--inv-text-muted)] truncate">
            {asset.symbol} · {asset.exchange}
            {q?.timestamp ? ` · ${formatRelativeAge(q.timestamp)}` : ''}
          </div>
        </div>
      </div>

      <div key={tickSeq} className={`text-right font-mono tabular-nums shrink-0 rounded px-1 ${flashClass}`}>
        <div className="text-xs font-bold text-[var(--inv-text)]">
          {formatAssetPrice(q?.price ?? null, q?.currency || asset.currency, asset.assetClass)}
        </div>
        <div
          className={`text-[11px] font-bold ${
            pct === null
              ? 'text-[var(--inv-text-muted)]'
              : isUp
                ? 'text-[var(--inv-gain)]'
                : 'text-[var(--inv-loss)]'
          }`}
        >
          {pct === null ? 'Unavailable' : `${isUp ? '+' : ''}${pct.toFixed(2)}%`}
        </div>
      </div>
    </button>
  );
};
