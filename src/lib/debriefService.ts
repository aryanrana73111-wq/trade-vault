import { db } from './firebase';
import { doc, getDoc, setDoc, collection, getDocs, query, orderBy } from 'firebase/firestore';
import { Trade } from '@/types';

export interface DailyReview {
  id?: string; // YYYY-MM-DD
  userId?: string;
  date: string; // YYYY-MM-DD
  tradesCount?: number;
  netPnl?: number;
  winRate?: number;
  mainMistake?: string;
  bestDecision?: string;
  worstDecision?: string;
  lessonsLearned?: string;
  tomorrowGoal?: string;
  disciplineRating?: number;
  updatedAt?: number;
}

export interface WeeklyReview {
  id?: string; // e.g. 2026-W45
  userId?: string;
  weekKey: string;
  startDate?: string;
  endDate?: string;
  totalTrades?: number;
  netPnl?: number;
  winRate?: number;
  topStrategy?: string;
  topSession?: string;
  frequentMistakes?: string;
  disciplineObservations?: string;
  nextWeekGoals?: string;
  updatedAt?: number;
}

const LOCAL_DAILY_PREFIX = 'tv_daily_review_';
const LOCAL_WEEKLY_PREFIX = 'tv_weekly_review_';

export async function getDailyReview(arg1: string, arg2?: string): Promise<DailyReview | null> {
  // Support both (userId, dateStr) and (dateStr, userId)
  const isArg1Date = /^\d{4}-\d{2}-\d{2}$/.test(arg1);
  const dateStr = isArg1Date ? arg1 : (arg2 || '');
  const userId = isArg1Date ? (arg2 || 'guest') : arg1;

  // Try local first for instant responsive feel
  try {
    const local = localStorage.getItem(`${LOCAL_DAILY_PREFIX}${userId}_${dateStr}`);
    if (local) return JSON.parse(local);
  } catch {}

  if (!userId || !db || !dateStr) return null;

  try {
    const ref = doc(db, 'users', userId, 'daily_reviews', dateStr);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as DailyReview;
      try {
        localStorage.setItem(`${LOCAL_DAILY_PREFIX}${userId}_${dateStr}`, JSON.stringify(data));
      } catch {}
      return data;
    }
  } catch (err) {
    console.warn('Could not fetch daily review from Firestore:', err);
  }
  return null;
}

export async function saveDailyReview(arg1: string | DailyReview, arg2?: string | DailyReview): Promise<void> {
  let userId: string;
  let review: DailyReview;

  if (typeof arg1 === 'string') {
    userId = arg1;
    review = (arg2 as DailyReview) || { date: '' };
  } else {
    review = arg1;
    userId = (typeof arg2 === 'string' ? arg2 : review.userId) || 'guest';
  }

  const dateKey = review.date;
  if (!dateKey) return;

  try {
    localStorage.setItem(`${LOCAL_DAILY_PREFIX}${userId}_${dateKey}`, JSON.stringify(review));
  } catch {}

  if (!userId || !db || userId === 'guest') return;

  try {
    const ref = doc(db, 'users', userId, 'daily_reviews', dateKey);
    await setDoc(ref, {
      ...review,
      id: dateKey,
      userId,
      updatedAt: Date.now()
    }, { merge: true });
  } catch (err) {
    console.error('Failed to save daily review to Firestore:', err);
  }
}

export async function getWeeklyReview(userId: string, weekKey: string): Promise<WeeklyReview | null> {
  try {
    const local = localStorage.getItem(`${LOCAL_WEEKLY_PREFIX}${userId}_${weekKey}`);
    if (local) return JSON.parse(local);
  } catch {}

  if (!userId || !db) return null;

  try {
    const ref = doc(db, 'users', userId, 'weekly_reviews', weekKey);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as WeeklyReview;
      try {
        localStorage.setItem(`${LOCAL_WEEKLY_PREFIX}${userId}_${weekKey}`, JSON.stringify(data));
      } catch {}
      return data;
    }
  } catch (err) {
    console.warn('Could not fetch weekly review from Firestore:', err);
  }
  return null;
}

