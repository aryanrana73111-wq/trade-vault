import assert from 'node:assert/strict';
import type { Arena, ArenaMember, CompetitionTrade } from '../../types';
import {
  canCelebrateWinner,
  determineVerifiedWinner,
  type WinnerEligibility,
} from '../minimumTradingDays';
import { getEligibleEmailRecipients } from '../competitionNotificationService';
import {
  buildCalendarAnalytics,
  computeCompetitionAnalytics,
  getAvailablePeriodPresets,
  getReportingDateKey,
} from '../../modules/competition/analytics';

function makeBaseArena(overrides: Partial<Arena> = {}): Arena {
  const startDate = Date.UTC(2026, 9, 1, 0, 0, 0);
  const endDate = Date.UTC(2026, 9, 31, 23, 59, 59);
  return {
    id: 'comp_test_1',
    name: 'October Championship',
    code: '1234',
    ownerId: 'u_owner',
    createdAt: startDate,
    updatedAt: startDate,
    startDate,
    endDate,
    durationDays: 31,
    status: 'active',
    state: 'LIVE',
    competitionMode: 'P&L',
    scoringMode: 'P&L',
    startingMode: 'Snapshot',
    privacyMode: 'Standard',
    fairPlayMode: 'Standard',
    timezone: 'UTC',
    currency: 'USD',
    startingBalance: 100000,
    startingCapital: 100000,
    originalStartingCapital: 100000,
    winningCriteria: 'Profit Target',
    profitTargetPercent: 5,
    profitTargetAmount: 5000,
    maxDrawdownPercent: 5,
    maxDrawdownAmount: 5000,
    dailyDrawdownEnabled: true,
    dailyDrawdownPercent: 2,
    dailyDrawdownAmount: 2000,
    minTrades: 2,
    minTradingDaysEnabled: true,
    minTradingDays: 2,
    members: {},
    memberIds: ['u_owner', 'u_two'],
    settings: { fairPlayEnabled: true },
    ...overrides,
  };
}

function makeMember(userId: string, overrides: Partial<ArenaMember> = {}): ArenaMember {
  return {
    userId,
    joinedAt: Date.UTC(2026, 9, 1),
    status: 'accepted',
    role: userId === 'u_owner' ? 'owner' : 'member',
    displayName: userId === 'u_owner' ? 'Trader One' : 'Trader Two',
    sharingPermissions: {
      profile: true,
      performance: true,
      tradeDetails: true,
      research: true,
      psychology: true,
    },
    ...overrides,
  };
}

function makeTrade(id: string, overrides: Partial<CompetitionTrade> = {}): CompetitionTrade {
  return {
    id,
    arenaId: 'comp_test_1',
    competitionId: 'comp_test_1',
    originalTradeId: id,
    userId: 'u_owner',
    userDisplayName: 'Trader One',
    createdAt: Date.UTC(2026, 9, 2, 14, 0, 0),
    updatedAt: Date.UTC(2026, 9, 2, 15, 0, 0),
    date: Date.UTC(2026, 9, 2, 14, 0, 0),
    market: 'EUR/USD',
    direction: 'BUY',
    result: 'WIN',
    pnl: 1000,
    rMultiple: 1.5,
    status: 'Normal',
    ...overrides,
  };
}

