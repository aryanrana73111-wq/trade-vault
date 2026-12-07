import { v4 as uuidv4 } from 'uuid';
import type { Arena, ArenaMember, CompetitionActivity, ParticipantStats } from '@/types';

export type ArenaJoinErrorCategory =
  | 'INVALID_CODE'
  | 'ALREADY_JOINED'
  | 'COMPETITION_ENDED'
  | 'NOT_JOINABLE'
  | 'COMPETITION_FULL'
  | 'PERMISSION_DENIED'
  | 'UNAUTHENTICATED'
  | 'DISQUALIFIED'
  | 'REMOVED'
  | 'RATE_LIMITED'
  | 'NETWORK_ERROR';

export const JOIN_ERROR_MESSAGES: Record<ArenaJoinErrorCategory, string> = {
  INVALID_CODE: 'This invitation code is incorrect or does not exist.',
  ALREADY_JOINED: 'You have already joined this competition.',
  COMPETITION_ENDED: 'This competition has already ended.',
  NOT_JOINABLE: 'This competition is not accepting participants currently.',
  COMPETITION_FULL: 'This competition has reached its participant limit.',
  PERMISSION_DENIED: 'Unable to authorize this join request. Please try again.',
  UNAUTHENTICATED: 'Please sign in to join a competition.',
  DISQUALIFIED: 'You have been disqualified from this competition and cannot rejoin.',
  REMOVED: 'You were removed from this competition and cannot rejoin.',
  RATE_LIMITED: 'Too many invalid invite code attempts. Please wait before trying again.',
  NETWORK_ERROR: 'Unable to connect right now. Please check your connection and try again.',
};

export interface ArenaJoinDiagnostics {
  category: ArenaJoinErrorCategory;
  stage: string;
  normalizedCode?: string;
  arenaId?: string | null;
  firebaseCode?: string;
  internalDetail?: string;
}

export class ArenaJoinError extends Error {
  public readonly category: ArenaJoinErrorCategory;
  public readonly stage: string;
  public readonly diagnostics: ArenaJoinDiagnostics;

  constructor(
    category: ArenaJoinErrorCategory,
    stage: string,
    customMessage?: string,
    diagnostics?: Partial<ArenaJoinDiagnostics>
  ) {
    super(customMessage || JOIN_ERROR_MESSAGES[category]);
    this.name = 'ArenaJoinError';
    this.category = category;
    this.stage = stage;
    this.diagnostics = {
      category,
      stage,
      normalizedCode: diagnostics?.normalizedCode,
      arenaId: diagnostics?.arenaId,
      firebaseCode: diagnostics?.firebaseCode,
      internalDetail: diagnostics?.internalDetail,
    };
  }
}

