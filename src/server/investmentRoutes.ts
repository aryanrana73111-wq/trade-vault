import { Router, Request, Response } from 'express';
import { INVESTMENT_ASSET_CATALOG, CATALOG_BY_ID } from '../config/investmentCatalog';
import { computePerformanceMetrics } from '../lib/investmentCalculators';
import {
  AssetMetadata,
  CompanyProfileResponse,
  DataFreshnessStatus,
  HistoricalBar,
  MarketQuote,
  PerformanceAnalytics,
  ProviderCapability,
} from '../types/investment';
import {
  getLogoCoverageAudit,
  getLogoIdentityForAsset,
  getLogoRegistrySnapshot,
  resolveAndCacheAssetLogo,
  warmupLogoCache,
} from './market-data/logoService';
import { getAllMarketSessions, getSessionForAssetClass, isSessionActive } from './market-data/marketHours';
import { marketDataWsHub } from './market-data/wsHub';
import { indianInstrumentMaster } from './market-data/indianInstrumentMaster';
import { fetchDelayedYahooLiveQuote } from './market-data/providers/fallback-provider';
import { fetchStockResearchBundle } from './market-data/fundamentalsService';
import { getUpcomingEvents } from '../services/news/economicCalendarService';
import {
  runAiInvestmentAdvisor,
  runAiResearchSummary,
  runAiStockScreener,
} from './investmentAiService';

// In-memory caches with strict TTLs
const quotesMemoryCache = new Map<string, { quote: MarketQuote; expiresAt: number }>();
const historyMemoryCache = new Map<string, { bars: HistoricalBar[]; source: string; expiresAt: number }>();
const rankingsMemoryCache = new Map<string, { items: any[]; benchmarkReturn: number | null; expiresAt: number }>();
const coinGeckoCache: { data: Map<string, any>; expiresAt: number } = { data: new Map(), expiresAt: 0 };
const amfiNavCache: {
  data: Map<string, { nav: number; prevNav: number | null; date: string; schemeName: string }>;
  expiresAt: number;
  cooldownUntil: number;
} = {
  data: new Map(),
  expiresAt: 0,
  cooldownUntil: 0,
};

const providerHealthTimestamps: Record<string, string | null> = {
  binance: null,
  coingecko: null,
  yahoo: null,
  amfi: null,
  upstox: null,
  twelvedata: null,
  fmp: null,
};

const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

async function fetchWithTimeout(url: string, options: RequestInit = {}, timeoutMs = 8000): Promise<globalThis.Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function runInBatches<T, R>(items: T[], batchSize: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    const slice = items.slice(i, i + batchSize);
    const batchOut = await Promise.all(slice.map(fn));
    results.push(...batchOut);
  }
  return results;
}

/**
 * Load AMFI India daily NAVAll.txt (Cached 6 hours) with silent cooldown fallback
 * when upstream AMFI endpoints reject/timeout from cloud runtimes.
 */
