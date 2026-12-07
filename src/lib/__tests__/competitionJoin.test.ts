import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { arrayUnion, deleteField, serverTimestamp, Timestamp } from 'firebase/firestore';
import { sanitizeForFirestore } from '../firestoreSanitizer';
import {
  ArenaJoinError,
  classifyCompetitionJoinEligibility,
  executeJoinByCode,
  isValidInvitationCodeFormat,
  normalizeInvitationCode,
  type ArenaInviteIndexDoc,
  type ArenaJoinAdapter,
} from '../arenaJoinEngine';
import {
  clearServerJoinRateLimitForTests,
  createArenaRouter,
} from '../../server/arenaRoutes';
import type { Arena, ArenaMember } from '../../types';

// ============================================================================
// 1. In-Memory Firestore + Security Rules Simulator (mirrors firestore.rules)
// ============================================================================
class SimulatedFirestoreRulesEnv {
  public arenas = new Map<string, Arena>();
  public invites = new Map<string, ArenaInviteIndexDoc>();
  public currentTimeMs = Date.now();
  public publicTransactionCount = 0;
  public privateSelfJoinWriteCount = 0;
  public simulateLookupPermissionDenied = false;
  public simulateNetworkUnavailable = false;
  public dispatchedEvents: Array<{ arenaId: string; userId: string }> = [];

  seedArena(arena: Arena, indexInvite: boolean = true) {
    this.arenas.set(arena.id, structuredClone(arena));
    if (indexInvite) {
      this.invites.set(arena.code, {
        arenaId: arena.id,
        code: arena.code,
        ownerId: arena.ownerId,
        visibility: arena.visibility,
        status: arena.status,
        state: arena.state,
        endDate: arena.endDate,
        maxMembers: arena.maxMembers,
        registrationClosed: (arena as any).registrationClosed,
      });
    }
  }

  private mkFirebaseError(code: string, message: string): Error & { code: string } {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }

  private canViewArenaDoc(data: Arena, uid: string | null): boolean {
    if (!uid) return false;
    return (
      data.visibility === 'public' ||
      data.ownerId === uid ||
      (Array.isArray(data.memberIds) && data.memberIds.includes(uid))
    );
  }

