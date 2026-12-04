import { MT5ScreenshotMetadata } from './types/mt5Screenshot';

export type Market = 'XAU/USD' | 'BTC/USD' | 'ETH/USD' | 'SOL/USD' | 'XRP/USD' | 'EUR/USD' | 'GBP/USD' | 'JPY/USD' | string;
export type Direction = 'BUY' | 'SELL';
export type Session = 'Asian' | 'London' | 'New York' | 'Sydney' | string;
export type Emotion = 'Confident' | 'Unconfident' | string;
export type Result = 'WIN' | 'LOSS' | 'BREAK EVEN' | 'PENDING' | 'COST TO COST' | '';
export type Timeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1H' | '4H' | 'Daily' | 'Other' | string;
export type MarketCondition = 'Trending' | 'Ranging' | 'Breakout' | 'Reversal' | 'Choppy' | 'Other' | string;

export interface Dashboard {
  id: string;
  name: string;
  currency: string;
  startingBalance: number;
  balance?: number;
  accountType?: 'Live' | 'Demo' | 'Funded' | 'Personal Live' | 'Prop Firm' | 'Backtesting' | string;
  broker?: string;
  description?: string;
  archived?: boolean;
  archivedAt?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Trade {
  id: string;
  userId: string;
  dashboardId?: string; // Add dashboardId
  accountId?: string;
  createdAt: number;
  updatedAt: number;
  
  date: number; // timestamp of the trade date
  time?: string; // HH:mm
  market: Market;
  pair?: string;
  direction: Direction;
  
  entry: number;
  exitPrice?: number; // Add exitPrice
  stopLoss?: number;
  takeProfit?: number;
  positionSize?: number;
  risk?: number; // Dollar amount
  riskPercent?: number; // % of account
  rewardAmount?: number;
  
  strategy?: string;
  session?: Session;
  timeframe?: Timeframe;
  marketCondition?: MarketCondition;
  emotions?: Emotion[];
  
  screenshot?: string; // legacy string support
  screenshots?: { before?: string; during?: string; after?: string };
  entryScreenshot?: string; // Execution / Entry screenshot
  exitScreenshot?: string; // Close / Exit screenshot
  extraImages?: string[]; // Extra screenshots, trade receipts, or MT5 screenshots
  
  notes?: string;
  mistake?: string;
  learning?: string;
  
  // Calculated/Result
  result?: Result;
  pnl?: number; // Actual Profit/Loss
  rrRatio?: number; // Risk:Reward ratio calculated at entry
  rMultiple?: number; // Realized R multiple
  
  // Tags and Pattern Library (Phase 12)
  tags?: string[];
  
  // Psychology additions & detailed behavioral tracking
  ruleAdherence?: number; // percentage 0-100
  checklistState?: Record<string, boolean>;

  // Before Trade
  confidence?: number; // 1-10 scale
  setupQuality?: 'A+' | 'B' | 'C';
  setupQualityReason?: string;
  entryReason?: string;

  // During Trade
  duringEmotions?: Emotion[];
  duringEmotionalState?: string;
  riskChanged?: boolean;
  riskChangeNotes?: string;
  isReentry?: boolean;
  reentryReason?: string;
  positionManagement?: string; // e.g. 'Moved SL to BE', 'Scaled Out', 'Let Run', 'Held to TP/SL'

  // After Trade
  exitEmotion?: Emotion;
  whatToRepeat?: string;
  whatToAvoid?: string;

  // Trade Thesis
  thesis?: {
    marketThesis?: string;
    directionalBias?: string;
    catalyst?: string;
    timeHorizon?: string;
    invalidation?: string;
    expectedScenario?: string;
    alternativeScenario?: string;
  };

  // Execution Quality & Transaction Costs
  execution?: {
    plannedEntry?: number;
    plannedStop?: number;
    plannedTarget?: number;
    slippage?: number;
    spread?: number;
    commission?: number;
    fees?: number;
  };

  // News Intelligence Integration
  newsEventId?: string;
  newsEventName?: string;
  newsImpact?: 'LOW' | 'MEDIUM' | 'HIGH';
  newsProximityMinutes?: number;

  // MT5 & Competition Source Integration
  tradeSource?: 'manual' | 'mt5' | 'mt5_screenshot' | 'mt5_sync' | 'competition_manual' | 'competition_mt5' | 'chart';
  externalTradeId?: string;
  sourceTradeKey?: string;
  provider?: string;
  providerAccountId?: string;
  providerTradeId?: string;
  tradingAccountId?: string;
  mt5AccountId?: string;
  mt5DealId?: string;
  mt5OrderId?: string;
  mt5PositionId?: string;
  orderId?: string;
  rawSymbol?: string;
  normalizedMarket?: string;
  mappedMarket?: string;
  symbolMappingSource?: string;
  brokerServer?: string;
  broker?: string;
  server?: string;
  accountCurrency?: string;
  mt5TicketId?: string;
  lotSize?: number;
  profit?: number;
  loss?: number;
  grossPnl?: number;
  fees?: number;
  balance?: number;
  equity?: number;
  openTime?: number;
  closeTime?: number;
  openTimeUtc?: number;
  closeTimeUtc?: number;
  brokerTimezone?: string;
  duration?: number;
  mt5ServerTimezone?: string;
  userTimezone?: string;
  displayTimezone?: string;
  rrString?: string;
  competitionId?: string;
  importedAt?: number;
  syncId?: string;
  commission?: number;
  swap?: number;
  exitTime?: number;
  durationSeconds?: number;

  // MT5 Screenshot Attachment & Metadata
  mt5ScreenshotUrl?: string;
  mt5ScreenshotMetadata?: MT5ScreenshotMetadata;
  mt5AnalysisId?: string;
  mt5CurrentImageId?: string;

  // Field source provenance & Smart features
  fieldSources?: Record<string, string>;
  quickResultMode?: boolean;

  // Professional Charting & Setup Link
  chartContext?: ChartContextSnapshot;

  // Change / Audit History
  auditHistory?: {
    field: string;
    oldValue?: any;
    newValue?: any;
    changedAt: number;
  }[];
}

export interface ChartContextSnapshot {
  symbol: string;
  timeframe: string;
  entry: number;
  stopLoss?: number;
  takeProfit?: number;
  direction: Direction;
  plannedRisk?: number;
  plannedReward?: number;
  plannedRrRatio?: number;
  indicators?: Record<string, boolean>;
  source?: string;
  snapshotTimestamp: number;
  drawingIds?: string[];
  drawings?: ChartDrawing[];
}

export type ChartDrawingType = 
  | 'cursor'
  | 'trendline' 
  | 'horizontal'
  | 'horizontal_line' 
  | 'horizontal_ray'
  | 'vertical_line'
  | 'rectangle' 
  | 'circle'
  | 'arrow' 
  | 'text' 
  | 'long_position' 
  | 'short_position' 
  | 'entry_marker'
  | 'sl_marker'
  | 'tp_marker'
  | 'price_measure'
  | 'time_measure'
  | 'price_alert';

export interface ChartDrawingPoint {
  time: number; // Unix timestamp in seconds
  price: number;
}

export interface ChartDrawingStyle {
  color?: string;
  lineWidth?: number;
  lineStyle?: 'solid' | 'dashed' | 'dotted' | string;
  fillColor?: string;
  fontSize?: number;
}

export interface ChartDrawing {
  id: string;
  userId: string;
  dashboardId: string;
  symbol: string;
  timeframe?: string;
  type: ChartDrawingType | string;
  points: ChartDrawingPoint[];
  style: ChartDrawingStyle;
  // Extended planning and presentation properties
  color?: string;
  lineWidth?: number;
  lineStyle?: string;
  text?: string;
  entryPrice?: number;
  stopLoss?: number;
  takeProfit?: number;
  riskReward?: number;
  filled?: boolean;
  isLocked?: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TradingStyle = 'Scalping' | 'Day Trading' | 'Swing Trading' | 'Position Trading' | 'Other';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  tradingStyle: TradingStyle | string;
  tradingExperience?: string;
  preferredMarkets?: string;
  preferredTradingSession?: string;
  defaultAccountType?: string;
  bio?: string;
  avatarUrl?: string;
  rank?: string | number;
  preferences?: {
    aiSuggestions?: boolean;
    psychologyAnalysis?: boolean;
    privacyMasking?: boolean;
    [key: string]: any;
  };
  onboardingCompleted: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

export interface StrategyRule {
  id: string;
  text: string;
}

export type StrategyLifecycleStatus = 'IDEA' | 'HYPOTHESIS' | 'TESTING' | 'FORWARD_OBSERVATION' | 'REVIEW' | 'ACTIVE' | 'ARCHIVED';

export interface StrategyVersion {
  version: string;
  updatedAt: number;
  changes: string;
  reasonForChange?: string;
  performanceBeforeChange?: {
    trades: number;
    winRate: number;
    avgR: number;
    expectancy: number;
  };
  researchNotes?: string;
}

export interface Strategy {
  id: string;
  userId: string;
  name: string;
  shortDescription: string;
  detailedDescription: string;
  markets: string[];
  sessions: string[];
  timeframes: string[];
  
