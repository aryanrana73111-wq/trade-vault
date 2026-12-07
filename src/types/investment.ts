export type InvestmentAssetClass =
  | 'indian_equity'
  | 'indian_index'
  | 'us_equity'
  | 'us_index'
  | 'us_etf'
  | 'forex'
  | 'metal'
  | 'commodity'
  | 'crypto'
  | 'mutual_fund';

export type DataFreshnessStatus = 'live' | 'delayed' | 'eod' | 'stale' | 'unavailable';
export type MarketDataStatus = DataFreshnessStatus;

export type MarketCapTier =
  | 'Large Cap'
  | 'Mid Cap'
  | 'Small Cap'
  | 'Index'
  | 'ETF'
  | 'Commodity'
  | 'Crypto'
  | 'Forex'
  | 'Mutual Fund';

export type StreamConnectionState =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'disconnected';

export interface MarketSessionInfo {
  marketId: 'india' | 'us' | 'crypto' | 'forex' | 'metals' | 'mutual_fund';
  label: string;
  exchange: string;
  state: 'open' | 'pre_market' | 'after_hours' | 'closed' | 'holiday' | 'eod_daily';
  statusText: string;
  timezone: string;
  localTime: string;
  nextTransition: string;
}

export interface AssetIdentity {
  assetId: string;
  symbol: string;
  companyName: string;
  exchange: string;
  micCode?: string;
  isin?: string;
  website?: string;
  logoUrl?: string | null;
  logoSource?: string;
  logoVerified: boolean;
}

export interface AssetMetadata {
  id: string;
  symbol: string;
  providerSymbol: string;
  name: string;
  assetClass: InvestmentAssetClass;
  exchange: string;
  micCode?: string;
  isin?: string;
  sector?: string;
  industry?: string;
  currency: string;
  marketCapTier?: MarketCapTier;
  marketCapApproxUsd?: number;
  logoUrl?: string | null;
  logoSource?: string;
  logoVerified?: boolean;
  website?: string;
  description?: string;
  // Mutual Fund specific metadata
  amfiCode?: string;
  amc?: string;
  schemeCategory?: string;
  planType?: 'Direct' | 'Regular';
  optionType?: 'Growth' | 'IDCW';
  expenseRatio?: number;
  riskometer?: 'Low' | 'Low to Moderate' | 'Moderate' | 'Moderately High' | 'High' | 'Very High';
  benchmark?: string;
  // Indian exchange master / universal instrument fields
  bseCode?: string | null;
  shortName?: string | null;
  segment?: string | null;
  board?: 'Mainboard' | 'SME' | null;
  listingDate?: string | null;
  faceValue?: number | null;
  lotSize?: number | null;
  tickSize?: number | null;
  providerInstrumentKey?: string | null;
  listingStatus?: 'active' | 'suspended' | 'delisted' | 'unknown';
  lastCatalogSync?: string | null;
  // Additional fundamental indicators if available from verified provider
  peRatio?: number | null;
  pbRatio?: number | null;
  dividendYield?: number | null;
  roe?: number | null;
  roce?: number | null;
  debtToEquity?: number | null;
  aum?: string;
}

export interface InvestmentInstrument {
  assetId: string;
  symbol: string;
  name: string;
  shortName?: string | null;
  exchange: string | null;
  segment: string | null;
  board?: 'Mainboard' | 'SME' | null;
  assetClass: InvestmentAssetClass;
  isin: string | null;
  nseSymbol?: string | null;
  bseCode?: string | null;
  providerInstrumentKey: string | null;
  providerSymbol: string;
  currency: string;
  lotSize?: number | null;
  tickSize?: number | null;
  faceValue?: number | null;
  listingDate?: string | null;
  listingStatus: 'active' | 'suspended' | 'delisted' | 'unknown';
  logoUrl: string | null;
  logoVerified: boolean;
  lastCatalogSync: string | null;
  sector?: string;
  industry?: string;
  website?: string;
}

export interface CompanyLogoIdentity {
  assetId: string;
  isin?: string | null;
  symbol: string;
  exchange: string;
  micCode?: string | null;
  companyName: string;
  logoUrl: string | null;
  logoProvider: string | null;
  logoVerified: boolean;
  lastVerifiedAt: string | null;
}

export type FieldStatus =
  | 'available'
  | 'not_disclosed'
  | 'unsupported'
  | 'stale'
  | 'error';

export interface FinancialField<T> {
  value: T | null;
  unit?: string;
  period?: string;
  source?: string;
  asOf?: string | null;
  status: FieldStatus;
  explanation?: string;
  isCalculated?: boolean;
}

