import assert from 'node:assert/strict';
import {
  calculateParticipantTradingDays,
  determineVerifiedWinner,
  evaluateParticipantEligibility,
  getTradingDateKey,
  resolveCompetitionTimezone,
  validateMinimumTradingDaysConfig,
} from './minimumTradingDays';
import {
  DASHBOARD_WIDGET_OPTIONS,
  DEFAULT_DASHBOARD_PREFERENCES,
  mergeSettingsWithDefaults,
  normalizeDashboardPreferences,
} from './settings';
import type { Arena, ArenaMember, CompetitionTrade } from '../types';

function makeArena(overrides: Partial<Arena> = {}): Arena {
  const startDate = Date.parse('2026-10-01T00:00:00Z');
  const endDate = Date.parse('2026-10-31T23:59:59Z');
  return {
    id: 'arena_test_1',
    name: 'October Trade Battle',
    code: '4821',
    ownerId: 'host_1',
    createdAt: startDate - 3600_000,
    updatedAt: startDate,
    startDate,
    endDate,
    durationDays: 31,
    status: 'active',
    state: 'ACTIVE',
    scoringMode: 'return_pct',
    startingMode: 'standardized',
    startingBalance: 10000,
    startingCapital: 10000,
    originalStartingCapital: 10000,
    privacyMode: 'public',
    fairPlayMode: 'standard',
    timezone: 'UTC',
    maxMembers: 20,
    minTrades: 3,
    winningCriteria: 'Profit Target',
    profitTargetPercent: 5,
    profitTargetAmount: 500,
    minTradingDaysEnabled: true,
    minTradingDays: 5,
    memberIds: ['u1', 'u2'],
    members: {},
    ...overrides,
  };
}

function makeMember(userId: string, name: string, overrides: Partial<ArenaMember> = {}): ArenaMember {
  return {
    userId,
    displayName: name,
    role: 'participant',
    status: 'accepted',
    joinedAt: Date.parse('2026-10-01T00:05:00Z'),
    ...overrides,
  };
}

function makeTrade(overrides: Partial<CompetitionTrade> = {}): CompetitionTrade {
  return {
    id: `t_${Math.random().toString(36).slice(2, 9)}`,
    arenaId: 'arena_test_1',
    competitionId: 'arena_test_1',
    userId: 'u1',
    userDisplayName: 'Aryan',
    market: 'XAU/USD',
    direction: 'BUY',
    date: Date.parse('2026-10-02T10:00:00Z'),
    entry: 2500,
    pnl: 100,
    rMultiple: 1,
    result: 'WIN',
    status: 'Normal',
    createdAt: Date.parse('2026-10-02T10:00:00Z'),
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`  PASS: ${name}`);
}

console.log('Running TradeVault Master Update Verification Suite...');

// 1. Minimum Trading Days Calculation
test('Five trades on the exact same calendar day count as 1 unique trading day', () => {
  const arena = makeArena({ timezone: 'UTC', minTradingDaysEnabled: true, minTradingDays: 5 });
  const trades = [
    makeTrade({ id: 't1', date: Date.parse('2026-10-02T01:00:00Z') }),
    makeTrade({ id: 't2', date: Date.parse('2026-10-02T05:30:00Z') }),
    makeTrade({ id: 't3', date: Date.parse('2026-10-02T12:15:00Z') }),
    makeTrade({ id: 't4', date: Date.parse('2026-10-02T18:45:00Z') }),
    makeTrade({ id: 't5', date: Date.parse('2026-10-02T23:55:00Z') }),
  ];
  const progress = calculateParticipantTradingDays(trades, arena, 'u1', Date.parse('2026-10-10T00:00:00Z'));
  assert.equal(progress.completedTradingDays, 1);
  assert.equal(progress.remainingTradingDays, 4);
  assert.equal(progress.isMet, false);
  assert.equal(progress.status, 'In Progress');
  assert.deepEqual(progress.qualifyingTradingDates, ['2026-10-02']);
});

