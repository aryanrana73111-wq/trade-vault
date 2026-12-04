import {
  AssetMetadata,
  FieldStatus,
  FinancialField,
  FinancialStatementPeriod,
  InstitutionalHoldingRow,
  StockResearchBundle,
} from '../../types/investment';
import { indianInstrumentMaster } from './indianInstrumentMaster';

/**
 * Real Fundamental Data, Financial Statements & Shareholding Mapping Engine
 *
 * Root Cause Fixed:
 * Yahoo Finance v10/finance/quoteSummary returned HTTP 401 without an authenticated
 * session cookie + crumb handshake (fc.yahoo.com -> v1/test/getcrumb).
 *
 * This service maintains a cached server-side Yahoo cookie+crumb session, queries both:
 *  1) v10/finance/quoteSummary (Profile, Valuation, Key Stats, Financial Data, Holders)
 *  2) ws/fundamentals-timeseries (4Y Annual + 5Q Quarterly Income & Balance Sheet items)
 * and merges official NSE exchange metadata (Face Value, Listing Date, ISIN, BSE Scrip Code).
 *
 * Every field is wrapped in FinancialField<T> with exact source, unit, period, and honest status.
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

interface YahooAuthSession {
  cookie: string;
  crumb: string;
  fetchedAt: number;
}

let yahooSession: YahooAuthSession | null = null;
let inflightAuth: Promise<YahooAuthSession | null> | null = null;
const SESSION_TTL_MS = 30 * 60 * 1000;

interface CachedBundle {
  bundle: StockResearchBundle;
  expiresAt: number;
}
const researchCache = new Map<string, CachedBundle>();
const RESEARCH_CACHE_TTL_MS = 15 * 60 * 1000; // 15 min cache for fundamentals/statements

async function getYahooSession(forceRefresh = false): Promise<YahooAuthSession | null> {
  if (!forceRefresh && yahooSession && Date.now() - yahooSession.fetchedAt < SESSION_TTL_MS) {
    return yahooSession;
  }
  if (inflightAuth) return inflightAuth;

  inflightAuth = (async () => {
    try {
      const r1 = await fetch('https://fc.yahoo.com', {
        headers: { 'User-Agent': UA, Accept: '*/*' },
        redirect: 'manual',
      });
      const rawCookies: string[] =
        typeof (r1.headers as any).getSetCookie === 'function'
          ? (r1.headers as any).getSetCookie()
          : [r1.headers.get('set-cookie') || ''];
      const cookie = rawCookies
        .map((c) => c.split(';')[0].trim())
        .filter(Boolean)
        .join('; ');

      const r2 = await fetch('https://query1.finance.yahoo.com/v1/test/getcrumb', {
        headers: { 'User-Agent': UA, Cookie: cookie },
      });
      if (!r2.ok) return null;
      const crumb = (await r2.text()).trim();
      if (!crumb) return null;

      yahooSession = { cookie, crumb, fetchedAt: Date.now() };
      return yahooSession;
    } catch {
      return null;
    } finally {
      inflightAuth = null;
    }
  })();

  return inflightAuth;
}

export function calculateCAGR(
  beginningValue: number,
  endingValue: number,
  years: number
): number | null {
  if (
    beginningValue <= 0 ||
    endingValue <= 0 ||
    years <= 0 ||
    !Number.isFinite(beginningValue) ||
    !Number.isFinite(endingValue) ||
    !Number.isFinite(years)
  ) {
    return null;
  }
  return (Math.pow(endingValue / beginningValue, 1 / years) - 1) * 100;
}

function rawNum(obj: any): number | null {
  if (obj === null || obj === undefined) return null;
  if (typeof obj === 'number') return Number.isFinite(obj) ? obj : null;
  if (typeof obj === 'object' && typeof obj.raw === 'number' && Number.isFinite(obj.raw)) {
    return obj.raw;
  }
  return null;
}

