import assert from 'node:assert/strict';
import type { Arena, ArenaMember, CompetitionTrade } from '../src/types';
import {
  computeCompetitionAnalytics,
  getCompetitionDateKey,
  getCompetitionNextResetTimestampMs,
} from '../src/modules/competition/analytics';
import { calculateParticipantStats } from '../src/lib/arenaService';
import {
  computeParticipantDrawdownCompliance,
  evaluateParticipantEligibility,
} from '../src/lib/minimumTradingDays';

function makeArena(overrides: Partial<Arena> = {}): Arena {
  return {
    id: 'comp_1',
    name: 'Audit Arena',
    code: '1234',
    ownerId: 'uid_user',
    createdAt: Date.UTC(2026, 10, 1, 0, 0, 0),
    updatedAt: Date.UTC(2026, 10, 1, 0, 0, 0),
    startDate: Date.UTC(2026, 10, 1, 0, 0, 0),
    endDate: Date.UTC(2026, 10, 30, 23, 59, 59),
    durationDays: 30,
    status: 'active',
    state: 'LIVE',
    competitionMode: 'P&L',
    scoringMode: 'P&L',
    startingMode: 'Snapshot',
    privacyMode: 'Standard',
    fairPlayMode: 'Fair Play',
    timezone: 'UTC',
    currency: 'USD',
    startingCapital: 5000,
    originalStartingCapital: 5000,
    startingBalance: 5000,
    maxDrawdownPercent: 10,
    maxDrawdownAmount: 500,
    dailyDrawdownEnabled: true,
    dailyDrawdownPercent: 4,
    dailyDrawdownAmount: 200,
    minTrades: 2,
    minTradingDaysEnabled: false,
    winningCriteria: 'Profit Target',
    profitTargetPercent: 10,
    profitTargetAmount: 500,
    members: {
      uid_user: {
        userId: 'uid_user',
        joinedAt: Date.UTC(2026, 10, 1),
        status: 'accepted',
        role: 'owner',
        displayName: 'Me',
        sharingPermissions: {
          profile: true,
          performance: true,
          tradeDetails: true,
          research: true,
          psychology: true,
          screenshots: true,
        },
        // Intentionally stale/contaminated cached stats to verify live bypass
        stats: {
          netPnl: 9999,
          roi: 199,
          totalR: 12,
          avgR: 4,
          winRate: 80,
          profitFactor: 5,
          maxDrawdown: 10,
          tradeCount: 99,
          winCount: 80,
          lossCount: 19,
          breakEvenCount: 0,
          highestSingleTrade: 500,
          worstSingleLoss: -10,
          avgWin: 100,
          avgLoss: 10,
          winStreak: 5,
          maxWinStreak: 5,
          ruleAdherenceAvg: 100,
          journalCompletionRate: 100,
          score: 900,
          qualified: true,
        },
      },
      uid_friend: {
        userId: 'uid_friend',
        joinedAt: Date.UTC(2026, 10, 1),
        status: 'accepted',
        role: 'member',
        displayName: 'Friend',
        sharingPermissions: {
          profile: true,
          performance: true,
          tradeDetails: true,
          research: true,
          psychology: true,
          screenshots: true,
        },
      },
      uid_third: {
        userId: 'uid_third',
        joinedAt: Date.UTC(2026, 10, 1),
        status: 'accepted',
        role: 'member',
        displayName: 'Third',
        sharingPermissions: {
          profile: true,
          performance: true,
          tradeDetails: true,
          research: true,
          psychology: true,
          screenshots: true,
        },
      },
    },
    memberIds: ['uid_user', 'uid_friend', 'uid_third'],
    settings: { fairPlayEnabled: true },
    ...overrides,
  };
}

function makeTrade(overrides: Partial<CompetitionTrade> & Record<string, any>): CompetitionTrade & Record<string, any> {
  return {
    id: 't_1',
    arenaId: 'comp_1',
    competitionId: 'comp_1',
    userId: 'uid_user',
    userDisplayName: 'Me',
    market: 'EURUSD',
    direction: 'BUY',
    entry: 1.1,
    stopLoss: 1.095,
    takeProfit: 1.11,
    positionSize: 1,
    riskAmount: 50,
    result: 'LOSS',
    pnl: -62,
    rMultiple: -1.24,
    date: Date.UTC(2026, 10, 23, 10, 0, 0),
    createdAt: Date.UTC(2026, 10, 23, 10, 0, 0),
    status: 'Normal',
    ...overrides,
  } as any;
}

