import React, { memo } from 'react';
import { Star, ArrowUpRight, ArrowDownRight, Scale } from 'lucide-react';
import { AssetMetadata, MarketQuote } from '@/types/investment';
import { AssetLogo } from './AssetLogo';
import {
  formatAssetPrice,
  formatCompactNumber,
  formatShortTimestamp,
  getFreshnessMeta,
} from '@/lib/investmentFormat';
import { useLiveQuote } from '@/investment/hooks/useLiveQuoteStream';

interface AssetCardProps {
  asset: AssetMetadata;
  quote?: MarketQuote;
  isWatchlisted?: boolean;
  isCompared?: boolean;
  onToggleWatchlist?: (assetId: string) => void;
  onToggleCompare?: (assetId: string) => void;
  onSelect: (asset: AssetMetadata, quote?: MarketQuote) => void;
  compact?: boolean;
}

function formatTickClock(ts: string | null | undefined, isLive: boolean): string {
  if (!ts) return 'Unavailable';
  if (/^\d{2}-\d{2}-\d{4}$/.test(ts)) return `NAV ${ts}`;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  if (isLive) {
    return d.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  }
  return formatShortTimestamp(ts);
}

export const AssetCard: React.FC<AssetCardProps> = memo(
  ({
    asset,
    quote: propQuote,
    isWatchlisted = false,
    isCompared = false,
    onToggleWatchlist,
    onToggleCompare,
    onSelect,
    compact = false,
  }) => {
    // Fine-grained live quote selector: only this card re-renders when its own instrument ticks
    const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(asset.id, propQuote);
    const quote = liveQuote || propQuote;

    const price = quote?.price ?? null;
    const change = quote?.change ?? null;
    const changePct = quote?.changePercent ?? null;
    const status = quote?.dataStatus ?? 'unavailable';
    const freshness = getFreshnessMeta(status, quote?.delayMinutes);

    const isPositive = changePct !== null && changePct > 0;
    const isNegative = changePct !== null && changePct < 0;
    const isLive = status === 'live';

    const flashClass =
      tickDirection === 'up'
        ? 'price-flash-up tick-up'
        : tickDirection === 'down'
          ? 'price-flash-down tick-down'
          : '';

    const metaParts: string[] = [asset.exchange];
    if (asset.assetClass === 'mutual_fund') {
      if (asset.planType) metaParts.push(`${asset.planType} ${asset.optionType || 'Growth'}`);
      if (asset.schemeCategory) metaParts.push(asset.schemeCategory);
    } else if (asset.sector) {
      metaParts.push(asset.sector);
    }
    if (
      asset.marketCapTier &&
      !['Index', 'Crypto', 'Forex', 'Mutual Fund'].includes(asset.marketCapTier)
    ) {
      metaParts.push(asset.marketCapTier);
    }

    const changeBasisLabel =
      quote?.changeBasis === '24h' || asset.assetClass === 'crypto'
        ? '24h'
        : asset.assetClass === 'mutual_fund'
          ? 'NAV'
          : '1D';

    return (
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(asset, quote)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(asset, quote);
          }
        }}
        className={`tv-premium-card tv-premium-card--interactive ${
          isLive ? 'tv-premium-card--accent' : 'tv-premium-card--neutral'
        } group focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)]`}
      >
        <div
          className={`tv-premium-card__content flex flex-col justify-between h-full ${
            compact ? 'p-3.5 gap-2.5' : 'p-4 gap-3'
          }`}
        >
          {/* Top Row: Verified Logo + Identity + Watchlist/Compare */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <AssetLogo
                assetId={asset.id}
                symbol={asset.symbol}
                name={asset.name}
                assetClass={asset.assetClass}
                providerLogoUrl={quote?.logoUrl || asset.logoUrl}
                providerLogoSource={asset.logoSource}
                size={compact ? 'sm' : 'md'}
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-sm text-slate-900 dark:text-white tracking-tight truncate">
                    {asset.symbol}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-[9px] font-bold font-mono uppercase tracking-wider shrink-0 ${
                      status === 'live'
                        ? 'text-teal-600 dark:text-teal-400'
                        : status === 'delayed' || status === 'eod'
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                    title={`${freshness.description}${quote?.provider ? ` · ${quote.provider}` : ''}`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        status === 'live'
                          ? 'bg-teal-500'
                          : status === 'delayed' || status === 'eod'
                            ? 'bg-amber-500'
                            : 'bg-slate-400'
                      }`}
                    />
                    {freshness.label}
                  </span>
                </div>
                <p
                  className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5"
                  title={asset.name}
                >
                  {asset.name}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
              {onToggleCompare && (
                <button
                  type="button"
                  onClick={() => onToggleCompare(asset.id)}
                  className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    isCompared
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-[var(--accent)]'
                      : 'border-transparent text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10'
                  }`}
                  title={isCompared ? 'Remove from comparison' : 'Add to multi-asset comparison'}
                  aria-label={`Compare ${asset.symbol}`}
                >
                  <Scale className="w-3.5 h-3.5" />
                </button>
              )}
              {onToggleWatchlist && (
                <button
                  type="button"
                  onClick={() => onToggleWatchlist(asset.id)}
                  className={`p-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                    isWatchlisted
                      ? 'bg-amber-500/15 text-amber-500 border-amber-500/30'
                      : 'border-transparent text-slate-400 hover:text-amber-500 hover:bg-amber-500/10'
                  }`}
                  title={isWatchlisted ? 'Remove from watchlist' : 'Add to watchlist'}
                  aria-label={`Watchlist ${asset.symbol}`}
                >
                  <Star className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-amber-400 text-amber-500' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {/* Price & Change Row (Keyed by tickSeq so CSS flash restarts cleanly on each genuine tick) */}
          <div className="flex items-baseline justify-between gap-2 pt-0.5">
            <div className="min-w-0">
              <div
                key={`p-${tickSeq}`}
                className={`market-price inline-block px-1 -mx-1 font-bold font-mono tabular-nums tracking-tight ${flashClass} ${
                  price === null
                    ? 'text-xs text-slate-400 dark:text-slate-500'
                    : compact
                      ? 'text-base text-slate-900 dark:text-white'
                      : 'text-lg text-slate-900 dark:text-white'
                }`}
              >
                {formatAssetPrice(price, quote?.currency || asset.currency, asset.assetClass)}
              </div>
              {asset.assetClass === 'mutual_fund' && quote?.navDate && (
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  NAV Date: {quote.navDate}
                </div>
              )}
            </div>

            {changePct !== null ? (
              <div
                className={`flex items-center gap-0.5 text-xs font-bold font-mono tabular-nums shrink-0 ${
                  isPositive
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : isNegative
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
                title={`${changeBasisLabel} change`}
              >
                {isPositive ? (
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                ) : isNegative ? (
                  <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                ) : null}
                <span>
                  {isPositive ? '+' : ''}
                  {changePct.toFixed(2)}%
                </span>
                {change !== null && !compact && asset.assetClass !== 'forex' && (
                  <span className="text-[10px] opacity-75 ml-0.5 hidden sm:inline">
                    ({change >= 0 ? '+' : ''}
                    {Math.abs(change) < 1
                      ? change.toFixed(4)
                      : change.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                    )
                  </span>
                )}
              </div>
            ) : (
              <span className="text-[11px] font-mono text-slate-400">—</span>
            )}
          </div>

          {/* Structured Footer Metadata (Zero pills, clean · separators) */}
          <div className="pt-2 border-t border-slate-200/70 dark:border-white/[0.07] flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="truncate">{metaParts.join(' · ')}</span>
            {!compact && asset.assetClass === 'crypto' && quote?.marketCap ? (
              <span className="font-mono tabular-nums shrink-0">
                MCap {formatCompactNumber(quote.marketCap, '$')}
              </span>
            ) : (
              <span
                className="font-mono tabular-nums shrink-0"
                title={quote?.provider ? `Source: ${quote.provider}` : undefined}
              >
                {formatTickClock(quote?.timestamp, isLive)}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }
);

AssetCard.displayName = 'AssetCard';
