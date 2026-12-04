import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bell,
  BookOpen,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitCompare,
  Info,
  PieChart,
  Radio,
  RefreshCw,
  Share2,
  ShieldAlert,
  Star,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { CATALOG_BY_ID } from '@/config/investmentCatalog';
import { marketDataService } from '@/services/marketDataProvider';
import { useLiveQuote, useLiveQuoteStream } from '@/investment/hooks/useLiveQuoteStream';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import {
  recordRecentlyViewed,
  saveAlertRule,
  saveResearchNote,
  saveWatchlist,
  subscribeRecentlyViewed,
  subscribeResearchNotes,
  subscribeWatchlists,
} from '@/lib/investmentFirestore';
import {
  AssetMetadata,
  FinancialField,
  HistoricalBar,
  InvestmentAlertRule,
  InvestmentRecentlyViewed,
  InvestmentResearchNote,
  InvestmentWatchlist,
  MarketQuote,
  PerformanceAnalytics,
  StockResearchBundle,
} from '@/types/investment';
import { AssetLogo } from '@/components/investment/AssetLogo';
import { InvestmentChart, TechnicalSummaryMetrics } from '@/components/investment/InvestmentChart';
import { InvestmentGlobalSearch } from '@/components/investment/InvestmentGlobalSearch';
import {
  formatAssetPrice,
  formatCompactNumber,
  formatRelativeAge,
  getFreshnessMeta,
} from '@/lib/investmentFormat';

type TimeframeKey = '1D' | '1W' | '1M' | '3M' | '6M' | '1Y' | '5Y' | 'MAX';
const TIMEFRAMES: TimeframeKey[] = ['1D', '1W', '1M', '3M', '6M', '1Y', '5Y', 'MAX'];

const INTERVALS_BY_TF: Record<TimeframeKey, { id: string; label: string }[]> = {
  '1D': [
    { id: '1m', label: '1m' },
    { id: '5m', label: '5m' },
    { id: '15m', label: '15m' },
    { id: '30m', label: '30m' },
  ],
  '1W': [
    { id: '5m', label: '5m' },
    { id: '15m', label: '15m' },
    { id: '30m', label: '30m' },
    { id: '1h', label: '1h' },
  ],
  '1M': [
    { id: '1h', label: '1h' },
    { id: '1d', label: 'Daily' },
  ],
  '3M': [
    { id: '1d', label: 'Daily' },
    { id: '1wk', label: 'Weekly' },
  ],
  '6M': [
    { id: '1d', label: 'Daily' },
    { id: '1wk', label: 'Weekly' },
  ],
  '1Y': [
    { id: '1d', label: 'Daily' },
    { id: '1wk', label: 'Weekly' },
    { id: '1mo', label: 'Monthly' },
  ],
  '5Y': [
    { id: '1d', label: 'Daily' },
    { id: '1wk', label: 'Weekly' },
    { id: '1mo', label: 'Monthly' },
  ],
  MAX: [
    { id: '1wk', label: 'Weekly' },
    { id: '1mo', label: 'Monthly' },
  ],
};

function formatCroreOrCompact(val: number | null, currency: string): string {
  if (val === null || !Number.isFinite(val)) return 'Not Disclosed';
  if (currency === 'INR') {
    const abs = Math.abs(val);
    if (abs >= 1e7) {
      return `₹${(val / 1e7).toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
    }
    return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  }
  const sym = currency === 'USD' ? '$' : `${currency} `;
  return `${sym}${formatCompactNumber(val)}`;
}

function formatFieldDisplay(
  field: FinancialField<number> | undefined,
  currency: string,
  mode: 'currency_compact' | 'price' | 'ratio' | 'percent' | 'number' = 'number'
): { text: string; available: boolean; sublabel: string } {
  if (!field) {
    return { text: 'Not Disclosed', available: false, sublabel: 'Provider field missing' };
  }
  if (field.status !== 'available' || field.value === null) {
    const map: Record<string, string> = {
      not_disclosed: 'Not Disclosed',
      unsupported: 'Not Covered by Provider',
      stale: 'Awaiting Latest Filing',
      error: 'Data Request Failed',
    };
    return {
      text: map[field.status] || 'Not Disclosed',
      available: false,
      sublabel: field.explanation || 'Not disclosed by provider',
    };
  }

  let text = String(field.value);
  if (mode === 'currency_compact') {
    text = formatCroreOrCompact(field.value, currency);
  } else if (mode === 'price') {
    const sym = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
    text = `${sym}${field.value.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  } else if (mode === 'ratio') {
    text = `${field.value.toFixed(2)}x`;
  } else if (mode === 'percent') {
    text = `${field.value.toFixed(2)}%`;
  } else {
    text = field.value.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  const subParts = [
    field.period,
    field.isCalculated ? 'Calculated' : 'Reported',
    field.asOf ? field.asOf.slice(0, 10) : null,
  ].filter(Boolean);

  return {
    text,
    available: true,
    sublabel: subParts.join(' · '),
  };
}

interface ExpandableSectionProps {
  id: string;
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  rightSlot?: React.ReactNode;
  children: React.ReactNode;
}

const ExpandableSection: React.FC<ExpandableSectionProps> = ({
  id,
  title,
  subtitle,
  defaultOpen = true,
  rightSlot,
  children,
}) => {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section
      id={id}
      className="tv-premium-card rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c]"
    >
      <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-white/5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
        >
          <span className="p-1 rounded-md text-slate-400 group-hover:text-[var(--accent)] transition-colors">
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {subtitle}
              </p>
            )}
          </div>
        </button>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>
      {open && <div className="p-4 sm:p-5">{children}</div>}
    </section>
  );
};

