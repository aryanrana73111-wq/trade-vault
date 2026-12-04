export type AnalyticsTradeStatus = 'open' | 'closed' | 'cancelled' | 'rejected' | 'draft';

export interface CompetitionAnalyticsTrade {
  id: string;
  competitionId: string;
  participantUid: string;
  participantName: string;
  symbol: string;
  direction: 'buy' | 'sell';
  status: AnalyticsTradeStatus;
  executedAt: number | null;
  closedAt: number | null;
  durationSeconds: number | null;
  realizedNetPnl: number | null;
  unrealizedPnl: number | null;
  realizedR: number | null;
  commission: number | null;
  swap: number | null;
  fees: number | null;
  brokerage: number | null;
  fundingFees: number | null;
  otherFees: number | null;
  session: string | null;
  initialRisk: number | null;
  entryPrice: number | null;
  exitPrice: number | null;
  positionSize: number | null;
  positionUnit: string | null;
  currency: string;
  result: string | null;
  hasViolation: boolean;
}

export type AnalyticsPeriodPreset =
  | 'all_time'
  | 'since_start'
  | 'last_30d'
  | 'last_7d'
  | 'custom'
  | 'since_last_payout';

export interface CustomDateRange {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface CompetitionAnalyticsOptions {
  participantUid?: string;
  periodPreset?: AnalyticsPeriodPreset;
  customRange?: CustomDateRange;
  cumulativeRange?: 'all' | '1y' | '1m' | '1w' | '1d';
  longShortMode?: 'all' | 'long' | 'short';
  nowMs?: number;
  existingDailySnapshot?: {
    dateKey?: string;
    startingBalance?: number;
    startingEquity?: number;
  } | null;
}

export interface PeriodOptionItem {
  value: AnalyticsPeriodPreset;
  label: string;
}

export interface CompetitionSummaryMetrics {
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  openTrades: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  winRate: number | null;
  profitFactor: number | null;
  averageWin: number | null;
  averageLoss: number | null;
  averageTradePnl: number | null;
  avgRealizedR: number | null;
  avgRealizedRCount: number;
  avgRealizedRMethodLabel: string;
  rewardToRiskRatio: number | null;
  previousPeriodChangePct: number | null;
  hasMixedCurrencies: boolean;
  currencies: string[];
  primaryCurrency: string;
}

export interface AccountObjectivesMetrics {
  startingCapital: number;
  currentBalance: number;
  currentEquity: number;
  allTimeNetPnl: number;
  allTimeReturnPct: number;
  dailyDrawdownEnabled: boolean;
  dailyDrawdownLimit: number;
  dailyDrawdownPercent: number;
  dailyDrawdownLevel: number;
  dailyDrawdownUsed: number;
  dailyDrawdownRemaining: number;
  dailyDrawdownUsedPct: number;
  isDailyBreached: boolean;
  hasHistoricalDailyBreach: boolean;
  todayStartingBalance: number;
  todayStartingEquity: number;
  todayRealizedPnl: number;
  todayOpenUnrealizedPnl: number;
  todayNetPnl: number;
  snapshotDateKey: string;
  nextResetAtMs: number;
  maxDrawdownLimit: number;
  maxDrawdownPercent: number;
  maxDrawdownLevel: number;
  maxDrawdownUsed: number;
  maxDrawdownRemaining: number;
  maxDrawdownUsedPct: number;
  isMaxBreached: boolean;
  profitTargetEnabled: boolean;
  profitTargetPercent: number;
  profitTargetAmount: number;
  profitTargetAchieved: number;
  profitTargetRemaining: number;
  profitTargetPctCompleted: number;
  profitTargetMet: boolean;
  profitTargetBasisLabel: string;
  minTradesRequired: number;
  completedEligibleTrades: number;
  remainingTradesRequired: number;
  minTradesPctCompleted: number;
  minTradesMet: boolean;
  eligibilityPendingBlockers: string[];
  winningCriteria: string;
  minTradingDaysEnabled: boolean;
  completedTradingDays: number;
  requiredTradingDays: number;
  remainingTradingDays: number;
  tradingDaysIsMet: boolean;
  startDateMs: number;
  mostTradedAsset: { symbol: string; trades: number } | null;
}

export interface PnlStatisticsMetrics {
  avgDailyPnl: number | null;
  avgTradePnl: number | null;
  avgWinningTrade: number | null;
  avgLosingTrade: number | null;
  avgWinningDay: number | null;
  avgLosingDay: number | null;
}

export interface TradingActivityMetrics {
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  breakevenTrades: number;
  openTrades: number;
  tradingDays: number;
  avgTradesPerDay: number | null;
  avgDailyVolume: number | null;
  avgDailyVolumeUnit: string | null;
  volumeStatusLabel: string;
}

export interface StreaksAndPatternsMetrics {
  currentWinStreak: number;
  maxWinStreak: number;
  avgWinStreak: number | null;
  currentLossStreak: number;
  maxLossStreak: number;
  avgLossStreak: number | null;
  currentProfitDayStreak: number;
  maxProfitDayStreak: number;
  currentLossDayStreak: number;
  maxLossDayStreak: number;
  profitableDaysCount: number;
  losingDaysCount: number;
  breakevenDaysCount: number;
  totalTradingDays: number;
}

export interface CurrencyCostBucket {
  currency: string;
  commissions: number | null;
  swap: number | null;
  brokerage: number | null;
  fundingFees: number | null;
  otherFees: number | null;
  totalCosts: number;
}

export interface CostsAndFeesMetrics {
  hasRecordedCosts: boolean;
  totalCommissions: number | null;
  totalSwap: number | null;
  totalBrokerage: number | null;
  totalFundingFees: number | null;
  totalOtherFees: number | null;
  totalTradingCosts: number | null;
  byCurrency: CurrencyCostBucket[];
}

export interface PeriodPerformanceSummary {
  key: string;
  label: string;
  netPnl: number;
  trades: number;
  wins: number;
  losses: number;
  winRate: number | null;
}

export interface PerformanceOverviewMetrics {
  avgWinningTrade: number | null;
  avgLosingTrade: number | null;
  bestWeek: PeriodPerformanceSummary | null;
  worstWeek: PeriodPerformanceSummary | null;
  bestMonth: PeriodPerformanceSummary | null;
  worstMonth: PeriodPerformanceSummary | null;
  bestTrade: { symbol: string; pnl: number; date: number | null } | null;
  worstTrade: { symbol: string; pnl: number; date: number | null } | null;
  avgWinStreak: number | null;
  avgLossStreak: number | null;
  maxWinStreak: number;
  maxLossStreak: number;
}

export interface LongShortBreakdownMetrics {
  mode: 'all' | 'long' | 'short';
  overall: {
    totalTrades: number;
    winningTrades: number;
    losingTrades: number;
    breakevenTrades: number;
    winRate: number | null;
  };
  winStats: {
    totalWinners: number;
    bestWin: number | null;
    averageWin: number | null;
    averageWinDurationSeconds: number | null;
    avgWinStreak: number | null;
    maxWinStreak: number;
  };
  lossStats: {
    totalLosers: number;
    worstLoss: number | null;
    averageLoss: number | null;
    averageLossDurationSeconds: number | null;
    avgLossStreak: number | null;
    maxLossStreak: number;
  };
}

export interface CumulativePnlPoint {
  date: string;
  dailyPnl: number;
  cumulativePnl: number;
  trades: number;
}

export interface CumulativePnlSeriesResult {
  points: CumulativePnlPoint[];
  current: number;
  periodChange: number;
  peak: number | null;
  trough: number | null;
  bestDay: { date: string; pnl: number } | null;
  worstDay: { date: string; pnl: number } | null;
}

export interface NetDailyPnlBar {
  date: string;
  shortLabel: string;
  netPnl: number;
  trades: number;
  ma7: number | null;
  ma30: number | null;
}

export interface NetDailyPnlResult {
  bars: NetDailyPnlBar[];
  bestGrossDay: { date: string; pnl: number } | null;
  worstGrossDay: { date: string; pnl: number } | null;
  tradingDayCount: number;
  ma7Available: boolean;
  ma30Available: boolean;
  daysNeededForMa7: number;
  daysNeededForMa30: number;
}

export interface WeekdayDistributionItem {
  dayKey: number; // 1=Mon .. 6=Sat, 0=Sun
  name: string;
  short: string;
  totalTrades: number;
  wins: number;
  losses: number;
  breakeven: number;
  netPnl: number;
  winRate: number | null;
}

export interface WeekdayDistributionResult {
  days: WeekdayDistributionItem[];
  totalWins: number;
  totalLosses: number;
  totalBreakeven: number;
  bestWeekday: WeekdayDistributionItem | null;
  worstWeekday: WeekdayDistributionItem | null;
}

export interface SessionBreakdownItem {
  name: 'London' | 'New York' | 'Asia' | 'Outside';
  hoursLabel: string;
  regionCode: string;
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  netPnl: number;
  returnPct: number;
  winRate: number | null;
  statusLabel: 'PROFIT' | 'LOSS' | 'BREAKEVEN' | 'NO DATA';
}

export interface SessionBreakdownResult {
  sessions: SessionBreakdownItem[];
  bestSession: SessionBreakdownItem | null;
  worstSession: SessionBreakdownItem | null;
}

export interface EquityDrawdownPoint {
  date: string;
  shortDate: string;
  balance: number;
  dailyDrawdownLevel: number | null;
  maxDrawdownLevel: number;
}

export interface EquityDrawdownCurveResult {
  points: EquityDrawdownPoint[];
  startingCapital: number;
  dailyDrawdownLevel: number | null;
  maxDrawdownLevel: number;
}

export interface RadarAxisPoint {
  axis: string;
  score: number; // normalized 0..100
  rawValue: number;
  trades: number;
  netPnl: number;
  winRate: number | null;
}

export interface WeekdayRadarResult {
  axes: RadarAxisPoint[];
  profitableDays: number;
  activeWeekdays: number;
  bestWeekday: WeekdayDistributionItem | null;
  worstWeekday: WeekdayDistributionItem | null;
  insufficientData: boolean;
}

export interface SessionProfitRadarResult {
  axes: RadarAxisPoint[];
  bestSession: SessionBreakdownItem | null;
  worstSession: SessionBreakdownItem | null;
  totalTrades: number;
  insufficientData: boolean;
}

export interface PairPerformanceItem {
  symbol: string;
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  netPnl: number;
  returnPct: number;
  winRate: number | null;
  avgR: number | null;
  currency: string;
}

export interface PairsRadarResult {
  axes: RadarAxisPoint[];
  pairs: PairPerformanceItem[];
  mostTradedPair: PairPerformanceItem | null;
  bestPair: PairPerformanceItem | null;
  worstPair: PairPerformanceItem | null;
  insufficientData: boolean;
  reasonIfUnavailable: string | null;
  hasMixedCurrencies: boolean;
}

export interface CalendarWeekSummary {
  weekNumber: number;
  label: string;
  netPnl: number;
  returnPct: number;
  trades: number;
}

export interface CalendarDayCell {
  dateStr: string;
  dayOfMonth: number;
  inMonth: boolean;
  trades: number;
  wins: number;
  losses: number;
  breakeven: number;
  netPnl: number;
  returnPct: number;
  items: CompetitionAnalyticsTrade[];
}

export interface CalendarAnalyticsResult {
  monthKey: string;
  monthLabel: string;
  weeksSummary: CalendarWeekSummary[];
  daysGrid: CalendarDayCell[];
  tradingDaysInMonth: number;
  winningDaysInMonth: number;
  losingDaysInMonth: number;
  breakevenDaysInMonth: number;
  dayWinRateInMonth: number | null;
}

export interface NormalizedAnalyticsDataset {
  timeZone: string;
  currency: string;
  hasMixedCurrencies: boolean;
  currencies: string[];
  allValidTrades: CompetitionAnalyticsTrade[];
  allClosedTrades: CompetitionAnalyticsTrade[];
  allOpenTrades: CompetitionAnalyticsTrade[];
  periodTrades: CompetitionAnalyticsTrade[];
  periodClosedTrades: CompetitionAnalyticsTrade[];
  periodOpenTrades: CompetitionAnalyticsTrade[];
  recentTrades: CompetitionAnalyticsTrade[];
  summary: CompetitionSummaryMetrics;
  accountObjectives: AccountObjectivesMetrics;
  pnlStatistics: PnlStatisticsMetrics;
  tradingActivity: TradingActivityMetrics;
  streaks: StreaksAndPatternsMetrics;
  costsAndFees: CostsAndFeesMetrics;
  performanceOverview: PerformanceOverviewMetrics;
  longShort: LongShortBreakdownMetrics;
  cumulativePnl: CumulativePnlSeriesResult;
  netDailyPnl: NetDailyPnlResult;
  weekdayDistribution: WeekdayDistributionResult;
  sessionBreakdown: SessionBreakdownResult;
  equityCurve: EquityDrawdownCurveResult;
  weekdayRadar: WeekdayRadarResult;
  sessionRadar: SessionProfitRadarResult;
  pairsRadar: PairsRadarResult;
  dataIntegrity: {
    invalidClosedTradeCount: number;
    invalidClosedTradeIds: string[];
    excludedMissingOwnerCount: number;
  };
  dailyDrawdownState: {
    snapshotId: string;
    competitionId: string;
    participantUid: string;
    dateKey: string;
    timeZone: string;
    startingCapital: number;
    todayStartingBalance: number;
    todayStartingEquity: number;
    dailyDrawdownEnabled: boolean;
    dailyDrawdownLimit: number;
    dailyFloor: number;
    currentBalance: number;
    currentEquity: number;
    realizedPnlToday: number;
    unrealizedPnlToday: number;
    todayNetPnl: number;
    dailyDrawdownUsed: number;
    dailyDrawdownRemaining: number;
    dailyDrawdownUsedPct: number;
    maxIntradayDrawdownToday: number;
    breachedToday: boolean;
    hasHistoricalDailyBreach: boolean;
    nextResetAtMs: number;
  };
}
