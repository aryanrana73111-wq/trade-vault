import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getCurrencyDecimals,
  toMinorUnits,
  fromMinorUnits,
  percentageToMoneyMinor,
  moneyToPercentage,
  calculateCapitalPercentage,
  calculatePercentageFromAmount,
  hasLegacyCapitalRuleMismatch,
  syncCapitalRulesToRuleArray,
} from '../competitionRuleEngine';
import {
  evaluateWinnerSpotlight,
  extractVerifiedViolations,
} from '../../components/arena/CompetitionSpotlights';
import type { Arena, ArenaMember, CompetitionRule, CompetitionTrade } from '../../types';

function makeBaseArena(overrides: Partial<Arena> = {}): Arena {
  const now = Date.now();
  return {
    id: 'arena-test-1',
    name: 'Test Cup',
    creatorId: 'host-1',
    joinCode: '1234',
    competitionMode: 'R_MULTIPLE',
    scoringMode: 'TOTAL_R',
    fairPlayMode: 'EQUITY',
    privacyMode: 'PUBLIC',
    startingBalance: 5000,
    startingCapital: 5000,
    originalStartingCapital: 5000,
    currency: 'USD',
    profitTargetPercent: 5,
    profitTargetAmount: 250,
    maxDrawdownPercent: 5,
    maxDrawdownAmount: 250,
    dailyDrawdownEnabled: true,
    dailyDrawdownPercent: 2,
    dailyDrawdownAmount: 100,
    winningCriteria: 'Profit Target',
    tieBreakRule: 'HIGHEST_WIN_RATE',
    minTrades: 3,
    visibility: 'PRIVATE',
    startDate: now - 3 * 86_400_000,
    endDate: now + 7 * 86_400_000,
    status: 'active',
    members: {},
    rules: [],
    violations: [],
    createdAt: now - 4 * 86_400_000,
    updatedAt: now,
    ...overrides,
  };
}

function makeMember(
  userId: string,
  displayName: string,
  overrides: Partial<ArenaMember> = {}
): ArenaMember {
  return {
    userId,
    displayName,
    joinedAt: 1_700_000_000_000,
    isDisqualified: false,
    role: 'participant',
    stats: {
      totalR: 4.5,
      winRate: 66.7,
      tradeCount: 5,
      profitFactor: 2.1,
      consistencyScore: 80,
      maxDrawdown: 50,
      score: 4.5,
      netPnl: 300,
      roi: 6,
      ...overrides.stats,
    },
    ...overrides,
  };
}