export function normalizeInvitationCode(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidInvitationCodeFormat(code: string): boolean {
  return Boolean(code && code.length >= 4 && code.length <= 16 && /^[A-Z0-9_-]+$/.test(code));
}

export function createInitialJoinMemberStats(): ParticipantStats {
  return {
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
  };
}

export interface JoinEligibilityResult {
  eligible: boolean;
  category?: ArenaJoinErrorCategory;
  message?: string;
}

export function classifyCompetitionJoinEligibility(
  arena: Partial<Arena> & { registrationClosed?: boolean },
  userId: string,
  nowMs: number = Date.now()
): JoinEligibilityResult {
  const statusStr = String(arena.status || '').toLowerCase();
  const stateStr = String(arena.state || '').toUpperCase();

  if (
    statusStr === 'completed' ||
    statusStr === 'closed' ||
    stateStr === 'ENDED' ||
    stateStr === 'CANCELLED' ||
    stateStr === 'ARCHIVED' ||
    (typeof arena.endDate === 'number' && arena.endDate > 0 && arena.endDate < nowMs)
  ) {
    return { eligible: false, category: 'COMPETITION_ENDED' };
  }

  if (arena.registrationClosed === true) {
    return { eligible: false, category: 'NOT_JOINABLE' };
  }

  const existingMember = arena.members?.[userId];
  const inMemberIds = Array.isArray(arena.memberIds) && arena.memberIds.includes(userId);
  if (existingMember?.status === 'accepted' || inMemberIds) {
    return { eligible: false, category: 'ALREADY_JOINED' };
  }

  if (existingMember?.status === 'removed' || (existingMember as any)?.status === 'banned') {
    return { eligible: false, category: 'REMOVED' };
  }

  if (
    existingMember?.isDisqualified ||
    existingMember?.complianceStatus === 'DISQUALIFIED' ||
    (existingMember as any)?.status === 'disqualified'
  ) {
    return { eligible: false, category: 'DISQUALIFIED' };
  }

  const currentCount = Array.isArray(arena.memberIds) ? arena.memberIds.length : 0;
  if (typeof arena.maxMembers === 'number' && arena.maxMembers > 0 && currentCount >= arena.maxMembers) {
    return {
      eligible: false,
      category: 'COMPETITION_FULL',
      message: `This competition is full (maximum ${arena.maxMembers} participants).`,
    };
  }

  return { eligible: true };
}

export interface ArenaInviteIndexDoc {
  arenaId: string;
  code: string;
  ownerId?: string;
  visibility?: 'public' | 'private';
  status?: string;
  state?: string;
  endDate?: number;
  maxMembers?: number;
  registrationClosed?: boolean;
}

export interface ServerJoinPrecheckResponse {
  status: number;
  success: boolean;
  mode?: 'server_transaction' | 'client_transaction';
  joined?: boolean;
  code?: string;
  error?: string;
  arena?: Arena;
}

export interface ArenaJoinAdapter {
  getCurrentUid: () => string | null;
  getIdToken: () => Promise<string | null>;
  now?: () => number;
  checkLocalRateLimit: (key: string) => void;
  recordLocalFailure: (key: string) => void;
  recordLocalSuccess: (key: string) => void;
  callServerJoinEndpoint: (params: {
    token: string;
    code?: string;
    userId: string;
    reportOutcome?: 'failed' | 'succeeded';
    permissions?: any;
    userProfile?: any;
  }) => Promise<ServerJoinPrecheckResponse | null>;
  getInviteByCode: (cleanCode: string) => Promise<ArenaInviteIndexDoc | null>;
  findPublicArenaByCode: (cleanCode: string) => Promise<Arena | null>;
  getArenaById: (arenaId: string) => Promise<Arena | null>;
  runPublicJoinTransaction: (params: {
    arenaId: string;
    userId: string;
    member: ArenaMember;
    joinActivity: CompetitionActivity;
    nowMs: number;
  }) => Promise<Arena>;
  performAtomicSelfJoinWrite: (params: {
    arenaId: string;
    userId: string;
    member: ArenaMember;
    joinActivity: CompetitionActivity;
    nowMs: number;
  }) => Promise<void>;
  dispatchJoinedEvent: (arena: Arena, member: ArenaMember) => void;
  logDiagnostic?: (info: ArenaJoinDiagnostics) => void;
}

const inFlightJoinRequests = new Map<string, Promise<Arena>>();

function extractFirebaseErrorCode(err: any): string {
  return String(err?.code || '').toLowerCase();
}

function isPermissionDeniedError(err: any): boolean {
  const code = extractFirebaseErrorCode(err);
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'permission-denied' ||
    code.endsWith('/permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('permission_denied') ||
    msg.includes('permission denied')
  );
}

function isUnauthenticatedError(err: any): boolean {
  const code = extractFirebaseErrorCode(err);
  return code === 'unauthenticated' || code.endsWith('/unauthenticated');
}

function isNetworkUnavailableError(err: any): boolean {
  const code = extractFirebaseErrorCode(err);
  const msg = String(err?.message || '').toLowerCase();
  return (
    code === 'unavailable' ||
    code === 'network-request-failed' ||
    code === 'deadline-exceeded' ||
    msg.includes('network') ||
    msg.includes('offline')
  );
}

function isNotFoundError(err: any): boolean {
  const code = extractFirebaseErrorCode(err);
  return code === 'not-found' || code.endsWith('/not-found');
}

export function mapServerCodeToCategory(code?: string): ArenaJoinErrorCategory {
  switch (code) {
    case 'UNAUTHENTICATED':
    case 'UID_MISMATCH':
      return 'UNAUTHENTICATED';
    case 'RATE_LIMITED':
      return 'RATE_LIMITED';
    case 'INVALID_CODE':
    case 'INVALID_CODE_FORMAT':
      return 'INVALID_CODE';
    case 'COMPETITION_ENDED':
      return 'COMPETITION_ENDED';
    case 'NOT_JOINABLE':
      return 'NOT_JOINABLE';
    case 'ALREADY_JOINED':
      return 'ALREADY_JOINED';
    case 'COMPETITION_FULL':
      return 'COMPETITION_FULL';
    case 'DISQUALIFIED':
      return 'DISQUALIFIED';
    case 'REMOVED':
      return 'REMOVED';
    default:
      return 'PERMISSION_DENIED';
  }
}

export async function executeJoinByCode(
  params: {
    userId: string;
    code: string;
    permissions?: any;
    userProfile?: { fullName?: string; name?: string; avatarUrl?: string };
  },
  adapter: ArenaJoinAdapter
): Promise<Arena> {
  const cleanCode = normalizeInvitationCode(params.code);
  const currentUid = adapter.getCurrentUid();
  const effectiveUid = params.userId || currentUid || '';

  const logDiag = (diag: ArenaJoinDiagnostics) => {
    if (adapter.logDiagnostic) {
      adapter.logDiagnostic(diag);
    } else {
      console.warn('[ArenaJoinDiagnostic]', diag);
    }
  };

  if (!currentUid || !effectiveUid || currentUid !== effectiveUid) {
    const err = new ArenaJoinError('UNAUTHENTICATED', 'auth_check', undefined, {
      normalizedCode: cleanCode,
      internalDetail: 'No active authenticated Firebase user session matching join request.',
    });
    logDiag(err.diagnostics);
    throw err;
  }

  const rateLimitKey = `${effectiveUid}_join`;
  try {
    adapter.checkLocalRateLimit(rateLimitKey);
  } catch (rateErr: any) {
    throw new ArenaJoinError('RATE_LIMITED', 'local_rate_limit', rateErr?.message, {
      normalizedCode: cleanCode,
    });
  }

  if (!isValidInvitationCodeFormat(cleanCode)) {
    adapter.recordLocalFailure(rateLimitKey);
    throw new ArenaJoinError(
      'INVALID_CODE',
      'format_validation',
      'Please enter a valid 4-digit competition invitation code.',
      { normalizedCode: cleanCode }
    );
  }

  const dedupeKey = `${effectiveUid}:${cleanCode}`;
  const existingFlight = inFlightJoinRequests.get(dedupeKey);
  if (existingFlight) {
    return existingFlight;
  }

  const runPromise = (async (): Promise<Arena> => {
    const nowMs = adapter.now ? adapter.now() : Date.now();
    const idToken = await adapter.getIdToken().catch(() => null);
    if (!idToken) {
      const authErr = new ArenaJoinError('UNAUTHENTICATED', 'token_fetch', undefined, {
        normalizedCode: cleanCode,
      });
      logDiag(authErr.diagnostics);
      throw authErr;
    }

    // Step 1: Authenticated Server Validation / Transactional Join (when IAM is enabled)
    const serverResp = await adapter.callServerJoinEndpoint({
      token: idToken,
      code: cleanCode,
      userId: effectiveUid,
      permissions: params.permissions,
      userProfile: params.userProfile,
    });

    if (serverResp) {
      if (!serverResp.success) {
        const cat = mapServerCodeToCategory(serverResp.code);
        if (cat === 'INVALID_CODE') {
          adapter.recordLocalFailure(rateLimitKey);
        }
        const err = new ArenaJoinError(cat, 'server_join_endpoint', serverResp.error, {
          normalizedCode: cleanCode,
          internalDetail: `Server returned status ${serverResp.status} (${serverResp.code})`,
        });
        logDiag(err.diagnostics);
        throw err;
      }

      if (serverResp.mode === 'server_transaction' && serverResp.joined && serverResp.arena) {
        adapter.recordLocalSuccess(rateLimitKey);
        const joinedMember = serverResp.arena.members?.[effectiveUid];
        if (joinedMember) {
          adapter.dispatchJoinedEvent(serverResp.arena, joinedMember);
        }
        return serverResp.arena;
      }
    }

    // Step 2: Client-side invite lookup (/arena_invites/{code} first, then public fallback query)
    let targetArenaId: string | null = null;
    let inviteDoc: ArenaInviteIndexDoc | null = null;
    let knownArena: Arena | null = null;
    let inviteLookupError: any = null;
    let publicLookupError: any = null;

    try {
      inviteDoc = await adapter.getInviteByCode(cleanCode);
      if (inviteDoc?.arenaId) {
        const inviteEligibility = classifyCompetitionJoinEligibility(
          {
            status: inviteDoc.status as any,
            state: inviteDoc.state as any,
            endDate: inviteDoc.endDate,
            maxMembers: inviteDoc.maxMembers,
            registrationClosed: inviteDoc.registrationClosed,
          },
          effectiveUid,
          nowMs
        );
        if (!inviteEligibility.eligible) {
          if (inviteEligibility.category === 'COMPETITION_ENDED') {
            adapter.recordLocalFailure(rateLimitKey);
          }
          const err = new ArenaJoinError(
            inviteEligibility.category,
            'invite_index_check',
            inviteEligibility.message,
            { normalizedCode: cleanCode, arenaId: inviteDoc.arenaId }
          );
          logDiag(err.diagnostics);
          throw err;
        }
        targetArenaId = inviteDoc.arenaId;
      }
    } catch (err: any) {
      if (err instanceof ArenaJoinError) throw err;
      inviteLookupError = err;
    }

    if (!targetArenaId) {
      try {
        const publicArena = await adapter.findPublicArenaByCode(cleanCode);
        if (publicArena) {
          targetArenaId = publicArena.id;
          knownArena = publicArena;
        }
      } catch (err: any) {
        publicLookupError = err;
      }
    }

    if (!targetArenaId) {
      const blockingErr = inviteLookupError || publicLookupError;
      if (blockingErr) {
        if (isUnauthenticatedError(blockingErr)) {
          const authErr = new ArenaJoinError('UNAUTHENTICATED', 'code_lookup', undefined, {
            normalizedCode: cleanCode,
            firebaseCode: extractFirebaseErrorCode(blockingErr),
          });
          logDiag(authErr.diagnostics);
          throw authErr;
        }
        if (isPermissionDeniedError(blockingErr)) {
          const permErr = new ArenaJoinError('PERMISSION_DENIED', 'code_lookup', undefined, {
            normalizedCode: cleanCode,
            firebaseCode: extractFirebaseErrorCode(blockingErr),
            internalDetail: blockingErr?.message,
          });
          logDiag(permErr.diagnostics);
          throw permErr;
        }
        if (isNetworkUnavailableError(blockingErr)) {
          const netErr = new ArenaJoinError('NETWORK_ERROR', 'code_lookup', undefined, {
            normalizedCode: cleanCode,
            firebaseCode: extractFirebaseErrorCode(blockingErr),
          });
          logDiag(netErr.diagnostics);
          throw netErr;
        }
      }

      adapter.recordLocalFailure(rateLimitKey);
      adapter
        .callServerJoinEndpoint({ token: idToken, code: cleanCode, userId: effectiveUid, reportOutcome: 'failed' })
        .catch(() => {});
      const invalidErr = new ArenaJoinError('INVALID_CODE', 'code_lookup', undefined, {
        normalizedCode: cleanCode,
      });
      logDiag(invalidErr.diagnostics);
      throw invalidErr;
    }

    // Step 3: Read arena if permitted (public or already member); private non-members intentionally hit permission-denied
    let arenaReadDenied = false;
    if (!knownArena) {
      try {
        knownArena = await adapter.getArenaById(targetArenaId);
      } catch (err: any) {
        if (isPermissionDeniedError(err)) {
          arenaReadDenied = true;
          knownArena = null;
        } else if (isUnauthenticatedError(err)) {
          const authErr = new ArenaJoinError('UNAUTHENTICATED', 'arena_pre_read', undefined, {
            normalizedCode: cleanCode,
            arenaId: targetArenaId,
            firebaseCode: extractFirebaseErrorCode(err),
          });
          logDiag(authErr.diagnostics);
          throw authErr;
        } else if (isNetworkUnavailableError(err)) {
          const netErr = new ArenaJoinError('NETWORK_ERROR', 'arena_pre_read', undefined, {
            normalizedCode: cleanCode,
            arenaId: targetArenaId,
            firebaseCode: extractFirebaseErrorCode(err),
          });
          logDiag(netErr.diagnostics);
          throw netErr;
        } else {
          knownArena = null;
        }
      }
    }

    if (knownArena) {
      const eligibility = classifyCompetitionJoinEligibility(knownArena, effectiveUid, nowMs);
      if (!eligibility.eligible) {
        if (eligibility.category === 'COMPETITION_ENDED') {
          adapter.recordLocalFailure(rateLimitKey);
          adapter
            .callServerJoinEndpoint({ token: idToken, code: cleanCode, userId: effectiveUid, reportOutcome: 'failed' })
            .catch(() => {});
        }
        const err = new ArenaJoinError(eligibility.category, 'arena_eligibility', eligibility.message, {
          normalizedCode: cleanCode,
          arenaId: targetArenaId,
        });
        logDiag(err.diagnostics);
        throw err;
      }
    }

    const displayName = params.userProfile?.fullName || params.userProfile?.name || 'Trader';
    const member: ArenaMember = {
      userId: effectiveUid,
      joinedAt: nowMs,
      status: 'accepted',
      role: 'member',
      displayName,
      ...(params.userProfile?.avatarUrl && !params.userProfile.avatarUrl.startsWith('blob:')
        ? { photoURL: params.userProfile.avatarUrl }
        : {}),
      sharingPermissions: params.permissions || {
        profile: true,
        performance: true,
        tradeDetails: true,
        research: true,
        psychology: true,
        screenshots: true,
      },
      complianceStatus: 'ACTIVE',
      isDisqualified: false,
      ruleVersionAccepted: knownArena?.rulesVersion || 1,
      ruleAcceptedAt: nowMs,
      stats: createInitialJoinMemberStats(),
    };

    const joinActivity: CompetitionActivity = {
      id: uuidv4(),
      timestamp: nowMs,
      userId: effectiveUid,
      userName: displayName,
      type: 'system',
      message: `${displayName} joined the competition.`,
    };

    // Step 4: Atomic join write (runTransaction when readable; rules-enforced atomic updateDoc when private)
    let updatedArena: Arena;
    try {
      if (knownArena || (!arenaReadDenied && inviteDoc?.visibility === 'public')) {
        updatedArena = await adapter.runPublicJoinTransaction({
          arenaId: targetArenaId,
          userId: effectiveUid,
          member,
          joinActivity,
          nowMs,
        });
      } else {
        await adapter.performAtomicSelfJoinWrite({
          arenaId: targetArenaId,
          userId: effectiveUid,
          member,
          joinActivity,
          nowMs,
        });

        // Now that effectiveUid is in memberIds, reading the private arena succeeds
        const joinedDoc = await adapter.getArenaById(targetArenaId).catch(() => null);
        updatedArena = joinedDoc || {
          ...(knownArena || ({} as Arena)),
          id: targetArenaId,
          visibility: inviteDoc?.visibility || 'private',
          members: { ...(knownArena?.members || {}), [effectiveUid]: member },
          memberIds: Array.from(new Set([...(knownArena?.memberIds || []), effectiveUid])),
          updatedAt: nowMs,
        };
      }
    } catch (writeErr: any) {
      if (writeErr instanceof ArenaJoinError) {
        logDiag(writeErr.diagnostics);
        throw writeErr;
      }

      if (isUnauthenticatedError(writeErr)) {
        const authErr = new ArenaJoinError('UNAUTHENTICATED', 'membership_write', undefined, {
          normalizedCode: cleanCode,
          arenaId: targetArenaId,
          firebaseCode: extractFirebaseErrorCode(writeErr),
        });
        logDiag(authErr.diagnostics);
        throw authErr;
      }

      if (isNotFoundError(writeErr)) {
        adapter.recordLocalFailure(rateLimitKey);
        const notFoundErr = new ArenaJoinError('INVALID_CODE', 'membership_write', undefined, {
          normalizedCode: cleanCode,
          arenaId: targetArenaId,
          firebaseCode: extractFirebaseErrorCode(writeErr),
        });
        logDiag(notFoundErr.diagnostics);
        throw notFoundErr;
      }

      if (isNetworkUnavailableError(writeErr)) {
        const netErr = new ArenaJoinError('NETWORK_ERROR', 'membership_write', undefined, {
          normalizedCode: cleanCode,
          arenaId: targetArenaId,
          firebaseCode: extractFirebaseErrorCode(writeErr),
        });
        logDiag(netErr.diagnostics);
        throw netErr;
      }

      if (isPermissionDeniedError(writeErr)) {
        // Re-check invite doc or readable arena doc to distinguish ended/full/already-joined from rule denial
        const latestArena = await adapter.getArenaById(targetArenaId).catch(() => null);
        if (latestArena) {
          const recheck = classifyCompetitionJoinEligibility(latestArena, effectiveUid, nowMs);
          if (!recheck.eligible) {
            const specificErr = new ArenaJoinError(recheck.category, 'membership_write_recheck', recheck.message, {
              normalizedCode: cleanCode,
              arenaId: targetArenaId,
              firebaseCode: extractFirebaseErrorCode(writeErr),
            });
            logDiag(specificErr.diagnostics);
            throw specificErr;
          }
        }
        const permErr = new ArenaJoinError('PERMISSION_DENIED', 'membership_write', undefined, {
          normalizedCode: cleanCode,
          arenaId: targetArenaId,
          firebaseCode: extractFirebaseErrorCode(writeErr),
          internalDetail: writeErr?.message,
        });
        logDiag(permErr.diagnostics);
        throw permErr;
      }

      const fallbackErr = new ArenaJoinError('PERMISSION_DENIED', 'membership_write_unknown', undefined, {
        normalizedCode: cleanCode,
        arenaId: targetArenaId,
        firebaseCode: extractFirebaseErrorCode(writeErr),
        internalDetail: writeErr?.message,
      });
      logDiag(fallbackErr.diagnostics);
      throw fallbackErr;
    }

    adapter.recordLocalSuccess(rateLimitKey);
    adapter
      .callServerJoinEndpoint({ token: idToken, code: cleanCode, userId: effectiveUid, reportOutcome: 'succeeded' })
      .catch(() => {});
    adapter.dispatchJoinedEvent(updatedArena, member);
    return updatedArena;
  })();

  inFlightJoinRequests.set(dedupeKey, runPromise);
  try {
    return await runPromise;
  } finally {
    inFlightJoinRequests.delete(dedupeKey);
  }
}
