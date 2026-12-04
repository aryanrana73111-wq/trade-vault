import {
  AssetMetadata,
  CompanyProfileResponse,
  HistoricalBar,
  MarketDataProvider,
  MarketQuote,
  PerformanceAnalytics,
  ProviderCapability,
} from '@/types/investment';
import { INVESTMENT_ASSET_CATALOG, CATALOG_BY_ID } from '@/config/investmentCatalog';

const inflightRequests = new Map<string, Promise<any>>();

async function deduplicatedFetch<T>(key: string, fetcher: () => Promise<T>, retries = 1): Promise<T> {
  if (inflightRequests.has(key)) {
    return inflightRequests.get(key) as Promise<T>;
  }

  const run = async (): Promise<T> => {
    let lastError: any;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fetcher();
      } catch (err) {
        lastError = err;
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
        }
      }
    }
    throw lastError;
  };

  const promise = run().finally(() => {
    inflightRequests.delete(key);
  });

  inflightRequests.set(key, promise);
  return promise;
}

/**
 * Client-side MarketDataProvider implementation talking strictly to TradeVault's
 * verified server-side multi-provider router (/api/investment/*).
 * Never exposes provider API keys or generates fabricated prices.
 */
class TradeVaultInvestmentDataAdapter implements MarketDataProvider {
  id = 'tradevault-multi-provider';
  name = 'TradeVault Multi-Provider Market Data Engine';

  async getQuote(symbolOrId: string): Promise<MarketQuote | null> {
    const asset =
      CATALOG_BY_ID.get(symbolOrId) ||
      INVESTMENT_ASSET_CATALOG.find((a) => a.symbol.toUpperCase() === symbolOrId.toUpperCase());
    if (!asset) return null;

    const quotes = await this.getBatchQuotes({ ids: [asset.id] });
    return quotes[0] || null;
  }