describe('Competition Capital & Percentage Minor-Unit Engine', () => {
  it('resolves currency decimal precision and minor unit conversions cleanly', () => {
    assert.equal(getCurrencyDecimals('USD'), 2);
    assert.equal(getCurrencyDecimals('EUR'), 2);
    assert.equal(getCurrencyDecimals('GBP'), 2);
    assert.equal(getCurrencyDecimals('JPY'), 0);

    assert.equal(toMinorUnits(5000, 'USD'), 500_000);
    assert.equal(fromMinorUnits(25_000, 'USD'), 250);
    assert.equal(toMinorUnits(1_000_000, 'JPY'), 1_000_000);
    assert.equal(fromMinorUnits(50_000, 'JPY'), 50_000);
  });

  it('computes exact minor-unit amounts and round-trips % <-> Fixed equivalently', () => {
    // USD: $5,000 -> 5% = $250, 2% = $100
    assert.equal(percentageToMoneyMinor(500_000, 5), 25_000);
    assert.equal(calculateCapitalPercentage(5000, 5, 'USD'), 250);
    assert.equal(calculateCapitalPercentage(5000, 2, 'USD'), 100);
    assert.equal(moneyToPercentage(500_000, 25_000), 5);
    assert.equal(calculatePercentageFromAmount(5000, 250, 'USD'), 5);

    // Zero-decimal currency (JPY): ¥1,000,000 -> 5% = ¥50,000
    assert.equal(percentageToMoneyMinor(1_000_000, 5), 50_000);
    assert.equal(calculateCapitalPercentage(1_000_000, 5, 'JPY'), 50_000);
    assert.equal(calculatePercentageFromAmount(1_000_000, 50_000, 'JPY'), 5);
  });

  it('rejects invalid inputs safely in both minor-unit helpers and major helpers', () => {
    assert.throws(() => percentageToMoneyMinor(0, 5));
    assert.throws(() => percentageToMoneyMinor(-100, 5));
    assert.throws(() => percentageToMoneyMinor(500_000, -1));
    assert.throws(() => percentageToMoneyMinor(Number.NaN, 5));
    assert.throws(() => moneyToPercentage(0, 100));
    assert.throws(() => moneyToPercentage(500_000, -10));

    assert.equal(calculateCapitalPercentage(0, 5), 0);
    assert.equal(calculateCapitalPercentage(5000, -2), 0);
    assert.equal(calculateCapitalPercentage(Number.POSITIVE_INFINITY, 5), 0);
    assert.equal(calculatePercentageFromAmount(0, 250), 0);
  });

  it('detects legacy capital rule divergence and syncs CompetitionRule[] array', () => {
    const cleanArena = makeBaseArena();
    assert.equal(hasLegacyCapitalRuleMismatch(cleanArena), false);

    // Legacy fixed-dollar divergence: $5,000 capital with profitTargetPercent=5 but amount=$400
    const mismatched = makeBaseArena({ profitTargetAmount: 400 });
    assert.equal(hasLegacyCapitalRuleMismatch(mismatched), true);

    const existingRules: CompetitionRule[] = [
      {
        id: 'custom-1',
        competitionId: 'arena-test-1',
        name: 'Custom News Rule',
        type: 'NO_NEWS_TRADING',
        limitValue: 5,
        unit: 'Minutes',
        description: 'No news trading',
        severity: 'WARNING',
        enforcement: 'AUTOMATIC',
        isActive: true,
        version: 1,
        createdAt: 100,
        updatedAt: 100,
        createdBy: 'host-1',
      },
    ];

    const synced = syncCapitalRulesToRuleArray(existingRules, 'arena-test-1', 'host-1', {
      startingCapital: 10000,
      currency: 'USD',
      profitTargetAmount: 800,
      profitTargetPercent: 8,
      maxDrawdownAmount: 500,
      maxDrawdownPercent: 5,
      dailyDrawdownEnabled: true,
      dailyDrawdownAmount: 200,
      dailyDrawdownPercent: 2,
    });

    assert.equal(synced.some((r) => r.type === 'NO_NEWS_TRADING' && r.isActive), true);
    assert.equal(synced.find((r) => r.type === 'PROFIT_TARGET')?.limitValue, 800);
    assert.equal(synced.find((r) => r.type === 'MAX_DRAWDOWN')?.limitValue, 500);
    assert.equal(synced.find((r) => r.type === 'MAX_DAILY_LOSS')?.limitValue, 200);

    // Disabling daily drawdown deactivates MAX_DAILY_LOSS without removing other rules
    const disabledDaily = syncCapitalRulesToRuleArray(synced, 'arena-test-1', 'host-1', {
      startingCapital: 10000,
      currency: 'USD',
      profitTargetAmount: 800,
      profitTargetPercent: 8,
      maxDrawdownAmount: 500,
      maxDrawdownPercent: 5,
      dailyDrawdownEnabled: false,
    });
    assert.equal(disabledDaily.find((r) => r.type === 'MAX_DAILY_LOSS')?.isActive, false);
  });
});

