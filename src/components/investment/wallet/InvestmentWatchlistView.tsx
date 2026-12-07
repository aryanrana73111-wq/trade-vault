import React, { useMemo, useState } from 'react';
import {
  Bell,
  Bookmark,
  ChevronRight,
  Clock,
  Plus,
  Radar,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { useLiveQuote } from '@/investment/hooks/useLiveQuoteStream';
import { formatAssetPrice, formatRelativeAge } from '@/lib/investmentFormat';
import {
  AssetMetadata,
  InvestmentAlertEvent,
  InvestmentAlertRule,
  InvestmentModuleId,
  InvestmentRecentlyViewed,
  InvestmentWatchlist,
  MarketQuote,
} from '@/types/investment';
import { AssetLogo } from '@/components/investment/AssetLogo';
import { InvestmentGlobalSearch } from '@/components/investment/InvestmentGlobalSearch';

interface InvestmentWatchlistViewProps {
  watchlists: InvestmentWatchlist[];
  alertRules: InvestmentAlertRule[];
  alertEvents: InvestmentAlertEvent[];
  recentlyViewed: InvestmentRecentlyViewed[];
  quotesMap: Map<string, MarketQuote>;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  onCreateWatchlist: (name: string) => Promise<void>;
  onUpdateWatchlistAssets: (watchlistId: string, assetIds: string[]) => Promise<void>;
  onToggleAlertRule: (ruleId: string, active: boolean) => Promise<void>;
  onDeleteAlertRule: (ruleId: string) => Promise<void>;
  onEvaluateAlerts: () => Promise<number>;
  onClearRecentlyViewed: () => Promise<void>;
  onSelectModule: (modId: InvestmentModuleId) => void;
}

export const InvestmentWatchlistView: React.FC<InvestmentWatchlistViewProps> = ({
  watchlists,
  alertRules,
  alertEvents,
  recentlyViewed,
  quotesMap,
  onOpenAsset,
  onCreateWatchlist,
  onUpdateWatchlistAssets,
  onToggleAlertRule,
  onDeleteAlertRule,
  onEvaluateAlerts,
  onClearRecentlyViewed,
  onSelectModule,
}) => {
  const [selectedWlId, setSelectedWlId] = useState<string>('');
  const [newListName, setNewListName] = useState('');
  const [addAssetId, setAddAssetId] = useState('in-reliance');
  const [evaluating, setEvaluating] = useState(false);
  const [evalNotice, setEvalNotice] = useState<string | null>(null);

  const activeWatchlist = useMemo(
    () => watchlists.find((w) => w.id === selectedWlId) || watchlists[0] || null,
    [watchlists, selectedWlId]
  );

  const trackedAssets = useMemo(() => {
    if (!activeWatchlist) return [];
    return activeWatchlist.assetIds
      .map((id) => CATALOG_BY_ID.get(id))
      .filter((a): a is AssetMetadata => Boolean(a));
  }, [activeWatchlist]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newListName.trim();
    if (!trimmed) return;
    await onCreateWatchlist(trimmed);
    setNewListName('');
  };

  const handleAddAsset = async () => {
    if (!addAssetId) return;
    if (!activeWatchlist) {
      await onCreateWatchlist('Core Watchlist');
      return;
    }
    if (activeWatchlist.assetIds.includes(addAssetId)) return;
    await onUpdateWatchlistAssets(activeWatchlist.id, [...activeWatchlist.assetIds, addAssetId]);
  };

  const handleRemoveAsset = async (assetId: string) => {
    if (!activeWatchlist) return;
    await onUpdateWatchlistAssets(
      activeWatchlist.id,
      activeWatchlist.assetIds.filter((id) => id !== assetId)
    );
  };

  const handleRunAlertCheck = async () => {
    setEvaluating(true);
    setEvalNotice(null);
    try {
      const count = await onEvaluateAlerts();
      setEvalNotice(
        count > 0
          ? `${count} alert threshold${count > 1 ? 's' : ''} triggered from live quotes.`
          : 'All active alert rules checked — none crossed threshold.'
      );
    } finally {
      setEvaluating(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="space-y-3">
        <div className="pl-12 lg:pl-0 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-extrabold text-[var(--inv-text)] tracking-tight">
              Watchlist &amp; Price Alerts
            </h1>
            <p className="text-xs text-[var(--inv-text-secondary)]">
              Synced multi-asset watchlists, threshold alerts, and recently viewed securities.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectModule('mod-fair-value-alerts')}
              className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer"
            >
              <Radar className="w-3.5 h-3.5 text-[var(--accent)]" />
              Fair Value Alerts
            </button>
            <button
              type="button"
              onClick={() => onSelectModule('mod-watchlist-alerts')}
              className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer"
            >
              Full Console <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
        <div className="w-full lg:max-w-2xl">
          <InvestmentGlobalSearch />
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Tracked Watchlist Column */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          <section className="investment-glass-card p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
                {watchlists.map((wl) => {
                  const active = activeWatchlist?.id === wl.id;
                  return (
                    <button
                      key={wl.id}
                      type="button"
                      onClick={() => setSelectedWlId(wl.id)}
                      className={`px-3.5 min-h-[36px] rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'bg-[var(--inv-elevated)] border border-[var(--inv-border)] text-[var(--inv-text-secondary)]'
                      }`}
                    >
                      {wl.name} · {wl.assetIds.length}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleCreateList} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  placeholder="New list..."
                  className="w-28 sm:w-36 px-2.5 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                />
                <button
                  type="submit"
                  aria-label="Create watchlist"
                  className="min-h-[34px] px-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add
                </button>
              </form>
            </div>

            {/* Quick Add Asset Row */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
              <select
                aria-label="Select asset to add to watchlist"
                value={addAssetId}
                onChange={(e) => setAddAssetId(e.target.value)}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-semibold text-[var(--inv-text)]"
              >
                {INVESTMENT_ASSET_CATALOG.slice(0, 80).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} — {a.name} ({a.exchange})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleAddAsset}
                className="inv-btn-primary px-4 min-h-[38px] rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Bookmark className="w-3.5 h-3.5" />
                Track Asset
              </button>
            </div>

            {/* Watchlist Rows */}
            {!activeWatchlist || trackedAssets.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)]/55 p-6 text-center space-y-2">
                <div className="text-sm font-bold text-[var(--inv-text)]">No watched assets yet</div>
                <p className="text-xs text-[var(--inv-text-secondary)]">
                  Track any stock, index, crypto, currency pair, or mutual fund above or from any Asset Detail page.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[var(--inv-border-subtle)]">
                {trackedAssets.map((asset) => (
                  <WatchlistAssetRow
                    key={asset.id}
                    asset={asset}
                    fallbackQuote={quotesMap.get(asset.id)}
                    onOpen={() => onOpenAsset(asset, quotesMap.get(asset.id))}
                    onRemove={() => handleRemoveAsset(asset.id)}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Recently Viewed */}
          {recentlyViewed.length > 0 && (
            <section className="investment-glass-card p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-extrabold text-[var(--inv-text)]">Recently Viewed</h2>
                </div>
                <button
                  type="button"
                  onClick={onClearRecentlyViewed}
                  className="text-xs font-semibold text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                >
                  Clear History
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {recentlyViewed.slice(0, 6).map((item) => {
                  const meta = CATALOG_BY_ID.get(item.assetId) || {
                    id: item.assetId,
                    symbol: item.symbol,
                    providerSymbol: item.symbol,
                    name: item.name,
                    assetClass: item.assetClass,
                    exchange: item.assetClass === 'us_equity' ? 'NASDAQ' : 'NSE',
                    currency: item.assetClass === 'us_equity' || item.assetClass === 'crypto' ? 'USD' : 'INR',
                  };
                  const q = quotesMap.get(item.assetId);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenAsset(meta, q)}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/60 hover:border-[var(--accent-border)] text-left cursor-pointer"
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
                            {formatRelativeAge(item.viewedAt)}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-[var(--inv-text)] shrink-0">
                        {formatAssetPrice(q?.price ?? null, q?.currency || meta.currency, item.assetClass)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Price Alerts Column */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <section className="investment-glass-card p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-[var(--accent)]" />
                <h2 className="text-sm font-extrabold text-[var(--inv-text)]">
                  Price Alert Rules · {alertRules.length}
                </h2>
              </div>
              <button
                type="button"
                disabled={evaluating}
                onClick={handleRunAlertCheck}
                className="inv-btn-secondary inline-flex items-center gap-1 px-2.5 min-h-[32px] rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3 h-3 ${evaluating ? 'animate-spin' : ''}`} />
                Evaluate
              </button>
            </div>

            {evalNotice && (
              <div className="p-2.5 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-xs text-[var(--accent)] font-medium">
                {evalNotice}
              </div>
            )}

            {alertRules.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)]/55 p-5 text-center space-y-2">
                <p className="text-xs text-[var(--inv-text-secondary)]">
                  No price alert rules set. Open any asset and tap Alert, or configure rules in the full Alert Console.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectModule('mod-watchlist-alerts')}
                  className="inv-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Create Price Alert Rule
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {alertRules.map((rule) => (
                  <div
                    key={rule.id}
                    className="p-3 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/65 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--inv-text)] truncate">
                        {rule.symbol} · {rule.conditionType.replace(/_/g, ' ')}
                      </div>
                      <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                        Target {rule.thresholdValue} · Triggered {rule.triggeredCount || 0}x
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleAlertRule(rule.id, !rule.active)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          rule.active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                            : 'bg-[var(--inv-panel)] text-[var(--inv-text-muted)] border border-[var(--inv-border)]'
                        }`}
                      >
                        {rule.active ? 'Active' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlertRule(rule.id)}
                        aria-label={`Delete alert for ${rule.symbol}`}
                        className="p-1.5 rounded-lg text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {alertEvents.length > 0 && (
              <div className="pt-2 border-t border-[var(--inv-border-subtle)] space-y-2">
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--inv-text-muted)]">
                  Recent Triggers
                </div>
                {alertEvents.slice(0, 5).map((ev) => (
                  <div
                    key={ev.id}
                    className="p-2.5 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] text-xs"
                  >
                    <div className="font-bold text-[var(--inv-text)]">{ev.symbol}</div>
                    <div className="text-[11px] text-[var(--inv-text-secondary)]">{ev.message}</div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

const WatchlistAssetRow: React.FC<{
  asset: AssetMetadata;
  fallbackQuote?: MarketQuote;
  onOpen: () => void;
  onRemove: () => void;
}> = ({ asset, fallbackQuote, onOpen, onRemove }) => {
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(asset.id, fallbackQuote);
  const q = liveQuote || fallbackQuote;
  const pct = q?.changePercent ?? null;
  const isUp = (pct ?? 0) >= 0;
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';

  return (
    <div className="py-2.5 flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onOpen}
        className="flex-1 min-w-0 flex items-center justify-between gap-2.5 text-left hover:bg-[var(--inv-hover)] p-1.5 rounded-xl transition-colors cursor-pointer"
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
            <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)] truncate">
              {asset.symbol}
            </div>
            <div className="text-[11px] text-[var(--inv-text-muted)] truncate">
              {asset.name} · {asset.exchange}
            </div>
          </div>
        </div>

        <div key={tickSeq} className={`text-right font-mono tabular-nums shrink-0 rounded px-1 ${flashClass}`}>
          <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)]">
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

      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${asset.symbol} from watchlist`}
        className="p-2 rounded-xl text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] hover:bg-[var(--inv-loss-soft)] transition-colors cursor-pointer shrink-0"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
