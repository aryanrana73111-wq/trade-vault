import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { 
  User, ShieldAlert, LogIn, BarChart2, 
  Palette, LayoutDashboard, Bell, Clock, Target, Database, 
  Lock, Zap, Search, Plus, BookOpen, Trash2,
  CheckCircle2, ShieldCheck, LogOut,
  UploadCloud, FileSpreadsheet, FileJson, Check, AlertTriangle, RefreshCw,
  ChevronLeft, ChevronRight, X, ArrowLeft, RotateCcw
} from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import {
  DASHBOARD_WIDGET_OPTIONS,
  getResetSettingsPatch,
  getSettings,
  loadSettingsFromFirestore,
  saveSettings,
  saveSettingsToFirestore,
} from '@/lib/settings';
import { Card } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/contexts/AuthContext';
import { useData } from '@/contexts/DataContext';
import { ProfileSettings } from '@/components/ProfileSettings';
import { SafeDeleteModal } from '@/components/SafeDeleteModal';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { dedupById } from '@/lib/utils';
import { SecurityCenterTab } from '@/components/security/SecurityCenterTab';
import { DataIntegrityTab } from '@/components/security/DataIntegrityTab';
import { PrivacyCenterTab } from '@/components/security/PrivacyCenterTab';
import { SecurityAuditLogTab } from '@/components/security/SecurityAuditLogTab';
import { isCelebrationSoundEnabled } from '@/lib/celebrationAudio';
import { AppearanceSettings } from '@/components/settings/AppearanceSettings';
import { exportTradesToCSV, exportDataToJSON, parseCSVToTrades, CSVParseResult } from '@/lib/dataPortability';
import { useSmartNavigation } from '@/contexts/NavigationHistoryContext';
import { useNotifications } from '@/contexts/NotificationContext';
import { SettingsNotificationsCenter } from '@/components/notifications/SettingsNotificationsCenter';
import { createAppNotification } from '@/lib/appNotificationService';

export interface SettingsCategory {
  id: string;
  label: string;
  description: string;
  icon: React.ElementType;
  group: 'ACCOUNT' | 'TRADING' | 'PREFERENCES' | 'SYSTEM' | 'ADVANCED';
  keywords: string[];
}

export const SETTINGS_CATEGORIES: SettingsCategory[] = [
  {
    id: 'profile',
    label: 'Profile',
    description: 'Personal details, trading style & experience',
    icon: User,
    group: 'ACCOUNT',
    keywords: ['name', 'email', 'avatar', 'experience', 'style', 'markets', 'timezone', 'currency', 'bio', 'photo']
  },
  {
    id: 'dashboards',
    label: 'Dashboards',
    description: 'Trading journals, balances & currencies',
    icon: BookOpen,
    group: 'ACCOUNT',
    keywords: ['accounts', 'journals', 'balance', 'currency', 'switch', 'create', 'delete', 'danger zone']
  },
  {
    id: 'risk',
    label: 'Risk Management',
    description: 'Guardrails, max daily loss & position limits',
    icon: ShieldAlert,
    group: 'TRADING',
    keywords: ['risk per trade', 'max daily risk', 'max weekly risk', 'trades per day', 'guardrails', 'limits', 'stop loss']
  },
  {
    id: 'entry',
    label: 'Trade Entry',
    description: 'Default markets, direction & sessions',
    icon: LogIn,
    group: 'TRADING',
    keywords: ['market', 'direction', 'buy', 'sell', 'session', 'timeframe', 'new trade defaults']
  },
  {
    id: 'strategy',
    label: 'Strategy Defaults',
    description: 'Strategy presets & execution rules',
    icon: Target,
    group: 'TRADING',
    keywords: ['strategy', 'checklist', 'playbook', 'rules', 'plan']
  },
  {
    id: 'schedule',
    label: 'Trading Schedule',
    description: 'Preferred hours & active trading days',
    icon: Clock,
    group: 'TRADING',
    keywords: ['hours', 'days', 'schedule', 'monday', 'friday', 'session times', 'start', 'end']
  },
  {
    id: 'appearance',
    label: 'Appearance',
    description: 'Light, dark, accent color & density',
    icon: Palette,
    group: 'PREFERENCES',
    keywords: ['theme', 'dark mode', 'light mode', 'system', 'accent color', 'blue', 'green', 'purple', 'orange', 'red', 'teal', 'contrast', 'density']
  },
  {
    id: 'notifications',
    label: 'Notifications',
    description: 'All alerts, competition updates & sound preferences',
    icon: Bell,
    group: 'PREFERENCES',
    keywords: ['notifications', 'unread', 'competition alerts', 'sound', 'chime', 'celebration', 'audio', 'alerts', 'risk limit', 'daily loss', 'overtrading']
  },
  {
    id: 'analytics',
    label: 'Analytics',
    description: 'Default timeframe & chart displays',
    icon: BarChart2,
    group: 'PREFERENCES',
    keywords: ['chart', 'equity curve', 'drawdown', 'period', '30 days', 'r-multiple']
  },
  {
    id: 'dashboard',
    label: 'Dashboard Layout',
    description: 'Global Market Sessions & visible widgets',
    icon: LayoutDashboard,
    group: 'PREFERENCES',
    keywords: ['widgets', 'cards', 'p&l', 'win rate', 'equity', 'calendar', 'psychology', 'global sessions', 'market sessions', 'sessions', 'radar']
  },
  {
    id: 'data',
    label: 'Data & Backup',
    description: 'CSV/JSON exports & data import',
    icon: Database,
    group: 'SYSTEM',
    keywords: ['export', 'import', 'csv', 'json', 'backup', 'portability', 'download', 'upload']
  },
  {
    id: 'security',
    label: 'Security & Privacy',
    description: 'Credentials, integrity, audit log & GDPR',
    icon: ShieldCheck,
    group: 'SYSTEM',
    keywords: ['password', '2fa', 'two-factor', 'authentication', 'integrity', 'privacy', 'audit log', 'security']
  },
  {
    id: 'ai',
    label: 'AI Capabilities',
    description: 'Pattern detection & automated insights',
    icon: Zap,
    group: 'ADVANCED',
    keywords: ['ai', 'trade review', 'machine learning', 'labs', 'intelligence', 'automation']
  },
];