export interface FinancialStatementPeriod {
  periodLabel: string;
  asOfDate: string;
  basis: 'Consolidated' | 'Standalone' | 'Reported';
  currency: string;
  revenue: number | null;
  operatingExpenses: number | null;
  operatingProfit: number | null;
  ebitda: number | null;
  netProfit: number | null;
  eps: number | null;
  operatingMarginPct: number | null;
  netProfitMarginPct: number | null;
}

export interface ShareholdingBreakdown {
  available: boolean;
  source: string;
  asOfDate: string | null;
  promotersPct: number | null;
  institutionsPct: number | null;
  fiiPct: number | null;
  diiPct: number | null;
  mutualFundsPct: number | null;
  insurancePct: number | null;
  publicPct: number | null;
  institutionsCount: number | null;
  explanation?: string;
}

export interface InstitutionalHoldingRow {
  holderName: string;
  amcName?: string | null;
  sharesHeld: number | null;
  portfolioWeightPct: number | null;
  changePct: number | null;
  reportDate: string | null;
  source: string;
}

export interface StockResearchBundle {
  assetId: string;
  symbol: string;
  name: string;
  exchange: string;
  nseSymbol: string | null;
  bseCode: string | null;
  isin: string | null;
  segment: string | null;
  board: 'Mainboard' | 'SME' | null;
  currency: string;
  provider: string;
  fetchedAt: string;
  performance: {
    open: FinancialField<number>;
    dayHigh: FinancialField<number>;
    dayLow: FinancialField<number>;
    previousClose: FinancialField<number>;
    currentPrice: FinancialField<number>;
    volume: FinancialField<number>;
    averageVolume: FinancialField<number>;
    fiftyTwoWeekHigh: FinancialField<number>;
    fiftyTwoWeekLow: FinancialField<number>;
    lowerCircuit: FinancialField<number>;
    upperCircuit: FinancialField<number>;
    marketDepthSummary: FinancialField<string>;
    dayRangePositionPct: number | null;
  };
  fundamentals: {
    marketCap: FinancialField<number>;
    peTtm: FinancialField<number>;
    peForward: FinancialField<number>;
    epsTtm: FinancialField<number>;
    pbRatio: FinancialField<number>;
    roe: FinancialField<number>;
    roa: FinancialField<number>;
    roce: FinancialField<number>;
    evToEbitda: FinancialField<number>;
    dividendYield: FinancialField<number>;
    industryPe: FinancialField<number>;
    bookValue: FinancialField<number>;
    debtToEquity: FinancialField<number>;
    faceValue: FinancialField<number>;
    operatingMargin: FinancialField<number>;
    netProfitMargin: FinancialField<number>;
    revenueGrowth: FinancialField<number>;
    profitGrowth: FinancialField<number>;
  };
  financials: {
    quarterly: FinancialStatementPeriod[];
    yearly: FinancialStatementPeriod[];
    currency: string;
    source: string;
    basisNote: string;
  };
  growth: {
    revenueGrowthYoY: FinancialField<number>;
    netProfitGrowthYoY: FinancialField<number>;
    epsGrowthYoY: FinancialField<number>;
    revenue1YGrowth: FinancialField<number>;
    revenue3YCagr: FinancialField<number>;
    revenue5YCagr: FinancialField<number>;
    profit1YGrowth: FinancialField<number>;
    profit3YCagr: FinancialField<number>;
    profit5YCagr: FinancialField<number>;
  };
  about: {
    description: string | null;
    ceo: string | null;
    foundedOrListed: string | null;
    industry: string | null;
    sector: string | null;
    headquarters: string | null;
    website: string | null;
    employees: number | null;
    source: string;
  };
  shareholding: ShareholdingBreakdown;
  institutionalHoldings: {
    available: boolean;
    rows: InstitutionalHoldingRow[];
    aggregateInstitutionsPct: number | null;
    institutionsCount: number | null;
    explanation: string;
    source: string;
  };
  similarStocks: {
    assetId: string;
    symbol: string;
    name: string;
    exchange: string;
    sector?: string;
    industry?: string;
    isin?: string | null;
  }[];
}

export interface IndianUniverseStats {
  version: string;
  lastSyncAt: string | null;
  syncStatus: 'idle' | 'syncing' | 'ready' | 'error';
  lastError: string | null;
  sources: string[];
  totalActiveEquities: number;
  nseMainboardCount: number;
  nseSmeCount: number;
  bseMainboardCount: number;
  bseSmeCount: number;
  dualListedCount: number;
  newlyListedCount: number;
  recentListings: {
    assetId: string;
    symbol: string;
    name: string;
    exchange: string;
    board: 'Mainboard' | 'SME';
    isin: string;
    listingDate: string;
  }[];
}

