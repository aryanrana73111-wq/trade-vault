export type MarketSessionId = 'sydney' | 'tokyo' | 'london' | 'new_york';

export interface MarketSessionConfig {
  id: MarketSessionId;
  name: string;
  shortName: string;
  city: string;
  timeZone: string;
  openHour: number;
  openMinute: number;
  closeHour: number;
  closeMinute: number;
  localHoursLabel: string;
  shortCode: string;
  badgeText: string;
  color: string;
  description: string;
}

export interface SessionHourOverride {
  openHour: number;
  openMinute: number;
  closeHour: number;
  closeMinute: number;
}

export type SessionHourOverrides = Partial<Record<MarketSessionId, SessionHourOverride>>;

export const MARKET_SESSION_CONFIGS: readonly MarketSessionConfig[] = [
  {
    id: 'sydney',
    name: 'Sydney Session',
    shortName: 'Sydney',
    city: 'Sydney',
    timeZone: 'Australia/Sydney',
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    localHoursLabel: '08:00 – 17:00',
    shortCode: 'AU',
    badgeText: 'SYD',
    color: '#38BDF8',
    description: 'Pacific market open; early AUD, NZD & APAC flows.'
  },
  {
    id: 'tokyo',
    name: 'Asian Session (Tokyo)',
    shortName: 'Tokyo',
    city: 'Tokyo',
    timeZone: 'Asia/Tokyo',
    openHour: 9,
    openMinute: 0,
    closeHour: 18,
    closeMinute: 0,
    localHoursLabel: '09:00 – 18:00',
    shortCode: 'JP',
    badgeText: 'TKO',
    color: '#A78BFA',
    description: 'Asian liquidity hub; JPY, CNH & regional risk sentiment.'
  },
  {
    id: 'london',
    name: 'London Session',
    shortName: 'London',
    city: 'London',
    timeZone: 'Europe/London',
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    localHoursLabel: '08:00 – 17:00',
    shortCode: 'UK',
    badgeText: 'LDN',
    color: '#22C55E',
    description: 'Primary European liquidity center; EUR, GBP & CHF volume.'
  },
  {
    id: 'new_york',
    name: 'New York Session',
    shortName: 'New York',
    city: 'New York',
    timeZone: 'America/New_York',
    openHour: 8,
    openMinute: 0,
    closeHour: 17,
    closeMinute: 0,
    localHoursLabel: '08:00 – 17:00',
    shortCode: 'US',
    badgeText: 'NYC',
    color: '#F59E0B',
    description: 'North American session; USD, Treasuries & NY overlap.'
  }
] as const;

export interface ZonedDateParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: 'Sun' | 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat';
  weekdayIndex: number; // 0 = Sun ... 6 = Sat
  timeZoneAbbr: string;
}

export interface MarketSessionStatus {
  id: MarketSessionId;
  name: string;
  shortName: string;
  city: string;
  timeZone: string;
  shortCode: string;
  badgeText: string;
  color: string;
  description: string;
  isOpen: boolean;
  isWeekday: boolean;
  localTimeFormatted: string;
  localDateFormatted: string;
  timeZoneAbbr: string;
  localHoursLabel: string;
  utcWindowLabel: string;
  nextTransitionType: 'opens' | 'closes';
  nextTransitionAt: Date;
  nextTransitionUtcFormatted: string;
  nextTransitionCountdown: string;
  msUntilNextTransition: number;
  progressPct: number | null;
}

export interface GlobalMarketSessionsState {
  now: Date;
  utcTimeFormatted: string;
  utcDateFormatted: string;
  sessions: MarketSessionStatus[];
  activeSessions: MarketSessionStatus[];
  closedSessions: MarketSessionStatus[];
  activeNames: string[];
  isOverlap: boolean;
  overlapLabel: string | null;
  noneOpen: boolean;
  headline: string;
  nextMarketOpenSession: MarketSessionStatus | null;
}

