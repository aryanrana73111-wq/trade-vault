import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  NotebookPen,
  PieChart,
  ShieldAlert,
  Stethoscope,
  Target,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { MODULE_BY_ID } from '@/config/investmentModulesConfig';
import { marketDataService } from '@/services/marketDataProvider';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import { useLiveQuoteStream } from '@/investment/hooks/useLiveQuoteStream';
import { computePortfolioFifo } from '@/lib/investmentCalculators';
import {
  buildGenuinePortfolioHistorySeries,
  PortfolioHistoryRange,
} from '@/lib/investmentPortfolioHistory';
import {
  clearRecentlyViewed,
  deleteAiChatSession,
  deleteAlertRule,
  deleteCalculatorScenario,
  deleteInsiderLog,
  deleteInvestmentGoal,
  deleteInvestmentJournalEntry,
  deleteInvestmentPortfolio,
  deleteInvestmentThesis,
  deleteInvestmentTransaction,
  deleteResearchNote,
  deleteScreenerConfig,
  deleteSipPlan,
  deleteWatchlist,
  logAlertEvent,
  recordRecentlyViewed,
  saveAcademyProgress,
  saveAiChatSession,
  saveAlertRule,
  saveCalculatorScenario,
  saveComparisonView,
  saveInsiderLog,
  saveInvestmentGoal,
  saveInvestmentJournalEntry,
  saveInvestmentPortfolio,
  saveInvestmentThesis,
  saveInvestmentTransaction,
  saveResearchNote,
  saveScreenerConfig,
  saveSipPlan,
  saveWatchlist,
  subscribeAcademyProgress,
  subscribeAiChatSessions,
  subscribeAlertEvents,
  subscribeAlertRules,
  subscribeCalculatorScenarios,
  subscribeInsiderLogs,
  subscribeInvestmentGoals,
  subscribeInvestmentJournal,
  subscribeInvestmentPortfolios,
  subscribeInvestmentTheses,
  subscribeInvestmentTransactions,
  subscribeRecentlyViewed,
  subscribeResearchNotes,
  subscribeSavedComparisons,
  subscribeSavedScreeners,
  subscribeSipPlans,
  subscribeWatchlists,
  updateAlertRuleStatus,
} from '@/lib/investmentFirestore';
import {
  AssetMetadata,
  HistoricalBar,
  InvestmentAcademyProgress,
  InvestmentAiChatSession,
  InvestmentAlertEvent,
  InvestmentAlertRule,
  InvestmentCalculatorScenario,
  InvestmentCategoryId,
  InvestmentGoal,
  InvestmentInsiderEntry,
  InvestmentJournalEntry,
  InvestmentModuleId,
  InvestmentPortfolio,
  InvestmentRecentlyViewed,
  InvestmentResearchNote,
  InvestmentSavedComparison,
  InvestmentSavedScreener,
  InvestmentSipPlan,
  InvestmentThesisEntry,
  InvestmentTransaction,
  InvestmentWatchlist,
  MarketQuote,
  MarketSessionInfo,
} from '@/types/investment';
import { HowToUseDrawer } from '@/components/investment/HowToUseDrawer';
import { ProviderSettingsPanel } from '@/components/investment/ProviderSettingsPanel';
import { MarketsExplorerWorkspace } from '@/components/investment/views/MarketsExplorerWorkspace';
import { ForexWorkspace } from '@/components/investment/views/ForexWorkspace';
import { ScreenersRankingsWorkspace } from '@/components/investment/views/ScreenersRankingsWorkspace';
import { InvestmentWorkspaceProps } from '@/components/investment/views/workspaceTypes';
import {
  DEMO_ILLUSTRATIVE_TRANSACTIONS,
  MonochromeWorkspaceProps,
} from '@/components/investment/views/monochrome/monochromeTypes';
import { MonochromeOverviewModule } from '@/components/investment/views/monochrome/MonochromeOverviewModule';
import { MonochromeResearchModules } from '@/components/investment/views/monochrome/MonochromeResearchModules';
import { MonochromePortfolioModules } from '@/components/investment/views/monochrome/MonochromePortfolioModules';
import { MonochromeIntelligenceModules } from '@/components/investment/views/monochrome/MonochromeIntelligenceModules';
import { MonochromeToolsAndAcademyModules } from '@/components/investment/views/monochrome/MonochromeToolsAndAcademyModules';
import {
  InvestmentBottomNav,
  InvestmentWalletTab,
} from '@/components/investment/wallet/InvestmentBottomNav';
import { InvestmentWalletHome } from '@/components/investment/wallet/InvestmentWalletHome';
import { InvestmentExploreView } from '@/components/investment/wallet/InvestmentExploreView';
import { InvestmentWatchlistView } from '@/components/investment/wallet/InvestmentWatchlistView';
import { InvestmentProfileView } from '@/components/investment/wallet/InvestmentProfileView';
import { PortfolioTransactionModal } from '@/components/investment/wallet/PortfolioTransactionModal';
import { CustodyTransferNoticeModal } from '@/components/investment/wallet/CustodyTransferNoticeModal';
import { InvestmentAiAdvisorView } from '@/components/investment/wallet/InvestmentAiAdvisorView';
import {
  InvestmentAmbientGlow,
  InvestmentGlassBackButton,
} from '@/components/investment/wallet/InvestmentGlassPrimitives';

const CRYPTO_STREAM_IDS = INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'crypto').map(
  (a) => a.id
);

const CORE_STREAM_IDS = [
  ...CRYPTO_STREAM_IDS,
  'idx-nifty50',
  'idx-niftybank',
  'idx-sensex',
  'idx-indiavix',
  'idx-sp500',
  'idx-nasdaq',
  'in-reliance',
  'in-tcs',
  'in-hdfcbank',
  'us-aapl',
  'fx-eurusd',
  'fx-gbpusd',
  'fx-usdjpy',
  'fx-usdinr',
  'fx-audusd',
  'fx-usdcad',
  'fx-usdchf',
  'met-gold',
  'met-silver',
];

type GlobalDeskTab = 'us' | 'crypto' | 'forex' | 'metals' | 'mf' | 'rankings';