test('Trades across 5 unique calendar dates count as 5 unique trading days and mark Completed', () => {
  const arena = makeArena({ timezone: 'UTC', minTradingDaysEnabled: true, minTradingDays: 5 });
  const trades = [
    makeTrade({ id: 'd1', date: Date.parse('2026-10-02T10:00:00Z') }),
    makeTrade({ id: 'd2', date: Date.parse('2026-10-03T10:00:00Z') }),
    makeTrade({ id: 'd3', date: Date.parse('2026-10-05T10:00:00Z') }),
    makeTrade({ id: 'd4', date: Date.parse('2026-10-07T10:00:00Z') }),
    makeTrade({ id: 'd5', date: Date.parse('2026-10-09T10:00:00Z') }),
  ];
  const progress = calculateParticipantTradingDays(trades, arena, 'u1', Date.parse('2026-10-10T00:00:00Z'));
  assert.equal(progress.completedTradingDays, 5);
  assert.equal(progress.remainingTradingDays, 0);
  assert.equal(progress.isMet, true);
  assert.equal(progress.status, 'Completed');
});

test('Rejected, cancelled, draft, invalidated, disputed, duplicate, and out-of-window trades do not count', () => {
  const arena = makeArena({ timezone: 'UTC', minTradingDaysEnabled: true, minTradingDays: 5 });
  const trades = [
    makeTrade({ id: 'valid_1', date: Date.parse('2026-10-02T10:00:00Z'), status: 'Normal', result: 'WIN' }),
    makeTrade({ id: 'valid_1', date: Date.parse('2026-10-03T10:00:00Z'), status: 'Normal', result: 'WIN' }), // duplicate ID
    makeTrade({ id: 'inv_1', date: Date.parse('2026-10-04T10:00:00Z'), status: 'Invalidated' }),
    makeTrade({ id: 'disp_1', date: Date.parse('2026-10-05T10:00:00Z'), status: 'Disputed' }),
    makeTrade({ id: 'rev_1', date: Date.parse('2026-10-06T10:00:00Z'), status: 'Needs Review' }),
    makeTrade({ id: 'rej_1', date: Date.parse('2026-10-07T10:00:00Z'), status: 'Rejected' as any }),
    makeTrade({ id: 'can_1', date: Date.parse('2026-10-08T10:00:00Z'), result: 'CANCELLED' as any }),
    makeTrade({ id: 'draft_1', date: Date.parse('2026-10-09T10:00:00Z'), result: 'DRAFT' as any }),
    makeTrade({ id: 'early_1', date: Date.parse('2026-09-25T10:00:00Z') }), // before competition start
    makeTrade({ id: 'late_1', date: Date.parse('2026-11-05T10:00:00Z') }), // after competition end
    makeTrade({ id: 'other_arena', arenaId: 'arena_other', date: Date.parse('2026-10-11T10:00:00Z') }),
  ];
  const progress = calculateParticipantTradingDays(trades, arena, 'u1', Date.parse('2026-10-15T00:00:00Z'));
  assert.equal(progress.completedTradingDays, 1);
  assert.deepEqual(progress.qualifyingTradingDates, ['2026-10-02']);
});

test('Timezone & DST date bucketing respects competition IANA timezone accurately', () => {
  // 2026-10-02T22:30:00Z:
  //   UTC              => 2026-10-02
  //   America/New_York => 2026-10-02 (EDT, UTC-4)
  //   Asia/Kolkata     => 2026-10-03 (IST, UTC+5:30 -> 04:00 AM next day)
  const ts = Date.parse('2026-10-02T22:30:00Z');
  assert.equal(getTradingDateKey(ts, 'UTC'), '2026-10-02');
  assert.equal(getTradingDateKey(ts, 'America/New_York'), '2026-10-02');
  assert.equal(getTradingDateKey(ts, 'Asia/Kolkata'), '2026-10-03');
  assert.equal(resolveCompetitionTimezone('Invalid/Timezone'), 'UTC');

  // DST spring-forward check in America/New_York (2026-03-08):
  // 2026-03-08T04:30:00Z is 2026-03-07 23:30 EST -> 2026-03-07
  // 2026-03-08T05:30:00Z is 2026-03-08 00:30 EST -> 2026-03-08
  assert.equal(getTradingDateKey(Date.parse('2026-03-08T04:30:00Z'), 'America/New_York'), '2026-03-07');
  assert.equal(getTradingDateKey(Date.parse('2026-03-08T05:30:00Z'), 'America/New_York'), '2026-03-08');
});