  entryRules: StrategyRule[];
  invalidationRules: StrategyRule[];
  exitRules: {
    takeProfitLogic: string;
    stopLossLogic: string;
    partialExitRules: string;
    trailingStopRules: string;
    minimumRR: number;
  };
  
  riskRules: {
    defaultRisk: number;
    maxRisk: number;
    minRR: number;
    maxTradesPerDay: number;
  };
  
  checklist: StrategyRule[];
  
  screenshots: {
    idealSetup?: string;
    invalidSetup?: string;
    exampleTrade?: string;
  };
  
  status: 'Active' | 'Archived';
  lifecycleStatus?: StrategyLifecycleStatus;
  notes: string;
  createdAt: number;
  updatedAt: number;
  versions?: StrategyVersion[];
  
  reviewCriteria?: {
    minSampleSize: number;
    maxDrawdown: number;
    minExpectancy: number;
    minRuleAdherence: number;
    maxRisk: number;
  };
}

// Risk & Position Sizing Calculator Types
export type AssetClass = 'FOREX' | 'METALS' | 'CRYPTO' | 'CUSTOM';
export type ContractType = 'Spot' | 'CFD' | 'Futures' | 'Perpetual';

export interface InstrumentSpecification {
  symbol: string;
  name: string;
  assetClass: AssetClass;
  contractSize: number; // e.g. 100,000 for standard forex, 100 for XAU/USD, 1 for crypto spot
  pipSize: number; // e.g. 0.0001 for EUR/USD, 0.01 for USD/JPY, 0.01 for Gold, 1 for BTC
  baseCurrency: string;
  quoteCurrency: string;
  unitName: string; // 'lots', 'oz', 'BTC', 'contracts', 'units'
  contractType: ContractType;
  minPositionSize: number; // e.g. 0.01
  positionStep: number; // e.g. 0.01
  maxPositionSize?: number;
  isCustom?: boolean;
  notes?: string;
}

export interface CalculatorInput {
  accountBalance: number;
  accountCurrency: string;
  riskPercent: number;
  riskAmount: number;
  riskMode: 'percent' | 'amount';
  symbol: string;
  direction: Direction;
  entry: number;
  stopLoss: number;
  takeProfit?: number;
  leverage?: number;
  quoteToAccountRate?: number; // Rate to convert quote currency to account currency if different
  specification: InstrumentSpecification;
}

export interface CalculationStep {
  label: string;
  formula: string;
  detail: string;
}

export interface CalculatorResult {
  isValid: boolean;
  validationError?: string;
  directionWarning?: string;
  riskWarning?: string;
  positionSize: number;
  roundedPositionSize: number;
  unitLabel: string;
  equivalentUnits?: number;
  equivalentUnitsLabel?: string;
  stopLossDistance: number;
  stopLossPipsOrTicks: number;
  estimatedLoss: number;
  actualRiskPercent: number;
  takeProfitDistance?: number;
  takeProfitPipsOrTicks?: number;
  potentialProfit?: number;
  riskRewardRatio?: number;
  notionalValue?: number;
  estimatedMargin?: number;
  marginCalculable: boolean;
  marginNote?: string;
  conversionNote?: string;
  steps: CalculationStep[];
}

export interface CalculatorHistoryItem {
  id: string;
  timestamp: number;
  instrument: string;
  assetClass: AssetClass;
  direction: Direction;
  accountBalance: number;
  currency: string;
  riskPercent: number;
  riskAmount: number;
  entry: number;
  stopLoss: number;
  takeProfit?: number;
  positionSize: number;
  unitLabel: string;
  units?: number;
  contractSize: number;
  riskRewardRatio?: number;
  estimatedLoss: number;
  potentialProfit?: number;
  notionalValue?: number;
  createdAt: number;
}

// Learning & Rules Types
export type LearningCategory = 
  | 'Risk Management'
  | 'Strategy'
  | 'Psychology'
  | 'Execution'
  | 'Market Structure'
  | 'Technical Analysis'
  | 'Fundamental'
  | 'Mistake'
  | 'General';

export interface LearningEntry {
  id: string;
  userId: string;
  dashboardId: string;
  date: number; // timestamp
  dateString: string; // YYYY-MM-DD
  content: string;
  category: LearningCategory;
  tags: string[];
  relatedTradeId?: string;
  relatedTradeSnapshot?: {
    market: string;
    direction: Direction;
    date: number;
    pnl?: number;
    result?: Result;
  };
  createdAt: number;
  updatedAt: number;
}

export type RuleCategory = 
  | 'Risk Management'
  | 'Strategy'
  | 'Execution'
  | 'Psychology'
  | 'Market'
  | 'General';

export type RulePriority = 'Critical' | 'Important' | 'Optional';
export type RuleStatus = 'Active' | 'Paused';

export interface RuleVersion {
  version: number;
  text: string;
  category: RuleCategory;
  priority: RulePriority;
  updatedAt: number;
  note?: string;
}

export interface TradingRule {
  id: string;
  userId: string;
  dashboardId: string;
  name?: string;
  description?: string;
  text: string;
  category: RuleCategory;
  priority: RulePriority;
  status: RuleStatus;
  isPinned: boolean;
  order: number;
  version?: number;
  createdAt: number;
  updatedAt: number;
  versions?: RuleVersion[];
}


// ---------------------------------------------------------
// ARENA & COMPETITION 2.0 TYPES
// ---------------------------------------------------------

export type CompetitionState = 'DRAFT' | 'WAITING' | 'LIVE' | 'PAUSED' | 'ENDED' | 'ARCHIVED' | 'CANCELLED';

export type CompetitionScoringMode = 
  | 'P&L' 
  | 'ROI' 
  | 'Total R' 
  | 'Avg R' 
  | 'Risk-adjusted' 
  | 'Discipline' 
  | 'Consistency' 
  | 'Custom Composite';

export type CompetitionMode = CompetitionScoringMode | 'Execution' | 'Risk Discipline' | 'Composite';

export type PrivacyMode = 'Standard' | 'Selective' | 'Minimal';
export type FairPlayMode = 'Standard' | 'Fair Play' | 'Locked';

export type CompetitionTradeStatus = 'Normal' | 'Needs Review' | 'Disputed' | 'Invalidated';
export type VerificationStatus = 'Manual' | 'Imported' | 'Verified';

export type LeaderboardSortMode =
  | 'Highest P&L'
  | 'Highest ROI'
  | 'Highest Total R'
  | 'Highest Win Rate'
  | 'Most Trades'
  | 'Highest Avg R'
  | 'Highest Profit Factor'
  | 'Highest Single Trade'
  | 'Lowest Worst Loss'
  | 'Lowest Max Drawdown'
  | 'Best Consistency'
  | 'Best Rule Adherence'
  | 'Best Execution'
  | 'Best Journal Completion'
  | 'Longest Win Streak'
  | 'Best Day'
  | 'Lowest Average Loss';

export interface ArenaSharingPermissions {
  profile: boolean;
  performance: boolean;
  tradeDetails: boolean;
  research: boolean;
  psychology: boolean;
  screenshots?: boolean;
}

export interface ParticipantStats {
  netPnl: number;
  roi: number;
  totalR: number;
  avgR: number;
  winRate: number;
  profitFactor: number | 'MAX';
  maxDrawdown: number;
  tradeCount: number;
  winCount: number;
  lossCount: number;
  breakEvenCount: number;
  highestSingleTrade: number;
  worstSingleLoss: number;
  avgWin: number;
  avgLoss: number;
  winStreak: number;
  maxWinStreak: number;
  ruleAdherenceAvg: number;
  journalCompletionRate: number;
  score: number;
  qualified: boolean; // meets min trades requirement
}

export type CompetitionRuleType =
  // RISK & LOSS (1-10)
  | 'MAX_TOTAL_LOSS'
  | 'MAX_DRAWDOWN'
  | 'MAX_DAILY_LOSS'
  | 'MAX_WEEKLY_LOSS'
  | 'MAX_MONTHLY_LOSS'
  | 'MAX_LOSS_PER_TRADE'
  | 'MAX_RISK_PER_TRADE'
  | 'MAX_TOTAL_RISK'
  | 'MAX_POSITION_SIZE'
  | 'MAX_LEVERAGE'
  // TRADING FREQUENCY (11-17)
  | 'MAX_TRADES_PER_DAY'
  | 'MAX_TRADES_PER_WEEK'
  | 'MAX_TRADES_TOTAL'
  | 'MAX_LOSS_STREAK'
  | 'MAX_REENTRIES'
  | 'MAX_SAME_SYMBOL_TRADES_PER_DAY'
  | 'MAX_OPEN_POSITIONS'
  // TRADING BEHAVIOR (18-24)
  | 'NO_OVERTRADING'
  | 'NO_REVENGE_TRADING'
  | 'NO_EXCESSIVE_REENTRY'
  | 'NO_RISK_ESCALATION'
  | 'NO_LOT_SIZE_ESCALATION'
  | 'NO_TRADING_AFTER_DAILY_LIMIT'
  | 'NO_TRADING_AFTER_VIOLATION'
  // NEWS (25-30)
  | 'NEWS_TRADING_ALLOWED'
  | 'NO_NEWS_TRADING'
  | 'RESTRICTED_NEWS_WINDOW'
  | 'RESTRICTED_INSTRUMENTS_DURING_NEWS'
  | 'MIN_TIME_BEFORE_NEWS'
  | 'MIN_TIME_AFTER_NEWS'
  // TIME (31-37)
  | 'ALLOWED_TRADING_HOURS'
  | 'BLOCKED_TRADING_HOURS'
  | 'ALLOWED_SESSIONS'
  | 'BLOCKED_SESSIONS'
  | 'NO_WEEKEND_TRADING'
  | 'NO_OVERNIGHT_TRADING'
  | 'MAX_TRADE_DURATION'
  // MARKETS (38-40)
  | 'ALLOWED_MARKETS'
  | 'BLOCKED_MARKETS'
  | 'MAX_CORRELATED_EXPOSURE'
  // ACCOUNT OBJECTIVES (41-45)
  | 'PROFIT_TARGET'
  | 'MIN_TRADING_DAYS'
  | 'MAX_TRADING_DAYS'
  | 'CONSISTENCY_RULE'
  | 'BEST_DAY_PROFIT_LIMIT'
  // CUSTOM (46)
  | 'CUSTOM_RULE'
  // Legacy aliases
  | 'MAX_DAILY_TRADES'
  | 'MIN_TRADES_TOTAL'
  | 'PROHIBITED_INSTRUMENTS'
  | 'MIN_HOLDING_TIME_SECONDS'
  | 'MANDATORY_STOP_LOSS'
  | 'TRADING_END_TIME';

export type RuleSeverity = 'DISQUALIFY' | 'WARNING' | 'INFO';
export type RuleEnforcement = 'AUTOMATIC' | 'MANUAL_REVIEW' | 'INSTANT_DISQUALIFY' | 'STRICT_REJECT' | 'AUDIT_LOG_FLAG';

export interface RuleHistoryEntry {
  version: number;
  changedBy: string;
  changedByName?: string;
  timestamp: number;
  oldLimit?: any;
  newLimit?: any;
  oldSeverity?: RuleSeverity;
  newSeverity?: RuleSeverity;
  changeSummary: string;
}

export interface CompetitionRule {
  id: string;
  competitionId: string;
  name: string;
  type: CompetitionRuleType;
  limitValue: number | string | string[];
  unit: string;
  description: string;
  severity: RuleSeverity;
  enforcement: RuleEnforcement;
  isActive: boolean;
  version: number;
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  createdByName?: string;
  warningThresholdPercent?: number; // e.g. 80 for 80%
  history?: RuleHistoryEntry[];
}

export interface CompetitionViolation {
  id: string;
  competitionId: string;
  userId: string;
  userName: string;
  userDisplayName?: string;
  userAvatar?: string;
  ruleId: string;
  ruleName: string;
  ruleType: CompetitionRuleType;
  ruleVersion: number;
  actualValue: number | string;
  limitValue: number | string;
  unit: string;
  comparisonOperator: '>' | '<' | '>=' | '<=' | 'IN' | 'NOT_IN' | '==';
  timestamp: number;
  severity: RuleSeverity;
  actionTaken: 'DISQUALIFY' | 'WARNING' | 'LOG_ONLY' | 'PARTICIPANT_DISQUALIFIED' | 'TRADE_REJECTED';
  status: 'LOCKED' | 'WARNED' | 'RESOLVED';
  tradeId?: string;
  details?: string;
}

export interface RuleEvaluationLog {
  id: string;
  timestamp: number;
  userId: string;
  userName: string;
  ruleId: string;
  ruleType: CompetitionRuleType;
  limitValue: number | string;
  actualValue: number | string;
  result: 'PASS' | 'WARNING' | 'VIOLATION';
}

export type ParticipantResultStatus =
  | 'active'
  | 'target_achieved'
  | 'eligibility_pending'
  | 'qualified'
  | 'winner'
  | 'daily_loss_breached'
  | 'maximum_loss_breached'
  | 'disqualified'
  | 'completed';

export interface ArenaMember {
  userId: string;
  joinedAt: number;
  status: 'pending' | 'accepted' | 'declined' | 'removed' | 'left';
  role: 'owner' | 'member';
  displayName?: string;
  photoURL?: string;
  sharingPermissions: ArenaSharingPermissions;
  stats?: ParticipantStats;
  complianceStatus?: 'ACTIVE' | 'WARNING' | 'DISQUALIFIED' | 'COMPLETED' | 'LEFT';
  resultStatus?: ParticipantResultStatus;
  isDisqualified?: boolean;
  disqualifiedAt?: number;
  disqualificationReason?: string;
  disqualifiedRuleId?: string;
  disqualifiedRuleName?: string;
  disqualifiedRuleType?: string;
  disqualifiedActualValue?: number | string;
  disqualifiedLimitValue?: number | string;
  breachEventId?: string;
  firstViolationAt?: number;
  firstViolationRuleId?: string;
  firstViolationType?: string;
  firstViolationValue?: number;
  firstViolationLimit?: number;
  ruleVersionAccepted?: number;
  ruleAcceptedAt?: number;
  // Minimum Trading Days & Eligibility tracking
  completedTradingDays?: number;
  qualifyingTradingDates?: string[];
  tradingDaysStatus?: TradingDaysStatus;
  eligibilityStatus?: ParticipantEligibilityStatus;
}

export interface MiniChallenge {
  id: string;
  competitionId: string;
  creatorId: string;
  creatorName: string;
  title: string;
  metric: 'P&L' | 'Avg R' | 'Total R' | 'Win Rate' | 'Lowest Drawdown' | 'Rule Adherence';
  market?: string;
  durationDays: number;
  minTrades: number;
  targetValue?: number;
  leaderId?: string;
  leaderName?: string;
  leaderValue?: number;
  status: 'active' | 'completed';
  createdAt: number;
  expiresAt: number;
}

export interface AuditLog {
  id: string;
  timestamp: number;
  userId: string;
  userName: string;
  action: string;
  details: string;
  tradeId?: string;
  flagged?: boolean;
}

export interface CompetitionActivity {
  id: string;
  timestamp: number;
  userId: string;
  userName: string;
  type: 'trade' | 'rank_change' | 'milestone' | 'challenge' | 'dispute' | 'system';
  message: string;
  metadata?: any;
}

export interface FinalCompetitionReport {
  endedAt: number;
  podium: {
    rank: number;
    userId: string;
    userName: string;
    score: number;
    totalR: number;
    pnl: number;
    winRate: number;
    tradeCount: number;
  }[];
  metricLeaders: {
    metric: string;
    leaderName: string;
    value: string;
  }[];
  whatDecided: string;
  personalReviews?: Record<string, {
    strongestMarket: string;
    strongestSession: string;
    largestLeak: string;
    betterIn: string[];
    underperformedIn: string[];
    experiment: string;
  }>;
}

export type WinningCriteria =
  | 'Profit Target'
  | 'Highest Return at Competition End'
  | 'Profit Target + Risk Compliance';

export type TieBreakRule =
  | 'HIGHEST_WIN_RATE'
  | 'LOWEST_DRAWDOWN'
  | 'MOST_TRADES'
  | 'EARLIEST_TARGET';

export type CompetitionVisibility = 'public' | 'private';

export interface CompetitionImageMeta {
  fileName: string;
  fileSize: number;
  contentType: string;
  uploadedAt: number;
  ownerUid?: string;
  uploadedBy?: string;
  storagePath?: string;
  imageVersion?: number;
  kind?: 'poster' | 'prize';
}

export interface Arena {
  id: string;
  name: string;
  description?: string;
  code: string; // Unique invite code (4-digit numeric or legacy alphanumeric)
  visibility?: CompetitionVisibility;
  posterUrl?: string;
  posterStoragePath?: string;
  posterMeta?: CompetitionImageMeta;
  posterImageVersion?: number;
  ownerId: string;
  createdAt: number;
  updatedAt: number;
  startDate: number;
  endDate: number;
  durationDays: number;
  status: 'upcoming' | 'active' | 'completed' | 'closed';
  state: CompetitionState;
  competitionMode: CompetitionMode;
  scoringMode: CompetitionScoringMode;
  startingMode: 'Live Journal' | 'Snapshot' | 'Normalized R';
  privacyMode: PrivacyMode;
  fairPlayMode: FairPlayMode;
  timezone?: string;
  currency?: string;
  startingBalance?: number;
  startingCapital?: number;
  originalStartingCapital?: number;
  winningCriteria?: WinningCriteria;
  tieBreakRule?: TieBreakRule;
  profitTargetPercent?: number;
  profitTargetAmount?: number;
  profitTargetMode?: 'percent' | 'fixed';
  maxDrawdownPercent?: number;
  maxDrawdownAmount?: number;
  maxDrawdownMode?: 'percent' | 'fixed';
  dailyDrawdownEnabled?: boolean;
  dailyDrawdownPercent?: number;
  dailyDrawdownAmount?: number;
  dailyDrawdownMode?: 'percent' | 'fixed';
  minProfitTargetPercent?: number;
  minProfitTargetAmount?: number;
  minProfitTargetMode?: 'percent' | 'fixed';
  capitalRulesLockedAt?: number;
  legacyCapitalWarning?: boolean;
  maxMembers?: number;
  minTrades?: number;
  maxTrades?: number;
  allowedMarkets?: string[]; // Empty means all markets allowed
  allowedStrategies?: string[];
  allowedSessions?: string[];
  allowedDirections?: Direction[];
  riskLimits?: {
    maxRiskPercentPerTrade?: number;
    maxDrawdownPercent?: number;
  };
  members: Record<string, ArenaMember>;
  memberIds: string[];
  challenges?: MiniChallenge[];
  auditTrail?: AuditLog[];
  activities?: CompetitionActivity[];
  finalReport?: FinalCompetitionReport;
  rules?: CompetitionRule[];
  rulesVersion?: number;
  rulesSnapshot?: CompetitionRule[];
  allowRuleChangesDuringCompetition?: boolean;
  violations?: CompetitionViolation[];
  evaluationLogs?: RuleEvaluationLog[];
  // Minimum Trading Days Rule
  minTradingDaysEnabled?: boolean;
  minTradingDays?: number;
  // Prize Pool
  prizePool?: PrizePoolConfig;
  // Optional verified payout records (never fabricated)
  payoutHistory?: { id: string; date: number; amount: number; label?: string }[];
  // Verified Final Winner Event (one-time celebration & official result)
  winnerEvent?: VerifiedWinnerEvent;
  settings: {
    fairPlayEnabled: boolean;
    compositeWeights?: {
      rPerformance: number;
      riskDiscipline: number;
      ruleAdherence: number;
      consistency: number;
      execution: number;
      journalCompletion: number;
    };
  };
}

export type TradingDaysStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Insufficient Trading Days'
  | 'Under Review';

export type ParticipantEligibilityStatus =
  | 'Not Started'
  | 'In Progress'
  | 'Completed'
  | 'Insufficient Trading Days'
  | 'Target Achieved — Eligibility Pending'
  | 'Eligible'
  | 'Not Eligible — Minimum Trading Days Not Completed'
  | 'Disqualified'
  | 'Under Review';

export interface ParticipantTradingDaysProgress {
  userId: string;
  isEnabled: boolean;
  requiredTradingDays: number;
  completedTradingDays: number;
  remainingTradingDays: number;
  qualifyingTradingDates: string[];
  isMet: boolean;
  status: TradingDaysStatus;
  timezone: string;
}

export type PrizeType = 'cash' | 'physical_item' | 'food_gift' | 'recognition' | 'custom';
export type PrizeFulfillmentStatus = 'pending' | 'awarded' | 'fulfilled';

export interface PrizeRankAllocation {
  rank: number;
  label: string;
  reward: string;
}

export interface PrizePoolHistoryEntry {
  version: number;
  changedBy: string;
  changedByName: string;
  timestamp: number;
  summary: string;
  previousTitle?: string;
  newTitle: string;
}

export interface PrizePoolConfig {
  enabled: boolean;
  title: string;
  description?: string;
  prizeType: PrizeType;
  amount?: number;
  currency?: string;
  winnerCount?: number;
  rankAllocation?: PrizeRankAllocation[];
  imageUrl?: string;
  imageStoragePath?: string;
  imageMeta?: CompetitionImageMeta;
  imageContentType?: string;
  imageFileSize?: number;
  imageUploadedBy?: string;
  imageUploadedAt?: number;
  imageVersion?: number;
  fulfillmentStatus: PrizeFulfillmentStatus;
  fulfillmentNote?: string;
  fulfilledAt?: number;
  fulfilledBy?: string;
  version?: number;
  updatedAt: number;
  updatedBy?: string;
  history?: PrizePoolHistoryEntry[];
}

export interface VerifiedWinnerSummary {
  userId: string;
  userName: string;
  avatar?: string;
  rank: number;
  returnPct: number;
  netPnl: number;
  totalR: number;
  prizeLabel?: string;
}

export interface VerifiedWinnerEvent {
  eventId: string;
  competitionId: string;
  competitionName: string;
  winnerUserId: string;
  winnerName: string;
  winnerAvatar?: string;
  officialRank?: number;
  additionalWinners?: VerifiedWinnerSummary[];
  verifiedResultLabel: string;
  returnPct: number;
  netPnl: number;
  totalR: number;
  completedTradingDays: number;
  requiredTradingDays: number;
  criteriaSatisfied: string;
  winningCriteria: WinningCriteria;
  prizeTitle?: string;
  prizeSummary?: string;
  prizeImageUrl?: string;
  prizeImageStoragePath?: string;
  finalizedAt: number;
  verifiedBy: 'system' | 'host';
}

export type CompetitionEventType =
  | 'TRADE_ADDED'
  | 'TRADE_ENDED'
  | 'TRADE_EDITED'
  | 'TRADE_DELETED'
  | 'TRADE_REJECTED'
  | 'TRADE_APPROVED'
  | 'PARTICIPANT_JOINED'
  | 'PARTICIPANT_LEFT'
  | 'PARTICIPANT_REMOVED'
  | 'PARTICIPANT_DISQUALIFIED'
  | 'PARTICIPANT_REINSTATED'
  | 'RULES_UPDATED'
  | 'WINNING_CRITERIA_UPDATED'
  | 'MIN_TRADING_DAYS_UPDATED'
  | 'PRIZE_POOL_UPDATED'
  | 'COMPETITION_STARTED'
  | 'COMPETITION_PAUSED'
  | 'COMPETITION_RESUMED'
  | 'COMPETITION_ENDED'
  | 'COMPETITION_EXTENDED'
  | 'TARGET_ACHIEVED'
  | 'PARTICIPANT_QUALIFIED'
  | 'PROVISIONAL_WINNER'
  | 'FINAL_WINNER'
  | 'RULE_BREACH'
  | 'HOST_ANNOUNCEMENT';

export type NotificationCategory =
  | 'competition'
  | 'trading'
  | 'feature_unlock'
  | 'account_security'
  | 'platform';

export interface CompetitionNotification {
  id: string;
  eventId: string;
  competitionId: string;
  competitionName: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  type: CompetitionEventType;
  category?: NotificationCategory;
  title: string;
  message: string;
  link: string;
  actionUrl?: string;
  read: boolean;
  readAt?: number | null;
  createdAt: number;
  metadata?: Record<string, any>;
}

export interface AppNotification {
  id: string;
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  message: string;
  link?: string;
  actionUrl?: string;
  read: boolean;
  readAt: number | null;
  createdAt: number;
  competitionId?: string;
  competitionName?: string;
  actorUid?: string;
  actorName?: string;
  eventId?: string;
  metadata?: Record<string, any>;
  sourceCollection?: 'notifications' | 'competition_notifications';
}

export interface CompetitionNotificationPreference {
  competitionId: string;
  userId: string;
  enabled: boolean;
  emailEnabled?: boolean;
  updatedAt: number;
}

export type CompetitionEmailDeliveryStatus =
  | 'Pending'
  | 'Processing'
  | 'Sent'
  | 'Retry Scheduled'
  | 'Failed'
  | 'Suppressed'
  | 'Suppressed by Preference';

export interface CompetitionEmailStatus {
  providerConfigured: boolean;
  provider: 'resend' | 'sendgrid' | 'none';
  iamAvailable: boolean;
  missingFields: string[];
  senderConfigured: boolean;
  fromAddressConfigured?: boolean;
  status?: 'Ready' | 'Requires Email Configuration';
  warning?: string;
}

export interface CompetitionEmailDispatchResult {
  success: boolean;
  providerConfigured: boolean;
  iamAvailable?: boolean;
  status: CompetitionEmailDeliveryStatus | 'Requires Email Configuration';
  sentCount: number;
  failedCount: number;
  suppressedCount: number;
  deduplicated?: boolean;
  message?: string;
}

export type Competition = Arena;

export interface SharedTradeProjection {
  id: string;
  arenaId: string;
  competitionId?: string;
  originalTradeId: string;
  userId: string;
  userDisplayName?: string;
  userAvatar?: string;
  createdAt: number;
  updatedAt: number;
  submittedAt?: number;
  
