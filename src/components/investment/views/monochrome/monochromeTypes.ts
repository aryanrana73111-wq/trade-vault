import {
  AssetMetadata,
  InvestmentAcademyProgress,
  InvestmentAiChatSession,
  InvestmentAlertEvent,
  InvestmentAlertRule,
  InvestmentCalculatorScenario,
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
import { PortfolioAnalyticsComputed } from '@/lib/investmentCalculators';

export interface CuratedIndianEquityRow {
  assetId: string;
  symbol: string;
  name: string;
  exchange: string;
  sector: string;
  industry: string;
  marketCapTier: 'Large Cap' | 'Mid Cap' | 'Small Cap';
  indices: ('NIFTY 50' | 'NIFTY NEXT 50' | 'NIFTY 100' | 'NIFTY 200' | 'NIFTY 500')[];
  currency: string;
  peRatio: number | null;
  pbRatio: number | null;
  roe: number | null;
  roce: number | null;
  debtToEquity: number | null;
  dividendYield: number | null;
  quote: MarketQuote | null;
}

export interface MonochromeWorkspaceProps {
  uid?: string;
  activeModuleId: InvestmentModuleId;
  onSelectModule: (moduleId: InvestmentModuleId, opts?: { focusAssetId?: string }) => void;
  quotesMap: Map<string, MarketQuote>;
  loadingQuotes: boolean;
  onRefreshQuotes: (ids?: string[]) => void;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  focusedAssetId: string;
  setFocusedAssetId: (assetId: string) => void;
  marketSessions: MarketSessionInfo[];

  // Portfolio & Transactions
  portfolios: InvestmentPortfolio[];
  activePortfolioId: string;
  setActivePortfolioId: (id: string) => void;
  transactions: InvestmentTransaction[];
  portfolioAnalytics: PortfolioAnalyticsComputed;
  demoMode: boolean;
  setDemoMode: (val: boolean) => void;
  onSavePortfolio: (item: InvestmentPortfolio) => Promise<void>;
  onDeletePortfolio: (id: string) => Promise<void>;
  onSaveTransaction: (item: InvestmentTransaction) => Promise<void>;
  onDeleteTransaction: (id: string) => Promise<void>;

  // Watchlists & Alerts
  watchlists: InvestmentWatchlist[];
  isWatchlisted: (assetId: string) => boolean;
  onQuickToggleWatchlist: (assetId: string) => void;
  onCreateWatchlist: (name: string) => Promise<void>;
  onRenameWatchlist: (id: string, name: string) => Promise<void>;
  onDeleteWatchlist: (id: string) => Promise<void>;
  onUpdateWatchlistAssets: (id: string, assetIds: string[]) => Promise<void>;
  alertRules: InvestmentAlertRule[];
  alertEvents: InvestmentAlertEvent[];
  onSaveAlertRule: (
    rule: Omit<InvestmentAlertRule, 'id' | 'userId' | 'createdAt' | 'lastEvaluatedAt' | 'triggeredCount'>
  ) => Promise<void>;
  onToggleAlertRule: (id: string, active: boolean) => Promise<void>;
  onDeleteAlertRule: (id: string) => Promise<void>;
  onEvaluateAlerts: () => Promise<number>;

  // Recently Viewed & Compare
  recentlyViewed: InvestmentRecentlyViewed[];
  onClearRecentlyViewed: () => Promise<void>;
  compareAssetIds: string[];
  onToggleCompare: (assetId: string) => void;

  // Saved Screeners, Comparisons, Notes, Calculator Scenarios
  savedScreeners: InvestmentSavedScreener[];
  onSaveScreener: (item: Omit<InvestmentSavedScreener, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  onDeleteScreener: (id: string) => Promise<void>;
  savedComparisons: InvestmentSavedComparison[];
  onSaveComparison: (item: Omit<InvestmentSavedComparison, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  researchNotes: InvestmentResearchNote[];
  onSaveResearchNote: (
    note: Omit<InvestmentResearchNote, 'id' | 'userId' | 'createdAt' | 'updatedAt'>,
    existingId?: string
  ) => Promise<void>;
  onDeleteResearchNote: (id: string) => Promise<void>;
  savedScenarios: InvestmentCalculatorScenario[];
  onSaveCalculatorScenario: (item: Omit<InvestmentCalculatorScenario, 'id' | 'userId' | 'createdAt'>) => Promise<void>;
  onDeleteCalculatorScenario: (id: string) => Promise<void>;

  // SIP, Goals, Journal, Thesis, Insider, Academy
  sipPlans: InvestmentSipPlan[];
  onSaveSipPlan: (plan: InvestmentSipPlan) => Promise<void>;
  onDeleteSipPlan: (id: string) => Promise<void>;
  goals: InvestmentGoal[];
  onSaveGoal: (goal: InvestmentGoal) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  journalEntries: InvestmentJournalEntry[];
  onSaveJournalEntry: (item: InvestmentJournalEntry) => Promise<void>;
  onDeleteJournalEntry: (id: string) => Promise<void>;
  theses: InvestmentThesisEntry[];
  onSaveThesis: (item: InvestmentThesisEntry) => Promise<void>;
  onDeleteThesis: (id: string) => Promise<void>;
  insiderLogs: InvestmentInsiderEntry[];
  onSaveInsiderLog: (item: InvestmentInsiderEntry) => Promise<void>;
  onDeleteInsiderLog: (id: string) => Promise<void>;
  academyProgress: InvestmentAcademyProgress | null;
  onSaveAcademyProgress: (progress: InvestmentAcademyProgress) => Promise<void>;
  aiChatSessions?: InvestmentAiChatSession[];
  onSaveAiChatSession?: (session: InvestmentAiChatSession) => Promise<void>;
  onDeleteAiChatSession?: (chatId: string) => Promise<void>;
}

export const DEMO_ILLUSTRATIVE_TRANSACTIONS: InvestmentTransaction[] = [
  {
    id: 'demo-tx-1',
    userId: 'demo',
    portfolioId: 'demo-core',
    assetId: 'in-reliance',
    symbol: 'RELIANCE',
    name: 'Reliance Industries Ltd',
    exchange: 'NSE',
    sector: 'Energy & Retail',
    assetClass: 'indian_equity',
    currency: 'INR',
    type: 'BUY',
    quantity: 40,
    price: 1180,
    fees: 120,
    tradeDate: '2024-02-15',
    notes: 'Illustrative demo position',
    createdAt: 1707955200000,
  },
  {
    id: 'demo-tx-2',
    userId: 'demo',
    portfolioId: 'demo-core',
    assetId: 'in-tcs',
    symbol: 'TCS',
    name: 'Tata Consultancy Services Ltd',
    exchange: 'NSE',
    sector: 'Information Technology',
    assetClass: 'indian_equity',
    currency: 'INR',
    type: 'BUY',
    quantity: 18,
    price: 3650,
    fees: 140,
    tradeDate: '2024-05-10',
    notes: 'Illustrative demo position',
    createdAt: 1715299200000,
  },
  {
    id: 'demo-tx-3',
    userId: 'demo',
    portfolioId: 'demo-core',
    assetId: 'in-hdfcbank',
    symbol: 'HDFCBANK',
    name: 'HDFC Bank Ltd',
    exchange: 'NSE',
    sector: 'Banking & Finance',
    assetClass: 'indian_equity',
    currency: 'INR',
    type: 'BUY',
    quantity: 55,
    price: 1520,
    fees: 110,
    tradeDate: '2024-07-22',
    notes: 'Illustrative demo position',
    createdAt: 1721606400000,
  },
  {
    id: 'demo-tx-4',
    userId: 'demo',
    portfolioId: 'demo-core',
    assetId: 'in-itc',
    symbol: 'ITC',
    name: 'ITC Ltd',
    exchange: 'NSE',
    sector: 'Consumer Staples',
    assetClass: 'indian_equity',
    currency: 'INR',
    type: 'BUY',
    quantity: 110,
    price: 425,
    fees: 90,
    tradeDate: '2024-09-12',
    notes: 'Illustrative demo position',
    createdAt: 1726099200000,
  },
  {
    id: 'demo-tx-5',
    userId: 'demo',
    portfolioId: 'demo-core',
    assetId: 'in-itc',
    symbol: 'ITC',
    name: 'ITC Ltd',
    exchange: 'NSE',
    sector: 'Consumer Staples',
    assetClass: 'indian_equity',
    currency: 'INR',
    type: 'DIVIDEND',
    quantity: 110,
    price: 7.5,
    fees: 0,
    tradeDate: '2025-02-18',
    notes: 'Illustrative dividend payout',
    createdAt: 1739836800000,
  },
];
