import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const CRYPTO_CURRENCY_CONFIG: Record<string, { prefix?: string; suffix?: string; decimals?: number }> = {
  USDT: { prefix: '$', suffix: ' USDT', decimals: 2 },
  USDC: { prefix: '$', suffix: ' USDC', decimals: 2 },
  BTC: { prefix: '₿', decimals: 4 },
  ETH: { prefix: 'Ξ', decimals: 3 },
  SOL: { suffix: ' SOL', decimals: 2 },
  XRP: { suffix: ' XRP', decimals: 2 }
};

export function formatCurrency(value: number | null | undefined, currency = 'USD') {
  if (value === undefined || value === null || typeof value !== 'number' || isNaN(value) || !isFinite(value)) {
    return '$0.00';
  }

  const clean = (currency || 'USD').trim().toUpperCase();

  // Known crypto pseudo-currencies
  if (CRYPTO_CURRENCY_CONFIG[clean]) {
    const conf = CRYPTO_CURRENCY_CONFIG[clean];
    const dec = conf.decimals !== undefined ? conf.decimals : 2;
    const num = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    }).format(value);

    if (conf.prefix && conf.suffix) {
      return `${conf.prefix}${num}${conf.suffix}`;
    }
    if (conf.prefix) return `${conf.prefix}${num}`;
    if (conf.suffix) return `${num}${conf.suffix}`;
    return `${clean} ${num}`;
  }

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: clean,
    }).format(value);
  } catch {
    // Fallback for non-ISO currency codes (e.g. USDT, custom tokens, commodities)
    const num = new Intl.NumberFormat('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
    return `${clean} ${num}`;
  }
}

export function formatNumber(value: number | null | undefined, decimals = 2) {
  if (value === undefined || value === null || typeof value !== 'number' || isNaN(value) || !isFinite(value)) {
    return (0).toFixed(decimals);
  }
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function dedupById<T extends { id?: any; [key: string]: any }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter(item => {
    if (!item?.id) return false;
    const str = String(item.id);
    if (seen.has(str)) return false;
    seen.add(str);
    return true;
  });
}

import { sanitizeForFirestore } from './firestoreSanitizer';

/**
 * Recursively removes all undefined fields from an object or array.
 * This is essential for Firestore setDoc / updateDoc operations which reject undefined values.
 */
export function cleanUndefined<T>(obj: T): T {
  return sanitizeForFirestore(obj);
}
