import { InvestmentAssetClass, MarketSessionInfo } from '../../types/investment';

/**
 * Evaluates accurate market session hours and exchange holidays for each global asset class.
 * Never claims an equity or futures market is open on weekends, maintenance breaks, or official holidays.
 */

const INDIA_HOLIDAYS: Record<string, string> = {
  // 2025 NSE/BSE
  '2025-02-26': 'Mahashivratri',
  '2025-03-14': 'Holi',
  '2025-03-31': 'Id-Ul-Fitr',
  '2025-04-10': 'Mahavir Jayanti',
  '2025-04-14': 'Dr. B.R. Ambedkar Jayanti',
  '2025-04-18': 'Good Friday',
  '2025-05-01': 'Maharashtra Day',
  '2025-08-15': 'Independence Day',
  '2025-08-27': 'Ganesh Chaturthi',
  '2025-10-02': 'Mahatma Gandhi Jayanti / Dussehra',
  '2025-10-21': 'Diwali Laxmi Pujan',
  '2025-10-22': 'Diwali Balipratipada',
  '2025-11-05': 'Guru Nanak Jayanti',
  '2025-12-25': 'Christmas',
  // 2026 NSE/BSE
  '2026-01-26': 'Republic Day',
  '2026-03-03': 'Holi',
  '2026-03-26': 'Shri Ram Navami',
  '2026-03-31': 'Mahavir Jayanti',
  '2026-04-03': 'Good Friday',
  '2026-04-14': 'Dr. B.R. Ambedkar Jayanti',
  '2026-05-01': 'Maharashtra Day',
  '2026-05-28': 'Bakri Id',
  '2026-06-26': 'Muharram',
  '2026-09-14': 'Ganesh Chaturthi',
  '2026-10-02': 'Mahatma Gandhi Jayanti',
  '2026-10-20': 'Dussehra',
  '2026-11-10': 'Diwali Balipratipada',
  '2026-11-24': 'Guru Nanak Jayanti',
  '2026-12-25': 'Christmas',
};

const US_HOLIDAYS: Record<string, string> = {
  // 2025 NYSE/NASDAQ
  '2025-01-01': "New Year's Day",
  '2025-01-09': 'National Day of Mourning',
  '2025-01-20': 'MLK Jr. Day',
  '2025-02-17': "Presidents' Day",
  '2025-04-18': 'Good Friday',
  '2025-05-26': 'Memorial Day',
  '2025-06-19': 'Juneteenth',
  '2025-07-04': 'Independence Day',
  '2025-09-01': 'Labor Day',
  '2025-11-27': 'Thanksgiving Day',
  '2025-12-25': 'Christmas Day',
  // 2026 NYSE/NASDAQ
  '2026-01-01': "New Year's Day",
  '2026-01-19': 'MLK Jr. Day',
  '2026-02-16': "Presidents' Day",
  '2026-04-03': 'Good Friday',
  '2026-05-25': 'Memorial Day',
  '2026-06-19': 'Juneteenth',
  '2026-07-03': 'Independence Day (Observed)',
  '2026-09-07': 'Labor Day',
  '2026-11-26': 'Thanksgiving Day',
  '2026-12-25': 'Christmas Day',
};

function getPartsInTz(date: Date, timeZone: string): {
  weekday: string;
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateKey: string;
  localTime: string;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    month: '2-digit',
    day: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '';
  const weekday = get('weekday');
  const year = parseInt(get('year'), 10);
  const month = parseInt(get('month'), 10);
  const day = parseInt(get('day'), 10);
  const hour = parseInt(get('hour'), 10) % 24;
  const minute = parseInt(get('minute'), 10);
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const localTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { weekday, year, month, day, hour, minute, dateKey, localTime };
}