  async getBatchQuotes(opts?: { assetClass?: string; ids?: string[] }): Promise<MarketQuote[]> {
    const params = new URLSearchParams();
    if (opts?.ids && opts.ids.length > 0) {
      params.set('ids', opts.ids.join(','));
    } else if (opts?.assetClass && opts.assetClass !== 'all') {
      params.set('assetClass', opts.assetClass);
    }
    const qs = params.toString();
    const url = `/api/investment/quotes${qs ? `?${qs}` : ''}`;

    return deduplicatedFetch(`quotes:${qs}`, async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Quotes API HTTP ${res.status}`);
      const json = await res.json();
      return Array.isArray(json?.quotes) ? json.quotes : [];
    });
  }

  async getHistoricalData(
    idOrSymbol: string,
    range: string = '1y',
    _from?: string,
    _to?: string
  ): Promise<HistoricalBar[]> {
    const res = await this.getHistoricalWithMetrics(idOrSymbol, range);
    return res.bars;
  }

  async getHistoricalWithMetrics(
    idOrSymbol: string,
    range: string = '1y',
    interval?: string
  ): Promise<{ bars: HistoricalBar[]; source: string; metrics: PerformanceAnalytics | null }> {
    const asset =
      CATALOG_BY_ID.get(idOrSymbol) ||
      INVESTMENT_ASSET_CATALOG.find((a) => a.symbol.toUpperCase() === idOrSymbol.toUpperCase());
    const targetId = asset?.id || idOrSymbol;
    const intParam = interval ? `&interval=${encodeURIComponent(interval)}` : '';

    return deduplicatedFetch(`history:${targetId}:${range}:${interval || 'auto'}`, async () => {
      const res = await fetch(
        `/api/investment/history?id=${encodeURIComponent(targetId)}&range=${encodeURIComponent(range)}${intParam}`
      );
      if (!res.ok) throw new Error(`History API HTTP ${res.status}`);
      const json = await res.json();
      return {
        bars: Array.isArray(json?.bars) ? json.bars : [],
        source: json?.source || 'Market Data Provider',
        metrics: json?.metrics || null,
      };
    });
  }

  async getInstrument(idOrSymbol: string): Promise<AssetMetadata | null> {
    return deduplicatedFetch(`instrument:${idOrSymbol}`, async () => {
      const res = await fetch(`/api/investment/instrument/${encodeURIComponent(idOrSymbol)}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json?.asset || null;
    });
  }

  async getStockResearch(idOrSymbol: string): Promise<{
    asset: AssetMetadata;
    research: import('@/types/investment').StockResearchBundle;
  } | null> {
    return deduplicatedFetch(`research:${idOrSymbol}`, async () => {
      const res = await fetch(`/api/investment/research?id=${encodeURIComponent(idOrSymbol)}`);
      if (!res.ok) return null;
      const json = await res.json();
      if (!json?.success || !json?.research) return null;
      return { asset: json.asset, research: json.research };
    });
  }

  async getIndianUniverse(opts: {
    q?: string;
    exchange?: 'ALL' | 'NSE' | 'BSE';
    board?: 'ALL' | 'Mainboard' | 'SME' | 'Newly Listed';
    page?: number;
    limit?: number;
  }): Promise<{
    results: import('@/types/investment').InvestmentInstrument[];
    total: number;
    page: number;
    limit: number;
    lastSyncAt: string | null;
    stats: import('@/types/investment').IndianUniverseStats;
  }> {
    const params = new URLSearchParams();
    if (opts.q) params.set('q', opts.q);
    if (opts.exchange) params.set('exchange', opts.exchange);
    if (opts.board) params.set('board', opts.board);
    if (opts.page) params.set('page', String(opts.page));
    if (opts.limit) params.set('limit', String(opts.limit));
    const qs = params.toString();

    return deduplicatedFetch(`india-universe:${qs}`, async () => {
      const res = await fetch(`/api/investment/india/universe?${qs}`);
      if (!res.ok) throw new Error(`India Universe HTTP ${res.status}`);
      return res.json();
    });
  }

  async syncIndianUniverse(): Promise<import('@/types/investment').IndianUniverseStats | null> {
    const res = await fetch('/api/investment/india/sync', { method: 'POST' });
    if (!res.ok) return null;
    const json = await res.json();
    return json?.stats || null;
  }

  async searchAssets(query: string, assetClass: string = 'all'): Promise<AssetMetadata[]> {
    return deduplicatedFetch(`search:${assetClass}:${query}`, async () => {
      const res = await fetch(
        `/api/investment/search?q=${encodeURIComponent(query)}&assetClass=${encodeURIComponent(assetClass)}`
      );
      if (!res.ok) throw new Error(`Search API HTTP ${res.status}`);
      const json = await res.json();
      return Array.isArray(json?.results) ? json.results : [];
    });
  }

  async getRankings(group: string): Promise<{
    items: { asset: AssetMetadata; analytics: PerformanceAnalytics }[];
    benchmarkReturn: number | null;
    benchmarkName: string;
    computedAt: string;
    survivorshipNote: string;
  }> {
    return deduplicatedFetch(`rankings:${group}`, async () => {
      const res = await fetch(`/api/investment/analytics/rankings?group=${encodeURIComponent(group)}`);
      if (!res.ok) throw new Error(`Rankings API HTTP ${res.status}`);
      const json = await res.json();
      return {
        items: Array.isArray(json?.items) ? json.items : [],
        benchmarkReturn: json?.benchmarkReturn ?? null,
        benchmarkName: json?.benchmarkName || 'Benchmark',
        computedAt: json?.computedAt || new Date().toISOString(),
        survivorshipNote: json?.survivorshipNote || '',
      };
    });
  }

  async getProviders(): Promise<ProviderCapability[]> {
    return deduplicatedFetch('providers', async () => {
      const res = await fetch('/api/investment/providers');
      if (!res.ok) throw new Error(`Providers API HTTP ${res.status}`);
      const json = await res.json();
      return Array.isArray(json?.providers) ? json.providers : [];
    });
  }

  async testProvider(providerId: string): Promise<{ success: boolean; status: string; message?: string; testedAt?: string }> {
    const res = await fetch('/api/investment/test-provider', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ providerId }),
    });
    return res.json();
  }

  async getCompanyProfile(id: string): Promise<CompanyProfileResponse | null> {
    return deduplicatedFetch(`profile:${id}`, async () => {
      const res = await fetch(`/api/investment/profile?id=${encodeURIComponent(id)}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json?.profile || null;
    });
  }

  async getEarningsCalendar(): Promise<{ available: boolean; provider: string; reason?: string; events: any[] }> {
    return deduplicatedFetch('earnings', async () => {
      const res = await fetch('/api/investment/earnings');
      if (!res.ok) throw new Error(`Earnings API HTTP ${res.status}`);
      return res.json();
    });
  }
}

export const marketDataService = new TradeVaultInvestmentDataAdapter();
