import zlib from 'zlib';
import {
  CATALOG_BY_ID,
  INVESTMENT_ASSET_CATALOG,
} from '../../config/investmentCatalog';
import {
  AssetMetadata,
  IndianUniverseStats,
  InvestmentAssetClass,
  InvestmentInstrument,
} from '../../types/investment';

/**
 * Authoritative Complete Indian Listed Equity Instrument Master
 * Synchronizes active NSE Mainboard, NSE SME, BSE Mainboard, and BSE SME equity stocks
 * from official Upstox BOD Exchange Masters + NSE Official EQUITY_L / SME_EQUITY_L CSVs.
 *
 * - Strictly separates ordinary equities (ISIN prefix "INE") from ETFs/Mutual Funds ("INF") & Debt/G-Secs ("IN0").
 * - Preserves curated showcase asset IDs ("in-reliance", "in-tcs", etc.) via ISIN linkage so user watchlists stay intact.
 * - Links dual-listed NSE + BSE securities via ISIN while keeping separate exchange listings searchable.
 * - Pre-indexes all 8,000+ equities + global catalog for sub-millisecond server-side search without Firestore scans.
 */

const UPSTOX_NSE_BOD_URL = 'https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz';
const UPSTOX_BSE_BOD_URL = 'https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz';
const NSE_MAINBOARD_CSV_URL = 'https://archives.nseindia.com/content/equities/EQUITY_L.csv';
const NSE_SME_CSV_URL = 'https://archives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv';

const SYNC_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36';

interface UpstoxBodRow {
  segment?: string;
  name?: string;
  short_name?: string;
  exchange?: string;
  isin?: string;
  instrument_type?: string;
  instrument_key?: string;
  lot_size?: number;
  exchange_token?: string;
  tick_size?: number;
  trading_symbol?: string;
  security_type?: string;
}

interface NseCsvMeta {
  symbol: string;
  companyName: string;
  series: string;
  listingDate: string | null;
  paidUpValue: number | null;
  marketLot: number | null;
  isin: string;
  faceValue: number | null;
  isSme: boolean;
}

export interface SearchIndexEntry {
  assetId: string;
  symbol: string;
  nseSymbol: string | null;
  bseCode: string | null;
  isin: string | null;
  name: string;
  shortName: string | null;
  exchange: string;
  segment: string | null;
  board: 'Mainboard' | 'SME' | null;
  assetClass: InvestmentAssetClass;
  currency: string;
  providerSymbol: string;
  providerInstrumentKey: string | null;
  listingStatus: 'active' | 'suspended' | 'delisted' | 'unknown';
  listingDate: string | null;
  faceValue: number | null;
  lotSize: number | null;
  tickSize: number | null;
  sector?: string;
  industry?: string;
  website?: string;
  amfiCode?: string;
  amc?: string;
  schemeCategory?: string;
  aliases: string[];
  // Pre-lowercased fields for zero-allocation hot search path
  _symLower: string;
  _nameLower: string;
  _shortLower: string;
  _isinLower: string;
  _bseLower: string;
  _aliasesLower: string[];
  _tokens: string[];
  _isCuratedPopular: boolean;
}

// Well-known market aliases (only real verified Indian company aliases so "VI" finds Vodafone Idea, "RIL" finds Reliance, etc.)
const VERIFIED_ALIASES_BY_SYMBOL: Record<string, string[]> = {
  IDEA: ['VI', 'VODAFONE', 'VODAFONE IDEA', 'IDEA CELLULAR'],
  JIOFIN: ['JIO', 'JIO FINANCIAL', 'JFSL', 'RELIANCE JIO FINANCIAL'],
  JPL: ['JIO', 'JIO PLATFORMS', 'RELIANCE JIO'],
  RELIANCE: ['RIL', 'RELIANCE INDUSTRIES', 'AMBANI'],
  TCS: ['TATA CONSULTANCY', 'TATA CONSULTANCY SERVICES'],
  HDFCBANK: ['HDFC', 'HDFC BANK'],
  ICICIBANK: ['ICICI', 'ICICI BANK'],
  SBIN: ['SBI', 'STATE BANK', 'STATE BANK OF INDIA'],
  BHARTIARTL: ['AIRTEL', 'BHARTI AIRTEL'],
  LT: ['L&T', 'LARSEN', 'LARSEN AND TOUBRO', 'LARSEN & TOUBRO'],
  TATAMOTORS: ['TATA MOTORS', 'TMPV', 'TML'],
  INFY: ['INFOSYS'],
  ADANIENT: ['ADANI', 'ADANI ENTERPRISES'],
  BAJFINANCE: ['BAJAJ FINANCE'],
  KOTAKBANK: ['KOTAK', 'KOTAK MAHINDRA'],
  HINDUNILVR: ['HUL', 'HINDUSTAN UNILEVER'],
  MARUTI: ['MARUTI SUZUKI'],
  M_M: ['MAHINDRA', 'M&M'],
  'M&M': ['MAHINDRA', 'MAHINDRA AND MAHINDRA'],
  ETERNAL: ['ZOMATO', 'BLINKIT'],
  ZOMATO: ['ETERNAL', 'BLINKIT'],
  PAYTM: ['ONE97', 'ONE 97 COMMUNICATIONS'],
  POLICYBZR: ['PB FINTECH', 'POLICYBAZAAR'],
  NYKAA: ['FSN E-COMMERCE'],
  DMART: ['AVENUE SUPERMARTS'],
  IRCTC: ['INDIAN RAILWAY CATERING'],
  HAL: ['HINDUSTAN AERONAUTICS'],
  BEL: ['BHARAT ELECTRONICS'],
  NTPC: ['NATIONAL THERMAL POWER'],
  ONGC: ['OIL AND NATURAL GAS'],
  SUNPHARMA: ['SUN PHARMACEUTICAL'],
  TITAN: ['TITAN COMPANY'],
  WIPRO: ['WIPRO LIMITED'],
  HCLTECH: ['HCL TECHNOLOGIES'],
};

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseNseDate(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  // Format like "29-NOV-1995" or "21-AUG-2023"
  const parts = trimmed.split('-');
  if (parts.length !== 3) return null;
  const months: Record<string, string> = {
    JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
    JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
  };
  const dd = parts[0].padStart(2, '0');
  const mm = months[parts[1].toUpperCase()];
  const yyyy = parts[2];
  if (!mm || !/^\d{4}$/.test(yyyy)) return null;
  return `${yyyy}-${mm}-${dd}`;
}

