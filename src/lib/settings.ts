import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

export interface UserSettings {
  updatedAt?: number;
  profile: {
    name: string;
    email: string;
    experience: string;
    style: string;
    markets: string;
    timezone: string;
    dateFormat: string;
    currency: string;
  };
  accounts: TradingAccount[];
  activeAccountId: string;
  defaultRiskPercent?: number;
  risk: {
    defaultRisk: number;
    maxDailyRisk: number;
    maxWeeklyRisk: number;
    maxTradesPerDay: number;
  };
  psychology: {
    enabled: boolean;
    preTrade: boolean;
    postTrade: boolean;
    ruleAdherence: boolean;
    fomoDetection: boolean;
    revengeDetection: boolean;
    overtradingDetection: boolean;
    riskEscalationDetection: boolean;
    alerts: boolean;
    alertSensitivity: 'Low' | 'Medium' | 'High';
  };
  entryPreferences: {
    market: string;
    direction: string;
    session: string;
    timeframe: string;
    risk: string;
    strategy: string;
  };
  analytics: {
    metrics: string[];
    defaultPeriod: string;
    defaultChart: string;
  };
  appearance: {
    theme: 'light' | 'dark' | 'system';
    contrast?: 'system' | 'medium' | 'increased';
    accent?: 'blue' | 'green' | 'purple' | 'orange' | 'red' | 'pink' | 'teal' | 'indigo' | 'emerald' | 'violet' | 'amber' | 'slate' | 'rose';
    density?: 'comfortable' | 'compact';
    updatedAt?: number;
  };
  dashboard: {
    widgets: string[];
    showGlobalSessions: boolean;
  };
  notifications: {
    riskLimit: boolean;
    dailyLoss: boolean;
    consecutiveLoss: boolean;
    overtrading: boolean;
    psychologyPattern: boolean;
    ruleAdherence: boolean;
    dailyReminder: boolean;
    weeklyReview: boolean;
    incompleteTrade: boolean;
  };
  schedule: Record<string, { enabled: boolean; start: string; end: string }>;
  strategyDefaults: {
    strategy: string;
    checklist: string;
    session: string;
    markets: string;
    timeframes: string;
    risk: string;
  };
  labs: {
    advancedPsychology: boolean;
    behavioralAlerts: boolean;
    smartRiskWarnings: boolean;
    aiTradeReview: boolean;
  };
}

export interface TradingAccount {
  id: string;
  name: string;
  startingBalance: number;
  currentBalance: number;
  currency: string;
  broker: string;
  type: 'Live' | 'Demo' | 'Funded' | 'Backtesting';
  leverage: string;
  defaultRisk: number;
  maxDailyRisk: number;
  maxTradesPerDay: number;
}

export const DASHBOARD_WIDGET_OPTIONS = [
  'Total P&L',
  'Win Rate',
  'Total Trades',
  'Profit Factor',
  'Quant Metrics',
  'Equity Curve',
  'Distribution Charts',
  'Session & Instruments',
  'Strategy & Monte Carlo',
  'Trading Calendar',
  'High Impact News',
  'Today Learning',
  'Discipline Rules',
  'Recent Trades',
] as const;

export interface DashboardPreferences {
  showGlobalSessions: boolean;
  widgets?: string[];
}

export const DEFAULT_DASHBOARD_PREFERENCES: Required<Pick<DashboardPreferences, 'showGlobalSessions'>> = {
  showGlobalSessions: true,
};

export function normalizeDashboardPreferences(raw?: Partial<DashboardPreferences> | null): {
  widgets: string[];
  showGlobalSessions: boolean;
} {
  return {
    widgets: Array.isArray(raw?.widgets) ? raw.widgets : [...DASHBOARD_WIDGET_OPTIONS],
    showGlobalSessions:
      typeof raw?.showGlobalSessions === 'boolean'
        ? raw.showGlobalSessions
        : DEFAULT_DASHBOARD_PREFERENCES.showGlobalSessions,
  };
}