export interface TimelineSegment {
  startMinute: number; // [0, 1440)
  endMinute: number; // (0, 1440]
  leftPct: number;
  widthPct: number;
  wrapsMidnight: boolean;
  edge: 'full' | 'start' | 'end';
}

export interface TimelineSessionTrack {
  id: MarketSessionId;
  name: string;
  shortName: string;
  city: string;
  badgeText: string;
  color: string;
  description: string;
  timeZone: string;
  timeZoneAbbr: string;
  isOpen: boolean;
  isWeekendScheduledFallback: boolean;
  localHoursLabel: string;
  displayHoursLabel: string;
  utcWindowLabel: string;
  localTimeFormatted: string;
  displayTimeFormatted: string;
  progressPct: number | null;
  nextTransitionType: 'opens' | 'closes';
  nextTransitionCountdown: string;
  nextTransitionUtcFormatted: string;
  nextTransitionDisplayFormatted: string;
  segments: TimelineSegment[];
}

export interface TimelineOverlapBand {
  id: string;
  label: string;
  sessionIds: MarketSessionId[];
  startMinute: number;
  endMinute: number;
  leftPct: number;
  widthPct: number;
  displayWindowLabel: string;
  isCurrentlyActive: boolean;
}

export interface TimelineProjectionState {
  now: Date;
  displayTimeZone: string;
  displayTimeZoneAbbr: string;
  displayClockFormatted: string;
  displayDateFormatted: string;
  nowMinuteInDisplayTz: number;
  nowPct: number;
  isWeekend: boolean;
  tracks: TimelineSessionTrack[];
  overlaps: TimelineOverlapBand[];
  activeOverlaps: TimelineOverlapBand[];
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
};

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timeZone: string, includeTzName: boolean): Intl.DateTimeFormat {
  const key = `${timeZone}:${includeTzName ? 'abbr' : 'base'}`;
  let cached = formatterCache.get(key);
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-US', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      ...(includeTzName ? { timeZoneName: 'short' } : {})
    });
    formatterCache.set(key, cached);
  }
  return cached;
}

export function getZonedDateParts(date: Date, timeZone: string): ZonedDateParts {
  const parts = getFormatter(timeZone, true).formatToParts(date);
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let weekdayRaw = 'Mon';
  let timeZoneAbbr = '';

  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = parseInt(part.value, 10);
        break;
      case 'month':
        month = parseInt(part.value, 10);
        break;
      case 'day':
        day = parseInt(part.value, 10);
        break;
      case 'hour': {
        const parsed = parseInt(part.value, 10);
        hour = parsed === 24 ? 0 : parsed;
        break;
      }
      case 'minute':
        minute = parseInt(part.value, 10);
        break;
      case 'second':
        second = parseInt(part.value, 10);
        break;
      case 'weekday':
        weekdayRaw = part.value;
        break;
      case 'timeZoneName':
        timeZoneAbbr = part.value;
        break;
    }
  }

  const normalizedWeekday = (weekdayRaw in WEEKDAY_MAP ? weekdayRaw : 'Mon') as ZonedDateParts['weekday'];

  // Standardize regional abbreviations when en-US Intl returns numeric GMT offsets
  if (timeZone === 'Australia/Sydney') {
    if (timeZoneAbbr === 'GMT+11') timeZoneAbbr = 'AEDT';
    else if (timeZoneAbbr === 'GMT+10') timeZoneAbbr = 'AEST';
  } else if (timeZone === 'Asia/Tokyo' && (!timeZoneAbbr || timeZoneAbbr === 'GMT+9')) {
    timeZoneAbbr = 'JST';
  } else if (timeZone === 'Europe/London') {
    if (timeZoneAbbr === 'GMT+1') timeZoneAbbr = 'BST';
    else if (timeZoneAbbr === 'GMT+0') timeZoneAbbr = 'GMT';
  } else if (timeZone === 'America/New_York') {
    if (timeZoneAbbr === 'GMT-4') timeZoneAbbr = 'EDT';
    else if (timeZoneAbbr === 'GMT-5') timeZoneAbbr = 'EST';
  }

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    weekday: normalizedWeekday,
    weekdayIndex: WEEKDAY_MAP[normalizedWeekday],
    timeZoneAbbr
  };
}

