import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeOfficialLeaderboardRanks,
  getTopThreePodiumMembers,
  resolveAuthoritativeTradeNetPnl,
} from '../competitionRanking';
import { determineVerifiedWinner, resolveArenaCardLeader } from '../minimumTradingDays';
import { evaluateWinnerSpotlight } from '../../components/arena/CompetitionSpotlights';
import type { Arena, ArenaMember, CompetitionTrade } from '../../types';

function makeArena(overrides: Partial<Arena> = {}): Arena {
  const startDate = Date.UTC(2026, 9, 1, 0, 0, 0);
  const endDate = Date.UTC(2026, 9, 31, 23, 59, 59);
  return {
    id: 'comp_rank_test',
    name: 'Official Net P&L Cup',
    code: '9001',
    ownerId: 'u_host',
    createdAt: startDate - 86_400_000,
    updatedAt: startDate,
    startDate,
    endDate,
    durationDays: 30,
    status: 'active',
    state: 'LIVE',
    scoringMode: 'TOTAL_R',
    competitionMode: 'R_MULTIPLE',
    startingMode: 'standardized',
    privacyMode: 'public',
    fairPlayMode: 'standard',
    timezone: 'UTC',
    currency: 'USD',
    startingBalance: 10000,
    startingCapital: 10000,
    originalStartingCapital: 10000,
    winningCriteria: 'Profit Target',
    profitTargetPercent: 5,
    profitTargetAmount: 500,
    maxDrawdownPercent: 5,
    maxDrawdownAmount: 500,
    dailyDrawdownEnabled: true,
    dailyDrawdownPercent: 2,
    dailyDrawdownAmount: 200,
    minTrades: 3,
    minTradingDaysEnabled: true,
    minTradingDays: 2,
    tieBreakRule: 'LOWEST_DRAWDOWN',
    memberIds: [],
    members: {},
    ...overrides,
  };
}

function makeMember(userId: string, displayName: string, overrides: Partial<ArenaMember> = {}): ArenaMember {
  return {
    userId,
    displayName,
    joinedAt: Date.UTC(2026, 9, 1, 1, 0, 0),
    status: 'accepted',
    role: 'participant',
    isDisqualified: false,
    ...overrides,
  };
}

function makeTrade(id: string, userId: string, pnl: number, overrides: Partial<CompetitionTrade> = {}): CompetitionTrade {
  return {
    id,
    arenaId: 'comp_rank_test',
    competitionId: 'comp_rank_test',
    userId,
    userDisplayName: userId,
    market: 'XAU/USD',
    direction: 'BUY',
    date: Date.UTC(2026, 9, 2, 10, 0, 0),
    createdAt: Date.UTC(2026, 9, 2, 10, 0, 0),
    entry: 2500,
    pnl,
    rMultiple: pnl >= 0 ? 1 : -1,
    result: pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'BE',
    status: 'Normal',
    ...overrides,
  };
}