  private assertSelfJoinRule(prev: Arena, next: Arena, uid: string | null, affectedTopKeys: string[]) {
    if (!uid) throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
    const allowedTop = new Set(['members', 'memberIds', 'activities', 'updatedAt']);
    if (!affectedTopKeys.every((k) => allowedTop.has(k))) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (unexpected fields).');
    }
    if (next.ownerId !== prev.ownerId) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (ownerId immutable).');
    }
    if (prev.status === 'completed' || prev.status === 'closed') {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (status closed).');
    }
    if (prev.state === 'ENDED' || prev.state === 'CANCELLED' || prev.state === 'ARCHIVED') {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (state ended).');
    }
    if ((prev as any).registrationClosed === true) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (registration closed).');
    }
    if (prev.endDate && prev.endDate <= this.currentTimeMs) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (expired).');
    }
    const prevMemberIds = Array.isArray(prev.memberIds) ? prev.memberIds : [];
    if (prev.maxMembers && prev.maxMembers > 0 && prevMemberIds.length >= prev.maxMembers) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (capacity full).');
    }
    if (prevMemberIds.includes(uid)) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (duplicate memberIds).');
    }
    const prevMember = prev.members?.[uid];
    if (
      prevMember &&
      (['accepted', 'removed', 'banned', 'disqualified'].includes(String(prevMember.status)) ||
        prevMember.isDisqualified === true ||
        prevMember.complianceStatus === 'DISQUALIFIED')
    ) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (blocked member status).');
    }

    const nextMemberIds = Array.isArray(next.memberIds) ? next.memberIds : [];
    if (
      !prevMemberIds.every((id) => nextMemberIds.includes(id)) ||
      nextMemberIds.length !== prevMemberIds.length + 1 ||
      !nextMemberIds.includes(uid)
    ) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (invalid memberIds diff).');
    }

    const prevKeys = Object.keys(prev.members || {});
    const nextKeys = Object.keys(next.members || {});
    const changedMemberKeys = nextKeys.filter(
      (k) => JSON.stringify(prev.members?.[k]) !== JSON.stringify(next.members?.[k])
    );
    if (changedMemberKeys.length !== 1 || changedMemberKeys[0] !== uid || prevKeys.some((k) => !nextKeys.includes(k))) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (members map tamper).');
    }
    const nextSelf = next.members?.[uid];
    if (
      !nextSelf ||
      nextSelf.userId !== uid ||
      nextSelf.status !== 'accepted' ||
      nextSelf.role !== 'member' ||
      nextSelf.isDisqualified !== false ||
      nextSelf.complianceStatus !== 'ACTIVE'
    ) {
      throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions (invalid self member shape).');
    }
  }

  createAdapterForUser(
    uid: string | null,
    opts?: { token?: string | null; serverPrecheck?: ArenaJoinAdapter['callServerJoinEndpoint'] }
  ): ArenaJoinAdapter {
    const rateCounts = new Map<string, number>();

    return {
      getCurrentUid: () => uid,
      getIdToken: async () => (opts && 'token' in opts ? opts.token! : uid ? `tok_${uid}` : null),
      now: () => this.currentTimeMs,
      checkLocalRateLimit: (key) => {
        if ((rateCounts.get(key) || 0) >= 5) {
          throw new Error('Too many invalid join attempts. Please wait 5 minutes before trying again.');
        }
      },
      recordLocalFailure: (key) => {
        rateCounts.set(key, (rateCounts.get(key) || 0) + 1);
      },
      recordLocalSuccess: (key) => {
        rateCounts.delete(key);
      },
      callServerJoinEndpoint:
        opts?.serverPrecheck ||
        (async ({ code }) => ({
          status: 200,
          success: true,
          mode: 'client_transaction',
          normalizedCode: code,
        })),
      getInviteByCode: async (cleanCode) => {
        if (this.simulateNetworkUnavailable) {
          throw this.mkFirebaseError('unavailable', 'Firestore backend unavailable.');
        }
        if (this.simulateLookupPermissionDenied) {
          throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
        }
        if (!uid) throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
        return this.invites.get(cleanCode) || null;
      },
      findPublicArenaByCode: async (cleanCode) => {
        if (this.simulateNetworkUnavailable) {
          throw this.mkFirebaseError('unavailable', 'Firestore backend unavailable.');
        }
        if (this.simulateLookupPermissionDenied) {
          throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
        }
        if (!uid) throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
        for (const arena of this.arenas.values()) {
          if (arena.code === cleanCode && arena.visibility === 'public') {
            return structuredClone(arena);
          }
        }
        return null;
      },
      getArenaById: async (arenaId) => {
        if (this.simulateNetworkUnavailable) {
          throw this.mkFirebaseError('unavailable', 'Firestore backend unavailable.');
        }
        const arena = this.arenas.get(arenaId);
        if (!arena) return null;
        if (!this.canViewArenaDoc(arena, uid)) {
          throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
        }
        return structuredClone(arena);
      },
      runPublicJoinTransaction: async ({ arenaId, userId, member, joinActivity, nowMs }) => {
        this.publicTransactionCount += 1;
        const current = this.arenas.get(arenaId);
        if (!current) {
          throw new ArenaJoinError('INVALID_CODE', 'tx_missing', undefined, { arenaId });
        }
        if (!this.canViewArenaDoc(current, uid)) {
          throw this.mkFirebaseError('permission-denied', 'Missing or insufficient permissions.');
        }
        const eligibility = classifyCompetitionJoinEligibility(current, userId, nowMs);
        if (!eligibility.eligible) {
          throw new ArenaJoinError(eligibility.category, 'tx_eligibility', eligibility.message, { arenaId });
        }
        const next: Arena = {
          ...structuredClone(current),
          members: {
            ...(current.members || {}),
            [userId]: structuredClone(member),
          },
          memberIds: Array.from(new Set([...(current.memberIds || []), userId])),
          activities: [joinActivity, ...(current.activities || [])].slice(0, 50),
          updatedAt: nowMs,
        };
        this.assertSelfJoinRule(current, next, uid, ['members', 'memberIds', 'activities', 'updatedAt']);
        this.arenas.set(arenaId, next);
        return structuredClone(next);
      },
      performAtomicSelfJoinWrite: async ({ arenaId, userId, member, joinActivity, nowMs }) => {
        this.privateSelfJoinWriteCount += 1;
        const current = this.arenas.get(arenaId);
        if (!current) {
          throw this.mkFirebaseError('not-found', 'No document to update.');
        }
        const next: Arena = {
          ...structuredClone(current),
          members: {
            ...(current.members || {}),
            [userId]: structuredClone(member),
          },
          memberIds: Array.from(new Set([...(current.memberIds || []), userId])),
          activities: [joinActivity, ...(current.activities || [])].slice(0, 50),
          updatedAt: nowMs,
        };
        this.assertSelfJoinRule(current, next, uid, ['members', 'memberIds', 'activities', 'updatedAt']);
        this.arenas.set(arenaId, next);
      },
      dispatchJoinedEvent: (arena, member) => {
        this.dispatchedEvents.push({ arenaId: arena.id, userId: member.userId });
      },
      logDiagnostic: () => {},
    };
  }
}