export default function Settings() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { settings, updateSettings, persistAppearance } = useTheme();
  const { smartBack } = useSmartNavigation();

  // Active category section
  const initialTab = searchParams.get('tab') || 'profile';
  const [activeSection, setActiveSection] = useState(initialTab);
  
  // Mobile navigation state: 'list' shows vertical categories list, 'detail' shows chosen category settings
  const [mobileView, setMobileView] = useState<'list' | 'detail'>(() => {
    return searchParams.has('tab') ? 'detail' : 'list';
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [localSettings, setLocalSettings] = useState(settings);
  const localSettingsRef = useRef(settings);
  const hasUnsavedEditsRef = useRef(false);
  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    localSettingsRef.current = localSettings;
  }, [localSettings]);

  // Keep appearance slice synced whenever ThemeProvider updates theme/accent/contrast/density
  useEffect(() => {
    if (!settings?.appearance) return;
    setLocalSettings((prev) => {
      const next = { ...prev, appearance: settings.appearance };
      localSettingsRef.current = next;
      return next;
    });
  }, [settings.appearance]);

  const { user, profile, updateProfile, dashboards, createDashboard, deleteDashboard, activeDashboard, setActiveDashboard, deleteAccount, logout } = useAuth();
  const { trades, strategies, learnings, rules, saveTrade, deleteAllTradeData, resetDashboardData } = useData();
  const { unreadCount } = useNotifications();

  // Data Portability & CSV Import/Export state
  const [importPreview, setImportPreview] = useState<CSVParseResult | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);
  const [importErrorMsg, setImportErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [newDashName, setNewDashName] = useState('');
  const [newDashCurrency, setNewDashCurrency] = useState('USD');
  const [newDashBalance, setNewDashBalance] = useState('10000');
  const [showCreateDash, setShowCreateDash] = useState(false);

  // Safe delete modals state
  const [deleteDataModalOpen, setDeleteDataModalOpen] = useState(false);
  const [deleteDashboardTarget, setDeleteDashboardTarget] = useState<any | null>(null);

  // Trust & Security Subtab State
  const [securitySubTab, setSecuritySubTab] = useState<'security' | 'integrity' | 'privacy' | 'audit'>('security');
  const [celebrationSound, setCelebrationSound] = useState<boolean>(() => isCelebrationSoundEnabled());

  // Load persisted non-appearance settings from Firestore when signed in
  useEffect(() => {
    let active = true;
    if (!user?.uid) return;
    loadSettingsFromFirestore(user.uid).then((remote) => {
      if (!active || !remote || hasUnsavedEditsRef.current) return;
      const freshLocal = getSettings();
      const merged = { ...remote, appearance: freshLocal.appearance };
      localSettingsRef.current = merged;
      setLocalSettings(merged);
      updateSettings();
    });
    return () => {
      active = false;
    };
  }, [user?.uid, updateSettings]);

  // Synchronize state with URL parameters
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'privacy' || tab === 'security') {
      setActiveSection('security');
      const sub = searchParams.get('subtab');
      if (sub === 'integrity' || sub === 'privacy' || sub === 'audit' || sub === 'security') {
        setSecuritySubTab(sub as any);
      }
      setMobileView('detail');
    } else if (tab) {
      setActiveSection(tab);
      setMobileView('detail');
    }
  }, [searchParams]);

  const canResetActiveSection = Boolean(getResetSettingsPatch(activeSection));

  const handleSave = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const latestStored = getSettings();
      const now = Date.now();
      const freshAppearance = {
        ...latestStored.appearance,
        updatedAt: Math.max(now, latestStored.appearance?.updatedAt || 0),
      };
      const next = {
        ...localSettingsRef.current,
        appearance: freshAppearance,
        updatedAt: now,
      };
      localSettingsRef.current = next;
      setLocalSettings(next);
      saveSettings(next);
      updateSettings();
      const appearanceSynced = await persistAppearance(freshAppearance);
      if (user?.uid) {
        await saveSettingsToFirestore(user.uid, next);
      }
      hasUnsavedEditsRef.current = false;
      setSaveStatus(appearanceSynced ? 'Changes saved' : 'Saved locally (offline sync pending)');
      setTimeout(() => setSaveStatus(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetSection = async () => {
    const patch = getResetSettingsPatch(activeSection);
    if (!patch) return;
    const next = {
      ...localSettingsRef.current,
      ...patch,
      updatedAt: Date.now(),
    };
    localSettingsRef.current = next;
    setLocalSettings(next);
    hasUnsavedEditsRef.current = false;
    saveSettings(next);
    updateSettings();
    if (user?.uid) {
      await saveSettingsToFirestore(user.uid, next);
    }
    setSaveStatus('Section reset to defaults');
    setTimeout(() => setSaveStatus(null), 3000);
  };

  const updateSection = (section: string, data: any) => {
    const prev = localSettingsRef.current;
    const currentSectionData = (prev as any)[section];
    const updatedSection = typeof currentSectionData === 'object' && currentSectionData !== null
      ? { ...currentSectionData, ...data }
      : data;

    const nextSettings = {
      ...prev,
      [section]: updatedSection
    };

    hasUnsavedEditsRef.current = true;
    localSettingsRef.current = nextSettings;
    setLocalSettings(nextSettings);

    if (section === 'appearance') {
      saveSettings(nextSettings);
    }
  };

  // Switch category handler (responsive)
  const handleSelectCategory = (categoryId: string) => {
    setActiveSection(categoryId);
    setMobileView('detail');
    setSearchParams({ tab: categoryId });
  };

  // Mobile back button handler
  const handleMobileBack = () => {
    setMobileView('list');
    setSearchParams({});
  };

  // Search filtering across categories, descriptions, groups, and setting keywords
  const filteredCategories = useMemo(() => {
    if (!searchQuery.trim()) return SETTINGS_CATEGORIES;
    const q = searchQuery.toLowerCase().trim();
    return SETTINGS_CATEGORIES.filter(cat => {
      return (
        cat.label.toLowerCase().includes(q) ||
        cat.description.toLowerCase().includes(q) ||
        cat.group.toLowerCase().includes(q) ||
        cat.keywords.some(k => k.toLowerCase().includes(q))
      );
    });
  }, [searchQuery]);

  const groups = useMemo(() => {
    return Array.from(new Set(filteredCategories.map(s => s.group)));
  }, [filteredCategories]);

  const activeCategoryObj = SETTINGS_CATEGORIES.find(c => c.id === activeSection) || SETTINGS_CATEGORIES[0];
  const ActiveIcon = activeCategoryObj.icon;

  // Render Category Navigation List Item
  const renderCategoryItem = (category: SettingsCategory, isMobile: boolean) => {
    const isActive = activeSection === category.id;
    const Icon = category.icon;
    const showUnreadDot = category.id === 'notifications' && unreadCount > 0;

    if (isMobile) {
      return (
        <button
          key={category.id}
          type="button"
          onClick={() => handleSelectCategory(category.id)}
          className="w-full flex items-center justify-between p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#383838] hover:border-slate-300 dark:hover:border-[#484848] active:scale-[0.99] transition-all cursor-pointer text-left shadow-2xs group"
        >
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="relative w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/[0.06] text-[var(--accent)] flex items-center justify-center shrink-0 border border-slate-200/60 dark:border-white/[0.08] group-hover:scale-105 transition-transform">
              <Icon className="w-5 h-5 stroke-[2]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {category.label}
                </p>
                {showUnreadDot && (
                  <span
                    className="w-[9px] h-[9px] rounded-full bg-[#ef4444] shrink-0"
                    aria-label={`${unreadCount} unread notifications`}
                  />
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                {category.description}
              </p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 group-hover:translate-x-0.5 transition-transform" />
        </button>
      );
    }

    return (
      <button
        key={category.id}
        type="button"
        onClick={() => handleSelectCategory(category.id)}
        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all cursor-pointer text-left ${
          isActive 
            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold border border-[var(--accent-border)] shadow-2xs' 
            : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-white/[0.05] hover:text-slate-900 dark:hover:text-white border border-transparent'
        }`}
      >
        <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
          isActive ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'bg-slate-100 dark:bg-white/[0.06] text-slate-500 dark:text-slate-400'
        }`}>
          <Icon className="w-4 h-4 stroke-[2]" />
        </div>
        <div className="min-w-0 flex-1 flex items-center justify-between gap-2">
          <p className="truncate leading-tight">{category.label}</p>
          {showUnreadDot && (
            <span
              className="w-[9px] h-[9px] rounded-full bg-[#ef4444] shrink-0"
              aria-label={`${unreadCount} unread notifications`}
            />
          )}
        </div>
      </button>
    );
  };

  return (
    <div className="max-w-6xl mx-auto pb-20 animate-in fade-in duration-200">
      
      {/* =========================================================================
          DESKTOP & TABLET TWO-COLUMN SETTINGS CENTER (Screen >= md)
         ========================================================================= */}
      <div className="hidden md:flex flex-col gap-6">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.08] pb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center justify-center">
              <ActiveIcon className="w-5 h-5 stroke-[2.2]" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                {activeCategoryObj.label}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {activeCategoryObj.description}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {saveStatus && (
              <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-full animate-in fade-in">
                <Check className="w-3.5 h-3.5 stroke-[3]" />
                {saveStatus}
              </span>
            )}
            {canResetActiveSection && (
              <Button variant="outline" size="sm" onClick={handleResetSection} className="gap-1.5">
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Section
              </Button>
            )}
            <Button onClick={handleSave} disabled={isSaving} className="min-w-[120px] shadow-sm">
              {isSaving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </div>

        {/* Two-Column Workspace */}
        <div className="flex gap-8 items-start">
          {/* LEFT PANEL: Vertical Settings Navigation & Search */}
          <aside className="w-64 lg:w-72 flex-shrink-0">
            <div className="sticky top-20 space-y-4">
              {/* Working Search Bar */}
              <div className="relative">
                <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Search settings..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-8 py-2 bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#414141] rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent)] transition-all"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                    title="Clear search"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Category Groups List */}
              <div className="space-y-5 overflow-y-auto max-h-[calc(100dvh-220px)] pr-1.5 no-scrollbar">
                {filteredCategories.length === 0 ? (
                  <div className="p-4 text-center rounded-xl bg-slate-50 dark:bg-white/[0.03] border border-slate-200/60 dark:border-white/[0.08]">
                    <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">No settings found</p>
                    <p className="text-[11px] text-slate-400 mt-1">Try another keyword</p>
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="mt-2 text-xs text-[var(--accent)] font-semibold hover:underline"
                    >
                      Reset search
                    </button>
                  </div>
                ) : (
                  groups.map(group => (
                    <div key={group} className="space-y-1">
                      <h2 className="px-3 text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider font-mono mb-1">
                        {group}
                      </h2>
                      {filteredCategories.filter(s => s.group === group).map(category => (
                        renderCategoryItem(category, false)
                      ))}
                    </div>
                  ))
                )}

                {/* Log Out Button */}
                <div className="pt-3 border-t border-slate-200/80 dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={async () => {
                      await logout();
                      navigate('/login');
                    }}
                    className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 dark:hover:bg-rose-500/15 border border-rose-500/20 transition-all cursor-pointer group"
                  >
                    <LogOut className="w-4 h-4 group-hover:-translate-x-0.5 transition-transform" />
                    <span>Log Out</span>
                  </button>
                </div>
              </div>
            </div>
          </aside>

          {/* RIGHT PANEL: Category Content Container */}
          <main className="flex-1 min-w-0">
            {renderActiveCategoryContent()}
          </main>
        </div>
      </div>


      {/* =========================================================================
          MOBILE SETTINGS CENTER (Screen < md) — ChatGPT-Inspired Vertical Flow
         ========================================================================= */}
      <div className="md:hidden">
        {mobileView === 'list' ? (
          /* MOBILE SCREEN 1: Vertical Categories List */
          <div className="space-y-4">
            {/* Minimal Mobile Header */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => smartBack('/dashboard')}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/[0.08] active:scale-95 transition-all -ml-1 cursor-pointer"
                  title="Return to Dashboard"
                  aria-label="Back to Dashboard"
                >
                  <ArrowLeft className="w-5 h-5 stroke-[2.2]" />
                </button>
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Settings
                </h1>
              </div>
            </div>

            {/* Mobile Search Input */}
            <div className="relative">
              <Search className="absolute left-3.5 top-3 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search settings, themes, risk limits..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-9 py-2.5 bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#383838] rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent)] transition-all shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-3 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Vertical Categories Stack */}
            <div className="space-y-4 pt-1">
              {filteredCategories.length === 0 ? (
                <div className="p-8 text-center bg-white dark:bg-[#2b2b2b] rounded-2xl border border-slate-200/80 dark:border-[#383838] shadow-2xs">
                  <Search className="w-8 h-8 text-slate-400 mx-auto mb-2 opacity-60" />
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">No settings found</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">Nothing matches "{searchQuery}"</p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="mt-3 px-3.5 py-1.5 text-xs font-semibold rounded-xl bg-[var(--accent)] text-[var(--accent-foreground)]"
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                groups.map(group => (
                  <div key={group} className="space-y-2">
                    <h2 className="px-1 text-[11px] font-bold text-slate-400 dark:text-slate-500 uppercase tracking-wider font-mono">
                      {group}
                    </h2>
                    <div className="space-y-2">
                      {filteredCategories.filter(s => s.group === group).map(category => (
                        renderCategoryItem(category, true)
                      ))}
                    </div>
                  </div>
                ))
              )}

              {/* Log Out at bottom of mobile list */}
              <div className="pt-4 pb-6">
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    navigate('/login');
                  }}
                  className="w-full flex items-center justify-center gap-2 p-3.5 rounded-2xl font-semibold text-sm text-rose-600 dark:text-rose-400 bg-rose-500/10 dark:bg-rose-500/15 border border-rose-500/20 active:scale-[0.99] transition-all cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Log Out of TradeVault</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* MOBILE SCREEN 2: Selected Category Detail View */
          <div className="space-y-4">
            {/* Category Header with Back Arrow to return to Settings List */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/[0.08] sticky top-0 bg-[#ffffff] dark:bg-[#212121] z-20 pt-1">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handleMobileBack}
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-black/5 dark:hover:bg-white/[0.08] active:scale-95 transition-all -ml-1 cursor-pointer shrink-0"
                  title="Return to Settings List"
                  aria-label="Back to Settings List"
                >
                  <ChevronLeft className="w-6 h-6 stroke-[2.4]" />
                </button>
                <div className="min-w-0">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                    {activeCategoryObj.label}
                  </h1>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {canResetActiveSection && (
                  <button
                    type="button"
                    onClick={handleResetSection}
                    title="Reset section to defaults"
                    className="p-2 rounded-xl border border-slate-200/80 dark:border-[#383838] text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
                {saveStatus ? (
                  <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full flex items-center gap-1">
                    <Check className="w-3 h-3 stroke-[3]" />
                    Saved
                  </span>
                ) : (
                  <Button size="sm" onClick={handleSave} disabled={isSaving}>
                    {isSaving ? '...' : 'Save'}
                  </Button>
                )}
              </div>
            </div>

            {/* Category Body */}
            <div className="pt-1">
              {renderActiveCategoryContent()}
            </div>
          </div>
        )}
      </div>

      {/* =========================================================================
          MODALS
         ========================================================================= */}
      {/* Safe Delete Modal: Delete All Trade Data */}
      {activeDashboard && (
        <SafeDeleteModal
          isOpen={deleteDataModalOpen}
          onClose={() => setDeleteDataModalOpen(false)}
          onConfirm={async () => {
            await deleteAllTradeData();
          }}
          title={`Delete All Trades in ${activeDashboard.name}`}
          description={`You are about to permanently delete all trade records and performance logs for this dashboard.`}
          itemsToDelete={[
            `All trade entries in "${activeDashboard.name}"`,
            `All trade history and journal logs for this dashboard`,
            `Trade-derived win rate, P&L, drawdown, and KPIs for this dashboard`
          ]}
          itemsPreserved={[
            `Strategies in "${activeDashboard.name}" remain saved`,
            `Your other dashboards remain completely unaffected`,
            `Your user profile, settings, and account remain intact`
          ]}
          expectedConfirmationText="DELETE"
          confirmButtonLabel="Delete All Trades"
        />
      )}

      {/* Simple Confirmation Dialog: Delete Trading Account (Safe Soft-Delete / Archive) */}
      <ConfirmDialog
        isOpen={Boolean(deleteDashboardTarget)}
        onClose={() => setDeleteDashboardTarget(null)}
        onConfirm={async () => {
          if (!deleteDashboardTarget) return;
          await deleteDashboard(deleteDashboardTarget.id);
          setDeleteDashboardTarget(null);
        }}
        title="Delete this account?"
        message={
          deleteDashboardTarget ? (
            <>
              Are you sure you want to remove <strong>{deleteDashboardTarget.name}</strong> from your active accounts?
            </>
          ) : (
            ''
          )
        }
        note="Historical trades, journal notes, screenshots, and strategies remain safely preserved in your records."
        confirmLabel="Delete Account"
        cancelLabel="Cancel"
        variant="danger"
      />
    </div>
  );

  // Helper to render active section's full content
  function renderActiveCategoryContent() {
    return (
      <div className="space-y-6">
        {/* 1. Profile Settings */}
        {activeSection === 'profile' && (
          <ProfileSettings />
        )}

        {/* 2. Appearance Settings (ChatGPT-style 3 modes + 6 dynamic accent colors) */}
        {activeSection === 'appearance' && (
          <AppearanceSettings />
        )}

        {/* 3. Dashboards Management */}
        {activeSection === 'dashboards' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200/80 dark:border-white/[0.08]">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">Trading Dashboards</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">Manage independent journals with isolated balances.</p>
              </div>
              <Button onClick={() => setShowCreateDash(true)} size="sm" className="gap-1.5 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> New Dashboard
              </Button>
            </div>

            {showCreateDash && (
              <Card className="p-5 bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#414141] rounded-2xl shadow-sm">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">Create New Dashboard</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Name</label>
                    <input 
                      type="text" 
                      value={newDashName} 
                      onChange={e => setNewDashName(e.target.value)} 
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-[#414141] bg-white dark:bg-[#212121] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                      placeholder="e.g. Prop Firm 100k" 
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Currency</label>
                    <select 
                      value={newDashCurrency} 
                      onChange={e => setNewDashCurrency(e.target.value)} 
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-[#414141] bg-white dark:bg-[#212121] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    >
                      <option value="USD">USD ($)</option>
                      <option value="EUR">EUR (€)</option>
                      <option value="GBP">GBP (£)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Starting Balance</label>
                    <input 
                      type="number" 
                      value={newDashBalance} 
                      onChange={e => setNewDashBalance(e.target.value)} 
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-[#414141] bg-white dark:bg-[#212121] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                    />
                  </div>
                </div>
                <div className="mt-4 flex gap-2 justify-end">
                  <Button variant="outline" size="sm" onClick={() => setShowCreateDash(false)}>Cancel</Button>
                  <Button size="sm" onClick={async () => {
                    if(!newDashName) return;
                    await createDashboard(newDashName, newDashCurrency, parseFloat(newDashBalance) || 0);
                    setNewDashName('');
                    setShowCreateDash(false);
                  }}>Create Dashboard</Button>
                </div>
              </Card>
            )}

            <div className="space-y-3">
              {dedupById(dashboards).map(d => (
                <Card key={d.id} className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#414141] ${activeDashboard?.id === d.id ? 'ring-2 ring-[var(--accent)]' : ''}`}>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      {d.name} 
                      {activeDashboard?.id === d.id && (
                        <span className="px-2 py-0.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] text-[10px] font-bold uppercase tracking-wider">
                          Active
                        </span>
                      )}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Currency: <strong className="text-slate-700 dark:text-slate-300">{d.currency}</strong> &bull; Starting: <strong className="text-slate-700 dark:text-slate-300 font-mono">${d.startingBalance.toLocaleString()}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    {activeDashboard?.id !== d.id && (
                      <Button variant="outline" size="sm" onClick={() => setActiveDashboard(d)}>
                        Switch To
                      </Button>
                    )}
                    <Button 
                      variant="outline" 
                      size="sm"
                      className="text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 border-rose-200 dark:border-rose-900/50 cursor-pointer" 
                      onClick={() => setDeleteDashboardTarget(d)}
                      title={`Delete account ${d.name}`}
                      aria-label={`Delete account ${d.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>

            {activeDashboard && (
              <div className="mt-8 pt-6 border-t border-slate-200/80 dark:border-white/[0.08]">
                <div className="bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-900/40 rounded-2xl p-5">
                  <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200 mb-1">Danger Zone</h3>
                  <p className="text-xs text-rose-700 dark:text-rose-300/90 mb-3">
                    Delete all trade records belonging to <strong>{activeDashboard.name}</strong>. Your strategies and other dashboards remain untouched.
                  </p>
                  <Button 
                    variant="outline" 
                    size="sm"
                    className="text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-800/60 hover:bg-rose-600 hover:text-white dark:hover:bg-rose-600 dark:hover:text-white transition-colors cursor-pointer" 
                    onClick={() => setDeleteDataModalOpen(true)}
                  >
                    <Trash2 className="w-4 h-4 mr-1.5" />
                    Delete All Trade Data
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 4. Risk Management */}
        {activeSection === 'risk' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200">
            <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-2xl flex gap-3">
              <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">Risk Guardrails</h4>
                <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5 leading-relaxed">
                  TradeVault alerts you when a trade setup exceeds your risk parameters to protect trading capital.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Default Risk Per Trade (%)
                </label>
                <input 
                  type="number" step="0.1"
                  value={localSettings.risk.defaultRisk}
                  onChange={e => updateSection('risk', { defaultRisk: parseFloat(e.target.value) || 0 })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Max Daily Risk (%)
                </label>
                <input 
                  type="number" step="0.1"
                  value={localSettings.risk.maxDailyRisk}
                  onChange={e => updateSection('risk', { maxDailyRisk: parseFloat(e.target.value) || 0 })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Max Weekly Risk (%)
                </label>
                <input 
                  type="number" step="0.1"
                  value={localSettings.risk.maxWeeklyRisk}
                  onChange={e => updateSection('risk', { maxWeeklyRisk: parseFloat(e.target.value) || 0 })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Max Trades Per Day
                </label>
                <input 
                  type="number"
                  value={localSettings.risk.maxTradesPerDay}
                  onChange={e => updateSection('risk', { maxTradesPerDay: parseInt(e.target.value) || 0 })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                />
              </div>
            </div>
          </div>
        )}

        {/* 5. Trade Entry Defaults */}
        {activeSection === 'entry' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-2xl">
              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Market</label>
                <input 
                  type="text" placeholder="e.g. XAU/USD, EUR/USD"
                  value={localSettings.entryPreferences.market}
                  onChange={e => updateSection('entryPreferences', { market: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]" 
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Direction</label>
                <select 
                  value={localSettings.entryPreferences.direction}
                  onChange={e => updateSection('entryPreferences', { direction: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="">None</option>
                  <option value="BUY">Long / Buy</option>
                  <option value="SELL">Short / Sell</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Session</label>
                <select 
                  value={localSettings.entryPreferences.session}
                  onChange={e => updateSection('entryPreferences', { session: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="">None</option>
                  <option>New York</option>
                  <option>London</option>
                  <option>Tokyo</option>
                  <option>Sydney</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Timeframe</label>
                <select 
                  value={localSettings.entryPreferences.timeframe}
                  onChange={e => updateSection('entryPreferences', { timeframe: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="">None</option>
                  <option>1m</option>
                  <option>5m</option>
                  <option>15m</option>
                  <option>1H</option>
                  <option>4H</option>
                  <option>Daily</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Risk Per Entry (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 1.0"
                  value={localSettings.entryPreferences.risk}
                  onChange={e => updateSection('entryPreferences', { risk: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
            </div>
          </div>
        )}

        {/* 6. Strategy Defaults */}
        {activeSection === 'strategy' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200 max-w-2xl">
            <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Default Strategy Presets</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Automatically prefill trade setup fields in Add Trade when Trade Entry defaults are left empty.
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate('/strategies')} className="shrink-0">
                Manage Playbooks
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Default Playbook / Strategy
                </label>
                {strategies.length > 0 ? (
                  <select
                    value={localSettings.strategyDefaults.strategy}
                    onChange={e => updateSection('strategyDefaults', { strategy: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  >
                    <option value="">None</option>
                    {strategies.map(st => (
                      <option key={st.id} value={st.name}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    placeholder="e.g. London Breakout"
                    value={localSettings.strategyDefaults.strategy}
                    onChange={e => updateSection('strategyDefaults', { strategy: e.target.value })}
                    className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                )}
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Fallback Session
                </label>
                <select
                  value={localSettings.strategyDefaults.session}
                  onChange={e => updateSection('strategyDefaults', { session: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="">None</option>
                  <option value="Sydney">Sydney</option>
                  <option value="Tokyo">Tokyo</option>
                  <option value="London">London</option>
                  <option value="New York">New York</option>
                </select>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Preferred Strategy Markets
                </label>
                <input
                  type="text"
                  placeholder="e.g. XAU/USD, EUR/USD"
                  value={localSettings.strategyDefaults.markets}
                  onChange={e => updateSection('strategyDefaults', { markets: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Preferred Timeframes
                </label>
                <input
                  type="text"
                  placeholder="e.g. 5m, 15m, 1H"
                  value={localSettings.strategyDefaults.timeframes}
                  onChange={e => updateSection('strategyDefaults', { timeframes: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Strategy Risk Override (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  placeholder="e.g. 0.5"
                  value={localSettings.strategyDefaults.risk}
                  onChange={e => updateSection('strategyDefaults', { risk: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Pre-Trade Reminder Note
                </label>
                <input
                  type="text"
                  placeholder="e.g. Wait for candle close confirmation"
                  value={localSettings.strategyDefaults.checklist}
                  onChange={e => updateSection('strategyDefaults', { checklist: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
            </div>
          </div>
        )}

        {/* 7. Trading Schedule */}
        {activeSection === 'schedule' && (
          <div className="space-y-5 animate-in slide-in-from-right-4 duration-200 max-w-2xl">
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Configure your display timezone, preferred market session, and operating schedule. Trade Entry displays a non-blocking guardrail notice when logging outside your enabled hours.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Trading Timezone
                </label>
                <select
                  value={localSettings.profile.timezone || 'UTC'}
                  onChange={e => updateSection('profile', { timezone: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  {Array.from(new Set([
                    localSettings.profile.timezone || 'UTC',
                    Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
                    'UTC',
                    'America/New_York',
                    'Europe/London',
                    'Asia/Tokyo',
                    'Australia/Sydney',
                    'Asia/Kolkata',
                    'Asia/Dubai',
                    'Asia/Singapore',
                    'Europe/Berlin',
                  ])).map(tz => (
                    <option key={tz} value={tz}>{tz}</option>
                  ))}
                </select>
              </div>

              <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Preferred Market Session
                </label>
                <select
                  value={localSettings.entryPreferences.session}
                  onChange={e => updateSection('entryPreferences', { session: e.target.value })}
                  className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="">Any Active Session</option>
                  <option value="Sydney">Sydney Session</option>
                  <option value="Tokyo">Asian Session (Tokyo)</option>
                  <option value="London">London Session</option>
                  <option value="New York">New York Session</option>
                </select>
              </div>
            </div>

            <div className="space-y-2.5">
              {Object.keys(localSettings.schedule).map(day => (
                <div key={day} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
                  <label className="flex items-center gap-3 cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={localSettings.schedule[day].enabled}
                      onChange={e => {
                        const sched = { ...localSettings.schedule };
                        sched[day] = { ...sched[day], enabled: e.target.checked };
                        updateSection('schedule', sched);
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-[var(--accent)]"
                    />
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{day}</span>
                  </label>
                  
                  <div className={`flex items-center gap-2 ${!localSettings.schedule[day].enabled ? 'opacity-30 pointer-events-none' : ''}`}>
                    <input 
                      type="time" 
                      value={localSettings.schedule[day].start} 
                      onChange={e => {
                        const sched = { ...localSettings.schedule };
                        sched[day] = { ...sched[day], start: e.target.value };
                        updateSection('schedule', sched);
                      }}
                      className="p-1.5 border border-slate-200 dark:border-[#414141] rounded-xl text-xs bg-slate-50 dark:bg-[#212121] text-slate-900 dark:text-slate-100" 
                    />
                    <span className="text-slate-400 text-xs">to</span>
                    <input 
                      type="time" 
                      value={localSettings.schedule[day].end} 
                      onChange={e => {
                        const sched = { ...localSettings.schedule };
                        sched[day] = { ...sched[day], end: e.target.value };
                        updateSection('schedule', sched);
                      }}
                      className="p-1.5 border border-slate-200 dark:border-[#414141] rounded-xl text-xs bg-slate-50 dark:bg-[#212121] text-slate-900 dark:text-slate-100" 
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 8. Unified Notification Center, Audio & Risk Alerts */}
        {activeSection === 'notifications' && (
          <SettingsNotificationsCenter
            celebrationSound={celebrationSound}
            onCelebrationSoundChange={setCelebrationSound}
            riskNotifications={localSettings.notifications}
            onRiskNotificationChange={(key, checked) =>
              updateSection('notifications', { [key]: checked })
            }
          />
        )}

        {/* 9. Analytics Preferences */}
        {activeSection === 'analytics' && (
          <div className="space-y-4 max-w-2xl animate-in slide-in-from-right-4 duration-200">
            <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Timeframe</label>
              <select 
                value={localSettings.analytics.defaultPeriod}
                onChange={e => updateSection('analytics', { defaultPeriod: e.target.value })}
                className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                <option>Today</option>
                <option>7 Days</option>
                <option>30 Days</option>
                <option>90 Days</option>
                <option>This Year</option>
                <option>All Time</option>
              </select>
            </div>
            <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b]">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Default Chart</label>
              <select 
                value={localSettings.analytics.defaultChart}
                onChange={e => updateSection('analytics', { defaultChart: e.target.value })}
                className="w-full p-2.5 border border-slate-200 dark:border-[#414141] rounded-xl bg-slate-50/50 dark:bg-[#212121] text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              >
                <option>Equity Curve</option>
                <option>Drawdown</option>
                <option>R-Multiple</option>
                <option>Daily P&L</option>
              </select>
            </div>
          </div>
        )}

        {/* 10. Dashboard Layout */}
        {activeSection === 'dashboard' && (
          <div className="space-y-5 max-w-2xl animate-in slide-in-from-right-4 duration-200">
            {/* Global Market Sessions Show/Hide Preference (instant save & sync) */}
            <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b] flex items-center justify-between gap-4">
              <div className="space-y-0.5 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Global Market Sessions
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Show or hide the live Global Markets Radar and 24-hour trading session timeline on your Dashboard.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={localSettings.dashboard.showGlobalSessions !== false}
                aria-label="Toggle Global Market Sessions on Dashboard"
                onClick={() => {
                  const nextVal = !(localSettings.dashboard.showGlobalSessions !== false);
                  const nextSettings = {
                    ...localSettingsRef.current,
                    dashboard: {
                      ...localSettingsRef.current.dashboard,
                      showGlobalSessions: nextVal,
                    },
                    updatedAt: Date.now(),
                  };
                  localSettingsRef.current = nextSettings;
                  setLocalSettings(nextSettings);
                  saveSettings(nextSettings);
                  updateSettings();
                  if (user?.uid) {
                    saveSettingsToFirestore(user.uid, nextSettings).catch(() => {});
                  }
                  setSaveStatus(nextVal ? 'Global Market Sessions enabled' : 'Global Market Sessions hidden');
                  setTimeout(() => setSaveStatus(null), 2500);
                }}
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:ring-offset-2 dark:focus:ring-offset-[#2b2b2b] ${
                  localSettings.dashboard.showGlobalSessions !== false
                    ? 'bg-[var(--accent)]'
                    : 'bg-slate-300 dark:bg-slate-700'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
                    localSettings.dashboard.showGlobalSessions !== false ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            <div className="space-y-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Choose which metric cards and analytics sections appear on your primary Dashboard.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {DASHBOARD_WIDGET_OPTIONS.map(widget => (
                  <label key={widget} className="flex items-center gap-3 p-3 rounded-xl border border-slate-200/80 dark:border-[#414141] bg-white dark:bg-[#2b2b2b] hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer">
                    <input 
                      type="checkbox" 
                      checked={localSettings.dashboard.widgets.includes(widget)}
                      onChange={(e) => {
                        const current = [...localSettings.dashboard.widgets];
                        if (e.target.checked) {
                          if (!current.includes(widget)) current.push(widget);
                        } else {
                          const idx = current.indexOf(widget);
                          if (idx !== -1) current.splice(idx, 1);
                        }
                        updateSection('dashboard', { widgets: current });
                      }}
                      className="w-4 h-4 rounded text-[var(--accent)]"
                    />
                    <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{widget}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 11. Data & Backup */}
        {activeSection === 'data' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200">
            {/* Status alerts */}
            {importSuccessMsg && (
              <div className="p-4 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 rounded-2xl text-sm text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{importSuccessMsg}</span>
                </div>
                <button onClick={() => setImportSuccessMsg(null)} className="text-emerald-700 dark:text-emerald-400 text-xs font-semibold px-2 py-1">Dismiss</button>
              </div>
            )}
            {importErrorMsg && (
              <div className="p-4 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/50 rounded-2xl text-sm text-rose-800 dark:text-rose-300 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>{importErrorMsg}</span>
                </div>
                <button onClick={() => setImportErrorMsg(null)} className="text-rose-700 dark:text-rose-400 text-xs font-semibold px-2 py-1">Dismiss</button>
              </div>
            )}
            
            <div className="grid gap-6 max-w-3xl">
              {/* Cloud & Export Card */}
              <Card className="p-5 bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#414141] rounded-2xl">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">Export Journal Data</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Export your journal trades in RFC-4180 standard CSV format or download a complete JSON backup.
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 bg-slate-100 dark:bg-[#212121] text-slate-600 dark:text-slate-300 rounded-full font-mono font-medium">
                    {trades.length} Trades
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                  <Button 
                    variant="outline" 
                    onClick={() => {
                      try {
                        exportTradesToCSV(trades);
                        setImportSuccessMsg(`Exported ${trades.length} trades to CSV.`);
                        if (user?.uid) {
                          createAppNotification({
                            id: `export_csv_${user.uid}_${Date.now()}`,
                            userId: user.uid,
                            category: 'platform',
                            type: 'JOURNAL_EXPORTED',
                            title: 'CSV Export Completed',
                            message: `Exported ${trades.length} journal trades to CSV backup.`,
                            link: '/settings?tab=data',
                          }).catch(() => {});
                        }
                      } catch (err: any) {
                        setImportErrorMsg(err?.message || 'Failed to export CSV');
                      }
                    }}
                    className="flex items-center justify-center gap-2"
                    disabled={trades.length === 0}
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Export Trades (CSV)</span>
                  </Button>
                  <Button 
                    variant="outline" 
                    onClick={() => {
                      try {
                        exportDataToJSON({ trades, strategies, settings });
                        setImportSuccessMsg('Complete TradeVault JSON backup downloaded.');
                        if (user?.uid) {
                          createAppNotification({
                            id: `export_json_${user.uid}_${Date.now()}`,
                            userId: user.uid,
                            category: 'account_security',
                            type: 'BACKUP_DOWNLOADED',
                            title: 'Full JSON Backup Saved',
                            message: 'Downloaded a complete TradeVault workspace JSON backup.',
                            link: '/settings?tab=data',
                          }).catch(() => {});
                        }
                      } catch (err: any) {
                        setImportErrorMsg(err?.message || 'Failed to export JSON backup');
                      }
                    }}
                    className="flex items-center justify-center gap-2"
                  >
                    <FileJson className="w-4 h-4 text-[var(--accent)]" />
                    <span>Export Full Backup (JSON)</span>
                  </Button>
                </div>
              </Card>

              {/* CSV Import Card */}
              <Card className="p-5 bg-white dark:bg-[#2b2b2b] border border-slate-200/80 dark:border-[#414141] rounded-2xl">
                <div className="mb-3">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">Import Trades from CSV</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Import historical trade records with automated duplicate detection.
                  </p>
                </div>

                <input
                  type="file"
                  ref={fileInputRef}
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = (evt) => {
                      const content = evt.target?.result as string;
                      if (content) {
                        const result = parseCSVToTrades(content, trades);
                        setImportPreview(result);
                        if (result.errors.length > 0 && result.trades.length === 0) {
                          setImportErrorMsg(`CSV Parsing failed: ${result.errors[0]}`);
                        } else {
                          setImportErrorMsg(null);
                        }
                      }
                    };
                    reader.readAsText(file);
                  }}
                />

                <div 
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-slate-300 dark:border-[#414141] hover:border-[var(--accent)] dark:hover:border-[var(--accent)] rounded-2xl p-6 text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-[#212121]"
                >
                  <UploadCloud className="w-8 h-8 text-[var(--accent)] mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                    Choose a CSV file or drag and drop
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Headers: Market, Direction, Entry Price, Exit Price, Quantity, P&L, Date, Strategy
                  </p>
                </div>

                {importPreview && (
                  <div className="mt-5 border border-slate-200 dark:border-[#414141] rounded-2xl p-4 bg-slate-50/70 dark:bg-[#212121] space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-[#414141] pb-3">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900 dark:text-white">Validation Preview</h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {importPreview.validRows} valid &bull; {importPreview.duplicateRows} duplicates skipped
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => {
                            setImportPreview(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                        >
                          Cancel
                        </Button>
                        <Button 
                          size="sm"
                          disabled={isImporting || importPreview.trades.length === 0}
                          onClick={async () => {
                            setIsImporting(true);
                            setImportErrorMsg(null);
                            try {
                              let count = 0;
                              for (const trade of importPreview.trades) {
                                if (!trade.market) continue;
                                await saveTrade({
                                  market: trade.market,
                                  direction: trade.direction || 'BUY',
                                  entry: trade.entry || 0,
                                  date: trade.date || Date.now(),
                                  ...trade
                                } as any);
                                count++;
                              }
                              setImportSuccessMsg(`Imported ${count} trades successfully.`);
                              setImportPreview(null);
                              if (fileInputRef.current) fileInputRef.current.value = '';
                            } catch (err: any) {
                              setImportErrorMsg(err?.message || 'Failed to save imported trades.');
                            } finally {
                              setIsImporting(false);
                            }
                          }}
                        >
                          {isImporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
                          Confirm & Import ({importPreview.trades.length})
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </div>
        )}

        {/* 12. Security & Privacy */}
        {activeSection === 'security' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200">
            {/* Subtabs Bar */}
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-[#2b2b2b] rounded-2xl max-w-2xl overflow-x-auto no-scrollbar border border-slate-200/80 dark:border-[#414141]">
              {[
                { id: 'security', label: 'Security Center', icon: ShieldCheck },
                { id: 'integrity', label: 'Data Integrity', icon: Database },
                { id: 'privacy', label: 'Privacy & GDPR', icon: Lock },
                { id: 'audit', label: 'Audit Log', icon: Clock }
              ].map(sub => {
                const SubIcon = sub.icon;
                const isSelected = securitySubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSecuritySubTab(sub.id as any)}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <SubIcon className="w-3.5 h-3.5" />
                    <span>{sub.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Subtab Views */}
            <div>
              {securitySubTab === 'security' && (
                <SecurityCenterTab 
                  user={user} 
                  onRefreshUser={async () => {
                    if (user) await user.reload();
                  }}
                />
              )}

              {securitySubTab === 'integrity' && (
                <DataIntegrityTab 
                  trades={trades} 
                  dashboards={dashboards} 
                  activeDashboard={activeDashboard}
                  userId={user?.uid}
                />
              )}

              {securitySubTab === 'privacy' && (
                <PrivacyCenterTab
                  user={user}
                  profile={profile}
                  trades={trades}
                  dashboards={dashboards}
                  activeDashboard={activeDashboard}
                  strategies={strategies}
                  learnings={learnings}
                  rules={rules}
                  onUpdateProfile={updateProfile}
                  onDeleteAllTrades={deleteAllTradeData}
                  onDeleteDashboard={deleteDashboard}
                  onDeleteAccount={deleteAccount}
                />
              )}

              {securitySubTab === 'audit' && (
                <SecurityAuditLogTab userId={user?.uid || ''} />
              )}
            </div>
          </div>
        )}

        {/* 13. AI Capabilities */}
        {activeSection === 'ai' && (
          <div className="space-y-6 animate-in slide-in-from-right-4 duration-200">
            <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white rounded-2xl shadow-sm dark:shadow-lg relative overflow-hidden max-w-2xl">
              <Zap className="absolute right-0 top-0 w-32 h-32 text-slate-100 dark:text-slate-800 opacity-70 dark:opacity-40 transform translate-x-8 -translate-y-8 pointer-events-none" />
              <div className="relative z-10">
                <h3 className="font-bold text-base mb-1">TradeVault AI Intelligence</h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mb-5 leading-relaxed">
                  Algorithmic evaluation of journal data to uncover execution patterns and discipline correlations.
                </p>
                
                <div className="space-y-3">
                  {[
                    { id: 'aiTradeReview', label: 'AI Post-Trade Evaluation' },
                  ].map(feature => (
                    <label key={feature.id} className="flex items-center justify-between p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80 cursor-pointer transition-colors">
                      <span className="text-sm text-slate-800 dark:text-slate-200 font-medium">{feature.label}</span>
                      <input 
                        type="checkbox" 
                        checked={localSettings.labs[feature.id as keyof typeof localSettings.labs] as boolean} 
                        onChange={(e) => updateSection('labs', { [feature.id]: e.target.checked })} 
                        className="w-4 h-4 rounded text-[var(--accent)]"
                      />
                    </label>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
}
