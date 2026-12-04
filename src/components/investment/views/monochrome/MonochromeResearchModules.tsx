import React, { useEffect, useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  BookmarkPlus,
  ExternalLink,
  FileText,
  Filter,
  LayoutGrid,
  Loader2,
  Printer,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Star,
  Table2,
  Trash2,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import {
  AssetMetadata,
  HistoricalBar,
  PerformanceAnalytics,
  StockResearchBundle,
} from '@/types/investment';
import { marketDataService } from '@/services/marketDataProvider';
import { formatAssetPrice, formatCompactNumber } from '@/lib/investmentFormat';
import { useLiveQuote } from '@/investment/hooks/useLiveQuoteStream';
import { AssetLogo } from '@/components/investment/AssetLogo';
import { InvestmentChart, TechnicalSummaryMetrics } from '@/components/investment/InvestmentChart';
import { IndianUniverseExplorer } from '@/components/investment/IndianUniverseExplorer';
import {
  DataDisclosureBar,
  MetricCard,
  MonochromeBarChart,
  MonochromeMultiLineChart,
  MotionReveal,
  SectionHeader,
  SortableDataTable,
} from '@/components/investment/monochrome/MonochromePrimitives';
import { CuratedIndianEquityRow, MonochromeWorkspaceProps } from './monochromeTypes';

type ScreenerPresetId = 'ALL' | 'VALUE' | 'GROWTH' | 'DIVIDEND' | 'QUALITY' | 'LOW_DEBT';
type DiscoverSortKey = 'default' | 'change_desc' | 'change_asc' | 'pe_asc' | 'roe_desc' | 'div_desc';

const COMPARE_DOT_CLASSES = [
  'bg-blue-500',
  'bg-emerald-500',
  'bg-violet-500',
  'bg-amber-500',
  'bg-pink-500',
];

function formatFieldVal(val: number | null | undefined, suffix = '', prefix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/D';
  return `${prefix}${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}${suffix}`;
}

export const MonochromeResearchModules: React.FC<MonochromeWorkspaceProps> = ({
  activeModuleId,
  onSelectModule,
  quotesMap,
  onOpenAsset,
  focusedAssetId,
  setFocusedAssetId,
  isWatchlisted,
  onQuickToggleWatchlist,
  compareAssetIds,
  onToggleCompare,
  savedScreeners,
  onSaveScreener,
  onDeleteScreener,
  onSaveComparison,
}) => {
  const [curatedStocks, setCuratedStocks] = useState<CuratedIndianEquityRow[]>([]);
  const [loadingCurated, setLoadingCurated] = useState(false);

  // Module 02 — Discover Stocks State
  const [discoverTab, setDiscoverTab] = useState<'curated' | 'full_universe'>('curated');
  const [discoverViewMode, setDiscoverViewMode] = useState<'cards' | 'table'>('cards');
  const [indexFilter, setIndexFilter] = useState<string>('ALL');
  const [capFilter, setCapFilter] = useState<string>('ALL');
  const [sectorFilter, setSectorFilter] = useState<string>('ALL');
  const [factorPreset, setFactorPreset] = useState<ScreenerPresetId>('ALL');
  const [sortKey, setSortKey] = useState<DiscoverSortKey>('default');
  const [searchFilter, setSearchFilter] = useState('');
  const [screenerName, setScreenerName] = useState('');

  // Module 03 & 07 — Research & Report State
  const [researchAsset, setResearchAsset] = useState<AssetMetadata | null>(
    () => CATALOG_BY_ID.get(focusedAssetId) || CATALOG_BY_ID.get('in-reliance') || null
  );
  const [researchBundle, setResearchBundle] = useState<StockResearchBundle | null>(null);
  const [researchBars, setResearchBars] = useState<HistoricalBar[]>([]);
  const [researchMetrics, setResearchMetrics] = useState<PerformanceAnalytics | null>(null);
  const [techSummary, setTechSummary] = useState<TechnicalSummaryMetrics | null>(null);
  const [chartRange, setChartRange] = useState<'1m' | '3m' | '6m' | '1y' | '5y'>('1y');
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [aiReportSummary, setAiReportSummary] = useState<{
    executiveSummary: string;
    keyStrengths: string[];
    keyRisks: string[];
    valuationPerspective: string;
    dataSources: string[];
    reportingPeriod: string;
    missingData: string;
    uncertainty: string;
  } | null>(null);
  const [aiReportError, setAiReportError] = useState<string | null>(null);
  const [aiReportLoading, setAiReportLoading] = useState(false);

  // Module 04 — Compare State
  const [compareRange, setCompareRange] = useState<'3m' | '6m' | '1y' | '5y'>('1y');
  const [compareSeries, setCompareSeries] = useState<Record<string, any>[]>([]);
  const [compareResearch, setCompareResearch] = useState<Record<string, StockResearchBundle>>({});
  const [loadingCompare, setLoadingCompare] = useState(false);

  // Module 05 — AI Screener State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiScreenerLoading, setAiScreenerLoading] = useState(false);
  const [aiScreenerError, setAiScreenerError] = useState<string | null>(null);
  const [aiCriteria, setAiCriteria] = useState<any | null>(null);

  // Module 06 — Peer Benchmarking State
  const [peerBundles, setPeerBundles] = useState<Record<string, StockResearchBundle>>({});
  const [loadingPeers, setLoadingPeers] = useState(false);

  // Fetch curated Indian stocks with index memberships & delayed quotes
  useEffect(() => {
    if (
      !['mod-discover-stocks', 'mod-ai-screener', 'mod-peer-benchmarking'].includes(activeModuleId)
    ) {
      return;
    }
    let cancelled = false;
    setLoadingCurated(true);
    fetch('/api/investment/india/curated')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && Array.isArray(json?.stocks)) {
          setCuratedStocks(json.stocks);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCurated(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeModuleId]);

  // Load focused security research bundle + history for Modules 03, 06, 07
  useEffect(() => {
    if (
      !['mod-company-research', 'mod-peer-benchmarking', 'mod-research-reports'].includes(
        activeModuleId
      )
    ) {
      return;
    }
    let cancelled = false;
    setLoadingDetail(true);
    setAiReportSummary(null);
    setAiReportError(null);

    const resolveAndLoad = async () => {
      try {
        const meta =
          CATALOG_BY_ID.get(focusedAssetId) ||
          (await marketDataService.getInstrument(focusedAssetId)) ||
          CATALOG_BY_ID.get('in-reliance') ||
          null;
        if (cancelled) return;
        setResearchAsset(meta);

        if (!meta) return;
        const [resBundle, hist] = await Promise.all([
          marketDataService.getStockResearch(meta.id).catch(() => null),
          marketDataService
            .getHistoricalWithMetrics(meta.id, chartRange, chartRange === '5y' ? '1wk' : '1d')
            .catch(() => ({ bars: [], source: '', metrics: null })),
        ]);
        if (cancelled) return;
        setResearchBundle(resBundle?.research || null);
        setResearchBars(hist.bars || []);
        setResearchMetrics(hist.metrics || null);

        if (activeModuleId === 'mod-peer-benchmarking' && resBundle?.research?.similarStocks) {
          setLoadingPeers(true);
          const peerIds = resBundle.research.similarStocks.slice(0, 5).map((p) => p.assetId);
          const bundles = await Promise.all(
            peerIds.map(async (pid) => {
              const r = await marketDataService.getStockResearch(pid).catch(() => null);
              return r?.research ? ([pid, r.research] as const) : null;
            })
          );
          if (!cancelled) {
            const map: Record<string, StockResearchBundle> = {};
            bundles.forEach((b) => {
              if (b) map[b[0]] = b[1];
            });
            setPeerBundles(map);
            setLoadingPeers(false);
          }
        }
      } finally {
        if (!cancelled) setLoadingDetail(false);
      }
    };

    resolveAndLoad();
    return () => {
      cancelled = true;
    };
  }, [activeModuleId, focusedAssetId, chartRange]);

  // Load normalized base-100 series & fundamentals for Module 04 Compare
  useEffect(() => {
    if (activeModuleId !== 'mod-compare-stocks' || compareAssetIds.length === 0) return;
    let cancelled = false;
    setLoadingCompare(true);
    const interval = compareRange === '5y' ? '1wk' : '1d';

    Promise.all(
      compareAssetIds.map(async (id) => {
        const [hist, res] = await Promise.all([
          marketDataService.getHistoricalWithMetrics(id, compareRange, interval).catch(() => null),
          marketDataService.getStockResearch(id).catch(() => null),
        ]);
        return { id, hist, res: res?.research || null };
      })
    )
      .then((results) => {
        if (cancelled) return;
        const rMap: Record<string, StockResearchBundle> = {};
        const byDate = new Map<string, Record<string, any>>();

        for (const item of results) {
          if (item.res) rMap[item.id] = item.res;
          const bars = item.hist?.bars || [];
          if (bars.length < 2) continue;
          const base = bars[0].close || 1;
          for (const b of bars) {
            const dk = b.timestamp.slice(0, 10);
            const row = byDate.get(dk) || { date: dk };
            row[item.id] = Number(((b.close / base) * 100).toFixed(2));
            byDate.set(dk, row);
          }
        }

        const merged = Array.from(byDate.values()).sort((a, b) =>
          String(a.date).localeCompare(String(b.date))
        );
        setCompareResearch(rMap);
        setCompareSeries(merged);
      })
      .finally(() => {
        if (!cancelled) setLoadingCompare(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeModuleId, compareAssetIds, compareRange]);

  const sectors = useMemo(() => {
    const s = new Set<string>();
    curatedStocks.forEach((c) => {
      if (c.sector) s.add(c.sector);
    });
    return ['ALL', ...Array.from(s).sort()];
  }, [curatedStocks]);

  const mergedCuratedStocks = useMemo(
    () =>
      curatedStocks.map((row) => ({
        ...row,
        quote: quotesMap.get(row.assetId) || row.quote,
      })),
    [curatedStocks, quotesMap]
  );

  const filteredCurated = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const list = mergedCuratedStocks.filter((row) => {
      if (indexFilter !== 'ALL' && !row.indices.includes(indexFilter as any)) return false;
      if (capFilter !== 'ALL' && row.marketCapTier !== capFilter) return false;
      if (sectorFilter !== 'ALL' && row.sector !== sectorFilter) return false;
      if (q && !`${row.symbol} ${row.name} ${row.sector}`.toLowerCase().includes(q)) return false;

      if (factorPreset === 'VALUE' && (row.peRatio === null || row.peRatio > 25)) return false;
      if (factorPreset === 'GROWTH' && (row.roe === null || row.roe < 16)) return false;
      if (factorPreset === 'DIVIDEND' && (row.dividendYield === null || row.dividendYield < 1.5)) return false;
      if (factorPreset === 'QUALITY' && (row.roe === null || row.roe < 18 || (row.debtToEquity ?? 99) > 0.6)) return false;
      if (factorPreset === 'LOW_DEBT' && (row.debtToEquity === null || row.debtToEquity > 0.3)) return false;

      return true;
    });

    if (sortKey === 'change_desc') {
      return [...list].sort((a, b) => (b.quote?.changePercent ?? -999) - (a.quote?.changePercent ?? -999));
    }
    if (sortKey === 'change_asc') {
      return [...list].sort((a, b) => (a.quote?.changePercent ?? 999) - (b.quote?.changePercent ?? 999));
    }
    if (sortKey === 'pe_asc') {
      return [...list].sort((a, b) => (a.peRatio ?? 999) - (b.peRatio ?? 999));
    }
    if (sortKey === 'roe_desc') {
      return [...list].sort((a, b) => (b.roe ?? -999) - (a.roe ?? -999));
    }
    if (sortKey === 'div_desc') {
      return [...list].sort((a, b) => (b.dividendYield ?? -999) - (a.dividendYield ?? -999));
    }
    return list;
  }, [mergedCuratedStocks, indexFilter, capFilter, sectorFilter, factorPreset, searchFilter, sortKey]);

  const aiFilteredStocks = useMemo(() => {
    if (!aiCriteria) return curatedStocks.slice(0, 15);
    const list = curatedStocks.filter((row) => {
      if (aiCriteria.sectors?.length) {
        const matchedSector = aiCriteria.sectors.some((s: string) =>
          row.sector.toLowerCase().includes(s.toLowerCase())
        );
        if (!matchedSector) return false;
      }
      if (aiCriteria.capTiers?.length && !aiCriteria.capTiers.includes(row.marketCapTier)) {
        return false;
      }
      if (aiCriteria.indices?.length) {
        const matchedIdx = aiCriteria.indices.some((ix: string) => row.indices.includes(ix as any));
        if (!matchedIdx) return false;
      }
      if (typeof aiCriteria.maxPe === 'number' && (row.peRatio === null || row.peRatio > aiCriteria.maxPe)) {
        return false;
      }
      if (typeof aiCriteria.minPe === 'number' && (row.peRatio === null || row.peRatio < aiCriteria.minPe)) {
        return false;
      }
      if (typeof aiCriteria.minRoe === 'number' && (row.roe === null || row.roe < aiCriteria.minRoe)) {
        return false;
      }
      if (
        typeof aiCriteria.maxDebtToEquity === 'number' &&
        (row.debtToEquity === null || row.debtToEquity > aiCriteria.maxDebtToEquity)
      ) {
        return false;
      }
      if (
        typeof aiCriteria.minDividendYield === 'number' &&
        (row.dividendYield === null || row.dividendYield < aiCriteria.minDividendYield)
      ) {
        return false;
      }
      return true;
    });

    if (aiCriteria.sortBy === 'pe_asc') {
      list.sort((a, b) => (a.peRatio ?? 999) - (b.peRatio ?? 999));
    } else if (aiCriteria.sortBy === 'roe_desc') {
      list.sort((a, b) => (b.roe ?? -999) - (a.roe ?? -999));
    } else if (aiCriteria.sortBy === 'dividend_desc') {
      list.sort((a, b) => (b.dividendYield ?? -999) - (a.dividendYield ?? -999));
    } else if (aiCriteria.sortBy === 'change_desc') {
      list.sort((a, b) => (b.quote?.changePercent ?? -999) - (a.quote?.changePercent ?? -999));
    }
    return list;
  }, [curatedStocks, aiCriteria]);

  const curatedColumns = useMemo<ColumnDef<CuratedIndianEquityRow>[]>(
    () => [
      {
        accessorKey: 'symbol',
        header: 'Company',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5 text-left min-w-[175px]">
            <AssetLogo
              assetId={row.original.assetId}
              symbol={row.original.symbol}
              name={row.original.name}
              assetClass="indian_equity"
              size="xs"
            />
            <div className="min-w-0">
              <div className="font-bold text-[var(--inv-text)] truncate">{row.original.symbol}</div>
              <div className="text-[10px] text-[var(--inv-text-muted)] truncate max-w-[160px]">
                {row.original.name}
              </div>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'sector',
        header: 'Sector',
        cell: ({ row }) => <span className="text-[var(--inv-text-secondary)] text-[11px]">{row.original.sector}</span>,
      },
      {
        accessorKey: 'marketCapTier',
        header: 'Cap',
        cell: ({ row }) => <span className="font-mono text-[11px] text-[var(--inv-text-secondary)]">{row.original.marketCapTier}</span>,
      },
      {
        id: 'price',
        header: 'Price (INR)',
        accessorFn: (r) => r.quote?.price ?? 0,
        cell: ({ row }) => (
          <span className="font-mono font-bold text-[var(--inv-text)] tabular-nums">
            {formatAssetPrice(row.original.quote?.price ?? null, 'INR', 'indian_equity')}
          </span>
        ),
      },
      {
        id: 'changePercent',
        header: '1D %',
        accessorFn: (r) => r.quote?.changePercent ?? -999,
        cell: ({ row }) => {
          const pct = row.original.quote?.changePercent;
          if (pct === null || pct === undefined) return <span className="font-mono text-[var(--inv-text-muted)]">—</span>;
          const pos = pct >= 0;
          return (
            <span className={`font-mono font-bold tabular-nums ${pos ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'}`}>
              {pos ? '+' : ''}
              {pct.toFixed(2)}%
            </span>
          );
        },
      },
      {
        accessorKey: 'peRatio',
        header: 'P/E',
        cell: ({ row }) => (
          <span className="font-mono text-[var(--inv-text-secondary)] tabular-nums">
            {formatFieldVal(row.original.peRatio, 'x')}
          </span>
        ),
      },
      {
        accessorKey: 'roe',
        header: 'ROE %',
        cell: ({ row }) => (
          <span className="font-mono text-[var(--inv-text-secondary)] tabular-nums">
            {formatFieldVal(row.original.roe, '%')}
          </span>
        ),
      },
      {
        accessorKey: 'debtToEquity',
        header: 'D/E',
        cell: ({ row }) => (
          <span className="font-mono text-[var(--inv-text-secondary)] tabular-nums">
            {formatFieldVal(row.original.debtToEquity, 'x')}
          </span>
        ),
      },
      {
        accessorKey: 'dividendYield',
        header: 'Div %',
        cell: ({ row }) => (
          <span className="font-mono text-[var(--inv-text-secondary)] tabular-nums">
            {formatFieldVal(row.original.dividendYield, '%')}
          </span>
        ),
      },
      {
        id: 'actions',
        header: 'Actions',
        enableSorting: false,
        cell: ({ row }) => {
          const id = row.original.assetId;
          const watched = isWatchlisted(id);
          const compared = compareAssetIds.includes(id);
          return (
            <div className="inline-flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => onQuickToggleWatchlist(id)}
                className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                  watched
                    ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40'
                    : 'border-[var(--inv-border)] text-[var(--inv-text-muted)] hover:text-amber-500'
                }`}
                title="Watchlist"
              >
                <Star className={`w-3 h-3 ${watched ? 'fill-amber-500 text-amber-500' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => onToggleCompare(id)}
                className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                  compared
                    ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/40'
                    : 'border-[var(--inv-border)] text-[var(--inv-text-muted)] hover:text-teal-500'
                }`}
                title="Compare"
              >
                <Scale className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusedAssetId(id);
                  onSelectModule('mod-company-research', { focusAssetId: id });
                }}
                className="px-2 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-[10px] font-semibold text-[var(--inv-primary)] hover:border-[var(--inv-primary)] cursor-pointer"
              >
                Research
              </button>
            </div>
          );
        },
      },
    ],
    [compareAssetIds, isWatchlisted, onQuickToggleWatchlist, onSelectModule, onToggleCompare, setFocusedAssetId]
  );

  const handleRunAiScreener = async (e: React.FormEvent) => {
    e.preventDefault();
    if (aiPrompt.trim().length < 3) return;
    setAiScreenerLoading(true);
    setAiScreenerError(null);
    try {
      const resp = await fetch('/api/investment/ai/screener', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: aiPrompt.trim() }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'AI Stock Screener returned an error');
      }
      setAiCriteria(json.criteria);
    } catch (err: any) {
      setAiScreenerError(err?.message || 'AI Stock Screener request failed');
    } finally {
      setAiScreenerLoading(false);
    }
  };

  const handleRunAiResearchSummary = async () => {
    if (!researchAsset) return;
    setAiReportLoading(true);
    setAiReportError(null);
    try {
      const resp = await fetch('/api/investment/ai/research-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          symbol: researchAsset.symbol,
          name: researchAsset.name,
          exchange: researchAsset.exchange,
          sector: researchBundle?.about.sector || researchAsset.sector,
          currency: researchBundle?.currency || researchAsset.currency,
          fundamentals: researchBundle?.fundamentals,
          growth: researchBundle?.growth,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.success) {
        throw new Error(json.error || 'AI Research Summary unavailable');
      }
      setAiReportSummary(json.report);
    } catch (err: any) {
      setAiReportError(err?.message || 'AI Research Summary request failed');
    } finally {
      setAiReportLoading(false);
    }
  };

  // ==================== MODULE 02: DISCOVER STOCKS ====================
  if (activeModuleId === 'mod-discover-stocks') {
    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="02"
          title="Discover Stocks & Equity Screener"
          subtitle="Screen curated Nifty 50/100/200/500 leaders by valuation, ROE, leverage, and dividend yield — or explore all 8,100+ NSE/BSE listings."
          badge={`${filteredCurated.length} MATCHED`}
          rightSlot={
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
              <button
                type="button"
                onClick={() => setDiscoverTab('curated')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  discoverTab === 'curated'
                    ? 'bg-[var(--inv-primary)] text-white shadow-xs'
                    : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                }`}
              >
                Curated Benchmarks ({curatedStocks.length})
              </button>
              <button
                type="button"
                onClick={() => setDiscoverTab('full_universe')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  discoverTab === 'full_universe'
                    ? 'bg-[var(--inv-primary)] text-white shadow-xs'
                    : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                }`}
              >
                Full 8,100+ NSE/BSE Master
              </button>
            </div>
          }
        />

        {discoverTab === 'full_universe' ? (
          <IndianUniverseExplorer
            onOpenAsset={onOpenAsset}
            isWatchlisted={isWatchlisted}
            onQuickToggleWatchlist={onQuickToggleWatchlist}
          />
        ) : (
          <div className="space-y-4">
            {/* Multi-Factor Filter Bar */}
            <div className="financial-card p-4 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                <div className="relative lg:col-span-2">
                  <Search className="w-3.5 h-3.5 text-[var(--inv-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Filter symbol, company, sector..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                  />
                </div>
                <select
                  value={indexFilter}
                  onChange={(e) => setIndexFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                >
                  <option value="ALL">All Nifty Indices</option>
                  <option value="NIFTY 50">NIFTY 50</option>
                  <option value="NIFTY NEXT 50">NIFTY NEXT 50</option>
                  <option value="NIFTY 100">NIFTY 100</option>
                  <option value="NIFTY 200">NIFTY 200</option>
                  <option value="NIFTY 500">NIFTY 500</option>
                </select>
                <select
                  value={capFilter}
                  onChange={(e) => setCapFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                >
                  <option value="ALL">All Market Caps</option>
                  <option value="Large Cap">Large Cap</option>
                  <option value="Mid Cap">Mid Cap</option>
                  <option value="Small Cap">Small Cap</option>
                </select>
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                >
                  {sectors.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec === 'ALL' ? 'All Sectors' : sec}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--inv-border)]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-mono text-[var(--inv-text-muted)] mr-1 inline-flex items-center gap-1">
                    <Filter className="w-3 h-3 text-[var(--inv-primary)]" /> Factor:
                  </span>
                  {(
                    [
                      ['ALL', 'All Equities'],
                      ['VALUE', 'Value (P/E <= 25x)'],
                      ['GROWTH', 'High ROE (>= 16%)'],
                      ['QUALITY', 'Quality Moat'],
                      ['DIVIDEND', 'Dividend >= 1.5%'],
                      ['LOW_DEBT', 'Low Leverage (D/E <= 0.3x)'],
                    ] as [ScreenerPresetId, string][]
                  ).map(([pid, label]) => (
                    <button
                      key={pid}
                      type="button"
                      onClick={() => setFactorPreset(pid)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono cursor-pointer border transition-colors ${
                        factorPreset === pid
                          ? 'bg-[var(--inv-primary)] text-white border-transparent font-semibold shadow-xs'
                          : 'bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] border-[var(--inv-border)] hover:text-[var(--inv-text)]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Sort & View Switcher */}
                  <select
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as DiscoverSortKey)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                  >
                    <option value="default">Sort: Index Default</option>
                    <option value="change_desc">Top Gainers (1D %)</option>
                    <option value="change_asc">Top Decliners (1D %)</option>
                    <option value="pe_asc">Lowest P/E Ratio</option>
                    <option value="roe_desc">Highest ROE %</option>
                    <option value="div_desc">Highest Dividend %</option>
                  </select>

                  <div className="inline-flex items-center p-0.5 rounded-lg bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
                    <button
                      type="button"
                      onClick={() => setDiscoverViewMode('cards')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        discoverViewMode === 'cards'
                          ? 'bg-[var(--inv-primary)] text-white'
                          : 'text-[var(--inv-text-secondary)]'
                      }`}
                    >
                      <LayoutGrid className="w-3.5 h-3.5" /> Cards
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscoverViewMode('table')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        discoverViewMode === 'table'
                          ? 'bg-[var(--inv-primary)] text-white'
                          : 'text-[var(--inv-text-secondary)]'
                      }`}
                    >
                      <Table2 className="w-3.5 h-3.5" /> Table
                    </button>
                  </div>

                  {/* Save Current Filter Preset to Firestore */}
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={screenerName}
                      onChange={(e) => setScreenerName(e.target.value)}
                      placeholder="Preset name..."
                      className="px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] w-32"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const title = screenerName.trim() || `${indexFilter} · ${factorPreset}`;
                        await onSaveScreener({
                          name: title,
                          market: 'india',
                          filters: { indexFilter, capFilter, sectorFilter, factorPreset, searchFilter },
                        });
                        setScreenerName('');
                      }}
                      className="inv-btn-primary inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" /> Save
                    </button>
                  </div>
                </div>
              </div>

              {savedScreeners.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--inv-border)]">
                  <span className="text-[10px] font-mono uppercase text-[var(--inv-text-muted)]">Saved Views:</span>
                  {savedScreeners.map((sc) => (
                    <div
                      key={sc.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setIndexFilter(sc.filters.indexFilter || 'ALL');
                          setCapFilter(sc.filters.capFilter || 'ALL');
                          setSectorFilter(sc.filters.sectorFilter || 'ALL');
                          setFactorPreset(sc.filters.factorPreset || 'ALL');
                          setSearchFilter(sc.filters.searchFilter || '');
                        }}
                        className="text-[var(--inv-text)] font-semibold hover:text-[var(--inv-primary)] cursor-pointer"
                      >
                        {sc.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteScreener(sc.id)}
                        className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                        aria-label={`Delete ${sc.name}`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {loadingCurated ? (
              <div className="p-10 text-center text-xs text-[var(--inv-text-secondary)] financial-card">
                <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--inv-primary)]" />
                Loading NSE curated universe &amp; market quotes...
              </div>
            ) : discoverViewMode === 'cards' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {filteredCurated.map((row) => {
                  const pct = row.quote?.changePercent ?? null;
                  const pos = (pct ?? 0) >= 0;
                  const watched = isWatchlisted(row.assetId);
                  const compared = compareAssetIds.includes(row.assetId);
                  const assetMeta = CATALOG_BY_ID.get(row.assetId);

                  return (
                    <div
                      key={row.assetId}
                      onClick={() => assetMeta && onOpenAsset(assetMeta, row.quote || undefined)}
                      className="financial-card p-4 space-y-3.5 cursor-pointer group"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <AssetLogo
                            assetId={row.assetId}
                            symbol={row.symbol}
                            name={row.name}
                            assetClass="indian_equity"
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-extrabold text-[var(--inv-text)] group-hover:text-[var(--inv-primary)] transition-colors truncate">
                              {row.symbol}
                            </div>
                            <div className="text-[11px] text-[var(--inv-text-muted)] truncate">
                              {row.name}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => onQuickToggleWatchlist(row.assetId)}
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              watched
                                ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40'
                                : 'border-[var(--inv-border)] text-[var(--inv-text-muted)] hover:text-amber-500'
                            }`}
                            title="Watchlist"
                          >
                            <Star className={`w-3.5 h-3.5 ${watched ? 'fill-amber-500 text-amber-500' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleCompare(row.assetId)}
                            className={`p-1.5 rounded-lg border cursor-pointer ${
                              compared
                                ? 'bg-teal-500/15 text-teal-600 dark:text-teal-400 border-teal-500/40'
                                : 'border-[var(--inv-border)] text-[var(--inv-text-muted)] hover:text-teal-500'
                            }`}
                            title="Compare"
                          >
                            <Scale className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-baseline justify-between gap-2 pt-1">
                        <div>
                          <div className="text-lg font-extrabold font-mono text-[var(--inv-text)] tabular-nums">
                            {formatAssetPrice(row.quote?.price ?? null, 'INR', 'indian_equity')}
                          </div>
                          <div className="text-[10px] font-mono text-[var(--inv-text-muted)]">
                            {row.sector} · {row.marketCapTier}
                          </div>
                        </div>

                        {pct !== null && (
                          <span
                            className={`px-2 py-0.5 rounded-lg text-xs font-mono font-bold tabular-nums ${
                              pos
                                ? 'bg-emerald-500/12 text-[var(--inv-gain)]'
                                : 'bg-rose-500/12 text-[var(--inv-loss)]'
                            }`}
                          >
                            {pos ? '+' : ''}
                            {pct.toFixed(2)}%
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-4 gap-2 pt-2.5 border-t border-[var(--inv-border)] text-center font-mono text-[11px]">
                        <div>
                          <div className="text-[9px] text-[var(--inv-text-muted)] uppercase">P/E</div>
                          <div className="font-bold text-[var(--inv-text)]">{formatFieldVal(row.peRatio, 'x')}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[var(--inv-text-muted)] uppercase">ROE</div>
                          <div className="font-bold text-[var(--inv-text)]">{formatFieldVal(row.roe, '%')}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[var(--inv-text-muted)] uppercase">D/E</div>
                          <div className="font-bold text-[var(--inv-text)]">{formatFieldVal(row.debtToEquity, 'x')}</div>
                        </div>
                        <div>
                          <div className="text-[9px] text-[var(--inv-text-muted)] uppercase">Div %</div>
                          <div className="font-bold text-[var(--inv-text)]">{formatFieldVal(row.dividendYield, '%')}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <SortableDataTable
                data={filteredCurated}
                columns={curatedColumns}
                centerHeaders={false}
                pageSize={20}
                onRowClick={(row) => {
                  const asset = CATALOG_BY_ID.get(row.assetId);
                  if (asset) onOpenAsset(asset, row.quote || undefined);
                }}
              />
            )}
          </div>
        )}

        <DataDisclosureBar
          source="Yahoo Finance (Delayed Indian Equities) & NSE/BSE Synchronized Equity Master"
          currency="INR"
          limitations="Some fundamental ratios may read N/D when not disclosed in current snapshot feed."
        />
      </MotionReveal>
    );
  }

  // ==================== MODULE 03: COMPANY RESEARCH ====================
  const { quote: focusedLiveQuote } = useLiveQuote(
    researchAsset?.id || '',
    researchAsset ? quotesMap.get(researchAsset.id) : undefined
  );

  if (activeModuleId === 'mod-company-research') {
    const q = focusedLiveQuote || (researchAsset ? quotesMap.get(researchAsset.id) : undefined);
    const price = q?.price ?? researchBundle?.performance.currentPrice.value ?? null;
    const currency = researchBundle?.currency || researchAsset?.currency || 'INR';

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="03"
          title={researchAsset ? `${researchAsset.symbol} — ${researchAsset.name}` : 'Company Research'}
          subtitle="Institutional equity tearsheet: live/delayed price action, candlestick technicals, P&L statements, and valuation ratios."
          badge={researchAsset?.exchange || 'EQUITY'}
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={focusedAssetId}
                onChange={(e) => setFocusedAssetId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] max-w-[220px]"
              >
                {INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity' || a.assetClass === 'us_equity').map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} · {a.name}
                  </option>
                ))}
              </select>
              {researchAsset && (
                <button
                  type="button"
                  onClick={() => onOpenAsset(researchAsset, q)}
                  className="inv-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Full Research View <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          }
        />

        {loadingDetail && !researchBundle ? (
          <div className="p-12 text-center text-xs text-[var(--inv-text-secondary)] financial-card">
            <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--inv-primary)]" />
            Loading company research &amp; OHLC candles...
          </div>
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <MetricCard
                label="Last Traded Price"
                value={formatAssetPrice(price, currency, researchAsset?.assetClass || 'indian_equity')}
                changePct={q?.changePercent ?? null}
                badge={q?.dataStatus?.toUpperCase() || 'DELAYED'}
                sublabel={researchBundle?.provider || q?.provider || 'Exchange Feed'}
              />
              <MetricCard
                label="P/E (TTM) · P/B"
                value={`${formatFieldVal(researchBundle?.fundamentals.peTtm.value, 'x')} · ${formatFieldVal(
                  researchBundle?.fundamentals.pbRatio.value,
                  'x'
                )}`}
                sublabel={`Industry P/E: ${formatFieldVal(researchBundle?.fundamentals.industryPe.value, 'x')}`}
              />
              <MetricCard
                label="ROE · ROCE"
                value={`${formatFieldVal(researchBundle?.fundamentals.roe.value, '%')} · ${formatFieldVal(
                  researchBundle?.fundamentals.roce.value,
                  '%'
                )}`}
                sublabel={`Op. Margin: ${formatFieldVal(researchBundle?.fundamentals.operatingMargin.value, '%')}`}
              />
              <MetricCard
                label="1Y Return · Max DD"
                value={
                  researchMetrics
                    ? `${researchMetrics.totalReturnPct >= 0 ? '+' : ''}${researchMetrics.totalReturnPct.toFixed(1)}%`
                    : 'N/A'
                }
                sublabel={
                  researchMetrics
                    ? `Max Drawdown: -${researchMetrics.maxDrawdownPct.toFixed(1)}% · Vol: ${researchMetrics.annualizedVolatilityPct.toFixed(1)}%`
                    : 'Insufficient history'
                }
              />
            </div>

            {/* Interactive Candlestick Chart */}
            <div className="financial-card p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-[var(--inv-text)]">
                  Price Action &amp; Technical Overlay ({chartRange.toUpperCase()})
                </div>
                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
                  {(['1m', '3m', '6m', '1y', '5y'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setChartRange(r)}
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-mono uppercase cursor-pointer ${
                        chartRange === r
                          ? 'bg-[var(--inv-primary)] text-white font-bold'
                          : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <InvestmentChart
                bars={researchBars}
                currency={currency}
                height={330}
                liveQuote={q || null}
                interactiveToolbar
                onTechnicalSummaryChange={setTechSummary}
              />
              {techSummary && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-[var(--inv-border)] text-[11px] font-mono">
                  <div>
                    <span className="text-[var(--inv-text-muted)]">Short Trend: </span>
                    <span className="text-[var(--inv-text)] font-semibold">{techSummary.shortTrend}</span>
                  </div>
                  <div>
                    <span className="text-[var(--inv-text-muted)]">Medium Trend: </span>
                    <span className="text-[var(--inv-text)] font-semibold">{techSummary.mediumTrend}</span>
                  </div>
                  <div>
                    <span className="text-[var(--inv-text-muted)]">RSI (14): </span>
                    <span className="text-[var(--inv-text)] font-semibold">{techSummary.rsi14 ?? 'N/A'}</span>
                  </div>
                  <div>
                    <span className="text-[var(--inv-text-muted)]">ATR (14): </span>
                    <span className="text-[var(--inv-text)] font-semibold">{techSummary.atr14?.toFixed(2) ?? 'N/A'}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Financials + AI Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="financial-card p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-[var(--inv-text)]">Reported Financial Periods</h3>
                  <span className="text-[10px] font-mono text-[var(--inv-text-muted)]">
                    {researchBundle?.financials.source || 'Provider'}
                  </span>
                </div>
                {researchBundle && researchBundle.financials.yearly.length > 0 ? (
                  <MonochromeBarChart
                    data={researchBundle.financials.yearly.map((y) => ({
                      period: y.periodLabel,
                      revenue: y.revenue ? Math.round(y.revenue / (currency === 'INR' ? 1e7 : 1e6)) : 0,
                      netProfit: y.netProfit ? Math.round(y.netProfit / (currency === 'INR' ? 1e7 : 1e6)) : 0,
                    }))}
                    xKey="period"
                    bars={[
                      { key: 'revenue', label: currency === 'INR' ? 'Revenue (Cr)' : 'Revenue ($M)' },
                      { key: 'netProfit', label: currency === 'INR' ? 'Net Profit (Cr)' : 'Net Profit ($M)' },
                    ]}
                    height={210}
                  />
                ) : (
                  <div className="p-6 text-center text-xs text-[var(--inv-text-muted)] border border-dashed border-[var(--inv-border)] rounded-xl">
                    Financial statements are Not Disclosed by current provider for this ticker.
                  </div>
                )}
              </div>

              <div className="financial-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-indigo-500" />
                    AI Research Synthesis
                  </h3>
                  <button
                    type="button"
                    disabled={aiReportLoading}
                    onClick={handleRunAiResearchSummary}
                    className="inv-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    {aiReportLoading ? 'Generating...' : 'Generate Summary'}
                  </button>
                </div>

                {aiReportError && (
                  <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-xs text-[var(--inv-loss)]">
                    {aiReportError}
                  </div>
                )}

                {aiReportSummary ? (
                  <div className="space-y-2.5 text-xs">
                    <p className="text-[var(--inv-text)] leading-relaxed">{aiReportSummary.executiveSummary}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                        <div className="text-[10px] font-mono font-bold uppercase text-emerald-600 dark:text-emerald-400 mb-1">
                          Key Strengths
                        </div>
                        <ul className="space-y-1 text-[var(--inv-text-secondary)] list-disc pl-4">
                          {aiReportSummary.keyStrengths.map((s, idx) => (
                            <li key={idx}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25">
                        <div className="text-[10px] font-mono font-bold uppercase text-rose-600 dark:text-rose-400 mb-1">
                          Key Risks
                        </div>
                        <ul className="space-y-1 text-[var(--inv-text-secondary)] list-disc pl-4">
                          {aiReportSummary.keyRisks.map((r, idx) => (
                            <li key={idx}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                    <div className="text-[10px] font-mono text-[var(--inv-text-muted)]">
                      Sources: {aiReportSummary.dataSources.join(', ')} · Missing: {aiReportSummary.missingData}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">
                    {researchBundle?.about.description ||
                      'Click "Generate Summary" to synthesize strengths, balance-sheet risks, and disclosure gaps strictly from verified filings.'}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}
      </MotionReveal>
    );
  }

  // ==================== MODULE 04: COMPARE STOCKS ====================
  if (activeModuleId === 'mod-compare-stocks') {
    const selectedAssets = compareAssetIds
      .map((id) => CATALOG_BY_ID.get(id))
      .filter((a): a is AssetMetadata => Boolean(a));

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="04"
          title="Compare Stocks & Multi-Asset Matrix"
          subtitle="Side-by-side Base-100 indexed return comparison and fundamental ratios across up to 5 assets."
          badge={`${selectedAssets.length} / 5 SELECTED`}
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value) onToggleCompare(e.target.value);
                }}
                className="px-3 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                <option value="">+ Add Security to Compare...</option>
                {INVESTMENT_ASSET_CATALOG.filter((a) => !compareAssetIds.includes(a.id)).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} · {a.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  onSaveComparison({
                    name: selectedAssets.map((s) => s.symbol).join(' vs '),
                    type: 'multi-asset',
                    assetIds: compareAssetIds,
                    period: compareRange,
                  })
                }
                className="inv-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
              >
                Save Comparison
              </button>
            </div>
          }
        />

        {/* Color-Coded Selected Chips */}
        <div className="flex flex-wrap items-center gap-2">
          {selectedAssets.map((a, idx) => (
            <div
              key={a.id}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-panel)] text-xs"
            >
              <span className={`w-2 h-2 rounded-full ${COMPARE_DOT_CLASSES[idx % COMPARE_DOT_CLASSES.length]}`} />
              <span className="font-bold text-[var(--inv-text)]">{a.symbol}</span>
              <span className="text-[var(--inv-text-muted)]">{a.exchange}</span>
              <button
                type="button"
                onClick={() => onToggleCompare(a.id)}
                className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer font-bold"
              >
                ×
              </button>
            </div>
          ))}
        </div>

        {/* Normalized Multi-Line Chart */}
        <div className="financial-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-bold text-[var(--inv-text)]">Normalized Return Curve (Base = 100)</div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
              {(['3m', '6m', '1y', '5y'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setCompareRange(r)}
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-mono uppercase cursor-pointer ${
                    compareRange === r
                      ? 'bg-[var(--inv-primary)] text-white font-bold'
                      : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>

          {loadingCompare ? (
            <div className="h-[280px] flex items-center justify-center text-xs text-[var(--inv-text-muted)]">
              Aligning historical closing bars...
            </div>
          ) : compareSeries.length > 0 ? (
            <MonochromeMultiLineChart
              data={compareSeries}
              xKey="date"
              height={280}
              series={selectedAssets.map((a) => ({ key: a.id, label: a.symbol }))}
              valueFormatter={(v) => v.toFixed(1)}
            />
          ) : (
            <div className="h-[240px] flex items-center justify-center text-xs text-[var(--inv-text-muted)]">
              Select at least 2 securities to visualize normalized relative performance.
            </div>
          )}
        </div>

        {/* Centered Zero-Stripe Comparison Matrix */}
        <div className="rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)] overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="border-b border-[var(--inv-border)] bg-[var(--inv-elevated)]">
                <th className="py-3 px-4 text-left font-semibold uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">
                  Metric
                </th>
                {selectedAssets.map((a) => (
                  <th
                    key={a.id}
                    className="py-3 px-4 text-center font-bold text-[var(--inv-text)] align-middle whitespace-nowrap"
                  >
                    {a.symbol}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[
                {
                  label: 'Current Price',
                  isChange: false,
                  fn: (a: AssetMetadata) => {
                    const q = quotesMap.get(a.id);
                    return formatAssetPrice(q?.price ?? null, a.currency, a.assetClass);
                  },
                },
                {
                  label: '1D / 24h Change',
                  isChange: true,
                  fn: (a: AssetMetadata) => {
                    const pct = quotesMap.get(a.id)?.changePercent;
                    return pct !== null && pct !== undefined
                      ? `${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%`
                      : '—';
                  },
                },
                {
                  label: 'Market Cap',
                  isChange: false,
                  fn: (a: AssetMetadata) => {
                    const mc = compareResearch[a.id]?.fundamentals.marketCap.value;
                    return mc ? formatCompactNumber(mc, a.currency === 'INR' ? '₹' : '$') : 'Not Disclosed';
                  },
                },
                {
                  label: 'P/E Ratio (TTM)',
                  isChange: false,
                  fn: (a: AssetMetadata) =>
                    formatFieldVal(compareResearch[a.id]?.fundamentals.peTtm.value ?? a.peRatio, 'x'),
                },
                {
                  label: 'P/B Ratio',
                  isChange: false,
                  fn: (a: AssetMetadata) =>
                    formatFieldVal(compareResearch[a.id]?.fundamentals.pbRatio.value ?? a.pbRatio, 'x'),
                },
                {
                  label: 'ROE %',
                  isChange: false,
                  fn: (a: AssetMetadata) =>
                    formatFieldVal(compareResearch[a.id]?.fundamentals.roe.value ?? a.roe, '%'),
                },
                {
                  label: 'Debt / Equity',
                  isChange: false,
                  fn: (a: AssetMetadata) =>
                    formatFieldVal(compareResearch[a.id]?.fundamentals.debtToEquity.value ?? a.debtToEquity, 'x'),
                },
                {
                  label: 'Dividend Yield',
                  isChange: false,
                  fn: (a: AssetMetadata) =>
                    formatFieldVal(compareResearch[a.id]?.fundamentals.dividendYield.value ?? a.dividendYield, '%'),
                },
              ].map((row) => (
                <tr key={row.label} className="border-b border-[var(--inv-border)] last:border-b-0 bg-[var(--inv-panel)] hover:bg-[var(--inv-hover)]">
                  <td className="py-3 px-4 text-left font-semibold text-[var(--inv-text-secondary)] align-middle whitespace-nowrap">
                    {row.label}
                  </td>
                  {selectedAssets.map((a) => {
                    const val = row.fn(a);
                    const pct = row.isChange ? quotesMap.get(a.id)?.changePercent : null;
                    const colorClass =
                      row.isChange && pct !== null && pct !== undefined
                        ? pct >= 0
                          ? 'text-[var(--inv-gain)] font-bold'
                          : 'text-[var(--inv-loss)] font-bold'
                        : 'text-[var(--inv-text)]';

                    return (
                      <td key={a.id} className={`py-3 px-4 text-center font-mono align-middle whitespace-nowrap ${colorClass}`}>
                        {val}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </MotionReveal>
    );
  }

  // ==================== MODULE 05: AI STOCK SCREENER ====================
  if (activeModuleId === 'mod-ai-screener') {
    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="05"
          title="AI Quantitative Stock Screener"
          subtitle="Describe investment criteria in plain English — Gemini parses transparent quantitative bounds and filters the equity universe."
          badge="GEMINI STRUCTURED"
        />

        <form onSubmit={handleRunAiScreener} className="financial-card p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
              placeholder='e.g. "Show low-debt Nifty 50 IT or FMCG stocks with ROE above 20% and PE below 35"'
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs sm:text-sm text-[var(--inv-text)]"
            />
            <button
              type="submit"
              disabled={aiScreenerLoading || aiPrompt.trim().length < 3}
              className="inv-btn-primary inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {aiScreenerLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Run AI Screen
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {[
              'Low debt PSU dividend stocks with PE under 18',
              'High ROE Nifty 50 Banking & Finance leaders',
              'IT services companies with ROE over 20%',
              'Large Cap Pharma & Healthcare stocks',
            ].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setAiPrompt(sample)}
                className="px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] hover:text-[var(--inv-primary)] hover:border-[var(--inv-primary)] cursor-pointer transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>
        </form>

        {aiScreenerError && (
          <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200">
            <strong>AI Screener Notice:</strong> {aiScreenerError} — You can still screen all 70+ curated equities interactively inside{' '}
            <button
              type="button"
              onClick={() => onSelectModule('mod-discover-stocks')}
              className="underline font-semibold text-[var(--inv-primary)] cursor-pointer"
            >
              02. Discover Stocks
            </button>
            .
          </div>
        )}

        {aiCriteria && (
          <div className="financial-card p-4 space-y-2.5">
            <div className="text-xs font-bold text-[var(--inv-text)]">Parsed Screening Interpretation</div>
            <p className="text-xs text-[var(--inv-text-secondary)]">{aiCriteria.explanation}</p>
            <div className="flex flex-wrap gap-2 text-[11px] font-mono text-[var(--inv-primary)]">
              {aiCriteria.maxPe && <span className="px-2 py-0.5 rounded-md border border-blue-500/30 bg-blue-500/10">Max P/E: {aiCriteria.maxPe}x</span>}
              {aiCriteria.minRoe && <span className="px-2 py-0.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">Min ROE: {aiCriteria.minRoe}%</span>}
              {aiCriteria.maxDebtToEquity !== null && aiCriteria.maxDebtToEquity !== undefined && (
                <span className="px-2 py-0.5 rounded-md border border-violet-500/30 bg-violet-500/10 text-violet-600 dark:text-violet-400">Max D/E: {aiCriteria.maxDebtToEquity}x</span>
              )}
              {aiCriteria.minDividendYield && (
                <span className="px-2 py-0.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400">Min Div Yield: {aiCriteria.minDividendYield}%</span>
              )}
              {aiCriteria.sectors?.map((s: string) => (
                <span key={s} className="px-2 py-0.5 rounded-md border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-[var(--inv-text)]">Sector: {s}</span>
              ))}
            </div>
            {aiCriteria.missingCriteriaNotes && (
              <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                Disclosure: {aiCriteria.missingCriteriaNotes}
              </div>
            )}
          </div>
        )}

        <SortableDataTable
          data={aiFilteredStocks}
          columns={curatedColumns}
          centerHeaders={false}
          pageSize={20}
          onRowClick={(row) => {
            const asset = CATALOG_BY_ID.get(row.assetId);
            if (asset) onOpenAsset(asset, row.quote || undefined);
          }}
        />
      </MotionReveal>
    );
  }

  // ==================== MODULE 06: PEER BENCHMARKING ====================
  if (activeModuleId === 'mod-peer-benchmarking') {
    const combinedPeers: { assetId: string; symbol: string; name: string; bundle: StockResearchBundle }[] = [];
    if (researchBundle && researchAsset) {
      combinedPeers.push({
        assetId: researchAsset.id,
        symbol: researchAsset.symbol,
        name: researchAsset.name,
        bundle: researchBundle,
      });
    }
    Object.entries(peerBundles).forEach(([id, b]) => {
      if (id !== researchAsset?.id) {
        combinedPeers.push({ assetId: id, symbol: b.symbol, name: b.name, bundle: b });
      }
    });

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="06"
          title="Sector Peer Benchmarking"
          subtitle="Evaluate relative valuation, return ratios, margins, and leverage strictly against verified same-sector exchange peers."
          badge={researchBundle?.about.sector || researchAsset?.sector || 'SECTOR PEERS'}
          rightSlot={
            <select
              value={focusedAssetId}
              onChange={(e) => setFocusedAssetId(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] max-w-[230px]"
            >
              {INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity').map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol} · {a.name}
                </option>
              ))}
            </select>
          }
        />

        {loadingDetail || loadingPeers ? (
          <div className="p-10 text-center text-xs text-[var(--inv-text-secondary)] financial-card">
            <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[var(--inv-primary)]" />
            Fetching verified sector peer bundles...
          </div>
        ) : combinedPeers.length === 0 ? (
          <div className="p-8 text-center text-xs text-[var(--inv-text-muted)] financial-card">
            No same-sector peers returned for the selected security.
          </div>
        ) : (
          <div className="rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)] overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-[var(--inv-border)] bg-[var(--inv-elevated)]">
                  <th className="py-3 px-4 text-left uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">Company</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">CMP</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">Market Cap</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">P/E (TTM)</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">P/B</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">ROE %</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">Op Margin</th>
                  <th className="py-3 px-4 text-center uppercase tracking-wider text-[10px] text-[var(--inv-text-muted)] align-middle">Debt / Eq</th>
                </tr>
              </thead>
              <tbody>
                {combinedPeers.map((p, idx) => (
                  <tr
                    key={p.assetId}
                    onClick={() => setFocusedAssetId(p.assetId)}
                    className={`border-b border-[var(--inv-border)] last:border-b-0 cursor-pointer ${
                      idx === 0 ? 'bg-blue-500/8' : 'bg-[var(--inv-panel)] hover:bg-[var(--inv-hover)]'
                    }`}
                  >
                    <td className="py-3 px-4 text-left align-middle">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-[var(--inv-text)]">{p.symbol}</span>
                        {idx === 0 && (
                          <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[var(--inv-primary)] text-white font-bold">
                            FOCUS
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-[var(--inv-text-muted)] truncate max-w-[180px]">{p.name}</div>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-[var(--inv-text)] align-middle">
                      {formatAssetPrice(p.bundle.performance.currentPrice.value, p.bundle.currency, 'indian_equity')}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[var(--inv-text-secondary)] align-middle">
                      {p.bundle.fundamentals.marketCap.value
                        ? formatCompactNumber(p.bundle.fundamentals.marketCap.value, '₹')
                        : 'N/D'}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[var(--inv-text-secondary)] align-middle">
                      {formatFieldVal(p.bundle.fundamentals.peTtm.value, 'x')}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[var(--inv-text-secondary)] align-middle">
                      {formatFieldVal(p.bundle.fundamentals.pbRatio.value, 'x')}
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-semibold text-[var(--inv-gain)] align-middle">
                      {formatFieldVal(p.bundle.fundamentals.roe.value, '%')}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[var(--inv-text-secondary)] align-middle">
                      {formatFieldVal(p.bundle.fundamentals.operatingMargin.value, '%')}
                    </td>
                    <td className="py-3 px-4 text-center font-mono text-[var(--inv-text-secondary)] align-middle">
                      {formatFieldVal(p.bundle.fundamentals.debtToEquity.value, 'x')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </MotionReveal>
    );
  }

  // ==================== MODULE 07: RESEARCH REPORTS & PDF EXPORT ====================
  return (
    <MotionReveal className="space-y-5">
      <div className="inv-no-print">
        <SectionHeader
          number="07"
          title="Institutional Equity Research Report"
          subtitle="Generate structured analyst briefs from verified market data with clean A4/PDF print formatting."
          badge="PRINT / PDF READY"
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={focusedAssetId}
                onChange={(e) => setFocusedAssetId(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] max-w-[220px]"
              >
                {INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'indian_equity' || a.assetClass === 'us_equity').map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} · {a.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={aiReportLoading}
                onClick={handleRunAiResearchSummary}
                className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                {aiReportLoading ? 'Synthesizing...' : 'Include AI Brief'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inv-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print / Export PDF
              </button>
            </div>
          }
        />
      </div>

      {/* Printable Tearsheet */}
      <div className="inv-print-sheet financial-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-4 border-b border-[var(--inv-border)]">
          <div className="space-y-1">
            <div className="font-mono text-[10px] uppercase tracking-widest text-[var(--inv-primary)] flex items-center gap-2 font-bold">
              <FileText className="w-3.5 h-3.5" />
              TRADEVAULT EQUITY RESEARCH BRIEF · EDUCATIONAL INFORMATIONAL REPORT
            </div>
            <h2 className="text-2xl font-extrabold text-[var(--inv-text)] tracking-tight">
              {researchAsset?.name} ({researchAsset?.symbol})
            </h2>
            <div className="text-xs font-mono text-[var(--inv-text-secondary)]">
              {researchAsset?.exchange} · Sector: {researchBundle?.about.sector || researchAsset?.sector || 'Not Disclosed'} · Date:{' '}
              {new Date().toISOString().slice(0, 10)}
            </div>
          </div>

          <div className="text-left sm:text-right font-mono tabular-nums">
            <div className="text-2xl font-extrabold text-[var(--inv-text)]">
              {formatAssetPrice(
                researchBundle?.performance.currentPrice.value ?? quotesMap.get(focusedAssetId)?.price ?? null,
                researchBundle?.currency || researchAsset?.currency || 'INR',
                researchAsset?.assetClass || 'indian_equity'
              )}
            </div>
            <div className="text-[11px] text-[var(--inv-text-muted)]">
              Source: {researchBundle?.provider || 'Exchange Delayed Feed'}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            ['Market Cap', researchBundle?.fundamentals.marketCap.value ? formatCompactNumber(researchBundle.fundamentals.marketCap.value, '₹') : 'N/D'],
            ['P/E (TTM)', formatFieldVal(researchBundle?.fundamentals.peTtm.value, 'x')],
            ['ROE %', formatFieldVal(researchBundle?.fundamentals.roe.value, '%')],
            ['Debt / Equity', formatFieldVal(researchBundle?.fundamentals.debtToEquity.value, 'x')],
            ['Op. Margin', formatFieldVal(researchBundle?.fundamentals.operatingMargin.value, '%')],
            ['Div Yield', formatFieldVal(researchBundle?.fundamentals.dividendYield.value, '%')],
            ['1Y Return', researchMetrics ? `${researchMetrics.totalReturnPct.toFixed(1)}%` : 'N/D'],
            ['1Y Max Drawdown', researchMetrics ? `-${researchMetrics.maxDrawdownPct.toFixed(1)}%` : 'N/D'],
          ].map(([k, v]) => (
            <div key={k} className="p-3 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]">
              <div className="text-[10px] font-mono uppercase text-[var(--inv-text-muted)]">{k}</div>
              <div className="mt-1 font-mono text-sm font-bold text-[var(--inv-text)]">{v}</div>
            </div>
          ))}
        </div>

        {aiReportSummary && (
          <div className="p-4 rounded-xl border border-indigo-500/25 bg-indigo-500/8 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
              AI Executive Synthesis
            </div>
            <p className="text-xs text-[var(--inv-text)] leading-relaxed">{aiReportSummary.executiveSummary}</p>
            <p className="text-xs text-[var(--inv-text-secondary)]">
              <strong>Valuation Perspective:</strong> {aiReportSummary.valuationPerspective}
            </p>
            <div className="text-[10px] font-mono text-[var(--inv-text-muted)]">
              Reporting Period: {aiReportSummary.reportingPeriod} · Uncertainty: {aiReportSummary.uncertainty}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="text-xs font-bold text-[var(--inv-text)]">Business Profile</div>
          <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">
            {researchBundle?.about.description || 'Corporate summary is not disclosed in the active snapshot.'}
          </p>
        </div>

        <DataDisclosureBar
          source={researchBundle?.provider || 'Yahoo Finance / Exchange Filings'}
          reportingDate={new Date().toISOString().slice(0, 10)}
          currency={researchBundle?.currency || 'INR'}
          limitations="Educational research report only. Does not constitute SEBI/SEC registered investment advice."
        />
      </div>
    </MotionReveal>
  );
};
