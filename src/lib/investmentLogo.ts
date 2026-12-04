import { AssetIdentity, InvestmentAssetClass } from '@/types/investment';
import { CATALOG_BY_ID } from '@/config/investmentCatalog';

export interface LogoMetadata {
  assetId: string;
  symbol: string;
  name: string;
  logoUrl: string | null;
  logoSource: string;
  verificationStatus: 'verified' | 'initials_fallback';
  initials: string;
  tintClass: string;
}

const serverIdentityMap = new Map<string, AssetIdentity>();
const failedAssetIds = new Set<string>();
let registryFetchStarted = false;
const registryListeners = new Set<() => void>();

/**
 * Hydrates verified backend AssetIdentity logo map once per session so
 * verified stocks/ETFs/crypto/AMCs render real logos and unverified ones
 * immediately show crisp company initials without repeated network 404s.
 */
export function ensureLogoRegistryHydrated(): void {
  if (registryFetchStarted || typeof window === 'undefined') return;
  registryFetchStarted = true;
  fetch('/api/investment/logos')
    .then((r) => (r.ok ? r.json() : null))
    .then((json) => {
      if (Array.isArray(json?.identities)) {
        for (const idObj of json.identities as AssetIdentity[]) {
          serverIdentityMap.set(idObj.assetId, idObj);
          if (idObj.logoUrl === null) {
            failedAssetIds.add(idObj.assetId);
          }
        }
        for (const l of registryListeners) l();
      }
    })
    .catch(() => {
      // Non-fatal: proxy URLs and onError initials fallback still work cleanly
    });
}

export function subscribeLogoRegistry(listener: () => void): () => void {
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

export function markLogoFailed(assetId: string): void {
  failedAssetIds.add(assetId);
}

/**
 * Compute deterministic clean company/fund initials (never mismatched).
 */
export function computeAssetInitials(name: string, symbol: string): string {
  const cleanSym = symbol.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (cleanSym.length >= 2 && cleanSym.length <= 4) {
    return cleanSym;
  }
  const words = name
    .replace(/\(.*?\)/g, '')
    .trim()
    .split(/\s+/)
    .filter(
      (w) =>
        w.length > 0 &&
        !['LTD', 'LTD.', 'LIMITED', 'INC', 'INC.', 'CORP', 'THE', 'FUND', 'OF'].includes(
          w.toUpperCase()
        )
    );
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleanSym.slice(0, 3) || 'TV';
}

export function getNeutralTintClass(_assetClass: InvestmentAssetClass): string {
  return 'bg-[#151515] text-white border-[#303030]';
}

/**
 * Centralized Logo Metadata Service.
 * Uses backend-verified `/api/investment/logo/:assetId` proxy keyed strictly by exact
 * exchange-qualified ticker & official domain, ensuring identical logos across every screen
 * (Top Movers, Recently Viewed, Trending, Stocks, Search, Watchlists, Asset Details, Comparison).
 */
export function resolveLogoMetadata(params: {
  assetId: string;
  symbol: string;
  name: string;
  assetClass: InvestmentAssetClass;
  providerLogoUrl?: string | null;
  providerLogoSource?: string;
}): LogoMetadata {
  const initials = computeAssetInitials(params.name, params.symbol);
  const tintClass = getNeutralTintClass(params.assetClass);

  if (failedAssetIds.has(params.assetId)) {
    return {
      assetId: params.assetId,
      symbol: params.symbol,
      name: params.name,
      logoUrl: null,
      logoSource: 'Initials Fallback',
      verificationStatus: 'initials_fallback',
      initials,
      tintClass,
    };
  }

  const serverIdentity = serverIdentityMap.get(params.assetId);
  if (serverIdentity) {
    return {
      assetId: params.assetId,
      symbol: params.symbol,
      name: params.name,
      logoUrl: serverIdentity.logoUrl || null,
      logoSource: serverIdentity.logoSource || 'Verified Logo Proxy',
      verificationStatus: serverIdentity.logoUrl ? 'verified' : 'initials_fallback',
      initials,
      tintClass,
    };
  }

  // Known catalog assets with verified exchange/crypto/AMC logo sources use our backend proxy
  const catalogAsset = CATALOG_BY_ID.get(params.assetId);
  if (
    catalogAsset &&
    ['indian_equity', 'us_equity', 'us_etf', 'crypto', 'mutual_fund', 'indian_index', 'us_index'].includes(
      catalogAsset.assetClass
    )
  ) {
    return {
      assetId: params.assetId,
      symbol: params.symbol,
      name: params.name,
      logoUrl: `/api/investment/logo/${encodeURIComponent(params.assetId)}`,
      logoSource: params.providerLogoSource || 'TradeVault Verified Logo Proxy',
      verificationStatus: 'verified',
      initials,
      tintClass,
    };
  }

  if (params.providerLogoUrl) {
    return {
      assetId: params.assetId,
      symbol: params.symbol,
      name: params.name,
      logoUrl: params.providerLogoUrl,
      logoSource: params.providerLogoSource || 'Provider Registry',
      verificationStatus: 'verified',
      initials,
      tintClass,
    };
  }

  return {
    assetId: params.assetId,
    symbol: params.symbol,
    name: params.name,
    logoUrl: null,
    logoSource: 'Initials Fallback',
    verificationStatus: 'initials_fallback',
    initials,
    tintClass,
  };
}
