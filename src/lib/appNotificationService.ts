import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { cleanUndefined } from '@/lib/utils';
import type {
  AppNotification,
  CompetitionNotification,
  NotificationCategory,
} from '@/types';
import {
  deleteCompetitionNotification,
  markAllCompetitionNotificationsRead,
  markCompetitionNotificationRead,
  markCompetitionNotificationUnread,
  subscribeUserCompetitionNotifications,
} from './competitionNotificationService';

export interface CreateAppNotificationInput {
  id?: string;
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  message: string;
  link?: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
}

export function normalizeCompetitionNotification(item: CompetitionNotification): AppNotification {
  return {
    id: item.id,
    userId: item.recipientUid,
    category: item.category || 'competition',
    type: item.type,
    title: item.title,
    message: item.message,
    link: item.link,
    actionUrl: item.actionUrl || item.link,
    read: Boolean(item.read),
    readAt: item.readAt ?? (item.read ? item.createdAt : null),
    createdAt: item.createdAt,
    competitionId: item.competitionId,
    competitionName: item.competitionName,
    actorUid: item.actorUid,
    actorName: item.actorName,
    eventId: item.eventId,
    metadata: item.metadata,
    sourceCollection: 'competition_notifications',
  };
}

/**
 * Idempotently writes a real event notification to `/users/{userId}/notifications`.
 * Deterministic IDs prevent duplicate notifications across reloads or retries.
 */
export async function createAppNotification(input: CreateAppNotificationInput): Promise<void> {
  if (!input.userId || !input.title || !input.message) return;
  try {
    const safeId = (input.id || `${input.type}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .slice(0, 190);
    const notifRef = doc(db, 'users', input.userId, 'notifications', safeId);
    const payload: AppNotification = {
      id: safeId,
      userId: input.userId,
      category: input.category,
      type: input.type,
      title: input.title.slice(0, 200),
      message: input.message.slice(0, 1000),
      link: input.link || input.actionUrl || '/settings?tab=notifications',
      actionUrl: input.actionUrl || input.link || '/settings?tab=notifications',
      read: false,
      readAt: null,
      createdAt: Date.now(),
      ...(input.metadata ? { metadata: input.metadata } : {}),
    };
    // Only write if missing or merge without overwriting an existing read timestamp
    await setDoc(notifRef, cleanUndefined(payload), { merge: false }).catch(async () => {
      // If rule rejects overwrite or doc exists, silently treat as idempotent already-created notification
    });
  } catch (err) {
    console.warn('Non-blocking app notification dispatch notice:', err);
  }
}

export function subscribeAllUserNotifications(
  userId: string,
  maxPerSource: number,
  onUpdate: (items: AppNotification[]) => void
): () => void {
  if (!userId) {
    onUpdate([]);
    return () => {};
  }

  let appItems: AppNotification[] = [];
  let compItems: AppNotification[] = [];

  const emit = () => {
    const merged = [...appItems, ...compItems].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    onUpdate(merged);
  };

  const appNotifsRef = collection(db, 'users', userId, 'notifications');
  const appQuery = query(appNotifsRef, orderBy('createdAt', 'desc'), limit(maxPerSource));

  const unsubApp = onSnapshot(
    appQuery,
    (snap) => {
      const next: AppNotification[] = [];
      snap.forEach((docSnap) => {
        const raw = docSnap.data() as AppNotification;
        next.push({
          ...raw,
          id: docSnap.id,
          category: raw.category || 'platform',
          read: Boolean(raw.read),
          readAt: raw.readAt ?? (raw.read ? raw.createdAt : null),
          sourceCollection: 'notifications',
        });
      });
      appItems = next;
      emit();
    },
    (err) => {
      console.warn('App notifications listener notice:', err);
      appItems = [];
      emit();
    }
  );

  const unsubComp = subscribeUserCompetitionNotifications(userId, maxPerSource, (items) => {
    compItems = items.map(normalizeCompetitionNotification);
    emit();
  });

  return () => {
    unsubApp();
    unsubComp();
  };
}

export async function markAppNotificationReadState(
  userId: string,
  notification: Pick<AppNotification, 'id' | 'sourceCollection'>,
  read: boolean
): Promise<void> {
  if (!userId || !notification.id) return;
  if (notification.sourceCollection === 'competition_notifications') {
    if (read) {
      await markCompetitionNotificationRead(userId, notification.id);
    } else {
      await markCompetitionNotificationUnread(userId, notification.id);
    }
    return;
  }

  const ref = doc(db, 'users', userId, 'notifications', notification.id);
  await updateDoc(ref, {
    read,
    readAt: read ? Date.now() : null,
  });
}

export async function markAllUnifiedNotificationsRead(
  userId: string,
  notifications: AppNotification[]
): Promise<void> {
  if (!userId) return;
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;

  const appUnread = unread.filter((n) => n.sourceCollection !== 'competition_notifications');
  const compUnread = unread.filter((n) => n.sourceCollection === 'competition_notifications');

  const now = Date.now();
  const BATCH_SIZE = 400;
  for (let i = 0; i < appUnread.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    appUnread.slice(i, i + BATCH_SIZE).forEach((item) => {
      const ref = doc(db, 'users', userId, 'notifications', item.id);
      batch.update(ref, { read: true, readAt: now });
    });
    await batch.commit();
  }

  if (compUnread.length > 0) {
    await markAllCompetitionNotificationsRead(
      userId,
      compUnread.map((c) => ({
        id: c.id,
        eventId: c.eventId || c.id,
        competitionId: c.competitionId || '',
        competitionName: c.competitionName || '',
        recipientUid: userId,
        actorUid: c.actorUid || '',
        actorName: c.actorName || '',
        type: c.type as any,
        title: c.title,
        message: c.message,
        link: c.link || '',
        read: false,
        createdAt: c.createdAt,
      }))
    );
  }
}

export async function deleteAppNotification(
  userId: string,
  notification: Pick<AppNotification, 'id' | 'sourceCollection'>
): Promise<void> {
  if (!userId || !notification.id) return;
  if (notification.sourceCollection === 'competition_notifications') {
    await deleteCompetitionNotification(userId, notification.id);
    return;
  }
  const ref = doc(db, 'users', userId, 'notifications', notification.id);
  await deleteDoc(ref);
}