test('validateMinimumTradingDaysConfig rejects invalid values and accepts valid integers', () => {
  assert.equal(validateMinimumTradingDaysConfig(false, 0, 10), null);
  assert.notEqual(validateMinimumTradingDaysConfig(true, 0, 10), null);
  assert.notEqual(validateMinimumTradingDaysConfig(true, -2, 10), null);
  assert.notEqual(validateMinimumTradingDaysConfig(true, 2.5, 10), null);
  assert.notEqual(validateMinimumTradingDaysConfig(true, 11, 10), null);
  assert.equal(validateMinimumTradingDaysConfig(true, 5, 10), null);
  assert.equal(validateMinimumTradingDaysConfig(true, 10, 10), null);
});

// 2. Winner Eligibility Integration
test('Hitting profit target before completing Minimum Trading Days marks Eligibility Pending and blocks Final Winner', () => {
  const arena = makeArena({
    winningCriteria: 'Profit Target',
    profitTargetPercent: 5,
    profitTargetAmount: 500,
    minTrades: 3,
    minTradingDaysEnabled: true,
    minTradingDays: 5,
  });
  const m1 = makeMember('u1', 'Aryan');
  // 3 trades across only 2 days, total PnL = +600 (+6% > 5% target)
  const trades = [
    makeTrade({ id: 't1', date: Date.parse('2026-10-02T09:00:00Z'), pnl: 200 }),
    makeTrade({ id: 't2', date: Date.parse('2026-10-02T15:00:00Z'), pnl: 200 }),
    makeTrade({ id: 't3', date: Date.parse('2026-10-03T11:00:00Z'), pnl: 200 }),
  ];

  const eval1 = evaluateParticipantEligibility(arena, m1, trades, Date.parse('2026-10-10T00:00:00Z'));
  assert.equal(eval1.hasHitProfitTarget, true);
  assert.equal(eval1.isEligibleForWin, false);
  assert.equal(eval1.eligibilityStatus, 'Target Achieved — Eligibility Pending');

  const winnerRes = determineVerifiedWinner(arena, [m1], trades, Date.parse('2026-10-10T00:00:00Z'));
  assert.equal(winnerRes.hasFinalWinner, false);
  assert.equal(winnerRes.statusLabel, 'Target Achieved — Eligibility Pending');
});

test('Insufficient trading days at competition end marks Not Eligible and produces No Eligible Winner', () => {
  const arena = makeArena({
    status: 'completed',
    state: 'ENDED',
    winningCriteria: 'Highest Return at Competition End',
    minTrades: 3,
    minTradingDaysEnabled: true,
    minTradingDays: 5,
  });
  const m1 = makeMember('u1', 'Aryan');
  const trades = [
    makeTrade({ id: 't1', date: Date.parse('2026-10-02T09:00:00Z'), pnl: 300 }),
    makeTrade({ id: 't2', date: Date.parse('2026-10-03T09:00:00Z'), pnl: 300 }),
    makeTrade({ id: 't3', date: Date.parse('2026-10-04T09:00:00Z'), pnl: 300 }),
  ];

  const eval1 = evaluateParticipantEligibility(arena, m1, trades, Date.parse('2026-11-01T00:00:00Z'));
  assert.equal(eval1.eligibilityStatus, 'Not Eligible — Minimum Trading Days Not Completed');
  assert.equal(eval1.isEligibleForWin, false);

  const winnerRes = determineVerifiedWinner(arena, [m1], trades, Date.parse('2026-11-01T00:00:00Z'));
  assert.equal(winnerRes.hasFinalWinner, false);
  assert.equal(winnerRes.winner, null);
  assert.equal(winnerRes.statusLabel, 'No Eligible Winner');
});

