import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Calculator,
  ChevronRight,
  Coins,
  Compass,
  FileText,
  FlaskConical,
  Globe2,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LineChart,
  NotebookPen,
  PieChart,
  Radar,
  RefreshCw,
  Scale,
  SearchCode,
  Server,
  ShieldAlert,
  Sparkles,
  Star,
  Stethoscope,
  Target,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { MODULE_BY_ID } from '@/config/investmentModulesConfig';
import { marketDataService } from '@/services/marketDataProvider';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import { useLiveQuote, useLiveQuoteStream } from '@/investment/hooks/useLiveQuoteStream';
import { computePortfolioFifo } from '@/lib/investmentCalculators';
import { formatAssetPrice, formatRelativeAge } from '@/lib/investmentFormat';
import {
  clearRecentlyViewed,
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
  InvestmentAcademyProgress,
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
import { InvestmentGlobalSearch } from '@/components/investment/InvestmentGlobalSearch';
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

const MODULE_ICON_MAP: Record<InvestmentModuleId, React.ComponentType<{ className?: string }>> = {
  'mod-overview': LayoutDashboard,
  'mod-discover-stocks': Compass,
  'mod-company-research': SearchCode,
  'mod-compare-stocks': Scale,
  'mod-ai-screener': Sparkles,
  'mod-peer-benchmarking': BarChart3,
  'mod-research-reports': FileText,
  'mod-my-portfolio': Briefcase,
  'mod-watchlist-alerts': Star,
  'mod-dividend-center': PieChart,
  'mod-risk-center': ShieldAlert,
  'mod-investment-journal': NotebookPen,
  'mod-thesis-tracker': Target,
  'mod-ai-advisor': Bot,
  'mod-investment-strategies': TrendingUp,
  'mod-market-intelligence': Activity,
  'mod-insider-tracker': UserCheck,
  'mod-fair-value-alerts': Radar,
  'mod-sip-investment': Wallet,
  'mod-sip-simulator': Calculator,
  'mod-goal-planner': Target,
  'mod-what-if': FlaskConical,
  'mod-portfolio-doctor': Stethoscope,
  'mod-investor-academy': GraduationCap,
  'mod-global-markets': Globe2,
};

const MODULE_COLOR_TONE: Record<InvestmentModuleId, string> = {
  'mod-overview': 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
  'mod-discover-stocks': 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
  'mod-company-research': 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
  'mod-compare-stocks': 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
  'mod-ai-screener': 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
  'mod-peer-benchmarking': 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
  'mod-research-reports': 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
  'mod-my-portfolio': 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  'mod-watchlist-alerts': 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
  'mod-dividend-center': 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  'mod-risk-center': 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
  'mod-investment-journal': 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
  'mod-thesis-tracker': 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
  'mod-ai-advisor': 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
  'mod-investment-strategies': 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
  'mod-market-intelligence': 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
  'mod-insider-tracker': 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
  'mod-fair-value-alerts': 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
  'mod-sip-investment': 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  'mod-sip-simulator': 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
  'mod-goal-planner': 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
  'mod-what-if': 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
  'mod-portfolio-doctor': 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
  'mod-investor-academy': 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
  'mod-global-markets': 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
};

const DIRECTORY_SECTIONS: {
  title: string;
  moduleIds: InvestmentModuleId[];
}[] = [
  {
    title: 'MARKET INTELLIGENCE & OVERVIEW',
    moduleIds: ['mod-overview', 'mod-market-intelligence', 'mod-insider-tracker', 'mod-fair-value-alerts'],
  },
  {
    title: 'EQUITY RESEARCH & SCREENING',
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
    title: 'PORTFOLIO, RISK & DECISION LOG',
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
    title: 'AI ADVISOR, TOOLS & ACADEMY',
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

const GLOBAL_DESK_CARDS: {
  tabId: GlobalDeskTab;
  title: string;
  subtitle: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}[] = [
  {
    tabId: 'us',
    title: 'US Stocks & ETFs',
    subtitle: 'NASDAQ & NYSE equities, sector SPDRs, and benchmark index ETFs.',
    badge: 'USD',
    icon: Globe2,
    tone: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
  },
  {
    tabId: 'crypto',
    title: 'Crypto (24/7 Live Stream)',
    subtitle: 'Real-time Binance Spot WebSocket ticks across major digital assets.',
    badge: '24/7 LIVE',
    icon: Activity,
    tone: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
  },
  {
    tabId: 'forex',
    title: 'Forex & Currency Strength',
    subtitle: 'Major & INR spot pairs, cross-rate converter, and currency heatmap.',
    badge: 'FX',
    icon: LineChart,
    tone: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
  },
  {
    tabId: 'metals',
    title: 'Metals & Commodities',
    subtitle: 'Gold, Silver, Crude Oil, Copper, and volatility comparison.',
    badge: 'COMMODITY',
    icon: Coins,
    tone: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
  },
  {
    tabId: 'mf',
    title: 'Mutual Funds (AMFI NAV)',
    subtitle: 'Official AMFI EOD NAVs, 5Y category rankings, and Direct vs Regular view.',
    badge: 'AMFI EOD',
    icon: PieChart,
    tone: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
  },
  {
    tabId: 'rankings',
    title: 'Cross-Asset Screener',
    subtitle: '5Y CAGR & drawdown leaderboard across Indian, US, Crypto & Funds.',
    badge: 'RANKINGS',
    icon: BarChart3,
    tone: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
  },
];

export default function InvestmentCenter() {
  const { user } = useAuth();
  const uid = user?.uid;
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialModParam = searchParams.get('module') as InvestmentModuleId | null;
  const initialDeskParam = searchParams.get('desk') as GlobalDeskTab | null;

  // Settings-Style Navigation State: Hub Overview <-> Active Module Workspace
  const [viewMode, setViewMode] = useState<'hub' | 'module'>(() =>
    initialModParam ? 'module' : 'hub'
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

  // Modals / Popovers
  const [showHowTo, setShowHowTo] = useState(false);
  const [showProviders, setShowProviders] = useState(false);
  const [showAlertPopover, setShowAlertPopover] = useState(false);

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

  // Sync URL query params -> viewMode / activeModuleId
  useEffect(() => {
    const m = searchParams.get('module') as InvestmentModuleId | null;
    const d = searchParams.get('desk') as GlobalDeskTab | null;
    if (m && (MODULE_BY_ID.has(m) || m === 'mod-global-markets')) {
      setActiveModuleId(m);
      setViewMode('module');
      if (m === 'mod-global-markets' && d) {
        setGlobalDeskTab(d);
      }
    } else if (!m) {
      setViewMode('hub');
    }
  }, [searchParams]);

  // Handle route state from InvestmentAssetDetail ("Compare" button)
  useEffect(() => {
    const st = location.state as { compareAssetId?: string } | null;
    if (st?.compareAssetId) {
      setCompareAssetIds((prev) =>
        prev.includes(st.compareAssetId!) ? prev : [...prev.slice(-4), st.compareAssetId!]
      );
      setActiveModuleId('mod-compare-stocks');
      setViewMode('module');
      setSearchParams({ module: 'mod-compare-stocks' }, { replace: true });
    }
  }, [location.state, setSearchParams]);

  // Real-time WebSocket stream for 24/7 crypto + benchmarks, FX, metals, watchlists & holdings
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
            name: 'Core Long-Term Portfolio',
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

  // Load initial cross-market snapshot + visibility-aware active-market REST fallback sync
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
      const nextParams: Record<string, string> = { module: moduleId };
      if (moduleId === 'mod-global-markets' && (opts?.desk || globalDeskTab)) {
        nextParams.desk = opts?.desk || globalDeskTab;
      }
      setSearchParams(nextParams);
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [globalDeskTab, setSearchParams]
  );

  const handleBackToHub = useCallback(() => {
    setViewMode('hub');
    setSearchParams({});
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [setSearchParams]);

  // Open Dedicated Security Tearsheet Page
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

  // Merge live WS ticks + snapshot quotes (including dynamic NSE/BSE) for single source of truth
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

  // Unified Props for all 24 Modules
  const monochromeProps: MonochromeWorkspaceProps = {
    uid,
    activeModuleId,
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
    onSaveTransaction: async (item) => {
      if (uid) await saveInvestmentTransaction(uid, item);
      else setTransactions((p) => [item, ...p]);
    },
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
  };

  // Adapter props so Multi-Asset Global Markets explorers work cleanly inside mod-global-markets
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

    // Multi-Asset Global Markets Desk
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--inv-border)]">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[var(--inv-text)]">
              Global Markets &amp; Multi-Asset Desk
            </h2>
            <p className="text-xs text-[var(--inv-text-secondary)]">
              US Equities &amp; ETFs, 24/7 Live Cryptocurrency Streams, Institutional Forex, Metals, and AMFI Mutual Funds.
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
                    ? 'bg-[var(--inv-primary)] text-white shadow-xs'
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

  const activeModuleMeta = MODULE_BY_ID.get(activeModuleId);
  const pulseAssets = ['idx-nifty50', 'idx-sensex', 'cr-btc', 'fx-usdinr'];

  const primaryFeatureCards: {
    moduleId: InvestmentModuleId;
    title: string;
    subtitle: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
    iconBoxClass: string;
    badgeClass: string;
  }[] = [
    {
      moduleId: 'mod-discover-stocks',
      title: 'Discover Stocks',
      subtitle: 'Filter Nifty 50/100/500 leaders & 8,100+ NSE/BSE stocks by P/E, ROE, Debt & Yield.',
      badge: '8,100+ NSE/BSE',
      icon: Compass,
      iconBoxClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
      badgeClass: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25',
    },
    {
      moduleId: 'mod-company-research',
      title: 'Company Research',
      subtitle: 'Full equity tearsheet with candlesticks, technicals, P&L filings & shareholding.',
      badge: 'OHLCV & FILINGS',
      icon: SearchCode,
      iconBoxClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
      badgeClass: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/25',
    },
    {
      moduleId: 'mod-compare-stocks',
      title: 'Compare Stocks',
      subtitle: 'Base-100 normalized return overlay and ratio comparison across up to 5 assets.',
      badge: `${compareAssetIds.length} SELECTED`,
      icon: Scale,
      iconBoxClass: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
      badgeClass: 'bg-teal-500/10 text-teal-700 dark:text-teal-300 border-teal-500/25',
    },
    {
      moduleId: 'mod-my-portfolio',
      title: 'My Portfolio',
      subtitle: 'Multi-portfolio FIFO cost ledger, realized/unrealized P&L & Actual/365 XIRR.',
      badge:
        portfolioAnalytics.holdings.length > 0
          ? `${portfolioAnalytics.holdings.length} HOLDINGS`
          : 'FIFO & XIRR',
      icon: Briefcase,
      iconBoxClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      badgeClass: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    },
    {
      moduleId: 'mod-watchlist-alerts',
      title: 'Watchlist & Alerts',
      subtitle: 'Track favourite equities, crypto & mutual funds with automated threshold alerts.',
      badge: `${alertRules.filter((r) => r.active).length} ACTIVE RULES`,
      icon: Star,
      iconBoxClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
      badgeClass: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
    },
    {
      moduleId: 'mod-ai-advisor',
      title: 'AI Investment Advisor',
      subtitle: 'Quantitative research assistant grounded in live quotes, ratios & your ledger.',
      badge: 'GEMINI AI',
      icon: Bot,
      iconBoxClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
      badgeClass: 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
    },
  ];

  return (
    <div className="tv-inv-fintech min-h-full p-2 sm:p-4 lg:p-6">
      <div className="max-w-[1440px] mx-auto space-y-6 min-w-0">
        {/* Clean Non-Sticky Header Bar (Single Global Navigation Only) */}
        <header className="pb-4 border-b border-[var(--inv-border)] space-y-3.5">
          <div className="flex flex-col xl:flex-row xl:items-center gap-3">
            <div className="flex items-center gap-3 min-w-0 shrink-0">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <TrendingUp className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg sm:text-xl font-extrabold text-[var(--inv-text)] tracking-tight truncate">
                    Investment Intelligence Center
                  </h1>
                  <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-500/12 text-blue-700 dark:text-blue-300 border border-blue-500/25">
                    24 MODULES
                  </span>
                </div>
                <p className="text-xs text-[var(--inv-text-secondary)] truncate hidden sm:block">
                  {viewMode === 'module'
                    ? activeModuleMeta
                      ? `${activeModuleMeta.number}. ${activeModuleMeta.title} — ${activeModuleMeta.subtitle}`
                      : 'Global Markets & Multi-Asset Desk'
                    : 'Equities, ETFs, Crypto, Mutual Funds, FIFO Portfolio Ledger & AI Research Terminal'}
                </p>
              </div>
            </div>

            {/* Universal Search */}
            <div className="flex-1 min-w-0">
              <InvestmentGlobalSearch />
            </div>

            {/* Clean Utility Controls (No standalone WS LIVE control panel) */}
            <div className="flex flex-wrap items-center gap-2 shrink-0 relative">
              <button
                type="button"
                onClick={() => fetchBatchQuotes({ assetClass: 'all' })}
                disabled={loadingQuotes}
                className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[var(--inv-primary)] ${loadingQuotes ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">{loadingQuotes ? 'Syncing...' : 'Sync Quotes'}</span>
              </button>

              {/* Notification Bell */}
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowAlertPopover((v) => !v)}
                  className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  aria-label="Investment notifications"
                >
                  <Bell className="w-3.5 h-3.5 text-amber-500" />
                  <span className="font-mono">{alertEvents.length}</span>
                </button>
                {showAlertPopover && (
                  <div className="absolute right-0 mt-2 w-80 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)] shadow-2xl p-3.5 z-50 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-[var(--inv-text)] border-b border-[var(--inv-border)] pb-2">
                      <span>Triggered Alert Events</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAlertPopover(false);
                          handleSelectModule('mod-watchlist-alerts');
                        }}
                        className="font-mono text-[11px] text-[var(--inv-primary)] hover:underline cursor-pointer"
                      >
                        Manage Rules →
                      </button>
                    </div>
                    {alertEvents.length === 0 ? (
                      <div className="text-xs text-[var(--inv-text-muted)] py-4 text-center">
                        No triggered alerts logged yet.
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {alertEvents.slice(0, 8).map((ev) => (
                          <div
                            key={ev.id}
                            className="p-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-[11px]"
                          >
                            <div className="font-semibold text-[var(--inv-text)]">{ev.symbol}</div>
                            <div className="text-[var(--inv-text-secondary)]">{ev.message}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowProviders(true)}
                className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <Server className="w-3.5 h-3.5 text-teal-500" />
                <span className="hidden md:inline">Feeds</span>
              </button>

              <button
                type="button"
                onClick={() => setShowHowTo(true)}
                className="inv-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Guide</span>
              </button>
            </div>
          </div>

          {/* Exchange Session Hours & Stream Connection Strip */}
          {(marketSessions.length > 0 || streamMeta.connectionState) && (
            <div className="flex items-center justify-between gap-x-5 gap-y-1.5 flex-wrap text-[11px] font-mono text-[var(--inv-text-muted)]">
              <div className="flex items-center gap-x-5 gap-y-1.5 flex-wrap">
                {marketSessions.map((s) => (
                  <div
                    key={s.marketId}
                    className="inline-flex items-center gap-1.5"
                    title={`${s.exchange} · ${s.nextTransition}`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        s.state === 'open'
                          ? 'bg-emerald-500'
                          : s.state === 'pre_market' || s.state === 'after_hours'
                            ? 'bg-amber-500'
                            : 'bg-slate-400 dark:bg-slate-600'
                      }`}
                    />
                    <span className="font-semibold text-[var(--inv-text-secondary)]">{s.label}:</span>
                    <span>{s.statusText}</span>
                  </div>
                ))}
              </div>

              {/* Compact Stream Connection Status Indicator */}
              {(() => {
                const isConnected = streamMeta.connectionState === 'connected';
                const isReconnecting =
                  streamMeta.connectionState === 'connecting' ||
                  streamMeta.connectionState === 'reconnecting';
                const hasUpdates = streamMeta.lastSuccessfulUpdateAt !== null;

                let dotClass = 'bg-rose-500';
                let label = 'Unavailable';
                let textClass = 'text-rose-600 dark:text-rose-400';

                if (isConnected && streamMeta.activeLiveCount > 0) {
                  dotClass = 'bg-emerald-500 animate-pulse';
                  label = 'Connected';
                  textClass = 'text-emerald-600 dark:text-emerald-400';
                } else if (isConnected) {
                  dotClass = 'bg-amber-500';
                  label = 'Delayed Feed';
                  textClass = 'text-amber-600 dark:text-amber-400';
                } else if (isReconnecting) {
                  dotClass = 'bg-amber-500 animate-pulse';
                  label = 'Reconnecting';
                  textClass = 'text-amber-600 dark:text-amber-400';
                } else if (hasUpdates) {
                  dotClass = 'bg-orange-500';
                  label = 'Stale';
                  textClass = 'text-orange-600 dark:text-orange-400';
                }

                const formattedTime = streamMeta.lastSuccessfulUpdateAt
                  ? new Date(streamMeta.lastSuccessfulUpdateAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })
                  : null;

                return (
                  <div className="inline-flex items-center gap-2 ml-auto">
                    <span
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-[var(--inv-border)] bg-[var(--inv-elevated)]"
                      title={
                        streamMeta.activeLiveCount > 0
                          ? `WebSocket stream active (${streamMeta.activeLiveCount} real-time assets)`
                          : 'WebSocket hub connected; non-crypto quotes updated on exchange schedule'
                      }
                    >
                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />
                      <span className={`font-bold ${textClass}`}>{label}</span>
                      {formattedTime && (
                        <span className="text-[var(--inv-text-muted)]">· Updated {formattedTime}</span>
                      )}
                    </span>
                    {!isConnected && (
                      <button
                        type="button"
                        onClick={streamMeta.reconnect}
                        className="text-[10px] font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </header>

        {/* Main Workspace: Either Settings-Style Hub View OR Active Module View */}
        {viewMode === 'hub' ? (
          <div className="space-y-7">
            {/* Compact Market & Wealth Pulse Strip */}
            <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
              {pulseAssets.map((id) => {
                const a = CATALOG_BY_ID.get(id);
                if (!a) return null;
                return (
                  <PulseAssetCard
                    key={id}
                    asset={a}
                    fallbackQuote={combinedQuotesMap.get(id)}
                    onOpenAsset={handleOpenAsset}
                  />
                );
              })}

              {/* Portfolio Quick Summary Card */}
              <button
                type="button"
                onClick={() => handleSelectModule('mod-my-portfolio')}
                className="col-span-2 sm:col-span-1 financial-card p-3.5 text-left cursor-pointer space-y-1 group border-emerald-500/30"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 truncate">
                    MY PORTFOLIO
                  </span>
                  <Briefcase className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                </div>
                <div className="metric-value text-base font-extrabold text-[var(--inv-text)] truncate">
                  {portfolioAnalytics.holdings.length > 0
                    ? `₹${portfolioAnalytics.totalCurrentValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
                    : '₹0'}
                </div>
                <div
                  className={`text-xs font-mono font-bold ${
                    portfolioAnalytics.holdings.length === 0
                      ? 'text-[var(--inv-text-muted)]'
                      : portfolioAnalytics.totalUnrealizedPnlPct >= 0
                        ? 'text-[var(--inv-gain)]'
                        : 'text-[var(--inv-loss)]'
                  }`}
                >
                  {portfolioAnalytics.holdings.length > 0
                    ? `${portfolioAnalytics.totalUnrealizedPnlPct >= 0 ? '+' : ''}${portfolioAnalytics.totalUnrealizedPnlPct.toFixed(2)}% (${portfolioAnalytics.holdings.length} pos)`
                    : 'Open Portfolio Ledger →'}
                </div>
              </button>
            </section>

            {/* Primary 6 Feature Cards (Hero Hub Grid) */}
            <section className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
                    Core Investment Workspaces
                  </h2>
                  <p className="text-xs text-[var(--inv-text-secondary)]">
                    Launch stock discovery, company research, multi-asset comparisons, FIFO portfolios, alerts, or AI analysis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectModule('mod-overview')}
                  className="text-xs font-semibold text-[var(--inv-primary)] hover:underline cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  Executive Overview <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="investment-feature-grid">
                {primaryFeatureCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.moduleId}
                      type="button"
                      onClick={() => handleSelectModule(card.moduleId)}
                      className="investment-feature-card text-left cursor-pointer group flex flex-col justify-between gap-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div
                          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${card.iconBoxClass}`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span
                          className={`font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border ${card.badgeClass}`}
                        >
                          {card.badge}
                        </span>
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-bold text-[var(--inv-text)] group-hover:text-[var(--inv-primary)] transition-colors">
                            {card.title}
                          </h3>
                          <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] group-hover:translate-x-0.5 group-hover:text-[var(--inv-primary)] transition-all shrink-0" />
                        </div>
                        <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">
                          {card.subtitle}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Settings-Style Categorized Directory for All 24 Modules + Global Desks */}
            <section className="space-y-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
                    Complete Investment Directory
                  </h2>
                  <p className="text-xs text-[var(--inv-text-secondary)]">
                    Every quantitative screener, calculator, research journal, and global market desk organized cleanly in one place.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {DIRECTORY_SECTIONS.map((sec) => (
                  <div key={sec.title} className="space-y-2">
                    <div className="px-1 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--inv-text-muted)]">
                      {sec.title}
                    </div>
                    <div className="inv-directory-group">
                      {sec.moduleIds.map((modId) => {
                        const meta = MODULE_BY_ID.get(modId);
                        if (!meta) return null;
                        const Icon = MODULE_ICON_MAP[modId] || BookOpen;
                        const tone = MODULE_COLOR_TONE[modId] || 'bg-blue-500/12 text-blue-500 border-blue-500/25';

                        return (
                          <button
                            key={modId}
                            type="button"
                            onClick={() => handleSelectModule(modId)}
                            className="inv-directory-row group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${tone}`}
                              >
                                <Icon className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[10px] font-bold text-[var(--inv-text-muted)]">
                                    {meta.number}
                                  </span>
                                  <span className="text-sm font-bold text-[var(--inv-text)] group-hover:text-[var(--inv-primary)] transition-colors truncate">
                                    {meta.title}
                                  </span>
                                </div>
                                <p className="text-xs text-[var(--inv-text-secondary)] truncate">
                                  {meta.subtitle}
                                </p>
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] group-hover:text-[var(--inv-primary)] group-hover:translate-x-0.5 transition-all shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Global Markets & Multi-Asset Desk Directory */}
              <div className="space-y-2">
                <div className="px-1 text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--inv-text-muted)]">
                  GLOBAL MARKETS &amp; MULTI-ASSET DESK
                </div>
                <div className="inv-directory-group grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-px bg-[var(--inv-border)]">
                  {GLOBAL_DESK_CARDS.map((g) => {
                    const Icon = g.icon;
                    return (
                      <button
                        key={g.tabId}
                        type="button"
                        onClick={() =>
                          handleSelectModule('mod-global-markets', { desk: g.tabId })
                        }
                        className="inv-directory-row bg-[var(--inv-panel)] group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${g.tone}`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-bold text-[var(--inv-text)] group-hover:text-[var(--inv-primary)] transition-colors truncate">
                                {g.title}
                              </span>
                              <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded bg-[var(--inv-elevated)] border border-[var(--inv-border)] text-[var(--inv-text-secondary)]">
                                {g.badge}
                              </span>
                            </div>
                            <p className="text-xs text-[var(--inv-text-secondary)] truncate">
                              {g.subtitle}
                            </p>
                          </div>
                        </div>
                        <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] group-hover:text-[var(--inv-primary)] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          </div>
        ) : (
          /* Active Full-Width Module Workspace (Zero Second Sidebar) */
          <main className="w-full min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)]">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={handleBackToHub}
                  className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5 text-[var(--inv-primary)]" />
                  Investment Hub
                </button>
                <div className="h-5 w-px bg-[var(--inv-border)] hidden sm:block" />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--inv-text)] truncate">
                    {activeModuleMeta
                      ? `${activeModuleMeta.number}. ${activeModuleMeta.title}`
                      : 'Global Markets & Multi-Asset Desk'}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <select
                  aria-label="Switch Investment Module"
                  value={activeModuleId}
                  onChange={(e) => handleSelectModule(e.target.value as InvestmentModuleId)}
                  className="w-full sm:w-64 px-3 py-1.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-semibold text-[var(--inv-text)]"
                >
                  {DIRECTORY_SECTIONS.map((sec) => (
                    <optgroup key={sec.title} label={sec.title}>
                      {sec.moduleIds.map((id) => {
                        const m = MODULE_BY_ID.get(id);
                        return m ? (
                          <option key={id} value={id}>
                            {m.number}. {m.title}
                          </option>
                        ) : null;
                      })}
                    </optgroup>
                  ))}
                  <optgroup label="GLOBAL MARKETS">
                    <option value="mod-global-markets">GM. Global Markets &amp; Multi-Asset Desk</option>
                  </optgroup>
                </select>
              </div>
            </div>

            {renderActiveModule()}
          </main>
        )}

        {/* Institutional Non-Advisory Disclaimer Footer */}
        <footer className="p-4 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)] text-[11px] text-[var(--inv-text-secondary)] flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[var(--inv-primary)] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong className="text-[var(--inv-text)]">
              Institutional Research &amp; Regulatory Transparency Notice:
            </strong>{' '}
            TradeVault Investment Intelligence Center combines 24/7 WebSocket cryptocurrency streams,
            delayed NSE/BSE/US exchange quotes, official AMFI End-of-Day mutual fund NAVs, and
            user-recorded Firestore ledgers strictly for informational analysis and quantitative
            education. TradeVault does <strong>not</strong> execute orders, guarantee projections, or
            provide SEBI/SEC registered investment advice.
          </p>
        </footer>
      </div>

      {showHowTo && <HowToUseDrawer onClose={() => setShowHowTo(false)} />}
      {showProviders && <ProviderSettingsPanel onClose={() => setShowProviders(false)} />}
    </div>
  );
}

const PulseAssetCard: React.FC<{
  asset: AssetMetadata;
  fallbackQuote?: MarketQuote;
  onOpenAsset: (a: AssetMetadata, q?: MarketQuote) => void;
}> = ({ asset, fallbackQuote, onOpenAsset }) => {
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(asset.id, fallbackQuote);
  const q = liveQuote || fallbackQuote;
  const pct = q?.changePercent ?? null;
  const pos = (pct ?? 0) >= 0;
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';
  const statusTag =
    q?.dataStatus === 'live'
      ? 'LIVE'
      : q?.dataStatus === 'eod'
        ? 'EOD'
        : q?.dataStatus === 'stale'
          ? 'STALE'
          : 'DELAYED';

  return (
    <button
      type="button"
      onClick={() => onOpenAsset(asset, q)}
      className="financial-card p-3.5 text-left cursor-pointer space-y-1 group"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--inv-text-muted)] truncate">
          {asset.symbol}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <span
            className={`text-[9px] font-mono font-bold ${
              q?.dataStatus === 'live'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-[var(--inv-text-muted)]'
            }`}
          >
            {statusTag}
          </span>
          <ArrowUpRight className="w-3.5 h-3.5 text-[var(--inv-text-muted)] group-hover:text-[var(--inv-primary)] transition-colors" />
        </div>
      </div>
      <div
        key={tickSeq}
        className={`metric-value text-base font-extrabold text-[var(--inv-text)] truncate rounded ${flashClass}`}
      >
        {formatAssetPrice(q?.price ?? null, q?.currency || asset.currency, asset.assetClass)}
      </div>
      <div className="flex items-center justify-between gap-1">
        <span
          className={`text-xs font-mono font-bold ${
            pct === null
              ? 'text-[var(--inv-text-muted)]'
              : pos
                ? 'text-[var(--inv-gain)]'
                : 'text-[var(--inv-loss)]'
          }`}
        >
          {pct === null ? 'Unavailable' : `${pos ? '+' : ''}${pct.toFixed(2)}%`}
        </span>
        {q?.timestamp && (
          <span className="text-[9px] font-mono text-[var(--inv-text-muted)] truncate">
            {formatRelativeAge(q.timestamp)}
          </span>
        )}
      </div>
    </button>
  );
};