export async function saveWeeklyReview(userId: string, review: WeeklyReview): Promise<void> {
  try {
    localStorage.setItem(`${LOCAL_WEEKLY_PREFIX}${userId}_${review.weekKey}`, JSON.stringify(review));
  } catch {}

  if (!userId || !db) return;

  try {
    const ref = doc(db, 'users', userId, 'weekly_reviews', review.weekKey);
    await setDoc(ref, {
      ...review,
      updatedAt: Date.now()
    }, { merge: true });
  } catch (err) {
    console.error('Failed to save weekly review to Firestore:', err);
  }
}

/**
 * Derives factual daily performance statistics from recorded trade history
 */
export function computeDailyStatsFromTrades(trades: Trade[], dateStr: string) {
  const dayTrades = trades.filter(t => {
    if (!t?.date) return false;
    const d = new Date(t.date).toISOString().split('T')[0];
    return d === dateStr;
  });

  const closed = dayTrades.filter(t => t.result === 'WIN' || t.result === 'LOSS' || t.result === 'BREAK EVEN');
  const wins = closed.filter(t => t.result === 'WIN');
  const losses = closed.filter(t => t.result === 'LOSS');
  const netPnl = closed.reduce((sum, t) => sum + (t.pnl || 0), 0);
  const winRate = closed.length > 0 ? Math.round((wins.length / closed.length) * 100) : 0;

  // Mistakes logged
  const mistakes = dayTrades.map(t => t.mistake).filter(Boolean) as string[];

  return {
    tradesCount: dayTrades.length,
    closedCount: closed.length,
    winsCount: wins.length,
    lossesCount: losses.length,
    netPnl,
    winRate,
    mistakes,
    trades: dayTrades
  };
}

/**
 * Derives factual weekly performance statistics from recorded trade history
 */
export function computeWeeklyStatsFromTrades(trades: Trade[], startDate: Date, endDate: Date) {
  const startTs = startDate.getTime();
  const endTs = endDate.getTime();

  const weekTrades = trades.filter(t => {
    if (!t?.date) return false;
    const ts = new Date(t.date).getTime();
    return ts >= startTs && ts <= endTs;
  });

  const closed = weekTrades.filter(t => t.result === 'WIN' || t.result === 'LOSS' || t.result === 'BREAK EVEN');
  const wins = closed.filter(t => t.result === 'WIN');
  const netPnl = closed.reduce((sum, t) => sum + (t.pnl || 0), 0);
  const winRate = closed.length > 0 ? Math.round((wins.length / closed.length) * 100) : 0;

  // Strategy breakdown
  const stratMap = new Map<string, number>();
  weekTrades.forEach(t => {
    if (t.strategy) {
      stratMap.set(t.strategy, (stratMap.get(t.strategy) || 0) + (t.pnl || 0));
    }
  });
  let topStrategy = 'None';
  let bestStratPnl = -Infinity;
  stratMap.forEach((pnl, strat) => {
    if (pnl > bestStratPnl) {
      bestStratPnl = pnl;
      topStrategy = `${strat} (${pnl >= 0 ? '+' : ''}$${Math.round(pnl)})`;
    }
  });

  // Session breakdown
  const sessionMap = new Map<string, number>();
  weekTrades.forEach(t => {
    if (t.session) {
      sessionMap.set(t.session, (sessionMap.get(t.session) || 0) + (t.pnl || 0));
    }
  });
  let topSession = 'None';
  let bestSessionPnl = -Infinity;
  sessionMap.forEach((pnl, sess) => {
    if (pnl > bestSessionPnl) {
      bestSessionPnl = pnl;
      topSession = `${sess} (${pnl >= 0 ? '+' : ''}$${Math.round(pnl)})`;
    }
  });

  // Mistakes
  const mistakes = weekTrades.map(t => t.mistake).filter(Boolean) as string[];

  return {
    totalTrades: weekTrades.length,
    closedCount: closed.length,
    netPnl,
    winRate,
    topStrategy,
    topSession,
    mistakes,
    trades: weekTrades
  };
}
