import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import type {
  Arena,
  CompetitionEmailStatus,
  CompetitionEventType,
  CompetitionNotification,
  CompetitionNotificationPreference,
  PrivacyMode,
} from '@/types';

export interface CompetitionEmailEvent {
  eventId: string;
  competitionId: string;
  tradeId: string;

  actorUid: string;
  actorName: string;

  symbol: string;
  direction: "buy" | "sell";

  createdAt: number;
}

export interface EmailRecipientPreference {
  uid: string;
  email: string;
  competitionActivityEnabled: boolean;
  emailEnabled: boolean;
}

export interface CompetitionChannelPreferences {
  enabled: boolean;
  emailEnabled: boolean;
}

export function getEligibleEmailRecipients(
  recipients: EmailRecipientPreference[],
  actorUid: string
) {
  return recipients.filter(recipient =>
    recipient.uid !== actorUid &&
    recipient.competitionActivityEnabled &&
    recipient.emailEnabled &&
    recipient.email.trim().length > 0
  );
}

export async function fetchCompetitionEmailStatus(): Promise<CompetitionEmailStatus> {
  try {
    const resp = await fetch('/api/arena/email-status', {
      method: 'GET',
      credentials: 'include',
    });
    if (resp.ok) {
      return (await resp.json()) as CompetitionEmailStatus;
    }
  } catch {
    // Non-fatal fallback
  }
  return {
    provider: 'none',
    providerConfigured: false,
    iamAvailable: false,
    missingFields: ['EMAIL_PROVIDER', 'EMAIL_FROM'],
    senderConfigured: false,
    fromAddressConfigured: false,
    status: 'Requires Email Configuration',
    warning: 'Email delivery service status could not be verified.',
  };
}

const BROWSER_NOTIF_PREF_KEY = 'tradevault_browser_competition_notifs';

export function isBrowserPushPreferenceEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  return localStorage.getItem(BROWSER_NOTIF_PREF_KEY) === 'true';
}

export function setBrowserPushPreferenceEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(BROWSER_NOTIF_PREF_KEY, String(enabled));
}

export function getBrowserNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestBrowserNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      setBrowserPushPreferenceEnabled(true);
    } else {
      setBrowserPushPreferenceEnabled(false);
    }
    return result;
  } catch {
    return 'denied';
  }
}

/**
 * Subscribe to both In-App and Email opt-in preferences for a competition.
 * Preserves existing saved `enabled` state and explicitly defaults `emailEnabled` to false.
 */
export function subscribeCompetitionNotificationPrefs(
  competitionId: string,
  userId: string,
  callback: (prefs: CompetitionChannelPreferences) => void
): () => void {
  if (!competitionId || !userId) {
    callback({ enabled: false, emailEnabled: false });
    return () => {};
  }
  const prefRef = doc(db, 'arenas', competitionId, 'notification_prefs', userId);
  return onSnapshot(
    prefRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as CompetitionNotificationPreference;
        callback({
          enabled: data.enabled === true,
          emailEnabled: data.emailEnabled === true,
        });
      } else {
        callback({ enabled: false, emailEnabled: false });
      }
    },
    () => {
      callback({ enabled: false, emailEnabled: false });
    }
  );
}

/**
 * Subscribe to a user's opt-in preference for a specific competition.
 * Defaults to OFF (false) when no preference document exists.
 */
export function subscribeCompetitionNotificationPref(
  competitionId: string,
  userId: string,
  callback: (enabled: boolean) => void
): () => void {
  return subscribeCompetitionNotificationPrefs(competitionId, userId, (prefs) => {
    callback(prefs.enabled);
  });
}

/**
 * Persist a user's opt-in preference for a competition without overwriting saved channel states.
 */
export async function setCompetitionNotificationPref(
  competitionId: string,
  userId: string,
  enabled: boolean,
  emailEnabled?: boolean
): Promise<void> {
  if (!competitionId || !userId) return;
  const prefRef = doc(db, 'arenas', competitionId, 'notification_prefs', userId);
  const payload: CompetitionNotificationPreference = {
    competitionId,
    userId,
    enabled,
    ...(emailEnabled !== undefined ? { emailEnabled } : {}),
    updatedAt: Date.now(),
  };
  await setDoc(prefRef, payload, { merge: true });
}