export function isWeekdayInTimeZone(weekdayIndex: number): boolean {
  return weekdayIndex >= 1 && weekdayIndex <= 5;
}

export function zonedTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

  // First approximation using initial UTC guess
  const guessParts = getZonedDateParts(new Date(targetAsUtc), timeZone);
  const guessAsUtc = Date.UTC(
    guessParts.year,
    guessParts.month - 1,
    guessParts.day,
    guessParts.hour,
    guessParts.minute,
    guessParts.second,
    0
  );
  const firstCandidate = targetAsUtc - (guessAsUtc - targetAsUtc);

  // Refinement pass handles exact DST transition hours cleanly
  const refinedParts = getZonedDateParts(new Date(firstCandidate), timeZone);
  const refinedAsUtc = Date.UTC(
    refinedParts.year,
    refinedParts.month - 1,
    refinedParts.day,
    refinedParts.hour,
    refinedParts.minute,
    refinedParts.second,
    0
  );
  const finalUtc = targetAsUtc - (refinedAsUtc - firstCandidate);

  return new Date(finalUtc);
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatMinuteOfDay(minute: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(minute)));
  if (clamped === 1440) return '24:00';
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

export function formatUtcClock(date: Date): string {
  return `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())} UTC`;
}

export function formatCountdown(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0m';
  const totalMinutes = Math.ceil(ms / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) {
    return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  }
  return `${minutes}m`;
}

function resolveSessionHours(
  config: MarketSessionConfig,
  overrides?: SessionHourOverrides
): SessionHourOverride & { localHoursLabel: string } {
  const override = overrides?.[config.id];
  const openHour = override?.openHour ?? config.openHour;
  const openMinute = override?.openMinute ?? config.openMinute;
  const closeHour = override?.closeHour ?? config.closeHour;
  const closeMinute = override?.closeMinute ?? config.closeMinute;
  return {
    openHour,
    openMinute,
    closeHour,
    closeMinute,
    localHoursLabel: `${pad2(openHour)}:${pad2(openMinute)} – ${pad2(closeHour)}:${pad2(closeMinute)}`,
  };
}