const MODULE_GROUPS_FOR_SWITCHER: {
  title: string;
  moduleIds: InvestmentModuleId[];
}[] = [
  {
    title: 'Overview & Market Intelligence',
    moduleIds: ['mod-overview', 'mod-market-intelligence', 'mod-insider-tracker', 'mod-fair-value-alerts'],
  },
  {
    title: 'Research & Discovery',
    moduleIds: [
      'mod-discover-stocks',
      'mod-company-research',
      'mod-compare-stocks',
      'mod-ai-screener',
      'mod-peer-benchmarking',
      'mod-research-reports',
    ],
  },
  {
    title: 'Portfolio & Decision Log',
    moduleIds: [
      'mod-my-portfolio',
      'mod-watchlist-alerts',
      'mod-dividend-center',
      'mod-risk-center',
      'mod-investment-journal',
      'mod-thesis-tracker',
    ],
  },
  {
    title: 'Intelligence, Tools & Academy',
    moduleIds: [
      'mod-ai-advisor',
      'mod-investment-strategies',
      'mod-sip-investment',
      'mod-sip-simulator',
      'mod-goal-planner',
      'mod-what-if',
      'mod-portfolio-doctor',
      'mod-investor-academy',
    ],
  },
];

const VALID_TABS: InvestmentWalletTab[] = ['home', 'explore', 'portfolio', 'watchlist', 'profile'];