  // Conditionally populated based on sharing permissions
  date?: number;
  time?: string;
  market?: string;
  direction?: string;
  result?: string;
  pnl?: number;
  rMultiple?: number;
  entry?: number;
  exit?: number;
  stopLoss?: number;
  takeProfit?: number;
  positionSize?: number;
  riskAmount?: number;
  riskPercent?: number;
  
  strategy?: string;
  session?: string;
  timeframe?: string;
  setup?: string;
  setupQuality?: 'A+' | 'B' | 'C';
  setupQualityReason?: string;
  screenshot?: string;
  entryScreenshot?: string; // Execution / Entry screenshot
  exitScreenshot?: string; // Close / Exit screenshot
  sharedNotes?: string;
  learning?: string;
  
  emotions?: string[];
  mistakes?: string[];
  ruleAdherence?: string;
  fomoLevel?: number;

  // Fair play & Verification
  isBackfilled?: boolean;
  status?: CompetitionTradeStatus;
  verificationStatus?: VerificationStatus;
  inPersonalJournal?: boolean;
  personalTradeId?: string;
  editsCount?: number;

  // Source & Violation tracking
  tradeSource?: 'manual' | 'mt5' | 'competition_manual' | 'competition_mt5';
  tradingAccountId?: string;
  mt5AccountId?: string;
  durationSeconds?: number;
  hasViolation?: boolean;
  violationRuleName?: string;
  violationSeverity?: RuleSeverity;
  violationDetails?: string;
}

export type CompetitionTrade = SharedTradeProjection;

export type Rule = TradingRule;

export * from './types/mt5';