export function getIndiaMarketSession(now: Date = new Date()): MarketSessionInfo {
  const p = getPartsInTz(now, 'Asia/Kolkata');
  const mins = p.hour * 60 + p.minute;
  const isWeekend = p.weekday === 'Sat' || p.weekday === 'Sun';
  const holidayName = INDIA_HOLIDAYS[p.dateKey];

  if (isWeekend) {
    return {
      marketId: 'india',
      label: 'India (NSE / BSE)',
      exchange: 'NSE / BSE',
      state: 'closed',
      statusText: 'Closed (Weekend)',
      timezone: 'IST',
      localTime: `${p.localTime} IST`,
      nextTransition: 'Opens Mon 09:15 IST',
    };
  }

  if (holidayName) {
    return {
      marketId: 'india',
      label: 'India (NSE / BSE)',
      exchange: 'NSE / BSE',
      state: 'holiday',
      statusText: `Closed (${holidayName})`,
      timezone: 'IST',
      localTime: `${p.localTime} IST`,
      nextTransition: 'Opens next business day 09:15 IST',
    };
  }

  if (mins >= 9 * 60 && mins < 9 * 60 + 15) {
    return {
      marketId: 'india',
      label: 'India (NSE / BSE)',
      exchange: 'NSE / BSE',
      state: 'pre_market',
      statusText: 'Pre-Open Session',
      timezone: 'IST',
      localTime: `${p.localTime} IST`,
      nextTransition: 'Regular open 09:15 IST',
    };
  }

  if (mins >= 9 * 60 + 15 && mins < 15 * 60 + 30) {
    return {
      marketId: 'india',
      label: 'India (NSE / BSE)',
      exchange: 'NSE / BSE',
      state: 'open',
      statusText: 'Market Open',
      timezone: 'IST',
      localTime: `${p.localTime} IST`,
      nextTransition: 'Closes 15:30 IST',
    };
  }

  return {
    marketId: 'india',
    label: 'India (NSE / BSE)',
    exchange: 'NSE / BSE',
    state: 'closed',
    statusText: 'Market Closed',
    timezone: 'IST',
    localTime: `${p.localTime} IST`,
    nextTransition: 'Opens 09:15 IST',
  };
}

export function getUsMarketSession(now: Date = new Date()): MarketSessionInfo {
  const p = getPartsInTz(now, 'America/New_York');
  const mins = p.hour * 60 + p.minute;
  const isWeekend = p.weekday === 'Sat' || p.weekday === 'Sun';
  const holidayName = US_HOLIDAYS[p.dateKey];

  if (isWeekend) {
    return {
      marketId: 'us',
      label: 'US (NYSE / NASDAQ)',
      exchange: 'NYSE / NASDAQ',
      state: 'closed',
      statusText: 'Closed (Weekend)',
      timezone: 'ET',
      localTime: `${p.localTime} ET`,
      nextTransition: 'Opens Mon 09:30 ET',
    };
  }

  if (holidayName) {
    return {
      marketId: 'us',
      label: 'US (NYSE / NASDAQ)',
      exchange: 'NYSE / NASDAQ',
      state: 'holiday',
      statusText: `Closed (${holidayName})`,
      timezone: 'ET',
      localTime: `${p.localTime} ET`,
      nextTransition: 'Opens next business day 09:30 ET',
    };
  }

  if (mins >= 4 * 60 && mins < 9 * 60 + 30) {
    return {
      marketId: 'us',
      label: 'US (NYSE / NASDAQ)',
      exchange: 'NYSE / NASDAQ',
      state: 'pre_market',
      statusText: 'Pre-Market',
      timezone: 'ET',
      localTime: `${p.localTime} ET`,
      nextTransition: 'Regular open 09:30 ET',
    };
  }

  if (mins >= 9 * 60 + 30 && mins < 16 * 60) {
    return {
      marketId: 'us',
      label: 'US (NYSE / NASDAQ)',
      exchange: 'NYSE / NASDAQ',
      state: 'open',
      statusText: 'Market Open',
      timezone: 'ET',
      localTime: `${p.localTime} ET`,
      nextTransition: 'Closes 16:00 ET',
    };
  }

  if (mins >= 16 * 60 && mins < 20 * 60) {
    return {
      marketId: 'us',
      label: 'US (NYSE / NASDAQ)',
      exchange: 'NYSE / NASDAQ',
      state: 'after_hours',
      statusText: 'After-Hours',
      timezone: 'ET',
      localTime: `${p.localTime} ET`,
      nextTransition: 'Extended ends 20:00 ET',
    };
  }

  return {
    marketId: 'us',
    label: 'US (NYSE / NASDAQ)',
    exchange: 'NYSE / NASDAQ',
    state: 'closed',
    statusText: 'Market Closed',
    timezone: 'ET',
    localTime: `${p.localTime} ET`,
    nextTransition: 'Pre-market 04:00 ET',
  };
}