describe('Official Competition Ranking — Realized Net P&L Authoritative Engine', () => {
  it('ranks positive Net P&L > $0.00 (zero trades) > negative Net P&L consistently across Banner, Podium, and Leaderboard', () => {
    const now = Date.UTC(2026, 9, 10, 12, 0, 0);
    const aarushi = makeMember('u_aarushi', 'Aarushi Verma', { joinedAt: 1000 });
    const dhiraj = makeMember('u_dhiraj', 'Dhiraj Kumar', { joinedAt: 2000 });
    // Aryan intentionally has a higher positive R-multiple and higher cached score to prove Net P&L always wins
    const aryan = makeMember('u_aryan', 'Aryan Rana', {
      joinedAt: 3000,
      stats: {
        netPnl: 0,
        roi: 0,
        totalR: 12,
        avgR: 6,
        winRate: 90,
        profitFactor: 5,
        maxDrawdown: 0,
        tradeCount: 2,
        winCount: 2,
        lossCount: 0,
        breakEvenCount: 0,
        highestSingleTrade: 100,
        worstSingleLoss: 0,
        avgWin: 100,
        avgLoss: 0,
        winStreak: 2,
        maxWinStreak: 2,
        ruleAdherenceAvg: 100,
        journalCompletionRate: 100,
        score: 9999,
        qualified: false,
      },
    });

    const arena = makeArena({
      members: {
        u_aarushi: aarushi,
        u_dhiraj: dhiraj,
        u_aryan: aryan,
      },
    });

    const trades: CompetitionTrade[] = [
      makeTrade('t1', 'u_aarushi', 123.42, { rMultiple: 1.2 }),
      makeTrade('t2', 'u_aryan', -251.44, { rMultiple: 5.0 }),
    ];

    const entries = computeOfficialLeaderboardRanks(arena, [aryan, dhiraj, aarushi], trades, now);
    assert.deepEqual(
      entries.map((e) => ({ name: e.displayName, rank: e.officialRank, label: e.officialRankLabel, pnl: e.netPnl })),
      [
        { name: 'Aarushi Verma', rank: 1, label: '#1', pnl: 123.42 },
        { name: 'Dhiraj Kumar', rank: 2, label: '#2', pnl: 0 },
        { name: 'Aryan Rana', rank: 3, label: '#3', pnl: -251.44 },
      ]
    );
    assert.equal(entries[1].statusLabel, 'Active / No Trades Yet');
    assert.equal(entries[1].winRate, 0);
    assert.equal(entries[1].tradeCount, 0);

    const podium = getTopThreePodiumMembers(entries);
    assert.deepEqual(
      podium.map((p) => p.userId),
      ['u_aarushi', 'u_dhiraj', 'u_aryan']
    );

    const spotlight = evaluateWinnerSpotlight(arena, [aryan, dhiraj, aarushi], trades, now);
    assert.ok(spotlight);
    assert.equal(spotlight.member.userId, entries[0].userId);
    assert.equal(spotlight.netPnl, 123.42);
    assert.equal(spotlight.officialRankLabel, '#1');
    assert.equal(spotlight.isFinal, false);
  });

  it('re-ranks dynamically when new winning or losing trades are logged', () => {
    const now = Date.UTC(2026, 9, 10, 12, 0, 0);
    const aarushi = makeMember('u_aarushi', 'Aarushi Verma');
    const dhiraj = makeMember('u_dhiraj', 'Dhiraj Kumar');
    const aryan = makeMember('u_aryan', 'Aryan Rana');
    const arena = makeArena({ members: { u_aarushi: aarushi, u_dhiraj: dhiraj, u_aryan: aryan } });

    // Initial trades
    const initialTrades: CompetitionTrade[] = [
      makeTrade('t1', 'u_aarushi', 123.42),
      makeTrade('t2', 'u_aryan', -251.44),
    ];

    // Aryan logs a +500 winning trade -> netPnl becomes +248.56 (#1)
    const afterWinTrades = [
      ...initialTrades,
      makeTrade('t3', 'u_aryan', 500, { date: Date.UTC(2026, 9, 3, 10, 0, 0) }),
    ];
    const rankedAfterWin = computeOfficialLeaderboardRanks(arena, [aarushi, dhiraj, aryan], afterWinTrades, now);
    assert.deepEqual(
      rankedAfterWin.map((e) => [e.userId, e.netPnl]),
      [
        ['u_aryan', 248.56],
        ['u_aarushi', 123.42],
        ['u_dhiraj', 0],
      ]
    );
    const spotlightAfterWin = evaluateWinnerSpotlight(arena, [aarushi, dhiraj, aryan], afterWinTrades, now);
    assert.equal(spotlightAfterWin?.member.userId, 'u_aryan');
    assert.equal(spotlightAfterWin?.netPnl, 248.56);

    // Now Aarushi logs a -200 loss -> netPnl becomes -76.58, dropping BELOW Dhiraj ($0.00)!
    const afterLossTrades = [
      ...afterWinTrades,
      makeTrade('t4', 'u_aarushi', -200, { date: Date.UTC(2026, 9, 4, 10, 0, 0) }),
    ];
    const rankedAfterLoss = computeOfficialLeaderboardRanks(arena, [aarushi, dhiraj, aryan], afterLossTrades, now);
    assert.deepEqual(
      rankedAfterLoss.map((e) => [e.userId, e.netPnl]),
      [
        ['u_aryan', 248.56],
        ['u_dhiraj', 0],
        ['u_aarushi', -76.58],
      ]
    );
  });

  it('updates rankings immediately on trade edit and trade deletion, and never double-deducts fees', () => {
    const now = Date.UTC(2026, 9, 10, 12, 0, 0);
    const aarushi = makeMember('u_aarushi', 'Aarushi Verma');
    const dhiraj = makeMember('u_dhiraj', 'Dhiraj Kumar');
    const arena = makeArena({ members: { u_aarushi: aarushi, u_dhiraj: dhiraj } });

    // Fee-inclusive test: realizedNetPnl / pnl already net, grossPnl adjusts fees once
    assert.equal(
      resolveAuthoritativeTradeNetPnl(
        makeTrade('fee_1', 'u_aarushi', 150, { realizedNetPnl: 150, commission: -10, fees: 5 } as any)
      ),
      150
    );
    assert.equal(
      resolveAuthoritativeTradeNetPnl({
        ...makeTrade('fee_2', 'u_aarushi', undefined as any),
        pnl: undefined as any,
        grossPnl: 200,
        fees: 25,
      } as any),
      175
    );

    // Edit trade P&L from +123.42 to -40 -> drops behind Dhiraj ($0.00)
    const editedTrades = [makeTrade('t1', 'u_aarushi', -40, { realizedNetPnl: -40 })];
    const rankedAfterEdit = computeOfficialLeaderboardRanks(arena, [aarushi, dhiraj], editedTrades, now);
    assert.deepEqual(
      rankedAfterEdit.map((e) => [e.userId, e.netPnl, e.officialRankLabel]),
      [
        ['u_dhiraj', 0, '#1'],
        ['u_aarushi', -40, '#2'],
      ]
    );

    // Soft-delete Aarushi's trade -> both have $0.00 (0 trades) and tie at T-#1
    const deletedTrades = [{ ...editedTrades[0], isDeleted: true }];
    const rankedAfterDelete = computeOfficialLeaderboardRanks(arena, [aarushi, dhiraj], deletedTrades, now);
    assert.deepEqual(
      rankedAfterDelete.map((e) => [e.userId, e.netPnl, e.tradeCount, e.officialRankLabel, e.statusLabel]),
      [
        ['u_aarushi', 0, 0, 'T-#1', 'Active / No Trades Yet'],
        ['u_dhiraj', 0, 0, 'T-#1', 'Active / No Trades Yet'],
      ]
    );
  });

  it('applies official tieBreakRule only when realized Net P&L is equal', () => {
    const now = Date.UTC(2026, 9, 10, 12, 0, 0);
    const lowDd = makeMember('u_low_dd', 'Low Drawdown Trader', { joinedAt: 2000 });
    const highDd = makeMember('u_high_dd', 'High Drawdown Trader', { joinedAt: 1000 });
    const arena = makeArena({
      tieBreakRule: 'LOWEST_DRAWDOWN',
      members: { u_low_dd: lowDd, u_high_dd: highDd },
    });

    // Both finish at Net P&L +300, but High Drawdown swung -150 -> +450 before finishing +300
    const trades: CompetitionTrade[] = [
      makeTrade('l1', 'u_low_dd', 150, { date: Date.UTC(2026, 9, 2, 10, 0) }),
      makeTrade('l2', 'u_low_dd', 150, { date: Date.UTC(2026, 9, 3, 10, 0) }),
      makeTrade('h1', 'u_high_dd', -150, { date: Date.UTC(2026, 9, 2, 10, 0) }),
      makeTrade('h2', 'u_high_dd', 450, { date: Date.UTC(2026, 9, 3, 10, 0) }),
    ];

    const entries = computeOfficialLeaderboardRanks(arena, [highDd, lowDd], trades, now);
    assert.equal(entries[0].userId, 'u_low_dd');
    assert.equal(entries[0].officialRankLabel, '#1');
    assert.equal(entries[1].userId, 'u_high_dd');
    assert.equal(entries[1].officialRankLabel, '#2');
  });

  it('ranks zero-trade participant above negative Net P&L without ever declaring them Final Winner', () => {
    const startDate = Date.UTC(2026, 9, 1, 0, 0, 0);
    const endDate = Date.UTC(2026, 9, 15, 0, 0, 0);
    const zeroUser = makeMember('u_zero', 'Zero Trade User');
    const negUser = makeMember('u_neg', 'Negative User');
    const endedArena = makeArena({
      startDate,
      endDate,
      status: 'completed',
      state: 'ENDED',
      winningCriteria: 'Highest Return at Competition End',
      minTrades: 3,
      members: { u_zero: zeroUser, u_neg: negUser },
    });

    const trades = [
      makeTrade('n1', 'u_neg', -100, { date: Date.UTC(2026, 9, 2, 10, 0) }),
      makeTrade('n2', 'u_neg', -80, { date: Date.UTC(2026, 9, 3, 10, 0) }),
      makeTrade('n3', 'u_neg', -50, { date: Date.UTC(2026, 9, 4, 10, 0) }),
    ];

    const entries = computeOfficialLeaderboardRanks(endedArena, [negUser, zeroUser], trades, endDate + 5000);
    assert.equal(entries[0].userId, 'u_zero');
    assert.equal(entries[0].officialRankLabel, '#1');
    assert.equal(entries[0].statusLabel, 'Active / No Trades Yet');

    const res = determineVerifiedWinner(endedArena, [negUser, zeroUser], trades, endDate + 5000);
    assert.equal(res.hasFinalWinner, false);
    assert.equal(res.statusLabel, 'No Eligible Winner');
  });

  it('places disqualified traders at the bottom with DQ label while preserving stats, and excludes them from winning', () => {
    const now = Date.UTC(2026, 9, 10, 12, 0, 0);
    const dqTrader = makeMember('u_dq', 'Breached Leader', {
      isDisqualified: true,
      complianceStatus: 'DISQUALIFIED',
      disqualifiedRuleName: 'Max Daily Loss',
    });
    const traderA = makeMember('u_a', 'Trader A');
    const traderB = makeMember('u_b', 'Trader B');
    const traderC = makeMember('u_c', 'Trader C');

    const arena = makeArena({
      members: { u_dq: dqTrader, u_a: traderA, u_b: traderB, u_c: traderC },
    });

    const trades: CompetitionTrade[] = [
      makeTrade('dq1', 'u_dq', 900, { date: Date.UTC(2026, 9, 2, 10, 0) }),
      makeTrade('a1', 'u_a', 100, { date: Date.UTC(2026, 9, 2, 10, 0) }),
      makeTrade('b1', 'u_b', -25, { date: Date.UTC(2026, 9, 2, 10, 0) }),
    ];

    const entries = computeOfficialLeaderboardRanks(arena, [dqTrader, traderB, traderC, traderA], trades, now);
    assert.deepEqual(
      entries.map((e) => [e.userId, e.officialRankLabel, e.netPnl]),
      [
        ['u_a', '#1', 100],
        ['u_c', '#2', 0],
        ['u_b', '#3', -25],
        ['u_dq', 'DQ', 900],
      ]
    );
    assert.equal(entries[3].statusLabel, 'Disqualified');
    assert.equal(entries[3].tradeCount, 1);

    const podium = getTopThreePodiumMembers(entries);
    assert.equal(podium.some((p) => p.userId === 'u_dq'), false);
  });

  it('never labels unverified leaders as Eligible leader or Final Winner when min rules are unmet', () => {
    const now = Date.UTC(2026, 9, 10, 12, 0, 0);
    const aarushi = makeMember('u_aarushi', 'Aarushi Verma');
    const arena = makeArena({
      minTrades: 3,
      minTradingDaysEnabled: true,
      minTradingDays: 2,
      profitTargetAmount: 500,
      members: { u_aarushi: aarushi },
    });

    // Only 1 trade -> below target & minTrades & minTradingDays
    const trades = [makeTrade('t1', 'u_aarushi', 123.42)];
    const winnerRes = determineVerifiedWinner(arena, [aarushi], trades, now);
    assert.equal(winnerRes.hasFinalWinner, false);
    assert.equal(winnerRes.statusLabel, 'Current Leader');
    assert.equal(winnerRes.criterionSatisfied.toLowerCase().includes('eligible leader'), false);

    // Arena overview card leader uses signed Net P&L rather than stale composite score or R
    const cardArena = makeArena({
      members: {
        u_aarushi: {
          ...aarushi,
          stats: {
            netPnl: 123.42,
            roi: 1.23,
            totalR: 1.2,
            avgR: 1.2,
            winRate: 100,
            profitFactor: 'MAX',
            maxDrawdown: 0,
            tradeCount: 1,
            winCount: 1,
            lossCount: 0,
            breakEvenCount: 0,
            highestSingleTrade: 123.42,
            worstSingleLoss: 0,
            avgWin: 123.42,
            avgLoss: 0,
            winStreak: 1,
            maxWinStreak: 1,
            ruleAdherenceAvg: 100,
            journalCompletionRate: 100,
            score: 400,
            qualified: false,
          },
        },
        u_aryan: makeMember('u_aryan', 'Aryan Rana', {
          stats: {
            netPnl: -251.44,
            roi: -2.51,
            totalR: 5.0,
            avgR: 5.0,
            winRate: 100,
            profitFactor: 'MAX',
            maxDrawdown: 0,
            tradeCount: 1,
            winCount: 1,
            lossCount: 0,
            breakEvenCount: 0,
            highestSingleTrade: -251.44,
            worstSingleLoss: -251.44,
            avgWin: 0,
            avgLoss: 251.44,
            winStreak: 0,
            maxWinStreak: 0,
            ruleAdherenceAvg: 100,
            journalCompletionRate: 100,
            score: 999,
            qualified: false,
          },
        }),
      },
    });
    const cardLeader = resolveArenaCardLeader(cardArena);
    assert.equal(cardLeader?.member.userId, 'u_aarushi');
    assert.equal(cardLeader?.metricLabel, '+$123.42');
  });
});