/**
 * Persist email opt-in independently while preserving existing saved `enabled` value.
 */
export async function setCompetitionEmailPref(
  competitionId: string,
  userId: string,
  emailEnabled: boolean,
  currentInAppEnabled?: boolean
): Promise<void> {
  if (!competitionId || !userId) return;
  const prefRef = doc(db, 'arenas', competitionId, 'notification_prefs', userId);
  let resolvedInApp = currentInAppEnabled;
  if (resolvedInApp === undefined) {
    const existingSnap = await getDoc(prefRef).catch(() => null);
    resolvedInApp = existingSnap?.exists()
      ? (existingSnap.data() as CompetitionNotificationPreference).enabled === true
      : false;
  }
  const payload: CompetitionNotificationPreference = {
    competitionId,
    userId,
    enabled: Boolean(resolvedInApp),
    emailEnabled: Boolean(emailEnabled),
    updatedAt: Date.now(),
  };
  await setDoc(prefRef, payload, { merge: true });
}

export interface DispatchCompetitionEventInput {
  eventId: string;
  arena: Pick<Arena, 'id' | 'name' | 'members' | 'memberIds'> & { privacyMode?: PrivacyMode };
  actorUid: string;
  actorName: string;
  type: CompetitionEventType;
  title: string;
  message: string;
  link?: string;
  affectedUid?: string;
  notifyAffectedEvenIfOptedOut?: boolean;
  metadata?: Record<string, any>;
  tradeId?: string;
  symbol?: string;
  direction?: 'buy' | 'sell' | 'BUY' | 'SELL';
  winnerName?: string;
  verifiedResult?: string;
  prizeSummary?: string;
  criteriaSatisfied?: string;
}

/**
 * Pure recipient resolver for automatic competition In-App & Email notifications.
 * Excludes disqualified/non-accepted members, excludes actorUid on ordinary events,
 * includes affectedUid on removal/DQ/breach events, and includes all active eligible
 * members (including winner/actor) on FINAL_WINNER / COMPETITION_COMPLETED.
 */
export function resolveAutomaticCompetitionRecipients(params: {
  arena: Pick<Arena, 'id' | 'members' | 'memberIds'>;
  actorUid: string;
  type: CompetitionEventType | string;
  affectedUid?: string;
  notifyAffectedEvenIfOptedOut?: boolean;
  winnerUserId?: string;
}): string[] {
  const { arena, actorUid, type, affectedUid, notifyAffectedEvenIfOptedOut, winnerUserId } = params;
  const isWinnerBroadcast =
    type === 'FINAL_WINNER' || String(type) === 'COMPETITION_COMPLETED';

  const activeUids = new Set<string>();
  Object.values(arena?.members || {}).forEach((m) => {
    if (!m || !m.userId) return;
    if (m.status !== 'accepted') return;
    if (m.isDisqualified || m.complianceStatus === 'DISQUALIFIED') return;
    activeUids.add(m.userId);
  });

  if (isWinnerBroadcast) {
    if (
      winnerUserId &&
      arena?.members?.[winnerUserId]?.status === 'accepted' &&
      !arena?.members?.[winnerUserId]?.isDisqualified &&
      arena?.members?.[winnerUserId]?.complianceStatus !== 'DISQUALIFIED'
    ) {
      activeUids.add(winnerUserId);
    }
    return Array.from(activeUids);
  }

  if (affectedUid && notifyAffectedEvenIfOptedOut) {
    activeUids.add(affectedUid);
  }

  return Array.from(activeUids).filter((uid) => {
    if (uid === actorUid) {
      return Boolean(affectedUid && notifyAffectedEvenIfOptedOut && uid === affectedUid);
    }
    return true;
  });
}

/**
 * Dispatches idempotent competition activity notifications (In-App + Server Email)
 * automatically to active eligible competition members without per-competition switches.
 */