function parseNseCsv(csvText: string, isSme: boolean): Map<string, NseCsvMeta> {
  const map = new Map<string, NseCsvMeta>();
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return map;

  const headers = parseCsvLine(lines[0]).map((h) => h.toUpperCase().replace(/\s+/g, '_'));
  const idxSym = headers.findIndex((h) => h === 'SYMBOL');
  const idxName = headers.findIndex((h) => h.includes('NAME'));
  const idxSeries = headers.findIndex((h) => h === 'SERIES');
  const idxDate = headers.findIndex((h) => h.includes('LISTING'));
  const idxPaid = headers.findIndex((h) => h.includes('PAID'));
  const idxLot = headers.findIndex((h) => h.includes('LOT'));
  const idxIsin = headers.findIndex((h) => h.includes('ISIN'));
  const idxFace = headers.findIndex((h) => h.includes('FACE'));

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const symbol = (cols[idxSym] || '').trim().toUpperCase();
    const isin = (cols[idxIsin] || '').trim().toUpperCase();
    if (!symbol || !isin.startsWith('INE')) continue;
    const faceRaw = idxFace >= 0 ? Number(cols[idxFace]) : NaN;
    const paidRaw = idxPaid >= 0 ? Number(cols[idxPaid]) : NaN;
    const lotRaw = idxLot >= 0 ? Number(cols[idxLot]) : NaN;
    map.set(symbol, {
      symbol,
      companyName: (cols[idxName] || symbol).trim(),
      series: (cols[idxSeries] || (isSme ? 'SM' : 'EQ')).trim(),
      listingDate: parseNseDate(cols[idxDate]),
      paidUpValue: Number.isFinite(paidRaw) ? paidRaw : null,
      marketLot: Number.isFinite(lotRaw) ? lotRaw : null,
      isin,
      faceValue: Number.isFinite(faceRaw) ? faceRaw : null,
      isSme,
    });
  }
  return map;
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9&]+/g, ' ')
    .split(' ')
    .filter((t) => t.length > 0);
}

function buildEntry(partial: Omit<SearchIndexEntry, '_symLower' | '_nameLower' | '_shortLower' | '_isinLower' | '_bseLower' | '_aliasesLower' | '_tokens'>): SearchIndexEntry {
  const symLower = partial.symbol.toLowerCase();
  const nameLower = partial.name.toLowerCase();
  const shortLower = (partial.shortName || '').toLowerCase();
  const isinLower = (partial.isin || '').toLowerCase();
  const bseLower = (partial.bseCode || '').toLowerCase();
  const aliasesLower = partial.aliases.map((a) => a.toLowerCase());
  const tokenSet = new Set<string>([
    ...tokenize(partial.symbol),
    ...tokenize(partial.name),
    ...(partial.shortName ? tokenize(partial.shortName) : []),
    ...aliasesLower.flatMap((a) => tokenize(a)),
  ]);
  return {
    ...partial,
    _symLower: symLower,
    _nameLower: nameLower,
    _shortLower: shortLower,
    _isinLower: isinLower,
    _bseLower: bseLower,
    _aliasesLower: aliasesLower,
    _tokens: Array.from(tokenSet),
  };
}

class IndianInstrumentMasterService {
  private byId = new Map<string, SearchIndexEntry>();
  private byIsin = new Map<string, SearchIndexEntry[]>();
  private byNseSymbol = new Map<string, SearchIndexEntry>();
  private byBseCode = new Map<string, SearchIndexEntry>();
  private allIndianEntries: SearchIndexEntry[] = [];
  private globalEntries: SearchIndexEntry[] = [];
  private combinedIndex: SearchIndexEntry[] = [];