async function ensureAmfiNavLoaded(): Promise<Map<string, { nav: number; prevNav: number | null; date: string; schemeName: string }>> {
  const now = Date.now();
  if (amfiNavCache.data.size > 0 && amfiNavCache.expiresAt > now) {
    return amfiNavCache.data;
  }
  if (amfiNavCache.cooldownUntil > now) {
    return amfiNavCache.data;
  }

  const urls = [
    'https://www.amfiindia.com/spages/NAVAll.txt',
    'https://portal.amfiindia.com/spages/NAVAll.txt',
  ];

  for (const url of urls) {
    try {
      const res = await fetchWithTimeout(
        url,
        { headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain,*/*' } },
        6500
      );

      if (res.ok) {
        const text = await res.text();
        const lines = text.split('\n');
        const map = new Map<string, { nav: number; prevNav: number | null; date: string; schemeName: string }>();

        for (const line of lines) {
          if (!line.includes(';')) continue;
          const parts = line.split(';');
          if (parts.length < 6) continue;
          const code = parts[0].trim();
          if (!/^\d{5,7}$/.test(code)) continue;
          const schemeName = parts[3].trim();
          const navVal = parseFloat(parts[4].trim());
          const dateStr = parts[5].trim();
          if (!Number.isNaN(navVal) && navVal > 0) {
            map.set(code, { nav: navVal, prevNav: null, date: dateStr, schemeName });
          }
        }

        if (map.size > 100) {
          amfiNavCache.data = map;
          amfiNavCache.expiresAt = now + 6 * 60 * 60 * 1000;
          amfiNavCache.cooldownUntil = 0;
          providerHealthTimestamps.amfi = new Date().toISOString();
          return amfiNavCache.data;
        }
      }
    } catch {
      // Try mirror URL silently; mfapi.in remains primary per-scheme NAV provider
    }
  }

  amfiNavCache.cooldownUntil = now + 30 * 60 * 1000;
  return amfiNavCache.data;
}

/**
 * Fetch latest 2 NAV points for a single AMFI scheme code via mfapi.in so we get accurate day-over-day NAV change.
 */
async function fetchMfApiLatest(amfiCode: string): Promise<{ nav: number; prevNav: number | null; date: string } | null> {
  try {
    const res = await fetchWithTimeout(`https://api.mfapi.in/mf/${amfiCode}`, {
      headers: { Accept: 'application/json' },
    }, 7000);
    if (!res.ok) return null;
    const json = await res.json();
    const rows = json?.data;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    const latest = parseFloat(rows[0].nav);
    const prev = rows.length > 1 ? parseFloat(rows[1].nav) : null;
    if (Number.isNaN(latest)) return null;
    providerHealthTimestamps.amfi = new Date().toISOString();
    return {
      nav: latest,
      prevNav: prev !== null && !Number.isNaN(prev) ? prev : null,
      date: rows[0].date || '',
    };
  } catch {
    return null;
  }
}

/**
 * Load CoinGecko metadata (Market Cap, Circulating Supply, Official Verified Logos)
 * Cached for 2 minutes to respect CoinGecko public rate limits.
 */
async function ensureCoinGeckoLoaded(): Promise<Map<string, any>> {
  if (coinGeckoCache.data.size > 0 && coinGeckoCache.expiresAt > Date.now()) {
    return coinGeckoCache.data;
  }

  try {
    const ids = 'bitcoin,ethereum,solana,dogecoin,litecoin,ripple,binancecoin,cardano,avalanche-2';
    const res = await fetchWithTimeout(
      `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&sparkline=false`,
      { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } },
      7000
    );
    if (res.ok) {
      const rows = await res.json();
      if (Array.isArray(rows)) {
        const map = new Map<string, any>();
        for (const r of rows) {
          if (r.symbol) {
            map.set(String(r.symbol).toUpperCase(), r);
          }
        }
        coinGeckoCache.data = map;
        coinGeckoCache.expiresAt = Date.now() + 120 * 1000;
        providerHealthTimestamps.coingecko = new Date().toISOString();
      }
    }
  } catch (err) {
    console.warn('CoinGecko fetch warning:', err instanceof Error ? err.message : err);
  }

  return coinGeckoCache.data;
}

/**
 * Fetch Yahoo Finance chart meta + recent closes for any equity/index/ETF/FX/commodity,
 * preferring live WS ticks from Upstox/TwelveData when authenticated and active.
 */
async function fetchYahooQuote(asset: AssetMetadata): Promise<MarketQuote> {
  const wsLive = marketDataWsHub.getLatestLiveQuote(asset.id);
  if (wsLive && wsLive.status === 'live' && Date.now() - wsLive.receivedAt < 30_000) {
    const logoIdentity = getLogoIdentityForAsset(asset);
    return {
      id: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      assetClass: asset.assetClass,
      exchange: wsLive.exchange || asset.exchange,
      sector: asset.sector,
      marketCapTier: asset.marketCapTier,
      price: wsLive.price,
      previousClose: wsLive.previousClose ?? null,
      currency: wsLive.currency || asset.currency,
      change: wsLive.change,
      changePercent: wsLive.changePercent,
      changeBasis: wsLive.changeBasis || 'session',
      high24h: wsLive.high ?? null,
      low24h: wsLive.low ?? null,
      fiftyTwoWeekHigh: wsLive.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: wsLive.fiftyTwoWeekLow ?? null,
      volume: wsLive.volume ?? null,
      tradedValue: wsLive.tradedValue ?? null,
      provider: wsLive.provider,
      dataStatus: 'live',
      delayMinutes: 0,
      timestamp: new Date(wsLive.providerTimestamp).toISOString(),
      providerTimestamp: wsLive.providerTimestamp,
      receivedAt: wsLive.receivedAt,
      logoUrl: logoIdentity.logoUrl,
    };
  }

  const cached = quotesMemoryCache.get(asset.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.quote;
  }

  const fallbackUnavailable = (reason: string): MarketQuote => ({
    id: asset.id,
    symbol: asset.symbol,
    name: asset.name,
    assetClass: asset.assetClass,
    exchange: asset.exchange,
    sector: asset.sector,
    marketCapTier: asset.marketCapTier,
    price: null,
    currency: asset.currency,
    change: null,
    changePercent: null,
    provider: 'Yahoo Finance Benchmark',
    dataStatus: 'unavailable',
    timestamp: null,
    errorReason: reason,
  });

  try {
    const live = await fetchDelayedYahooLiveQuote(asset);
    if (!live) {
      return fallbackUnavailable('Symbol not supported or upstream timeout');
    }

    const logoIdentity = getLogoIdentityForAsset(asset);
    const quote: MarketQuote = {
      id: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      assetClass: asset.assetClass,
      exchange: asset.exchange,
      sector: asset.sector,
      marketCapTier: asset.marketCapTier,
      price: live.price,
      previousClose: live.previousClose ?? null,
      currency: live.currency || asset.currency,
      change: live.change,
      changePercent: live.changePercent,
      changeBasis: live.changeBasis || 'session',
      high24h: live.high ?? null,
      low24h: live.low ?? null,
      fiftyTwoWeekHigh: live.fiftyTwoWeekHigh ?? null,
      fiftyTwoWeekLow: live.fiftyTwoWeekLow ?? null,
      volume: live.volume ?? null,
      tradedValue: live.tradedValue ?? null,
      provider: live.provider,
      dataStatus: live.status,
      delayMinutes: live.delayMinutes,
      timestamp: new Date(live.providerTimestamp).toISOString(),
      providerTimestamp: live.providerTimestamp,
      receivedAt: live.receivedAt,
      logoUrl: logoIdentity.logoUrl,
    };

    providerHealthTimestamps.yahoo = new Date().toISOString();
    const session = getSessionForAssetClass(asset.assetClass);
    const ttlMs = isSessionActive(session) ? 10 * 1000 : 120 * 1000;
    quotesMemoryCache.set(asset.id, { quote, expiresAt: Date.now() + ttlMs });
    return quote;
  } catch (err: any) {
    return fallbackUnavailable(err?.message || 'Fetch error');
  }
}

/**
 * Fetch Binance Batch Crypto Quotes + Orderbook Spreads + CoinGecko Market Cap
 */
async function fetchCryptoBatchQuotes(cryptoAssets: AssetMetadata[]): Promise<MarketQuote[]> {
  const cgMap = await ensureCoinGeckoLoaded();

  const symbolsList = cryptoAssets.map((a) => a.providerSymbol);
  const tickerMap = new Map<string, any>();
  const bookMap = new Map<string, any>();

  try {
    const encoded = encodeURIComponent(JSON.stringify(symbolsList));
    const [tRes, bRes] = await Promise.all([
      fetchWithTimeout(`https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`, {}, 7000),
      fetchWithTimeout(`https://api.binance.com/api/v3/ticker/bookTicker?symbols=${encoded}`, {}, 7000),
    ]);

    if (tRes.ok) {
      const list = await tRes.json();
      if (Array.isArray(list)) {
        for (const item of list) tickerMap.set(item.symbol, item);
        providerHealthTimestamps.binance = new Date().toISOString();
      }
    }
    if (bRes.ok) {
      const bList = await bRes.json();
      if (Array.isArray(bList)) {
        for (const item of bList) bookMap.set(item.symbol, item);
      }
    }
  } catch (err) {
    console.warn('Binance batch crypto error:', err instanceof Error ? err.message : err);
  }

  const results: MarketQuote[] = [];
  for (const asset of cryptoAssets) {
    const wsLive = marketDataWsHub.getLatestLiveQuote(asset.id);
    const t = tickerMap.get(asset.providerSymbol);
    const b = bookMap.get(asset.providerSymbol);
    const cg = cgMap.get(asset.symbol.toUpperCase());
    const logoIdentity = getLogoIdentityForAsset(asset);

    // Prefer genuine real-time WebSocket tick when available from hub
    if (wsLive && Number.isFinite(wsLive.price) && wsLive.price > 0) {
      const quote: MarketQuote = {
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: wsLive.exchange,
        sector: asset.sector,
        marketCapTier: 'Crypto',
        price: wsLive.price,
        previousClose: wsLive.previousClose ?? null,
        currency: 'USD',
        change: wsLive.change,
        changePercent: wsLive.changePercent,
        changeBasis: '24h',
        high24h: wsLive.high ?? (t ? parseFloat(t.highPrice) || null : null),
        low24h: wsLive.low ?? (t ? parseFloat(t.lowPrice) || null : null),
        volume: wsLive.volume ?? (t ? parseFloat(t.quoteVolume) || null : null),
        tradedValue: wsLive.tradedValue ?? (t ? parseFloat(t.quoteVolume) || null : null),
        bid: wsLive.bid ?? (b ? parseFloat(b.bidPrice) || null : null),
        ask: wsLive.ask ?? (b ? parseFloat(b.askPrice) || null : null),
        marketCap: cg?.market_cap ?? null,
        circulatingSupply: cg?.circulating_supply ?? null,
        logoUrl: logoIdentity.logoUrl || cg?.image || null,
        provider: wsLive.provider,
        dataStatus: wsLive.status,
        delayMinutes: 0,
        timestamp: new Date(wsLive.providerTimestamp).toISOString(),
        providerTimestamp: wsLive.providerTimestamp,
        receivedAt: wsLive.receivedAt,
      };
      results.push(quote);
      continue;
    }

    if (t) {
      const price = parseFloat(t.lastPrice);
      const change = parseFloat(t.priceChange);
      const changePct = parseFloat(t.priceChangePercent);
      const now = Date.now();
      const quote: MarketQuote = {
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: 'Binance Spot',
        sector: asset.sector,
        marketCapTier: 'Crypto',
        price: Number.isNaN(price) ? null : price,
        previousClose: !Number.isNaN(price) && !Number.isNaN(change) ? price - change : null,
        currency: 'USD',
        change: Number.isNaN(change) ? null : change,
        changePercent: Number.isNaN(changePct) ? null : Number(changePct.toFixed(2)),
        changeBasis: '24h',
        high24h: parseFloat(t.highPrice) || null,
        low24h: parseFloat(t.lowPrice) || null,
        volume: parseFloat(t.quoteVolume) || null,
        tradedValue: parseFloat(t.quoteVolume) || null,
        bid: b ? parseFloat(b.bidPrice) || null : null,
        ask: b ? parseFloat(b.askPrice) || null : null,
        marketCap: cg?.market_cap ?? null,
        circulatingSupply: cg?.circulating_supply ?? null,
        logoUrl: logoIdentity.logoUrl || cg?.image || null,
        provider: 'Binance Spot REST + CoinGecko',
        dataStatus: 'delayed',
        delayMinutes: 1,
        timestamp: new Date(now).toISOString(),
        providerTimestamp: now,
        receivedAt: now,
      };
      quotesMemoryCache.set(asset.id, { quote, expiresAt: Date.now() + 15 * 1000 });
      results.push(quote);
    } else if (cg && typeof cg.current_price === 'number') {
      const ts = cg.last_updated ? Date.parse(cg.last_updated) : Date.now();
      const quote: MarketQuote = {
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: 'CoinGecko Aggregated',
        sector: asset.sector,
        marketCapTier: 'Crypto',
        price: cg.current_price,
        currency: 'USD',
        change: cg.price_change_24h ?? null,
        changePercent: cg.price_change_percentage_24h ? Number(cg.price_change_percentage_24h.toFixed(2)) : null,
        changeBasis: '24h',
        high24h: cg.high_24h ?? null,
        low24h: cg.low_24h ?? null,
        volume: cg.total_volume ?? null,
        marketCap: cg.market_cap ?? null,
        circulatingSupply: cg.circulating_supply ?? null,
        logoUrl: logoIdentity.logoUrl || cg.image || null,
        provider: 'CoinGecko Aggregated',
        dataStatus: 'delayed',
        delayMinutes: 2,
        timestamp: cg.last_updated || new Date().toISOString(),
        providerTimestamp: ts,
        receivedAt: Date.now(),
      };
      quotesMemoryCache.set(asset.id, { quote, expiresAt: Date.now() + 45 * 1000 });
      results.push(quote);
    } else {
      results.push({
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: asset.exchange,
        sector: asset.sector,
        marketCapTier: 'Crypto',
        price: null,
        currency: 'USD',
        change: null,
        changePercent: null,
        provider: 'Binance / CoinGecko',
        dataStatus: 'unavailable',
        timestamp: null,
        logoUrl: logoIdentity.logoUrl,
        errorReason: 'Crypto provider unreachable',
      });
    }
  }
  return results;
}

/**
 * Fetch Mutual Fund NAV Quotes prioritizing reliable MFAPI (gives latest + prev NAV)
 * with AMFI NAVAll.txt fallback only when MFAPI misses a scheme.
 */
async function fetchMutualFundQuotes(mfAssets: AssetMetadata[]): Promise<MarketQuote[]> {
  let amfiMapLoaded: Map<string, { nav: number; prevNav: number | null; date: string; schemeName: string }> | null = null;

  return runInBatches(mfAssets, 6, async (asset) => {
    const cached = quotesMemoryCache.get(asset.id);
    if (cached && cached.expiresAt > Date.now()) return cached.quote;

    const code = asset.amfiCode || asset.providerSymbol;
    const mfLatest = await fetchMfApiLatest(code);
    let amfiEntry = amfiMapLoaded?.get(code);
    if (!mfLatest && !amfiMapLoaded) {
      amfiMapLoaded = await ensureAmfiNavLoaded();
      amfiEntry = amfiMapLoaded.get(code);
    }

    const nav = mfLatest?.nav ?? amfiEntry?.nav ?? null;
    const prevNav = mfLatest?.prevNav ?? null;
    const navDate = mfLatest?.date || amfiEntry?.date || null;

    if (nav === null) {
      return {
        id: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        assetClass: asset.assetClass,
        exchange: 'AMFI India',
        sector: asset.sector,
        marketCapTier: 'Mutual Fund',
        price: null,
        currency: 'INR',
        change: null,
        changePercent: null,
        navDate: null,
        provider: 'AMFI India Official NAV',
        dataStatus: 'unavailable',
        timestamp: null,
        errorReason: 'AMFI NAV feed unavailable',
      };
    }

    const change = prevNav && prevNav > 0 ? nav - prevNav : null;
    const changePercent = change !== null && prevNav ? (change / prevNav) * 100 : null;

    const logoIdentity = getLogoIdentityForAsset(asset);
    const quote: MarketQuote = {
      id: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      assetClass: asset.assetClass,
      exchange: 'AMFI India',
      sector: asset.sector,
      marketCapTier: 'Mutual Fund',
      price: Number(nav.toFixed(4)),
      previousClose: prevNav,
      currency: 'INR',
      change: change !== null ? Number(change.toFixed(4)) : null,
      changePercent: changePercent !== null ? Number(changePercent.toFixed(2)) : null,
      changeBasis: 'nav_day',
      navDate,
      provider: 'AMFI India (Daily EOD NAV)',
      dataStatus: 'eod',
      timestamp: navDate,
      receivedAt: Date.now(),
      logoUrl: logoIdentity.logoUrl,
    };

    quotesMemoryCache.set(asset.id, { quote, expiresAt: Date.now() + 15 * 60 * 1000 });
    return quote;
  });
}

/**
 * Fetch real historical bars for any asset across supported ranges (1d, 1w, 1m, 3m, 6m, 1y, 5y, max)
 * and optional explicit candle interval (1m, 5m, 15m, 30m, 1h, 1d, 1wk, 1mo).
 */
async function fetchHistoricalBarsForAsset(
  asset: AssetMetadata,
  range: string = '1y',
  requestedInterval?: string
): Promise<{ bars: HistoricalBar[]; source: string }> {
  const normRange = range.toLowerCase();
  const normInt = (requestedInterval || '').toLowerCase().trim();
  const cacheKey = `${asset.id}:${normRange}:${normInt || 'auto'}`;
  const cached = historyMemoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { bars: cached.bars, source: cached.source };
  }

  // 1. Mutual Funds -> MFAPI.in full historical daily NAV
  if (asset.assetClass === 'mutual_fund') {
    const code = asset.amfiCode || asset.providerSymbol;
    try {
      const res = await fetchWithTimeout(`https://api.mfapi.in/mf/${code}`, {}, 10000);
      if (res.ok) {
        const json = await res.json();
        const rows = Array.isArray(json?.data) ? json.data : [];
        const nowMs = Date.now();
        const daysMap: Record<string, number> = {
          '1d': 5,
          '5d': 7,
          '1w': 7,
          '1m': 30,
          '1mo': 30,
          '3m': 90,
          '3mo': 90,
          '6m': 180,
          '6mo': 180,
          '1y': 365,
          '5y': 365 * 5 + 10,
        };
        const cutoffMs = nowMs - (daysMap[normRange] || 365) * 86400 * 1000;

        const bars: HistoricalBar[] = [];
        for (const r of rows) {
          // Date format DD-MM-YYYY
          const [dd, mm, yyyy] = String(r.date).split('-').map(Number);
          if (!dd || !mm || !yyyy) continue;
          const tsMs = Date.UTC(yyyy, mm - 1, dd);
          if (tsMs < cutoffMs) continue;
          const nav = parseFloat(r.nav);
          if (Number.isNaN(nav) || nav <= 0) continue;
          bars.push({
            timestamp: new Date(tsMs).toISOString().split('T')[0],
            unixTime: Math.floor(tsMs / 1000),
            open: nav,
            high: nav,
            low: nav,
            close: nav,
          });
        }
        bars.sort((a, b) => a.unixTime - b.unixTime);
        const source = 'AMFI India / MFAPI Historical NAV (EOD)';
        historyMemoryCache.set(cacheKey, { bars, source, expiresAt: Date.now() + 60 * 60 * 1000 });
        return { bars, source };
      }
    } catch (err) {
      console.warn('MFAPI history error:', err);
    }
    return { bars: [], source: 'AMFI Unavailable' };
  }

  // 2. Crypto -> Binance Spot Klines (or Yahoo fallback for >3y)
  if (asset.assetClass === 'crypto') {
    const yahooPair = `${asset.symbol.toUpperCase()}-USD`;
    if (normRange === '5y') {
      // Try Binance weekly or Yahoo 5y daily
      try {
        const yUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${yahooPair}?interval=1d&range=5y`;
        const yRes = await fetchWithTimeout(yUrl, { headers: { 'User-Agent': USER_AGENT } }, 9000);
        if (yRes.ok) {
          const data = await yRes.json();
          const result = data?.chart?.result?.[0];
          const bars = parseYahooChartToBars(result);
          if (bars.length > 50) {
            const source = `Yahoo Crypto Daily (${yahooPair})`;
            historyMemoryCache.set(cacheKey, { bars, source, expiresAt: Date.now() + 30 * 60 * 1000 });
            return { bars, source };
          }
        }
      } catch {
        // Fallback to Binance weekly 260 bars (5y)
      }
    }

    try {
      let interval = '1d';
      let limit = 365;
      if (normRange === '1d') { interval = '15m'; limit = 96; }
      else if (normRange === '1w' || normRange === '5d') { interval = '1h'; limit = 168; }
      else if (normRange === '1m' || normRange === '1mo') { interval = '4h'; limit = 180; }
      else if (normRange === '3m' || normRange === '3mo') { interval = '1d'; limit = 90; }
      else if (normRange === '6m' || normRange === '6mo') { interval = '1d'; limit = 180; }
      else if (normRange === '1y') { interval = '1d'; limit = 365; }
      else if (normRange === '5y' || normRange === 'max') { interval = '1w'; limit = normRange === 'max' ? 500 : 260; }

      if (normInt && ['1m', '5m', '15m', '30m', '1h', '1d', '1wk', '1mo'].includes(normInt)) {
        const binMap: Record<string, string> = {
          '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m',
          '1h': '1h', '1d': '1d', '1wk': '1w', '1mo': '1M',
        };
        interval = binMap[normInt] || interval;
        limit = normInt === '1m' ? 300 : normInt === '5m' ? 288 : normInt === '15m' ? 192 : limit;
      }

      const bRes = await fetchWithTimeout(
        `https://api.binance.com/api/v3/klines?symbol=${asset.providerSymbol}&interval=${interval}&limit=${limit}`,
        {},
        8000
      );
      if (bRes.ok) {
        const klines = await bRes.json();
        if (Array.isArray(klines)) {
          const bars: HistoricalBar[] = klines
            .map((k: any) => ({
              timestamp: new Date(k[0]).toISOString(),
              unixTime: Math.floor(k[0] / 1000),
              open: parseFloat(k[1]),
              high: parseFloat(k[2]),
              low: parseFloat(k[3]),
              close: parseFloat(k[4]),
              volume: parseFloat(k[5]),
            }))
            .filter((b: HistoricalBar) => Number.isFinite(b.close) && b.close > 0)
            .sort((a: HistoricalBar, b: HistoricalBar) => a.unixTime - b.unixTime);
          const source = `Binance Spot Klines (${asset.providerSymbol} · ${interval})`;
          historyMemoryCache.set(cacheKey, { bars, source, expiresAt: Date.now() + 60 * 1000 });
          return { bars, source };
        }
      }
    } catch (err) {
      console.warn('Binance kline error:', err);
    }
    return { bars: [], source: 'Binance Unavailable' };
  }

  // 3. Stocks, Indices, ETFs, Forex, Metals, Commodities -> Yahoo Finance Chart
  let yInterval = '1d';
  let yRange = '1y';
  if (normRange === '1d') { yInterval = '5m'; yRange = '2d'; }
  else if (normRange === '1w' || normRange === '5d') { yInterval = '15m'; yRange = '5d'; }
  else if (normRange === '1m' || normRange === '1mo') { yInterval = '1d'; yRange = '1mo'; }
  else if (normRange === '3m' || normRange === '3mo') { yInterval = '1d'; yRange = '3mo'; }
  else if (normRange === '6m' || normRange === '6mo') { yInterval = '1d'; yRange = '6mo'; }
  else if (normRange === '1y') { yInterval = '1d'; yRange = '1y'; }
  else if (normRange === '5y') { yInterval = '1d'; yRange = '5y'; }
  else if (normRange === 'max') { yInterval = '1wk'; yRange = 'max'; }

  if (normInt && ['1m', '5m', '15m', '30m', '1h', '1d', '1wk', '1mo'].includes(normInt)) {
    yInterval = normInt === '1h' ? '60m' : normInt;
    // Ensure Yahoo accepts the requested interval/range combination
    if (normInt === '1m' && !['1d', '5d', '1w'].includes(normRange)) yRange = '5d';
    if (['5m', '15m', '30m'].includes(normInt) && !['1d', '1w', '5d', '1m', '1mo'].includes(normRange)) yRange = '1mo';
    if (normInt === '1h' && ['5y', 'max'].includes(normRange)) yRange = '2y';
  }

  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(asset.providerSymbol)}?interval=${yInterval}&range=${yRange}`;
    const res = await fetchWithTimeout(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
    }, 9000);
    if (res.ok) {
      const json = await res.json();
      const result = json?.chart?.result?.[0];
      const bars = parseYahooChartToBars(result);
      const source = `Market Data Feed (${asset.providerSymbol} · ${yInterval})`;
      const ttl = normRange === '1d' ? 60 * 1000 : 15 * 60 * 1000;
      historyMemoryCache.set(cacheKey, { bars, source, expiresAt: Date.now() + ttl });
      return { bars, source };
    }
  } catch (err) {
    console.warn('Yahoo history error:', asset.providerSymbol, err);
  }
  return { bars: [], source: 'Feed Unavailable' };
}

function parseYahooChartToBars(result: any): HistoricalBar[] {
  const timestamps = result?.timestamp as number[] | undefined;
  const quote = result?.indicators?.quote?.[0];
  const adjCloseArr = result?.indicators?.adjclose?.[0]?.adjclose as number[] | undefined;

  if (!timestamps || !quote) return [];
  const opens = quote.open || [];
  const highs = quote.high || [];
  const lows = quote.low || [];
  const closes = quote.close || [];
  const volumes = quote.volume || [];

  const seen = new Set<number>();
  const bars: HistoricalBar[] = [];

  for (let i = 0; i < timestamps.length; i++) {
    const ts = timestamps[i];
    if (!ts || seen.has(ts)) continue;
    const o = Number(opens[i]);
    const h = Number(highs[i]);
    const l = Number(lows[i]);
    // Use adjusted close where available for accurate split/dividend total-return math
    const rawC = closes[i];
    const adjC = adjCloseArr?.[i];
    const c = Number(adjC !== undefined && adjC !== null ? adjC : rawC);

    if (!Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c) || c <= 0) {
      continue;
    }

    seen.add(ts);
    bars.push({
      timestamp: new Date(ts * 1000).toISOString(),
      unixTime: ts,
      open: o,
      high: Math.max(h, o, c),
      low: Math.min(l, o, c),
      close: c,
      volume: Number(volumes[i]) || 0,
    });
  }

  return bars.sort((a, b) => a.unixTime - b.unixTime);
}

export function createInvestmentRouter(): Router {
  const router = Router();

  /**
   * 1. Extended Provider Capability Matrix (8 Roles: Crypto, India, US, Global, Forex, Metals, Logo Metadata, Mutual Fund NAV)
   * GET /api/investment/providers
   */
  router.get('/providers', (_req: Request, res: Response) => {
    const hasUpstox = !!process.env.UPSTOX_ACCESS_TOKEN;
    const hasTwelve = !!process.env.TWELVE_DATA_API_KEY;
    const hasFmp = !!process.env.FMP_API_KEY;
    const wsStatuses = marketDataWsHub.getProviderStatuses();
    const cryptoWs = wsStatuses.find((s) => s.providerId === 'crypto-ws');
    const cryptoLiveVerified = cryptoWs?.state === 'connected' && cryptoWs.lastTickAt !== null;
    const logoStats = getLogoRegistrySnapshot().stats;

    const matrix: ProviderCapability[] = [
      {
        id: 'binance',
        role: 'Crypto Provider (24/7 Live WebSocket)',
        name: cryptoWs?.providerName || 'Binance Spot WebSocket + Coinbase Failover',
        assetClasses: ['Cryptocurrency (BTC, ETH, DOGE, LTC, SOL, XRP, BNB, ADA, AVAX)'],
        dataTypes: 'Real-Time 24/7 WebSocket Ticker Stream, Bid/Ask, 24h Change, Klines + CoinGecko Market Cap',
        updateType: 'Live',
        dataPlan: 'Public Exchange WebSocket Stream',
        liveCapability: true,
        delayedCapability: true,
        status: cryptoLiveVerified ? 'Verified Live' : 'Connected',
        authRequired: false,
        configured: true,
        lastSuccessfulRequest: cryptoWs?.lastTickAt
          ? new Date(cryptoWs.lastTickAt).toISOString()
          : providerHealthTimestamps.binance,
        limitations: '24/7 live exchange spot stream (USD/USDT). Rolling 24h percentage change.',
      },
      {
        id: 'upstox',
        role: 'Indian Stock Provider (NSE / BSE Live)',
        name: 'Upstox Developer API v2 (NSE/BSE Entitled Feed)',
        assetClasses: ['Indian Stocks & Indices (NSE, BSE)'],
        dataTypes: 'Entitled Real-Time Intraday Quotes & WebSocket Market Depth',
        updateType: 'Live',
        dataPlan: hasUpstox ? 'Configured OAuth Session' : 'Broker OAuth + Exchange Entitlement Required',
        liveCapability: hasUpstox,
        delayedCapability: false,
        status: hasUpstox ? 'Connected' : 'Authentication Required',
        authRequired: true,
        configured: hasUpstox,
        lastSuccessfulRequest: providerHealthTimestamps.upstox,
        limitations: hasUpstox
          ? 'Authenticated via server UPSTOX_ACCESS_TOKEN.'
          : 'Requires UPSTOX_ACCESS_TOKEN in server environment; NSE/BSE fallback uses Yahoo Delayed quotes.',
      },
      {
        id: 'twelvedata',
        role: 'US Stock & Global WebSocket Provider',
        name: 'Twelve Data Global WebSocket / REST',
        assetClasses: ['US Stocks (NASDAQ, NYSE)', 'US ETFs', 'Forex', 'Metals'],
        dataTypes: 'Entitled Real-Time WebSocket Quotes & Intraday Series',
        updateType: 'Conditional',
        dataPlan: hasTwelve ? 'API Key Configured' : 'Subscription / API Key Required',
        liveCapability: hasTwelve,
        delayedCapability: true,
        status: hasTwelve ? 'Connected' : 'Authentication Required',
        authRequired: true,
        configured: hasTwelve,
        lastSuccessfulRequest: providerHealthTimestamps.twelvedata,
        limitations: hasTwelve
          ? 'Configured via server TWELVE_DATA_API_KEY.'
          : 'Set TWELVE_DATA_API_KEY on server for real-time US equity streaming; otherwise Yahoo Delayed applies.',
      },
      {
        id: 'yahoo',
        role: 'Global Equities, Indices, Forex & Metals (Delayed)',
        name: 'Yahoo Finance Multi-Exchange Adapter',
        assetClasses: ['Indian Stocks & Indices', 'US Stocks, ETFs & Indices', 'Forex Pairs', 'Gold, Silver & Commodities'],
        dataTypes: 'Exchange-Delayed Quotes, 52W High/Low, Volume, 5Y Adjusted OHLCV Candles',
        updateType: 'Delayed',
        dataPlan: 'Public Delayed Market Feed (10–15 min delay)',
        liveCapability: false,
        delayedCapability: true,
        status: 'Verified Delayed',
        authRequired: false,
        configured: true,
        lastSuccessfulRequest: providerHealthTimestamps.yahoo,
        limitations: '15-min exchange delay on NSE/BSE/NASDAQ/NYSE equities; respects actual market hours.',
      },
      {
        id: 'amfi',
        role: 'Mutual Fund NAV Provider (Official EOD)',
        name: 'AMFI India Official NAV & MFAPI',
        assetClasses: ['Indian Mutual Funds (Direct & Regular Schemes)'],
        dataTypes: 'Official Daily Published NAV, NAV Date, 5Y+ Historical NAV Series',
        updateType: 'Daily EOD',
        dataPlan: 'Official AMFI India Daily Publication',
        liveCapability: false,
        delayedCapability: false,
        status: 'End of Day',
        authRequired: false,
        configured: true,
        lastSuccessfulRequest: providerHealthTimestamps.amfi,
        limitations: 'Mutual funds publish official End-of-Day NAV once per Indian business day; never intraday live.',
      },
      {
        id: 'logos',
        role: 'Logo & Asset Identity Verification Service',
        name: 'TradeVault Verified Logo Proxy (FMP + Parqet + CoinCap + Official Domains)',
        assetClasses: ['NSE/BSE Stocks', 'US Stocks & ETFs', 'Cryptocurrency', 'AMFI AMCs'],
        dataTypes: `HTTP-Validated Company Logos (${logoStats.verified}/${logoStats.total} verified, cached 24h)`,
        updateType: 'Daily EOD',
        dataPlan: 'Backend Verified Image Proxy + Strict Ticker/Exchange Matching',
        liveCapability: false,
        delayedCapability: true,
        status: 'Connected',
        authRequired: false,
        configured: true,
        lastSuccessfulRequest: new Date().toISOString(),
        limitations: 'Strictly keyed by exchange-qualified ticker & official domain; falls back cleanly to initials when unverified.',
      },
      {
        id: 'coingecko',
        role: 'Crypto Fundamentals & Supply Metadata',
        name: 'CoinGecko Public Metadata Feed',
        assetClasses: ['Cryptocurrency'],
        dataTypes: 'Market Capitalization, Circulating Supply, Verified Coin Metadata',
        updateType: 'Delayed',
        dataPlan: 'Public API Tier (2-min cache)',
        liveCapability: false,
        delayedCapability: true,
        status: 'Verified Delayed',
        authRequired: false,
        configured: true,
        lastSuccessfulRequest: providerHealthTimestamps.coingecko,
        limitations: 'Used alongside Binance Spot WebSocket for market cap & circulating supply.',
      },
      {
        id: 'fmp',
        role: 'Corporate Fundamentals & Financial Statements',
        name: 'Financial Modeling Prep (FMP)',
        assetClasses: ['US & Global Stocks', 'Financial Statements', 'Earnings Calendar'],
        dataTypes: 'Income Statement, Balance Sheet, Cash Flow, P/E, P/B, ROE, Earnings Calendar',
        updateType: 'Conditional',
        dataPlan: hasFmp ? 'API Key Configured' : 'API Key Required for GAAP Statements',
        liveCapability: false,
        delayedCapability: hasFmp,
        status: hasFmp ? 'Connected' : 'Authentication Required',
        authRequired: true,
        configured: hasFmp,
        lastSuccessfulRequest: providerHealthTimestamps.fmp,
        limitations: hasFmp
          ? 'Configured via server FMP_API_KEY.'
          : 'Set FMP_API_KEY in server environment to unlock GAAP statements & earnings calendar.',
      },
    ];

    res.json({
      success: true,
      providers: matrix,
      wsStreams: wsStatuses,
      sessions: getAllMarketSessions(),
      serverTime: new Date().toISOString(),
    });
  });

  /**
   * 1b. Live Market Hours & WebSocket Stream Status
   * GET /api/investment/market-status
   */
  router.get('/market-status', (_req: Request, res: Response) => {
    res.json({
      success: true,
      serverTime: Date.now(),
      sessions: getAllMarketSessions(),
      providers: marketDataWsHub.getProviderStatuses(),
      connectedClients: marketDataWsHub.getClientCount(),
    });
  });

  // Ensure Indian NSE/BSE instrument master sync runs on router startup
  indianInstrumentMaster.startScheduledSync();

  /**
   * 1c. Verified Asset Identity & Logo Registry + Coverage Audit
   * GET /api/investment/logos?warmup=1
   */
  router.get('/logos', async (req: Request, res: Response) => {
    if (req.query.warmup === '1') {
      await warmupLogoCache();
    }
    const snapshot = getLogoRegistrySnapshot();
    res.json({
      success: true,
      ...snapshot,
    });
  });

  router.get('/logos/audit', async (_req: Request, res: Response) => {
    await indianInstrumentMaster.ensureSynced();
    res.json({
      success: true,
      audit: getLogoCoverageAudit(),
    });
  });

  /**
   * 1d. Verified Logo Binary Proxy (supports ALL 8,100+ NSE/BSE stocks + global catalog)
   * GET /api/investment/logo/:assetId
   */
  router.get('/logo/:assetId', async (req: Request, res: Response) => {
    const assetId = String(req.params.assetId || '').trim();
    const asset = CATALOG_BY_ID.get(assetId) || indianInstrumentMaster.resolveAssetMetadata(assetId);
    if (!asset) {
      res.status(404).json({ success: false, error: 'Unknown asset' });
      return;
    }

    const cached = await resolveAndCacheAssetLogo(asset.id);
    if (!cached || !cached.verified || cached.buffer.byteLength === 0) {
      res.status(404).end();
      return;
    }

    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Logo-Source', cached.logoSource);
    res.send(cached.buffer);
  });

  /**
   * 1e. Complete Indian Listed Equity Universe (Paginated NSE Mainboard, NSE SME, BSE Mainboard, BSE SME)
   * GET /api/investment/india/universe?q=&exchange=ALL|NSE|BSE&board=ALL|Mainboard|SME|Newly+Listed&page=1&limit=24
   */
  router.get('/india/universe', async (req: Request, res: Response) => {
    try {
      await indianInstrumentMaster.ensureSynced();
      const q = String(req.query.q || '').trim();
      const exchange = String(req.query.exchange || 'ALL').toUpperCase() as 'ALL' | 'NSE' | 'BSE';
      const board = String(req.query.board || 'ALL') as 'ALL' | 'Mainboard' | 'SME' | 'Newly Listed';
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 24);
      const data = indianInstrumentMaster.listIndianUniverse({ q, exchange, board, page, limit });
      res.json({ success: true, ...data });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Indian universe query failed' });
    }
  });

  router.post('/india/sync', async (_req: Request, res: Response) => {
    try {
      const stats = await indianInstrumentMaster.syncMaster(true);
      res.json({ success: stats.syncStatus === 'ready', stats });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Sync failed' });
    }
  });

  /**
   * 1f. Resolve ANY Instrument Metadata by assetId / NSE symbol / BSE code / ISIN
   * GET /api/investment/instrument/:assetId
   */
  router.get('/instrument/:assetId', async (req: Request, res: Response) => {
    await indianInstrumentMaster.ensureSynced();
    const id = String(req.params.assetId || '').trim();
    const asset = indianInstrumentMaster.resolveAssetMetadata(id);
    if (!asset) {
      res.status(404).json({ success: false, error: `Instrument not found: ${id}` });
      return;
    }
    const logo = getLogoIdentityForAsset(asset);
    res.json({
      success: true,
      asset: {
        ...asset,
        logoUrl: logo.logoUrl,
        logoSource: logo.logoSource,
        logoVerified: logo.logoVerified,
      },
    });
  });

  /**
   * 1g. Complete Company Research Bundle (Performance, 18 Fundamentals, Quarterly/Yearly Financials,
   * Growth & CAGR, About Company, Shareholding, Institutional Holdings, Similar Stocks)
   * GET /api/investment/research?id=...
   */
  router.get('/research', async (req: Request, res: Response) => {
    try {
      await indianInstrumentMaster.ensureSynced();
      const id = String(req.query.id || '').trim();
      const asset = indianInstrumentMaster.resolveAssetMetadata(id);
      if (!asset) {
        res.status(404).json({ success: false, error: `Unknown asset ID: ${id}` });
        return;
      }
      const research = await fetchStockResearchBundle(asset);
      res.json({ success: true, asset, research });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Research bundle failed' });
    }
  });

  /**
   * Test live provider connectivity (Never marks connected unless real request succeeds)
   * POST /api/investment/test-provider
   */
  router.post('/test-provider', async (req: Request, res: Response) => {
    const providerId = String(req.body?.providerId || '').toLowerCase();
    try {
      if (providerId === 'logos') {
        const stats = await warmupLogoCache(['in-reliance', 'in-tcs', 'us-aapl', 'us-nvda', 'cr-btc', 'cr-doge']);
        res.json({
          success: stats.verified > 0,
          status: stats.verified > 0 ? 'Connected' : 'Provider Error',
          message: `Verified ${stats.verified}/${stats.total} sample logos (NSE, US & Crypto)`,
          testedAt: new Date().toISOString(),
        });
        return;
      }
      if (providerId === 'binance') {
        const wsStatus = marketDataWsHub.getProviderStatuses().find((s) => s.providerId === 'crypto-ws');
        const r = await fetchWithTimeout('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', {}, 5000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const d = await r.json();
        providerHealthTimestamps.binance = new Date().toISOString();
        res.json({
          success: true,
          status: wsStatus?.state === 'connected' && wsStatus.lastTickAt ? 'Verified Live' : 'Connected',
          sample: d,
          message: wsStatus?.detail || 'Binance Spot reachable',
          testedAt: providerHealthTimestamps.binance,
        });
        return;
      }
      if (providerId === 'yahoo') {
        const r = await fetchWithTimeout('https://query1.finance.yahoo.com/v8/finance/chart/AAPL?interval=1d&range=5d', {
          headers: { 'User-Agent': USER_AGENT },
        }, 6000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        providerHealthTimestamps.yahoo = new Date().toISOString();
        res.json({ success: true, status: 'Connected', testedAt: providerHealthTimestamps.yahoo });
        return;
      }
      if (providerId === 'amfi') {
        const r = await fetchWithTimeout('https://api.mfapi.in/mf/122639', {}, 6000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        providerHealthTimestamps.amfi = new Date().toISOString();
        res.json({ success: true, status: 'Connected', testedAt: providerHealthTimestamps.amfi });
        return;
      }
      if (providerId === 'coingecko') {
        const r = await fetchWithTimeout('https://api.coingecko.com/api/v3/ping', {}, 5000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        providerHealthTimestamps.coingecko = new Date().toISOString();
        res.json({ success: true, status: 'Connected', testedAt: providerHealthTimestamps.coingecko });
        return;
      }
      if (providerId === 'fmp') {
        if (!process.env.FMP_API_KEY) {
          res.json({ success: false, status: 'Authentication Required', message: 'FMP_API_KEY environment variable is not configured on the server.' });
          return;
        }
        const r = await fetchWithTimeout(`https://financialmodelingprep.com/api/v3/profile/AAPL?apikey=${process.env.FMP_API_KEY}`, {}, 6000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        providerHealthTimestamps.fmp = new Date().toISOString();
        res.json({ success: true, status: 'Connected', testedAt: providerHealthTimestamps.fmp });
        return;
      }
      if (providerId === 'twelvedata') {
        if (!process.env.TWELVE_DATA_API_KEY) {
          res.json({ success: false, status: 'Authentication Required', message: 'TWELVE_DATA_API_KEY environment variable is not configured on the server.' });
          return;
        }
        const r = await fetchWithTimeout(`https://api.twelvedata.com/price?symbol=AAPL&apikey=${process.env.TWELVE_DATA_API_KEY}`, {}, 6000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        providerHealthTimestamps.twelvedata = new Date().toISOString();
        res.json({ success: true, status: 'Connected', testedAt: providerHealthTimestamps.twelvedata });
        return;
      }
      if (providerId === 'upstox') {
        if (!process.env.UPSTOX_ACCESS_TOKEN) {
          res.json({ success: false, status: 'Authentication Required', message: 'UPSTOX_ACCESS_TOKEN environment variable is not configured on the server.' });
          return;
        }
        const r = await fetchWithTimeout('https://api.upstox.com/v2/user/profile', {
          headers: { Authorization: `Bearer ${process.env.UPSTOX_ACCESS_TOKEN}`, Accept: 'application/json' },
        }, 6000);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        providerHealthTimestamps.upstox = new Date().toISOString();
        res.json({ success: true, status: 'Connected', testedAt: providerHealthTimestamps.upstox });
        return;
      }
      res.status(400).json({ success: false, status: 'Provider Error', message: 'Unknown provider ID' });
    } catch (err: any) {
      res.json({ success: false, status: 'Provider Error', message: err?.message || 'Connection test failed' });
    }
  });

  /**
   * 2. Catalog endpoint
   * GET /api/investment/catalog
   */
  router.get('/catalog', (_req: Request, res: Response) => {
    res.json({ success: true, assets: INVESTMENT_ASSET_CATALOG });
  });

  /**
   * 3. Batch Quotes across asset classes or specific IDs (supports ALL 8,100+ NSE/BSE stocks + global catalog)
   * GET /api/investment/quotes?assetClass=...&ids=...
   */
  router.get('/quotes', async (req: Request, res: Response) => {
    try {
      const idsParam = (req.query.ids as string) || '';
      const assetClassParam = (req.query.assetClass as string) || '';

      let targets: AssetMetadata[] = INVESTMENT_ASSET_CATALOG;
      if (idsParam) {
        await indianInstrumentMaster.ensureSynced();
        const ids = idsParam.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 150);
        targets = ids
          .map((id) => CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id))
          .filter(Boolean) as AssetMetadata[];
      } else if (assetClassParam && assetClassParam !== 'all') {
        const classSet = new Set(assetClassParam.split(',').map((s) => s.trim()));
        targets = INVESTMENT_ASSET_CATALOG.filter((a) => classSet.has(a.assetClass));
      }

      const cryptos = targets.filter((a) => a.assetClass === 'crypto');
      const mfs = targets.filter((a) => a.assetClass === 'mutual_fund');
      const yahooTargets = targets.filter((a) => a.assetClass !== 'crypto' && a.assetClass !== 'mutual_fund');

      const [cryptoQuotes, mfQuotes, yahooQuotes] = await Promise.all([
        cryptos.length > 0 ? fetchCryptoBatchQuotes(cryptos) : Promise.resolve([]),
        mfs.length > 0 ? fetchMutualFundQuotes(mfs) : Promise.resolve([]),
        yahooTargets.length > 0 ? runInBatches(yahooTargets, 12, fetchYahooQuote) : Promise.resolve([]),
      ]);

      const allQuotes = [...cryptoQuotes, ...mfQuotes, ...yahooQuotes];
      res.json({
        success: true,
        count: allQuotes.length,
        fetchedAt: new Date().toISOString(),
        quotes: allQuotes,
      });
    } catch (err: any) {
      console.error('Investment batch quotes error:', err);
      res.status(500).json({ success: false, error: err?.message || 'Failed to fetch market quotes' });
    }
  });

  /**
   * 4. Historical OHLCV / NAV Bars + Computed Performance Metrics (supports dynamic Indian NSE/BSE stocks + custom intervals)
   * GET /api/investment/history?id=...&range=1y&interval=1d
   */
  router.get('/history', async (req: Request, res: Response) => {
    try {
      await indianInstrumentMaster.ensureSynced();
      const id = String(req.query.id || '').trim();
      const range = String(req.query.range || '1y').trim();
      const interval = String(req.query.interval || '').trim() || undefined;
      const asset = CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id);

      if (!asset) {
        res.status(404).json({ success: false, error: `Unknown asset ID: ${id}` });
        return;
      }

      const { bars, source } = await fetchHistoricalBarsForAsset(asset, range, interval);
      const metrics = computePerformanceMetrics(bars);

      res.json({
        success: true,
        asset,
        range,
        interval: interval || 'auto',
        source,
        count: bars.length,
        bars,
        metrics,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'History retrieval failed' });
    }
  });

  /**
   * 5. Five-Year Historical Performance & Volatility Rankings Engine (Part 8)
   * GET /api/investment/analytics/rankings?group=indian_equity|us_equity|mutual_fund|crypto|metal|forex
   */
  router.get('/analytics/rankings', async (req: Request, res: Response) => {
    try {
      const group = String(req.query.group || 'indian_equity').trim();
      const cached = rankingsMemoryCache.get(group);
      if (cached && cached.expiresAt > Date.now()) {
        res.json({ success: true, group, cached: true, ...cached });
        return;
      }

      let targets = INVESTMENT_ASSET_CATALOG.filter((a) => {
        if (group === 'indian_equity') return a.assetClass === 'indian_equity';
        if (group === 'us_equity') return a.assetClass === 'us_equity' || a.assetClass === 'us_etf';
        if (group === 'mutual_fund') return a.assetClass === 'mutual_fund';
        if (group === 'crypto') return a.assetClass === 'crypto';
        if (group === 'metal') return a.assetClass === 'metal' || a.assetClass === 'commodity';
        if (group === 'forex') return a.assetClass === 'forex';
        return a.assetClass === group;
      }).slice(0, 18);

      // Fetch benchmark 5Y return where applicable
      let benchmarkReturn: number | null = null;
      let benchmarkName = 'None';
      if (group === 'indian_equity' || group === 'mutual_fund') {
        const bAsset = CATALOG_BY_ID.get('idx-nifty50');
        if (bAsset) {
          const bHist = await fetchHistoricalBarsForAsset(bAsset, '5y');
          const bMetrics = computePerformanceMetrics(bHist.bars);
          benchmarkReturn = bMetrics?.totalReturnPct ?? null;
          benchmarkName = 'NIFTY 50';
        }
      } else if (group === 'us_equity') {
        const bAsset = CATALOG_BY_ID.get('idx-sp500');
        if (bAsset) {
          const bHist = await fetchHistoricalBarsForAsset(bAsset, '5y');
          const bMetrics = computePerformanceMetrics(bHist.bars);
          benchmarkReturn = bMetrics?.totalReturnPct ?? null;
          benchmarkName = 'S&P 500';
        }
      }

      const analyzed = await runInBatches(targets, 4, async (asset) => {
        const { bars, source } = await fetchHistoricalBarsForAsset(asset, '5y');
        const m = computePerformanceMetrics(bars, benchmarkReturn ?? undefined);
        if (!m) {
          return {
            asset,
            analytics: {
              symbol: asset.symbol,
              totalReturnPct: 0,
              cagrPct: 0,
              annualizedVolatilityPct: 0,
              maxDrawdownPct: 0,
              spanYears: 0,
              startDate: '',
              endDate: '',
              dataPoints: 0,
              bestYear: null,
              worstYear: null,
              atr14: null,
              benchmarkRelativePct: null,
              dataCompleteness: 'insufficient',
              provider: source,
              riskLabel: 'Data Insufficient',
            } as PerformanceAnalytics,
          };
        }

        const is5yComplete = m.spanYears >= 4.5 && m.dataPoints >= 150;
        let riskLabel: PerformanceAnalytics['riskLabel'] = 'Moderate Historical Volatility';
        if (!is5yComplete && m.dataPoints < 60) {
          riskLabel = 'Data Insufficient';
        } else if (m.annualizedVolatilityPct < 18) {
          riskLabel = 'Historically Lower Volatility';
        } else if (m.annualizedVolatilityPct >= 35) {
          riskLabel = 'High Historical Volatility';
        }

        return {
          asset,
          analytics: {
            symbol: asset.symbol,
            ...m,
            dataCompleteness: is5yComplete ? 'complete_5y' : 'partial',
            provider: source,
            riskLabel,
          } as PerformanceAnalytics,
        };
      });

      const payload = {
        items: analyzed,
        benchmarkReturn,
        benchmarkName,
        computedAt: new Date().toISOString(),
        survivorshipNote:
          'Historical rankings are calculated over active catalog instruments only (survivorship bias applies). Past 5-year performance does not guarantee future returns.',
      };

      rankingsMemoryCache.set(group, { ...payload, expiresAt: Date.now() + 60 * 60 * 1000 });
      res.json({ success: true, group, cached: false, ...payload });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Failed to compute 5-year rankings' });
    }
  });

  /**
   * 6. Universal Asset Search across Complete Indian NSE/BSE Master (8,100+ equities) + Global Catalog
   * GET /api/investment/search?q=...&assetClass=...&exchange=...&board=...&page=1&limit=30
   */
  router.get('/search', async (req: Request, res: Response) => {
    try {
      await indianInstrumentMaster.ensureSynced();
      const q = String(req.query.q || '').trim();
      const assetClass = String(req.query.assetClass || 'all').trim();
      const exchange = String(req.query.exchange || 'ALL').trim();
      const board = String(req.query.board || 'ALL').trim();
      const page = Number(req.query.page || 1);
      const limit = Number(req.query.limit || 30);

      const searchData = indianInstrumentMaster.search({
        q,
        assetClass,
        exchange,
        board,
        page,
        limit,
      });

      // Return both InvestmentInstrument shape (assetId) and backward-compatible id field
      const results = searchData.results.map((item) => ({
        ...item,
        id: item.assetId,
      }));

      res.json({
        success: true,
        query: q,
        total: searchData.total,
        page: searchData.page,
        limit: searchData.limit,
        lastSyncAt: searchData.lastSyncAt,
        results,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Search failed' });
    }
  });

  /**
   * 7. Company Profile, Fundamentals, Financial Statements & Verified Logo (Features 49, 50, 51, 18)
   * GET /api/investment/profile?id=...
   */
  router.get('/profile', async (req: Request, res: Response) => {
    try {
      await indianInstrumentMaster.ensureSynced();
      const id = String(req.query.id || '').trim();
      const asset = CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id);
      if (!asset) {
        res.status(404).json({ success: false, error: 'Asset not found in verified directory' });
        return;
      }

      const fmpKey = process.env.FMP_API_KEY;
      const cleanTicker = asset.symbol.replace('.NS', '').replace('.BO', '');

      if (fmpKey && (asset.assetClass === 'us_equity' || asset.assetClass === 'indian_equity')) {
        const fmpSym = asset.assetClass === 'indian_equity' ? asset.providerSymbol : cleanTicker;
        try {
          const [profRes, incRes, balRes, cfRes, kmRes] = await Promise.all([
            fetchWithTimeout(`https://financialmodelingprep.com/api/v3/profile/${fmpSym}?apikey=${fmpKey}`, {}, 6000),
            fetchWithTimeout(`https://financialmodelingprep.com/api/v3/income-statement/${fmpSym}?limit=4&apikey=${fmpKey}`, {}, 6000),
            fetchWithTimeout(`https://financialmodelingprep.com/api/v3/balance-sheet-statement/${fmpSym}?limit=4&apikey=${fmpKey}`, {}, 6000),
            fetchWithTimeout(`https://financialmodelingprep.com/api/v3/cash-flow-statement/${fmpSym}?limit=4&apikey=${fmpKey}`, {}, 6000),
            fetchWithTimeout(`https://financialmodelingprep.com/api/v3/key-metrics-ttm/${fmpSym}?apikey=${fmpKey}`, {}, 6000),
          ]);
          const prof = profRes.ok ? (await profRes.json())?.[0] : null;
          const inc = incRes.ok ? await incRes.json() : [];
          const bal = balRes.ok ? await balRes.json() : [];
          const cf = cfRes.ok ? await cfRes.json() : [];
          const km = kmRes.ok ? (await kmRes.json())?.[0] : null;

          if (prof) {
            providerHealthTimestamps.fmp = new Date().toISOString();
            const response: CompanyProfileResponse = {
              symbol: asset.symbol,
              name: prof.companyName || asset.name,
              exchange: prof.exchangeShortName || asset.exchange,
              sector: prof.sector || asset.sector,
              industry: prof.industry || asset.industry,
              country: prof.country || (asset.currency === 'INR' ? 'India' : 'United States'),
              website: prof.website || asset.website,
              description: prof.description || asset.description,
              marketCap: prof.mktCap || null,
              currency: prof.currency || asset.currency,
              logoUrl: prof.image || null,
              logoSource: prof.image ? 'Financial Modeling Prep' : 'Initials Fallback',
              peRatio: km?.peRatioTTM ?? null,
              pbRatio: km?.pbRatioTTM ?? null,
              psRatio: km?.priceToSalesRatioTTM ?? null,
              evEbitda: km?.enterpriseValueOverEBITDATTM ?? null,
              debtToEquity: km?.debtToEquityTTM ?? null,
              roe: km?.roeTTM ? km.roeTTM * 100 : null,
              roce: km?.roicTTM ? km.roicTTM * 100 : null,
              operatingMargin: null,
              netMargin: null,
              freeCashFlow: km?.freeCashFlowPerShareTTM ?? null,
              provider: 'Financial Modeling Prep (FMP)',
              financialStatementsAvailable: Array.isArray(inc) && inc.length > 0,
              incomeStatements: Array.isArray(inc) ? inc : [],
              balanceSheets: Array.isArray(bal) ? bal : [],
              cashFlows: Array.isArray(cf) ? cf : [],
            };
            res.json({ success: true, profile: response });
            return;
          }
        } catch (err) {
          console.warn('FMP profile error:', err);
        }
      }

      // Honest fallback without FMP key: catalog metadata + verified logo identity + clear note on GAAP statements
      const logoIdentity = getLogoIdentityForAsset(asset);
      const profile: CompanyProfileResponse = {
        symbol: asset.symbol,
        name: asset.name,
        exchange: asset.exchange,
        micCode: asset.micCode,
        isin: asset.isin,
        sector: asset.sector,
        industry: asset.industry,
        country: asset.currency === 'INR' ? 'India' : asset.assetClass === 'crypto' ? 'Decentralized' : 'United States / Global',
        website: asset.website,
        description: asset.description,
        currency: asset.currency,
        logoUrl: logoIdentity.logoUrl,
        logoSource: logoIdentity.logoSource,
        logoVerified: logoIdentity.logoVerified,
        provider: 'TradeVault Verified Catalog + Quote Feed',
        financialStatementsAvailable: false,
        statementsReason:
          'Full GAAP/IFRS Income Statement, Balance Sheet, Cash Flow, and institutional ratios require an FMP_API_KEY configured in server environment settings.',
      };

      res.json({ success: true, profile });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Profile fetch error' });
    }
  });

  /**
   * 8. US Earnings & Corporate Events Calendar (Feature 18)
   * GET /api/investment/earnings
   */
  router.get('/earnings', async (_req: Request, res: Response) => {
    const fmpKey = process.env.FMP_API_KEY;
    if (!fmpKey) {
      res.json({
        success: true,
        available: false,
        provider: 'Financial Modeling Prep (Not Configured)',
        reason: 'Confirmed earnings announcements, dividend ex-dates, and stock split events require an active FMP_API_KEY on the backend.',
        events: [],
      });
      return;
    }

    try {
      const from = new Date().toISOString().split('T')[0];
      const toDate = new Date(Date.now() + 30 * 86400 * 1000).toISOString().split('T')[0];
      const [eRes, dRes] = await Promise.all([
        fetchWithTimeout(`https://financialmodelingprep.com/api/v3/earning_calendar?from=${from}&to=${toDate}&apikey=${fmpKey}`, {}, 7000),
        fetchWithTimeout(`https://financialmodelingprep.com/api/v3/stock_dividend_calendar?from=${from}&to=${toDate}&apikey=${fmpKey}`, {}, 7000),
      ]);
      const earnings = eRes.ok ? await eRes.json() : [];
      const dividends = dRes.ok ? await dRes.json() : [];
      providerHealthTimestamps.fmp = new Date().toISOString();
      res.json({
        success: true,
        available: true,
        provider: 'Financial Modeling Prep (FMP)',
        events: [
          ...(Array.isArray(earnings) ? earnings.slice(0, 25).map((e: any) => ({ ...e, eventType: 'Earnings', confirmed: !!e.eps })) : []),
          ...(Array.isArray(dividends) ? dividends.slice(0, 20).map((d: any) => ({ ...d, eventType: 'Dividend', confirmed: true })) : []),
        ],
      });
    } catch (err: any) {
      res.json({ success: false, available: false, reason: err?.message || 'Earnings feed error', events: [] });
    }
  });

  /**
   * 9. Institutional Market Intelligence Pulse (Indian & Global Indices, India VIX, Sector Breadth & Macro)
   * GET /api/investment/market-intelligence
   */
  router.get('/market-intelligence', async (_req: Request, res: Response) => {
    try {
      const indexIds = [
        'idx-nifty50',
        'idx-sensex',
        'idx-niftybank',
        'idx-niftymid',
        'idx-niftysmall',
        'idx-indiavix',
        'idx-niftyit',
        'idx-sp500',
        'idx-nasdaq',
      ];
      const indexAssets = indexIds
        .map((id) => CATALOG_BY_ID.get(id))
        .filter(Boolean) as AssetMetadata[];

      const indianEquities = INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity');
      const [indexQuotes, stockQuotes] = await Promise.all([
        runInBatches(indexAssets, 9, fetchYahooQuote),
        runInBatches(indianEquities.slice(0, 50), 12, fetchYahooQuote),
      ]);

      // Compute authentic sector heatmap & advance/decline breadth ONLY from retrieved quotes
      const sectorStats = new Map<string, { sector: string; count: number; validCount: number; advancers: number; decliners: number; sumChangePct: number }>();
      let totalValid = 0;
      let totalAdvancers = 0;
      let totalDecliners = 0;
      let totalUnchanged = 0;

      for (const q of stockQuotes) {
        if (q.price === null || q.changePercent === null) continue;
        totalValid++;
        if (q.changePercent > 0) totalAdvancers++;
        else if (q.changePercent < 0) totalDecliners++;
        else totalUnchanged++;

        const sec = q.sector || 'Other';
        const cur = sectorStats.get(sec) || {
          sector: sec,
          count: 0,
          validCount: 0,
          advancers: 0,
          decliners: 0,
          sumChangePct: 0,
        };
        cur.count++;
        cur.validCount++;
        cur.sumChangePct += q.changePercent;
        if (q.changePercent > 0) cur.advancers++;
        else if (q.changePercent < 0) cur.decliners++;
        sectorStats.set(sec, cur);
      }

      const sectors = Array.from(sectorStats.values())
        .map((s) => ({
          sector: s.sector,
          stockCount: s.validCount,
          advancers: s.advancers,
          decliners: s.decliners,
          avgChangePct: s.validCount > 0 ? Number((s.sumChangePct / s.validCount).toFixed(2)) : 0,
        }))
        .sort((a, b) => b.avgChangePct - a.avgChangePct);

      const todayStr = new Date().toISOString().split('T')[0];
      const upcomingEconomicEvents = getUpcomingEvents(todayStr, 10);

      res.json({
        success: true,
        fetchedAt: new Date().toISOString(),
        indices: indexQuotes,
        breadth: {
          universeLabel: 'Curated NSE Large & Mid Benchmark Sample (50 stocks)',
          totalEvaluated: totalValid,
          advancers: totalAdvancers,
          decliners: totalDecliners,
          unchanged: totalUnchanged,
          advanceDeclineRatio:
            totalDecliners > 0 ? Number((totalAdvancers / totalDecliners).toFixed(2)) : totalAdvancers,
        },
        sectors,
        stockSample: stockQuotes,
        upcomingEconomicEvents,
        macroFeeds: {
          fiiDii: {
            available: false,
            status: 'DATA UNAVAILABLE',
            reason: 'Daily NSE/CDSL provisional FII & DII cash flow feed is not connected in this runtime without an exchange/NSDL data subscription.',
          },
          rbiPolicy: {
            available: false,
            status: 'DATA UNAVAILABLE',
            reason: 'Live RBI MPC press release & policy rate feed is not connected; see Economic Calendar for scheduled central bank announcements.',
          },
          insiderTrades: {
            available: false,
            status: 'DATA UNAVAILABLE',
            reason: 'Exchange SAST / Insider Regulation 7(2) bulk/block disclosure feed requires an authorized NSE/BSE corporate filings subscription.',
          },
        },
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Market intelligence failed' });
    }
  });

  /**
   * 10. Curated Indian Screener & Factor Matrix (with NIFTY 50 / Next 50 / 100 / 200 / 500 membership tags)
   * GET /api/investment/india/curated
   */
  router.get('/india/curated', async (_req: Request, res: Response) => {
    try {
      const equities = INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity');
      const quotes = await runInBatches(equities, 12, fetchYahooQuote);
      const quoteById = new Map(quotes.map((q) => [q.id, q]));

      // Curated Nifty 50 / Next 50 classification matching official index constituents within our 70-stock catalog
      const nifty50Set = new Set([
        'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN', 'ITC', 'BHARTIARTL',
        'LT', 'TATAMOTORS', 'SUNPHARMA', 'MARUTI', 'TATASTEEL', 'HINDALCO', 'AXISBANK',
        'KOTAKBANK', 'BAJFINANCE', 'BAJAJFINSV', 'SHRIRAMFIN', 'HCLTECH', 'WIPRO', 'TECHM',
        'M&M', 'HEROMOTOCO', 'EICHERMOT', 'BAJAJ-AUTO', 'JSWSTEEL', 'COALINDIA', 'NTPC',
        'POWERGRID', 'ONGC', 'BPCL', 'ADANIPORTS', 'ADANIENT', 'ULTRACEMCO', 'GRASIM',
        'ASIANPAINT', 'TITAN', 'DRREDDY', 'CIPLA', 'APOLLOHOSP', 'HINDUNILVR', 'BEL',
        'NESTLEIND', 'BRITANNIA', 'TATACONSUM', 'SBILIFE', 'HDFCLIFE', 'INDUSINDBK', 'TRENT',
      ]);
      const niftyNext50Set = new Set([
        'LTIM', 'INDIGO', 'TVSMOTOR', 'IOC', 'DMART', 'DIVISLAB', 'HAL', 'GAIL',
        'VEDL', 'PIDILITIND', 'HAVELLS', 'SIEMENS', 'DLF', 'JIOFIN',
      ]);

      const rows = equities.map((asset) => {
        const indices: string[] = ['NIFTY 500', 'NIFTY 200'];
        if (nifty50Set.has(asset.symbol)) {
          indices.push('NIFTY 50', 'NIFTY 100');
        } else if (niftyNext50Set.has(asset.symbol)) {
          indices.push('NIFTY NEXT 50', 'NIFTY 100');
        }
        return {
          asset,
          indices,
          quote: quoteById.get(asset.id) || null,
        };
      });

      res.json({
        success: true,
        count: rows.length,
        fetchedAt: new Date().toISOString(),
        rows,
      });
    } catch (err: any) {
      res.status(500).json({ success: false, error: err?.message || 'Curated Indian equities failed' });
    }
  });

  /**
   * 11. AI Investment Advisor (Grounded in retrieved quotes, fundamentals, and user portfolio context)
   * POST /api/investment/ai/advisor
   */
  router.post('/ai/advisor', async (req: Request, res: Response) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) {
        res.status(400).json({ success: false, error: 'Question is required.' });
        return;
      }

      const focusAssetId = String(req.body?.focusAssetId || '').trim();
      const contextAssetIds: string[] = Array.isArray(req.body?.assetIds)
        ? req.body.assetIds.slice(0, 15).map(String)
        : [];
      const portfolioSummary = req.body?.portfolioSummary || null;
      const history = Array.isArray(req.body?.history) ? req.body.history : [];

      await indianInstrumentMaster.ensureSynced();

      // Auto-detect mentioned tickers in user's question from curated catalog
      const upperQ = question.toUpperCase();
      const detectedIds = new Set<string>(contextAssetIds);
      if (focusAssetId) detectedIds.add(focusAssetId);
      for (const a of INVESTMENT_ASSET_CATALOG) {
        if (a.symbol.length >= 2 && upperQ.includes(a.symbol.toUpperCase())) {
          detectedIds.add(a.id);
        }
      }
      if (detectedIds.size === 0) {
        ['idx-nifty50', 'idx-sensex', 'in-reliance', 'in-tcs'].forEach((id) => detectedIds.add(id));
      }

      const targetAssets = Array.from(detectedIds)
        .slice(0, 15)
        .map((id) => CATALOG_BY_ID.get(id) || indianInstrumentMaster.resolveAssetMetadata(id))
        .filter(Boolean) as AssetMetadata[];

      const cryptos = targetAssets.filter((a) => a.assetClass === 'crypto');
      const mfs = targetAssets.filter((a) => a.assetClass === 'mutual_fund');
      const yahooTargets = targetAssets.filter((a) => a.assetClass !== 'crypto' && a.assetClass !== 'mutual_fund');

      const [cq, mq, yq] = await Promise.all([
        cryptos.length ? fetchCryptoBatchQuotes(cryptos) : Promise.resolve([]),
        mfs.length ? fetchMutualFundQuotes(mfs) : Promise.resolve([]),
        yahooTargets.length ? runInBatches(yahooTargets, 8, fetchYahooQuote) : Promise.resolve([]),
      ]);
      const quotesContext = [...cq, ...mq, ...yq];

      let researchContext = null;
      const primaryAsset = focusAssetId
        ? CATALOG_BY_ID.get(focusAssetId) || indianInstrumentMaster.resolveAssetMetadata(focusAssetId)
        : targetAssets.find((a) => a.assetClass === 'indian_equity' || a.assetClass === 'us_equity') || null;
      if (primaryAsset && (primaryAsset.assetClass === 'indian_equity' || primaryAsset.assetClass === 'us_equity')) {
        researchContext = await fetchStockResearchBundle(primaryAsset).catch(() => null);
      }

      const advisorResult = await runAiInvestmentAdvisor({
        question,
        portfolioSummary,
        quotesContext,
        researchContext,
        history,
      });

      res.json({
        success: true,
        result: advisorResult,
        contextAssetSymbols: targetAssets.map((a) => a.symbol),
      });
    } catch (err: any) {
      res.status(503).json({
        success: false,
        error: err?.message || 'AI Investment Advisor unavailable.',
      });
    }
  });

  /**
   * 12. AI Natural Language Stock Screener
   * POST /api/investment/ai/screener
   */
  router.post('/ai/screener', async (req: Request, res: Response) => {
    try {
      const prompt = String(req.body?.prompt || '').trim();
      if (!prompt) {
        res.status(400).json({ success: false, error: 'Screening query prompt is required.' });
        return;
      }

      const sectors = Array.from(
        new Set(
          INVESTMENT_ASSET_CATALOG.filter((a) => a.sector).map((a) => a.sector as string)
        )
      );

      const filters = await runAiStockScreener({ prompt, availableSectors: sectors });
      res.json({ success: true, filters });
    } catch (err: any) {
      res.status(503).json({
        success: false,
        error: err?.message || 'AI Stock Screener unavailable.',
      });
    }
  });

  /**
   * 13. AI Company Research Summary
   * POST /api/investment/ai/research-summary
   */
  router.post('/ai/research-summary', async (req: Request, res: Response) => {
    try {
      await indianInstrumentMaster.ensureSynced();
      const assetId = String(req.body?.assetId || '').trim();
      const asset = CATALOG_BY_ID.get(assetId) || indianInstrumentMaster.resolveAssetMetadata(assetId);
      if (!asset) {
        res.status(404).json({ success: false, error: 'Unknown instrument ID.' });
        return;
      }
      const [research, quote] = await Promise.all([
        fetchStockResearchBundle(asset),
        fetchYahooQuote(asset).catch(() => null),
      ]);
      const summary = await runAiResearchSummary({ asset, research, quote });
      res.json({ success: true, summary });
    } catch (err: any) {
      res.status(503).json({
        success: false,
        error: err?.message || 'AI Research Summary unavailable.',
      });
    }
  });

  return router;
}