export const DEFAULT_SETTINGS: UserSettings = {
  updatedAt: 0,
  profile: {
    name: 'Trader',
    email: 'trader@example.com',
    experience: 'Intermediate',
    style: 'Intraday',
    markets: 'Forex, Crypto',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    dateFormat: 'YYYY-MM-DD',
    currency: 'USD',
  },
  accounts: [
    {
      id: 'default',
      name: 'Personal Account',
      startingBalance: 10000,
      currentBalance: 10000,
      currency: 'USD',
      broker: 'Generic',
      type: 'Live',
      leverage: '1:100',
      defaultRisk: 1,
      maxDailyRisk: 2,
      maxTradesPerDay: 5,
    }
  ],
  activeAccountId: 'default',
  risk: {
    defaultRisk: 1,
    maxDailyRisk: 2,
    maxWeeklyRisk: 5,
    maxTradesPerDay: 5,
  },
  psychology: {
    enabled: true,
    preTrade: true,
    postTrade: true,
    ruleAdherence: true,
    fomoDetection: true,
    revengeDetection: true,
    overtradingDetection: true,
    riskEscalationDetection: true,
    alerts: true,
    alertSensitivity: 'Medium',
  },
  entryPreferences: {
    market: '',
    direction: 'BUY',
    session: '',
    timeframe: '',
    risk: '1',
    strategy: '',
  },
  analytics: {
    metrics: ['Net P&L', 'Win Rate', 'Profit Factor', 'Expectancy', 'Average R', 'Maximum Drawdown', 'Average Win', 'Average Loss', 'Risk/Reward', 'Total Trades'],
    defaultPeriod: 'All Time',
    defaultChart: 'Equity Curve',
  },
  appearance: {
    theme: 'system',
    contrast: 'system',
    accent: 'blue',
    density: 'comfortable',
  },
  dashboard: {
    widgets: [...DASHBOARD_WIDGET_OPTIONS],
    showGlobalSessions: DEFAULT_DASHBOARD_PREFERENCES.showGlobalSessions,
  },
  notifications: {
    riskLimit: true,
    dailyLoss: true,
    consecutiveLoss: true,
    overtrading: true,
    psychologyPattern: true,
    ruleAdherence: true,
    dailyReminder: false,
    weeklyReview: false,
    incompleteTrade: true,
  },
  schedule: {
    Monday: { enabled: true, start: '09:00', end: '17:00' },
    Tuesday: { enabled: true, start: '09:00', end: '17:00' },
    Wednesday: { enabled: true, start: '09:00', end: '17:00' },
    Thursday: { enabled: true, start: '09:00', end: '17:00' },
    Friday: { enabled: true, start: '09:00', end: '15:00' },
    Saturday: { enabled: false, start: '09:00', end: '17:00' },
    Sunday: { enabled: false, start: '09:00', end: '17:00' },
  },
  strategyDefaults: {
    strategy: '',
    checklist: '',
    session: '',
    markets: '',
    timeframes: '',
    risk: '',
  },
  labs: {
    advancedPsychology: false,
    behavioralAlerts: true,
    smartRiskWarnings: true,
    aiTradeReview: false,
  },
};

export type NormalizedAccent = 'blue' | 'green' | 'purple' | 'orange' | 'red' | 'pink' | 'teal';

export function normalizeAccent(raw?: string): NormalizedAccent {
  if (!raw) return 'blue';
  const val = raw.toLowerCase().trim();
  if (val === 'green' || val === 'emerald') return 'green';
  if (val === 'purple' || val === 'violet') return 'purple';
  if (val === 'orange' || val === 'amber') return 'orange';
  if (val === 'red') return 'red';
  if (val === 'pink' || val === 'rose') return 'pink';
  if (val === 'teal' || val === 'slate') return 'teal';
  return 'blue';
}

export function mergeSettingsWithDefaults(parsed: any): UserSettings {
  if (!parsed || typeof parsed !== 'object') return DEFAULT_SETTINGS;
  return {
    ...DEFAULT_SETTINGS,
    ...parsed,
    profile: { ...DEFAULT_SETTINGS.profile, ...(parsed.profile || {}) },
    accounts: Array.isArray(parsed.accounts) && parsed.accounts.length > 0 ? parsed.accounts : DEFAULT_SETTINGS.accounts,
    risk: { ...DEFAULT_SETTINGS.risk, ...(parsed.risk || {}) },
    psychology: { ...DEFAULT_SETTINGS.psychology, ...(parsed.psychology || {}) },
    entryPreferences: { ...DEFAULT_SETTINGS.entryPreferences, ...(parsed.entryPreferences || {}) },
    analytics: { ...DEFAULT_SETTINGS.analytics, ...(parsed.analytics || {}) },
    appearance: {
      ...DEFAULT_SETTINGS.appearance,
      ...(parsed.appearance || {}),
      accent: normalizeAccent(parsed.appearance?.accent),
    },
    dashboard: normalizeDashboardPreferences(parsed.dashboard),
    notifications: { ...DEFAULT_SETTINGS.notifications, ...(parsed.notifications || {}) },
    schedule: { ...DEFAULT_SETTINGS.schedule, ...(parsed.schedule || {}) },
    strategyDefaults: { ...DEFAULT_SETTINGS.strategyDefaults, ...(parsed.strategyDefaults || {}) },
    labs: { ...DEFAULT_SETTINGS.labs, ...(parsed.labs || {}) },
  };
}