export interface LiveMarketQuote {
  instrumentId: string;
  symbol: string;
  exchange: string;
  assetClass: InvestmentAssetClass;
  price: number;
  previousClose?: number | null;
  change: number | null;
  changePercent: number | null;
  changeBasis?: '24h' | 'session' | 'nav_day';
  currency: string;
  volume?: number | null;
  tradedValue?: number | null;
  high?: number | null;
  low?: number | null;
  bid?: number | null;
  ask?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  marketCap?: number | null;
  circulatingSupply?: number | null;
  navDate?: string | null;
  provider: string;
  status: MarketDataStatus;
  delayMinutes?: number;
  providerTimestamp: number;
  receivedAt: number;
  logoUrl?: string | null;
  errorReason?: string;
}

export interface MarketQuote {
  id: string;
  symbol: string;
  name: string;
  assetClass: InvestmentAssetClass;
  exchange: string;
  sector?: string;
  marketCapTier?: MarketCapTier;
  price: number | null;
  previousClose?: number | null;
  currency: string;
  change: number | null;
  changePercent: number | null;
  changeBasis?: '24h' | 'session' | 'nav_day';
  high24h?: number | null;
  low24h?: number | null;
  fiftyTwoWeekHigh?: number | null;
  fiftyTwoWeekLow?: number | null;
  volume?: number | null;
  tradedValue?: number | null;
  bid?: number | null;
  ask?: number | null;
  marketCap?: number | null;
  circulatingSupply?: number | null;
  navDate?: string | null;
  provider: string;
  dataStatus: DataFreshnessStatus;
  delayMinutes?: number;
  timestamp: string | null;
  providerTimestamp?: number;
  receivedAt?: number;
  logoUrl?: string | null;
  errorReason?: string;
}