function makeSampleArena(overrides: Partial<Arena> & { registrationClosed?: boolean } = {}): Arena {
  const now = Date.now();
  return {
    id: overrides.id || 'arena_1',
    name: overrides.name || 'Test Championship',
    description: 'Testing join workflow',
    visibility: overrides.visibility || 'public',
    code: overrides.code || '4827',
    ownerId: overrides.ownerId || 'user_1_host',
    createdAt: now - 3600_000,
    updatedAt: now - 3600_000,
    startDate: now - 3600_000,
    endDate: now + 7 * 86400_000,
    durationDays: 7,
    status: 'active',
    state: 'LIVE',
    competitionMode: 'TOTAL_R',
    scoringMode: 'TOTAL_R',
    startingMode: 'Normalized R',
    privacyMode: 'Standard',
    fairPlayMode: 'Fair Play',
    startingBalance: 10000,
    startingCapital: 10000,
    originalStartingCapital: 10000,
    allowedMarkets: [],
    allowedStrategies: [],
    allowedSessions: [],
    allowedDirections: [],
    members: {
      [overrides.ownerId || 'user_1_host']: {
        userId: overrides.ownerId || 'user_1_host',
        joinedAt: now - 3600_000,
        status: 'accepted',
        role: 'owner',
        displayName: 'Host Trader',
        sharingPermissions: {
          profile: true,
          performance: true,
          tradeDetails: true,
          research: true,
          psychology: true,
          screenshots: true,
        },
        stats: {
          netPnl: 0,
          roi: 0,
          totalR: 0,
          avgR: 0,
          winRate: 0,
          profitFactor: 0,
          maxDrawdown: 0,
          tradeCount: 0,
          winCount: 0,
          lossCount: 0,
          breakEvenCount: 0,
          highestSingleTrade: 0,
          worstSingleLoss: 0,
          avgWin: 0,
          avgLoss: 0,
          winStreak: 0,
          maxWinStreak: 0,
          ruleAdherenceAvg: 100,
          journalCompletionRate: 100,
          score: 0,
          qualified: false,
        },
      },
    },
    memberIds: [overrides.ownerId || 'user_1_host'],
    challenges: [],
    auditTrail: [],
    activities: [],
    settings: {
      fairPlayEnabled: true,
      compositeWeights: {
        rPerformance: 40,
        riskDiscipline: 20,
        ruleAdherence: 15,
        consistency: 10,
        execution: 10,
        journalCompletion: 5,
      },
    },
    ...overrides,
  };
}

// ============================================================================
// 2. Test Suites
// ============================================================================
describe('Firestore Sanitizer Sentinel Preservation', () => {
  it('preserves arrayUnion, serverTimestamp, deleteField, and Timestamp while stripping undefined fields', () => {
    const au = arrayUnion('user_2');
    const st = serverTimestamp();
    const df = deleteField();
    const ts = Timestamp.fromMillis(1700000000000);

    const sanitized = sanitizeForFirestore({
      'members.user_2': {
        userId: 'user_2',
        displayName: 'Aarushi',
        photoURL: undefined,
      },
      memberIds: au,
      updatedAt: st,
      legacyField: df,
      serverTs: ts,
    });

    assert.equal(sanitized.memberIds, au);
    assert.equal(sanitized.updatedAt, st);
    assert.equal(sanitized.legacyField, df);
    assert.equal(sanitized.serverTs, ts);
    assert.equal('photoURL' in sanitized['members.user_2'], false);
    assert.equal(sanitized['members.user_2'].displayName, 'Aarushi');
  });
});