export function getSessionScheduleStatus(
  config: MarketSessionConfig,
  now: Date = new Date(),
  overrides?: SessionHourOverrides
): MarketSessionStatus {
  const hours = resolveSessionHours(config, overrides);
  const parts = getZonedDateParts(now, config.timeZone);
  const isWeekday = isWeekdayInTimeZone(parts.weekdayIndex);
  const minutesOfDay = parts.hour * 60 + parts.minute;
  const openMinutes = hours.openHour * 60 + hours.openMinute;
  const closeMinutes = hours.closeHour * 60 + hours.closeMinute;

  const isOpen = isWeekday && minutesOfDay >= openMinutes && minutesOfDay < closeMinutes;

  const progressPct =
    isOpen && closeMinutes > openMinutes
      ? Math.max(0, Math.min(100, ((minutesOfDay - openMinutes) / (closeMinutes - openMinutes)) * 100))
      : null;

  // Calculate today's UTC window using today's calendar date in the session's timezone
  const todayOpenUtc = zonedTimeToUtc(
    parts.year,
    parts.month,
    parts.day,
    hours.openHour,
    hours.openMinute,
    config.timeZone
  );
  const todayCloseUtc = zonedTimeToUtc(
    parts.year,
    parts.month,
    parts.day,
    hours.closeHour,
    hours.closeMinute,
    config.timeZone
  );

  const utcWindowLabel = `${pad2(todayOpenUtc.getUTCHours())}:${pad2(todayOpenUtc.getUTCMinutes())} – ${pad2(todayCloseUtc.getUTCHours())}:${pad2(todayCloseUtc.getUTCMinutes())} UTC`;

  let nextTransitionType: 'opens' | 'closes' = isOpen ? 'closes' : 'opens';
  let nextTransitionAt = todayCloseUtc;

  if (!isOpen) {
    // Search forward up to 7 local calendar days for the next Mon–Fri session open instant
    let foundOpen: Date | null = null;
    for (let dayOffset = 0; dayOffset <= 7; dayOffset++) {
      const shiftedCal = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + dayOffset, 12, 0, 0));
      const cYear = shiftedCal.getUTCFullYear();
      const cMonth = shiftedCal.getUTCMonth() + 1;
      const cDay = shiftedCal.getUTCDate();
      const cWeekdayIndex = (parts.weekdayIndex + dayOffset) % 7;

      if (!isWeekdayInTimeZone(cWeekdayIndex)) continue;

      const candidateOpen = zonedTimeToUtc(
        cYear,
        cMonth,
        cDay,
        hours.openHour,
        hours.openMinute,
        config.timeZone
      );
      if (candidateOpen.getTime() > now.getTime()) {
        foundOpen = candidateOpen;
        break;
      }
    }
    nextTransitionAt = foundOpen || todayOpenUtc;
  }

  const msUntilNextTransition = Math.max(0, nextTransitionAt.getTime() - now.getTime());

  const nextParts = getZonedDateParts(nextTransitionAt, 'UTC');
  const isSameUtcDay =
    nextTransitionAt.getUTCFullYear() === now.getUTCFullYear() &&
    nextTransitionAt.getUTCMonth() === now.getUTCMonth() &&
    nextTransitionAt.getUTCDate() === now.getUTCDate();

  const nextTransitionUtcFormatted = isSameUtcDay
    ? `${pad2(nextParts.hour)}:${pad2(nextParts.minute)} UTC`
    : `${nextParts.weekday} ${pad2(nextParts.hour)}:${pad2(nextParts.minute)} UTC`;

  return {
    id: config.id,
    name: config.name,
    shortName: config.shortName,
    city: config.city,
    timeZone: config.timeZone,
    shortCode: config.shortCode,
    badgeText: config.badgeText,
    color: config.color,
    description: config.description,
    isOpen,
    isWeekday,
    localTimeFormatted: `${pad2(parts.hour)}:${pad2(parts.minute)}`,
    localDateFormatted: `${parts.weekday}, ${pad2(parts.month)}/${pad2(parts.day)}`,
    timeZoneAbbr: parts.timeZoneAbbr,
    localHoursLabel: `${hours.localHoursLabel} ${parts.timeZoneAbbr}`,
    utcWindowLabel,
    nextTransitionType,
    nextTransitionAt,
    nextTransitionUtcFormatted,
    nextTransitionCountdown: formatCountdown(msUntilNextTransition),
    msUntilNextTransition,
    progressPct,
  };
}