export function getSettings(): UserSettings {
  if (typeof window === 'undefined') return DEFAULT_SETTINGS;
  const saved = localStorage.getItem('tradevault_settings');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      return mergeSettingsWithDefaults(parsed);
    } catch (e) {
      console.error('Failed to parse settings from localStorage', e);
    }
  }
  return DEFAULT_SETTINGS;
}

export function saveSettings(settings: UserSettings, options?: { skipEvent?: boolean }) {
  const stamped: UserSettings = {
    ...settings,
    updatedAt: settings.updatedAt || Date.now(),
  };
  localStorage.setItem('tradevault_settings', JSON.stringify(stamped));
  if (!options?.skipEvent && typeof window !== 'undefined') {
    queueMicrotask(() => {
      window.dispatchEvent(new Event('tradevault_settings_updated'));
    });
  }
}

export async function saveSettingsToFirestore(uid: string, settings: UserSettings): Promise<void> {
  if (!uid) return;
  try {
    const { appearance: _appearance, ...preferencesOnly } = settings;
    const ref = doc(db, 'users', uid, 'settings', 'preferences');
    await setDoc(
      ref,
      {
        ...preferencesOnly,
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch (e) {
    console.warn('Non-blocking Firestore settings sync failure:', e);
  }
}

export async function loadSettingsFromFirestore(uid: string): Promise<UserSettings | null> {
  if (!uid) return null;
  try {
    const ref = doc(db, 'users', uid, 'settings', 'preferences');
    const snap = await getDoc(ref);
    if (!snap.exists()) return null;
    const remote = snap.data();
    const local = getSettings();
    const remoteUpdated = typeof remote.updatedAt === 'number' ? remote.updatedAt : 0;
    const localUpdated = typeof local.updatedAt === 'number' ? local.updatedAt : 0;

    if (localUpdated === 0 || remoteUpdated >= localUpdated) {
      const merged = mergeSettingsWithDefaults({
        ...remote,
        appearance: local.appearance,
      });
      saveSettings(merged);
      return merged;
    }
    return local;
  } catch (e) {
    console.warn('Non-blocking Firestore settings load failure:', e);
    return null;
  }
}

export function getResetSettingsPatch(sectionId: string): Partial<UserSettings> | null {
  switch (sectionId) {
    case 'risk':
      return { risk: { ...DEFAULT_SETTINGS.risk } };
    case 'entry':
      return { entryPreferences: { ...DEFAULT_SETTINGS.entryPreferences } };
    case 'strategy':
      return { strategyDefaults: { ...DEFAULT_SETTINGS.strategyDefaults } };
    case 'schedule':
      return { schedule: { ...DEFAULT_SETTINGS.schedule } };
    case 'notifications':
      return { notifications: { ...DEFAULT_SETTINGS.notifications } };
    case 'analytics':
      return { analytics: { ...DEFAULT_SETTINGS.analytics } };
    case 'dashboard':
      return { dashboard: { ...DEFAULT_SETTINGS.dashboard } };
    case 'ai':
      return { labs: { ...DEFAULT_SETTINGS.labs } };
    default:
      return null;
  }
}

export function mapPeriodSettingToDashboardRange(period?: string): string {
  switch (period) {
    case 'Today':
      return '1D';
    case '7 Days':
      return '1W';
    case '30 Days':
      return '1M';
    case '90 Days':
      return '3M';
    case 'This Year':
      return 'YTD';
    case 'All Time':
    default:
      return 'ALL';
  }
}

export function mapChartSettingToDashboardMode(chart?: string): 'Equity' | 'Return' | 'R-Multiple' {
  if (chart === 'R-Multiple') return 'R-Multiple';
  if (chart === 'Daily P&L') return 'Return';
  return 'Equity';
}

export function getActiveAccount(settings = getSettings()) {
  return settings.accounts.find(a => a.id === settings.activeAccountId) || settings.accounts[0];
}