describe('Invitation Code Normalization & Format Validation', () => {
  it('preserves leading zeros and normalizes case/whitespace safely', () => {
    assert.equal(normalizeInvitationCode(' 0047 '), '0047');
    assert.equal(normalizeInvitationCode('0 0 0 9'), '0009');
    assert.equal(normalizeInvitationCode(' tv-x8k2 '), 'TV-X8K2');
    assert.equal(isValidInvitationCodeFormat('0047'), true);
    assert.equal(isValidInvitationCodeFormat('TV-X8K2'), true);
    assert.equal(isValidInvitationCodeFormat('123'), false);
    assert.equal(isValidInvitationCodeFormat('BAD$CODE'), false);
  });
});

describe('Competition Join End-to-End Scenarios (Tests A–E)', () => {
  let env: SimulatedFirestoreRulesEnv;

  beforeEach(() => {
    env = new SimulatedFirestoreRulesEnv();
  });

  it('Test A — Public Competition Join via Code succeeds across multiple users and enables reading', async () => {
    const publicArena = makeSampleArena({
      id: 'pub_arena_1',
      name: 'Public Alpha Cup',
      visibility: 'public',
      code: '4827',
      ownerId: 'user_1_host',
    });
    env.seedArena(publicArena, true);

    const joined = await executeJoinByCode(
      { userId: 'user_2', code: ' 4827 ', userProfile: { fullName: 'Aarushi Verma' } },
      env.createAdapterForUser('user_2')
    );

    assert.equal(joined.id, 'pub_arena_1');
    assert.equal(joined.memberIds.includes('user_2'), true);
    assert.equal(joined.members['user_2'].status, 'accepted');
    assert.equal(joined.members['user_2'].role, 'member');
    assert.equal(env.publicTransactionCount, 1);
    assert.equal(env.dispatchedEvents.length, 1);

    // Fallback discovery when arena_invites doc is missing on legacy public competition
    const legacyPublic = makeSampleArena({
      id: 'pub_legacy_2',
      visibility: 'public',
      code: '0192',
      ownerId: 'user_1_host',
    });
    env.seedArena(legacyPublic, false);
    const joinedLegacy = await executeJoinByCode(
      { userId: 'user_3', code: '0192', userProfile: { fullName: 'Dhiraj Kumar' } },
      env.createAdapterForUser('user_3')
    );
    assert.equal(joinedLegacy.id, 'pub_legacy_2');
    assert.equal(joinedLegacy.memberIds.includes('user_3'), true);
  });

  it('Test B — Private Competition Join via Leading-Zero Code ("0047") preserves unauthorized isolation', async () => {
    const privateArena = makeSampleArena({
      id: 'priv_arena_1',
      name: 'Private Quant League',
      visibility: 'private',
      code: '0047',
      ownerId: 'user_1_host',
    });
    env.seedArena(privateArena, true);

    // Before joining, User 2 and User 3 cannot read the private arena document
    await assert.rejects(
      () => env.createAdapterForUser('user_2').getArenaById('priv_arena_1'),
      (err: any) => err?.code === 'permission-denied'
    );
    await assert.rejects(
      () => env.createAdapterForUser('user_3').getArenaById('priv_arena_1'),
      (err: any) => err?.code === 'permission-denied'
    );

    // User 3 joins using leading-zero invitation code " 0047 "
    const joined = await executeJoinByCode(
      { userId: 'user_3', code: ' 0047 ', userProfile: { fullName: 'Dhiraj Kumar' } },
      env.createAdapterForUser('user_3')
    );

    assert.equal(joined.id, 'priv_arena_1');
    assert.equal(joined.memberIds.includes('user_3'), true);
    assert.equal(joined.members['user_3'].status, 'accepted');
    assert.equal(env.privateSelfJoinWriteCount, 1);

    // User 3 CAN now read the private arena, while User 2 STILL cannot
    const readByUser3 = await env.createAdapterForUser('user_3').getArenaById('priv_arena_1');
    assert.equal(readByUser3?.id, 'priv_arena_1');
    await assert.rejects(
      () => env.createAdapterForUser('user_2').getArenaById('priv_arena_1'),
      (err: any) => err?.code === 'permission-denied'
    );
  });

  it('Test C — Invalid Code shows clear invalid-code error', async () => {
    const publicArena = makeSampleArena({ id: 'pub_1', visibility: 'public', code: '4827' });
    env.seedArena(publicArena, true);

    await assert.rejects(
      () =>
        executeJoinByCode(
          { userId: 'user_2', code: '9999', userProfile: { fullName: 'Aarushi' } },
          env.createAdapterForUser('user_2')
        ),
      (err: any) =>
        err instanceof ArenaJoinError &&
        err.category === 'INVALID_CODE' &&
        err.message === 'This invitation code is incorrect or does not exist.'
    );
  });

  it('Test D — Duplicate Join & Concurrent Double-Click prevent duplicate membership', async () => {
    const publicArena = makeSampleArena({ id: 'pub_dup', visibility: 'public', code: '5511' });
    const privateArena = makeSampleArena({ id: 'priv_dup', visibility: 'private', code: '0088' });
    env.seedArena(publicArena, true);
    env.seedArena(privateArena, true);

    // Concurrent double-click on public competition shares single in-flight transaction
    const user2Adapter = env.createAdapterForUser('user_2');
    const [res1, res2] = await Promise.all([
      executeJoinByCode({ userId: 'user_2', code: '5511', userProfile: { fullName: 'Aarushi' } }, user2Adapter),
      executeJoinByCode({ userId: 'user_2', code: '5511', userProfile: { fullName: 'Aarushi' } }, user2Adapter),
    ]);
    assert.equal(res1.id, 'pub_dup');
    assert.equal(res2.id, 'pub_dup');
    assert.equal(env.publicTransactionCount, 1);
    assert.equal(env.arenas.get('pub_dup')?.memberIds.filter((id) => id === 'user_2').length, 1);

    // Sequential duplicate join on public competition -> ALREADY_JOINED
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '5511' }, user2Adapter),
      (err: any) =>
        err instanceof ArenaJoinError &&
        err.category === 'ALREADY_JOINED' &&
        err.message === 'You have already joined this competition.'
    );

    // Sequential duplicate join on private competition -> ALREADY_JOINED
    const user3Adapter = env.createAdapterForUser('user_3');
    await executeJoinByCode({ userId: 'user_3', code: '0088', userProfile: { fullName: 'Dhiraj' } }, user3Adapter);
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_3', code: '0088' }, user3Adapter),
      (err: any) =>
        err instanceof ArenaJoinError &&
        err.category === 'ALREADY_JOINED' &&
        err.message === 'You have already joined this competition.'
    );
  });

  it('Test E — Security & Failure Cases: auth, permission-denied clarity, ended, not-joinable, capacity, DQ, removed, network', async () => {
    // 1. Unauthenticated user cannot join
    env.seedArena(makeSampleArena({ id: 'pub_e1', visibility: 'public', code: '3344' }), true);
    await assert.rejects(
      () =>
        executeJoinByCode(
          { userId: 'user_2', code: '3344' },
          env.createAdapterForUser(null, { token: null })
        ),
      (err: any) => err instanceof ArenaJoinError && err.category === 'UNAUTHENTICATED'
    );

    // 2. Permission denied on lookup is NEVER masked as "Invalid Code"
    env.simulateLookupPermissionDenied = true;
    await assert.rejects(
      () =>
        executeJoinByCode(
          { userId: 'user_2', code: '3344' },
          env.createAdapterForUser('user_2')
        ),
      (err: any) =>
        err instanceof ArenaJoinError &&
        err.category === 'PERMISSION_DENIED' &&
        err.message === 'Unable to authorize this join request. Please try again.'
    );
    env.simulateLookupPermissionDenied = false;

    // 3. Network unavailable is NEVER masked as "Invalid Code"
    env.simulateNetworkUnavailable = true;
    await assert.rejects(
      () =>
        executeJoinByCode(
          { userId: 'user_2', code: '3344' },
          env.createAdapterForUser('user_2')
        ),
      (err: any) => err instanceof ArenaJoinError && err.category === 'NETWORK_ERROR'
    );
    env.simulateNetworkUnavailable = false;

    // 4. Ended competition
    env.seedArena(
      makeSampleArena({ id: 'ended_1', visibility: 'public', code: '7711', status: 'completed', state: 'ENDED' }),
      true
    );
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '7711' }, env.createAdapterForUser('user_2')),
      (err: any) =>
        err instanceof ArenaJoinError &&
        err.category === 'COMPETITION_ENDED' &&
        err.message === 'This competition has already ended.'
    );

    // 5. Not joinable yet / closed registration
    env.seedArena(
      makeSampleArena({ id: 'closed_reg', visibility: 'public', code: '7722', registrationClosed: true }),
      true
    );
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '7722' }, env.createAdapterForUser('user_2')),
      (err: any) =>
        err instanceof ArenaJoinError &&
        err.category === 'NOT_JOINABLE' &&
        err.message === 'This competition is not accepting participants currently.'
    );

    // 6. Capacity full
    env.seedArena(makeSampleArena({ id: 'full_1', visibility: 'public', code: '7733', maxMembers: 1 }), true);
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '7733' }, env.createAdapterForUser('user_2')),
      (err: any) => err instanceof ArenaJoinError && err.category === 'COMPETITION_FULL'
    );

    // 7. Removed member cannot rejoin via public OR private code
    const removedHostArena = makeSampleArena({ id: 'rem_1', visibility: 'private', code: '0033' });
    removedHostArena.members['user_2'] = {
      ...(removedHostArena.members['user_1_host'] as ArenaMember),
      userId: 'user_2',
      role: 'member',
      status: 'removed',
    };
    env.seedArena(removedHostArena, true);
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '0033' }, env.createAdapterForUser('user_2')),
      (err: any) =>
        err instanceof ArenaJoinError &&
        (err.category === 'REMOVED' || err.category === 'PERMISSION_DENIED')
    );

    // 8. Disqualified member cannot rejoin
    const dqArena = makeSampleArena({ id: 'dq_1', visibility: 'public', code: '7744' });
    dqArena.members['user_2'] = {
      ...(dqArena.members['user_1_host'] as ArenaMember),
      userId: 'user_2',
      role: 'member',
      status: 'disqualified' as any,
      isDisqualified: true,
      complianceStatus: 'DISQUALIFIED',
    };
    env.seedArena(dqArena, true);
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '7744' }, env.createAdapterForUser('user_2')),
      (err: any) => err instanceof ArenaJoinError && err.category === 'DISQUALIFIED'
    );

    // 9. Deleted competition referenced by stale invite index
    env.invites.set('6655', { arenaId: 'missing_doc', code: '6655', visibility: 'public' });
    await assert.rejects(
      () => executeJoinByCode({ userId: 'user_2', code: '6655' }, env.createAdapterForUser('user_2')),
      (err: any) => err instanceof ArenaJoinError && err.category === 'INVALID_CODE'
    );
  });
});