  private version = 'initial';
  private lastSyncAt: string | null = null;
  private lastSyncMs = 0;
  private syncStatus: 'idle' | 'syncing' | 'ready' | 'error' = 'idle';
  private lastError: string | null = null;
  private inflightSync: Promise<IndianUniverseStats> | null = null;
  private syncTimer: NodeJS.Timeout | null = null;

  private nseMainboardCount = 0;
  private nseSmeCount = 0;
  private bseMainboardCount = 0;
  private bseSmeCount = 0;
  private dualListedCount = 0;
  private recentListings: IndianUniverseStats['recentListings'] = [];
  private sources: string[] = [];

  constructor() {
    this.seedStaticGlobalCatalog();
  }

  private seedStaticGlobalCatalog(): void {
    this.globalEntries = [];
    for (const a of INVESTMENT_ASSET_CATALOG) {
      const aliases = VERIFIED_ALIASES_BY_SYMBOL[a.symbol.toUpperCase()] || [];
      const entry = buildEntry({
        assetId: a.id,
        symbol: a.symbol,
        nseSymbol: a.assetClass === 'indian_equity' ? a.symbol : null,
        bseCode: a.bseCode || null,
        isin: a.isin || null,
        name: a.name,
        shortName: a.shortName || null,
        exchange: a.exchange,
        segment: a.assetClass === 'indian_equity' ? 'NSE_EQ' : a.exchange,
        board: a.assetClass === 'indian_equity' ? 'Mainboard' : null,
        assetClass: a.assetClass,
        currency: a.currency,
        providerSymbol: a.providerSymbol,
        providerInstrumentKey: a.isin && a.assetClass === 'indian_equity' ? `NSE_EQ|${a.isin}` : null,
        listingStatus: 'active',
        listingDate: a.listingDate || null,
        faceValue: a.faceValue ?? null,
        lotSize: a.lotSize ?? 1,
        tickSize: a.tickSize ?? null,
        sector: a.sector,
        industry: a.industry,
        website: a.website,
        amfiCode: a.amfiCode,
        amc: a.amc,
        schemeCategory: a.schemeCategory,
        aliases,
        _isCuratedPopular: true,
      });
      this.globalEntries.push(entry);
      this.byId.set(entry.assetId, entry);
      if (entry.isin) {
        const list = this.byIsin.get(entry.isin) || [];
        list.push(entry);
        this.byIsin.set(entry.isin, list);
      }
      if (entry.nseSymbol) {
        this.byNseSymbol.set(entry.nseSymbol.toUpperCase(), entry);
      }
    }
    this.combinedIndex = [...this.globalEntries];
  }

  public startScheduledSync(): void {
    if (!this.syncTimer) {
      this.syncTimer = setInterval(() => {
        this.syncMaster(false).catch((e) =>
          console.warn('Scheduled Indian instrument master sync warning:', e?.message || e)
        );
      }, SYNC_TTL_MS);
    }
    // Kick off non-blocking startup sync if not yet synced
    if (this.syncStatus === 'idle') {
      this.syncMaster(false).catch((e) =>
        console.warn('Startup Indian instrument master sync warning:', e?.message || e)
      );
    }
  }

  public async ensureSynced(): Promise<void> {
    if (this.syncStatus === 'ready' && Date.now() - this.lastSyncMs < SYNC_TTL_MS) {
      return;
    }
    await this.syncMaster(false);
  }