test('Completing Profit Target AND Minimum Trading Days produces verified Final Winner', () => {
  const arena = makeArena({
    winningCriteria: 'Profit Target',
    profitTargetPercent: 5,
    profitTargetAmount: 500,
    minTrades: 3,
    minTradingDaysEnabled: true,
    minTradingDays: 5,
  });
  const m1 = makeMember('u1', 'Aryan');
  const trades = [
    makeTrade({ id: 't1', date: Date.parse('2026-10-02T09:00:00Z'), pnl: 120 }),
    makeTrade({ id: 't2', date: Date.parse('2026-10-03T09:00:00Z'), pnl: 120 }),
    makeTrade({ id: 't3', date: Date.parse('2026-10-04T09:00:00Z'), pnl: 120 }),
    makeTrade({ id: 't4', date: Date.parse('2026-10-05T09:00:00Z'), pnl: 120 }),
    makeTrade({ id: 't5', date: Date.parse('2026-10-06T09:00:00Z'), pnl: 120 }),
  ];

  const winnerRes = determineVerifiedWinner(arena, [m1], trades, Date.parse('2026-10-10T00:00:00Z'));
  assert.equal(winnerRes.hasFinalWinner, true);
  assert.equal(winnerRes.winner?.userId, 'u1');
});

test('Highest Return at Competition End returns Provisional Winner while active and Final Winner only when ended', () => {
  const activeArena = makeArena({
    winningCriteria: 'Highest Return at Competition End',
    minTrades: 3,
    minTradingDaysEnabled: true,
    minTradingDays: 3,
    status: 'active',
    state: 'ACTIVE',
  });
  const m1 = makeMember('u1', 'Aryan');
  const trades = [
    makeTrade({ id: 't1', date: Date.parse('2026-10-02T09:00:00Z'), pnl: 150 }),
    makeTrade({ id: 't2', date: Date.parse('2026-10-03T09:00:00Z'), pnl: 150 }),
    makeTrade({ id: 't3', date: Date.parse('2026-10-04T09:00:00Z'), pnl: 150 }),
  ];

  const activeRes = determineVerifiedWinner(activeArena, [m1], trades, Date.parse('2026-10-10T00:00:00Z'));
  assert.equal(activeRes.hasFinalWinner, false);
  assert.equal(activeRes.statusLabel, 'Provisional Winner');

  const endedArena = { ...activeArena, status: 'completed' as const, state: 'ENDED' as const };
  const endedRes = determineVerifiedWinner(endedArena, [m1], trades, Date.parse('2026-11-01T00:00:00Z'));
  assert.equal(endedRes.hasFinalWinner, true);
  assert.equal(endedRes.statusLabel, 'Final Winner');
  assert.equal(endedRes.winner?.userId, 'u1');
});

// 3. Dashboard Preferences & Global Sessions Toggle
test('New users get showGlobalSessions: true and all default Dashboard widgets enabled', () => {
  assert.equal(DEFAULT_DASHBOARD_PREFERENCES.showGlobalSessions, true);

  const normalizedEmpty = normalizeDashboardPreferences(undefined);
  assert.equal(normalizedEmpty.showGlobalSessions, true);
  assert.equal(normalizedEmpty.widgets.length, DASHBOARD_WIDGET_OPTIONS.length);

  const normalizedNull = normalizeDashboardPreferences(null);
  assert.equal(normalizedNull.showGlobalSessions, true);
});

test('Existing user preferences preserve widgets and explicit showGlobalSessions=false', () => {
  const legacyPrefs = normalizeDashboardPreferences({ widgets: ['Total P&L', 'Equity Curve'] });
  assert.equal(legacyPrefs.showGlobalSessions, true);
  assert.deepEqual(legacyPrefs.widgets, ['Total P&L', 'Equity Curve']);

  const hiddenPrefs = normalizeDashboardPreferences({
    widgets: ['Total P&L', 'Win Rate'],
    showGlobalSessions: false,
  });
  assert.equal(hiddenPrefs.showGlobalSessions, false);
  assert.deepEqual(hiddenPrefs.widgets, ['Total P&L', 'Win Rate']);

  const merged = mergeSettingsWithDefaults({
    dashboard: { widgets: ['Total P&L'], showGlobalSessions: false },
  });
  assert.equal(merged.dashboard.showGlobalSessions, false);
  assert.deepEqual(merged.dashboard.widgets, ['Total P&L']);
});

console.log(`\nAll ${passed} Master Update verification tests passed!`);