export interface HistoricalBar {
  timestamp: string; // ISO date or ISO datetime
  unixTime: number; // seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

export interface PerformanceAnalytics {
  symbol: string;
  totalReturnPct: number;
  cagrPct: number;
  annualizedVolatilityPct: number;
  maxDrawdownPct: number;
  spanYears: number;
  startDate: string;
  endDate: string;
  dataPoints: number;
  bestYear: { year: number; returnPct: number } | null;
  worstYear: { year: number; returnPct: number } | null;
  atr14: number | null;
  benchmarkRelativePct: number | null;
  dataCompleteness: 'complete_5y' | 'partial' | 'insufficient';
  provider: string;
  riskLabel:
    | 'Historically Lower Volatility'
    | 'Moderate Historical Volatility'
    | 'High Historical Volatility'
    | 'Data Insufficient';
}

export interface ProviderCapability {
  id: string;
  role: string;
  name: string;
  assetClasses: string[];
  dataTypes: string;
  updateType: 'Live' | 'Delayed' | 'Daily EOD' | 'Conditional';
  dataPlan: string;
  liveCapability: boolean;
  delayedCapability: boolean;
  status:
    | 'Verified Live'
    | 'Verified Delayed'
    | 'End of Day'
    | 'Connected'
    | 'Not Connected'
    | 'Authentication Required'
    | 'Subscription Required'
    | 'Provider Error'
    | 'Rate Limit Reached'
    | 'Unavailable';
  authRequired: boolean;
  configured: boolean;
  lastSuccessfulRequest: string | null;
  limitations: string;
}

export interface MarketDataProvider {
  id: string;
  name: string;
  getQuote(symbol: string): Promise<MarketQuote | null>;
  getHistoricalData(
    symbol: string,
    interval: string,
    from: string,
    to: string
  ): Promise<HistoricalBar[]>;
  searchAssets(query: string, assetClass?: string): Promise<AssetMetadata[]>;
}

// Navigation Taxonomy (10 Categories, 60 Features)
export type InvestmentCategoryId =
  | 'overview'
  | 'indian-markets'
  | 'us-markets'
  | 'forex-markets'
  | 'metals-commodities'
  | 'cryptocurrency'
  | 'mutual-funds'
  | 'screeners-rankings'
  | 'research'
  | 'calculators-planning';

export interface InvestmentFeatureDef {
  id: string;
  number: number; // 1 to 60
  categoryId: InvestmentCategoryId;
  title: string;
  shortDesc: string;
  dataRequirements: string;
}

export interface InvestmentCategoryDef {
  id: InvestmentCategoryId;
  title: string;
  shortLabel: string;
  description: string;
  iconName: string;
  features: InvestmentFeatureDef[];
}

// Firestore User-Scoped Entities (All scoped strictly to /users/{uid}/...)
export interface InvestmentWatchlist {
  id: string;
  userId: string;
  name: string;
  assetIds: string[]; // ordered list of asset IDs
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentRecentlyViewed {
  id: string;
  userId: string;
  assetId: string;
  symbol: string;
  name: string;
  assetClass: InvestmentAssetClass;
  viewedAt: number;
}

export interface InvestmentResearchNote {
  id: string;
  userId: string;
  assetId: string;
  symbol: string;
  assetName: string;
  thesis: string;
  reasonForInterest: string;
  supportingEvidence: string;
  risks: string;
  valuationNotes: string;
  expectedHorizon: string;
  invalidationConditions: string;
  sourceLinks: string;
  reviewDate: string;
  conviction: 'High' | 'Medium' | 'Speculative';
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentSavedScreener {
  id: string;
  userId: string;
  name: string;
  market: 'india' | 'us';
  filters: Record<string, any>;
  createdAt: number;
}

export interface InvestmentSavedComparison {
  id: string;
  userId: string;
  name: string;
  type: 'multi-asset' | 'mutual-fund' | 'metals';
  assetIds: string[];
  period: string;
  createdAt: number;
}

export interface InvestmentCalculatorScenario {
  id: string;
  userId: string;
  name: string;
  calculatorType: 'sip' | 'stepup_sip' | 'swp' | 'lumpsum' | 'cagr' | 'allocation';
  inputs: Record<string, any>;
  outputs: Record<string, any>;
  createdAt: number;
}

export interface InvestmentAlertRule {
  id: string;
  userId: string;
  assetId: string;
  symbol: string;
  assetName: string;
  conditionType:
    | 'price_above'
    | 'price_below'
    | 'pct_move_abs'
    | 'daily_high'
    | 'daily_low'
    | 'volatility'
    | 'fair_value_below'
    | 'fair_value_above'
    | 'volume_spike'
    | 'week52_high'
    | 'week52_low'
    | 'earnings_event'
    | 'dividend_event'
    | 'news_event';
  thresholdValue: number;
  active: boolean;
  dataSource: string;
  lastEvaluatedAt: number | null;
  triggeredCount: number;
  createdAt: number;
}

export interface InvestmentAlertEvent {
  id: string;
  userId: string;
  ruleId: string;
  symbol: string;
  message: string;
  observedValue: number;
  thresholdValue: number;
  dataSource: string;
  triggeredAt: number;
}

export interface CompanyProfileResponse {
  symbol: string;
  name: string;
  exchange: string;
  micCode?: string;
  isin?: string;
  sector?: string;
  industry?: string;
  country?: string;
  website?: string;
  description?: string;
  marketCap?: number | null;
  currency: string;
  logoUrl?: string | null;
  logoSource?: string;
  logoVerified?: boolean;
  peRatio?: number | null;
  pbRatio?: number | null;
  psRatio?: number | null;
  evEbitda?: number | null;
  debtToEquity?: number | null;
  roe?: number | null;
  roce?: number | null;
  operatingMargin?: number | null;
  netMargin?: number | null;
  freeCashFlow?: number | null;
  provider: string;
  financialStatementsAvailable: boolean;
  statementsReason?: string;
  incomeStatements?: any[];
  balanceSheets?: any[];
  cashFlows?: any[];
  earningsEvents?: any[];
}

// ============================================================================
// 24-MODULE MONOCHROME INVESTMENT INTELLIGENCE CENTER TYPES
// ============================================================================

export type InvestmentSidebarGroupId =
  | 'overview'
  | 'research'
  | 'portfolio'
  | 'intelligence'
  | 'tools'
  | 'learning';

export type InvestmentModuleId =
  // 1. OVERVIEW
  | 'mod-overview'
  // 2. RESEARCH
  | 'mod-discover-stocks'
  | 'mod-company-research'
  | 'mod-compare-stocks'
  | 'mod-ai-screener'
  | 'mod-peer-benchmarking'
  | 'mod-research-reports'
  // 3. PORTFOLIO
  | 'mod-my-portfolio'
  | 'mod-watchlist-alerts'
  | 'mod-dividend-center'
  | 'mod-risk-center'
  | 'mod-investment-journal'
  | 'mod-thesis-tracker'
  // 4. INTELLIGENCE
  | 'mod-ai-advisor'
  | 'mod-investment-strategies'
  | 'mod-market-intelligence'
  | 'mod-insider-tracker'
  | 'mod-fair-value-alerts'
  // 5. INVESTMENT TOOLS
  | 'mod-sip-investment'
  | 'mod-sip-simulator'
  | 'mod-goal-planner'
  | 'mod-what-if'
  | 'mod-portfolio-doctor'
  // 6. LEARNING
  | 'mod-investor-academy'
  // Secondary Global Markets Explorer drawer/view
  | 'mod-global-markets';

export interface InvestmentPortfolio {
  id: string;
  userId: string;
  name: string;
  baseCurrency: 'INR' | 'USD';
  benchmarkId: string; // e.g., 'idx-nifty50' or 'idx-sp500'
  cashBalance: number;
  notes?: string;
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentTransaction {
  id: string;
  userId: string;
  portfolioId: string;
  assetId: string;
  symbol: string;
  name: string;
  exchange: string;
  sector?: string;
  assetClass: InvestmentAssetClass;
  currency: string;
  type: 'BUY' | 'SELL' | 'DIVIDEND';
  quantity: number;
  price: number;
  fees: number;
  tradeDate: string; // YYYY-MM-DD
  notes?: string;
  createdAt: number;
}

export interface InvestmentSipInstallment {
  id: string;
  date: string; // YYYY-MM-DD
  amount: number;
  navOrPrice: number;
  units: number;
}

export interface InvestmentSipPlan {
  id: string;
  userId: string;
  assetId: string;
  symbol: string;
  assetName: string;
  assetClass: InvestmentAssetClass;
  currency: string;
  monthlyAmount: number;
  sipDayOfMonth: number;
  startDate: string; // YYYY-MM-DD
  status: 'Active' | 'Paused';
  installments: InvestmentSipInstallment[];
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentGoal {
  id: string;
  userId: string;
  name: string;
  category: 'Retirement' | 'House' | 'Car' | 'Education' | 'Emergency Fund' | 'Custom';
  targetAmount: number;
  currentSavings: number;
  targetYear: number;
  expectedAnnualReturnPct: number;
  inflationPct: number;
  linkedPortfolioId?: string;
  currency: 'INR' | 'USD';
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentJournalEntry {
  id: string;
  userId: string;
  assetId?: string;
  symbol?: string;
  assetName?: string;
  actionType: 'Buy Rationale' | 'Sell Rationale' | 'Review Note' | 'Lesson Learned' | 'Mistake Audit';
  title: string;
  rationale: string;
  lessonsLearned: string;
  emotionalState?: string;
  entryDate: string; // YYYY-MM-DD
  tags: string[];
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentThesisEntry {
  id: string;
  userId: string;
  assetId: string;
  symbol: string;
  assetName: string;
  originalThesis: string;
  expectedGrowthAssumption: string;
  valuationAssumption: string;
  keyPerformanceIndicators: string;
  keyRisks: string;
  invalidationConditions: string;
  status: 'Intact' | 'Monitor Closely' | 'Invalidated' | 'Realized';
  reviewDate: string; // YYYY-MM-DD
  recentDevelopments: string;
  createdAt: number;
  updatedAt: number;
}

export interface InvestmentInsiderEntry {
  id: string;
  userId: string;
  assetId?: string;
  symbol: string;
  companyName: string;
  personName: string;
  category: 'Promoter' | 'Director / KMP' | 'Bulk Deal' | 'Block Deal' | 'Institutional Ownership';
  transactionType: 'Acquisition' | 'Disposal' | 'Pledge';
  shares: number;
  pricePerShare: number;
  valueTotal: number;
  postHoldingPct?: number | null;
  disclosureDate: string;
  sourceNote: string;
  createdAt: number;
}

export interface InvestmentAcademyProgress {
  id: string; // 'default'
  userId: string;
  completedModuleIds: string[];
  quizScores: Record<string, { score: number; total: number; completedAt: number }>;
  updatedAt: number;
}

export interface InvestmentAiAdvisorStructured {
  answer: string;
  dataSources: string[];
  reportingPeriod: string;
  calculationMethod: string;
  assumptions: string[];
  uncertainty: string;
  missingData: string[];
}

export interface InvestmentAiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  structured?: InvestmentAiAdvisorStructured;
  contextSymbols?: string[];
  error?: string;
}

export interface InvestmentAiChatSession {
  id: string;
  userId: string;
  title: string;
  focusAssetId: string;
  messages: InvestmentAiChatMessage[];
  createdAt: number;
  updatedAt: number;
}