export default function InvestmentAssetDetail() {
  const { assetId } = useParams<{ assetId: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const uid = user?.uid;

  const decodedId = assetId ? decodeURIComponent(assetId) : '';
  const [asset, setAsset] = useState<AssetMetadata | null>(() =>
    decodedId ? CATALOG_BY_ID.get(decodedId) || null : null
  );
  const [loadingAsset, setLoadingAsset] = useState<boolean>(() => !CATALOG_BY_ID.has(decodedId));

  // Chart & Research State
  const [range, setRange] = useState<TimeframeKey>('1Y');
  const [interval, setInterval] = useState<string>('1d');
  const [bars, setBars] = useState<HistoricalBar[]>([]);
  const [historySource, setHistorySource] = useState('');
  const [metrics, setMetrics] = useState<PerformanceAnalytics | null>(null);
  const [loadingChart, setLoadingChart] = useState(true);
  const [techSummary, setTechSummary] = useState<TechnicalSummaryMetrics | null>(null);

  const [restQuote, setRestQuote] = useState<MarketQuote | null>(null);
  const [research, setResearch] = useState<StockResearchBundle | null>(null);
  const [loadingResearch, setLoadingResearch] = useState(true);
  const [finPeriodTab, setFinPeriodTab] = useState<'quarterly' | 'yearly'>('quarterly');
  const [finMetricChart, setFinMetricChart] = useState<'revenue' | 'netProfit' | 'eps' | 'margin'>('revenue');
  const [peerQuotes, setPeerQuotes] = useState<Record<string, MarketQuote>>({});
  const [recentQuotes, setRecentQuotes] = useState<Record<string, MarketQuote>>({});

  // User Actions & Firestore State
  const [watchlists, setWatchlists] = useState<InvestmentWatchlist[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<InvestmentRecentlyViewed[]>([]);
  const [existingNote, setExistingNote] = useState<InvestmentResearchNote | undefined>(undefined);
  const [copiedShare, setCopiedShare] = useState(false);

  // Alert & Note Form State
  const [showToolsTab, setShowToolsTab] = useState<'none' | 'alert' | 'note'>('none');
  const [alertCond, setAlertCond] = useState<InvestmentAlertRule['conditionType']>('price_above');
  const [alertVal, setAlertVal] = useState('');
  const [alertSavedMsg, setAlertSavedMsg] = useState<string | null>(null);

  const [thesis, setThesis] = useState('');
  const [reason, setReason] = useState('');
  const [risks, setRisks] = useState('');
  const [valuationNotes, setValuationNotes] = useState('');
  const [horizon, setHorizon] = useState('3-5 Years');
  const [conviction, setConviction] = useState<'High' | 'Medium' | 'Speculative'>('Medium');
  const [noteSavedMsg, setNoteSavedMsg] = useState<string | null>(null);

  // Resolve ANY dynamic Indian NSE/BSE stock OR global catalog asset
  useEffect(() => {
    if (!decodedId) return;
    const local = CATALOG_BY_ID.get(decodedId) || null;
    setAsset(local);
    setLoadingAsset(!local);
    setResearch(null);
    setRestQuote(null);
    setBars([]);

    let cancelled = false;
    marketDataService
      .getInstrument(decodedId)
      .then((resolved) => {
        if (!cancelled && resolved) {
          setAsset(resolved);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAsset(false);
      });

    return () => {
      cancelled = true;
    };
  }, [decodedId]);

  // Subscribe to live WebSocket stream
  const streamMeta = useLiveQuoteStream(asset ? [asset.id] : []);
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(asset?.id || '', restQuote);
  const quote = liveQuote || restQuote;

  // Firestore Watchlists, Recently Viewed & Research Notes
  useEffect(() => {
    if (!uid || !asset) return;
    recordRecentlyViewed(uid, {
      assetId: asset.id,
      symbol: asset.symbol,
      name: asset.name,
      assetClass: asset.assetClass,
    }).catch(() => {});

    const unsubWl = subscribeWatchlists(uid, setWatchlists);
    const unsubRv = subscribeRecentlyViewed(uid, setRecentlyViewed);
    const unsubNotes = subscribeResearchNotes(uid, (notes) => {
      const found = notes.find((n) => n.assetId === asset.id);
      setExistingNote(found);
      if (found) {
        setThesis(found.thesis || '');
        setReason(found.reasonForInterest || '');
        setRisks(found.risks || '');
        setValuationNotes(found.valuationNotes || '');
        setHorizon(found.expectedHorizon || '3-5 Years');
        setConviction(found.conviction || 'Medium');
      } else {
        setThesis('');
        setReason('');
        setRisks('');
        setValuationNotes('');
      }
    });

    return () => {
      unsubWl();
      unsubRv();
      unsubNotes();
    };
  }, [uid, asset?.id]);

  // Fetch initial Quote + Full Company Research Bundle
  useEffect(() => {
    if (!asset) return;
    let cancelled = false;
    setLoadingResearch(true);

    marketDataService
      .getBatchQuotes({ ids: [asset.id] })
      .then((list) => {
        if (!cancelled && list[0]) {
          setRestQuote(list[0]);
          liveQuoteStore.seedQuotes(list);
        }
      })
      .catch(() => {});

    marketDataService
      .getStockResearch(asset.id)
      .then((res) => {
        if (!cancelled && res) {
          setResearch(res.research);
          // Fetch real prices for similar stocks
          const peerIds = res.research.similarStocks.map((s) => s.assetId);
          if (peerIds.length > 0) {
            marketDataService
              .getBatchQuotes({ ids: peerIds })
              .then((pQuotes) => {
                if (cancelled) return;
                const map: Record<string, MarketQuote> = {};
                pQuotes.forEach((q) => (map[q.id] = q));
                setPeerQuotes(map);
              })
              .catch(() => {});
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingResearch(false);
      });

    return () => {
      cancelled = true;
    };
  }, [asset?.id]);

  // Visibility-aware periodic refresh when market is open and feed is not live WebSocket
  useEffect(() => {
    if (!asset || asset.assetClass === 'crypto' || asset.assetClass === 'mutual_fund') return;
    const intervalId = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      const currentEntry = liveQuoteStore.getEntry(asset.id);
      if (currentEntry?.quote.dataStatus === 'live') return;
      const activeSess = streamMeta.sessions.find((s) =>
        asset.assetClass === 'indian_equity' || asset.assetClass === 'indian_index'
          ? s.marketId === 'india'
          : asset.assetClass === 'us_equity' || asset.assetClass === 'us_etf' || asset.assetClass === 'us_index'
            ? s.marketId === 'us'
            : asset.assetClass === 'metal' || asset.assetClass === 'commodity'
              ? s.marketId === 'metals'
              : s.marketId === 'forex'
      );
      if (
        activeSess &&
        activeSess.state !== 'open' &&
        activeSess.state !== 'pre_market' &&
        activeSess.state !== 'after_hours'
      ) {
        return;
      }
      marketDataService
        .getBatchQuotes({ ids: [asset.id] })
        .then((list) => {
          if (list[0]) {
            setRestQuote(list[0]);
            liveQuoteStore.seedQuotes(list);
          }
        })
        .catch(() => {});
    }, 20_000);
    return () => window.clearInterval(intervalId);
  }, [asset?.id, asset?.assetClass, streamMeta.sessions]);

  // Fetch quotes for Recently Viewed items
  useEffect(() => {
    const ids = recentlyViewed.slice(0, 8).map((r) => r.assetId);
    if (ids.length === 0) return;
    let cancelled = false;
    marketDataService
      .getBatchQuotes({ ids })
      .then((list) => {
        if (cancelled) return;
        const m: Record<string, MarketQuote> = {};
        list.forEach((q) => (m[q.id] = q));
        setRecentQuotes(m);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [recentlyViewed]);

  // Keep interval valid whenever timeframe changes
  useEffect(() => {
    const allowed = INTERVALS_BY_TF[range];
    if (!allowed.some((i) => i.id === interval)) {
      setInterval(allowed[allowed.length - 1].id);
    }
  }, [range]);

  // Fetch Historical OHLC Candles
  useEffect(() => {
    if (!asset) return;
    let cancelled = false;
    setLoadingChart(true);
    marketDataService
      .getHistoricalWithMetrics(asset.id, range.toLowerCase(), interval)
      .then((res) => {
        if (!cancelled) {
          setBars(res.bars);
          setHistorySource(res.source);
          setMetrics(res.metrics);
        }
      })
      .catch(() => {
        if (!cancelled) setBars([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingChart(false);
      });
    return () => {
      cancelled = true;
    };
  }, [asset?.id, range, interval]);

  const isWatchlisted = useMemo(
    () => (asset ? watchlists.some((w) => w.assetIds.includes(asset.id)) : false),
    [watchlists, asset]
  );

  const handleToggleWatchlist = async () => {
    if (!asset || watchlists.length === 0) return;
    const wl = watchlists[0];
    const exists = wl.assetIds.includes(asset.id);
    const nextIds = exists ? wl.assetIds.filter((i) => i !== asset.id) : [...wl.assetIds, asset.id];
    if (uid) {
      await saveWatchlist(uid, { ...wl, assetIds: nextIds, updatedAt: Date.now() });
    }
  };

  const handleShareLink = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(window.location.href).catch(() => {});
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2000);
    }
  };

  const handleCreateAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset) return;
    const num = Number(alertVal);
    if (!Number.isFinite(num) || num <= 0) return;
    const rule: InvestmentAlertRule = {
      id: `alr-${Date.now()}`,
      userId: uid || 'guest',
      assetId: asset.id,
      symbol: asset.symbol,
      assetName: asset.name,
      conditionType: alertCond,
      thresholdValue: num,
      active: true,
      dataSource: quote?.provider || 'Market Feed',
      lastEvaluatedAt: null,
      triggeredCount: 0,
      createdAt: Date.now(),
    };
    if (uid) await saveAlertRule(uid, rule);
    setAlertVal('');
    setAlertSavedMsg(`Price alert saved for ${asset.symbol}.`);
    setTimeout(() => setAlertSavedMsg(null), 3500);
  };

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!asset || !thesis.trim()) return;
    const note: InvestmentResearchNote = {
      id: existingNote?.id || `note-${Date.now()}`,
      userId: uid || 'guest',
      assetId: asset.id,
      symbol: asset.symbol,
      assetName: asset.name,
      thesis: thesis.trim(),
      reasonForInterest: reason.trim(),
      supportingEvidence: '',
      risks: risks.trim(),
      valuationNotes: valuationNotes.trim(),
      expectedHorizon: horizon,
      invalidationConditions: '',
      sourceLinks: research?.about.website || asset.website || '',
      reviewDate: new Date(Date.now() + 90 * 86400 * 1000).toISOString().slice(0, 10),
      conviction,
      createdAt: existingNote?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };
    if (uid) await saveResearchNote(uid, note);
    setNoteSavedMsg('Research thesis saved privately to Firestore.');
    setTimeout(() => setNoteSavedMsg(null), 3500);
  };

  const navigateToAsset = (targetId: string, assetClass?: string) => {
    if (assetClass === 'indian_equity' || targetId.startsWith('in-')) {
      navigate(`/investment/india/stocks/${encodeURIComponent(targetId)}`);
    } else {
      navigate(`/investment/asset/${encodeURIComponent(targetId)}`);
    }
  };

  if (loadingAsset) {
    return (
      <div className="max-w-7xl mx-auto py-16 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
        <RefreshCw className="w-5 h-5 animate-spin text-[var(--accent)]" />
        Loading security identity from synchronized exchange master...
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="max-w-4xl mx-auto py-8 space-y-6">
        <InvestmentGlobalSearch />
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c] p-8 text-center space-y-3">
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Instrument not found
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No active listing matched "{decodedId}" in the synchronized NSE/BSE &amp; global instrument catalog.
          </p>
          <button
            type="button"
            onClick={() => navigate('/investment')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Investment Center
          </button>
        </div>
      </div>
    );
  }

  const currency = research?.currency || quote?.currency || asset.currency || 'INR';
  const freshness = getFreshnessMeta(quote?.dataStatus);
  const isPositive = (quote?.changePercent ?? 0) >= 0;
  const flashClass =
    tickDirection === 'up'
      ? 'price-flash-up'
      : tickDirection === 'down'
        ? 'price-flash-down'
        : '';
  const tickColorClass =
    tickDirection === 'up' ? 'tick-up' : tickDirection === 'down' ? 'tick-down' : '';

  const currentMarketSession = streamMeta.sessions.find((s) =>
    asset.assetClass === 'crypto'
      ? s.marketId === 'crypto'
      : asset.assetClass === 'indian_equity' || asset.assetClass === 'indian_index'
        ? s.marketId === 'india'
        : asset.assetClass === 'us_equity' || asset.assetClass === 'us_etf' || asset.assetClass === 'us_index'
          ? s.marketId === 'us'
          : asset.assetClass === 'mutual_fund'
            ? s.marketId === 'mutual_fund'
            : asset.assetClass === 'metal' || asset.assetClass === 'commodity'
              ? s.marketId === 'metals'
              : s.marketId === 'forex'
  );

  // Financial statement active periods
  const activeStatements =
    finPeriodTab === 'quarterly'
      ? research?.financials.quarterly || []
      : research?.financials.yearly || [];

  const maxChartAbsVal = Math.max(
    1,
    ...activeStatements.map((s) => {
      const v =
        finMetricChart === 'revenue'
          ? s.revenue
          : finMetricChart === 'netProfit'
            ? s.netProfit
            : finMetricChart === 'eps'
              ? s.eps
              : s.operatingMarginPct;
      return Math.abs(v || 0);
    })
  );

  const isEquity = asset.assetClass === 'indian_equity' || asset.assetClass === 'us_equity';

  // Build Fundamental Metric cards array (all 18 required fields)
  const fundamentalRows = research
    ? [
        { label: 'Market Cap', f: formatFieldDisplay(research.fundamentals.marketCap, currency, 'currency_compact') },
        { label: 'P/E Ratio (TTM)', f: formatFieldDisplay(research.fundamentals.peTtm, currency, 'ratio') },
        { label: 'Forward P/E', f: formatFieldDisplay(research.fundamentals.peForward, currency, 'ratio') },
        { label: 'EPS (TTM)', f: formatFieldDisplay(research.fundamentals.epsTtm, currency, 'price') },
        { label: 'P/B Ratio', f: formatFieldDisplay(research.fundamentals.pbRatio, currency, 'ratio') },
        { label: 'ROE', f: formatFieldDisplay(research.fundamentals.roe, currency, 'percent') },
        { label: 'ROA', f: formatFieldDisplay(research.fundamentals.roa, currency, 'percent') },
        { label: 'ROCE', f: formatFieldDisplay(research.fundamentals.roce, currency, 'percent') },
        { label: 'EV / EBITDA', f: formatFieldDisplay(research.fundamentals.evToEbitda, currency, 'ratio') },
        { label: 'Dividend Yield', f: formatFieldDisplay(research.fundamentals.dividendYield, currency, 'percent') },
        { label: 'Industry P/E', f: formatFieldDisplay(research.fundamentals.industryPe, currency, 'ratio') },
        { label: 'Book Value', f: formatFieldDisplay(research.fundamentals.bookValue, currency, 'price') },
        { label: 'Debt-to-Equity', f: formatFieldDisplay(research.fundamentals.debtToEquity, currency, 'ratio') },
        { label: 'Face Value', f: formatFieldDisplay(research.fundamentals.faceValue, currency, 'price') },
        { label: 'Operating Margin', f: formatFieldDisplay(research.fundamentals.operatingMargin, currency, 'percent') },
        { label: 'Net Profit Margin', f: formatFieldDisplay(research.fundamentals.netProfitMargin, currency, 'percent') },
        { label: 'Revenue Growth', f: formatFieldDisplay(research.fundamentals.revenueGrowth, currency, 'percent') },
        { label: 'Profit Growth', f: formatFieldDisplay(research.fundamentals.profitGrowth, currency, 'percent') },
      ]
    : [];

  return (
    <div className="tv-inv-fintech min-h-full px-2 sm:px-4 lg:px-6 py-4">
      <div className="space-y-5 max-w-[1440px] mx-auto pb-12 min-w-0">
        {/* Universal Search Header */}
        <div className="py-2.5 border-b border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/investment')}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer whitespace-nowrap shrink-0"
          >
          <ArrowLeft className="w-4 h-4" />
          Investment Center
        </button>
        <div className="flex-1 min-w-0">
          <InvestmentGlobalSearch compact />
        </div>
      </div>

      {/* SECTION A — Company Header & Live Price Banner */}
      <header className="tv-premium-card rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c] p-4 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <AssetLogo
              assetId={asset.id}
              symbol={asset.symbol}
              name={asset.name}
              assetClass={asset.assetClass}
              size="lg"
            />
            <div className="min-w-0 space-y-1">
              <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug">
                {asset.name}
              </h1>
              {/* Clean unboxed identity metadata with typographic separators */}
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono text-slate-500 dark:text-slate-400">
                <span className="font-bold text-slate-800 dark:text-slate-200">{asset.symbol}</span>
                <span aria-hidden="true">·</span>
                <span>{asset.exchange}{asset.board ? ` (${asset.board})` : ''}</span>
                {asset.bseCode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>BSE {asset.bseCode}</span>
                  </>
                )}
                {asset.isin && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>ISIN {asset.isin}</span>
                  </>
                )}
                {(research?.about.sector || asset.sector) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-sans text-slate-600 dark:text-slate-300">
                      {research?.about.sector || asset.sector}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{currency}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleWatchlist}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
                isWatchlisted
                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                  : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-amber-500/50'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-amber-500 text-amber-500' : ''}`} />
              {isWatchlisted ? 'Watchlisted' : 'Watchlist'}
            </button>

            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)] cursor-pointer whitespace-nowrap"
            >
              {copiedShare ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Share2 className="w-3.5 h-3.5" />}
              {copiedShare ? 'Copied Link' : 'Share'}
            </button>

            <button
              type="button"
              onClick={() => navigate('/investment', { state: { compareAssetId: asset.id } })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)] cursor-pointer whitespace-nowrap"
            >
              <GitCompare className="w-3.5 h-3.5" />
              Compare
            </button>

            <button
              type="button"
              onClick={() => setShowToolsTab((t) => (t === 'alert' ? 'none' : 'alert'))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                showToolsTab === 'alert'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                  : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)]'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              Alert
            </button>

            <button
              type="button"
              onClick={() => setShowToolsTab((t) => (t === 'note' ? 'none' : 'note'))}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border cursor-pointer whitespace-nowrap ${
                showToolsTab === 'note'
                  ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                  : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Note
            </button>
          </div>
        </div>

        {/* Live / Delayed Price Row */}
        <div
          key={tickSeq}
          className={`flex flex-col sm:flex-row sm:items-end justify-between gap-4 pt-4 border-t border-slate-100 dark:border-white/5 rounded-lg ${flashClass}`}
        >
          <div className="space-y-1">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span
                className={`market-price text-3xl sm:text-4xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white tracking-tight ${tickColorClass}`}
              >
                {formatAssetPrice(quote?.price ?? research?.performance.currentPrice.value ?? null, currency, asset.assetClass)}
              </span>
              {quote?.changePercent !== null && quote?.changePercent !== undefined && (
                <span
                  className={`text-sm sm:text-base font-mono font-bold tabular-nums ${
                    isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {isPositive ? '+' : ''}
                  {quote.change !== null ? quote.change.toFixed(2) : ''} ({isPositive ? '+' : ''}
                  {quote.changePercent.toFixed(2)}%)
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 dark:text-slate-400">
              <span className={`font-bold ${freshness.textColor} inline-flex items-center gap-1`}>
                {quote?.dataStatus === 'live' && <Radio className="w-3 h-3 animate-pulse" />}
                {freshness.label}
              </span>
              {currentMarketSession && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{currentMarketSession.exchange}: {currentMarketSession.statusText}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span>{quote?.provider || research?.provider || 'Verified Provider'}</span>
              {(quote?.providerTimestamp || quote?.timestamp) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    Updated {formatRelativeAge(quote.providerTimestamp ?? quote.timestamp)}
                  </span>
                </>
              )}
            </div>
          </div>

          {metrics && (
            <div className="flex items-center gap-5 text-xs font-mono tabular-nums flex-wrap">
              <div>
                <div className="text-[10px] text-slate-500">{range} Return</div>
                <div className={`font-bold ${metrics.totalReturnPct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {metrics.totalReturnPct >= 0 ? '+' : ''}{metrics.totalReturnPct.toFixed(2)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Ann. Volatility</div>
                <div className="font-bold text-slate-900 dark:text-white">
                  {metrics.annualizedVolatilityPct.toFixed(1)}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Max Drawdown</div>
                <div className="font-bold text-rose-600 dark:text-rose-400">
                  -{metrics.maxDrawdownPct.toFixed(1)}%
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Inline Collapsible Price Alert / Research Note Drawer */}
        {showToolsTab === 'alert' && (
          <form onSubmit={handleCreateAlert} className="pt-4 border-t border-slate-100 dark:border-white/5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Condition</label>
              <select
                value={alertCond}
                onChange={(e) => setAlertCond(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs"
              >
                <option value="price_above">Price Above</option>
                <option value="price_below">Price Below</option>
                <option value="pct_move_abs">Absolute Move (%)</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Threshold ({currency})</label>
              <input
                type="number"
                step="any"
                required
                value={alertVal}
                onChange={(e) => setAlertVal(e.target.value)}
                placeholder={quote?.price ? String(quote.price) : 'Enter target'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
            >
              Save Price Alert
            </button>
            {alertSavedMsg && <p className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">{alertSavedMsg}</p>}
          </form>
        )}

        {showToolsTab === 'note' && (
          <form onSubmit={handleSaveNote} className="pt-4 border-t border-slate-100 dark:border-white/5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Core Thesis</label>
                <textarea
                  rows={2}
                  required
                  value={thesis}
                  onChange={(e) => setThesis(e.target.value)}
                  placeholder="Document your investment thesis and key business drivers..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">Key Risks &amp; Valuation Notes</label>
                <textarea
                  rows={2}
                  value={risks}
                  onChange={(e) => setRisks(e.target.value)}
                  placeholder="Key risks, margin pressure, competitive threats..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <select
                  value={conviction}
                  onChange={(e) => setConviction(e.target.value as any)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs"
                >
                  <option value="High">High Conviction</option>
                  <option value="Medium">Medium Conviction</option>
                  <option value="Speculative">Speculative</option>
                </select>
                <input
                  value={horizon}
                  onChange={(e) => setHorizon(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-xs w-32"
                  placeholder="3-5 Years"
                />
              </div>
              <div className="flex items-center gap-3">
                {noteSavedMsg && <span className="text-xs text-emerald-600 dark:text-emerald-400 font-semibold">{noteSavedMsg}</span>}
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-[var(--accent)] text-[var(--accent-foreground)] cursor-pointer"
                >
                  {existingNote ? 'Update Research Note' : 'Save Private Note'}
                </button>
              </div>
            </div>
          </form>
        )}
      </header>

      {/* SECTION 1 — PERFORMANCE */}
      <ExpandableSection
        id="performance"
        title="1. Performance & Session Range"
        subtitle="Session OHLC, volume, 52-week range, and exchange circuit / market depth status"
      >
        <div className="space-y-4">
          {/* Day Range Position & 52W Range Bars */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#131824] border border-slate-100 dark:border-white/5 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-slate-500">
                  Today&apos;s Low: <strong className="text-slate-900 dark:text-white">{formatAssetPrice(research?.performance.dayLow.value ?? quote?.low24h ?? null, currency, asset.assetClass)}</strong>
                </span>
                <span className="text-slate-500">
                  Today&apos;s High: <strong className="text-slate-900 dark:text-white">{formatAssetPrice(research?.performance.dayHigh.value ?? quote?.high24h ?? null, currency, asset.assetClass)}</strong>
                </span>
              </div>
              {research?.performance.dayRangePositionPct !== null && research?.performance.dayRangePositionPct !== undefined ? (
                <div className="space-y-1">
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden relative">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full"
                      style={{ width: `${research.performance.dayRangePositionPct}%` }}
                    />
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 text-right">
                    Day Range Position: {research.performance.dayRangePositionPct}%
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">
                  Day range position available when session high exceeds session low.
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-[#131824] border border-slate-100 dark:border-white/5 space-y-2">
              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="text-slate-500">
                  52W Low: <strong className="text-slate-900 dark:text-white">{formatAssetPrice(research?.performance.fiftyTwoWeekLow.value ?? quote?.fiftyTwoWeekLow ?? null, currency, asset.assetClass)}</strong>
                </span>
                <span className="text-slate-500">
                  52W High: <strong className="text-slate-900 dark:text-white">{formatAssetPrice(research?.performance.fiftyTwoWeekHigh.value ?? quote?.fiftyTwoWeekHigh ?? null, currency, asset.assetClass)}</strong>
                </span>
              </div>
              {(() => {
                const lo = research?.performance.fiftyTwoWeekLow.value ?? quote?.fiftyTwoWeekLow ?? null;
                const hi = research?.performance.fiftyTwoWeekHigh.value ?? quote?.fiftyTwoWeekHigh ?? null;
                const cur = quote?.price ?? research?.performance.currentPrice.value ?? null;
                if (lo !== null && hi !== null && cur !== null && hi > lo) {
                  const pct = Math.max(0, Math.min(100, ((cur - lo) / (hi - lo)) * 100));
                  return (
                    <div className="space-y-1">
                      <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                        <div className="h-full bg-[var(--accent)] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 text-right">
                        52-Week Position: {pct.toFixed(1)}%
                      </div>
                    </div>
                  );
                }
                return <div className="text-[11px] text-slate-500">52-week span not disclosed by current feed.</div>;
              })()}
            </div>
          </div>

          {/* Performance Metric Tiles */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
            {[
              { label: 'Open Price', val: formatAssetPrice(research?.performance.open.value ?? null, currency, asset.assetClass) },
              { label: 'Previous Close', val: formatAssetPrice(research?.performance.previousClose.value ?? quote?.previousClose ?? null, currency, asset.assetClass) },
              { label: 'Latest Traded Price', val: formatAssetPrice(quote?.price ?? research?.performance.currentPrice.value ?? null, currency, asset.assetClass) },
              { label: 'Volume', val: formatCompactNumber(quote?.volume ?? research?.performance.volume.value ?? null) },
              { label: 'Lower Circuit', val: 'Not Covered by Provider', muted: true, tip: research?.performance.lowerCircuit.explanation },
              { label: 'Upper Circuit', val: 'Not Covered by Provider', muted: true, tip: research?.performance.upperCircuit.explanation },
            ].map((item) => (
              <div
                key={item.label}
                title={item.tip}
                className="p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-[#131824]/70"
              >
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{item.label}</div>
                <div
                  className={`mt-1 text-xs sm:text-sm font-mono font-bold tabular-nums ${
                    item.muted ? 'text-slate-400 dark:text-slate-500 font-sans font-medium text-[11px]' : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {item.val}
                </div>
              </div>
            ))}
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>
              Market Depth &amp; Exchange Circuit Limits: {research?.performance.marketDepthSummary.explanation || 'Requires authenticated Upstox live broker feed.'}
            </span>
          </div>
        </div>
      </ExpandableSection>

      {/* SECTION 2 — PROFESSIONAL CANDLESTICK CHART */}
      <ExpandableSection
        id="chart"
        title="2. Interactive Candlestick Chart"
        subtitle={`${historySource || 'Verified market OHLC feed'} · Genuine historical candles${quote?.dataStatus === 'live' ? ' with live active-candle updates' : ' (stable when market closed)'}`}
        rightSlot={
          <div className="flex flex-wrap items-center gap-2">
            {/* Supported Interval Selector */}
            <div className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
              {INTERVALS_BY_TF[range].map((iv) => (
                <button
                  key={iv.id}
                  type="button"
                  onClick={() => setInterval(iv.id)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                    interval === iv.id
                      ? 'bg-white dark:bg-[#1f293d] text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {iv.label}
                </button>
              ))}
            </div>

            {/* Timeframe Selector (1D - MAX) */}
            <div className="flex flex-wrap items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setRange(tf)}
                  className={`px-2 py-1 rounded text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                    range === tf
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>
          </div>
        }
      >
        {loadingChart ? (
          <div className="w-full h-[360px] rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#131824]/60 flex items-center justify-center gap-2 text-xs text-slate-500">
            <RefreshCw className="w-4 h-4 animate-spin text-[var(--accent)]" />
            Loading genuine OHLC candles ({range} · {interval})...
          </div>
        ) : (
          <InvestmentChart
            bars={bars}
            currency={currency}
            chartType={asset.assetClass === 'mutual_fund' ? 'line' : 'candlestick'}
            height={360}
            showVolume={asset.assetClass !== 'mutual_fund'}
            liveQuote={quote}
            interactiveToolbar
            onTechnicalSummaryChange={setTechSummary}
          />
        )}
      </ExpandableSection>

      {/* SECTION 3 — FUNDAMENTALS (All 18 Mapped Metrics) */}
      {isEquity && (
        <ExpandableSection
          id="fundamentals"
          title="3. Fundamental Metrics"
          subtitle="Verified provider-mapped valuation, profitability & balance-sheet ratios with reporting period and source transparency"
        >
          {loadingResearch ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <RefreshCw className="w-4 h-4 animate-spin text-[var(--accent)]" />
              Loading verified company fundamentals...
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {fundamentalRows.map((row) => (
                <div
                  key={row.label}
                  title={row.f.sublabel}
                  className="p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-[#131824]/70 flex flex-col justify-between gap-1"
                >
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {row.label}
                  </div>
                  <div
                    className={`text-sm font-mono font-bold tabular-nums ${
                      row.f.available
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-400 dark:text-slate-500 font-sans font-medium text-[11px]'
                    }`}
                  >
                    {row.f.text}
                  </div>
                  <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate">
                    {row.f.sublabel}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ExpandableSection>
      )}

      {/* SECTION 4 — FINANCIAL PERFORMANCE (Quarterly & Yearly + Visual Bars) */}
      {isEquity && (
        <ExpandableSection
          id="financials"
          title="4. Financial Performance"
          subtitle={research?.financials.basisNote || 'Reported financial performance by filing period'}
          rightSlot={
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-0.5 p-1 rounded-lg bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
                {(['quarterly', 'yearly'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFinPeriodTab(tab)}
                    className={`px-3 py-1 rounded-md text-xs font-bold capitalize cursor-pointer transition-colors ${
                      finPeriodTab === tab
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>
          }
        >
          {activeStatements.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-white/10 rounded-xl">
              {loadingResearch
                ? 'Loading reported financial statements...'
                : 'Not Covered by Provider — quarterly/annual income filings were not returned for this security.'}
            </div>
          ) : (
            <div className="space-y-5">
              {/* Metric Switcher for Real Bar Visualization */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
                  {(
                    [
                      ['revenue', 'Revenue Trend'],
                      ['netProfit', 'Net Profit Trend'],
                      ['eps', 'EPS Trend'],
                      ['margin', 'Operating Margin %'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setFinMetricChart(id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                        finMetricChart === id
                          ? 'bg-white dark:bg-[#1f293d] text-slate-900 dark:text-white shadow-xs'
                          : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-mono text-slate-500">
                  Currency: {research?.financials.currency} · Consolidated Reported · Source: {research?.financials.source}
                </span>
              </div>

              {/* Clean Genuine Period Bar Chart (zero artificial bars) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-3 items-end pt-2">
                {activeStatements.map((period) => {
                  const val =
                    finMetricChart === 'revenue'
                      ? period.revenue
                      : finMetricChart === 'netProfit'
                        ? period.netProfit
                        : finMetricChart === 'eps'
                          ? period.eps
                          : period.operatingMarginPct;
                  const pctHeight = val !== null ? Math.max(8, Math.round((Math.abs(val) / maxChartAbsVal) * 100)) : 0;
                  const isNeg = (val ?? 0) < 0;

                  return (
                    <div
                      key={period.asOfDate}
                      className="p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-[#131824]/70 flex flex-col justify-between gap-2"
                    >
                      <div className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                        {val === null
                          ? 'Not Disclosed'
                          : finMetricChart === 'margin'
                            ? `${val.toFixed(1)}%`
                            : finMetricChart === 'eps'
                              ? `${currency === 'INR' ? '₹' : '$'}${val.toFixed(2)}`
                              : formatCroreOrCompact(val, currency)}
                      </div>
                      <div className="h-24 flex items-end">
                        <div
                          className={`w-full rounded-t-md transition-all ${
                            isNeg ? 'bg-rose-500/85 dark:bg-rose-400/85' : 'bg-emerald-500/85 dark:bg-emerald-400/85'
                          }`}
                          style={{ height: `${pctHeight}%` }}
                        />
                      </div>
                      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {period.periodLabel}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Complete Financial Statement Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 text-left align-middle font-sans font-semibold">Metric</th>
                      {activeStatements.map((p) => (
                        <th key={p.asOfDate} className="py-2 px-3 text-center align-middle whitespace-nowrap">
                          {p.periodLabel}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {[
                      { label: 'Revenue', fn: (p: any) => formatCroreOrCompact(p.revenue, currency) },
                      { label: 'Operating Expenses', fn: (p: any) => formatCroreOrCompact(p.operatingExpenses, currency) },
                      { label: 'Operating Profit (EBIT)', fn: (p: any) => formatCroreOrCompact(p.operatingProfit, currency) },
                      { label: 'EBITDA', fn: (p: any) => formatCroreOrCompact(p.ebitda, currency) },
                      { label: 'Net Profit', fn: (p: any) => formatCroreOrCompact(p.netProfit, currency) },
                      { label: 'Diluted EPS', fn: (p: any) => (p.eps !== null ? `${currency === 'INR' ? '₹' : '$'}${p.eps.toFixed(2)}` : 'Not Disclosed') },
                      { label: 'Operating Margin', fn: (p: any) => (p.operatingMarginPct !== null ? `${p.operatingMarginPct.toFixed(2)}%` : 'Not Disclosed') },
                      { label: 'Net Profit Margin', fn: (p: any) => (p.netProfitMarginPct !== null ? `${p.netProfitMarginPct.toFixed(2)}%` : 'Not Disclosed') },
                    ].map((row) => (
                      <tr key={row.label} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02]">
                        <td className="py-2.5 pr-4 text-left align-middle font-sans font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {row.label}
                        </td>
                        {activeStatements.map((p) => (
                          <td key={p.asOfDate} className="py-2.5 px-3 text-center align-middle text-slate-800 dark:text-slate-200 whitespace-nowrap">
                            {row.fn(p)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </ExpandableSection>
      )}

      {/* SECTION 5 — GROWTH ANALYSIS */}
      {isEquity && research && (
        <ExpandableSection
          id="growth"
          title="5. Growth Analysis (YoY & Multi-Year CAGR)"
          subtitle="Calculated strictly from comparable positive filings; negative or zero starting bases are flagged honestly"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Revenue Growth (YoY)', field: research.growth.revenueGrowthYoY },
              { label: 'Net Profit Growth (YoY)', field: research.growth.netProfitGrowthYoY },
              { label: 'EPS Growth (YoY)', field: research.growth.epsGrowthYoY },
              { label: 'Revenue 1Y Growth', field: research.growth.revenue1YGrowth },
              { label: 'Revenue 3Y CAGR', field: research.growth.revenue3YCagr },
              { label: 'Revenue 5Y CAGR', field: research.growth.revenue5YCagr },
              { label: 'Profit 1Y Growth', field: research.growth.profit1YGrowth },
              { label: 'Profit 3Y CAGR', field: research.growth.profit3YCagr },
              { label: 'Profit 5Y CAGR', field: research.growth.profit5YCagr },
            ].map(({ label, field }) => {
              const formatted = formatFieldDisplay(field, currency, 'percent');
              const isPos = (field.value ?? 0) >= 0;
              return (
                <div
                  key={label}
                  title={formatted.sublabel}
                  className="p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-[#131824]/70"
                >
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
                  <div
                    className={`mt-1 text-sm font-mono font-bold tabular-nums ${
                      formatted.available
                        ? isPos
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-400 dark:text-slate-500 font-sans font-medium text-[11px]'
                    }`}
                  >
                    {formatted.available && isPos ? '+' : ''}
                    {formatted.text}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">{formatted.sublabel}</div>
                </div>
              );
            })}
          </div>
        </ExpandableSection>
      )}

      {/* SECTION 6 — TECHNICAL ANALYSIS SUMMARY */}
      <ExpandableSection
        id="technical-analysis"
        title="6. Technical Analysis Summary"
        subtitle="Calculated directly from loaded historical OHLCV candles · Informational technical analysis only, not investment advice"
      >
        {!techSummary ? (
          <div className="text-xs text-slate-500">
            Insufficient historical candles in current timeframe to calculate trend &amp; momentum indicators. Switch to 1Y or 5Y for full SMA 50/200 coverage.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: 'Short-Term Trend (EMA 9/20)', val: techSummary.shortTrend },
                { label: 'Medium-Term Trend (SMA 50)', val: techSummary.mediumTrend },
                { label: 'Long-Term Trend (SMA 200)', val: techSummary.longTrend },
                {
                  label: 'RSI (14)',
                  val:
                    techSummary.rsi14 !== null
                      ? `RSI 14 = ${techSummary.rsi14.toFixed(1)} (${techSummary.rsi14 > 70 ? 'Overbought zone' : techSummary.rsi14 < 30 ? 'Oversold zone' : 'Neutral zone'})`
                      : 'Insufficient bars (<16)',
                },
                {
                  label: 'MACD (12, 26, 9)',
                  val: techSummary.macd
                    ? `${techSummary.macd.histogram >= 0 ? 'Positive' : 'Negative'} MACD spread (${techSummary.macd.macd.toFixed(2)} vs ${techSummary.macd.signal.toFixed(2)})`
                    : 'Insufficient bars (<35)',
                },
                {
                  label: 'ATR (14)',
                  val: techSummary.atr14 !== null ? `${currency === 'INR' ? '₹' : '$'}${techSummary.atr14.toFixed(2)}` : 'Insufficient bars',
                },
                {
                  label: 'Supertrend (10, 3)',
                  val: techSummary.supertrend
                    ? `${techSummary.supertrend.direction === 'up' ? 'Bullish support' : 'Bearish resistance'} @ ${techSummary.supertrend.value.toFixed(2)}`
                    : 'Insufficient bars',
                },
                {
                  label: 'Volume vs 20-Bar Avg',
                  val: techSummary.volumeVsAvg20 !== null ? `${techSummary.volumeVsAvg20}% of 20-bar avg` : 'Volume not disclosed',
                },
              ].map((row) => (
                <div key={row.label} className="p-3 rounded-xl border border-slate-100 dark:border-white/5 bg-slate-50/70 dark:bg-[#131824]/70">
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{row.label}</div>
                  <div className="mt-1 text-xs font-mono font-semibold text-slate-900 dark:text-white">
                    {row.val}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Descriptive technical readings derived mathematically from the active timeframe&apos;s OHLCV bars. This is technical analysis for educational research, not a Buy/Sell recommendation or investment advice.
            </p>
          </div>
        )}
      </ExpandableSection>

      {/* SECTION 7 — ABOUT COMPANY */}
      <ExpandableSection
        id="about-company"
        title="7. About Company"
        subtitle={`Verified corporate profile · Source: ${research?.about.source || 'Exchange Master'}`}
      >
        <div className="space-y-4">
          <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
            {research?.about.description ||
              asset.description ||
              'Detailed corporate description is not disclosed by the current data provider for this listing.'}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            {[
              { label: 'CEO / Managing Director', val: research?.about.ceo || 'Not Disclosed' },
              { label: 'Listing / Incorporation', val: research?.about.foundedOrListed || 'Not Disclosed' },
              { label: 'Sector', val: research?.about.sector || asset.sector || 'Not Disclosed' },
              { label: 'Industry', val: research?.about.industry || asset.industry || 'Not Disclosed' },
              { label: 'Headquarters', val: research?.about.headquarters || 'Not Disclosed' },
              { label: 'NSE Symbol', val: research?.nseSymbol || (asset.exchange === 'NSE' ? asset.symbol : 'Not Applicable') },
              { label: 'BSE Scrip Code', val: research?.bseCode || asset.bseCode || 'Not Disclosed' },
              { label: 'ISIN', val: research?.isin || asset.isin || 'Not Disclosed' },
              { label: 'Market Lot / Tick', val: `${asset.lotSize ?? 1} sh · ${asset.tickSize ? `₹${asset.tickSize}` : 'Standard'}` },
            ].map((item) => (
              <div key={item.label} className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-[#131824]/70 border border-slate-100 dark:border-white/5">
                <div className="text-[10px] text-slate-500">{item.label}</div>
                <div className="mt-0.5 font-semibold text-slate-900 dark:text-white break-words">
                  {item.val}
                </div>
              </div>
            ))}
          </div>
          {(research?.about.website || asset.website) && (
            <a
              href={research?.about.website || asset.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)] hover:underline"
            >
              <Building2 className="w-3.5 h-3.5" />
              Official Website: {research?.about.website || asset.website}
              <ExternalLink className="w-3 h-3" />
            </a>
          )}
        </div>
      </ExpandableSection>

      {/* SECTION 8 & 9 — SHAREHOLDING PATTERN + TOP MUTUAL FUNDS INVESTED */}
      {isEquity && research && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <ExpandableSection
            id="shareholding"
            title="8. Shareholding Pattern"
            subtitle={`As of ${research.shareholding.asOfDate || 'Latest available filing'} · ${research.shareholding.source}`}
          >
            {research.shareholding.available ? (
              <div className="space-y-4">
                {/* Stacked Ownership Bar */}
                <div className="h-4 rounded-full overflow-hidden flex bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
                  {research.shareholding.promotersPct !== null && (
                    <div
                      className="bg-blue-600 dark:bg-blue-500 h-full"
                      style={{ width: `${research.shareholding.promotersPct}%` }}
                      title={`Promoters / Insiders: ${research.shareholding.promotersPct}%`}
                    />
                  )}
                  {research.shareholding.institutionsPct !== null && (
                    <div
                      className="bg-violet-600 dark:bg-violet-500 h-full"
                      style={{ width: `${research.shareholding.institutionsPct}%` }}
                      title={`Institutions: ${research.shareholding.institutionsPct}%`}
                    />
                  )}
                  {research.shareholding.publicPct !== null && (
                    <div
                      className="bg-teal-500 dark:bg-teal-400 h-full"
                      style={{ width: `${research.shareholding.publicPct}%` }}
                      title={`Public & Others: ${research.shareholding.publicPct}%`}
                    />
                  )}
                </div>

                <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
                    <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-500" /> Promoters / Insiders
                    </div>
                    <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {research.shareholding.promotersPct !== null ? `${research.shareholding.promotersPct}%` : 'Not Disclosed'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
                    <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-violet-600 dark:bg-violet-500" /> Institutions (Total)
                    </div>
                    <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {research.shareholding.institutionsPct !== null ? `${research.shareholding.institutionsPct}%` : 'Not Disclosed'}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
                    <div className="text-[11px] font-sans text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-teal-500 dark:bg-teal-400" /> Public &amp; Others
                    </div>
                    <div className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                      {research.shareholding.publicPct !== null ? `${research.shareholding.publicPct}%` : 'Not Disclosed'}
                    </div>
                  </div>
                </div>

                {research.shareholding.explanation && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                    {research.shareholding.explanation}
                  </p>
                )}
              </div>
            ) : (
              <div className="p-4 text-xs text-slate-500 dark:text-slate-400">
                {research.shareholding.explanation || 'Shareholding breakdown is not disclosed by the current provider.'}
              </div>
            )}
          </ExpandableSection>

          <ExpandableSection
            id="mutual-funds-invested"
            title="9. Top Mutual Funds & Institutional Holdings"
            subtitle="Disclosed fund-level holdings only — never inferred from aggregate DII percentages"
          >
            {research.institutionalHoldings.available && research.institutionalHoldings.rows.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                      <th className="py-2 pr-3 align-middle">Fund / Institution</th>
                      <th className="py-2 px-2 text-center align-middle font-mono">Holding %</th>
                      <th className="py-2 px-2 text-center align-middle font-mono">Shares</th>
                      <th className="py-2 pl-2 text-center align-middle font-mono">Reported</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                    {research.institutionalHoldings.rows.slice(0, 8).map((row) => (
                      <tr key={row.holderName}>
                        <td className="py-2 pr-3 align-middle font-semibold text-slate-800 dark:text-slate-200">
                          {row.holderName}
                        </td>
                        <td className="py-2 px-2 text-center align-middle font-mono tabular-nums">
                          {row.portfolioWeightPct !== null ? `${row.portfolioWeightPct}%` : '—'}
                        </td>
                        <td className="py-2 px-2 text-center align-middle font-mono tabular-nums">
                          {formatCompactNumber(row.sharesHeld)}
                        </td>
                        <td className="py-2 pl-2 text-center align-middle font-mono text-slate-500">
                          {row.reportDate || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#131824] border border-slate-100 dark:border-white/5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                  <PieChart className="w-4 h-4 text-[var(--accent)]" />
                  Aggregate Institutional Ownership:{' '}
                  {research.institutionalHoldings.aggregateInstitutionsPct !== null
                    ? `${research.institutionalHoldings.aggregateInstitutionsPct}%`
                    : 'Not Disclosed'}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  {research.institutionalHoldings.explanation}
                </p>
              </div>
            )}
          </ExpandableSection>
        </div>
      )}

      {/* SECTION 10 — SIMILAR STOCKS (Verified Same-Sector Peers) */}
      {isEquity && research && research.similarStocks.length > 0 && (
        <ExpandableSection
          id="similar-stocks"
          title="10. Similar Stocks (Same-Sector Peers)"
          subtitle={`Verified ${research.about.sector || asset.sector || 'same-sector'} listings on ${asset.exchange}`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {research.similarStocks.map((peer) => {
              const pq = peerQuotes[peer.assetId];
              const pct = pq?.changePercent ?? null;
              return (
                <button
                  key={peer.assetId}
                  type="button"
                  onClick={() => navigateToAsset(peer.assetId, 'indian_equity')}
                  className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#131824]/70 hover:border-[var(--accent)] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AssetLogo
                      assetId={peer.assetId}
                      symbol={peer.symbol}
                      name={peer.name}
                      assetClass="indian_equity"
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {peer.name}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {peer.symbol} · {peer.exchange}
                      </div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {formatAssetPrice(pq?.price ?? null, pq?.currency || 'INR', 'indian_equity')}
                    </div>
                    {pct !== null && (
                      <div className={`text-[11px] font-semibold ${pct >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {pct >= 0 ? '+' : ''}{pct.toFixed(2)}%
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </ExpandableSection>
      )}

      {/* SECTION 11 — RECENTLY VIEWED */}
      {recentlyViewed.length > 0 && (
        <ExpandableSection
          id="recently-viewed"
          title="11. Recently Viewed Securities"
          subtitle="Synced privately to your authenticated TradeVault account"
          defaultOpen={false}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {recentlyViewed.slice(0, 8).map((item) => {
              const rq = liveQuoteStore.getEntry(item.assetId)?.quote || recentQuotes[item.assetId];
              const pct = rq?.changePercent ?? null;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateToAsset(item.assetId, item.assetClass)}
                  className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/60 dark:bg-[#131824]/70 hover:border-[var(--accent)] transition-colors flex items-center justify-between gap-2.5 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AssetLogo
                      assetId={item.assetId}
                      symbol={item.symbol}
                      name={item.name}
                      assetClass={item.assetClass}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {item.symbol}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{item.name}</div>
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white">
                      {formatAssetPrice(rq?.price ?? null, rq?.currency || 'INR', item.assetClass)}
                    </div>
                    {pct !== null && (
                      <div className={`text-[10px] font-semibold ${pct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {pct >= 0 ? '+' : ''}{pct.toFixed(2)}%
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </ExpandableSection>
      )}

      {/* Disclaimer Footer */}
      <footer className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#131824] text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2.5">
        <ShieldAlert className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          All displayed market prices, financial statements, shareholding figures, and technical readings are retrieved directly from verified exchange/market data feeds for educational research. TradeVault does not offer SEBI/SEC registered investment advice or trade execution.
        </p>
      </footer>
      </div>
    </div>
  );
}