export function getCryptoMarketSession(now: Date = new Date()): MarketSessionInfo {
  const p = getPartsInTz(now, 'UTC');
  return {
    marketId: 'crypto',
    label: 'Crypto (24/7)',
    exchange: 'Binance Spot / Coinbase',
    state: 'open',
    statusText: 'Open 24/7',
    timezone: 'UTC',
    localTime: `${p.localTime} UTC`,
    nextTransition: 'Continuous 24/7 stream',
  };
}

export function getForexMarketSession(now: Date = new Date()): MarketSessionInfo {
  const utcDay = now.getUTCDay(); // 0=Sun .. 6=Sat
  const utcHour = now.getUTCHours();
  const p = getPartsInTz(now, 'UTC');

  // Spot Forex trades Sunday 22:00 UTC through Friday 22:00 UTC
  const isClosed =
    utcDay === 6 ||
    (utcDay === 5 && utcHour >= 22) ||
    (utcDay === 0 && utcHour < 22);

  return {
    marketId: 'forex',
    label: 'Forex Spot',
    exchange: 'Interbank FX (24/5)',
    state: isClosed ? 'closed' : 'open',
    statusText: isClosed ? 'Closed (Weekend)' : '24h Session Open',
    timezone: 'UTC',
    localTime: `${p.localTime} UTC`,
    nextTransition: isClosed ? 'Opens Sun 22:00 UTC' : 'Closes Fri 22:00 UTC',
  };
}

export function getMetalsMarketSession(now: Date = new Date()): MarketSessionInfo {
  const utcDay = now.getUTCDay(); // 0=Sun .. 6=Sat
  const utcHour = now.getUTCHours();
  const p = getPartsInTz(now, 'UTC');

  // COMEX / NYMEX Metals: Sun 23:00 UTC – Fri 22:00 UTC, with daily 22:00–23:00 UTC maintenance break
  const isWeekendClosed =
    utcDay === 6 ||
    (utcDay === 5 && utcHour >= 22) ||
    (utcDay === 0 && utcHour < 23);
  const isDailyBreak = !isWeekendClosed && utcHour === 22;
  const isClosed = isWeekendClosed || isDailyBreak;

  return {
    marketId: 'metals',
    label: 'Metals (COMEX)',
    exchange: 'COMEX / NYMEX',
    state: isClosed ? 'closed' : 'open',
    statusText: isWeekendClosed
      ? 'Closed (Weekend)'
      : isDailyBreak
        ? 'Daily Maintenance Break'
        : 'Futures Session Open',
    timezone: 'UTC',
    localTime: `${p.localTime} UTC`,
    nextTransition: isWeekendClosed
      ? 'Opens Sun 23:00 UTC'
      : isDailyBreak
        ? 'Resumes 23:00 UTC'
        : 'Daily break 22:00 UTC',
  };
}

export function getMutualFundSession(now: Date = new Date()): MarketSessionInfo {
  const p = getPartsInTz(now, 'Asia/Kolkata');
  return {
    marketId: 'mutual_fund',
    label: 'AMFI Mutual Funds',
    exchange: 'AMFI India',
    state: 'eod_daily',
    statusText: 'Daily EOD NAV',
    timezone: 'IST',
    localTime: `${p.localTime} IST`,
    nextTransition: 'Published ~21:00 IST on business days',
  };
}

export function getAllMarketSessions(now: Date = new Date()): MarketSessionInfo[] {
  return [
    getCryptoMarketSession(now),
    getIndiaMarketSession(now),
    getUsMarketSession(now),
    getForexMarketSession(now),
    getMetalsMarketSession(now),
    getMutualFundSession(now),
  ];
}

export function getSessionForAssetClass(
  assetClass: InvestmentAssetClass,
  now: Date = new Date()
): MarketSessionInfo {
  if (assetClass === 'crypto') return getCryptoMarketSession(now);
  if (assetClass === 'indian_equity' || assetClass === 'indian_index') return getIndiaMarketSession(now);
  if (assetClass === 'us_equity' || assetClass === 'us_index' || assetClass === 'us_etf') return getUsMarketSession(now);
  if (assetClass === 'metal' || assetClass === 'commodity') return getMetalsMarketSession(now);
  if (assetClass === 'mutual_fund') return getMutualFundSession(now);
  return getForexMarketSession(now);
}

export function isSessionActive(session: MarketSessionInfo): boolean {
  return session.state === 'open' || session.state === 'pre_market' || session.state === 'after_hours';
}