function runWinnerTests() {
  const fullEligible: WinnerEligibility = {
    targetReached: true,
    minimumTradingDaysMet: true,
    minimumTradesMet: true,
    maxDrawdownRespected: true,
    dailyDrawdownRespected: true,
    otherRulesSatisfied: true,
  };

  // 1. Target reached, rules incomplete
  assert.equal(
    canCelebrateWinner('profit_target', false, { ...fullEligible, minimumTradesMet: false }),
    false
  );
  // 2. Target reached, all rules complete
  assert.equal(canCelebrateWinner('profit_target', false, fullEligible), true);
  // 3. Highest-return not yet ended
  assert.equal(canCelebrateWinner('highest_return', false, fullEligible), false);
  // 4. Highest-return ended
  assert.equal(canCelebrateWinner('highest_return', true, fullEligible), true);
  // 5. Profit target with risk compliance
  assert.equal(canCelebrateWinner('profit_target_with_compliance', false, fullEligible), true);
  assert.equal(
    canCelebrateWinner('profit_target_with_compliance', false, {
      ...fullEligible,
      maxDrawdownRespected: false,
    }),
    false
  );
  // 6. Minimum trading days incomplete
  assert.equal(
    canCelebrateWinner('profit_target', true, { ...fullEligible, minimumTradingDaysMet: false }),
    false
  );

  // End-to-end determineVerifiedWinner integration
  const arena = makeBaseArena({ winningCriteria: 'Profit Target + Risk Compliance' });
  const m1 = makeMember('u_owner');
  // Target reached in 1 day (minTradingDays = 2) -> Eligibility Pending
  const oneDayTrades = [
    makeTrade('t1', { date: Date.UTC(2026, 9, 2, 10, 0), pnl: 3000 }),
    makeTrade('t2', { date: Date.UTC(2026, 9, 2, 15, 0), pnl: 2500 }),
  ];
  const pendingRes = determineVerifiedWinner(arena, [m1], oneDayTrades, Date.UTC(2026, 9, 5));
  assert.equal(pendingRes.hasFinalWinner, false);
  assert.equal(pendingRes.statusLabel, 'Target Achieved — Eligibility Pending');

  // Day 2 completed -> Verified Final Winner
  const twoDayTrades = [
    makeTrade('t1', { date: Date.UTC(2026, 9, 2, 10, 0), pnl: 3000 }),
    makeTrade('t2', { date: Date.UTC(2026, 9, 3, 15, 0), pnl: 2500 }),
  ];
  const winRes = determineVerifiedWinner(arena, [m1], twoDayTrades, Date.UTC(2026, 9, 5));
  assert.equal(winRes.hasFinalWinner, true);
  assert.equal(winRes.winner?.userId, 'u_owner');
}

function runEmailRecipientTests() {
  const prefs = [
    { uid: 'actor', email: 'actor@test.com', competitionActivityEnabled: true, emailEnabled: true },
    { uid: 'u2', email: 'u2@test.com', competitionActivityEnabled: true, emailEnabled: true },
    { uid: 'u3', email: 'u3@test.com', competitionActivityEnabled: true, emailEnabled: false },
    { uid: 'u4', email: 'u4@test.com', competitionActivityEnabled: false, emailEnabled: true },
    { uid: 'u5', email: '   ', competitionActivityEnabled: true, emailEnabled: true },
    { uid: 'u6', email: 'u6@test.com', competitionActivityEnabled: true, emailEnabled: true },
  ];

  const eligible = getEligibleEmailRecipients(prefs, 'actor');
  assert.deepEqual(
    eligible.map((r) => r.uid),
    ['u2', 'u6']
  );
}

