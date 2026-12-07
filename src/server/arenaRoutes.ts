import express, { Request, Response } from 'express';
import dns from 'node:dns';
import net from 'node:net';
import { adminAuth, adminDb } from './firebaseAdmin';
import { v4 as uuidv4 } from 'uuid';
import {
  calculateParticipantTradingDays,
  determineVerifiedWinner,
  evaluateParticipantEligibility,
  resolveMinimumTradingDaysRule,
} from '../lib/minimumTradingDays';
import { dispatchCompetitionEmails, getEmailServiceStatus } from './emailService';
import type { Arena, ArenaMember, CompetitionEventType, CompetitionTrade, ParticipantStats } from '../types';

const MAX_REMOTE_IMAGE_BYTES = 5 * 1024 * 1024;
const UNSUPPORTED_IMAGE_URL_ERROR = 'This link does not point to a supported image. Upload the image directly instead.';

function ipv4ToInt(ip: string): number {
  const parts = ip.split('.').map((p) => parseInt(p, 10));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return -1;
  return ((parts[0] << 24) >>> 0) + (parts[1] << 16) + (parts[2] << 8) + parts[3];
}

function inCidr4(ipInt: number, base: string, maskBits: number): boolean {
  const baseInt = ipv4ToInt(base);
  if (ipInt < 0 || baseInt < 0) return false;
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (baseInt & mask);
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const ip = String(rawIp || '').trim().toLowerCase();
  if (!ip) return true;

  if (net.isIPv4(ip)) {
    const ipInt = ipv4ToInt(ip);
    if (ipInt < 0) return true;
    return (
      inCidr4(ipInt, '0.0.0.0', 8) ||
      inCidr4(ipInt, '10.0.0.0', 8) ||
      inCidr4(ipInt, '100.64.0.0', 10) ||
      inCidr4(ipInt, '127.0.0.0', 8) ||
      inCidr4(ipInt, '169.254.0.0', 16) ||
      inCidr4(ipInt, '172.16.0.0', 12) ||
      inCidr4(ipInt, '192.0.0.0', 24) ||
      inCidr4(ipInt, '192.0.2.0', 24) ||
      inCidr4(ipInt, '192.168.0.0', 16) ||
      inCidr4(ipInt, '198.18.0.0', 15) ||
      inCidr4(ipInt, '198.51.100.0', 24) ||
      inCidr4(ipInt, '203.0.113.0', 24) ||
      inCidr4(ipInt, '224.0.0.0', 4) ||
      inCidr4(ipInt, '240.0.0.0', 4)
    );
  }

  if (net.isIPv6(ip)) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('::ffff:')) {
      const mappedV4 = ip.slice('::ffff:'.length);
      if (net.isIPv4(mappedV4)) return isPrivateOrReservedIp(mappedV4);
    }
    const firstHextetHex = ip.split(':')[0] || '0';
    const firstHextet = parseInt(firstHextetHex, 16);
    if (Number.isNaN(firstHextet)) return true;
    // fc00::/7 (unique local), fe80::/10 (link-local), ff00::/8 (multicast)
    if ((firstHextet & 0xfe00) === 0xfc00) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true;
    if ((firstHextet & 0xff00) === 0xff00) return true;
    return false;
  }

  return true;
}

