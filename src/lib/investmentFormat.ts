import { DataFreshnessStatus, InvestmentAssetClass } from '@/types/investment';

/**
 * Formats any asset price or NAV honestly.
 * Never displays fabricated "₹0" or "$0" when price is null/unavailable.
 */
export function formatAssetPrice(
  price: number | null | undefined,
  currency: string = 'USD',
  assetClass?: InvestmentAssetClass
): string {
  if (price === null || price === undefined || !Number.isFinite(price)) {
    return 'Price unavailable';
  }

  const sym =
    currency === 'INR'
      ? '₹'
      : currency === 'EUR'
        ? '€'
        : currency === 'GBP'
          ? '£'
          : currency === 'JPY'
            ? '¥'
            : currency === 'CHF'
              ? 'CHF '
              : currency === 'CAD'
                ? 'C$'
                : currency === 'AUD'
                  ? 'A$'
                  : '$';

  if (assetClass === 'forex') {
    const decimals = currency === 'JPY' || currency === 'INR' ? 3 : 4;
    return `${sym}${price.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })}`;
  }

  if (assetClass === 'mutual_fund') {
    return `${sym}${price.toLocaleString('en-IN', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })}`;
  }

  if (price < 1) {
    return `${sym}${price.toLocaleString('en-US', {
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    })}`;
  }

  if (price < 10) {
    return `${sym}${price.toLocaleString('en-US', {
      minimumFractionDigits: 3,
      maximumFractionDigits: 4,
    })}`;
  }

  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${sym}${price.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatCurrencyWhole(amount: number, currency: 'INR' | 'USD' = 'INR'): string {
  if (!Number.isFinite(amount)) return currency === 'INR' ? '₹0' : '$0';
  const sym = currency === 'INR' ? '₹' : '$';
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return `${sym}${Math.round(amount).toLocaleString(locale)}`;
}

export function formatCompactNumber(
  num: number | null | undefined,
  currencyPrefix: string = ''
): string {
  if (num === null || num === undefined || !Number.isFinite(num)) return '—';
  const abs = Math.abs(num);
  if (abs >= 1e12) return `${currencyPrefix}${(num / 1e12).toFixed(2)}T`;
  if (abs >= 1e9) return `${currencyPrefix}${(num / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${currencyPrefix}${(num / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${currencyPrefix}${(num / 1e3).toFixed(1)}K`;
  return `${currencyPrefix}${num.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function formatShortTimestamp(ts: string | null | undefined): string {
  if (!ts) return 'Unavailable';
  // Handle AMFI DD-MM-YYYY format directly
  if (/^\d{2}-\d{2}-\d{4}$/.test(ts)) {
    return `NAV ${ts}`;
  }
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatRelativeAge(ts: string | number | null | undefined): string {
  if (ts === null || ts === undefined) return 'unavailable';
  if (typeof ts === 'string' && /^\d{2}-\d{2}-\d{4}$/.test(ts)) {
    return `NAV ${ts}`;
  }
  const ms = typeof ts === 'number' ? (ts < 1e12 ? ts * 1000 : ts) : Date.parse(ts);
  if (!Number.isFinite(ms)) return String(ts);
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 5) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return formatShortTimestamp(new Date(ms).toISOString());
}

export function getFreshnessMeta(status: DataFreshnessStatus, delayMinutes?: number) {
  switch (status) {
    case 'live':
      return {
        label: 'LIVE',
        dotClass: 'bg-emerald-500 animate-pulse',
        textColor: 'text-emerald-600 dark:text-emerald-400',
        badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/25',
        description: 'Real-time spot quote stream',
      };
    case 'delayed':
      return {
        label: delayMinutes ? `DELAYED ${delayMinutes}M` : 'DELAYED',
        dotClass: 'bg-amber-500',
        textColor: 'text-amber-600 dark:text-amber-400',
        badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/25',
        description: delayMinutes ? `Exchange quote (${delayMinutes}m delayed)` : 'Delayed exchange feed',
      };
    case 'eod':
      return {
        label: 'EOD NAV',
        dotClass: 'bg-sky-500',
        textColor: 'text-sky-600 dark:text-sky-400',
        badgeClass: 'bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/25',
        description: 'Official End-of-Day published NAV',
      };
    case 'stale':
      return {
        label: 'STALE',
        dotClass: 'bg-orange-500',
        textColor: 'text-orange-600 dark:text-orange-400',
        badgeClass: 'bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/25',
        description: 'Last trading session timestamp is older than normal',
      };
    case 'unavailable':
    default:
      return {
        label: 'UNAVAILABLE',
        dotClass: 'bg-rose-500',
        textColor: 'text-rose-600 dark:text-rose-400',
        badgeClass: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/25',
        description: 'Quote provider temporarily unavailable',
      };
  }
}
