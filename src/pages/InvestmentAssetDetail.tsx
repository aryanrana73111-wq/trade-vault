import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BookOpen,
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GitCompare,
  Info,
  PieChart,
  RefreshCw,
  Share2,
  ShieldAlert,
  Star,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { CATALOG_BY_ID } from '@/config/investmentCatalog';
import { marketDataService } from '@/services/marketDataProvider';
import { useLiveQuote, useLiveQuoteStream } from '@/investment/hooks/useLiveQuoteStream';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import { computePortfolioFifo } from '@/lib/investmentCalculators';
import {
  recordRecentlyViewed,
  saveAlertRule,
  saveInvestmentPortfolio,
  saveInvestmentTransaction,
  saveResearchNote,
  saveWatchlist,
  subscribeInvestmentPortfolios,
  subscribeInvestmentTransactions,
  subscribeRecentlyViewed,
  subscribeResearchNotes,
  subscribeWatchlists,
} from '@/lib/investmentFirestore';
import {
  AssetMetadata,
  FinancialField,
  HistoricalBar,
  InvestmentAlertRule,
  InvestmentPortfolio,
  InvestmentRecentlyViewed,
  InvestmentResearchNote,
  InvestmentTransaction,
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
  formatCurrencyWhole,
  getFreshnessMeta,
} from '@/lib/investmentFormat';
import { InvestmentBottomNav } from '@/components/investment/wallet/InvestmentBottomNav';
import { PortfolioTransactionModal } from '@/components/investment/wallet/PortfolioTransactionModal';
import {
  InvestmentAmbientGlow,
  InvestmentAssetBackHeader,
  InvestmentAssetHeader,
  InvestmentGlassCard,
  InvestmentGlassChartContainer,
  InvestmentGlassInfoCard,
} from '@/components/investment/wallet/InvestmentGlassPrimitives';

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
      className="investment-glass-card overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--inv-border-subtle)]">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
        >
          <span className="p-1 rounded-md text-[var(--inv-text-muted)] group-hover:text-[var(--accent)] transition-colors">
            {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </span>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
              {title}
            </h2>
            {subtitle && (
              <p className="text-[11px] text-[var(--inv-text-muted)] mt-0.5 truncate">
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
  const [chartType, setChartType] = useState<'candlestick' | 'line' | 'area'>('area');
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

  // User Actions, Portfolio & Firestore State
  const [watchlists, setWatchlists] = useState<InvestmentWatchlist[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<InvestmentRecentlyViewed[]>([]);
  const [existingNote, setExistingNote] = useState<InvestmentResearchNote | undefined>(undefined);
  const [portfolios, setPortfolios] = useState<InvestmentPortfolio[]>([]);
  const [transactions, setTransactions] = useState<InvestmentTransaction[]>([]);
  const [txModalOpen, setTxModalOpen] = useState<{ open: boolean; type: 'BUY' | 'SELL' }>({
    open: false,
    type: 'BUY',
  });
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
    setChartType(local?.assetClass === 'mutual_fund' ? 'line' : 'candlestick');

    let cancelled = false;
    marketDataService
      .getInstrument(decodedId)
      .then((resolved) => {
        if (!cancelled && resolved) {
          setAsset(resolved);
          setChartType(resolved.assetClass === 'mutual_fund' ? 'line' : 'candlestick');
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

  // Firestore Watchlists, Recently Viewed, Research Notes & Portfolio Transactions
  useEffect(() => {
    if (!uid) return;
    const unsubPort = subscribeInvestmentPortfolios(uid, (items) => {
      if (items.length === 0) {
        const defaultPort: InvestmentPortfolio = {
          id: 'port-core',
          userId: uid,
          name: 'Core Portfolio',
          baseCurrency: 'INR',
          benchmarkId: 'idx-nifty50',
          cashBalance: 0,
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        saveInvestmentPortfolio(uid, defaultPort);
        setPortfolios([defaultPort]);
      } else {
        setPortfolios(items);
      }
    });
    const unsubTx = subscribeInvestmentTransactions(uid, setTransactions);
    return () => {
      unsubPort();
      unsubTx();
    };
  }, [uid]);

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

  // User FIFO portfolio computation for Holding Information Card
  const combinedQuotesMap = useMemo(() => {
    const m = new Map<string, MarketQuote>(liveQuoteStore.getAllQuotesMap());
    if (asset && quote) m.set(asset.id, quote);
    return m;
  }, [asset?.id, quote, streamMeta.lastMessageAt]);

  const portfolioAnalytics = useMemo(
    () => computePortfolioFifo(transactions, combinedQuotesMap),
    [transactions, combinedQuotesMap]
  );

  const activeHolding = useMemo(
    () => (asset ? portfolioAnalytics.holdings.find((h) => h.assetId === asset.id) || null : null),
    [portfolioAnalytics.holdings, asset]
  );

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
      <div className="tv-inv-fintech min-h-full py-16 flex flex-col items-center justify-center gap-3 text-xs text-[var(--inv-text-muted)] inv-bottom-nav-clearance">
        <InvestmentAmbientGlow />
        <RefreshCw className="w-5 h-5 animate-spin text-[var(--accent)] relative z-10" />
        <span className="relative z-10">Loading security details...</span>
      </div>
    );
  }

  if (!asset) {
    return (
      <div className="tv-inv-fintech min-h-full px-3 sm:px-6 py-8 inv-bottom-nav-clearance">
        <InvestmentAmbientGlow />
        <div className="relative z-10 max-w-4xl mx-auto space-y-6">
          <InvestmentAssetBackHeader onBack={() => navigate('/investment')} />
          <div className="max-w-2xl">
            <InvestmentGlobalSearch />
          </div>
          <InvestmentGlassCard className="p-8 text-center space-y-3">
            <h1 className="text-lg font-extrabold text-[var(--inv-text)]">
              Instrument not found
            </h1>
            <p className="text-xs text-[var(--inv-text-secondary)]">
              No active listing matched "{decodedId}" in the synchronized instrument catalog.
            </p>
            <button
              type="button"
              onClick={() => navigate('/investment')}
              className="inv-btn-primary inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Investment Center
            </button>
          </InvestmentGlassCard>
        </div>
        <InvestmentBottomNav
          activeTab="explore"
          onSelectTab={(tab) => navigate(tab === 'home' ? '/investment' : `/investment?tab=${tab}`)}
        />
      </div>
    );
  }

  const currency = research?.currency || quote?.currency || asset.currency || 'INR';
  const freshness = getFreshnessMeta(quote?.dataStatus || 'unavailable', quote?.delayMinutes);
  const currentPriceVal = quote?.price ?? research?.performance.currentPrice.value ?? null;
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

  const defaultPortfolio = portfolios[0] || {
    id: 'port-core',
    name: 'Core Portfolio',
    baseCurrency: 'INR' as const,
  };

  return (
    <div className="tv-inv-fintech min-h-full px-2 sm:px-4 lg:px-6 py-3 sm:py-4 inv-bottom-nav-clearance">
      <InvestmentAmbientGlow />
      <div className="relative z-10 space-y-5 max-w-[1440px] mx-auto min-w-0">
        {/* Minimal Glass Back Header ONLY (clears mobile #navToggle) */}
        <InvestmentAssetBackHeader onBack={() => navigate('/investment')} />

        {/* WALLET HERO + CHART + HOLDING SPLIT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Hero + Interactive Chart + Buy/Sell Actions */}
          <div className="lg:col-span-8 space-y-5 min-w-0">
            <InvestmentGlassCard accentTint className="p-5 sm:p-6 space-y-5">
              <InvestmentAssetHeader
                asset={asset}
                sector={research?.about.sector || asset.sector}
                currency={currency}
                currentPrice={currentPriceVal}
                quote={quote}
                freshnessLabel={freshness.label}
                freshnessTextColor={freshness.textColor}
                currentMarketSession={currentMarketSession}
                providerFallback={research?.provider}
                tickSeq={tickSeq}
                flashClass={flashClass}
                tickColorClass={tickColorClass}
              />

              {/* Prominent Buy & Sell Wallet CTA Row */}
              <div className="relative z-10 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setTxModalOpen({ open: true, type: 'BUY' })}
                  className="inv-btn-primary min-h-[48px] rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowDownLeft className="w-4 h-4" />
                  Buy
                </button>
                <button
                  type="button"
                  onClick={() => setTxModalOpen({ open: true, type: 'SELL' })}
                  className="inv-btn-secondary min-h-[48px] rounded-2xl text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ArrowUpRight className="w-4 h-4 text-[var(--inv-loss)]" />
                  Sell
                </button>
              </div>

              {/* Essential Secondary Asset Tools (Relocated cleanly out of the Top Header) */}
              <div className="relative z-10 flex flex-wrap items-center gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={handleToggleWatchlist}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    isWatchlisted
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-600 dark:text-amber-300'
                      : 'border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  <Star className={`w-3.5 h-3.5 ${isWatchlisted ? 'fill-amber-500 text-amber-500' : ''}`} />
                  {isWatchlisted ? 'Saved' : 'Watchlist'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowToolsTab((t) => (t === 'alert' ? 'none' : 'alert'))}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    showToolsTab === 'alert'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                      : 'border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  Price Alert
                </button>
                <button
                  type="button"
                  onClick={() => setShowToolsTab((t) => (t === 'note' ? 'none' : 'note'))}
                  className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                    showToolsTab === 'note'
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent'
                      : 'border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] hover:border-[var(--accent-border)]'
                  }`}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  Thesis Note
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/investment', { state: { compareAssetId: asset.id } })}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] hover:border-[var(--accent-border)] cursor-pointer transition-colors"
                >
                  <GitCompare className="w-3.5 h-3.5" />
                  Compare
                </button>
                <button
                  type="button"
                  onClick={handleShareLink}
                  className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-full text-xs font-semibold border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] hover:border-[var(--accent-border)] cursor-pointer transition-colors"
                >
                  {copiedShare ? <Check className="w-3.5 h-3.5 text-[var(--inv-gain)]" /> : <Share2 className="w-3.5 h-3.5" />}
                  {copiedShare ? 'Copied Link' : 'Share'}
                </button>
              </div>

              {/* Inline Alert / Thesis Quick Forms */}
              {showToolsTab === 'alert' && (
                <form
                  onSubmit={handleCreateAlert}
                  className="relative z-10 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/80 backdrop-blur-md p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                >
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--inv-text-muted)] mb-1">Condition</label>
                    <select
                      value={alertCond}
                      onChange={(e) => setAlertCond(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--inv-border)] text-xs"
                    >
                      <option value="price_above">Price Above</option>
                      <option value="price_below">Price Below</option>
                      <option value="pct_move_abs">Absolute Move (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--inv-text-muted)] mb-1">Threshold ({currency})</label>
                    <input
                      type="number"
                      step="any"
                      required
                      value={alertVal}
                      onChange={(e) => setAlertVal(e.target.value)}
                      placeholder={quote?.price ? String(quote.price) : 'Enter target'}
                      className="w-full px-3 py-2 rounded-xl border border-[var(--inv-border)] text-xs font-mono"
                    />
                  </div>
                  <button
                    type="submit"
                    className="inv-btn-primary px-4 min-h-[38px] rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Save Price Alert
                  </button>
                  {alertSavedMsg && <p className="text-xs text-[var(--inv-gain)] font-semibold">{alertSavedMsg}</p>}
                </form>
              )}

              {showToolsTab === 'note' && (
                <form
                  onSubmit={handleSaveNote}
                  className="relative z-10 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/80 backdrop-blur-md p-4 space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--inv-text-muted)] mb-1">Core Thesis</label>
                      <textarea
                        rows={2}
                        required
                        value={thesis}
                        onChange={(e) => setThesis(e.target.value)}
                        placeholder="Document your investment thesis and key business drivers..."
                        className="w-full px-3 py-2 rounded-xl border border-[var(--inv-border)] text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-[var(--inv-text-muted)] mb-1">Key Risks &amp; Valuation Notes</label>
                      <textarea
                        rows={2}
                        value={risks}
                        onChange={(e) => setRisks(e.target.value)}
                        placeholder="Key risks, margin pressure, competitive threats..."
                        className="w-full px-3 py-2 rounded-xl border border-[var(--inv-border)] text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <select
                        value={conviction}
                        onChange={(e) => setConviction(e.target.value as any)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--inv-border)] text-xs"
                      >
                        <option value="High">High Conviction</option>
                        <option value="Medium">Medium Conviction</option>
                        <option value="Speculative">Speculative</option>
                      </select>
                      <input
                        value={horizon}
                        onChange={(e) => setHorizon(e.target.value)}
                        className="px-3 py-1.5 rounded-lg border border-[var(--inv-border)] text-xs w-32"
                        placeholder="3-5 Years"
                      />
                    </div>
                    <div className="flex items-center gap-3">
                      {noteSavedMsg && <span className="text-xs text-[var(--inv-gain)] font-semibold">{noteSavedMsg}</span>}
                      <button
                        type="submit"
                        className="inv-btn-primary px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        {existingNote ? 'Update Research Note' : 'Save Private Note'}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Interactive Chart inside Premium Glass Chart Container */}
              <div className="relative z-10 space-y-3 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {/* Chart Type Switcher (Candlestick / Area / Line) */}
                  <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                    {(
                      [
                        ['candlestick', 'Candles'],
                        ['area', 'Area'],
                        ['line', 'Line'],
                      ] as const
                    ).map(([ct, label]) => (
                      <button
                        key={ct}
                        type="button"
                        onClick={() => setChartType(ct)}
                        className={`px-2.5 min-h-[30px] rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                          chartType === ct
                            ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                            : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Interval Switcher */}
                  <div className="inline-flex items-center gap-0.5 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                    {INTERVALS_BY_TF[range].map((iv) => (
                      <button
                        key={iv.id}
                        type="button"
                        onClick={() => setInterval(iv.id)}
                        className={`px-2 min-h-[30px] rounded-lg text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                          interval === iv.id
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]'
                            : 'text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]'
                        }`}
                      >
                        {iv.label}
                      </button>
                    ))}
                  </div>
                </div>

                <InvestmentGlassChartContainer>
                  {loadingChart ? (
                    <div className="w-full h-[320px] rounded-xl flex items-center justify-center gap-2 text-xs text-[var(--inv-text-muted)]">
                      <RefreshCw className="w-4 h-4 animate-spin text-[var(--accent)]" />
                      Loading historical price bars ({range} · {interval})...
                    </div>
                  ) : (
                    <InvestmentChart
                      bars={bars}
                      currency={currency}
                      chartType={chartType}
                      height={330}
                      showVolume={asset.assetClass !== 'mutual_fund'}
                      liveQuote={quote}
                      interactiveToolbar
                      onTechnicalSummaryChange={setTechSummary}
                    />
                  )}
                </InvestmentGlassChartContainer>

                {/* Timeframes Row */}
                <div className="flex items-center justify-between gap-1 p-1 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] overflow-x-auto no-scrollbar">
                  {TIMEFRAMES.map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setRange(tf)}
                      className={`flex-1 min-w-[38px] min-h-[34px] rounded-xl text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                        range === tf
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                          : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>

                {metrics && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs font-mono tabular-nums text-[var(--inv-text-secondary)]">
                    <span>
                      {range} Return:{' '}
                      <strong className={metrics.totalReturnPct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'}>
                        {metrics.totalReturnPct >= 0 ? '+' : ''}
                        {metrics.totalReturnPct.toFixed(2)}%
                      </strong>
                    </span>
                    <span>
                      Volatility: <strong className="text-[var(--inv-text)]">{metrics.annualizedVolatilityPct.toFixed(1)}%</strong>
                    </span>
                    <span>
                      Max Drawdown: <strong className="text-[var(--inv-loss)]">-{metrics.maxDrawdownPct.toFixed(1)}%</strong>
                    </span>
                  </div>
                )}
              </div>
            </InvestmentGlassCard>
          </div>

          {/* Right Column: Holding Information + 2x2 Key Performance Stats */}
          <div className="lg:col-span-4 space-y-5 min-w-0">
            {/* Holding Information Glass Card */}
            <InvestmentGlassCard className="p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-[var(--accent)]" />
                  <h2 className="text-sm font-extrabold text-[var(--inv-text)] tracking-tight">
                    Your Holding
                  </h2>
                </div>
                {activeHolding && (
                  <span className="text-[11px] font-mono font-bold text-[var(--accent)]">
                    {activeHolding.weightPct.toFixed(2)}% of Portfolio
                  </span>
                )}
              </div>

              {activeHolding ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2.5">
                    <InvestmentGlassInfoCard
                      label="Quantity"
                      value={activeHolding.quantity.toLocaleString('en-US', { maximumFractionDigits: 4 })}
                    />
                    <InvestmentGlassInfoCard
                      label="Current Value"
                      value={formatCurrencyWhole(activeHolding.currentValue, defaultPortfolio.baseCurrency)}
                    />
                  </div>

                  <div className="investment-glass-info divide-y divide-[var(--inv-border-subtle)] text-xs font-mono">
                    <div className="px-3.5 py-2.5 flex items-center justify-between">
                      <span className="font-sans text-[var(--inv-text-secondary)]">Avg Entry / Break-Even</span>
                      <span className="font-bold text-[var(--inv-text)]">
                        {formatAssetPrice(activeHolding.avgCost, currency, asset.assetClass)}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between">
                      <span className="font-sans text-[var(--inv-text-secondary)]">Book / Invested Value</span>
                      <span className="font-bold text-[var(--inv-text)]">
                        {formatCurrencyWhole(activeHolding.investedCost, defaultPortfolio.baseCurrency)}
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between">
                      <span className="font-sans text-[var(--inv-text-secondary)]">Unrealized P&amp;L</span>
                      <span
                        className={`font-bold ${
                          activeHolding.unrealizedPnl >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
                        }`}
                      >
                        {activeHolding.unrealizedPnl >= 0 ? '+' : ''}
                        {formatCurrencyWhole(activeHolding.unrealizedPnl, defaultPortfolio.baseCurrency)} ({activeHolding.unrealizedPnl >= 0 ? '+' : ''}
                        {activeHolding.unrealizedPnlPct.toFixed(2)}%)
                      </span>
                    </div>
                    <div className="px-3.5 py-2.5 flex items-center justify-between">
                      <span className="font-sans text-[var(--inv-text-secondary)]">Portfolio Share</span>
                      <span className="font-bold text-[var(--inv-text)]">
                        {activeHolding.weightPct.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)]/55 p-4 text-center space-y-2.5">
                  <div className="text-xs font-bold text-[var(--inv-text)]">
                    Not in your portfolio yet
                  </div>
                  <p className="text-[11px] text-[var(--inv-text-secondary)]">
                    Record a Buy entry to track average cost, allocation weight, and live P&amp;L here.
                  </p>
                  <button
                    type="button"
                    onClick={() => setTxModalOpen({ open: true, type: 'BUY' })}
                    className="inv-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    + Add {asset.symbol} to Portfolio
                  </button>
                </div>
              )}
            </InvestmentGlassCard>

            {/* 2x2 Key Market Stats Glass Card */}
            <InvestmentGlassCard className="p-5 space-y-3.5">
              <h2 className="text-sm font-extrabold text-[var(--inv-text)] tracking-tight">
                Key Statistics
              </h2>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  {
                    label: '24H / Day High',
                    val: formatAssetPrice(research?.performance.dayHigh.value ?? quote?.high24h ?? null, currency, asset.assetClass),
                  },
                  {
                    label: '24H / Day Low',
                    val: formatAssetPrice(research?.performance.dayLow.value ?? quote?.low24h ?? null, currency, asset.assetClass),
                  },
                  {
                    label: 'Volume',
                    val: formatCompactNumber(quote?.volume ?? research?.performance.volume.value ?? null),
                  },
                  {
                    label: 'Market Cap',
                    val: research?.fundamentals.marketCap.status === 'available' &&
                      research.fundamentals.marketCap.value != null
                      ? formatCroreOrCompact(research.fundamentals.marketCap.value, currency)
                      : quote?.marketCap
                        ? formatCroreOrCompact(quote.marketCap, currency)
                        : 'Not Disclosed',
                  },
                  {
                    label: 'Open Price',
                    val: formatAssetPrice(research?.performance.open.value ?? null, currency, asset.assetClass),
                  },
                  {
                    label: 'Prev Close',
                    val: formatAssetPrice(research?.performance.previousClose.value ?? quote?.previousClose ?? null, currency, asset.assetClass),
                  },
                ].map((stat) => (
                  <InvestmentGlassInfoCard key={stat.label} label={stat.label} value={stat.val} />
                ))}
              </div>
            </InvestmentGlassCard>
          </div>
        </div>

        {/* FULL COLLAPSIBLE RESEARCH SECTIONS BELOW (All 11 Preserved Intact) */}
        <ExpandableSection
          id="performance"
          title="1. Performance & Session Range"
          subtitle="Session OHLC, 52-week span, and exchange circuit / market depth disclosure"
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] space-y-2">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-[var(--inv-text-muted)]">
                    Today&apos;s Low: <strong className="text-[var(--inv-text)]">{formatAssetPrice(research?.performance.dayLow.value ?? quote?.low24h ?? null, currency, asset.assetClass)}</strong>
                  </span>
                  <span className="text-[var(--inv-text-muted)]">
                    Today&apos;s High: <strong className="text-[var(--inv-text)]">{formatAssetPrice(research?.performance.dayHigh.value ?? quote?.high24h ?? null, currency, asset.assetClass)}</strong>
                  </span>
                </div>
                {research?.performance.dayRangePositionPct !== null && research?.performance.dayRangePositionPct !== undefined ? (
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-[var(--inv-border)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--accent)] rounded-full"
                        style={{ width: `${research.performance.dayRangePositionPct}%` }}
                      />
                    </div>
                    <div className="text-[11px] font-mono text-[var(--inv-text-muted)] text-right">
                      Day Range Position: {research.performance.dayRangePositionPct}%
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[var(--inv-text-muted)]">
                    Day range position available when session high exceeds session low.
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] space-y-2">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="text-[var(--inv-text-muted)]">
                    52W Low: <strong className="text-[var(--inv-text)]">{formatAssetPrice(research?.performance.fiftyTwoWeekLow.value ?? quote?.fiftyTwoWeekLow ?? null, currency, asset.assetClass)}</strong>
                  </span>
                  <span className="text-[var(--inv-text-muted)]">
                    52W High: <strong className="text-[var(--inv-text)]">{formatAssetPrice(research?.performance.fiftyTwoWeekHigh.value ?? quote?.fiftyTwoWeekHigh ?? null, currency, asset.assetClass)}</strong>
                  </span>
                </div>
                {(() => {
                  const lo = research?.performance.fiftyTwoWeekLow.value ?? quote?.fiftyTwoWeekLow ?? null;
                  const hi = research?.performance.fiftyTwoWeekHigh.value ?? quote?.fiftyTwoWeekHigh ?? null;
                  const cur = currentPriceVal;
                  if (lo !== null && hi !== null && cur !== null && hi > lo) {
                    const pct = Math.max(0, Math.min(100, ((cur - lo) / (hi - lo)) * 100));
                    return (
                      <div className="space-y-1">
                        <div className="h-2 rounded-full bg-[var(--inv-border)] overflow-hidden">
                          <div className="h-full bg-[var(--accent)] rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="text-[11px] font-mono text-[var(--inv-text-muted)] text-right">
                          52-Week Position: {pct.toFixed(1)}%
                        </div>
                      </div>
                    );
                  }
                  return <div className="text-[11px] text-[var(--inv-text-muted)]">52-week span not disclosed by current feed.</div>;
                })()}
              </div>
            </div>

            <div className="text-[11px] text-[var(--inv-text-muted)] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>
                Market Depth &amp; Exchange Circuit Limits: {research?.performance.marketDepthSummary.explanation || 'Requires authenticated live broker depth feed.'}
              </span>
            </div>
          </div>
        </ExpandableSection>

        {isEquity && (
          <ExpandableSection
            id="fundamentals"
            title="2. Fundamental Metrics"
            subtitle="Verified provider-mapped valuation, profitability & balance-sheet ratios"
          >
            {loadingResearch ? (
              <div className="py-8 flex items-center justify-center gap-2 text-xs text-[var(--inv-text-muted)]">
                <RefreshCw className="w-4 h-4 animate-spin text-[var(--accent)]" />
                Loading verified company fundamentals...
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {fundamentalRows.map((row) => (
                  <div
                    key={row.label}
                    title={row.f.sublabel}
                    className="p-3 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] flex flex-col justify-between gap-1"
                  >
                    <div className="text-[11px] font-medium text-[var(--inv-text-muted)]">
                      {row.label}
                    </div>
                    <div
                      className={`text-sm font-mono font-bold tabular-nums ${
                        row.f.available
                          ? 'text-[var(--inv-text)]'
                          : 'text-[var(--inv-text-muted)] font-sans font-medium text-[11px]'
                      }`}
                    >
                      {row.f.text}
                    </div>
                    <div className="text-[10px] text-[var(--inv-text-muted)] truncate">
                      {row.f.sublabel}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ExpandableSection>
        )}

        {isEquity && (
          <ExpandableSection
            id="financials"
            title="3. Financial Performance"
            subtitle={research?.financials.basisNote || 'Reported financial performance by filing period'}
            rightSlot={
              <div className="flex items-center gap-0.5 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                {(['quarterly', 'yearly'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFinPeriodTab(tab)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer transition-colors ${
                      finPeriodTab === tab
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'text-[var(--inv-text-secondary)]'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            }
          >
            {activeStatements.length === 0 ? (
              <div className="p-6 text-center text-xs text-[var(--inv-text-muted)] border border-dashed border-[var(--inv-border)] rounded-2xl">
                {loadingResearch
                  ? 'Loading reported financial statements...'
                  : 'Not Covered by Provider — quarterly/annual income filings were not returned for this security.'}
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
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
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer ${
                          finMetricChart === id
                            ? 'bg-[var(--inv-panel)] text-[var(--inv-text)] shadow-2xs'
                            : 'text-[var(--inv-text-muted)] hover:text-[var(--inv-text)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                    {research?.financials.currency} · {research?.financials.source}
                  </span>
                </div>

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
                        className="p-3 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)] flex flex-col justify-between gap-2"
                      >
                        <div className="text-xs font-mono font-bold tabular-nums text-[var(--inv-text)]">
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
                              isNeg ? 'bg-rose-500/85' : 'bg-emerald-500/85'
                            }`}
                            style={{ height: `${pctHeight}%` }}
                          />
                        </div>
                        <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                          {period.periodLabel}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs font-mono tabular-nums">
                    <thead>
                      <tr className="border-b border-[var(--inv-border)] text-[var(--inv-text-muted)]">
                        <th className="py-2 pr-4 text-left align-middle font-sans font-semibold">Metric</th>
                        {activeStatements.map((p) => (
                          <th key={p.asOfDate} className="py-2 px-3 text-center align-middle whitespace-nowrap">
                            {p.periodLabel}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--inv-border-subtle)]">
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
                        <tr key={row.label}>
                          <td className="py-2.5 pr-4 text-left align-middle font-sans font-semibold text-[var(--inv-text)] whitespace-nowrap">
                            {row.label}
                          </td>
                          {activeStatements.map((p) => (
                            <td key={p.asOfDate} className="py-2.5 px-3 text-center align-middle text-[var(--inv-text-secondary)] whitespace-nowrap">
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

        {isEquity && research && (
          <ExpandableSection
            id="growth"
            title="4. Growth Analysis (YoY & Multi-Year CAGR)"
            subtitle="Calculated strictly from comparable positive filings"
            defaultOpen={false}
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
                    className="p-3 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]"
                  >
                    <div className="text-[11px] text-[var(--inv-text-muted)]">{label}</div>
                    <div
                      className={`mt-1 text-sm font-mono font-bold tabular-nums ${
                        formatted.available
                          ? isPos
                            ? 'text-[var(--inv-gain)]'
                            : 'text-[var(--inv-loss)]'
                          : 'text-[var(--inv-text-muted)] font-sans font-medium text-[11px]'
                      }`}
                    >
                      {formatted.available && isPos ? '+' : ''}
                      {formatted.text}
                    </div>
                    <div className="text-[10px] text-[var(--inv-text-muted)] truncate mt-0.5">{formatted.sublabel}</div>
                  </div>
                );
              })}
            </div>
          </ExpandableSection>
        )}

        <ExpandableSection
          id="technical-analysis"
          title="5. Technical Analysis Summary"
          subtitle="Calculated directly from loaded historical OHLCV candles"
        >
          {!techSummary ? (
            <div className="text-xs text-[var(--inv-text-muted)]">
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
                  <div key={row.label} className="p-3 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]">
                    <div className="text-[11px] text-[var(--inv-text-muted)]">{row.label}</div>
                    <div className="mt-1 text-xs font-mono font-semibold text-[var(--inv-text)]">
                      {row.val}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[var(--inv-text-muted)]">
                Descriptive technical readings derived mathematically from the active timeframe&apos;s OHLCV bars. Educational research only, not a Buy/Sell recommendation.
              </p>
            </div>
          )}
        </ExpandableSection>

        <ExpandableSection
          id="about-company"
          title="6. About Security / Issuer"
          subtitle={`Verified profile · Source: ${research?.about.source || 'Exchange Master'}`}
          defaultOpen={false}
        >
          <div className="space-y-4">
            <p className="text-xs sm:text-sm text-[var(--inv-text-secondary)] leading-relaxed">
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
                <div key={item.label} className="p-2.5 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                  <div className="text-[10px] text-[var(--inv-text-muted)]">{item.label}</div>
                  <div className="mt-0.5 font-semibold text-[var(--inv-text)] break-words">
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

        {isEquity && research && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ExpandableSection
              id="shareholding"
              title="7. Shareholding Pattern"
              subtitle={`As of ${research.shareholding.asOfDate || 'Latest available filing'} · ${research.shareholding.source}`}
              defaultOpen={false}
            >
              {research.shareholding.available ? (
                <div className="space-y-4">
                  <div className="h-4 rounded-full overflow-hidden flex bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
                    {research.shareholding.promotersPct !== null && (
                      <div
                        className="bg-blue-600 h-full"
                        style={{ width: `${research.shareholding.promotersPct}%` }}
                        title={`Promoters / Insiders: ${research.shareholding.promotersPct}%`}
                      />
                    )}
                    {research.shareholding.institutionsPct !== null && (
                      <div
                        className="bg-violet-600 h-full"
                        style={{ width: `${research.shareholding.institutionsPct}%` }}
                        title={`Institutions: ${research.shareholding.institutionsPct}%`}
                      />
                    )}
                    {research.shareholding.publicPct !== null && (
                      <div
                        className="bg-teal-500 h-full"
                        style={{ width: `${research.shareholding.publicPct}%` }}
                        title={`Public & Others: ${research.shareholding.publicPct}%`}
                      />
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs font-mono tabular-nums">
                    <div className="p-3 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                      <div className="text-[11px] font-sans text-[var(--inv-text-muted)]">Promoters</div>
                      <div className="mt-1 text-base font-bold text-[var(--inv-text)]">
                        {research.shareholding.promotersPct !== null ? `${research.shareholding.promotersPct}%` : '—'}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                      <div className="text-[11px] font-sans text-[var(--inv-text-muted)]">Institutions</div>
                      <div className="mt-1 text-base font-bold text-[var(--inv-text)]">
                        {research.shareholding.institutionsPct !== null ? `${research.shareholding.institutionsPct}%` : '—'}
                      </div>
                    </div>
                    <div className="p-3 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                      <div className="text-[11px] font-sans text-[var(--inv-text-muted)]">Public</div>
                      <div className="mt-1 text-base font-bold text-[var(--inv-text)]">
                        {research.shareholding.publicPct !== null ? `${research.shareholding.publicPct}%` : '—'}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 text-xs text-[var(--inv-text-muted)]">
                  {research.shareholding.explanation || 'Shareholding breakdown is not disclosed by the current provider.'}
                </div>
              )}
            </ExpandableSection>

            <ExpandableSection
              id="mutual-funds-invested"
              title="8. Institutional Holdings"
              subtitle="Disclosed fund-level holdings only"
              defaultOpen={false}
            >
              {research.institutionalHoldings.available && research.institutionalHoldings.rows.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-[var(--inv-border)] text-[var(--inv-text-muted)] text-left">
                        <th className="py-2 pr-3 align-middle">Fund / Institution</th>
                        <th className="py-2 px-2 text-center align-middle font-mono">Holding %</th>
                        <th className="py-2 px-2 text-center align-middle font-mono">Shares</th>
                        <th className="py-2 pl-2 text-center align-middle font-mono">Reported</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--inv-border-subtle)]">
                      {research.institutionalHoldings.rows.slice(0, 8).map((row) => (
                        <tr key={row.holderName}>
                          <td className="py-2 pr-3 align-middle font-semibold text-[var(--inv-text)]">
                            {row.holderName}
                          </td>
                          <td className="py-2 px-2 text-center align-middle font-mono tabular-nums">
                            {row.portfolioWeightPct !== null ? `${row.portfolioWeightPct}%` : '—'}
                          </td>
                          <td className="py-2 px-2 text-center align-middle font-mono tabular-nums">
                            {formatCompactNumber(row.sharesHeld)}
                          </td>
                          <td className="py-2 pl-2 text-center align-middle font-mono text-[var(--inv-text-muted)]">
                            {row.reportDate || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[var(--inv-text)]">
                    <PieChart className="w-4 h-4 text-[var(--accent)]" />
                    Aggregate Institutional Ownership:{' '}
                    {research.institutionalHoldings.aggregateInstitutionsPct !== null
                      ? `${research.institutionalHoldings.aggregateInstitutionsPct}%`
                      : 'Not Disclosed'}
                  </div>
                  <p className="text-[11px] text-[var(--inv-text-muted)] leading-relaxed">
                    {research.institutionalHoldings.explanation}
                  </p>
                </div>
              )}
            </ExpandableSection>
          </div>
        )}

        {isEquity && research && research.similarStocks.length > 0 && (
          <ExpandableSection
            id="similar-stocks"
            title="9. Similar Stocks (Same-Sector Peers)"
            subtitle={`Verified ${research.about.sector || asset.sector || 'same-sector'} listings`}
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
                    className="p-3.5 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/65 hover:border-[var(--accent-border)] transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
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
                        <div className="text-xs font-bold text-[var(--inv-text)] truncate">
                          {peer.name}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                          {peer.symbol} · {peer.exchange}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-xs font-bold text-[var(--inv-text)]">
                        {formatAssetPrice(pq?.price ?? null, pq?.currency || 'INR', 'indian_equity')}
                      </div>
                      {pct !== null && (
                        <div className={`text-[11px] font-semibold ${pct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'}`}>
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

        {recentlyViewed.length > 0 && (
          <ExpandableSection
            id="recently-viewed"
            title="10. Recently Viewed Securities"
            subtitle="Synced to your TradeVault account"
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
                    className="p-3 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/65 hover:border-[var(--accent-border)] transition-colors flex items-center justify-between gap-2.5 text-left cursor-pointer"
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
                        <div className="text-xs font-bold text-[var(--inv-text)] truncate">
                          {item.symbol}
                        </div>
                        <div className="text-[11px] text-[var(--inv-text-muted)] truncate">{item.name}</div>
                      </div>
                    </div>
                    <div className="text-right font-mono tabular-nums shrink-0">
                      <div className="text-xs font-bold text-[var(--inv-text)]">
                        {formatAssetPrice(rq?.price ?? null, rq?.currency || 'INR', item.assetClass)}
                      </div>
                      {pct !== null && (
                        <div className={`text-[10px] font-semibold ${pct >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'}`}>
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

        <footer className="investment-glass-card p-4 text-[11px] text-[var(--inv-text-secondary)] flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            All displayed market prices, financial statements, shareholding figures, and technical readings are retrieved directly from verified exchange/market data feeds for educational research. TradeVault does not offer SEBI/SEC registered investment advice or trade execution.
          </p>
        </footer>
      </div>

      {/* Investment-Only Bottom Navigation Dock */}
      <InvestmentBottomNav
        activeTab="explore"
        onSelectTab={(tab) => navigate(tab === 'home' ? '/investment' : `/investment?tab=${tab}`)}
      />

      {/* Buy / Sell Portfolio Transaction Modal Pre-Selected for This Asset */}
      <PortfolioTransactionModal
        open={txModalOpen.open}
        initialType={txModalOpen.type}
        initialAssetId={asset.id}
        portfolioId={defaultPortfolio.id}
        portfolioName={defaultPortfolio.name}
        holdings={portfolioAnalytics.holdings}
        quotesMap={combinedQuotesMap}
        onSaveTransaction={async (txData) => {
          const item: InvestmentTransaction = {
            ...txData,
            id: `tx-${Date.now()}`,
            userId: uid || 'guest',
            createdAt: Date.now(),
          };
          if (uid) await saveInvestmentTransaction(uid, item);
          else setTransactions((p) => [item, ...p]);
        }}
        onClose={() => setTxModalOpen((s) => ({ ...s, open: false }))}
      />
    </div>
  );
}