describe('Express /api/arena/join-by-code Route Verification', () => {
  beforeEach(() => {
    clearServerJoinRateLimitForTests();
  });

  async function invokeRouter(
    router: express.Router,
    opts: { token?: string; body: Record<string, any> }
  ): Promise<{ status: number; data: any }> {
    const app = express();
    app.use(express.json());
    app.use('/api/arena', router);

    return await new Promise((resolve, reject) => {
      const server = http.createServer(app);
      server.listen(0, '127.0.0.1', async () => {
        try {
          const addr = server.address() as any;
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
          const resp = await fetch(`http://127.0.0.1:${addr.port}/api/arena/join-by-code`, {
            method: 'POST',
            headers,
            body: JSON.stringify(opts.body),
          });
          const data = await resp.json().catch(() => ({}));
          resolve({ status: resp.status, data });
        } catch (err) {
          reject(err);
        } finally {
          server.close();
        }
      });
    });
  }

  it('rejects unauthenticated and UID-spoofed requests, and falls back cleanly on Starter Tier IAM', async () => {
    const iamDeniedDb = {
      collection: () => ({
        doc: () => ({
          get: async () => {
            const err: any = new Error('7 PERMISSION_DENIED: Missing or insufficient permissions');
            err.code = 7;
            throw err;
          },
        }),
      }),
    };

    const router = createArenaRouter({
      verifyIdToken: async (token) => (token === 'valid_u2' ? { uid: 'user_2', name: 'Aarushi' } : null),
      firestoreDb: iamDeniedDb,
    });

    // Missing auth -> 401
    const unauthRes = await invokeRouter(router, { body: { code: '0047', userId: 'user_2' } });
    assert.equal(unauthRes.status, 401);
    assert.equal(unauthRes.data.code, 'UNAUTHENTICATED');

    // Spoofed userId -> 403
    const mismatchRes = await invokeRouter(router, {
      token: 'valid_u2',
      body: { code: '0047', userId: 'user_999' },
    });
    assert.equal(mismatchRes.status, 403);
    assert.equal(mismatchRes.data.code, 'UID_MISMATCH');

    // Valid leading-zero code + Starter Tier IAM fallback -> 200 client_transaction
    const okRes = await invokeRouter(router, {
      token: 'valid_u2',
      body: { code: ' 0047 ', userId: 'user_2' },
    });
    assert.equal(okRes.status, 200);
    assert.equal(okRes.data.success, true);
    assert.equal(okRes.data.mode, 'client_transaction');
    assert.equal(okRes.data.normalizedCode, '0047');

    // 5 invalid code format attempts -> 6th hits 429 RATE_LIMITED
    for (let i = 0; i < 5; i++) {
      const bad = await invokeRouter(router, {
        token: 'valid_u2',
        body: { code: '12', userId: 'user_2' },
      });
      assert.equal(bad.status, 400);
    }
    const locked = await invokeRouter(router, {
      token: 'valid_u2',
      body: { code: '0047', userId: 'user_2' },
    });
    assert.equal(locked.status, 429);
    assert.equal(locked.data.code, 'RATE_LIMITED');
  });

  it('executes authoritative server_transaction join when Admin IAM is available', async () => {
    const store = new Map<string, Arena>([
      ['priv_srv_1', makeSampleArena({ id: 'priv_srv_1', visibility: 'private', code: '0047' })],
    ]);
    const inviteStore = new Map<string, any>([
      ['0047', { arenaId: 'priv_srv_1', code: '0047', visibility: 'private' }],
    ]);

    const mockAdminDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => ({
          id: docId,
          get: async () => {
            const data = colName === 'arena_invites' ? inviteStore.get(docId) : store.get(docId);
            return { exists: Boolean(data), id: docId, data: () => structuredClone(data) };
          },
        }),
        where: () => ({
          where: () => ({
            limit: () => ({
              get: async () => ({ empty: true, docs: [] }),
            }),
          }),
        }),
      }),
      runTransaction: async (fn: any) => {
        const tx = {
          get: async (ref: any) => {
            const data = store.get(ref.id);
            return { exists: Boolean(data), id: ref.id, data: () => structuredClone(data) };
          },
          update: (ref: any, payload: Record<string, any>) => {
            const prev = structuredClone(store.get(ref.id)!);
            for (const [k, v] of Object.entries(payload)) {
              if (k.startsWith('members.')) {
                const uid = k.slice('members.'.length);
                prev.members[uid] = v;
              } else if (k === 'memberIds') {
                const els = (v as any)?._elements || [];
                prev.memberIds = Array.from(new Set([...prev.memberIds, ...els]));
              } else {
                (prev as any)[k] = v;
              }
            }
            store.set(ref.id, prev);
          },
        };
        return await fn(tx);
      },
    };

    const router = createArenaRouter({
      verifyIdToken: async (token) => (token === 'valid_u3' ? { uid: 'user_3', name: 'Dhiraj' } : null),
      firestoreDb: mockAdminDb,
    });

    const firstJoin = await invokeRouter(router, {
      token: 'valid_u3',
      body: { code: '0047', userId: 'user_3', userProfile: { fullName: 'Dhiraj Kumar' } },
    });
    assert.equal(firstJoin.status, 200);
    assert.equal(firstJoin.data.mode, 'server_transaction');
    assert.equal(firstJoin.data.joined, true);
    assert.equal(firstJoin.data.arena.memberIds.includes('user_3'), true);

    const dupJoin = await invokeRouter(router, {
      token: 'valid_u3',
      body: { code: '0047', userId: 'user_3' },
    });
    assert.equal(dupJoin.status, 409);
    assert.equal(dupJoin.data.code, 'ALREADY_JOINED');
  });
});