export default function InvestmentCenter() {
  const { user, profile } = useAuth();
  const uid = user?.uid;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialModParam = searchParams.get('module') as InvestmentModuleId | null;
  const initialDeskParam = searchParams.get('desk') as GlobalDeskTab | null;
  const initialTabParam = searchParams.get('tab') as InvestmentWalletTab | null;

  // Primary Wallet Tab + Optional Deep Module Overlay
  const [activeTab, setActiveTab] = useState<InvestmentWalletTab>(() =>
    initialTabParam && VALID_TABS.includes(initialTabParam) ? initialTabParam : 'home'
  );
  const [viewMode, setViewMode] = useState<'wallet' | 'module'>(() =>
    initialModParam ? 'module' : 'wallet'
  );
  const [activeModuleId, setActiveModuleId] = useState<InvestmentModuleId>(() =>
    initialModParam && (MODULE_BY_ID.has(initialModParam) || initialModParam === 'mod-global-markets')
      ? initialModParam
      : 'mod-overview'
  );
  const [focusedAssetId, setFocusedAssetId] = useState<string>('in-reliance');
  const [globalDeskTab, setGlobalDeskTab] = useState<GlobalDeskTab>(() =>
    initialDeskParam && ['us', 'crypto', 'forex', 'metals', 'mf', 'rankings'].includes(initialDeskParam)
      ? initialDeskParam
      : 'us'
  );

  // Quotes & Market Sessions
  const [quotesMap, setQuotesMap] = useState<Map<string, MarketQuote>>(() => new Map());
  const [loadingQuotes, setLoadingQuotes] = useState<boolean>(false);
  const [fallbackSessions, setFallbackSessions] = useState<MarketSessionInfo[]>([]);

  // Historical Portfolio Chart State (Genuine Close Bars)
  const [historyRange, setHistoryRange] = useState<PortfolioHistoryRange>('1M');
  const [barsByAssetId, setBarsByAssetId] = useState<Record<string, HistoricalBar[]>>({});
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Modals / Drawers
  const [showHowTo, setShowHowTo] = useState(false);
  const [showProviders, setShowProviders] = useState(false);
  const [showAiDrawer, setShowAiDrawer] = useState(false);
  const [txModalState, setTxModalState] = useState<{
    open: boolean;
    type: 'BUY' | 'SELL';
    assetId?: string;
  }>({ open: false, type: 'BUY' });
  const [custodyModalMode, setCustodyModalMode] = useState<'send' | 'receive' | null>(null);

  // Portfolio & Compare Controls
  const [activePortfolioId, setActivePortfolioId] = useState<string>('all');
  const [demoMode, setDemoMode] = useState<boolean>(false);
  const [compareAssetIds, setCompareAssetIds] = useState<string[]>([
    'in-reliance',
    'in-tcs',
    'in-hdfcbank',
  ]);

  // Firestore UID-scoped Collections
  const [watchlists, setWatchlists] = useState<InvestmentWatchlist[]>([]);
  const [recentlyViewed, setRecentlyViewed] = useState<InvestmentRecentlyViewed[]>([]);
  const [researchNotes, setResearchNotes] = useState<InvestmentResearchNote[]>([]);
  const [savedScreeners, setSavedScreeners] = useState<InvestmentSavedScreener[]>([]);
  const [savedComparisons, setSavedComparisons] = useState<InvestmentSavedComparison[]>([]);
  const [savedScenarios, setSavedScenarios] = useState<InvestmentCalculatorScenario[]>([]);
  const [alertRules, setAlertRules] = useState<InvestmentAlertRule[]>([]);
  const [alertEvents, setAlertEvents] = useState<InvestmentAlertEvent[]>([]);
  const [portfolios, setPortfolios] = useState<InvestmentPortfolio[]>([]);
  const [transactions, setTransactions] = useState<InvestmentTransaction[]>([]);
  const [sipPlans, setSipPlans] = useState<InvestmentSipPlan[]>([]);
  const [goals, setGoals] = useState<InvestmentGoal[]>([]);
  const [journalEntries, setJournalEntries] = useState<InvestmentJournalEntry[]>([]);
  const [theses, setTheses] = useState<InvestmentThesisEntry[]>([]);
  const [insiderLogs, setInsiderLogs] = useState<InvestmentInsiderEntry[]>([]);
  const [academyProgress, setAcademyProgress] = useState<InvestmentAcademyProgress | null>(null);
  const [aiChatSessions, setAiChatSessions] = useState<InvestmentAiChatSession[]>([]);

  // Sync URL query params -> activeTab / viewMode / activeModuleId
  useEffect(() => {
    const m = searchParams.get('module') as InvestmentModuleId | null;
    const d = searchParams.get('desk') as GlobalDeskTab | null;
    const t = searchParams.get('tab') as InvestmentWalletTab | null;

    if (t && VALID_TABS.includes(t)) {
      setActiveTab(t);
    } else if (!m) {
      setActiveTab('home');
    }

    if (m && (MODULE_BY_ID.has(m) || m === 'mod-global-markets')) {
      setActiveModuleId(m);
      setViewMode('module');
      if (m === 'mod-global-markets' && d) {
        setGlobalDeskTab(d);
      }
    } else {
      setViewMode('wallet');
    }
  }, [searchParams]);

  // Handle route state from InvestmentAssetDetail ("Compare" button)
  useEffect(() => {
    const st = location.state as { compareAssetId?: string } | null;
    if (st?.compareAssetId) {
      setCompareAssetIds((prev) =>
        prev.includes(st.compareAssetId!) ? prev : [...prev.slice(-4), st.compareAssetId!]
      );
      setActiveTab('explore');
      setActiveModuleId('mod-compare-stocks');
      setViewMode('module');
      setSearchParams({ module: 'mod-compare-stocks', tab: 'explore' }, { replace: true });
    }
  }, [location.state, setSearchParams]);

  // Real-time WebSocket stream
  const streamIds = useMemo(() => {
    const set = new Set<string>(CORE_STREAM_IDS);
    watchlists.forEach((wl) => (wl.assetIds || []).forEach((id) => set.add(id)));
    compareAssetIds.forEach((id) => set.add(id));
    if (focusedAssetId) set.add(focusedAssetId);
    const txSource =
      transactions.length > 0 ? transactions : demoMode ? DEMO_ILLUSTRATIVE_TRANSACTIONS : [];
    txSource.forEach((tx) => {
      if (tx.assetId) set.add(tx.assetId);
    });
    return Array.from(set);
  }, [watchlists, compareAssetIds, focusedAssetId, transactions, demoMode]);

  const streamMeta = useLiveQuoteStream(streamIds);

  useEffect(() => {
    const refreshStatus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      fetch('/api/investment/market-status')
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (Array.isArray(json?.sessions)) {
            setFallbackSessions(json.sessions);
          }
        })
        .catch(() => {});
    };
    refreshStatus();
    const timer = setInterval(refreshStatus, 60_000);
    return () => clearInterval(timer);
  }, []);

  const marketSessions =
    streamMeta.sessions.length > 0 ? streamMeta.sessions : fallbackSessions;

  // Subscribe to all UID-scoped Firestore Investment collections
  useEffect(() => {
    if (!uid) return;
    const unsubs = [
      subscribeWatchlists(uid, (lists) => {
        if (lists.length === 0) {
          const defaultWl: InvestmentWatchlist = {
            id: 'wl-core',
            userId: uid,
            name: 'Core Watchlist',
            assetIds: ['idx-nifty50', 'in-reliance', 'in-tcs', 'us-aapl', 'cr-btc', 'cr-eth'],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          saveWatchlist(uid, defaultWl);
          setWatchlists([defaultWl]);
        } else {
          setWatchlists(lists);
        }
      }),
      subscribeRecentlyViewed(uid, setRecentlyViewed),
      subscribeResearchNotes(uid, setResearchNotes),
      subscribeSavedScreeners(uid, setSavedScreeners),
      subscribeSavedComparisons(uid, setSavedComparisons),
      subscribeCalculatorScenarios(uid, setSavedScenarios),
      subscribeAlertRules(uid, setAlertRules),
      subscribeAlertEvents(uid, setAlertEvents),
      subscribeInvestmentPortfolios(uid, (items) => {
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
      }),
      subscribeInvestmentTransactions(uid, setTransactions),
      subscribeSipPlans(uid, setSipPlans),
      subscribeInvestmentGoals(uid, setGoals),
      subscribeInvestmentJournal(uid, setJournalEntries),
      subscribeInvestmentTheses(uid, setTheses),
      subscribeInsiderLogs(uid, setInsiderLogs),
      subscribeAcademyProgress(uid, setAcademyProgress),
      subscribeAiChatSessions(uid, setAiChatSessions),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [uid]);

  const fetchBatchQuotes = useCallback(
    async (opts?: { assetClass?: string; ids?: string[]; silent?: boolean }) => {
      if (!opts?.silent) setLoadingQuotes(true);
      try {
        const list = await marketDataService.getBatchQuotes(opts);
        liveQuoteStore.seedQuotes(list);
        setQuotesMap((prev) => {
          const next = new Map(prev);
          list.forEach((q) => next.set(q.id, q));
          return next;
        });
      } catch (err) {
        console.warn('Investment quotes fetch warning:', err);
      } finally {
        if (!opts?.silent) setLoadingQuotes(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchBatchQuotes({ assetClass: 'all' });
  }, [fetchBatchQuotes]);

  const lastHiddenAtRef = useRef<number | null>(null);
  useEffect(() => {
    if (typeof document === 'undefined') return;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
        return;
      }
      const awayMs = lastHiddenAtRef.current ? Date.now() - lastHiddenAtRef.current : 0;
      lastHiddenAtRef.current = null;
      if (awayMs > 15_000) {
        fetchBatchQuotes({ assetClass: 'all', silent: true });
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);

    const interval = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      const hasActiveExchange = marketSessions.some(
        (s) =>
          s.marketId !== 'crypto' &&
          s.marketId !== 'mutual_fund' &&
          (s.state === 'open' || s.state === 'pre_market' || s.state === 'after_hours')
      );
      if (hasActiveExchange || streamMeta.connectionState !== 'connected') {
        fetchBatchQuotes({ assetClass: 'all', silent: true });
      }
    }, 25_000);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      clearInterval(interval);
    };
  }, [fetchBatchQuotes, marketSessions, streamMeta.connectionState]);

  const handleSelectWalletTab = useCallback(
    (tab: InvestmentWalletTab) => {
      setActiveTab(tab);
      setViewMode('wallet');
      setSearchParams(tab === 'home' ? {} : { tab });
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [setSearchParams]
  );

  const handleSelectModule = useCallback(
    (moduleId: InvestmentModuleId, opts?: { focusAssetId?: string; desk?: GlobalDeskTab }) => {
      setActiveModuleId(moduleId);
      setViewMode('module');
      if (opts?.focusAssetId) {
        setFocusedAssetId(opts.focusAssetId);
      }
      if (opts?.desk) {
        setGlobalDeskTab(opts.desk);
      }
      const nextParams: Record<string, string> = { module: moduleId, tab: activeTab };
      if (moduleId === 'mod-global-markets' && (opts?.desk || globalDeskTab)) {
        nextParams.desk = opts?.desk || globalDeskTab;
      }
      setSearchParams(nextParams);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [activeTab, globalDeskTab, setSearchParams]
  );

  const handleBackFromModule = useCallback(() => {
    setViewMode('wallet');
    setSearchParams(activeTab === 'home' ? {} : { tab: activeTab });
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [activeTab, setSearchParams]);

  const handleOpenAsset = useCallback(
    (asset: AssetMetadata, _quote?: MarketQuote) => {
      setFocusedAssetId(asset.id);
      if (uid) {
        recordRecentlyViewed(uid, {
          assetId: asset.id,
          symbol: asset.symbol,
          name: asset.name,
          assetClass: asset.assetClass,
        }).catch(() => {});
      }
      if (asset.assetClass === 'indian_equity') {
        navigate(`/investment/india/stocks/${encodeURIComponent(asset.id)}`);
      } else {
        navigate(`/investment/asset/${encodeURIComponent(asset.id)}`);
      }
    },
    [uid, navigate]
  );

  const isWatchlisted = useCallback(
    (assetId: string) => watchlists.some((w) => w.assetIds.includes(assetId)),
    [watchlists]
  );

  const handleToggleWatchlistAsset = useCallback(
    async (watchlistId: string, assetId: string) => {
      const wl = watchlists.find((w) => w.id === watchlistId);
      if (!wl) return;
      const exists = wl.assetIds.includes(assetId);
      const nextIds = exists
        ? wl.assetIds.filter((i) => i !== assetId)
        : [...wl.assetIds, assetId];
      if (uid) {
        await saveWatchlist(uid, { ...wl, assetIds: nextIds, updatedAt: Date.now() });
      } else {
        setWatchlists((prev) =>
          prev.map((w) => (w.id === watchlistId ? { ...w, assetIds: nextIds } : w))
        );
      }
    },
    [uid, watchlists]
  );

  const handleQuickToggleWatchlist = useCallback(
    async (assetId: string) => {
      if (watchlists.length === 0) return;
      await handleToggleWatchlistAsset(watchlists[0].id, assetId);
    },
    [watchlists, handleToggleWatchlistAsset]
  );

  const handleToggleCompare = useCallback((assetId: string) => {
    setCompareAssetIds((prev) => {
      if (prev.includes(assetId)) return prev.filter((id) => id !== assetId);
      if (prev.length >= 5) return [...prev.slice(1), assetId];
      return [...prev, assetId];
    });
  }, []);

  // Merge live WS ticks + snapshot quotes
  const combinedQuotesMap = useMemo(() => {
    const merged = new Map<string, MarketQuote>(quotesMap);
    for (const [id, liveQuote] of liveQuoteStore.getAllQuotesMap().entries()) {
      merged.set(id, liveQuote);
    }
    return merged;
  }, [quotesMap, streamMeta.lastSuccessfulUpdateAt, streamMeta.lastMessageAt]);

  const effectiveTransactions = useMemo(() => {
    const base =
      transactions.length > 0
        ? transactions
        : demoMode
          ? DEMO_ILLUSTRATIVE_TRANSACTIONS
          : [];
    if (activePortfolioId === 'all' || transactions.length === 0) return base;
    return base.filter((t) => t.portfolioId === activePortfolioId);
  }, [transactions, demoMode, activePortfolioId]);

  const portfolioAnalytics = useMemo(
    () => computePortfolioFifo(effectiveTransactions, combinedQuotesMap),
    [effectiveTransactions, combinedQuotesMap]
  );

  const activePortfolioObj = useMemo(() => {
    if (activePortfolioId !== 'all') {
      const found = portfolios.find((p) => p.id === activePortfolioId);
      if (found) return found;
    }
    return portfolios[0] || null;
  }, [portfolios, activePortfolioId]);

  const activePortfolioName =
    activePortfolioId === 'all' && portfolios.length > 1
      ? 'All Portfolios'
      : activePortfolioObj?.name || 'Core Portfolio';
  const activePortfolioCurrency: 'INR' | 'USD' = activePortfolioObj?.baseCurrency || 'INR';

  // Lazy-fetch genuine historical OHLC bars for held/traded portfolio assets (for chart + micro sparklines)
  useEffect(() => {
    const assetIds = Array.from(new Set(effectiveTransactions.map((t) => t.assetId)));
    const missingIds = assetIds.filter((id) => !(id in barsByAssetId));
    if (missingIds.length === 0) return;

    let cancelled = false;
    setLoadingHistory(true);
    Promise.all(
      missingIds.slice(0, 12).map(async (id) => {
        try {
          const res = await marketDataService.getHistoricalWithMetrics(id, '1y', '1d');
          return [id, [...(res.bars || [])]] as [string, HistoricalBar[]];
        } catch {
          return [id, []] as [string, HistoricalBar[]];
        }
      })
    ).then((entries) => {
      if (cancelled) return;
      setBarsByAssetId((prev) => {
        const next = { ...prev };
        for (const [id, bars] of entries) next[id] = bars;
        return next;
      });
      setLoadingHistory(false);
    });

    return () => {
      cancelled = true;
    };
  }, [effectiveTransactions, barsByAssetId]);

  const portfolioHistory = useMemo(() => {
    const quoteRecord: Record<string, MarketQuote | undefined> = {};
    for (const [k, v] of combinedQuotesMap.entries()) {
      quoteRecord[k] = v;
    }
    return buildGenuinePortfolioHistorySeries({
      transactions: effectiveTransactions,
      barsByAssetId,
      fallbackQuotes: quoteRecord,
      range: historyRange,
    });
  }, [effectiveTransactions, barsByAssetId, combinedQuotesMap, historyRange]);

  const handleSaveTransaction = useCallback(
    async (item: InvestmentTransaction) => {
      if (uid) await saveInvestmentTransaction(uid, item);
      else setTransactions((p) => [item, ...p]);
    },
    [uid]
  );

  // Unified Props for all 24 Modules
  const monochromeProps: MonochromeWorkspaceProps = {
    uid,
    activeModuleId: viewMode === 'wallet' && activeTab === 'portfolio' ? 'mod-my-portfolio' : activeModuleId,
    onSelectModule: handleSelectModule,
    quotesMap: combinedQuotesMap,
    loadingQuotes,
    onRefreshQuotes: (ids) => fetchBatchQuotes(ids ? { ids } : { assetClass: 'all' }),
    onOpenAsset: handleOpenAsset,
    focusedAssetId,
    setFocusedAssetId,
    marketSessions,
    portfolios,
    activePortfolioId,
    setActivePortfolioId,
    transactions,
    portfolioAnalytics,
    demoMode,
    setDemoMode,
    onSavePortfolio: async (item) => {
      if (uid) await saveInvestmentPortfolio(uid, item);
      else setPortfolios((p) => [item, ...p.filter((x) => x.id !== item.id)]);
    },
    onDeletePortfolio: async (id) => {
      if (uid) await deleteInvestmentPortfolio(uid, id);
      else setPortfolios((p) => p.filter((x) => x.id !== id));
    },
    onSaveTransaction: handleSaveTransaction,
    onDeleteTransaction: async (id) => {
      if (uid) await deleteInvestmentTransaction(uid, id);
      else setTransactions((p) => p.filter((x) => x.id !== id));
    },
    watchlists,
    isWatchlisted,
    onQuickToggleWatchlist: handleQuickToggleWatchlist,
    onCreateWatchlist: async (name) => {
      const wl: InvestmentWatchlist = {
        id: `wl-${Date.now()}`,
        userId: uid || 'guest',
        name,
        assetIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      if (uid) await saveWatchlist(uid, wl);
      else setWatchlists((p) => [...p, wl]);
    },
    onRenameWatchlist: async (id, name) => {
      const wl = watchlists.find((w) => w.id === id);
      if (!wl) return;
      if (uid) await saveWatchlist(uid, { ...wl, name, updatedAt: Date.now() });
      else setWatchlists((p) => p.map((w) => (w.id === id ? { ...w, name } : w)));
    },
    onDeleteWatchlist: async (id) => {
      if (uid) await deleteWatchlist(uid, id);
      else setWatchlists((p) => p.filter((w) => w.id !== id));
    },
    onUpdateWatchlistAssets: async (id, assetIds) => {
      const wl = watchlists.find((w) => w.id === id);
      if (!wl) return;
      if (uid) await saveWatchlist(uid, { ...wl, assetIds, updatedAt: Date.now() });
      else setWatchlists((p) => p.map((w) => (w.id === id ? { ...w, assetIds } : w)));
    },
    alertRules,
    alertEvents,
    onSaveAlertRule: async (ruleData) => {
      const rule: InvestmentAlertRule = {
        ...ruleData,
        id: `alr-${Date.now()}`,
        userId: uid || 'guest',
        lastEvaluatedAt: null,
        triggeredCount: 0,
        createdAt: Date.now(),
      };
      if (uid) await saveAlertRule(uid, rule);
      else setAlertRules((p) => [rule, ...p]);
    },
    onToggleAlertRule: async (id, active) => {
      if (uid) await updateAlertRuleStatus(uid, id, { active });
      else setAlertRules((p) => p.map((r) => (r.id === id ? { ...r, active } : r)));
    },
    onDeleteAlertRule: async (id) => {
      if (uid) await deleteAlertRule(uid, id);
      else setAlertRules((p) => p.filter((r) => r.id !== id));
    },
    onEvaluateAlerts: async () => {
      await fetchBatchQuotes({ assetClass: 'all' });
      let triggers = 0;
      for (const r of alertRules) {
        if (!r.active) continue;
        const q = liveQuoteStore.getEntry(r.assetId)?.quote || quotesMap.get(r.assetId);
        if (!q || q.price === null) continue;
        let hit = false;
        let observed = q.price;
        if ((r.conditionType === 'price_above' || r.conditionType === 'fair_value_above') && q.price >= r.thresholdValue) {
          hit = true;
        }
        if ((r.conditionType === 'price_below' || r.conditionType === 'fair_value_below') && q.price <= r.thresholdValue) {
          hit = true;
        }
        if (
          r.conditionType === 'pct_move_abs' &&
          q.changePercent !== null &&
          Math.abs(q.changePercent) >= r.thresholdValue
        ) {
          hit = true;
          observed = Math.abs(q.changePercent);
        }
        if (r.conditionType === 'daily_high' && q.high24h && q.high24h >= r.thresholdValue) {
          hit = true;
          observed = q.high24h;
        }
        if (r.conditionType === 'daily_low' && q.low24h && q.low24h <= r.thresholdValue) {
          hit = true;
          observed = q.low24h;
        }

        if (hit) {
          triggers++;
          const evt: InvestmentAlertEvent = {
            id: `evt-${Date.now()}-${r.id}`,
            userId: uid || 'guest',
            ruleId: r.id,
            symbol: r.symbol,
            message: `${r.symbol} triggered ${r.conditionType.replace(/_/g, ' ')} (${r.thresholdValue}) at ${observed}`,
            observedValue: observed,
            thresholdValue: r.thresholdValue,
            dataSource: q.provider,
            triggeredAt: Date.now(),
          };
          if (uid) {
            await logAlertEvent(uid, evt);
            await updateAlertRuleStatus(uid, r.id, {
              lastEvaluatedAt: Date.now(),
              triggeredCount: (r.triggeredCount || 0) + 1,
            });
          } else {
            setAlertEvents((p) => [evt, ...p]);
          }
        }
      }
      return triggers;
    },
    recentlyViewed,
    onClearRecentlyViewed: async () => {
      if (uid) await clearRecentlyViewed(uid);
      else setRecentlyViewed([]);
    },
    compareAssetIds,
    onToggleCompare: handleToggleCompare,
    savedScreeners,
    onSaveScreener: async (scData) => {
      const sc: InvestmentSavedScreener = {
        ...scData,
        id: `scr-${Date.now()}`,
        userId: uid || 'guest',
        createdAt: Date.now(),
      };
      if (uid) await saveScreenerConfig(uid, sc);
      else setSavedScreeners((p) => [sc, ...p]);
    },
    onDeleteScreener: async (id) => {
      if (uid) await deleteScreenerConfig(uid, id);
      else setSavedScreeners((p) => p.filter((s) => s.id !== id));
    },
    savedComparisons,
    onSaveComparison: async (cData) => {
      const c: InvestmentSavedComparison = {
        ...cData,
        id: `cmp-${Date.now()}`,
        userId: uid || 'guest',
        createdAt: Date.now(),
      };
      if (uid) await saveComparisonView(uid, c);
      else setSavedComparisons((p) => [c, ...p]);
    },
    researchNotes,
    onSaveResearchNote: async (noteData, existingId) => {
      const n: InvestmentResearchNote = {
        ...noteData,
        id: existingId || `note-${Date.now()}`,
        userId: uid || 'guest',
        createdAt: existingId
          ? researchNotes.find((x) => x.id === existingId)?.createdAt || Date.now()
          : Date.now(),
        updatedAt: Date.now(),
      };
      if (uid) await saveResearchNote(uid, n);
      else {
        setResearchNotes((p) =>
          existingId ? p.map((x) => (x.id === existingId ? n : x)) : [n, ...p]
        );
      }
    },
    onDeleteResearchNote: async (id) => {
      if (uid) await deleteResearchNote(uid, id);
      else setResearchNotes((p) => p.filter((n) => n.id !== id));
    },
    savedScenarios,
    onSaveCalculatorScenario: async (scData) => {
      const s: InvestmentCalculatorScenario = {
        ...scData,
        id: `calc-${Date.now()}`,
        userId: uid || 'guest',
        createdAt: Date.now(),
      };
      if (uid) await saveCalculatorScenario(uid, s);
      else setSavedScenarios((p) => [s, ...p]);
    },
    onDeleteCalculatorScenario: async (id) => {
      if (uid) await deleteCalculatorScenario(uid, id);
      else setSavedScenarios((p) => p.filter((s) => s.id !== id));
    },
    sipPlans,
    onSaveSipPlan: async (plan) => {
      if (uid) await saveSipPlan(uid, plan);
      else setSipPlans((p) => [plan, ...p.filter((x) => x.id !== plan.id)]);
    },
    onDeleteSipPlan: async (id) => {
      if (uid) await deleteSipPlan(uid, id);
      else setSipPlans((p) => p.filter((x) => x.id !== id));
    },
    goals,
    onSaveGoal: async (goal) => {
      if (uid) await saveInvestmentGoal(uid, goal);
      else setGoals((p) => [goal, ...p.filter((x) => x.id !== goal.id)]);
    },
    onDeleteGoal: async (id) => {
      if (uid) await deleteInvestmentGoal(uid, id);
      else setGoals((p) => p.filter((x) => x.id !== id));
    },
    journalEntries,
    onSaveJournalEntry: async (item) => {
      if (uid) await saveInvestmentJournalEntry(uid, item);
      else setJournalEntries((p) => [item, ...p.filter((x) => x.id !== item.id)]);
    },
    onDeleteJournalEntry: async (id) => {
      if (uid) await deleteInvestmentJournalEntry(uid, id);
      else setJournalEntries((p) => p.filter((x) => x.id !== id));
    },
    theses,
    onSaveThesis: async (item) => {
      if (uid) await saveInvestmentThesis(uid, item);
      else setTheses((p) => [item, ...p.filter((x) => x.id !== item.id)]);
    },
    onDeleteThesis: async (id) => {
      if (uid) await deleteInvestmentThesis(uid, id);
      else setTheses((p) => p.filter((x) => x.id !== id));
    },
    insiderLogs,
    onSaveInsiderLog: async (item) => {
      if (uid) await saveInsiderLog(uid, item);
      else setInsiderLogs((p) => [item, ...p.filter((x) => x.id !== item.id)]);
    },
    onDeleteInsiderLog: async (id) => {
      if (uid) await deleteInsiderLog(uid, id);
      else setInsiderLogs((p) => p.filter((x) => x.id !== id));
    },
    academyProgress,
    onSaveAcademyProgress: async (progress) => {
      if (uid) await saveAcademyProgress(uid, progress);
      else setAcademyProgress(progress);
    },
    aiChatSessions,
    onSaveAiChatSession: async (session) => {
      if (uid) await saveAiChatSession(uid, session);
      else {
        setAiChatSessions((prev) => [session, ...prev.filter((s) => s.id !== session.id)]);
      }
    },
    onDeleteAiChatSession: async (chatId) => {
      if (uid) await deleteAiChatSession(uid, chatId);
      else setAiChatSessions((prev) => prev.filter((s) => s.id !== chatId));
    },
  };

  const legacyFeatureMap: Record<GlobalDeskTab, string> = {
    us: 'us-screener',
    crypto: 'cr-live',
    forex: 'fx-major',
    metals: 'met-spot',
    mf: 'mf-explorer',
    rankings: 'scr-multi',
  };

  const legacyWorkspaceProps: InvestmentWorkspaceProps = {
    featureId: legacyFeatureMap[globalDeskTab],
    quotesMap: combinedQuotesMap,
    loadingQuotes,
    onRefreshQuotes: monochromeProps.onRefreshQuotes,
    onOpenAsset: handleOpenAsset,
    onNavigateFeature: (_cat: InvestmentCategoryId, featId: string, fId?: string) => {
      if (fId) setFocusedAssetId(fId);
      if (featId.startsWith('us-')) setGlobalDeskTab('us');
      else if (featId.startsWith('cr-')) setGlobalDeskTab('crypto');
      else if (featId.startsWith('fx-')) setGlobalDeskTab('forex');
      else if (featId.startsWith('met-')) setGlobalDeskTab('metals');
      else if (featId.startsWith('mf-')) setGlobalDeskTab('mf');
    },
    focusedAssetId,
    setFocusedAssetId,
    watchlists,
    isWatchlisted,
    onQuickToggleWatchlist: handleQuickToggleWatchlist,
    onCreateWatchlist: monochromeProps.onCreateWatchlist,
    onRenameWatchlist: monochromeProps.onRenameWatchlist,
    onDeleteWatchlist: monochromeProps.onDeleteWatchlist,
    onUpdateWatchlistAssets: monochromeProps.onUpdateWatchlistAssets,
    recentlyViewed,
    onClearRecentlyViewed: monochromeProps.onClearRecentlyViewed,
    alertRules,
    alertEvents,
    onSaveAlertRule: monochromeProps.onSaveAlertRule,
    onToggleAlertRule: monochromeProps.onToggleAlertRule,
    onDeleteAlertRule: monochromeProps.onDeleteAlertRule,
    onEvaluateAlerts: monochromeProps.onEvaluateAlerts,
    compareAssetIds,
    onToggleCompare: handleToggleCompare,
    savedScreeners,
    onSaveScreener: monochromeProps.onSaveScreener,
    onDeleteScreener: monochromeProps.onDeleteScreener,
    savedComparisons,
    onSaveComparison: monochromeProps.onSaveComparison,
    researchNotes,
    onSaveResearchNote: monochromeProps.onSaveResearchNote,
    onDeleteResearchNote: monochromeProps.onDeleteResearchNote,
    savedScenarios,
    onSaveCalculatorScenario: monochromeProps.onSaveCalculatorScenario,
    onDeleteCalculatorScenario: monochromeProps.onDeleteCalculatorScenario,
    onOpenHowTo: () => setShowHowTo(true),
  };

  const renderActiveModule = () => {
    if (activeModuleId === 'mod-overview') {
      return <MonochromeOverviewModule {...monochromeProps} />;
    }
    if (
      [
        'mod-discover-stocks',
        'mod-company-research',
        'mod-compare-stocks',
        'mod-ai-screener',
        'mod-peer-benchmarking',
        'mod-research-reports',
      ].includes(activeModuleId)
    ) {
      return <MonochromeResearchModules {...monochromeProps} />;
    }
    if (
      [
        'mod-my-portfolio',
        'mod-watchlist-alerts',
        'mod-dividend-center',
        'mod-risk-center',
        'mod-investment-journal',
        'mod-thesis-tracker',
      ].includes(activeModuleId)
    ) {
      return <MonochromePortfolioModules {...monochromeProps} />;
    }
    if (
      [
        'mod-ai-advisor',
        'mod-investment-strategies',
        'mod-market-intelligence',
        'mod-insider-tracker',
        'mod-fair-value-alerts',
      ].includes(activeModuleId)
    ) {
      return <MonochromeIntelligenceModules {...monochromeProps} />;
    }
    if (
      [
        'mod-sip-investment',
        'mod-sip-simulator',
        'mod-goal-planner',
        'mod-what-if',
        'mod-portfolio-doctor',
        'mod-investor-academy',
      ].includes(activeModuleId)
    ) {
      return <MonochromeToolsAndAcademyModules {...monochromeProps} />;
    }

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--inv-border)]">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[var(--inv-text)]">
              Global Markets &amp; Multi-Asset Desk
            </h2>
            <p className="text-xs text-[var(--inv-text-secondary)]">
              US Equities &amp; ETFs, 24/7 Live Crypto, Forex, Metals &amp; Commodities, and AMFI Mutual Funds.
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5 p-1 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]">
            {(
              [
                ['us', 'US Stocks & ETFs'],
                ['crypto', 'Crypto (Live)'],
                ['forex', 'Forex'],
                ['metals', 'Metals'],
                ['mf', 'Mutual Funds'],
                ['rankings', 'Cross-Asset Screener'],
              ] as const
            ).map(([tabId, label]) => (
              <button
                key={tabId}
                type="button"
                onClick={() => setGlobalDeskTab(tabId)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                  globalDeskTab === tabId
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {globalDeskTab === 'forex' ? (
          <ForexWorkspace {...legacyWorkspaceProps} />
        ) : globalDeskTab === 'rankings' ? (
          <ScreenersRankingsWorkspace {...legacyWorkspaceProps} />
        ) : (
          <MarketsExplorerWorkspace {...legacyWorkspaceProps} />
        )}
      </div>
    );
  };

  const displayName =
    profile?.fullName?.trim() ||
    user?.displayName?.trim() ||
    user?.email?.split('@')[0] ||
    'Trader';

  const activeModuleMeta = MODULE_BY_ID.get(activeModuleId);

  const handleQuickAction = (action: 'buy' | 'sell' | 'send' | 'receive') => {
    if (action === 'buy' || action === 'sell') {
      setTxModalState({ open: true, type: action === 'buy' ? 'BUY' : 'SELL' });
    } else {
      setCustodyModalMode(action);
    }
  };

  return (
    <div className="tv-inv-fintech min-h-full p-2 sm:p-4 lg:p-6 inv-bottom-nav-clearance">
      <InvestmentAmbientGlow />
      <div className="relative z-10 max-w-[1440px] mx-auto space-y-5 min-w-0">
        {viewMode === 'module' ? (
          /* Deep Module Workspace */
          <section className="space-y-5 min-w-0">
            <div className="pl-12 lg:pl-0 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <InvestmentGlassBackButton
                  onClick={handleBackFromModule}
                  label="Back"
                  ariaLabel="Back from module workspace"
                />
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] truncate">
                    {activeModuleMeta
                      ? activeModuleMeta.title
                      : 'Global Markets & Multi-Asset Desk'}
                  </h1>
                </div>
              </div>

              <select
                aria-label="Switch Investment Workspace"
                value={activeModuleId}
                onChange={(e) => handleSelectModule(e.target.value as InvestmentModuleId)}
                className="w-full sm:w-60 px-3 min-h-[38px] rounded-xl border border-[var(--inv-border)] bg-[var(--inv-panel)] text-xs font-semibold text-[var(--inv-text)]"
              >
                {MODULE_GROUPS_FOR_SWITCHER.map((grp) => (
                  <optgroup key={grp.title} label={grp.title}>
                    {grp.moduleIds.map((id) => {
                      const m = MODULE_BY_ID.get(id);
                      return m ? (
                        <option key={id} value={id}>
                          {m.title}
                        </option>
                      ) : null;
                    })}
                  </optgroup>
                ))}
                <optgroup label="Global Markets">
                  <option value="mod-global-markets">Global Markets Desk</option>
                </optgroup>
              </select>
            </div>

            {renderActiveModule()}
          </section>
        ) : activeTab === 'home' ? (
          /* TAB 1: Wallet Home */
          <InvestmentWalletHome
            avatarUrl={profile?.avatarUrl}
            displayName={displayName}
            portfolioName={activePortfolioName}
            portfolioCurrency={activePortfolioCurrency}
            demoMode={demoMode}
            portfolioAnalytics={portfolioAnalytics}
            transactions={effectiveTransactions}
            historyPoints={portfolioHistory.points}
            loadingHistory={loadingHistory}
            historyRange={historyRange}
            onSelectHistoryRange={setHistoryRange}
            assetSparklines={barsByAssetId}
            quotesMap={combinedQuotesMap}
            lastUpdatedAt={streamMeta.lastSuccessfulUpdateAt}
            alertEvents={alertEvents}
            recentlyViewed={recentlyViewed}
            onOpenAsset={handleOpenAsset}
            onOpenAiAdvisor={() => setShowAiDrawer(true)}
            onQuickAction={handleQuickAction}
            onSelectTab={handleSelectWalletTab}
            onOpenWatchlistAlertsModule={() => handleSelectModule('mod-watchlist-alerts')}
          />
        ) : activeTab === 'explore' ? (
          /* TAB 2: Explore */
          <InvestmentExploreView
            quotesMap={combinedQuotesMap}
            onOpenAsset={handleOpenAsset}
            onSelectModule={(modId, extra) => handleSelectModule(modId, extra)}
          />
        ) : activeTab === 'portfolio' ? (
          /* TAB 3: Portfolio */
          <div className="space-y-5">
            <div className="pl-12 lg:pl-0 flex flex-wrap items-center justify-between gap-2.5">
              <div>
                <h1 className="text-lg sm:text-xl font-extrabold text-[var(--inv-text)] tracking-tight">
                  Portfolio &amp; Holdings
                </h1>
                <p className="text-xs text-[var(--inv-text-secondary)]">
                  FIFO cost basis, realized/unrealized P&amp;L, and multi-portfolio analytics.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'mod-dividend-center' as const, label: 'Dividends', icon: PieChart },
                  { id: 'mod-risk-center' as const, label: 'Risk Center', icon: ShieldAlert },
                  { id: 'mod-investment-journal' as const, label: 'Journal', icon: NotebookPen },
                  { id: 'mod-thesis-tracker' as const, label: 'Theses', icon: Target },
                  { id: 'mod-sip-investment' as const, label: 'SIP Tracker', icon: Wallet },
                  { id: 'mod-portfolio-doctor' as const, label: 'Doctor', icon: Stethoscope },
                ].map((tool) => {
                  const Icon = tool.icon;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      onClick={() => handleSelectModule(tool.id)}
                      className="inv-btn-secondary inline-flex items-center gap-1.5 px-2.5 min-h-[34px] rounded-xl text-[11px] font-semibold cursor-pointer"
                    >
                      <Icon className="w-3.5 h-3.5 text-[var(--accent)]" />
                      {tool.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <MonochromePortfolioModules {...monochromeProps} />
          </div>
        ) : activeTab === 'watchlist' ? (
          /* TAB 4: Watchlist */
          <InvestmentWatchlistView
            watchlists={watchlists}
            alertRules={alertRules}
            alertEvents={alertEvents}
            recentlyViewed={recentlyViewed}
            quotesMap={combinedQuotesMap}
            onOpenAsset={handleOpenAsset}
            onCreateWatchlist={monochromeProps.onCreateWatchlist}
            onUpdateWatchlistAssets={monochromeProps.onUpdateWatchlistAssets}
            onToggleAlertRule={monochromeProps.onToggleAlertRule}
            onDeleteAlertRule={monochromeProps.onDeleteAlertRule}
            onEvaluateAlerts={monochromeProps.onEvaluateAlerts}
            onClearRecentlyViewed={monochromeProps.onClearRecentlyViewed}
            onSelectModule={(modId) => handleSelectModule(modId)}
          />
        ) : (
          /* TAB 5: Profile */
          <InvestmentProfileView
            avatarUrl={profile?.avatarUrl}
            displayName={displayName}
            email={user?.email}
            tradingStyle={profile?.tradingStyle}
            portfolios={portfolios}
            activePortfolioId={activePortfolioId}
            onSelectPortfolio={setActivePortfolioId}
            demoMode={demoMode}
            onToggleDemoMode={() => setDemoMode((v) => !v)}
            portfolioAnalytics={portfolioAnalytics}
            portfolioCurrency={activePortfolioCurrency}
            marketSessions={marketSessions}
            lastUpdatedAt={streamMeta.lastSuccessfulUpdateAt}
            loadingQuotes={loadingQuotes}
            onSyncQuotes={() => fetchBatchQuotes({ assetClass: 'all' })}
            onOpenProviders={() => setShowProviders(true)}
            onOpenHowTo={() => setShowHowTo(true)}
            onOpenAiAdvisor={() => setShowAiDrawer(true)}
            onSelectModule={(modId) => handleSelectModule(modId)}
          />
        )}
      </div>

      {/* Investment-Only Bottom Navigation Dock */}
      <InvestmentBottomNav
        activeTab={activeTab}
        onSelectTab={handleSelectWalletTab}
        alertCount={alertEvents.length}
      />

      {/* Genuine Buy / Sell Portfolio Transaction Modal */}
      <PortfolioTransactionModal
        open={txModalState.open}
        initialType={txModalState.type}
        initialAssetId={txModalState.assetId}
        portfolioId={activePortfolioObj?.id || 'port-core'}
        portfolioName={activePortfolioName}
        holdings={portfolioAnalytics.holdings}
        quotesMap={combinedQuotesMap}
        onSaveTransaction={async (txData) => {
          const item: InvestmentTransaction = {
            ...txData,
            id: `tx-${Date.now()}`,
            userId: uid || 'guest',
            createdAt: Date.now(),
          };
          await handleSaveTransaction(item);
        }}
        onClose={() => setTxModalState((s) => ({ ...s, open: false }))}
      />

      {/* Honest Send / Receive Custody Notice Modal */}
      <CustodyTransferNoticeModal
        mode={custodyModalMode}
        onClose={() => setCustodyModalMode(null)}
        onRecordBuyInstead={() => setTxModalState({ open: true, type: 'BUY' })}
        onOpenProviders={() => setShowProviders(true)}
      />

      {/* Persisted AI Investment Advisor Drawer/Modal */}
      {showAiDrawer && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="AI Investment Advisor"
        >
          <div className="w-full max-w-4xl">
            <InvestmentAiAdvisorView
              uid={uid}
              portfolioAnalytics={portfolioAnalytics}
              demoMode={demoMode}
              initialFocusAssetId={focusedAssetId}
              sessions={aiChatSessions}
              onSaveSession={async (session) => {
                if (uid) await saveAiChatSession(uid, session);
                else {
                  setAiChatSessions((prev) => [
                    session,
                    ...prev.filter((s) => s.id !== session.id),
                  ]);
                }
              }}
              onDeleteSession={async (chatId) => {
                if (uid) await deleteAiChatSession(uid, chatId);
                else setAiChatSessions((prev) => prev.filter((s) => s.id !== chatId));
              }}
              variant="modal"
              onClose={() => setShowAiDrawer(false)}
            />
          </div>
        </div>
      )}

      {showHowTo && <HowToUseDrawer onClose={() => setShowHowTo(false)} />}
      {showProviders && <ProviderSettingsPanel onClose={() => setShowProviders(false)} />}
    </div>
  );
}