export function getGlobalMarketSessionsState(
  now: Date = new Date(),
  overrides?: SessionHourOverrides
): GlobalMarketSessionsState {
  const sessions = MARKET_SESSION_CONFIGS.map((config) => getSessionScheduleStatus(config, now, overrides));
  const activeSessions = sessions.filter((s) => s.isOpen);
  const closedSessions = sessions.filter((s) => !s.isOpen);
  const activeNames = activeSessions.map((s) => s.shortName);

  const isOverlap = activeSessions.length > 1;
  const noneOpen = activeSessions.length === 0;

  let overlapLabel: string | null = null;
  if (isOverlap) {
    overlapLabel = `${activeNames.join(' / ')} Overlap`;
  }

  let headline = 'No major Forex session currently open.';
  if (isOverlap) {
    headline = `${activeNames.join(' / ')} Overlap Active`;
  } else if (activeSessions.length === 1) {
    headline = `${activeSessions[0].name} Active`;
  }

  let nextMarketOpenSession: MarketSessionStatus | null = null;
  if (closedSessions.length > 0) {
    nextMarketOpenSession = closedSessions
      .slice()
      .sort((a, b) => a.msUntilNextTransition - b.msUntilNextTransition)[0];
  }

  const utcParts = getZonedDateParts(now, 'UTC');

  return {
    now,
    utcTimeFormatted: `${pad2(utcParts.hour)}:${pad2(utcParts.minute)} UTC`,
    utcDateFormatted: `${utcParts.weekday}, ${utcParts.year}-${pad2(utcParts.month)}-${pad2(utcParts.day)}`,
    sessions,
    activeSessions,
    closedSessions,
    activeNames,
    isOverlap,
    overlapLabel,
    noneOpen,
    headline,
    nextMarketOpenSession
  };
}

function buildWindowSegmentsForDisplayDay(
  config: MarketSessionConfig,
  referenceDate: Date,
  displayDayStartMs: number,
  displayDayEndMs: number,
  displayDayLengthMs: number,
  overrides?: SessionHourOverrides,
  ignoreWeekdayRestriction = false
): { segments: TimelineSegment[]; firstOpenUtc: Date | null; firstCloseUtc: Date | null } {
  const hours = resolveSessionHours(config, overrides);
  const sessParts = getZonedDateParts(referenceDate, config.timeZone);
  const segments: TimelineSegment[] = [];
  let firstOpenUtc: Date | null = null;
  let firstCloseUtc: Date | null = null;

  for (let offset = -1; offset <= 1; offset++) {
    const shiftedCal = new Date(Date.UTC(sessParts.year, sessParts.month - 1, sessParts.day + offset, 12, 0, 0));
    const cYear = shiftedCal.getUTCFullYear();
    const cMonth = shiftedCal.getUTCMonth() + 1;
    const cDay = shiftedCal.getUTCDate();
    const cWeekdayIndex = (sessParts.weekdayIndex + offset + 7) % 7;

    if (!ignoreWeekdayRestriction && !isWeekdayInTimeZone(cWeekdayIndex)) continue;

    const openUtc = zonedTimeToUtc(cYear, cMonth, cDay, hours.openHour, hours.openMinute, config.timeZone);
    const closeUtc = zonedTimeToUtc(cYear, cMonth, cDay, hours.closeHour, hours.closeMinute, config.timeZone);

    if (!firstOpenUtc && offset === 0) {
      firstOpenUtc = openUtc;
      firstCloseUtc = closeUtc;
    }

    const clampedStart = Math.max(openUtc.getTime(), displayDayStartMs);
    const clampedEnd = Math.min(closeUtc.getTime(), displayDayEndMs);

    if (clampedEnd <= clampedStart) continue;

    const startMinute = ((clampedStart - displayDayStartMs) / displayDayLengthMs) * 1440;
    const endMinute = ((clampedEnd - displayDayStartMs) / displayDayLengthMs) * 1440;

    const startsBeforeDay = openUtc.getTime() < displayDayStartMs;
    const endsAfterDay = closeUtc.getTime() > displayDayEndMs;
    const edge: TimelineSegment['edge'] =
      startsBeforeDay && !endsAfterDay
        ? 'end'
        : !startsBeforeDay && endsAfterDay
        ? 'start'
        : 'full';

    segments.push({
      startMinute,
      endMinute,
      leftPct: (startMinute / 1440) * 100,
      widthPct: Math.max(0.5, ((endMinute - startMinute) / 1440) * 100),
      wrapsMidnight: startsBeforeDay || endsAfterDay,
      edge,
    });
  }

  segments.sort((a, b) => a.startMinute - b.startMinute);

  if (!firstOpenUtc || !firstCloseUtc) {
    firstOpenUtc = zonedTimeToUtc(
      sessParts.year,
      sessParts.month,
      sessParts.day,
      hours.openHour,
      hours.openMinute,
      config.timeZone
    );
    firstCloseUtc = zonedTimeToUtc(
      sessParts.year,
      sessParts.month,
      sessParts.day,
      hours.closeHour,
      hours.closeMinute,
      config.timeZone
    );
  }

  return { segments, firstOpenUtc, firstCloseUtc };
}