function makeField<T>(
  value: T | null,
  opts: {
    unit?: string;
    period?: string;
    source?: string;
    asOf?: string | null;
    missingStatus?: FieldStatus;
    missingReason?: string;
    isCalculated?: boolean;
  } = {}
): FinancialField<T> {
  if (value !== null && value !== undefined && !(typeof value === 'number' && !Number.isFinite(value))) {
    return {
      value,
      unit: opts.unit,
      period: opts.period,
      source: opts.source,
      asOf: opts.asOf ?? null,
      status: 'available',
      isCalculated: opts.isCalculated,
    };
  }
  return {
    value: null,
    unit: opts.unit,
    period: opts.period,
    source: opts.source,
    asOf: opts.asOf ?? null,
    status: opts.missingStatus || 'not_disclosed',
    explanation: opts.missingReason || 'Not disclosed by provider for this security.',
    isCalculated: opts.isCalculated,
  };
}

function formatQuarterLabel(asOfDate: string): string {
  const d = new Date(asOfDate);
  if (Number.isNaN(d.getTime())) return asOfDate;
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${monthNames[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function formatFyLabel(asOfDate: string): string {
  const d = new Date(asOfDate);
  if (Number.isNaN(d.getTime())) return asOfDate;
  const yr = d.getUTCFullYear();
  const m = d.getUTCMonth() + 1;
  return m === 3 ? `FY${yr}` : `FY${yr} (${asOfDate.slice(0, 7)})`;
}

interface TimeseriesPoint {
  asOfDate: string;
  value: number;
}

function extractTimeseriesMap(tsJson: any): Record<string, TimeseriesPoint[]> {
  const out: Record<string, TimeseriesPoint[]> = {};
  const results = tsJson?.timeseries?.result || [];
  for (const item of results) {
    const key = item?.meta?.type?.[0];
    if (!key) continue;
    const arr = item[key];
    if (!Array.isArray(arr)) continue;
    const points: TimeseriesPoint[] = [];
    for (const row of arr) {
      const v = rawNum(row?.reportedValue);
      if (row?.asOfDate && v !== null) {
        points.push({ asOfDate: String(row.asOfDate), value: v });
      }
    }
    points.sort((a, b) => a.asOfDate.localeCompare(b.asOfDate));
    out[key] = points;
  }
  return out;
}

function buildStatementPeriods(
  tsMap: Record<string, TimeseriesPoint[]>,
  prefix: 'annual' | 'quarterly',
  currency: string
): FinancialStatementPeriod[] {
  const revPts = tsMap[`${prefix}TotalRevenue`] || [];
  const opExpPts = tsMap[`${prefix}OperatingExpense`] || [];
  const opIncPts = tsMap[`${prefix}OperatingIncome`] || [];
  const ebitdaPts = tsMap[`${prefix}EBITDA`] || [];
  const netIncPts = tsMap[`${prefix}NetIncome`] || [];
  const epsPts = tsMap[`${prefix}DilutedEPS`] || [];

  const dateSet = new Set<string>();
  [revPts, opIncPts, netIncPts, epsPts].forEach((list) =>
    list.forEach((p) => dateSet.add(p.asOfDate))
  );

  const byDate = (list: TimeseriesPoint[], d: string) =>
    list.find((p) => p.asOfDate === d)?.value ?? null;

  const dates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  return dates.map((date) => {
    const revenue = byDate(revPts, date);
    const operatingProfit = byDate(opIncPts, date);
    const operatingExpensesRaw = byDate(opExpPts, date);
    const operatingExpenses =
      operatingExpensesRaw !== null
        ? operatingExpensesRaw
        : revenue !== null && operatingProfit !== null
          ? revenue - operatingProfit
          : null;
    const ebitda = byDate(ebitdaPts, date);
    const netProfit = byDate(netIncPts, date);
    const eps = byDate(epsPts, date);

    const operatingMarginPct =
      revenue && revenue > 0 && operatingProfit !== null
        ? Number(((operatingProfit / revenue) * 100).toFixed(2))
        : null;
    const netProfitMarginPct =
      revenue && revenue > 0 && netProfit !== null
        ? Number(((netProfit / revenue) * 100).toFixed(2))
        : null;

    return {
      periodLabel: prefix === 'annual' ? formatFyLabel(date) : formatQuarterLabel(date),
      asOfDate: date,
      basis: 'Consolidated',
      currency,
      revenue,
      operatingExpenses,
      operatingProfit,
      ebitda,
      netProfit,
      eps,
      operatingMarginPct,
      netProfitMarginPct,
    };
  });
}

function computeSeriesGrowth(
  periods: FinancialStatementPeriod[],
  extractor: (p: FinancialStatementPeriod) => number | null,
  yearsBack: number,
  source: string
): FinancialField<number> {
  const valid = periods.filter((p) => extractor(p) !== null);
  if (valid.length < 2) {
    return makeField<number>(null, {
      unit: '%',
      source,
      missingStatus: 'unsupported',
      missingReason: `Insufficient historical financial filings for ${yearsBack}Y calculation.`,
      isCalculated: true,
    });
  }

  const latest = valid[valid.length - 1];
  const latestVal = extractor(latest)!;
  // Find point closest to yearsBack before latest
  const latestYear = Number(latest.asOfDate.slice(0, 4));
  const targetYear = latestYear - yearsBack;

  let base = valid.find((p) => Number(p.asOfDate.slice(0, 4)) === targetYear);
  if (!base && yearsBack === 1) {
    base = valid[valid.length - 2];
  } else if (!base && yearsBack === 3 && valid.length >= 4) {
    base = valid[valid.length - 4];
  } else if (!base && yearsBack === 5 && valid.length >= 6) {
    base = valid[0];
  }

  if (!base || base.asOfDate === latest.asOfDate) {
    return makeField<number>(null, {
      unit: '%',
      source,
      missingStatus: 'unsupported',
      missingReason: `Provider history covers ${valid.length} annual filings; ${yearsBack}Y period not yet complete.`,
      isCalculated: true,
    });
  }

  const baseVal = extractor(base)!;
  const span = Math.max(
    1,
    Math.round(
      (Date.parse(latest.asOfDate) - Date.parse(base.asOfDate)) / (365.25 * 86400 * 1000)
    )
  );

  if (yearsBack === 1) {
    if (baseVal <= 0) {
      return makeField<number>(null, {
        unit: '%',
        period: `${base.periodLabel} → ${latest.periodLabel}`,
        source,
        asOf: latest.asOfDate,
        missingStatus: 'unsupported',
        missingReason: 'Negative or zero prior-period base; percentage growth not meaningful.',
        isCalculated: true,
      });
    }
    const pct = Number((((latestVal - baseVal) / baseVal) * 100).toFixed(2));
    return makeField<number>(pct, {
      unit: '%',
      period: `${base.periodLabel} → ${latest.periodLabel}`,
      source,
      asOf: latest.asOfDate,
      isCalculated: true,
    });
  }

  const cagr = calculateCAGR(baseVal, latestVal, span);
  if (cagr === null) {
    return makeField<number>(null, {
      unit: '%',
      period: `${base.periodLabel} → ${latest.periodLabel}`,
      source,
      asOf: latest.asOfDate,
      missingStatus: 'unsupported',
      missingReason: 'Negative or zero starting/ending earnings; CAGR not applicable.',
      isCalculated: true,
    });
  }

  return makeField<number>(Number(cagr.toFixed(2)), {
    unit: '%',
    period: `${span}Y CAGR (${base.periodLabel}–${latest.periodLabel})`,
    source,
    asOf: latest.asOfDate,
    isCalculated: true,
  });
}

export async function fetchStockResearchBundle(asset: AssetMetadata): Promise<StockResearchBundle> {
  const cached = researchCache.get(asset.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.bundle;
  }

  const nowIso = new Date().toISOString();
  const sourceName = `Yahoo Finance Authenticated Research (${asset.providerSymbol})`;

  let qsData: any = null;
  let tsMap: Record<string, TimeseriesPoint[]> = {};

  const session = await getYahooSession(false);
  if (session) {
    const modules = [
      'assetProfile',
      'summaryDetail',
      'defaultKeyStatistics',
      'financialData',
      'price',
      'majorHoldersBreakdown',
      'institutionOwnership',
      'fundOwnership',
      'earningsTrend',
    ].join(',');

    const tsTypes = [
      'annualTotalRevenue',
      'annualOperatingExpense',
      'annualOperatingIncome',
      'annualEBITDA',
      'annualNetIncome',
      'annualDilutedEPS',
      'annualTotalAssets',
      'annualCurrentLiabilities',
      'annualTotalDebt',
      'annualStockholdersEquity',
      'quarterlyTotalRevenue',
      'quarterlyOperatingExpense',
      'quarterlyOperatingIncome',
      'quarterlyEBITDA',
      'quarterlyNetIncome',
      'quarterlyDilutedEPS',
    ].join(',');

    const p1 = Math.floor(Date.now() / 1000) - 86400 * 365 * 6;
    const p2 = Math.floor(Date.now() / 1000);

    const fetchPair = async (sess: YahooAuthSession) => {
      const [qsRes, tsRes] = await Promise.all([
        fetch(
          `https://query2.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(asset.providerSymbol)}?modules=${modules}&crumb=${encodeURIComponent(sess.crumb)}`,
          { headers: { 'User-Agent': UA, Cookie: sess.cookie } }
        ),
        fetch(
          `https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(asset.providerSymbol)}?type=${tsTypes}&period1=${p1}&period2=${p2}`,
          { headers: { 'User-Agent': UA, Cookie: sess.cookie } }
        ),
      ]);
      return { qsRes, tsRes };
    };

    try {
      let { qsRes, tsRes } = await fetchPair(session);
      if (qsRes.status === 401) {
        const refreshed = await getYahooSession(true);
        if (refreshed) {
          ({ qsRes, tsRes } = await fetchPair(refreshed));
        }
      }
      if (qsRes.ok) {
        const j = await qsRes.json();
        qsData = j?.quoteSummary?.result?.[0] || null;
      }
      if (tsRes.ok) {
        const j = await tsRes.json();
        tsMap = extractTimeseriesMap(j);
      }
    } catch (err) {
      console.warn(`Fundamentals fetch warning for ${asset.providerSymbol}:`, err);
    }
  }

  const profile = qsData?.assetProfile || {};
  const summary = qsData?.summaryDetail || {};
  const stats = qsData?.defaultKeyStatistics || {};
  const fin = qsData?.financialData || {};
  const price = qsData?.price || {};
  const holders = qsData?.majorHoldersBreakdown || {};
  const fundOwn = qsData?.fundOwnership?.ownershipList || [];
  const instOwn = qsData?.institutionOwnership?.ownershipList || [];

  const currency = price?.currency || asset.currency || 'INR';

  // Dynamically enrich instrument master with discovered sector/industry/website (improves logo + peer matching!)
  if (profile?.sector || profile?.industry || profile?.website) {
    indianInstrumentMaster.enrichEntryMetadata(asset.id, {
      sector: profile.sector,
      industry: profile.industry,
      website: profile.website,
    });
  }

  // Build Yearly & Quarterly Financial Statements
  const yearly = buildStatementPeriods(tsMap, 'annual', currency);
  const quarterly = buildStatementPeriods(tsMap, 'quarterly', currency);
  const latestAnnualDate = yearly[yearly.length - 1]?.asOfDate || null;

  // Performance fields
  const openVal = rawNum(summary.open) ?? rawNum(price.regularMarketOpen);
  const dayHighVal = rawNum(summary.dayHigh) ?? rawNum(price.regularMarketDayHigh);
  const dayLowVal = rawNum(summary.dayLow) ?? rawNum(price.regularMarketDayLow);
  const prevCloseVal = rawNum(summary.previousClose) ?? rawNum(price.regularMarketPreviousClose);
  const curPriceVal = rawNum(price.regularMarketPrice) ?? rawNum(fin.currentPrice);
  const volVal = rawNum(summary.volume) ?? rawNum(price.regularMarketVolume);
  const avgVolVal = rawNum(summary.averageVolume);
  const high52Val = rawNum(summary.fiftyTwoWeekHigh);
  const low52Val = rawNum(summary.fiftyTwoWeekLow);

  let dayRangePositionPct: number | null = null;
  if (
    dayHighVal !== null &&
    dayLowVal !== null &&
    curPriceVal !== null &&
    dayHighVal > dayLowVal
  ) {
    dayRangePositionPct = Math.max(
      0,
      Math.min(100, Number((((curPriceVal - dayLowVal) / (dayHighVal - dayLowVal)) * 100).toFixed(1)))
    );
  }

  // Calculate ROCE = Annual Operating Income (EBIT) / (Total Assets - Current Liabilities) * 100
  let calculatedRoce: number | null = null;
  let roceAsOf: string | null = null;
  const annEbit = tsMap['annualOperatingIncome'] || [];
  const annAssets = tsMap['annualTotalAssets'] || [];
  const annCurrLiab = tsMap['annualCurrentLiabilities'] || [];
  if (annEbit.length > 0 && annAssets.length > 0 && annCurrLiab.length > 0) {
    const latestEbit = annEbit[annEbit.length - 1];
    const matchAssets = annAssets.find((a) => a.asOfDate === latestEbit.asOfDate);
    const matchLiab = annCurrLiab.find((l) => l.asOfDate === latestEbit.asOfDate);
    if (matchAssets && matchLiab) {
      const capitalEmployed = matchAssets.value - matchLiab.value;
      if (capitalEmployed > 0) {
        calculatedRoce = Number(((latestEbit.value / capitalEmployed) * 100).toFixed(2));
        roceAsOf = latestEbit.asOfDate;
      }
    }
  }

  // Fundamentals (all 18 mapped cleanly with exact units)
  const marketCapVal = rawNum(price.marketCap) ?? rawNum(summary.marketCap);
  const peTtmVal = rawNum(summary.trailingPE);
  const peForwardVal = rawNum(summary.forwardPE) ?? rawNum(stats.forwardPE);
  const epsTtmVal = rawNum(stats.trailingEps);
  const pbVal = rawNum(stats.priceToBook);
  const roeRaw = rawNum(fin.returnOnEquity);
  const roePct = roeRaw !== null ? Number((roeRaw * 100).toFixed(2)) : null;
  const roaRaw = rawNum(fin.returnOnAssets);
  const roaPct = roaRaw !== null ? Number((roaRaw * 100).toFixed(2)) : null;
  const evEbitdaVal = rawNum(stats.enterpriseToEbitda);
  const divYieldRaw = rawNum(summary.dividendYield);
  const divYieldPct = divYieldRaw !== null ? Number((divYieldRaw * 100).toFixed(2)) : null;
  const bookValueVal = rawNum(stats.bookValue);
  // Yahoo returns debtToEquity as percentage (e.g., 44.325 means 0.44x debt/equity)
  const dteRaw = rawNum(fin.debtToEquity);
  const dteRatio = dteRaw !== null ? Number((dteRaw / 100).toFixed(2)) : null;
  const opMarginRaw = rawNum(fin.operatingMargins);
  const opMarginPct = opMarginRaw !== null ? Number((opMarginRaw * 100).toFixed(2)) : null;
  const netMarginRaw = rawNum(fin.profitMargins);
  const netMarginPct = netMarginRaw !== null ? Number((netMarginRaw * 100).toFixed(2)) : null;
  const revGrowthRaw = rawNum(fin.revenueGrowth);
  const revGrowthPct = revGrowthRaw !== null ? Number((revGrowthRaw * 100).toFixed(2)) : null;
  const earnGrowthRaw = rawNum(fin.earningsGrowth) ?? rawNum(stats.earningsQuarterlyGrowth);
  const earnGrowthPct = earnGrowthRaw !== null ? Number((earnGrowthRaw * 100).toFixed(2)) : null;

  const faceValueVal = asset.faceValue ?? null;

  // Shareholding Breakdown (honest mapping: Yahoo provides Insiders/Promoters %, Institutions %, Institutions Count)
  const insidersRaw = rawNum(holders.insidersPercentHeld);
  const instRaw = rawNum(holders.institutionsPercentHeld);
  const instCount = rawNum(holders.institutionsCount);
  const promotersPct = insidersRaw !== null ? Number((insidersRaw * 100).toFixed(2)) : null;
  const institutionsPct = instRaw !== null ? Number((instRaw * 100).toFixed(2)) : null;
  const publicPct =
    promotersPct !== null || institutionsPct !== null
      ? Number(Math.max(0, 100 - (promotersPct || 0) - (institutionsPct || 0)).toFixed(2))
      : null;

  // Institutional / Mutual Fund Ownership rows
  const combinedHoldings: InstitutionalHoldingRow[] = [];
  for (const f of fundOwn) {
    if (!f?.organization) continue;
    combinedHoldings.push({
      holderName: f.organization,
      amcName: null,
      sharesHeld: rawNum(f.position),
      portfolioWeightPct: rawNum(f.pctHeld) !== null ? Number((rawNum(f.pctHeld)! * 100).toFixed(2)) : null,
      changePct: rawNum(f.pctChange) !== null ? Number((rawNum(f.pctChange)! * 100).toFixed(2)) : null,
      reportDate: f.reportDate?.fmt || null,
      source: 'Yahoo Finance Fund Ownership Filing',
    });
  }
  if (combinedHoldings.length === 0) {
    for (const inst of instOwn) {
      if (!inst?.organization) continue;
      combinedHoldings.push({
        holderName: inst.organization,
        amcName: null,
        sharesHeld: rawNum(inst.position),
        portfolioWeightPct: rawNum(inst.pctHeld) !== null ? Number((rawNum(inst.pctHeld)! * 100).toFixed(2)) : null,
        changePct: rawNum(inst.pctChange) !== null ? Number((rawNum(inst.pctChange)! * 100).toFixed(2)) : null,
        reportDate: inst.reportDate?.fmt || null,
        source: 'Yahoo Finance Institutional Ownership',
      });
    }
  }

  // CEO & HQ
  const officers = Array.isArray(profile.companyOfficers) ? profile.companyOfficers : [];
  const ceoObj =
    officers.find((o: any) => /ceo|chief executive|managing director|md|chairman/i.test(o?.title || '')) ||
    officers[0];
  const hqParts = [profile.city, profile.state, profile.country].filter(Boolean);

  // Similar verified peers in same sector
  const peers = indianInstrumentMaster.getSameSectorPeers(
    asset.id,
    profile.sector || asset.sector,
    asset.exchange,
    6
  );

  // Compute EPS YoY from annual filings if available
  const epsYoYField = computeSeriesGrowth(yearly, (p) => p.eps, 1, sourceName);

  const bundle: StockResearchBundle = {
    assetId: asset.id,
    symbol: asset.symbol,
    name: asset.name,
    exchange: asset.exchange,
    nseSymbol: asset.assetClass === 'indian_equity' && asset.exchange === 'NSE' ? asset.symbol : null,
    bseCode: asset.bseCode || null,
    isin: asset.isin || null,
    segment: asset.segment || null,
    board: asset.board || null,
    currency,
    provider: sourceName,
    fetchedAt: nowIso,
    performance: {
      open: makeField(openVal, { unit: currency, period: 'Session', source: sourceName, asOf: nowIso }),
      dayHigh: makeField(dayHighVal, { unit: currency, period: 'Session', source: sourceName, asOf: nowIso }),
      dayLow: makeField(dayLowVal, { unit: currency, period: 'Session', source: sourceName, asOf: nowIso }),
      previousClose: makeField(prevCloseVal, { unit: currency, period: 'Prev Session', source: sourceName, asOf: nowIso }),
      currentPrice: makeField(curPriceVal, { unit: currency, period: 'Delayed Quote', source: sourceName, asOf: nowIso }),
      volume: makeField(volVal, { unit: 'Shares', period: 'Session', source: sourceName, asOf: nowIso }),
      averageVolume: makeField(avgVolVal, { unit: 'Shares', period: '3M Avg', source: sourceName, asOf: nowIso }),
      fiftyTwoWeekHigh: makeField(high52Val, { unit: currency, period: '52W', source: sourceName, asOf: nowIso }),
      fiftyTwoWeekLow: makeField(low52Val, { unit: currency, period: '52W', source: sourceName, asOf: nowIso }),
      lowerCircuit: makeField<number>(null, {
        unit: currency,
        source: 'Exchange Circuit Feed',
        missingStatus: 'unsupported',
        missingReason: 'Not Covered by Provider — live NSE/BSE circuit limits require Upstox Market Data Feed entitlement.',
      }),
      upperCircuit: makeField<number>(null, {
        unit: currency,
        source: 'Exchange Circuit Feed',
        missingStatus: 'unsupported',
        missingReason: 'Not Covered by Provider — live NSE/BSE circuit limits require Upstox Market Data Feed entitlement.',
      }),
      marketDepthSummary: makeField<string>(null, {
        source: 'Level-2 Order Book',
        missingStatus: 'unsupported',
        missingReason: 'Authentication Required — 5-level bid/ask market depth requires authenticated Upstox live broker feed.',
      }),
      dayRangePositionPct,
    },
    fundamentals: {
      marketCap: makeField(marketCapVal, { unit: currency, period: 'Current', source: sourceName, asOf: nowIso }),
      peTtm: makeField(peTtmVal !== null ? Number(peTtmVal.toFixed(2)) : null, {
        unit: 'x',
        period: 'TTM',
        source: sourceName,
        asOf: nowIso,
        missingReason: 'Not Disclosed / Negative trailing earnings (P/E not meaningful).',
      }),
      peForward: makeField(peForwardVal !== null ? Number(peForwardVal.toFixed(2)) : null, {
        unit: 'x',
        period: 'Forward 1Y',
        source: sourceName,
        asOf: nowIso,
        missingReason: 'Not Covered by Provider — analyst consensus forward EPS unavailable.',
      }),
      epsTtm: makeField(epsTtmVal !== null ? Number(epsTtmVal.toFixed(2)) : null, {
        unit: currency,
        period: 'TTM',
        source: sourceName,
        asOf: nowIso,
      }),
      pbRatio: makeField(pbVal !== null ? Number(pbVal.toFixed(2)) : null, {
        unit: 'x',
        period: 'MRQ',
        source: sourceName,
        asOf: nowIso,
      }),
      roe: makeField(roePct, { unit: '%', period: 'TTM', source: sourceName, asOf: latestAnnualDate }),
      roa: makeField(roaPct, { unit: '%', period: 'TTM', source: sourceName, asOf: latestAnnualDate }),
      roce: makeField(calculatedRoce, {
        unit: '%',
        period: roceAsOf ? formatFyLabel(roceAsOf) : 'Annual',
        source: 'Calculated: EBIT / (Total Assets - Current Liabilities)',
        asOf: roceAsOf,
        isCalculated: true,
        missingReason: 'Insufficient balance sheet inputs (EBIT / Total Assets / Current Liabilities) to compute ROCE.',
      }),
      evToEbitda: makeField(evEbitdaVal !== null ? Number(evEbitdaVal.toFixed(2)) : null, {
        unit: 'x',
        period: 'TTM',
        source: sourceName,
        asOf: nowIso,
      }),
      dividendYield: makeField(divYieldPct, {
        unit: '%',
        period: 'Annualized',
        source: sourceName,
        asOf: nowIso,
        missingReason: 'Not Disclosed / No active cash dividend.',
      }),
      industryPe: makeField<number>(null, {
        unit: 'x',
        source: 'Sector Benchmark',
        missingStatus: 'unsupported',
        missingReason: 'Not Covered by Provider — official exchange sector P/E feed not supplied.',
      }),
      bookValue: makeField(bookValueVal !== null ? Number(bookValueVal.toFixed(2)) : null, {
        unit: currency,
        period: 'MRQ',
        source: sourceName,
        asOf: nowIso,
      }),
      debtToEquity: makeField(dteRatio, {
        unit: 'x',
        period: 'MRQ',
        source: sourceName,
        asOf: nowIso,
      }),
      faceValue: makeField(faceValueVal, {
        unit: currency,
        period: 'Exchange Master',
        source: 'NSE Official EQUITY_L.csv',
        asOf: indianInstrumentMaster.getStats().lastSyncAt,
        missingReason: 'Not Disclosed in current exchange master.',
      }),
      operatingMargin: makeField(opMarginPct, { unit: '%', period: 'TTM', source: sourceName, asOf: latestAnnualDate }),
      netProfitMargin: makeField(netMarginPct, { unit: '%', period: 'TTM', source: sourceName, asOf: latestAnnualDate }),
      revenueGrowth: makeField(revGrowthPct, { unit: '%', period: 'YoY Quarterly', source: sourceName, asOf: nowIso }),
      profitGrowth: makeField(earnGrowthPct, { unit: '%', period: 'YoY Quarterly', source: sourceName, asOf: nowIso }),
    },
    financials: {
      quarterly,
      yearly,
      currency,
      source: 'Yahoo Finance Fundamentals Timeseries',
      basisNote: 'Consolidated reported financial statements where disclosed (Standalone filings require FMP/Upstox Fundamentals API).',
    },
    growth: {
      revenueGrowthYoY: makeField(revGrowthPct, { unit: '%', period: 'YoY', source: sourceName, asOf: nowIso }),
      netProfitGrowthYoY: makeField(earnGrowthPct, { unit: '%', period: 'YoY', source: sourceName, asOf: nowIso }),
      epsGrowthYoY: epsYoYField,
      revenue1YGrowth: computeSeriesGrowth(yearly, (p) => p.revenue, 1, sourceName),
      revenue3YCagr: computeSeriesGrowth(yearly, (p) => p.revenue, 3, sourceName),
      revenue5YCagr: computeSeriesGrowth(yearly, (p) => p.revenue, 5, sourceName),
      profit1YGrowth: computeSeriesGrowth(yearly, (p) => p.netProfit, 1, sourceName),
      profit3YCagr: computeSeriesGrowth(yearly, (p) => p.netProfit, 3, sourceName),
      profit5YCagr: computeSeriesGrowth(yearly, (p) => p.netProfit, 5, sourceName),
    },
    about: {
      description: profile.longBusinessSummary || asset.description || null,
      ceo: ceoObj?.name ? `${ceoObj.name}${ceoObj.title ? ` (${ceoObj.title})` : ''}` : null,
      foundedOrListed: asset.listingDate ? `Listed ${asset.listingDate}` : null,
      industry: profile.industry || asset.industry || null,
      sector: profile.sector || asset.sector || null,
      headquarters: hqParts.length > 0 ? hqParts.join(', ') : null,
      website: profile.website || asset.website || null,
      employees: typeof profile.fullTimeEmployees === 'number' ? profile.fullTimeEmployees : null,
      source: profile.longBusinessSummary ? sourceName : 'Exchange Instrument Master',
    },
    shareholding: {
      available: promotersPct !== null || institutionsPct !== null,
      source: sourceName,
      asOfDate: nowIso.slice(0, 10),
      promotersPct,
      institutionsPct,
      fiiPct: null,
      diiPct: null,
      mutualFundsPct: null,
      insurancePct: null,
      publicPct,
      institutionsCount: instCount,
      explanation:
        promotersPct !== null || institutionsPct !== null
          ? 'Provider supplies aggregate Insiders/Promoters and Total Institutional holdings. Granular SEBI FII / DII / Mutual Fund / Insurance split requires Upstox Company Fundamentals API.'
          : 'Not Disclosed by current provider for this security.',
    },
    institutionalHoldings: {
      available: combinedHoldings.length > 0,
      rows: combinedHoldings,
      aggregateInstitutionsPct: institutionsPct,
      institutionsCount: instCount,
      explanation:
        combinedHoldings.length > 0
          ? 'Reported top institutional / mutual fund holders from provider ownership filings.'
          : institutionsPct !== null
            ? `Provider reports aggregate institutional ownership of ${institutionsPct}% across ${instCount ?? 'N/A'} institutions, but individual Indian mutual fund scheme-wise holdings are not disclosed by the public feed.`
            : 'Not Covered by Provider — scheme-wise mutual fund holdings require an institutional ownership feed.',
      source: sourceName,
    },
    similarStocks: peers.map((p) => ({
      assetId: p.assetId,
      symbol: p.symbol,
      name: p.name,
      exchange: p.exchange,
      sector: p.sector,
      industry: p.industry,
      isin: p.isin,
    })),
  };

  researchCache.set(asset.id, { bundle, expiresAt: Date.now() + RESEARCH_CACHE_TTL_MS });
  return bundle;
}