console.log('--- Running Phase 1-7 Competition Arena Data Isolation & Daily Drawdown Tests ---');

// 1. Strict Personal Data Isolation + Corrupt/Deleted/Pending Filtering + MT5 No Double Fee Deduction
{
  const arena = makeArena();
  const day1Noon = Date.UTC(2026, 10, 23, 12, 0, 0);

  const allTrades: any[] = [
    // User's 2 real executed losing trades (-62 and -63 => -125). Includes MT5 commission/swap already inside pnl!
    makeTrade({
      id: 'u_loss_1',
      userId: 'uid_user',
      pnl: -62,
      commission: -3.5,
      swap: -1.2,
      result: 'LOSS',
      date: Date.UTC(2026, 10, 23, 9, 0, 0),
      closeTimeUtc: Date.UTC(2026, 10, 23, 9, 30, 0),
    }),
    makeTrade({
      id: 'u_loss_2',
      userId: 'uid_user',
      pnl: -63,
      result: 'LOSS',
      date: Date.UTC(2026, 10, 23, 10, 0, 0),
      closeTimeUtc: Date.UTC(2026, 10, 23, 10, 45, 0),
    }),
    // Soft-deleted winning trade for user — MUST NOT enter stats
    makeTrade({
      id: 'u_deleted',
      userId: 'uid_user',
      pnl: 500,
      result: 'WIN',
      deletedAt: Date.UTC(2026, 10, 23, 11, 0, 0),
    }),
    // Disputed / Invalidated / Cancelled / Draft trades — MUST NOT enter stats
    makeTrade({ id: 'u_invalid', userId: 'uid_user', pnl: 300, result: 'WIN', status: 'Invalidated' }),
    makeTrade({ id: 'u_disputed', userId: 'uid_user', pnl: 300, result: 'WIN', status: 'Disputed' }),
    makeTrade({ id: 'u_cancelled', userId: 'uid_user', pnl: 300, result: 'WIN', status: 'Cancelled' as any }),
    // Open trade — MUST NOT count toward closed Net P&L or Win/Loss counts
    makeTrade({
      id: 'u_open',
      userId: 'uid_user',
      result: 'PENDING',
      status: 'open' as any,
      pnl: undefined,
      unrealizedPnl: 0,
    }),
    // Closed trade with missing/NaN P&L — MUST NOT coerce to 0; must be flagged
    makeTrade({
      id: 'u_corrupt_pnl',
      userId: 'uid_user',
      result: 'WIN',
      status: 'closed' as any,
      pnl: undefined,
    }),
    // Wrong competition trade — MUST NOT enter
    makeTrade({
      id: 'u_other_comp',
      arenaId: 'comp_OTHER',
      competitionId: 'comp_OTHER',
      userId: 'uid_user',
      pnl: 1000,
      result: 'WIN',
    }),
    // Friend's winning trade — MUST NEVER enter uid_user's personal view!
    makeTrade({
      id: 'f_win_1',
      userId: 'uid_friend',
      userDisplayName: 'Friend',
      pnl: 240,
      result: 'WIN',
      date: Date.UTC(2026, 10, 23, 11, 0, 0),
      closeTimeUtc: Date.UTC(2026, 10, 23, 11, 15, 0),
    }),
    // Third participant losing trade
    makeTrade({
      id: 't_loss_1',
      userId: 'uid_third',
      userDisplayName: 'Third',
      pnl: -500,
      result: 'LOSS',
      date: Date.UTC(2026, 10, 23, 11, 30, 0),
      closeTimeUtc: Date.UTC(2026, 10, 23, 11, 45, 0),
    }),
  ];

  const myOverview = computeCompetitionAnalytics(arena, allTrades, {
    participantUid: 'uid_user',
    nowMs: day1Noon,
  });

  assert.equal(myOverview.summary.totalTrades, 2, 'User must have exactly 2 closed trades');
  assert.equal(myOverview.summary.wins, 0, 'User must have 0 winning trades');
  assert.equal(myOverview.summary.losses, 2, 'User must have 2 losing trades');
  assert.equal(myOverview.summary.netPnl, -125, 'User Net P&L must be exactly -$125');
  assert.equal(myOverview.summary.winRate, 0, 'User Win Rate must be 0%');
  assert.equal(myOverview.summary.averageWin, null, 'User Avg Win must be null');
  assert.equal(myOverview.summary.averageLoss, -62.5, 'User Avg Loss must be -$62.50');
  assert.equal(myOverview.summary.openTrades, 1, 'Open trade tracked separately without polluting closed KPIs');
  assert.equal(myOverview.dataIntegrity.invalidClosedTradeCount, 1, 'Corrupt closed trade flagged');
  assert.deepEqual(myOverview.dataIntegrity.invalidClosedTradeIds, ['u_corrupt_pnl']);

  const friendOverview = computeCompetitionAnalytics(arena, allTrades, {
    participantUid: 'uid_friend',
    nowMs: day1Noon,
  });
  assert.equal(friendOverview.summary.totalTrades, 1);
  assert.equal(friendOverview.summary.wins, 1);
  assert.equal(friendOverview.summary.netPnl, 240);

  const pooledOverview = computeCompetitionAnalytics(arena, allTrades, {
    participantUid: undefined,
    nowMs: day1Noon,
  });
  assert.equal(pooledOverview.summary.totalTrades, 4);
  assert.equal(pooledOverview.summary.wins, 1);
  assert.equal(pooledOverview.summary.losses, 3);
  assert.equal(pooledOverview.summary.netPnl, -385);

  // Verify calculateParticipantStats + evaluateParticipantEligibility ignore stale member.stats
  const userOnlyRaw = allTrades.filter((t) => t.userId === 'uid_user' && (t.competitionId || t.arenaId) === 'comp_1');
  const rebuiltStats = calculateParticipantStats(userOnlyRaw, 5000, 2);
  assert.equal(rebuiltStats.tradeCount, 2);
  assert.equal(rebuiltStats.winCount, 0);
  assert.equal(rebuiltStats.lossCount, 2);
  assert.equal(rebuiltStats.netPnl, -125);

  const elig = evaluateParticipantEligibility(arena, arena.members.uid_user as ArenaMember, allTrades, day1Noon);
  assert.equal(elig.tradeCount, 2, 'evaluateParticipantEligibility must ignore stale member.stats.tradeCount=99');
  assert.equal(elig.netPnl, -125, 'evaluateParticipantEligibility must ignore stale member.stats.netPnl=9999');

  console.log('✓ Test 1 Passed: Personal Data Isolation, Corrupt/Deleted Filtering & Stale Stats Bypass');
}

