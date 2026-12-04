import type { Arena } from '@/types';
import { getReportingDateKey } from './normalizer';
import type {
  AnalyticsPeriodPreset,
  CompetitionAnalyticsTrade,
  CustomDateRange,
  PeriodOptionItem,
} from './types';

export function getAvailablePeriodPresets(arena: Pick<Arena, 'payoutHistory'>): PeriodOptionItem[] {
  const options: PeriodOptionItem[] = [
    { value: 'all_time', label: 'All Time' },
    { value: 'since_start', label: 'Since Competition Start' },
    { value: 'last_30d', label: 'Last 30 Days' },
    { value: 'last_7d', label: 'Last 7 Days' },
    { value: 'custom', label: 'Custom Date Range' },
  ];

  if (Array.isArray(arena.payoutHistory) && arena.payoutHistory.length > 0) {
    const validPayouts = arena.payoutHistory.filter((p) => typeof p?.date === 'number' && Number.isFinite(p.date));
    if (validPayouts.length > 0) {
      options.splice(1, 0, { value: 'since_last_payout', label: 'Since Last Payout' });
    }
  }

  return options;
}

export function getPeriodBounds(
  arena: Pick<Arena, 'startDate' | 'payoutHistory'>,
  preset: AnalyticsPeriodPreset,
  customRange?: CustomDateRange,
  nowMs: number = Date.now(),
  timeZone: string = 'UTC'
): { startMs: number | null; endMs: number | null; startDateKey?: string; endDateKey?: string } {
  switch (preset) {
    case 'since_start':
      return {
        startMs: typeof arena.startDate === 'number' && arena.startDate > 0 ? arena.startDate : null,
        endMs: null,
      };
    case 'last_30d':
      return {
        startMs: nowMs - 30 * 86_400_000,
        endMs: nowMs,
      };
    case 'last_7d':
      return {
        startMs: nowMs - 7 * 86_400_000,
        endMs: nowMs,
      };
    case 'since_last_payout': {
      const payouts = (arena.payoutHistory || [])
        .filter((p) => typeof p?.date === 'number' && Number.isFinite(p.date))
        .sort((a, b) => b.date - a.date);
      if (payouts.length > 0) {
        return { startMs: payouts[0].date, endMs: null };
      }
      return { startMs: null, endMs: null };
    }
    case 'custom': {
      const startKey = customRange?.startDate?.trim() || undefined;
      const endKey = customRange?.endDate?.trim() || undefined;
      if (startKey || endKey) {
        return { startMs: null, endMs: null, startDateKey: startKey, endDateKey: endKey };
      }
      return { startMs: null, endMs: null };
    }
    case 'all_time':
    default:
      return { startMs: null, endMs: null };
  }
}

export function filterTradesByPeriod(
  trades: CompetitionAnalyticsTrade[],
  arena: Pick<Arena, 'startDate' | 'payoutHistory'>,
  preset: AnalyticsPeriodPreset = 'all_time',
  customRange?: CustomDateRange,
  nowMs: number = Date.now(),
  timeZone: string = 'UTC'
): CompetitionAnalyticsTrade[] {
  if (preset === 'all_time') return trades;

  const { startMs, endMs, startDateKey, endDateKey } = getPeriodBounds(
    arena,
    preset,
    customRange,
    nowMs,
    timeZone
  );

  return trades.filter((t) => {
    const ts = t.closedAt ?? t.executedAt;
    if (ts === null || !Number.isFinite(ts)) return false;

    if (startDateKey || endDateKey) {
      const key = getReportingDateKey(ts, timeZone);
      if (startDateKey && key < startDateKey) return false;
      if (endDateKey && key > endDateKey) return false;
      return true;
    }

    if (startMs !== null && ts < startMs) return false;
    if (endMs !== null && ts > endMs) return false;
    return true;
  });
}
