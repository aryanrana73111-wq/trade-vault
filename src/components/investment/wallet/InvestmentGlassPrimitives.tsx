import React from 'react';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Radio } from 'lucide-react';
import { AssetLogo } from '@/components/investment/AssetLogo';
import { formatAssetPrice, formatRelativeAge } from '@/lib/investmentFormat';
import { AssetMetadata, MarketQuote, MarketSessionInfo } from '@/types/investment';

/**
 * Multi-layer ambient accent glow synced dynamically to TradeVault's global --accent.
 */
export const InvestmentAmbientGlow: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div aria-hidden="true" className={`investment-ambient-glow ${className}`}>
      <div className="investment-ambient-glow__primary" />
      <div className="investment-ambient-glow__secondary" />
    </div>
  );
};

interface InvestmentGlassCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article';
  interactive?: boolean;
  accentTint?: boolean;
}

/**
 * Reusable translucent frosted glass card aligned to TradeVault light/dark/accent tokens.
 */
export const InvestmentGlassCard: React.FC<InvestmentGlassCardProps> = ({
  as = 'section',
  interactive = false,
  accentTint = false,
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  return (
    <Tag
      className={`investment-glass-card relative overflow-hidden ${
        interactive ? 'investment-glass-card--interactive' : ''
      } ${className}`}
      {...rest}
    >
      {accentTint && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{
            background:
              'radial-gradient(ellipse 85% 90% at 50% -15%, color-mix(in srgb, var(--accent) 22%, transparent), color-mix(in srgb, var(--accent) 6%, transparent) 55%, transparent 80%)',
          }}
        />
      )}
      {children}
    </Tag>
  );
};

export const InvestmentGlassInfoCard: React.FC<{
  label: string;
  value: React.ReactNode;
  className?: string;
}> = ({ label, value, className = '' }) => (
  <div className={`investment-glass-info p-3 ${className}`}>
    <div className="text-[11px] text-[var(--inv-text-muted)]">{label}</div>
    <div className="metric-value text-xs sm:text-sm font-bold text-[var(--inv-text)] mt-0.5 truncate">
      {value}
    </div>
  </div>
);

interface InvestmentGlassBackButtonProps {
  onClick: () => void;
  label?: string;
  ariaLabel?: string;
  className?: string;
}

export const InvestmentGlassBackButton: React.FC<InvestmentGlassBackButtonProps> = ({
  onClick,
  label,
  ariaLabel = 'Go back',
  className = '',
}) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={ariaLabel}
    title={ariaLabel}
    className={`investment-glass-back ${className}`}
  >
    <ArrowLeft className="w-5 h-5 shrink-0" />
    {label && <span className="text-xs font-bold tracking-tight">{label}</span>}
  </button>
);

export const InvestmentAssetBackHeader: React.FC<{
  onBack: () => void;
  className?: string;
}> = ({ onBack, className = '' }) => (
  <header className={`pl-12 lg:pl-0 flex items-center min-h-[48px] ${className}`}>
    <InvestmentGlassBackButton onClick={onBack} ariaLabel="Back to Investment Center" />
  </header>
);

export const InvestmentGlassChartContainer: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/65 backdrop-blur-md p-2 sm:p-3 ${className}`}
  >
    {children}
  </div>
);

interface InvestmentAssetHeaderProps {
  asset: AssetMetadata;
  sector?: string | null;
  currency: string;
  currentPrice: number | null;
  quote?: MarketQuote;
  freshnessLabel: string;
  freshnessTextColor: string;
  currentMarketSession?: MarketSessionInfo;
  providerFallback?: string;
  tickSeq: number;
  flashClass: string;
  tickColorClass: string;
}

export const InvestmentAssetHeader: React.FC<InvestmentAssetHeaderProps> = ({
  asset,
  sector,
  currency,
  currentPrice,
  quote,
  freshnessLabel,
  freshnessTextColor,
  currentMarketSession,
  providerFallback,
  tickSeq,
  flashClass,
  tickColorClass,
}) => {
  const isPositive = (quote?.changePercent ?? 0) >= 0;

  return (
    <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      <div className="flex items-center gap-3.5 min-w-0">
        <AssetLogo
          assetId={asset.id}
          symbol={asset.symbol}
          name={asset.name}
          assetClass={asset.assetClass}
          size="xl"
        />
        <div className="min-w-0 space-y-0.5">
          <h1 className="text-lg sm:text-2xl font-extrabold text-[var(--inv-text)] tracking-tight truncate">
            {asset.name}
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono text-[var(--inv-text-muted)]">
            <span className="font-bold text-[var(--inv-text)]">{asset.symbol}</span>
            <span aria-hidden="true">·</span>
            <span>
              {asset.exchange}
              {asset.board ? ` (${asset.board})` : ''}
            </span>
            {sector && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-sans">{sector}</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div key={tickSeq} className={`sm:text-right rounded-xl px-1 ${flashClass}`}>
        <div
          className={`market-price text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-[var(--inv-text)] tracking-tight ${tickColorClass}`}
        >
          {formatAssetPrice(currentPrice, currency, asset.assetClass)}
        </div>
        <div className="flex flex-wrap sm:justify-end items-center gap-x-2 gap-y-0.5 mt-1 text-xs font-mono tabular-nums">
          {quote?.changePercent !== null && quote?.changePercent !== undefined ? (
            <span
              className={`font-bold inline-flex items-center gap-0.5 ${
                isPositive ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
              }`}
            >
              {isPositive ? (
                <ArrowUpRight className="w-3.5 h-3.5" />
              ) : (
                <ArrowDownLeft className="w-3.5 h-3.5" />
              )}
              {isPositive ? '+' : ''}
              {quote.change !== null ? quote.change.toFixed(2) : ''} ({isPositive ? '+' : ''}
              {quote.changePercent.toFixed(2)}%)
            </span>
          ) : (
            <span className="text-[var(--inv-text-muted)]">Daily delta unavailable</span>
          )}
          <span aria-hidden="true" className="text-[var(--inv-text-muted)]">·</span>
          <span className={`font-bold ${freshnessTextColor} inline-flex items-center gap-1`}>
            {quote?.dataStatus === 'live' && <Radio className="w-3 h-3 animate-pulse" />}
            {freshnessLabel}
          </span>
        </div>
        <div className="text-[11px] font-mono text-[var(--inv-text-muted)] mt-0.5">
          {quote?.provider || providerFallback || 'Market Feed'}
          {currentMarketSession ? ` · ${currentMarketSession.statusText}` : ''}
          {(quote?.providerTimestamp || quote?.timestamp)
            ? ` · Updated ${formatRelativeAge(quote.providerTimestamp ?? quote.timestamp)}`
            : ''}
        </div>
      </div>
    </div>
  );
};