function runAnalyticsTests() {
  const arena = makeBaseArena();

  // Empty data
  const emptyRes = computeCompetitionAnalytics(arena, []);
  assert.equal(emptyRes.summary.totalTrades, 0);
  assert.equal(emptyRes.summary.profitFactor, null);
  assert.equal(emptyRes.summary.winRate, null);
  assert.equal(emptyRes.costsAndFees.hasRecordedCosts, false);
  assert.equal(emptyRes.accountObjectives.mostTradedAsset, null);

  // Positive + Zero gross loss (must NEVER return Infinity!)
  const positiveOnly = computeCompetitionAnalytics(arena, [
    makeTrade('p1', { pnl: 1200, rMultiple: 2, date: Date.UTC(2026, 9, 2, 12, 0) }),
    makeTrade('p2', { pnl: 800, rMultiple: 1.5, date: Date.UTC(2026, 9, 3, 12, 0) }),
  ]);
  assert.equal(positiveOnly.summary.netPnl, 2000);
  assert.equal(positiveOnly.summary.winRate, 100);
  assert.equal(positiveOnly.summary.profitFactor, null);
  assert.equal(Number.isFinite(positiveOnly.summary.profitFactor ?? 0), true);

  // Negative P&L + Breakeven + Open trades + Duplicate trade + Missing costs
  const mixed = computeCompetitionAnalytics(arena, [
    makeTrade('m1', { pnl: -500, result: 'LOSS', rMultiple: -1, date: Date.UTC(2026, 9, 5, 10, 0), session: 'London' }),
    makeTrade('m1', { pnl: -500, result: 'LOSS', rMultiple: -1, date: Date.UTC(2026, 9, 5, 10, 0), session: 'London' }), // exact duplicate
    makeTrade('m2', { pnl: 0, result: 'BREAK EVEN', rMultiple: 0, date: Date.UTC(2026, 9, 6, 10, 0), session: 'New York' }),
    makeTrade('m3', { pnl: -1500, result: 'LOSS', rMultiple: -3, date: Date.UTC(2026, 9, 7, 10, 0), session: 'Asia' }),
    makeTrade('m_open', { pnl: 9999, result: 'PENDING', date: Date.UTC(2026, 9, 8, 10, 0) }), // open trade must NOT count in realized!
  ]);
  assert.equal(mixed.summary.totalTrades, 3);
  assert.equal(mixed.summary.openTrades, 1);
  assert.equal(mixed.summary.netPnl, -2000);
  assert.equal(mixed.summary.losses, 2);
  assert.equal(mixed.summary.breakeven, 1);
  assert.equal(mixed.summary.profitFactor, 0);
  assert.equal(mixed.costsAndFees.hasRecordedCosts, false);
  assert.equal(mixed.tradingActivity.volumeStatusLabel, 'Not Recorded');

  // Mixed currencies isolation
  const mixedCurr = computeCompetitionAnalytics(arena, [
    makeTrade('c1', { pnl: 500, accountCurrency: 'USD' } as any),
    makeTrade('c2', { pnl: 500, accountCurrency: 'EUR' } as any),
  ]);
  assert.equal(mixedCurr.hasMixedCurrencies, true);
  assert.equal(mixedCurr.summary.hasMixedCurrencies, true);
  assert.equal(mixedCurr.pairsRadar.insufficientData, true);

  // Reporting timezone consistency (2026-10-16T03:30:00Z is Oct 15 in NY vs Oct 16 in Kolkata)
  const boundaryTs = Date.UTC(2026, 9, 16, 3, 30, 0);
  assert.equal(getReportingDateKey(boundaryTs, 'America/New_York'), '2026-10-15');
  assert.equal(getReportingDateKey(boundaryTs, 'Asia/Kolkata'), '2026-10-16');

  // Conditional "Since Last Payout" preset
  assert.equal(
    getAvailablePeriodPresets(arena).some((o) => o.value === 'since_last_payout'),
    false
  );
  assert.equal(
    getAvailablePeriodPresets({
      ...arena,
      payoutHistory: [{ id: 'pay1', date: Date.UTC(2026, 9, 10), amount: 500 }],
    }).some((o) => o.value === 'since_last_payout'),
    true
  );

  // Calendar Week 5 captures days 30/31 properly
  const octTrades = computeCompetitionAnalytics(arena, [
    makeTrade('oct31', { pnl: 750, date: Date.UTC(2026, 9, 31, 12, 0) }),
  ]);
  const cal = buildCalendarAnalytics(octTrades.allClosedTrades, 2026, 9, 100000, 'UTC');
  const sumWeeks = cal.weeksSummary.reduce((s, w) => s + w.netPnl, 0);
  assert.equal(sumWeeks, 750);
  assert.equal(cal.winningDaysInMonth, 1);
}

runWinnerTests();
runEmailRecipientTests();
runAnalyticsTests();
console.log('✅ All winner celebration, email recipient, and shared competition analytics tests passed!');
