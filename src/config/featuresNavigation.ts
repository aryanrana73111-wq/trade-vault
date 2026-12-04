import { 
  LayoutDashboard,
  CirclePlus,
  BookOpen,
  Swords,
  Brain,
  HeartPulse,
  Newspaper,
  Cpu,
  Calculator,
  RotateCcw,
  BookOpenCheck,
  Settings,
  UserRound,
  Sparkles,
  LucideIcon
} from 'lucide-react';

export interface FeatureItem {
  id: string;
  title: string;
  description: string;
  icon: LucideIcon;
  path: string;
  category: 'Trading' | 'Research & Tools' | 'Account & Security';
  badge?: string;
  isNew?: boolean;
  keywords: string[];
}

export const FEATURE_CATEGORIES = [
  'All',
  'Trading',
  'Research & Tools',
  'Account & Security'
] as const;

export type FeatureCategory = typeof FEATURE_CATEGORIES[number];

export const ALL_FEATURES: FeatureItem[] = [
  // ===================== TRADING =====================
  {
    id: 'dashboard',
    title: 'Dashboard',
    description: 'Executive trading overview, real-time equity curve, KPIs & win rate metrics',
    icon: LayoutDashboard,
    path: '/dashboard',
    category: 'Trading',
    keywords: ['dashboard', 'overview', 'equity', 'win rate', 'pnl', 'home']
  },
  {
    id: 'add-trade',
    title: 'Add Trade',
    description: 'Log new market executions with planned entry, SL/TP, lots, strategy & emotional state',
    icon: CirclePlus,
    path: '/add',
    category: 'Trading',
    badge: 'Fast Log',
    keywords: ['add', 'trade', 'new', 'entry', 'position', 'log']
  },
  {
    id: 'journal',
    title: 'Trade Journal',
    description: 'Audit historical trades with advanced filtering, tags, screenshots & completeness scores',
    icon: BookOpen,
    path: '/journal',
    category: 'Trading',
    keywords: ['journal', 'history', 'trades', 'log', 'filter', 'notes']
  },
  {
    id: 'competition-arena',
    title: 'Competition Arena',
    description: 'Participate in verified trader leaderboards, seasonal leagues & performance showdowns',
    icon: Swords,
    path: '/arena',
    category: 'Trading',
    badge: 'Live',
    keywords: ['arena', 'leaderboard', 'competition', 'rank', 'contest', 'pvp']
  },
  {
    id: 'strategies',
    title: 'Strategy Lab',
    description: 'Define trading playbooks, entry triggers, edge validation & backtest attribution',
    icon: Brain,
    path: '/strategies',
    category: 'Trading',
    keywords: ['strategy', 'playbook', 'rules', 'edge', 'setup', 'system']
  },
  {
    id: 'psychology',
    title: 'Trading Psychology',
    description: 'Track mindset, emotional discipline, revenge trading triggers & tilt patterns',
    icon: HeartPulse,
    path: '/dashboard?tab=psychology',
    category: 'Trading',
    keywords: ['psychology', 'emotions', 'tilt', 'discipline', 'fomo', 'mindset']
  },
  {
    id: 'news-intelligence',
    title: 'News Intelligence',
    description: 'Curated financial news wires, macroeconomic developments & sentiment feeds',
    icon: Newspaper,
    path: '/news',
    category: 'Trading',
    badge: 'Live Wire',
    keywords: ['news', 'market news', 'calendar', 'macro', 'fomc', 'sentiment']
  },

  // ===================== RESEARCH & TOOLS =====================
  {
    id: 'command-center',
    title: 'Executive Command Center',
    description: 'Macro timeline, active state monitoring, pinned watchlist and mission control',
    icon: Cpu,
    path: '/command-center',
    category: 'Research & Tools',
    keywords: ['command', 'center', 'mission', 'control', 'timeline', 'overview']
  },
  {
    id: 'quant-calculator',
    title: 'Quant Risk Calculator',
    description: 'Mathematical position sizing, stop-loss distance, pip value & leverage calculator',
    icon: Calculator,
    path: '/calculator',
    category: 'Research & Tools',
    keywords: ['calculator', 'position size', 'lots', 'risk', 'leverage', 'pip value']
  },
  {
    id: 'investment-center',
    title: 'Investment Center',
    description: '60+ investment features across Indian & US stocks, crypto, mutual funds, SIP calculators & market research',
    icon: Sparkles,
    path: '/investment',
    category: 'Research & Tools',
    badge: '60+ Features',
    keywords: ['investment', 'stocks', 'crypto', 'mutual funds', 'sip', 'gold', 'forex', 'calculator']
  },
  {
    id: 'charts-technical',
    title: 'Charts & Technicals',
    description: 'Advanced TradingView technical workspace with multi-timeframe candlestick analysis',
    icon: RotateCcw,
    path: '/charts',
    category: 'Research & Tools',
    badge: 'Desktop/Tablet',
    keywords: ['charts', 'tradingview', 'candlestick', 'technical', 'indicators']
  },
  {
    id: 'learning-academy',
    title: 'Learning & Rules Academy',
    description: 'Structured trading paths, 130+ market concepts, risk protocol checklists & flashcards',
    icon: BookOpenCheck,
    path: '/learning-rules',
    category: 'Research & Tools',
    keywords: ['academy', 'learning', 'rules', 'education', 'checklists', 'quizzes']
  },

  // ===================== ACCOUNT & SECURITY =====================
  {
    id: 'settings',
    title: 'Settings & Appearance',
    description: 'Appearance themes (light/dark), risk management thresholds & default trading parameters',
    icon: Settings,
    path: '/settings',
    category: 'Account & Security',
    keywords: ['settings', 'preferences', 'theme', 'dark mode', 'appearance']
  },
  {
    id: 'profile',
    title: 'Trader Profile',
    description: 'Personal trader credentials, bio, trading style, avatar and public arena identity',
    icon: UserRound,
    path: '/settings?tab=profile',
    category: 'Account & Security',
    keywords: ['profile', 'avatar', 'name', 'bio', 'identity', 'account']
  }
];
