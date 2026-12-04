import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { AppNotification, NotificationCategory } from '@/types';
import {
  createAppNotification,
  deleteAppNotification,
  markAllUnifiedNotificationsRead,
  markAppNotificationReadState,
  subscribeAllUserNotifications,
  type CreateAppNotificationInput,
} from '@/lib/appNotificationService';

interface NotificationContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  unreadByCategory: Record<NotificationCategory, number>;
  loading: boolean;
  markAsRead: (notification: AppNotification) => Promise<void>;
  markAsUnread: (notification: AppNotification) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  deleteNotification: (notification: AppNotification) => Promise<void>;
  dispatchNotification: (input: Omit<CreateAppNotificationInput, 'userId'>) => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

export function NotificationProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    if (!user?.uid) {
      setNotifications([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsub = subscribeAllUserNotifications(user.uid, 100, (items) => {
      setNotifications(items);
      setLoading(false);
    });

    return () => unsub();
  }, [user?.uid]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const unreadByCategory = useMemo(() => {
    const counts: Record<NotificationCategory, number> = {
      competition: 0,
      trading: 0,
      feature_unlock: 0,
      account_security: 0,
      platform: 0,
    };
    for (const item of notifications) {
      if (!item.read && item.category in counts) {
        counts[item.category] += 1;
      }
    }
    return counts;
  }, [notifications]);

  const markAsRead = async (notification: AppNotification) => {
    if (!user?.uid || notification.read) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === notification.id ? { ...n, read: true, readAt: Date.now() } : n))
    );
    await markAppNotificationReadState(user.uid, notification, true);
  };

  const markAsUnread = async (notification: AppNotification) => {
    if (!user?.uid || !notification.read) return;
    setNotifications((prev) =>
      prev.map((n) => (n.id === notification.id ? { ...n, read: false, readAt: null } : n))
    );
    await markAppNotificationReadState(user.uid, notification, false);
  };

  const markAllAsRead = async () => {
    if (!user?.uid || unreadCount === 0) return;
    const now = Date.now();
    setNotifications((prev) => prev.map((n) => (n.read ? n : { ...n, read: true, readAt: now })));
    await markAllUnifiedNotificationsRead(user.uid, notifications);
  };

  const deleteNotification = async (notification: AppNotification) => {
    if (!user?.uid) return;
    setNotifications((prev) => prev.filter((n) => n.id !== notification.id));
    await deleteAppNotification(user.uid, notification);
  };

  const dispatchNotification = async (input: Omit<CreateAppNotificationInput, 'userId'>) => {
    if (!user?.uid) return;
    await createAppNotification({
      ...input,
      userId: user.uid,
    });
  };

  return (
    <NotificationContext.Provider
      value={{
        notifications,
        unreadCount,
        unreadByCategory,
        loading,
        markAsRead,
        markAsUnread,
        markAllAsRead,
        deleteNotification,
        dispatchNotification,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return ctx;
}