export function detectServerImageMime(bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null {
  if (!bytes || bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export async function validateRemoteImageUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please enter a valid HTTPS image URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Only secure HTTPS image URLs are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Image URLs with embedded credentials are not allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.arpa')
  ) {
    throw new Error('Internal or local network addresses are not permitted.');
  }
  if (parsed.pathname.toLowerCase().endsWith('.svg')) {
    throw new Error(UNSUPPORTED_IMAGE_URL_ERROR);
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  const records = await dns.promises.lookup(host, { all: true }).catch(() => []);
  if (!records.length || records.some((r) => isPrivateOrReservedIp(r.address))) {
    throw new Error('This image host cannot be resolved safely from the server.');
  }
  return parsed;
}

function calculateServerParticipantStats(
  trades: CompetitionTrade[],
  startingBalance: number = 10000,
  minTrades: number = 3
): ParticipantStats {
  const stats: ParticipantStats = {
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

  const eligibleClosedTrades = (trades || []).filter((t) => {
    if (!t) return false;
    const anyT = t as any;
    if (
      anyT.isDeleted === true ||
      (anyT.deletedAt !== undefined && anyT.deletedAt !== null && anyT.deletedAt !== false)
    ) {
      return false;
    }
    const statusStr = String(t.status || 'Normal').toLowerCase();
    const resultStr = String(t.result || '').toUpperCase();
    if (
      statusStr === 'deleted' ||
      statusStr === 'invalidated' ||
      statusStr === 'disputed' ||
      statusStr === 'needs review' ||
      statusStr === 'rejected' ||
      statusStr === 'cancelled' ||
      statusStr === 'canceled' ||
      statusStr === 'draft' ||
      statusStr === 'open' ||
      resultStr === 'DELETED' ||
      resultStr === 'PENDING'
    ) {
      return false;
    }
    const rawPnl =
      anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
        ? anyT.realizedNetPnl
        : t.pnl;
    return rawPnl !== undefined && rawPnl !== null && rawPnl !== '' && Number.isFinite(Number(rawPnl));
  });

  if (eligibleClosedTrades.length === 0) {
    stats.qualified = stats.tradeCount >= minTrades;
    return stats;
  }

  stats.tradeCount = eligibleClosedTrades.length;
  let totalPnl = 0;
  let totalR = 0;
  let grossWins = 0;
  let grossLosses = 0;
  let peakPnl = 0;
  let maxDD = 0;
  let currentStreak = 0;
  let maxStreak = 0;
  let ruleAdherenceSum = 0;
  let ruleCount = 0;
  let completedJournalCount = 0;

  const getRealizationTs = (t: CompetitionTrade): number => {
    const anyT = t as any;
    const candidates = [anyT.closeTimeUtc, anyT.closeTime, anyT.exitTime, anyT.closedAt, t.date, t.createdAt];
    for (const c of candidates) {
      const n = Number(c);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return 0;
  };

  const sortedTrades = [...eligibleClosedTrades].sort(
    (a, b) => getRealizationTs(a) - getRealizationTs(b)
  );

  for (const trade of sortedTrades) {
    const anyT = trade as any;
    const pnl = Number(
      anyT.realizedNetPnl !== undefined && anyT.realizedNetPnl !== null && anyT.realizedNetPnl !== ''
        ? anyT.realizedNetPnl
        : trade.pnl
    );
    const r = Number.isFinite(Number(trade.rMultiple))
      ? Number(trade.rMultiple)
      : pnl !== 0 && trade.riskAmount && trade.riskAmount > 0
      ? pnl / trade.riskAmount
      : 0;

    totalPnl += pnl;
    totalR += r;

    if (pnl > stats.highestSingleTrade) stats.highestSingleTrade = pnl;
    if (pnl < stats.worstSingleLoss) stats.worstSingleLoss = pnl;

    if (pnl > 0 || (pnl === 0 && trade.result === 'WIN')) {
      stats.winCount++;
      grossWins += pnl;
      currentStreak = currentStreak >= 0 ? currentStreak + 1 : 1;
      if (currentStreak > maxStreak) maxStreak = currentStreak;
    } else if (pnl < 0 || (pnl === 0 && trade.result === 'LOSS')) {
      stats.lossCount++;
      grossLosses += Math.abs(pnl);
      currentStreak = currentStreak <= 0 ? currentStreak - 1 : -1;
    } else {
      stats.breakEvenCount++;
      currentStreak = 0;
    }

    if (totalPnl > peakPnl) peakPnl = totalPnl;
    const dd = peakPnl - totalPnl;
    if (dd > maxDD) maxDD = dd;

    if (trade.ruleAdherence !== undefined && !isNaN(Number(trade.ruleAdherence))) {
      ruleAdherenceSum += Number(trade.ruleAdherence);
      ruleCount++;
    }

    if (trade.sharedNotes || trade.strategy) {
      completedJournalCount++;
    }
  }

  stats.netPnl = totalPnl;
  stats.roi = startingBalance > 0 ? (totalPnl / startingBalance) * 100 : 0;
  stats.totalR = Number(totalR.toFixed(2));
  stats.avgR = stats.tradeCount > 0 ? Number((totalR / stats.tradeCount).toFixed(2)) : 0;
  stats.winRate = stats.tradeCount > 0 ? Number(((stats.winCount / stats.tradeCount) * 100).toFixed(1)) : 0;
  stats.profitFactor = grossLosses > 0 ? Number((grossWins / grossLosses).toFixed(2)) : (grossWins > 0 ? 'MAX' : 0);
  stats.maxDrawdown = Number(maxDD.toFixed(2));
  stats.avgWin = stats.winCount > 0 ? Number((grossWins / stats.winCount).toFixed(2)) : 0;
  stats.avgLoss = stats.lossCount > 0 ? Number((grossLosses / stats.lossCount).toFixed(2)) : 0;
  stats.winStreak = currentStreak;
  stats.maxWinStreak = maxStreak;
  stats.ruleAdherenceAvg = ruleCount > 0 ? Math.round(ruleAdherenceSum / ruleCount) : 100;
  stats.journalCompletionRate = stats.tradeCount > 0 ? Math.round((completedJournalCount / stats.tradeCount) * 100) : 100;
  stats.qualified = stats.tradeCount >= minTrades;

  const rComponent = Math.max(0, stats.totalR * 50);
  const winRateComponent = stats.winRate * 3;
  const ruleComponent = stats.ruleAdherenceAvg * 2;
  const streakBonus = Math.min(100, stats.maxWinStreak * 20);
  const ddPenalty = stats.maxDrawdown > 0 && startingBalance > 0 ? (stats.maxDrawdown / startingBalance) * 200 : 0;
  stats.score = Math.max(0, Math.round(rComponent + winRateComponent + ruleComponent + streakBonus - ddPenalty));

  return stats;
}

// In-memory idempotency cache for competition event validation (prevents duplicate rapid-fire event dispatch)
const processedEvents = new Map<string, { eventId: string; processedAt: number; payload: any }>();
const MAX_PROCESSED_EVENTS = 2000;

function pruneProcessedEvents() {
  if (processedEvents.size <= MAX_PROCESSED_EVENTS) return;
  const entries = Array.from(processedEvents.entries()).sort((a, b) => a[1].processedAt - b[1].processedAt);
  const toDelete = entries.slice(0, Math.floor(MAX_PROCESSED_EVENTS / 2));
  for (const [key] of toDelete) {
    processedEvents.delete(key);
  }
}

// In-memory rate limiting tracker for join-by-code attempts
const joinCodeAttempts = new Map<string, { failedCount: number; windowStart: number; lockedUntil: number }>();
const JOIN_MAX_ATTEMPTS = 5;
const JOIN_WINDOW_MS = 5 * 60 * 1000;

export function normalizeInvitationCode(raw: unknown): string {
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  return String(raw).trim().toUpperCase().replace(/\s+/g, '');
}

export function isValidInvitationCodeFormat(code: string): boolean {
  return Boolean(code && code.length >= 4 && code.length <= 16 && /^[A-Z0-9_-]+$/.test(code));
}

export function clearServerJoinRateLimitForTests(): void {
  joinCodeAttempts.clear();
}

export interface ArenaRouterDeps {
  verifyIdToken?: (token: string) => Promise<{ uid: string; name?: string; email?: string; picture?: string } | null>;
  firestoreDb?: any;
}

export function createArenaRouter(deps?: ArenaRouterDeps): express.Router {
  const router = express.Router();
  const verifyToken =
    deps?.verifyIdToken ||
    (async (token: string) => adminAuth.verifyIdToken(token).catch(() => null));
  const activeAdminDb = deps && 'firestoreDb' in deps ? deps.firestoreDb : adminDb;

  /**
   * POST /api/arena/join-by-code
   * Authenticated server-side invitation code validation, rate-limiting, and
   * authoritative Admin SDK transaction (with clean Starter-Tier client-transaction fallback).
   */
  router.post('/join-by-code', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({
          success: false,
          code: 'UNAUTHENTICATED',
          error: 'Please sign in to join a competition.',
        });
        return;
      }

      const decoded = await verifyToken(token).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({
          success: false,
          code: 'UNAUTHENTICATED',
          error: 'Your session has expired. Please sign in again.',
        });
        return;
      }

      const authenticatedUid = decoded.uid;
      const { code, userId, reportOutcome, permissions, userProfile } = (req.body || {}) as {
        code?: string;
        userId?: string;
        reportOutcome?: 'failed' | 'succeeded';
        permissions?: Record<string, boolean>;
        userProfile?: { fullName?: string; name?: string; avatarUrl?: string };
      };

      if (userId && userId !== authenticatedUid) {
        res.status(403).json({
          success: false,
          code: 'UID_MISMATCH',
          error: 'Authenticated user mismatch.',
        });
        return;
      }

      const clientKey = `${authenticatedUid}_join`;
      const now = Date.now();
      let record = joinCodeAttempts.get(clientKey);
      if (record && now - record.windowStart > JOIN_WINDOW_MS) {
        record = undefined;
        joinCodeAttempts.delete(clientKey);
      }

      if (reportOutcome === 'succeeded') {
        joinCodeAttempts.delete(clientKey);
        res.json({ success: true, authenticatedUid });
        return;
      }

      if (record && record.lockedUntil > now) {
        const minutesLeft = Math.max(1, Math.ceil((record.lockedUntil - now) / 60000));
        res.status(429).json({
          success: false,
          code: 'RATE_LIMITED',
          error: `Too many invalid invite code attempts. Please wait ${minutesLeft} minute${minutesLeft > 1 ? 's' : ''} before trying again.`,
        });
        return;
      }

      if (reportOutcome === 'failed') {
        const nextCount = (record?.failedCount || 0) + 1;
        const windowStart = record?.windowStart || now;
        const lockedUntil = nextCount >= JOIN_MAX_ATTEMPTS ? now + JOIN_WINDOW_MS : 0;
        joinCodeAttempts.set(clientKey, { failedCount: nextCount, windowStart, lockedUntil });
        res.json({ success: true, remainingAttempts: Math.max(0, JOIN_MAX_ATTEMPTS - nextCount) });
        return;
      }

      const normalizedCode = normalizeInvitationCode(code);
      if (!isValidInvitationCodeFormat(normalizedCode)) {
        const nextCount = (record?.failedCount || 0) + 1;
        const windowStart = record?.windowStart || now;
        const lockedUntil = nextCount >= JOIN_MAX_ATTEMPTS ? now + JOIN_WINDOW_MS : 0;
        joinCodeAttempts.set(clientKey, { failedCount: nextCount, windowStart, lockedUntil });
        res.status(400).json({
          success: false,
          code: 'INVALID_CODE_FORMAT',
          error: 'Please enter a valid 4-digit competition invitation code.',
        });
        return;
      }

      if (!activeAdminDb) {
        res.json({
          success: true,
          mode: 'client_transaction',
          authenticatedUid,
          normalizedCode,
        });
        return;
      }

      try {
        let targetArenaId: string | null = null;
        const inviteSnap = await activeAdminDb.collection('arena_invites').doc(normalizedCode).get();
        if (inviteSnap.exists) {
          const inviteData = inviteSnap.data() as any;
          if (inviteData?.arenaId) {
            targetArenaId = String(inviteData.arenaId);
          }
        }

        if (!targetArenaId) {
          const publicSnap = await activeAdminDb
            .collection('arenas')
            .where('code', '==', normalizedCode)
            .where('visibility', '==', 'public')
            .limit(1)
            .get();
          if (!publicSnap.empty) {
            targetArenaId = publicSnap.docs[0].id;
          }
        }

        if (!targetArenaId) {
          const nextCount = (record?.failedCount || 0) + 1;
          const windowStart = record?.windowStart || now;
          const lockedUntil = nextCount >= JOIN_MAX_ATTEMPTS ? now + JOIN_WINDOW_MS : 0;
          joinCodeAttempts.set(clientKey, { failedCount: nextCount, windowStart, lockedUntil });
          res.status(404).json({
            success: false,
            code: 'INVALID_CODE',
            error: 'This invitation code is incorrect or does not exist.',
          });
          return;
        }

        const arenaRef = activeAdminDb.collection('arenas').doc(targetArenaId);
        const { FieldValue } = await import('firebase-admin/firestore');

        const txResult = await activeAdminDb.runTransaction(async (tx: any) => {
          const arenaSnap = await tx.get(arenaRef);
          if (!arenaSnap.exists) {
            return {
              status: 404,
              code: 'INVALID_CODE',
              error: 'This invitation code is incorrect or does not exist.',
            };
          }

          const arenaData = { ...(arenaSnap.data() as Arena), id: arenaSnap.id };
          const statusStr = String(arenaData.status || '').toLowerCase();
          const stateStr = String(arenaData.state || '').toUpperCase();
          if (
            statusStr === 'completed' ||
            statusStr === 'closed' ||
            stateStr === 'ENDED' ||
            stateStr === 'CANCELLED' ||
            stateStr === 'ARCHIVED' ||
            (arenaData.endDate && arenaData.endDate < now)
          ) {
            return {
              status: 409,
              code: 'COMPETITION_ENDED',
              error: 'This competition has already ended.',
            };
          }

          if ((arenaData as any).registrationClosed === true) {
            return {
              status: 403,
              code: 'NOT_JOINABLE',
              error: 'This competition is not accepting participants currently.',
            };
          }

          const existingMember = arenaData.members?.[authenticatedUid];
          const inMemberIds = Array.isArray(arenaData.memberIds) && arenaData.memberIds.includes(authenticatedUid);
          if (existingMember?.status === 'accepted' || inMemberIds) {
            return {
              status: 409,
              code: 'ALREADY_JOINED',
              error: 'You have already joined this competition.',
            };
          }

          const existingMemberStatus = String(existingMember?.status || '');
          if (existingMemberStatus === 'removed' || existingMemberStatus === 'banned') {
            return {
              status: 403,
              code: 'REMOVED',
              error: 'You were removed from this competition and cannot rejoin.',
            };
          }

          if (existingMember?.isDisqualified || existingMember?.complianceStatus === 'DISQUALIFIED') {
            return {
              status: 403,
              code: 'DISQUALIFIED',
              error: 'You have been disqualified from this competition and cannot rejoin.',
            };
          }

          const currentCount = Array.isArray(arenaData.memberIds) ? arenaData.memberIds.length : 0;
          if (arenaData.maxMembers && arenaData.maxMembers > 0 && currentCount >= arenaData.maxMembers) {
            return {
              status: 409,
              code: 'COMPETITION_FULL',
              error: `This competition has reached its participant limit (${arenaData.maxMembers}).`,
            };
          }

          const displayName = userProfile?.fullName || userProfile?.name || decoded.name || 'Trader';
          const photoURL = userProfile?.avatarUrl || decoded.picture;
          const memberPayload: Record<string, any> = {
            userId: authenticatedUid,
            joinedAt: now,
            status: 'accepted',
            role: 'member',
            displayName,
            sharingPermissions: permissions || {
              profile: true,
              performance: true,
              tradeDetails: true,
              research: true,
              psychology: true,
              screenshots: true,
            },
            complianceStatus: 'ACTIVE',
            isDisqualified: false,
            ruleVersionAccepted: arenaData.rulesVersion || 1,
            ruleAcceptedAt: now,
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
          };
          if (photoURL) memberPayload.photoURL = photoURL;

          const joinActivity = {
            id: uuidv4(),
            timestamp: now,
            userId: authenticatedUid,
            userName: displayName,
            type: 'system',
            message: `${displayName} joined the competition.`,
          };

          const nextMemberIds = Array.from(new Set([...(arenaData.memberIds || []), authenticatedUid]));
          const nextActivities = [joinActivity, ...(arenaData.activities || [])].slice(0, 50);

          tx.update(arenaRef, {
            [`members.${authenticatedUid}`]: memberPayload,
            memberIds: FieldValue.arrayUnion(authenticatedUid),
            activities: nextActivities,
            updatedAt: now,
          });

          const updatedArena: Arena = {
            ...arenaData,
            members: {
              ...(arenaData.members || {}),
              [authenticatedUid]: memberPayload as ArenaMember,
            },
            memberIds: nextMemberIds,
            activities: nextActivities as any,
            updatedAt: now,
          };

          return {
            status: 200,
            arena: updatedArena,
          };
        });

        if (txResult.status !== 200) {
          if (txResult.code === 'INVALID_CODE') {
            const nextCount = (record?.failedCount || 0) + 1;
            const windowStart = record?.windowStart || now;
            const lockedUntil = nextCount >= JOIN_MAX_ATTEMPTS ? now + JOIN_WINDOW_MS : 0;
            joinCodeAttempts.set(clientKey, { failedCount: nextCount, windowStart, lockedUntil });
          }
          res.status(txResult.status).json({
            success: false,
            code: txResult.code,
            error: txResult.error,
          });
          return;
        }

        joinCodeAttempts.delete(clientKey);
        res.json({
          success: true,
          mode: 'server_transaction',
          joined: true,
          authenticatedUid,
          normalizedCode,
          arena: txResult.arena,
        });
        return;
      } catch (dbErr: any) {
        const dbMsg = String(dbErr?.message || '');
        if (
          dbMsg.includes('PERMISSION_DENIED') ||
          dbErr?.code === 7 ||
          dbMsg.includes('UNAVAILABLE') ||
          dbMsg.includes('Could not load the default credentials')
        ) {
          res.json({
            success: true,
            mode: 'client_transaction',
            authenticatedUid,
            normalizedCode,
          });
          return;
        }
        throw dbErr;
      }
    } catch (err: any) {
      res.status(500).json({
        success: false,
        code: 'INTERNAL_ERROR',
        error: err?.message || 'Unable to process competition join request.',
      });
    }
  });

  /**
   * POST /api/arena/evaluate-trading-days
   * Server-side authoritative evaluation of unique eligible trading days,
   * participant eligibility statuses, and verified winner determination.
   */
  router.post('/evaluate-trading-days', (req: Request, res: Response) => {
    try {
      const { arena, trades, participantUid, nowMs } = req.body as {
        arena?: Arena;
        trades?: CompetitionTrade[];
        participantUid?: string;
        nowMs?: number;
      };

      if (!arena || typeof arena !== 'object' || !arena.id) {
        res.status(400).json({ success: false, error: 'Valid competition configuration (arena) is required.' });
        return;
      }

      const safeTrades: CompetitionTrade[] = Array.isArray(trades) ? trades : [];
      const evalTime = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
      const ruleConfig = resolveMinimumTradingDaysRule(arena);

      if (participantUid && typeof participantUid === 'string') {
        const progress = calculateParticipantTradingDays(safeTrades, arena, participantUid, evalTime);
        const member = arena.members?.[participantUid];
        const eligibility = member
          ? evaluateParticipantEligibility(arena, member, safeTrades, evalTime)
          : null;

        res.json({
          success: true,
          evaluatedAt: evalTime,
          rule: ruleConfig,
          progress,
          eligibility: eligibility
            ? {
                userId: eligibility.userId,
                isEligibleForWin: eligibility.isEligibleForWin,
                eligibilityStatus: eligibility.eligibilityStatus,
                hasHitProfitTarget: eligibility.hasHitProfitTarget,
                meetsMinTrades: eligibility.meetsMinTrades,
                completedTradingDays: eligibility.tradingDays.completedTradingDays,
                qualifyingTradingDates: eligibility.tradingDays.qualifyingTradingDates,
                tradingDaysStatus: eligibility.tradingDays.status,
              }
            : null,
        });
        return;
      }

      const members: ArenaMember[] = Object.values(arena.members || {}).filter(
        (m) => m && m.status === 'accepted'
      );

      const resolution = determineVerifiedWinner(arena, members, safeTrades, evalTime);

      const participants: Record<
        string,
        {
          completedTradingDays: number;
          requiredTradingDays: number;
          remainingTradingDays: number;
          qualifyingTradingDates: string[];
          tradingDaysStatus: string;
          eligibilityStatus: string;
          isEligibleForWin: boolean;
        }
      > = {};

      for (const ev of resolution.evaluations) {
        participants[ev.userId] = {
          completedTradingDays: ev.tradingDays.completedTradingDays,
          requiredTradingDays: ev.tradingDays.requiredTradingDays,
          remainingTradingDays: ev.tradingDays.remainingTradingDays,
          qualifyingTradingDates: ev.tradingDays.qualifyingTradingDates,
          tradingDaysStatus: ev.tradingDays.status,
          eligibilityStatus: ev.eligibilityStatus,
          isEligibleForWin: ev.isEligibleForWin,
        };
      }

      res.json({
        success: true,
        evaluatedAt: evalTime,
        rule: ruleConfig,
        participants,
        winnerResolution: {
          hasFinalWinner: resolution.hasFinalWinner,
          winner: resolution.winner,
          evaluations: resolution.evaluations,
          statusLabel: resolution.statusLabel,
          criterionSatisfied: resolution.criterionSatisfied,
          winnerUserId: resolution.winner?.userId || null,
          winnerName: resolution.winner?.member?.displayName || null,
          winnerReturnPct: resolution.winner?.returnPct ?? null,
          winnerNetPnl: resolution.winner?.netPnl ?? null,
          winnerTotalR: resolution.winner?.totalR ?? null,
          winnerCompletedTradingDays: resolution.winner?.tradingDays.completedTradingDays ?? 0,
        },
      });
    } catch (err: any) {
      console.error('Arena trading-days evaluation error:', err);
      res.status(500).json({
        success: false,
        error: err?.message || 'Failed to evaluate competition trading days.',
      });
    }
  });

  /**
   * POST /api/arena/validate-event
   * Server-side idempotent validation & deduplication of competition activity events
   */
  router.post('/validate-event', (req: Request, res: Response) => {
    try {
      const {
        eventId,
        competitionId,
        competitionName,
        actorUid,
        actorName,
        type,
        title,
        message,
        recipientUids,
        includeActorForRemoval,
        affectedUid,
      } = req.body as {
        eventId?: string;
        competitionId?: string;
        competitionName?: string;
        actorUid?: string;
        actorName?: string;
        type?: CompetitionEventType;
        title?: string;
        message?: string;
        recipientUids?: string[];
        includeActorForRemoval?: boolean;
        affectedUid?: string;
      };

      if (!eventId || !competitionId || !type || !title || !message) {
        res.status(400).json({
          success: false,
          error: 'Missing required event fields (eventId, competitionId, type, title, message).',
        });
        return;
      }

      const existing = processedEvents.get(eventId);
      if (existing) {
        res.json({
          success: true,
          deduplicated: true,
          event: existing.payload,
        });
        return;
      }

      const rawRecipients = Array.isArray(recipientUids) ? recipientUids : [];
      const uniqueRecipients = Array.from(new Set(rawRecipients.filter((uid) => typeof uid === 'string' && uid.trim().length > 0)));

      const isWinnerBroadcast =
        type === 'FINAL_WINNER' || String(type) === 'COMPETITION_COMPLETED';
      const finalRecipients = uniqueRecipients.filter((uid) => {
        if (uid === actorUid) {
          return isWinnerBroadcast || Boolean(includeActorForRemoval && affectedUid && uid === affectedUid);
        }
        return true;
      });

      const normalizedPayload = {
        eventId,
        competitionId,
        competitionName: competitionName || 'Competition',
        actorUid: actorUid || 'system',
        actorName: actorName || 'System',
        type,
        title: String(title).slice(0, 140),
        message: String(message).slice(0, 400),
        link: `/competitions/${competitionId}/overview`,
        recipients: finalRecipients,
        validatedAt: Date.now(),
      };

      processedEvents.set(eventId, {
        eventId,
        processedAt: Date.now(),
        payload: normalizedPayload,
      });
      pruneProcessedEvents();

      res.json({
        success: true,
        deduplicated: false,
        event: normalizedPayload,
      });
    } catch (err: any) {
      console.error('Arena event validation error:', err);
      res.status(500).json({
        success: false,
        error: err?.message || 'Failed to validate competition event.',
      });
    }
  });

  /**
   * GET /api/arena/email-status
   * Reports whether server email delivery is genuinely configured & available (no secrets leaked).
   */
  router.get('/email-status', async (_req: Request, res: Response) => {
    try {
      const status = await getEmailServiceStatus();
      res.json({ success: true, ...status });
    } catch (err: any) {
      res.status(500).json({
        success: false,
        providerConfigured: false,
        provider: 'none',
        iamAvailable: false,
        missingFields: ['SERVER_CHECK_FAILED'],
        senderConfigured: false,
        error: err?.message || 'Unable to inspect email configuration status.',
      });
    }
  });

  /**
   * POST /api/arena/dispatch-email
   * Authenticated server-side competition email notification dispatch.
   */
  router.post('/dispatch-email', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ success: false, error: 'Unauthorized: Bearer token required.' });
        return;
      }
      const token = authHeader.split('Bearer ')[1].trim();
      const decoded = await adminAuth.verifyIdToken(token).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ success: false, error: 'Unauthorized: Invalid token.' });
        return;
      }

      const body = req.body || {};
      const actorUid = String(body.actorUid || decoded.uid);
      if (actorUid !== decoded.uid && actorUid !== 'system') {
        res.status(403).json({ success: false, error: 'Forbidden: Actor mismatch.' });
        return;
      }

      const result = await dispatchCompetitionEmails({
        eventId: String(body.eventId || ''),
        competitionId: String(body.competitionId || ''),
        competitionName: String(body.competitionName || 'Competition'),
        tradeId: body.tradeId ? String(body.tradeId) : undefined,
        actorUid,
        actorName: String(body.actorName || decoded.name || 'Trader'),
        type: body.type,
        title: String(body.title || ''),
        message: String(body.message || ''),
        link: body.link ? String(body.link) : undefined,
        symbol: body.symbol ? String(body.symbol) : undefined,
        direction: body.direction,
        affectedUid: body.affectedUid ? String(body.affectedUid) : undefined,
        notifyAffectedEvenIfOptedOut: Boolean(body.notifyAffectedEvenIfOptedOut),
        winnerUserId:
          typeof body.winnerUserId === 'string'
            ? body.winnerUserId
            : typeof body.metadata?.winnerUserId === 'string'
            ? body.metadata.winnerUserId
            : undefined,
        privacyMode: body.privacyMode,
        createdAt: typeof body.createdAt === 'number' ? body.createdAt : Date.now(),
      });

      res.json(result);
    } catch (err: any) {
      res.status(500).json({
        success: false,
        providerConfigured: false,
        status: 'Failed',
        sentCount: 0,
        failedCount: 1,
        suppressedCount: 0,
        message: err?.message || 'Failed to dispatch competition email.',
      });
    }
  });

  /**
   * DELETE /api/arena/competitions/:competitionId/trades/:tradeId
   * Authenticated strict-owner deletion of an executed manual competition trade,
   * performing full recalculation of member metrics, trading days, drawdown, eligibility, and winner state.
   */
  router.delete('/competitions/:competitionId/trades/:tradeId', async (req: Request, res: Response) => {
    try {
      const { competitionId, tradeId } = req.params;
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        res.status(401).json({ success: false, message: 'Unauthorized: Authentication required.' });
        return;
      }
      const token = authHeader.split('Bearer ')[1].trim();
      const decoded = await adminAuth.verifyIdToken(token).catch(() => null);
      if (!decoded || !decoded.uid) {
        res.status(401).json({ success: false, message: 'Unauthorized: Invalid token.' });
        return;
      }
      const uid = decoded.uid;

      const arenaRef = adminDb.collection('arenas').doc(competitionId);
      const arenaSnap = await arenaRef.get();
      if (!arenaSnap.exists) {
        res.status(404).json({ success: false, message: 'Competition not found.' });
        return;
      }
      const arenaData = { ...(arenaSnap.data() as Arena), id: arenaSnap.id };
      if (arenaData.state === 'ENDED' || arenaData.state === 'ARCHIVED' || arenaData.status === 'completed' || arenaData.status === 'closed') {
        res.status(400).json({ success: false, message: 'This competition has ended or is archived. Trades cannot be deleted.' });
        return;
      }

      const member = arenaData.members?.[uid];
      if (!member || member.status !== 'accepted') {
        res.status(403).json({ success: false, message: 'You are not an active participant of this competition.' });
        return;
      }
      if (member.isDisqualified || member.complianceStatus === 'DISQUALIFIED') {
        res.status(403).json({ success: false, message: 'Disqualified participants cannot delete historical competition trades.' });
        return;
      }

      let tradeRef = arenaRef.collection('shared_trades').doc(tradeId);
      let tradeSnap = await tradeRef.get();
      if (!tradeSnap.exists) {
        tradeRef = arenaRef.collection('shared_trades').doc(`${competitionId}_${tradeId}`);
        tradeSnap = await tradeRef.get();
      }
      if (!tradeSnap.exists) {
        res.status(404).json({ success: false, message: 'Trade not found in competition.' });
        return;
      }

      const tradeData = { ...(tradeSnap.data() as CompetitionTrade), id: tradeSnap.id };
      if (tradeData.userId !== uid) {
        res.status(403).json({ success: false, message: 'You can only delete your own competition trades.' });
        return;
      }

      const isMT5Locked = Boolean(
        tradeData.tradeSource === 'competition_mt5' ||
          tradeData.tradeSource === 'mt5' ||
          tradeData.mt5AccountId ||
          tradeData.tradingAccountId
      );
      if (isMT5Locked) {
        res.status(400).json({ success: false, message: 'Broker-verified MT5 trades cannot be manually deleted.' });
        return;
      }

      await tradeRef.delete();

      const allTradesSnap = await arenaRef.collection('shared_trades').get();
      const allRemainingTrades: CompetitionTrade[] = [];
      allTradesSnap.forEach((d) => allRemainingTrades.push({ ...(d.data() as CompetitionTrade), id: d.id }));

      const userRemainingTrades = allRemainingTrades.filter((t) => t.userId === uid);
      const now = Date.now();
      const startingCap = arenaData.originalStartingCapital || arenaData.startingCapital || arenaData.startingBalance || 10000;
      const minTrades = arenaData.minTrades || 3;

      const updatedStats = calculateServerParticipantStats(userRemainingTrades, startingCap, minTrades);
      const tradingDays = calculateParticipantTradingDays(allRemainingTrades, arenaData, uid, now);

      const updatedMembers: Record<string, ArenaMember> = { ...(arenaData.members || {}) };
      if (updatedMembers[uid]) {
        const previewMember: ArenaMember = {
          ...updatedMembers[uid],
          stats: updatedStats,
          completedTradingDays: tradingDays.completedTradingDays,
          qualifyingTradingDates: tradingDays.qualifyingTradingDates,
          tradingDaysStatus: tradingDays.status,
        };
        const eligibility = evaluateParticipantEligibility(arenaData, previewMember, allRemainingTrades, now);
        updatedMembers[uid] = {
          ...previewMember,
          eligibilityStatus: eligibility.eligibilityStatus,
        };
      }

      const arenaPreview: Arena = { ...arenaData, members: updatedMembers };
      const winnerResolution = determineVerifiedWinner(
        arenaPreview,
        Object.values(updatedMembers).filter((m) => m.status === 'accepted'),
        allRemainingTrades,
        now
      );

      let nextWinnerEvent = arenaData.winnerEvent || null;
      if (winnerResolution.hasFinalWinner && winnerResolution.winner) {
        const w = winnerResolution.winner;
        nextWinnerEvent = {
          eventId: `winner_${competitionId}_${w.userId}`,
          competitionId,
          competitionName: arenaData.name,
          winnerUserId: w.userId,
          winnerName: w.member.displayName || 'Trader',
          winnerAvatar: w.member.photoURL,
          verifiedResultLabel: `${w.returnPct >= 0 ? '+' : ''}${w.returnPct.toFixed(2)}%`,
          finalizedAt: arenaData.winnerEvent?.winnerUserId === w.userId ? arenaData.winnerEvent.finalizedAt : now,
          winningCriteria: arenaData.winningCriteria || 'Profit Target',
          criteriaSatisfied: winnerResolution.criterionSatisfied,
          netPnl: w.netPnl,
          returnPct: Number(w.returnPct.toFixed(2)),
          totalR: w.totalR,
          completedTradingDays: w.tradingDays.completedTradingDays,
          requiredTradingDays: w.tradingDays.requiredTradingDays,
          prizeTitle: arenaData.prizePool?.enabled ? arenaData.prizePool.title : undefined,
          prizeSummary: arenaData.prizePool?.enabled ? arenaData.prizePool.description : undefined,
          prizeImageStoragePath: arenaData.prizePool?.enabled ? arenaData.prizePool.imageStoragePath : undefined,
          verifiedBy: 'system',
        };
      } else {
        nextWinnerEvent = null;
      }

      const actorDisplay = member.displayName || decoded.name || decoded.email || 'Trader';
      const auditEntry = {
        id: uuidv4(),
        timestamp: now,
        userId: uid,
        userName: actorDisplay,
        action: 'TRADE_DELETED',
        details: `Deleted trade ${tradeData.direction || ''} ${tradeData.market || ''} (${tradeData.result || 'OPEN'})`,
        tradeId: tradeRef.id,
      };
      const activityEntry = {
        id: uuidv4(),
        timestamp: now,
        userId: uid,
        userName: actorDisplay,
        type: 'trade',
        message: `Removed trade on ${tradeData.market || 'market'}.`,
      };

      const updatePayload: Record<string, any> = {
        members: updatedMembers,
        auditTrail: [auditEntry, ...(arenaData.auditTrail || [])].slice(0, 100),
        activities: [activityEntry, ...(arenaData.activities || [])].slice(0, 50),
        updatedAt: now,
      };
      if (nextWinnerEvent) {
        updatePayload.winnerEvent = nextWinnerEvent;
      } else if (arenaData.winnerEvent) {
        const { FieldValue } = await import('firebase-admin/firestore');
        updatePayload.winnerEvent = FieldValue.delete();
      }

      await arenaRef.update(updatePayload);

      dispatchCompetitionEmails({
        eventId: `trade_del_${competitionId}_${tradeRef.id}_${now}`,
        competitionId,
        competitionName: arenaData.name || 'Competition',
        tradeId: tradeRef.id,
        actorUid: uid,
        actorName: actorDisplay,
        type: 'TRADE_DELETED',
        title: 'Competition Trade Removed',
        message: `${actorDisplay} deleted an executed ${tradeData.direction || ''} ${tradeData.market || ''} trade from ${arenaData.name}.`,
        link: `/competitions/${competitionId}/overview`,
        symbol: tradeData.market,
        direction: String(tradeData.direction || '').toLowerCase() === 'sell' ? 'sell' : 'buy',
        privacyMode: arenaData.privacyMode,
        createdAt: now,
      }).catch(() => {});

      res.json({
        success: true,
        deletedTradeId: tradeRef.id,
        updatedStats,
        eligibility: updatedMembers[uid]?.eligibilityStatus,
        winnerCleared: Boolean(arenaData.winnerEvent && !nextWinnerEvent),
        message: 'Trade successfully deleted and competition statistics recalculated.',
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('PERMISSION_DENIED') || err?.code === 7) {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Server Admin Firestore is unavailable on this tier; using authenticated participant SDK delete.',
        });
        return;
      }
      console.error('Delete competition trade error:', err);
      res.status(500).json({ success: false, message: msg || 'Failed to delete competition trade.' });
    }
  });

  /**
   * POST /api/arena/daily-drawdown-snapshot
   * Idempotently persists today's Daily Drawdown Snapshot using Admin SDK if available,
   * returning 503 ADMIN_SDK_UNAVAILABLE cleanly on Starter Tier IAM restriction.
   */
  router.post('/daily-drawdown-snapshot', async (req: Request, res: Response) => {
    try {
      if (!adminAuth || !adminDb) {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Firebase Admin SDK is not initialized on this server.',
        });
        return;
      }

      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(token);
      const body = req.body || {};
      const competitionId = String(body.competitionId || '').trim();
      const participantUid = String(body.participantUid || decoded.uid).trim();
      const dateKey = String(body.dateKey || '').trim();

      if (!competitionId || !dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
        res.status(400).json({ success: false, message: 'Invalid competitionId or dateKey.' });
        return;
      }

      if (participantUid !== decoded.uid) {
        res.status(403).json({ success: false, message: 'You can only update your own daily drawdown snapshot.' });
        return;
      }

      const arenaRef = adminDb.collection('arenas').doc(competitionId);
      const arenaSnap = await arenaRef.get();
      if (!arenaSnap.exists) {
        res.status(404).json({ success: false, message: 'Competition not found.' });
        return;
      }

      const arenaData = arenaSnap.data() as Arena;
      if (!arenaData.members?.[participantUid] && arenaData.ownerId !== participantUid) {
        res.status(403).json({ success: false, message: 'Not a participant of this competition.' });
        return;
      }

      const snapshotId = `${competitionId}_${participantUid}_${dateKey}`.slice(0, 128);
      const snapRef = arenaRef.collection('daily_drawdown_snapshots').doc(snapshotId);
      const { FieldValue } = await import('firebase-admin/firestore');

      await adminDb.runTransaction(async (tx) => {
        const existing = await tx.get(snapRef);
        if (!existing.exists) {
          tx.set(snapRef, {
            snapshotId,
            competitionId,
            participantUid,
            dateKey,
            timeZone: String(body.timeZone || arenaData.timezone || 'UTC'),
            startingBalance: Number(body.startingBalance) || 0,
            startingEquity: Number(body.startingEquity) || 0,
            dailyDrawdownEnabled: Boolean(body.dailyDrawdownEnabled),
            dailyDrawdownLimit: Number(body.dailyDrawdownLimit) || 0,
            dailyFloor: Number(body.dailyFloor) || 0,
            currentBalance: Number(body.currentBalance) || 0,
            currentEquity: Number(body.currentEquity) || 0,
            realizedPnlToday: Number(body.realizedPnlToday) || 0,
            unrealizedPnlToday: Number(body.unrealizedPnlToday) || 0,
            todayNetPnl: Number(body.todayNetPnl) || 0,
            dailyDrawdownUsed: Number(body.dailyDrawdownUsed) || 0,
            dailyDrawdownRemaining: Number(body.dailyDrawdownRemaining) || 0,
            maxIntradayDrawdownToday: Number(body.maxIntradayDrawdownToday) || 0,
            breachedToday: Boolean(body.breachedToday),
            breachedAt: body.breachedToday ? Date.now() : null,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
          return;
        }

        const prev = existing.data() || {};
        const nextBreached = Boolean(prev.breachedToday) || Boolean(body.breachedToday);
        const nextMaxIntraday = Math.max(
          Number(prev.maxIntradayDrawdownToday) || 0,
          Number(body.maxIntradayDrawdownToday) || 0
        );

        tx.update(snapRef, {
          currentBalance: Number(body.currentBalance) || 0,
          currentEquity: Number(body.currentEquity) || 0,
          realizedPnlToday: Number(body.realizedPnlToday) || 0,
          unrealizedPnlToday: Number(body.unrealizedPnlToday) || 0,
          todayNetPnl: Number(body.todayNetPnl) || 0,
          dailyDrawdownUsed: Number(body.dailyDrawdownUsed) || 0,
          dailyDrawdownRemaining: Number(body.dailyDrawdownRemaining) || 0,
          maxIntradayDrawdownToday: nextMaxIntraday,
          breachedToday: nextBreached,
          breachedAt: prev.breachedAt ?? (nextBreached ? Date.now() : null),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });

      res.json({ success: true, snapshotId });
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('PERMISSION_DENIED') || err?.code === 7) {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Server Admin Firestore is unavailable on this tier; using client participant SDK transaction.',
        });
        return;
      }
      console.error('Daily drawdown snapshot error:', err);
      res.status(500).json({ success: false, message: msg || 'Failed to sync daily drawdown snapshot.' });
    }
  });

  /**
   * POST /api/arena/competitions/:competitionId/image-access
   * Access-controlled image resolver for private/public competitions.
   * Verifies Firebase Auth token + competition membership/ownership and prevents path traversal.
   */
  router.post('/competitions/:competitionId/image-access', async (req: Request, res: Response) => {
    try {
      const { competitionId } = req.params;
      const storagePath = String(req.body?.storagePath || '').trim();

      if (!competitionId || !storagePath) {
        res.status(400).json({ success: false, message: 'competitionId and storagePath are required.' });
        return;
      }

      const expectedPrefix = `competitions/${competitionId}/`;
      if (
        !storagePath.startsWith(expectedPrefix) ||
        storagePath.includes('..') ||
        storagePath.includes('\\')
      ) {
        res.status(400).json({ success: false, message: 'Invalid storagePath for this competition.' });
        return;
      }

      if (!adminAuth || !adminDb) {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Firebase Admin SDK is unavailable on this tier.',
        });
        return;
      }

      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }

      const decoded = await adminAuth.verifyIdToken(token).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ success: false, message: 'Invalid authentication token.' });
        return;
      }

      const arenaSnap = await adminDb.collection('arenas').doc(competitionId).get();
      if (!arenaSnap.exists) {
        res.status(404).json({ success: false, message: 'Competition not found.' });
        return;
      }

      const arenaData = arenaSnap.data() as Arena;
      const isPublic = arenaData.visibility === 'public';
      const isOwner = arenaData.ownerId === decoded.uid;
      const member = arenaData.members?.[decoded.uid];
      const isAcceptedMember = Boolean(member && member.status === 'accepted');

      if (!isPublic && !isOwner && !isAcceptedMember) {
        res.status(403).json({ success: false, message: 'Access denied to private competition media.' });
        return;
      }

      // Verify path corresponds to currently configured poster or prize image on the competition document
      const matchesPoster = arenaData.posterStoragePath === storagePath;
      const matchesPrize = arenaData.prizePool?.imageStoragePath === storagePath;
      if (!matchesPoster && !matchesPrize && !isOwner) {
        res.status(403).json({ success: false, message: 'Requested media path is not active on this competition.' });
        return;
      }

      if (matchesPoster && arenaData.posterUrl && !arenaData.posterUrl.startsWith('blob:')) {
        res.json({ success: true, url: arenaData.posterUrl, authorized: true });
        return;
      }
      if (matchesPrize && arenaData.prizePool?.imageUrl && !arenaData.prizePool.imageUrl.startsWith('blob:')) {
        res.json({ success: true, url: arenaData.prizePool.imageUrl, authorized: true });
        return;
      }

      try {
        const { getStorage } = await import('firebase-admin/storage');
        const bucket = getStorage().bucket();
        const file = bucket.file(storagePath);
        const [signedUrl] = await file.getSignedUrl({
          action: 'read',
          expires: Date.now() + 15 * 60 * 1000,
        });
        res.json({ success: true, url: signedUrl, authorized: true, expiresInSeconds: 900 });
        return;
      } catch {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Signed URL signing unavailable on this tier; fallback to authorized Storage download.',
        });
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (msg.includes('PERMISSION_DENIED') || err?.code === 7) {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Server Admin Firestore is unavailable on this tier.',
        });
        return;
      }
      console.error('Image access error:', err);
      res.status(500).json({ success: false, message: msg || 'Failed to resolve image access.' });
    }
  });

  /**
   * POST /api/arena/fetch-image
   * SSRF-hardened authenticated server proxy that fetches a remote HTTPS image URL,
   * enforces max 5 MB size + magic bytes, and returns validated base64 image data
   * so the client uploads it through the shared Trade Screenshot Storage pipeline.
   */
  router.post('/fetch-image', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      const decoded = await adminAuth.verifyIdToken(token).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ success: false, message: 'Invalid authentication token.' });
        return;
      }

      const rawUrl = String(req.body?.url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ success: false, message: 'Please provide an HTTPS image URL.' });
        return;
      }

      let currentUrl = await validateRemoteImageUrl(rawUrl);
      let response: globalThis.Response | null = null;

      for (let hops = 0; hops <= 3; hops++) {
        const resp = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(12000),
          headers: {
            'User-Agent': 'TradeVault-CompetitionMedia/1.0',
            Accept: 'image/jpeg,image/png,image/webp',
          },
        });

        if (resp.status >= 300 && resp.status < 400) {
          const location = resp.headers.get('location');
          if (!location || hops === 3) {
            res.status(422).json({ success: false, message: UNSUPPORTED_IMAGE_URL_ERROR });
            return;
          }
          const nextUrl = new URL(location, currentUrl).toString();
          currentUrl = await validateRemoteImageUrl(nextUrl);
          continue;
        }

        response = resp;
        break;
      }

      if (!response || !response.ok) {
        res.status(422).json({ success: false, message: UNSUPPORTED_IMAGE_URL_ERROR });
        return;
      }

      const headerContentType = String(response.headers.get('content-type') || '').toLowerCase();
      if (
        headerContentType &&
        (headerContentType.includes('text/html') ||
          headerContentType.includes('svg') ||
          headerContentType.includes('application/json') ||
          headerContentType.includes('text/plain'))
      ) {
        res.status(422).json({ success: false, message: UNSUPPORTED_IMAGE_URL_ERROR });
        return;
      }

      const contentLengthRaw = response.headers.get('content-length');
      if (contentLengthRaw) {
        const declaredSize = Number(contentLengthRaw);
        if (Number.isFinite(declaredSize) && declaredSize > MAX_REMOTE_IMAGE_BYTES) {
          res.status(413).json({ success: false, message: 'Image must be 5 MB or smaller.' });
          return;
        }
      }

      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let totalBytes = 0;

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_REMOTE_IMAGE_BYTES) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            res.status(413).json({ success: false, message: 'Image must be 5 MB or smaller.' });
            return;
          }
          chunks.push(value);
        }
      } else {
        const buf = new Uint8Array(await response.arrayBuffer());
        if (buf.byteLength > MAX_REMOTE_IMAGE_BYTES) {
          res.status(413).json({ success: false, message: 'Image must be 5 MB or smaller.' });
          return;
        }
        totalBytes = buf.byteLength;
        chunks.push(buf);
      }

      if (totalBytes <= 0) {
        res.status(422).json({ success: false, message: UNSUPPORTED_IMAGE_URL_ERROR });
        return;
      }

      const combined = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
      const detectedMime = detectServerImageMime(new Uint8Array(combined.subarray(0, 16)));
      if (!detectedMime) {
        res.status(422).json({ success: false, message: UNSUPPORTED_IMAGE_URL_ERROR });
        return;
      }

      const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
      const rawLeaf = decodeURIComponent(currentUrl.pathname.split('/').pop() || '').replace(/[^a-zA-Z0-9._-]/g, '_');
      const fileName = rawLeaf && /\.(jpe?g|png|webp)$/i.test(rawLeaf) ? rawLeaf : `imported_image.${ext}`;

      res.json({
        success: true,
        base64: combined.toString('base64'),
        contentType: detectedMime,
        fileName,
        size: combined.byteLength,
      });
    } catch (err: any) {
      const msg = String(err?.message || '');
      const status = msg.includes('URL') || msg.includes('HTTPS') || msg.includes('network') || msg.includes('IP') || msg.includes('resolved')
        ? 400
        : 422;
      res.status(status).json({
        success: false,
        message: msg || UNSUPPORTED_IMAGE_URL_ERROR,
      });
    }
  });

  /**
   * POST /api/arena/upload-image
   * Authenticated server-side Firebase Storage relay fallback when client browser
   * uploadBytes encounters bucket CORS restrictions.
   */
  router.post('/upload-image', async (req: Request, res: Response) => {
    try {
      const authHeader = req.headers.authorization || '';
      const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      if (!token) {
        res.status(401).json({ success: false, message: 'Authentication required.' });
        return;
      }
      const decoded = await adminAuth.verifyIdToken(token).catch(() => null);
      if (!decoded?.uid) {
        res.status(401).json({ success: false, message: 'Invalid authentication token.' });
        return;
      }

      const competitionId = String(req.body?.competitionId || '').trim();
      const kind = req.body?.kind === 'poster' ? 'poster' : 'prize';
      const fileName = String(req.body?.fileName || 'image.jpg').replace(/[^a-zA-Z0-9._-]/g, '_');
      const base64 = String(req.body?.base64 || '');

      if (!competitionId || !/^[a-zA-Z0-9_-]{3,128}$/.test(competitionId) || !base64) {
        res.status(400).json({ success: false, message: 'Valid competitionId and image payload are required.' });
        return;
      }

      const buffer = Buffer.from(base64, 'base64');
      if (buffer.byteLength <= 0 || buffer.byteLength > MAX_REMOTE_IMAGE_BYTES) {
        res.status(413).json({ success: false, message: 'Image must be 5 MB or smaller.' });
        return;
      }

      const detectedMime = detectServerImageMime(new Uint8Array(buffer.subarray(0, 16)));
      if (!detectedMime) {
        res.status(422).json({ success: false, message: 'Only valid JPG, PNG, and WebP images are supported.' });
        return;
      }

      const ext = detectedMime === 'image/png' ? 'png' : detectedMime === 'image/webp' ? 'webp' : 'jpg';
      const leafName = `${Date.now()}_${uuidv4().slice(0, 8)}_${fileName.replace(/\.[^.]+$/, '').slice(0, 32) || 'image'}.${ext}`;
      const storagePath = `competitions/${competitionId}/${kind}/${leafName}`;

      try {
        const { getStorage } = await import('firebase-admin/storage');
        const bucket = getStorage().bucket();
        const file = bucket.file(storagePath);
        const downloadToken = uuidv4();
        await file.save(buffer, {
          resumable: false,
          metadata: {
            contentType: detectedMime,
            cacheControl: 'private,max-age=3600',
            metadata: {
              firebaseStorageDownloadTokens: downloadToken,
              competitionId,
              kind,
              ownerUid: decoded.uid,
              uploadedBy: decoded.uid,
            },
          },
        });
        const bucketName = bucket.name;
        const encodedPath = encodeURIComponent(storagePath);
        const url = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodedPath}?alt=media&token=${downloadToken}`;
        res.json({
          success: true,
          url,
          storagePath,
          contentType: detectedMime,
          size: buffer.byteLength,
        });
      } catch {
        res.status(503).json({
          success: false,
          code: 'ADMIN_SDK_UNAVAILABLE',
          message: 'Server Storage relay unavailable on this tier.',
        });
      }
    } catch (err: any) {
      res.status(500).json({ success: false, message: err?.message || 'Failed to upload image.' });
    }
  });

  return router;
}