export function projectSessionToTimeline(
  config: MarketSessionConfig,
  referenceDate: Date = new Date(),
  displayTimeZone: string = 'UTC',
  overrides?: SessionHourOverrides
): TimelineSessionTrack {
  const status = getSessionScheduleStatus(config, referenceDate, overrides);
  const displayParts = getZonedDateParts(referenceDate, displayTimeZone);

  const displayDayStartUtc = zonedTimeToUtc(
    displayParts.year,
    displayParts.month,
    displayParts.day,
    0,
    0,
    displayTimeZone
  );
  const nextCal = new Date(Date.UTC(displayParts.year, displayParts.month - 1, displayParts.day + 1, 12, 0, 0));
  const displayDayEndUtc = zonedTimeToUtc(
    nextCal.getUTCFullYear(),
    nextCal.getUTCMonth() + 1,
    nextCal.getUTCDate(),
    0,
    0,
    displayTimeZone
  );

  const displayDayStartMs = displayDayStartUtc.getTime();
  const displayDayEndMs = displayDayEndUtc.getTime();
  const displayDayLengthMs = Math.max(60 * 60 * 1000, displayDayEndMs - displayDayStartMs);

  let { segments, firstOpenUtc, firstCloseUtc } = buildWindowSegmentsForDisplayDay(
    config,
    referenceDate,
    displayDayStartMs,
    displayDayEndMs,
    displayDayLengthMs,
    overrides,
    false
  );

  let isWeekendScheduledFallback = false;
  if (segments.length === 0) {
    // Weekend fallback: display typical weekday session footprint so timeline tracks remain legible
    const fallback = buildWindowSegmentsForDisplayDay(
      config,
      referenceDate,
      displayDayStartMs,
      displayDayEndMs,
      displayDayLengthMs,
      overrides,
      true
    );
    segments = fallback.segments;
    isWeekendScheduledFallback = true;
  }

  const openDisplayParts = getZonedDateParts(firstOpenUtc!, displayTimeZone);
  const closeDisplayParts = getZonedDateParts(firstCloseUtc!, displayTimeZone);
  const displayHoursLabel = `${pad2(openDisplayParts.hour)}:${pad2(openDisplayParts.minute)} – ${pad2(closeDisplayParts.hour)}:${pad2(closeDisplayParts.minute)} ${displayParts.timeZoneAbbr}`;

  const nextTransDisplay = getZonedDateParts(status.nextTransitionAt, displayTimeZone);
  const sameDisplayDay =
    nextTransDisplay.year === displayParts.year &&
    nextTransDisplay.month === displayParts.month &&
    nextTransDisplay.day === displayParts.day;
  const nextTransitionDisplayFormatted = sameDisplayDay
    ? `${pad2(nextTransDisplay.hour)}:${pad2(nextTransDisplay.minute)} ${displayParts.timeZoneAbbr}`
    : `${nextTransDisplay.weekday} ${pad2(nextTransDisplay.hour)}:${pad2(nextTransDisplay.minute)} ${displayParts.timeZoneAbbr}`;

  const sessInDisplayParts = getZonedDateParts(referenceDate, displayTimeZone);

  return {
    id: status.id,
    name: status.name,
    shortName: status.shortName,
    city: status.city,
    badgeText: status.badgeText,
    color: status.color,
    description: status.description,
    timeZone: status.timeZone,
    timeZoneAbbr: status.timeZoneAbbr,
    isOpen: status.isOpen,
    isWeekendScheduledFallback,
    localHoursLabel: status.localHoursLabel,
    displayHoursLabel,
    utcWindowLabel: status.utcWindowLabel,
    localTimeFormatted: status.localTimeFormatted,
    displayTimeFormatted: `${pad2(sessInDisplayParts.hour)}:${pad2(sessInDisplayParts.minute)}`,
    progressPct: status.progressPct,
    nextTransitionType: status.nextTransitionType,
    nextTransitionCountdown: status.nextTransitionCountdown,
    nextTransitionUtcFormatted: status.nextTransitionUtcFormatted,
    nextTransitionDisplayFormatted,
    segments,
  };
}