describe('Competition Winner & Violation Spotlights', () => {
  it('returns null winner spotlight when no verified trades exist', () => {
    const arena = makeBaseArena();
    const member = makeMember('u1', 'Alice', { stats: { totalR: 0, winRate: 0, tradeCount: 0, profitFactor: 0, consistencyScore: 0, maxDrawdown: 0, score: 0, netPnl: 0, roi: 0 } });
    assert.equal(evaluateWinnerSpotlight(arena, [member], []), null);
  });

  it('never finalizes Highest Return at Competition End before endDate', () => {
    const now = 1_750_000_000_000;
    const arena = makeBaseArena({
      winningCriteria: 'Highest Return at Competition End',
      startDate: now - 2 * 86_400_000,
      endDate: now + 5 * 86_400_000,
      status: 'active',
    });
    const m1 = makeMember('u1', 'Alice');
    const trades: CompetitionTrade[] = [
      { id: 't1', competitionId: arena.id, userId: 'u1', symbol: 'EUR/USD', side: 'LONG', pnl: 300, rMultiple: 3, date: now - 3600_000, outcome: 'WIN', createdAt: now - 3600_000 },
    ];

    const preEnd = evaluateWinnerSpotlight(arena, [m1], trades, now);
    assert.ok(preEnd);
    assert.equal(preEnd.status, 'Provisional Winner');
    assert.equal(preEnd.isFinal, false);

    // After endDate passes, it finalizes
    const postEnd = evaluateWinnerSpotlight(arena, [m1], trades, arena.endDate + 1000);
    assert.ok(postEnd);
    assert.equal(postEnd.status, 'Final Winner');
    assert.equal(postEnd.isFinal, true);
  });

  it('respects disqualification and tieBreakRule when awarding Profit Target winner', () => {
    const now = 1_750_000_000_000;
    const arena = makeBaseArena({
      winningCriteria: 'Profit Target',
      tieBreakRule: 'LOWEST_DRAWDOWN',
      minTrades: 3,
      profitTargetPercent: 5,
      profitTargetAmount: 250,
      endDate: now + 86_400_000,
    });

    const disqLeader = makeMember('u-disq', 'Disqualified Trader', {
      isDisqualified: true,
      complianceStatus: 'DISQUALIFIED',
      stats: { totalR: 10, winRate: 80, tradeCount: 5, profitFactor: 3, consistencyScore: 90, maxDrawdown: 400, score: 10, netPnl: 1000, roi: 20 },
    });
    const traderA = makeMember('u-a', 'Higher DD Trader', {
      stats: { totalR: 6, winRate: 60, tradeCount: 4, profitFactor: 2, consistencyScore: 80, maxDrawdown: 180, score: 6, netPnl: 300, roi: 6 },
    });
    const traderB = makeMember('u-b', 'Lower DD Trader', {
      stats: { totalR: 6, winRate: 60, tradeCount: 4, profitFactor: 2, consistencyScore: 80, maxDrawdown: 40, score: 6, netPnl: 300, roi: 6 },
    });

    const spotlight = evaluateWinnerSpotlight(arena, [disqLeader, traderA, traderB], [], now);
    assert.ok(spotlight);
    assert.equal(spotlight.member.userId, 'u-b');
    assert.equal(spotlight.status, 'Profit Target Achieved');
  });

  it('extracts only verified violations and hides hostNote from non-host users', () => {
    const arena = makeBaseArena({
      violations: [
        {
          id: 'v1',
          competitionId: 'arena-test-1',
          ruleId: 'r-dd',
          ruleType: 'MAX_DRAWDOWN',
          ruleName: 'Maximum Drawdown',
          userId: 'u1',
          userName: 'Alice',
          severity: 'DISQUALIFY',
          actualValue: 300,
          limitValue: 250,
          unit: '$',
          timestamp: 1_750_000_000_000,
          actionTaken: 'DISQUALIFIED',
          status: 'LOCKED',
          details: 'Internal broker audit trace #99',
        },
        {
          id: 'v2',
          competitionId: 'arena-test-1',
          ruleId: 'r-streak',
          ruleType: 'MAX_LOSS_STREAK',
          ruleName: 'Loss Streak Warning',
          userId: 'u2',
          userName: 'Bob',
          severity: 'WARNING',
          actualValue: 4,
          limitValue: 4,
          unit: 'Trades',
          timestamp: 1_750_000_010_000,
          actionTaken: 'WARNED',
          status: 'OPEN',
        },
      ],
    });

    const m1 = makeMember('u1', 'Alice', { isDisqualified: true, complianceStatus: 'DISQUALIFIED' });
    const m2 = makeMember('u2', 'Bob', { complianceStatus: 'WARNING' });

    const cleanArena = makeBaseArena({ violations: [] });
    assert.deepEqual(extractVerifiedViolations(cleanArena, [makeMember('u3', 'Clean')], true), []);

    const participantView = extractVerifiedViolations(arena, [m1, m2], false);
    assert.equal(participantView.length, 2);
    assert.equal(participantView[0].status, 'Warning');
    assert.equal(participantView[1].status, 'Disqualified');
    assert.equal(participantView[1].hostNote, undefined);

    const hostView = extractVerifiedViolations(arena, [m1, m2], true);
    assert.equal(hostView[1].hostNote, 'Internal broker audit trace #99');
  });
});