// 2. Daily Drawdown Scenarios 1–10
{
  const arena = makeArena({
    startingCapital: 5000,
    originalStartingCapital: 5000,
    dailyDrawdownEnabled: true,
    dailyDrawdownPercent: 4,
    dailyDrawdownAmount: 200,
    timezone: 'UTC',
  });

  const day1Trade1 = makeTrade({
    id: 'd1_t1',
    userId: 'uid_user',
    pnl: -62,
    date: Date.UTC(2026, 10, 23, 10, 0, 0),
    closeTimeUtc: Date.UTC(2026, 10, 23, 10, 15, 0),
  });
  const day1Trade2 = makeTrade({
    id: 'd1_t2',
    userId: 'uid_user',
    pnl: -63,
    date: Date.UTC(2026, 10, 23, 14, 0, 0),
    closeTimeUtc: Date.UTC(2026, 10, 23, 14, 30, 0),
  });

  // Scenario 1: Day 1 loss
  const day1State = computeCompetitionAnalytics(arena, [day1Trade1, day1Trade2], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 23, 18, 0, 0),
  });
  assert.equal(day1State.accountObjectives.todayStartingBalance, 5000);
  assert.equal(day1State.accountObjectives.dailyDrawdownLevel, 4800);
  assert.equal(day1State.accountObjectives.dailyDrawdownUsed, 125);
  assert.equal(day1State.accountObjectives.dailyDrawdownRemaining, 75);
  assert.equal(day1State.accountObjectives.isDailyBreached, false);

  // Scenario 2: Day 2 midnight reset (same trades, new day 00:05 UTC)
  const day2MorningMs = Date.UTC(2026, 10, 24, 0, 5, 0);
  const day2State = computeCompetitionAnalytics(arena, [day1Trade1, day1Trade2], {
    participantUid: 'uid_user',
    nowMs: day2MorningMs,
  });
  assert.equal(day2State.accountObjectives.todayStartingBalance, 4875);
  assert.equal(day2State.accountObjectives.dailyDrawdownLevel, 4675);
  assert.equal(day2State.accountObjectives.dailyDrawdownUsed, 0);
  assert.equal(day2State.accountObjectives.dailyDrawdownRemaining, 200);
  assert.equal(day2State.accountObjectives.dailyDrawdownUsedPct, 0);
  assert.equal(day2State.accountObjectives.isDailyBreached, false);

  // Scenario 3 & 4: Same-day refresh + Multi-device idempotent snapshot preservation
  const day2Refresh = computeCompetitionAnalytics(arena, [day1Trade1, day1Trade2], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 15, 0, 0),
    existingDailySnapshot: {
      dateKey: '2026-11-24',
      startingBalance: 4875,
      startingEquity: 4910, // e.g., high-water mark captured at day start
    },
  });
  assert.equal(day2Refresh.accountObjectives.todayStartingBalance, 4875);
  assert.equal(day2Refresh.accountObjectives.todayStartingEquity, 4910);
  assert.equal(day2Refresh.accountObjectives.dailyDrawdownLevel, 4710);

  // Scenario 5: Overnight trade crossing midnight (opened Day 1 23:30, closed Day 2 01:15 => attributes to Day 2!)
  const overnightTrade = makeTrade({
    id: 'overnight',
    userId: 'uid_user',
    pnl: -50,
    date: Date.UTC(2026, 10, 23, 23, 30, 0),
    closeTimeUtc: Date.UTC(2026, 10, 24, 1, 15, 0),
  });
  const day2AfterOvernight = computeCompetitionAnalytics(
    arena,
    [day1Trade1, day1Trade2, overnightTrade],
    {
      participantUid: 'uid_user',
      nowMs: Date.UTC(2026, 10, 24, 2, 0, 0),
    }
  );
  assert.equal(day2AfterOvernight.accountObjectives.todayStartingBalance, 4875, 'Day 1 ending balance unchanged');
  assert.equal(day2AfterOvernight.accountObjectives.todayRealizedPnl, -50, 'Overnight close attributed to Day 2');
  assert.equal(day2AfterOvernight.accountObjectives.dailyDrawdownUsed, 50);
  assert.equal(day2AfterOvernight.accountObjectives.dailyDrawdownRemaining, 150);

  // Scenario 6: User timezone != competition timezone (America/New_York EST = UTC-5 in Nov)
  const nyArena = makeArena({ timezone: 'America/New_York', startingCapital: 5000, dailyDrawdownAmount: 200 });
  // 2026-11-24T03:00:00Z is 2026-11-23 22:00 EST (still Nov 23 in NY!)
  const lateNyTrade = makeTrade({
    id: 'ny_late',
    userId: 'uid_user',
    pnl: -100,
    date: Date.UTC(2026, 11, 24, 3, 0, 0),
    closeTimeUtc: Date.UTC(2026, 11, 24, 3, 0, 0),
  });
  // At 2026-11-24T04:30:00Z (2026-11-23 23:30 EST) -> STILL Nov 23 in NY
  const nyNov23 = computeCompetitionAnalytics(nyArena, [lateNyTrade], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 4, 30, 0), // Note: Date.UTC month is 0-indexed: 10 = Nov!
  });
  // Fix month index on lateNyTrade: Date.UTC(2026, 10, 24, 3, 0, 0) = Nov 24!
  lateNyTrade.date = Date.UTC(2026, 10, 24, 3, 0, 0);
  lateNyTrade.closeTimeUtc = Date.UTC(2026, 10, 24, 3, 0, 0);

  const nySameDay = computeCompetitionAnalytics(nyArena, [lateNyTrade], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 4, 30, 0), // Nov 23 23:30 EST
  });
  assert.equal(nySameDay.accountObjectives.snapshotDateKey, '2026-11-23');
  assert.equal(nySameDay.accountObjectives.dailyDrawdownUsed, 100);

  // At 2026-11-24T05:05:00Z (Nov 24 00:05 EST) -> New NY day! Reset!
  const nyNextDay = computeCompetitionAnalytics(nyArena, [lateNyTrade], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 5, 5, 0),
  });
  assert.equal(nyNextDay.accountObjectives.snapshotDateKey, '2026-11-24');
  assert.equal(nyNextDay.accountObjectives.todayStartingBalance, 4900);
  assert.equal(nyNextDay.accountObjectives.dailyDrawdownUsed, 0);
  assert.equal(nyNextDay.accountObjectives.dailyDrawdownRemaining, 200);
  assert.ok(nyNov23); // satisfy unused check if needed

  // Scenario 7: DST transitions in America/New_York
  // Spring forward: 2026-03-08 (23-hour day: EST UTC-5 -> EDT UTC-4 at 02:00)
  const springStart = Date.UTC(2026, 2, 8, 12, 0, 0); // Mar 8 08:00 EDT
  const springNextMidnight = getCompetitionNextResetTimestampMs(springStart, 'America/New_York');
  assert.equal(getCompetitionDateKey(springNextMidnight, 'America/New_York'), '2026-03-09');
  assert.equal(getCompetitionDateKey(springNextMidnight - 1000, 'America/New_York'), '2026-03-08');
  assert.equal(springNextMidnight, Date.UTC(2026, 2, 9, 4, 0, 0)); // Mar 9 00:00 EDT = 04:00Z

  // Fall back: 2026-11-01 (25-hour day: EDT UTC-4 -> EST UTC-5 at 02:00)
  const fallStart = Date.UTC(2026, 10, 1, 12, 0, 0); // Nov 1 07:00 EST
  const fallNextMidnight = getCompetitionNextResetTimestampMs(fallStart, 'America/New_York');
  assert.equal(getCompetitionDateKey(fallNextMidnight, 'America/New_York'), '2026-11-02');
  assert.equal(getCompetitionDateKey(fallNextMidnight - 1000, 'America/New_York'), '2026-11-01');
  assert.equal(fallNextMidnight, Date.UTC(2026, 10, 2, 5, 0, 0)); // Nov 2 00:00 EST = 05:00Z

  // Scenario 8: Zero-trade new day after a historical daily breach
  const day1BreachTrade = makeTrade({
    id: 'd1_breach',
    userId: 'uid_user',
    pnl: -250,
    date: Date.UTC(2026, 10, 23, 12, 0, 0),
    closeTimeUtc: Date.UTC(2026, 10, 23, 12, 30, 0),
  });
  const day2ZeroTrade = computeCompetitionAnalytics(arena, [day1BreachTrade], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 10, 0, 0),
  });
  assert.equal(day2ZeroTrade.accountObjectives.isDailyBreached, false, 'New day resets daily breach status');
  assert.equal(day2ZeroTrade.accountObjectives.hasHistoricalDailyBreach, true, 'Historical breach preserved for compliance');
  assert.equal(day2ZeroTrade.accountObjectives.dailyDrawdownUsed, 0);
  assert.equal(day2ZeroTrade.accountObjectives.dailyDrawdownRemaining, 200);
  const compliance = computeParticipantDrawdownCompliance([day1BreachTrade], arena);
  assert.equal(compliance.dailyDrawdownRespected, false);

  // Scenario 9: Open position with floating unrealized loss on Day 2 (does NOT alter realized Net P&L or Win/Loss)
  const day2OpenTrade = makeTrade({
    id: 'd2_open',
    userId: 'uid_user',
    result: 'PENDING',
    status: 'open' as any,
    pnl: undefined,
    unrealizedPnl: -80,
    date: Date.UTC(2026, 10, 24, 9, 0, 0),
  });
  const day2WithOpen = computeCompetitionAnalytics(arena, [day1Trade1, day1Trade2, day2OpenTrade], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 10, 0, 0),
  });
  assert.equal(day2WithOpen.summary.netPnl, -125, 'Open position must not alter closed Net P&L');
  assert.equal(day2WithOpen.accountObjectives.currentBalance, 4875);
  assert.equal(day2WithOpen.accountObjectives.currentEquity, 4795);
  assert.equal(day2WithOpen.accountObjectives.dailyDrawdownUsed, 80);
  assert.equal(day2WithOpen.accountObjectives.dailyDrawdownRemaining, 120);

  // Scenario 10: Intraday breach followed by partial recovery on the same day
  const d2BigLoss = makeTrade({
    id: 'd2_big_loss',
    userId: 'uid_user',
    pnl: -250,
    date: Date.UTC(2026, 10, 24, 9, 0, 0),
    closeTimeUtc: Date.UTC(2026, 10, 24, 9, 30, 0),
  });
  const d2PartialWin = makeTrade({
    id: 'd2_partial_win',
    userId: 'uid_user',
    pnl: 100,
    result: 'WIN',
    date: Date.UTC(2026, 10, 24, 11, 0, 0),
    closeTimeUtc: Date.UTC(2026, 10, 24, 11, 30, 0),
  });
  const d2RecoveredAfterBreach = computeCompetitionAnalytics(arena, [d2BigLoss, d2PartialWin], {
    participantUid: 'uid_user',
    nowMs: Date.UTC(2026, 10, 24, 12, 0, 0),
  });
  assert.equal(d2RecoveredAfterBreach.dailyDrawdownState.maxIntradayDrawdownToday, 250);
  assert.equal(d2RecoveredAfterBreach.accountObjectives.isDailyBreached, true);

  console.log('✓ Test 2 Passed: All 10 Daily Drawdown & Timezone/DST Reset Scenarios Verified');
}

console.log('ALL AUDIT & DRAWDOWN TESTS PASSED!');