export function getTimelineOverlapBands(
  tracks: TimelineSessionTrack[],
  nowMinuteInDisplayTz: number,
  displayTimeZoneAbbr: string,
  isWeekend: boolean
): TimelineOverlapBand[] {
  const bands: TimelineOverlapBand[] = [];

  for (let i = 0; i < tracks.length; i++) {
    for (let j = i + 1; j < tracks.length; j++) {
      const a = tracks[i];
      const b = tracks[j];
      for (const segA of a.segments) {
        for (const segB of b.segments) {
          const start = Math.max(segA.startMinute, segB.startMinute);
          const end = Math.min(segA.endMinute, segB.endMinute);
          if (end - start >= 15) {
            const isCurrentlyActive =
              !isWeekend &&
              a.isOpen &&
              b.isOpen &&
              nowMinuteInDisplayTz >= start &&
              nowMinuteInDisplayTz < end;

            bands.push({
              id: `${a.id}_${b.id}_${Math.round(start)}`,
              label: `${a.shortName} / ${b.shortName} Overlap`,
              sessionIds: [a.id, b.id],
              startMinute: start,
              endMinute: end,
              leftPct: (start / 1440) * 100,
              widthPct: ((end - start) / 1440) * 100,
              displayWindowLabel: `${formatMinuteOfDay(start)} – ${formatMinuteOfDay(end)} ${displayTimeZoneAbbr}`,
              isCurrentlyActive,
            });
          }
        }
      }
    }
  }

  return bands.sort((x, y) => x.startMinute - y.startMinute);
}

export function getGlobalMarketTimelineState(
  referenceDate: Date = new Date(),
  displayTimeZone: string = 'UTC',
  overrides?: SessionHourOverrides
): TimelineProjectionState {
  const tracks = MARKET_SESSION_CONFIGS.map((cfg) =>
    projectSessionToTimeline(cfg, referenceDate, displayTimeZone, overrides)
  );

  const displayParts = getZonedDateParts(referenceDate, displayTimeZone);
  const nowMinuteInDisplayTz = displayParts.hour * 60 + displayParts.minute + displayParts.second / 60;
  const nowPct = Math.max(0, Math.min(100, (nowMinuteInDisplayTz / 1440) * 100));
  const isWeekend = !isWeekdayInTimeZone(displayParts.weekdayIndex) && tracks.every((t) => !t.isOpen);

  const overlaps = getTimelineOverlapBands(
    tracks,
    nowMinuteInDisplayTz,
    displayParts.timeZoneAbbr,
    isWeekend
  );
  const activeOverlaps = overlaps.filter((o) => o.isCurrentlyActive);

  return {
    now: referenceDate,
    displayTimeZone,
    displayTimeZoneAbbr: displayParts.timeZoneAbbr,
    displayClockFormatted: `${pad2(displayParts.hour)}:${pad2(displayParts.minute)} ${displayParts.timeZoneAbbr}`,
    displayDateFormatted: `${displayParts.weekday}, ${displayParts.year}-${pad2(displayParts.month)}-${pad2(displayParts.day)}`,
    nowMinuteInDisplayTz,
    nowPct,
    isWeekend,
    tracks,
    overlaps,
    activeOverlaps,
  };
}