  public async syncMaster(force = false): Promise<IndianUniverseStats> {
    if (!force && this.syncStatus === 'ready' && Date.now() - this.lastSyncMs < SYNC_TTL_MS) {
      return this.getStats();
    }
    if (this.inflightSync) return this.inflightSync;

    this.syncStatus = 'syncing';
    this.lastError = null;

    this.inflightSync = (async () => {
      try {
        const fetchWithTimeout = async (url: string, timeoutMs = 15000): Promise<Response> => {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), timeoutMs);
          try {
            return await fetch(url, {
              headers: { 'User-Agent': USER_AGENT, Accept: '*/*' },
              signal: ctrl.signal,
            });
          } finally {
            clearTimeout(timer);
          }
        };

        const [nseBodRes, bseBodRes, nseCsvRes, nseSmeRes] = await Promise.allSettled([
          fetchWithTimeout(UPSTOX_NSE_BOD_URL, 20000),
          fetchWithTimeout(UPSTOX_BSE_BOD_URL, 20000),
          fetchWithTimeout(NSE_MAINBOARD_CSV_URL, 15000),
          fetchWithTimeout(NSE_SME_CSV_URL, 15000),
        ]);

        const activeSources: string[] = [];
        let nseRows: UpstoxBodRow[] = [];
        let bseRows: UpstoxBodRow[] = [];
        const nseCsvMap = new Map<string, NseCsvMeta>();

        if (nseBodRes.status === 'fulfilled' && nseBodRes.value.ok) {
          const buf = Buffer.from(await nseBodRes.value.arrayBuffer());
          nseRows = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
          activeSources.push('Upstox Official NSE BOD Master');
        }
        if (bseBodRes.status === 'fulfilled' && bseBodRes.value.ok) {
          const buf = Buffer.from(await bseBodRes.value.arrayBuffer());
          bseRows = JSON.parse(zlib.gunzipSync(buf).toString('utf8'));
          activeSources.push('Upstox Official BSE BOD Master');
        }
        if (nseCsvRes.status === 'fulfilled' && nseCsvRes.value.ok) {
          const txt = await nseCsvRes.value.text();
          for (const [k, v] of parseNseCsv(txt, false).entries()) nseCsvMap.set(k, v);
          activeSources.push('NSE Official EQUITY_L.csv');
        }
        if (nseSmeRes.status === 'fulfilled' && nseSmeRes.value.ok) {
          const txt = await nseSmeRes.value.text();
          for (const [k, v] of parseNseCsv(txt, true).entries()) {
            if (!nseCsvMap.has(k)) nseCsvMap.set(k, v);
          }
          activeSources.push('NSE Official SME_EQUITY_L.csv');
        }

        if (nseRows.length === 0 && bseRows.length === 0 && nseCsvMap.size === 0) {
          throw new Error('Unable to download official NSE/BSE exchange instrument masters');
        }

        // Map curated Indian equity IDs by ISIN & symbol so existing IDs ("in-reliance", "in-tcs") are preserved
        const curatedIndianByIsin = new Map<string, AssetMetadata>();
        const curatedIndianBySymbol = new Map<string, AssetMetadata>();
        for (const a of INVESTMENT_ASSET_CATALOG) {
          if (a.assetClass === 'indian_equity') {
            if (a.isin) curatedIndianByIsin.set(a.isin.toUpperCase(), a);
            curatedIndianBySymbol.set(a.symbol.toUpperCase(), a);
          }
        }

        // Index BSE pure active equities first by ISIN so we can attach BSE scrip codes onto dual-listed NSE records
        const bsePureRows = bseRows.filter(
          (r) =>
            r.segment === 'BSE_EQ' &&
            typeof r.isin === 'string' &&
            r.isin.startsWith('INE') &&
            typeof r.trading_symbol === 'string' &&
            r.trading_symbol.length > 0 &&
            !['F', 'G', 'IF', 'R'].includes(r.instrument_type || '')
        );

        const bseByIsin = new Map<string, UpstoxBodRow>();
        for (const r of bsePureRows) {
          if (r.isin && !bseByIsin.has(r.isin)) {
            bseByIsin.set(r.isin, r);
          }
        }

        const nsePureRows = nseRows.filter(
          (r) =>
            r.segment === 'NSE_EQ' &&
            typeof r.isin === 'string' &&
            r.isin.startsWith('INE') &&
            ['EQ', 'BE', 'BZ', 'SM', 'ST'].includes(r.instrument_type || '') &&
            typeof r.trading_symbol === 'string' &&
            r.trading_symbol.length > 0
        );

        const nextById = new Map<string, SearchIndexEntry>();
        const nextByIsin = new Map<string, SearchIndexEntry[]>();
        const nextByNseSymbol = new Map<string, SearchIndexEntry>();
        const nextByBseCode = new Map<string, SearchIndexEntry>();
        const indianEntries: SearchIndexEntry[] = [];

        const register = (entry: SearchIndexEntry) => {
          nextById.set(entry.assetId, entry);
          if (entry.isin) {
            const arr = nextByIsin.get(entry.isin) || [];
            arr.push(entry);
            nextByIsin.set(entry.isin, arr);
          }
          if (entry.nseSymbol && !nextByNseSymbol.has(entry.nseSymbol.toUpperCase())) {
            nextByNseSymbol.set(entry.nseSymbol.toUpperCase(), entry);
          }
          if (entry.bseCode && !nextByBseCode.has(entry.bseCode)) {
            nextByBseCode.set(entry.bseCode, entry);
          }
        };

        // Preserve non-Indian global catalog entries first
        const nonIndianGlobal = this.globalEntries.filter((e) => e.assetClass !== 'indian_equity');
        for (const e of nonIndianGlobal) register(e);

        let nseMainCount = 0;
        let nseSmeCount = 0;
        let bseMainCount = 0;
        let bseSmeCount = 0;
        let dualCount = 0;
        const nseIsinSet = new Set<string>();
        const syncIso = new Date().toISOString();

        // 1. Ingest ALL NSE pure equities (Mainboard + SME)
        for (const row of nsePureRows) {
          const sym = row.trading_symbol!.trim().toUpperCase();
          const isin = row.isin!.trim().toUpperCase();
          nseIsinSet.add(isin);

          const isSme = row.instrument_type === 'SM' || row.instrument_type === 'ST';
          if (isSme) nseSmeCount++;
          else nseMainCount++;

          const csvMeta = nseCsvMap.get(sym);
          const bsePeer = bseByIsin.get(isin);
          if (bsePeer) dualCount++;

          const curated = curatedIndianByIsin.get(isin) || curatedIndianBySymbol.get(sym);
          const assetId = curated ? curated.id : `in-nse-${sym}`;
          const bseCode = bsePeer?.exchange_token || curated?.bseCode || null;
          const displayName = curated?.name || csvMeta?.companyName || row.name || sym;
          const aliases = [
            ...(VERIFIED_ALIASES_BY_SYMBOL[sym] || []),
            ...(row.short_name && row.short_name !== displayName ? [row.short_name] : []),
            ...(bsePeer?.trading_symbol && bsePeer.trading_symbol !== sym ? [bsePeer.trading_symbol] : []),
          ];

          const entry = buildEntry({
            assetId,
            symbol: sym,
            nseSymbol: sym,
            bseCode,
            isin,
            name: displayName,
            shortName: row.short_name || null,
            exchange: 'NSE',
            segment: row.segment || 'NSE_EQ',
            board: isSme ? 'SME' : 'Mainboard',
            assetClass: 'indian_equity',
            currency: 'INR',
            providerSymbol: `${sym}.NS`,
            providerInstrumentKey: row.instrument_key || `NSE_EQ|${isin}`,
            listingStatus: 'active',
            listingDate: csvMeta?.listingDate || null,
            faceValue: csvMeta?.faceValue ?? null,
            lotSize: row.lot_size ?? csvMeta?.marketLot ?? 1,
            tickSize: row.tick_size ? row.tick_size / 100 : null,
            sector: curated?.sector,
            industry: curated?.industry,
            website: curated?.website,
            aliases,
            _isCuratedPopular: Boolean(curated),
          });

          indianEntries.push(entry);
          register(entry);
        }

        // 2. Ingest ALL BSE pure equities (both BSE-only and explicit BSE exchange listings)
        const seenBseAssetIds = new Set<string>();
        for (const row of bsePureRows) {
          const isin = row.isin!.trim().toUpperCase();
          const bseCode = String(row.exchange_token || '').trim();
          const sym = row.trading_symbol!.trim().toUpperCase();
          const isSme = row.instrument_type === 'M' || row.instrument_type === 'MT';
          if (isSme) bseSmeCount++;
          else bseMainCount++;

          // Always index BSE listing so BSE filter & BSE scrip-code search work natively.
          // If already dual-listed on NSE, still keep BSE record under `in-bse-{code}` so exchange=BSE shows full BSE universe!
          const assetId = `in-bse-${bseCode || sym}`;
          if (seenBseAssetIds.has(assetId)) continue;
          seenBseAssetIds.add(assetId);

          const nseEntry = (nextByIsin.get(isin) || []).find((x) => x.exchange === 'NSE');
          const displayName = nseEntry?.name || row.name || sym;
          const aliases = [
            ...(VERIFIED_ALIASES_BY_SYMBOL[sym] || []),
            ...(nseEntry ? [nseEntry.symbol] : []),
            ...(bseCode ? [bseCode] : []),
          ];

          const entry = buildEntry({
            assetId,
            symbol: sym,
            nseSymbol: nseEntry?.nseSymbol || null,
            bseCode: bseCode || null,
            isin,
            name: displayName,
            shortName: row.short_name || nseEntry?.shortName || null,
            exchange: 'BSE',
            segment: row.segment || 'BSE_EQ',
            board: isSme ? 'SME' : 'Mainboard',
            assetClass: 'indian_equity',
            currency: 'INR',
            providerSymbol: `${sym}.BO`,
            providerInstrumentKey: row.instrument_key || `BSE_EQ|${isin}`,
            listingStatus: 'active',
            listingDate: nseEntry?.listingDate || null,
            faceValue: nseEntry?.faceValue ?? null,
            lotSize: row.lot_size ?? 1,
            tickSize: row.tick_size ? row.tick_size / 100 : null,
            sector: nseEntry?.sector,
            industry: nseEntry?.industry,
            website: nseEntry?.website,
            aliases,
            _isCuratedPopular: false,
          });

          indianEntries.push(entry);
          register(entry);
        }

        // Detect recently listed IPOs (most recent 180 days based on NSE official listing dates)
        const cutoffMs = Date.now() - 180 * 24 * 60 * 60 * 1000;
        const newlyListed = indianEntries
          .filter((e) => e.exchange === 'NSE' && e.listingDate && Date.parse(e.listingDate) >= cutoffMs)
          .sort((a, b) => (b.listingDate || '').localeCompare(a.listingDate || ''));

        this.byId = nextById;
        this.byIsin = nextByIsin;
        this.byNseSymbol = nextByNseSymbol;
        this.byBseCode = nextByBseCode;
        this.allIndianEntries = indianEntries;
        this.combinedIndex = [...nonIndianGlobal, ...indianEntries];

        this.nseMainboardCount = nseMainCount;
        this.nseSmeCount = nseSmeCount;
        this.bseMainboardCount = bseMainCount;
        this.bseSmeCount = bseSmeCount;
        this.dualListedCount = dualCount;
        this.recentListings = newlyListed.slice(0, 40).map((e) => ({
          assetId: e.assetId,
          symbol: e.symbol,
          name: e.name,
          exchange: e.exchange,
          board: e.board || 'Mainboard',
          isin: e.isin || '',
          listingDate: e.listingDate || '',
        }));
        this.sources = activeSources;
        this.lastSyncAt = syncIso;
        this.lastSyncMs = Date.now();
        this.version = `v${syncIso.slice(0, 10)}-${nseMainCount + nseSmeCount}-${bseMainCount + bseSmeCount}`;
        this.syncStatus = 'ready';

        console.log(
          `[IndianInstrumentMaster] Synced ${nseMainCount} NSE Mainboard, ${nseSmeCount} NSE SME, ${bseMainCount} BSE Mainboard, ${bseSmeCount} BSE SME (${newlyListed.length} recent listings)`
        );
        return this.getStats();
      } catch (err: any) {
        this.syncStatus = 'error';
        this.lastError = err?.message || 'Instrument master sync failed';
        console.error('[IndianInstrumentMaster] Sync error:', this.lastError);
        return this.getStats();
      } finally {
        this.inflightSync = null;
      }
    })();

    return this.inflightSync;
  }

  public getStats(): IndianUniverseStats {
    return {
      version: this.version,
      lastSyncAt: this.lastSyncAt,
      syncStatus: this.syncStatus,
      lastError: this.lastError,
      sources: this.sources,
      totalActiveEquities:
        this.nseMainboardCount +
        this.nseSmeCount +
        this.bseMainboardCount +
        this.bseSmeCount,
      nseMainboardCount: this.nseMainboardCount,
      nseSmeCount: this.nseSmeCount,
      bseMainboardCount: this.bseMainboardCount,
      bseSmeCount: this.bseSmeCount,
      dualListedCount: this.dualListedCount,
      newlyListedCount: this.recentListings.length,
      recentListings: this.recentListings,
    };
  }

  /**
   * Resolves ANY assetId (curated global OR any of the 8,100+ NSE/BSE equities),
   * or falls back to exact NSE symbol / BSE code / ISIN lookup.
   */
  public resolveAssetMetadata(idOrSymbol: string): AssetMetadata | null {
    const raw = idOrSymbol.trim();
    const curated = CATALOG_BY_ID.get(raw);
    const entry =
      this.byId.get(raw) ||
      this.byNseSymbol.get(raw.toUpperCase()) ||
      this.byBseCode.get(raw) ||
      (raw.toUpperCase().startsWith('INE') ? this.byIsin.get(raw.toUpperCase())?.[0] : undefined);

    if (curated && entry) {
      return {
        ...curated,
        bseCode: entry.bseCode || curated.bseCode,
        shortName: entry.shortName || curated.shortName,
        segment: entry.segment || curated.segment,
        board: entry.board || curated.board,
        listingDate: entry.listingDate || curated.listingDate,
        faceValue: entry.faceValue ?? curated.faceValue,
        lotSize: entry.lotSize ?? curated.lotSize,
        tickSize: entry.tickSize ?? curated.tickSize,
        providerInstrumentKey: entry.providerInstrumentKey || curated.providerInstrumentKey,
        listingStatus: entry.listingStatus,
        lastCatalogSync: this.lastSyncAt,
      };
    }

    if (curated) return curated;
    if (!entry) return null;

    return {
      id: entry.assetId,
      symbol: entry.symbol,
      providerSymbol: entry.providerSymbol,
      name: entry.name,
      shortName: entry.shortName,
      assetClass: entry.assetClass,
      exchange: entry.exchange,
      micCode: entry.exchange === 'NSE' ? 'XNSE' : entry.exchange === 'BSE' ? 'XBOM' : undefined,
      isin: entry.isin || undefined,
      bseCode: entry.bseCode,
      segment: entry.segment,
      board: entry.board,
      listingDate: entry.listingDate,
      faceValue: entry.faceValue,
      lotSize: entry.lotSize,
      tickSize: entry.tickSize,
      providerInstrumentKey: entry.providerInstrumentKey,
      listingStatus: entry.listingStatus,
      lastCatalogSync: this.lastSyncAt,
      sector: entry.sector,
      industry: entry.industry,
      website: entry.website,
      currency: entry.currency,
      amfiCode: entry.amfiCode,
      amc: entry.amc,
      schemeCategory: entry.schemeCategory,
    };
  }

  public getSameSectorPeers(assetId: string, sector?: string, exchange?: string, limit = 6): SearchIndexEntry[] {
    const target = this.byId.get(assetId);
    const targetSector = (sector || target?.sector || '').toLowerCase().trim();
    const targetExch = exchange || target?.exchange || 'NSE';
    if (!targetSector) return [];

    // Canonical GICS / Indian sector equivalence map so Yahoo GICS sectors match NSE catalog peers
    const SECTOR_GROUPS: string[][] = [
      ['energy', 'oil', 'gas', 'power', 'utilities', 'energy & conglomerate', 'conglomerate'],
      ['financial services', 'banking', 'banking & finance', 'finance', 'nbfc', 'insurance', 'capital markets'],
      ['technology', 'information technology', 'it services', 'software', 'it'],
      ['communication services', 'telecom', 'telecommunications', 'media'],
      ['healthcare', 'pharmaceuticals', 'pharma', 'biotech', 'hospitals'],
      ['consumer cyclical', 'automobiles', 'auto', 'retail', 'consumer discretionary', 'textiles', 'jewellery'],
      ['consumer defensive', 'fmcg', 'consumer goods', 'food', 'beverages', 'tobacco'],
      ['industrials', 'infrastructure', 'engineering', 'capital goods', 'defence', 'logistics', 'construction'],
      ['basic materials', 'metals', 'metals & mining', 'cement', 'chemicals', 'steel', 'materials'],
      ['real estate', 'realty'],
    ];

    const matchingGroup = SECTOR_GROUPS.find((grp) =>
      grp.some((kw) => targetSector === kw || targetSector.includes(kw) || kw.includes(targetSector))
    );

    const sectorMatches = (candidateSector?: string): boolean => {
      if (!candidateSector) return false;
      const cs = candidateSector.toLowerCase().trim();
      if (cs === targetSector) return true;
      if (matchingGroup) {
        return matchingGroup.some((kw) => cs === kw || cs.includes(kw));
      }
      const firstWord = targetSector.split(/\s+/)[0];
      return Boolean(firstWord && firstWord.length >= 3 && cs.includes(firstWord));
    };

    const matches = this.combinedIndex.filter(
      (e) =>
        e.assetId !== assetId &&
        e.assetClass === 'indian_equity' &&
        (e.exchange === targetExch || e.exchange === 'NSE') &&
        sectorMatches(e.sector)
    );

    // Deduplicate by ISIN and prefer curated popular peers first
    const seen = new Set<string>();
    const ranked = matches
      .sort((a, b) => Number(b._isCuratedPopular) - Number(a._isCuratedPopular) || a.name.localeCompare(b.name))
      .filter((e) => {
        const key = e.isin || e.symbol;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });

    return ranked.slice(0, limit);
  }

  public enrichEntryMetadata(assetId: string, patch: { sector?: string; industry?: string; website?: string }): void {
    const entry = this.byId.get(assetId);
    if (!entry) return;
    if (patch.sector && !entry.sector) entry.sector = patch.sector;
    if (patch.industry && !entry.industry) entry.industry = patch.industry;
    if (patch.website && !entry.website) entry.website = patch.website;
  }

  /**
   * High-precision server-side search across ALL 8,100+ NSE/BSE Indian equities + global catalog.
   * Deduplicates dual-listed NSE+BSE entries by ISIN when exchange='ALL' (showing primary NSE listing
   * with linked BSE scrip code) unless the user explicitly filters exchange='BSE' or searches by BSE code.
   */
  public search(opts: {
    q: string;
    assetClass?: string;
    exchange?: string;
    board?: string;
    page?: number;
    limit?: number;
  }): {
    results: InvestmentInstrument[];
    total: number;
    page: number;
    limit: number;
    lastSyncAt: string | null;
  } {
    const qRaw = opts.q.trim();
    const qLower = qRaw.toLowerCase();
    const qTokens = tokenize(qRaw);
    const assetClass = (opts.assetClass || 'all').trim();
    const exchange = (opts.exchange || 'ALL').trim().toUpperCase();
    const board = (opts.board || 'ALL').trim().toUpperCase();
    const page = Math.max(1, opts.page || 1);
    const limit = Math.min(100, Math.max(1, opts.limit || 25));

    const isNumericBseQuery = /^\d{5,6}$/.test(qRaw);

    let pool = this.combinedIndex;
    if (assetClass && assetClass !== 'all') {
      const set = new Set(assetClass.split(',').map((s) => s.trim()));
      pool = pool.filter((e) => set.has(e.assetClass));
    }
    if (exchange !== 'ALL') {
      pool = pool.filter((e) => e.exchange.toUpperCase() === exchange);
    }
    if (board === 'MAINBOARD') {
      pool = pool.filter((e) => e.board === 'Mainboard');
    } else if (board === 'SME') {
      pool = pool.filter((e) => e.board === 'SME');
    } else if (board === 'NEWLY_LISTED') {
      const cutoffMs = Date.now() - 180 * 24 * 60 * 60 * 1000;
      pool = pool.filter((e) => e.listingDate && Date.parse(e.listingDate) >= cutoffMs);
    }

    const scored: { entry: SearchIndexEntry; score: number }[] = [];

    for (const e of pool) {
      let score = 0;

      if (!qLower) {
        score = e._isCuratedPopular ? 50 : e.exchange === 'NSE' && e.board === 'Mainboard' ? 20 : 10;
      } else {
        // Exact matches (highest precision)
        if (e._symLower === qLower) score = 1000;
        else if (e._isinLower && e._isinLower === qLower) score = 980;
        else if (e._bseLower && e._bseLower === qLower) score = 960;
        else if (e._aliasesLower.includes(qLower)) score = 940;
        // Exact primary word match on curated showcase assets (e.g., "Gold" -> Gold Spot XAU/USD, "Bitcoin" -> BTC)
        else if (e._isCuratedPopular && e._tokens[0] === qLower) score = 880;
        // Symbol prefix match
        else if (e._symLower.startsWith(qLower)) score = 820 - Math.min(50, e._symLower.length - qLower.length);
        // Alias prefix match
        else if (e._aliasesLower.some((a) => a.startsWith(qLower))) score = 780;
        // Company name prefix match
        else if (e._nameLower.startsWith(qLower)) score = 740;
        // Short name prefix match
        else if (e._shortLower && e._shortLower.startsWith(qLower)) score = 720;
        // Every query word matches start of at least one token (prevents unrelated substring noise!)
        else if (
          qTokens.length > 0 &&
          qTokens.every((qt) => e._tokens.some((tok) => tok.startsWith(qt)))
        ) {
          score = 620;
        } else if (qLower.length >= 3) {
          // Strict substring match only for >= 3-char queries (prevents "vi" matching "advisory"!)
          if (e._symLower.includes(qLower)) score = 500;
          else if (e._nameLower.includes(qLower)) score = 440;
          else if (e._isinLower.includes(qLower)) score = 420;
          else if (e._aliasesLower.some((a) => a.includes(qLower))) score = 400;
        }
      }

      if (score <= 0) continue;

      // Boost NSE primary listing slightly over duplicate BSE record when exchange === 'ALL' and not searching BSE code
      if (exchange === 'ALL' && !isNumericBseQuery) {
        if (e.exchange === 'NSE') score += 25;
        if (e.board === 'Mainboard') score += 10;
      }
      if (e._isCuratedPopular) score += 15;

      scored.push({ entry: e, score });
    }

    scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name));

    // When exchange === 'ALL' and not a BSE code query, deduplicate dual-listed ISINs so user doesn't see duplicates
    const deduped: SearchIndexEntry[] = [];
    const seenIsin = new Set<string>();
    for (const item of scored) {
      if (
        exchange === 'ALL' &&
        !isNumericBseQuery &&
        item.entry.assetClass === 'indian_equity' &&
        item.entry.isin
      ) {
        if (seenIsin.has(item.entry.isin)) continue;
        seenIsin.add(item.entry.isin);
      }
      deduped.push(item.entry);
    }

    const total = deduped.length;
    const start = (page - 1) * limit;
    const slice = deduped.slice(start, start + limit);

    return {
      results: slice.map((e) => this.toInstrumentDto(e)),
      total,
      page,
      limit,
      lastSyncAt: this.lastSyncAt,
    };
  }

  /**
   * Paginated Indian Equity Universe browser (for Indian Stock Explorer).
   */
  public listIndianUniverse(opts: {
    q?: string;
    exchange?: 'ALL' | 'NSE' | 'BSE';
    board?: 'ALL' | 'Mainboard' | 'SME' | 'Newly Listed';
    status?: 'active' | 'suspended' | 'delisted' | 'all';
    page?: number;
    limit?: number;
  }) {
    const boardParam =
      opts.board === 'Newly Listed'
        ? 'NEWLY_LISTED'
        : opts.board === 'Mainboard'
          ? 'MAINBOARD'
          : opts.board === 'SME'
            ? 'SME'
            : 'ALL';

    const res = this.search({
      q: opts.q || '',
      assetClass: 'indian_equity',
      exchange: opts.exchange || 'ALL',
      board: boardParam,
      page: opts.page || 1,
      limit: opts.limit || 24,
    });

    return {
      ...res,
      stats: this.getStats(),
    };
  }

  public getAllIndianAssetIds(): string[] {
    return this.allIndianEntries.map((e) => e.assetId);
  }

  private toInstrumentDto(e: SearchIndexEntry): InvestmentInstrument {
    return {
      assetId: e.assetId,
      symbol: e.symbol,
      name: e.name,
      shortName: e.shortName,
      exchange: e.exchange,
      segment: e.segment,
      board: e.board,
      assetClass: e.assetClass,
      isin: e.isin,
      nseSymbol: e.nseSymbol,
      bseCode: e.bseCode,
      providerInstrumentKey: e.providerInstrumentKey,
      providerSymbol: e.providerSymbol,
      currency: e.currency,
      lotSize: e.lotSize,
      tickSize: e.tickSize,
      faceValue: e.faceValue,
      listingDate: e.listingDate,
      listingStatus: e.listingStatus,
      logoUrl: `/api/investment/logo/${encodeURIComponent(e.assetId)}`,
      logoVerified: false, // Hydrated dynamically by logoService
      lastCatalogSync: this.lastSyncAt,
      sector: e.sector,
      industry: e.industry,
      website: e.website,
    };
  }
}

export const indianInstrumentMaster = new IndianInstrumentMasterService();