export async function dispatchCompetitionEvent(
  input: DispatchCompetitionEventInput
): Promise<{ deliveredCount: number; deduplicated: boolean }> {
  try {
    const {
      eventId,
      arena,
      actorUid,
      actorName,
      type,
      title,
      message,
      link,
      affectedUid,
      notifyAffectedEvenIfOptedOut = false,
      metadata,
      tradeId,
      symbol,
      direction,
      winnerName,
      verifiedResult,
      prizeSummary,
      criteriaSatisfied,
    } = input;

    if (!eventId || !arena?.id) {
      return { deliveredCount: 0, deduplicated: false };
    }

    const signedInUid = auth.currentUser?.uid || '';
    const effectiveActorUid = signedInUid || actorUid;
    const winnerUserId = typeof metadata?.winnerUserId === 'string' ? metadata.winnerUserId : undefined;

    // 1. Automatically resolve eligible competition recipients (no opt-in switches required)
    let recipients = resolveAutomaticCompetitionRecipients({
      arena,
      actorUid: effectiveActorUid,
      type,
      affectedUid,
      notifyAffectedEvenIfOptedOut,
      winnerUserId,
    });

    if (recipients.length === 0) {
      return { deliveredCount: 0, deduplicated: false };
    }

    let safeTitle = title;
    let safeMessage = message;
    let safeLink = link || `/competitions/${arena.id}/overview`;

    // 2. Server-side idempotency validation via /api/arena/validate-event
    try {
      const resp = await fetch('/api/arena/validate-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId,
          competitionId: arena.id,
          competitionName: arena.name,
          actorUid: effectiveActorUid,
          actorName,
          type,
          title,
          message,
          recipientUids: recipients,
          includeActorForRemoval: notifyAffectedEvenIfOptedOut,
          affectedUid,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        if (data.deduplicated) {
          return { deliveredCount: 0, deduplicated: true };
        }
        if (data.event && Array.isArray(data.event.recipients)) {
          recipients = data.event.recipients;
          safeTitle = data.event.title || safeTitle;
          safeMessage = data.event.message || safeMessage;
        }
      }
    } catch {
      // Proceed with deterministic Firestore doc IDs even if local API call is unreachable
    }

    // 3. Write idempotent In-App notification records in Firestore batches (requires signedInUid == data.actorUid)
    const now = Date.now();
    let committedCount = 0;
    if (signedInUid && recipients.length > 0) {
      const BATCH_SIZE = 400;
      for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
        const batch = writeBatch(db);
        const chunk = recipients.slice(i, i + BATCH_SIZE);

        for (const recipientUid of chunk) {
          const notifId = `${eventId}_${recipientUid}`;
          const notifRef = doc(db, 'users', recipientUid, 'competition_notifications', notifId);
          const notif: CompetitionNotification = {
            id: notifId,
            eventId,
            competitionId: arena.id,
            competitionName: arena.name,
            recipientUid,
            actorUid: signedInUid,
            actorName,
            type,
            category: 'competition',
            title: safeTitle,
            message: safeMessage,
            link: safeLink,
            actionUrl: safeLink,
            read: false,
            readAt: null,
            createdAt: now,
            ...(metadata ? { metadata } : {}),
          };
          batch.set(notifRef, notif, { merge: true });
        }
        await batch.commit();
        committedCount += chunk.length;
      }
    }

    // 4. Automatically trigger real server-side Email dispatch (non-blocking, honors global suppression server-side)
    try {
      const token = typeof window !== 'undefined' ? await auth.currentUser?.getIdToken() : null;
      if (token && recipients.length > 0) {
        await fetch('/api/arena/dispatch-email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          credentials: 'include',
          body: JSON.stringify({
            eventId,
            competitionId: arena.id,
            competitionName: arena.name || 'Competition',
            actorUid: effectiveActorUid,
            actorName,
            type,
            title: safeTitle,
            message: safeMessage,
            link: safeLink,
            privacyMode: arena.privacyMode || 'Standard',
            tradeId,
            symbol,
            direction: direction ? String(direction).toLowerCase() : undefined,
            winnerName,
            winnerUserId,
            verifiedResult,
            prizeSummary,
            criteriaSatisfied,
            affectedUid,
            notifyAffectedEvenIfOptedOut,
            metadata,
            createdAt: now,
          }),
        });
      }
    } catch {
      // Never block primary competition flow or pretend email succeeded
    }

    return { deliveredCount: committedCount || recipients.length, deduplicated: false };
  } catch (err) {
    console.warn('Non-blocking competition notification dispatch notice:', err);
    return { deliveredCount: 0, deduplicated: false };
  }
}

/**
 * Subscribe to the authenticated user's real-time competition notifications.
 */
export function subscribeUserCompetitionNotifications(
  userId: string,
  maxCount: number,
  onUpdate: (notifications: CompetitionNotification[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }

  const notifRef = collection(db, 'users', userId, 'competition_notifications');
  const q = query(notifRef, orderBy('createdAt', 'desc'), limit(maxCount));

  let initialLoaded = false;
  const seenIds = new Set<string>();

  return onSnapshot(
    q,
    (snap) => {
      const items: CompetitionNotification[] = [];
      snap.forEach((docSnap) => {
        const item = { ...(docSnap.data() as CompetitionNotification), id: docSnap.id };
        items.push(item);

        // Fire optional browser Notification ONLY for newly arrived unread events while tab is active & permission granted
        if (
          initialLoaded &&
          !seenIds.has(item.id) &&
          !item.read &&
          isBrowserPushPreferenceEnabled() &&
          typeof window !== 'undefined' &&
          'Notification' in window &&
          Notification.permission === 'granted'
        ) {
          try {
            new Notification(item.title, {
              body: `${item.competitionName}: ${item.message}`,
              tag: item.eventId,
            });
          } catch {
            // Browser may block Notification constructor in some contexts
          }
        }
        seenIds.add(item.id);
      });
      initialLoaded = true;
      onUpdate(items);
    },
    (err) => {
      console.warn('Competition notifications listener notice:', err);
      onUpdate([]);
    }
  );
}

export async function markCompetitionNotificationRead(
  userId: string,
  notificationId: string
): Promise<void> {
  if (!userId || !notificationId) return;
  const ref = doc(db, 'users', userId, 'competition_notifications', notificationId);
  await updateDoc(ref, { read: true, readAt: Date.now() });
}

export async function markCompetitionNotificationUnread(
  userId: string,
  notificationId: string
): Promise<void> {
  if (!userId || !notificationId) return;
  const ref = doc(db, 'users', userId, 'competition_notifications', notificationId);
  await updateDoc(ref, { read: false, readAt: null });
}

export async function deleteCompetitionNotification(
  userId: string,
  notificationId: string
): Promise<void> {
  if (!userId || !notificationId) return;
  const ref = doc(db, 'users', userId, 'competition_notifications', notificationId);
  await deleteDoc(ref);
}

export async function markAllCompetitionNotificationsRead(
  userId: string,
  notifications: CompetitionNotification[]
): Promise<void> {
  if (!userId) return;
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;

  const now = Date.now();
  const BATCH_SIZE = 400;
  for (let i = 0; i < unread.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    unread.slice(i, i + BATCH_SIZE).forEach((n) => {
      const ref = doc(db, 'users', userId, 'competition_notifications', n.id);
      batch.update(ref, { read: true, readAt: now });
    });
    await batch.commit();
  }
}

/**
 * Track whether the current user has already viewed a specific Verified Winner celebration.
 */
export async function hasSeenWinnerCelebration(userId: string, winnerEventId: string): Promise<boolean> {
  if (!winnerEventId) return true;
  const localKey = `tv_winner_celebrated_${userId}_${winnerEventId}`;
  if (typeof window !== 'undefined' && localStorage.getItem(localKey) === 'true') {
    return true;
  }
  if (!userId) return false;
  try {
    const ref = doc(db, 'users', userId, 'winner_acknowledgments', winnerEventId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      if (typeof window !== 'undefined') localStorage.setItem(localKey, 'true');
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function markWinnerCelebrationSeen(
  userId: string,
  winnerEventId: string,
  competitionId: string
): Promise<void> {
  if (!winnerEventId) return;
  const localKey = `tv_winner_celebrated_${userId}_${winnerEventId}`;
  if (typeof window !== 'undefined') {
    localStorage.setItem(localKey, 'true');
  }
  if (!userId) return;
  try {
    const ref = doc(db, 'users', userId, 'winner_acknowledgments', winnerEventId);
    await setDoc(
      ref,
      {
        eventId: winnerEventId,
        competitionId,
        seenAt: Date.now(),
      },
      { merge: true }
    );
  } catch {
    // Local cache already guards against replay
  }
}
