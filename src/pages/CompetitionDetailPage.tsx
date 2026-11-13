import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, Navigate } from 'react-router-dom';
import { useArena } from '@/contexts/ArenaContext';
import { useAuth } from '@/contexts/AuthContext';
import { Arena, ArenaMember, CompetitionTrade } from '@/types';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import { deleteCompetition, endCompetition } from '@/lib/arenaService';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import { format } from 'date-fns';
import { Button } from '@/components/ui/Button';
import { PremiumCard } from '@/components/ui/PremiumCard';
import {
  CompetitionFeatureCard,
  CompetitionTone
} from '@/components/arena/CompetitionFeatureCard';
import {
  WinnerSpotlightCard,
  ViolationSpotlightCard
} from '@/components/arena/CompetitionSpotlights';
import {
  CompetitionResponsiveCharts,
  PerformanceCurveSlug
} from '@/components/arena/CompetitionResponsiveCharts';
import { CompetitionRulesView } from '@/components/arena/CompetitionRulesView';
import { AddCompetitionTradeModal } from '@/components/arena/AddCompetitionTradeModal';
import { CompetitionRulesModal } from '@/components/arena/CompetitionRulesModal';
import { MiniChallengeModal } from '@/components/arena/MiniChallengeModal';
import { CompareTradersModal } from '@/components/arena/CompareTradersModal';
import { TradeDetailModal } from '@/components/arena/TradeDetailModal';
import { EditCompetitionTradeModal } from '@/components/arena/EditCompetitionTradeModal';
import { CompetitionAiAnalyst } from '@/components/arena/CompetitionAiAnalyst';
import { TraderDetailModal } from '@/components/arena/TraderDetailModal';
import { CompetitionFilterModal, CompetitionFilterState } from '@/components/arena/CompetitionFilterModal';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  BrainCircuit,
  ChartNoAxesCombined,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Copy,
  Filter,
  Flame,
  LayoutDashboard,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Scale,
  Search,
  Shield,
  Swords,
  Target,
  Trash2,
  Trophy,
  Users,
  AlertTriangle,
  Zap
} from 'lucide-react';

export type CompetitionRouteSection =
  | 'overview'
  | 'leaderboard'
  | 'rules'
  | 'participants'
  | 'tradebook'
  | 'performance'
  | 'head-to-head'
  | 'mini-challenge'
  | 'competition-ai'
  | 'audit-log';

const VALID_SECTIONS: CompetitionRouteSection[] = [
  'overview',
  'leaderboard',
  'rules',
  'participants',
  'tradebook',
  'performance',
  'head-to-head',
  'mini-challenge',
  'competition-ai',
  'audit-log'
];

const FEATURE_NAV: {
  slug: CompetitionRouteSection;
  title: string;
  description: string;
  icon: React.ElementType;
  tone: CompetitionTone;
}[] = [
  {
    slug: 'overview',
    title: 'Competition Overview',
    description: 'Spotlights, capital summary & feature directory',
    icon: LayoutDashboard,
    tone: 'blue'
  },
  {
    slug: 'leaderboard',
    title: 'Leaderboard & Rankings',
    description: 'Real-time trader scorecards & podium race',
    icon: Trophy,
    tone: 'gold'
  },
  {
    slug: 'rules',
    title: 'Rules & Fair Play',
    description: 'Capital rules, drawdowns & compliance ledger',
    icon: Scale,
    tone: 'purple'
  },
  {
    slug: 'participants',
    title: 'Participants',
    description: 'Member directory & trader profile cards',
    icon: Users,
    tone: 'teal'
  },
  {
    slug: 'tradebook',
    title: 'Competition Tradebook',
    description: 'Verified trade executions & market history',
    icon: BookOpen,
    tone: 'blue'
  },
  {
    slug: 'performance',
    title: 'Performance Curve',
    description: '10 dedicated curve routes: equity, R, DD & ROI',
    icon: ChartNoAxesCombined,
    tone: 'green'
  },
  {
    slug: 'head-to-head',
    title: 'Head-to-Head Compare',
    description: 'Side-by-side analytical trader comparison',
    icon: Swords,
    tone: 'pink'
  },
  {
    slug: 'mini-challenge',
    title: 'Mini Challenge',
    description: 'Discipline contests, sprints & target duels',
    icon: Target,
    tone: 'orange'
  },
  {
    slug: 'competition-ai',
    title: 'Competition AI',
    description: 'Automated trade inspection & anomaly analyst',
    icon: BrainCircuit,
    tone: 'violet'
  },
  {
    slug: 'audit-log',
    title: 'Audit Log',
    description: 'Tamper-proof compliance & rule revision history',
    icon: ClipboardList,
    tone: 'grey'
  }
];

const RANK_OPTIONS = [
  { value: 'totalR', label: 'Total R' },
  { value: 'pnl', label: 'P&L' },
  { value: 'roi', label: 'ROI (%)' },
  { value: 'winRate', label: 'Win Rate (%)' },
  { value: 'tradeCount', label: 'Trade Count' },
  { value: 'avgR', label: 'Avg R' },
  { value: 'maxDrawdown', label: 'Lowest Drawdown' },
  { value: 'score', label: 'Composite Score' }
];

export default function CompetitionDetailPage() {
  const { competitionId, section, subView } = useParams<{
    competitionId: string;
    section?: string;
    subView?: string;
  }>();
  const navigate = useNavigate();
  const { arenas } = useArena();
  const { user } = useAuth();

  const contextArena = useMemo(
    () => arenas.find((a) => a.id === competitionId) || null,
    [arenas, competitionId]
  );

  const [arenaDoc, setArenaDoc] = useState<Arena | null>(contextArena);
  const [loadingArena, setLoadingArena] = useState(!contextArena);
  const [trades, setTrades] = useState<CompetitionTrade[]>([]);
  const [copiedInvite, setCopiedInvite] = useState(false);

  // Modals & local view controls
  const [isLogTradeOpen, setIsLogTradeOpen] = useState(false);
  const [isRulesModalOpen, setIsRulesModalOpen] = useState(false);
  const [isChallengeModalOpen, setIsChallengeModalOpen] = useState(false);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [compareInitialTraderId, setCompareInitialTraderId] = useState<string | undefined>(undefined);
  const [selectedTradeForDetail, setSelectedTradeForDetail] = useState<CompetitionTrade | null>(null);
  const [editingTrade, setEditingTrade] = useState<CompetitionTrade | null>(null);
  const [selectedMemberForDetail, setSelectedMemberForDetail] = useState<ArenaMember | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  // Leaderboard rank selector
  const [rankBy, setRankBy] = useState<string>('totalR');

  // Tradebook filters
  const [isFilterModalOpen, setIsFilterModalOpen] = useState(false);
  const [tradebookSearch, setTradebookSearch] = useState('');
  const [filterTraderId, setFilterTraderId] = useState('ALL');
  const [filterMarket, setFilterMarket] = useState('ALL');
  const [filterSession, setFilterSession] = useState('ALL');
  const [filterResult, setFilterResult] = useState('ALL');
  const [advancedFilters, setAdvancedFilters] = useState<CompetitionFilterState>({
    dateRange: 'ALL',
    market: 'ALL',
    strategy: 'ALL',
    session: 'ALL',
    direction: 'ALL',
    result: 'ALL',
    timeframe: 'ALL',
    riskTier: 'ALL',
    holdingDuration: 'ALL',
    traderId: 'ALL'
  });

  // Head-to-head inline state
  const [headAId, setHeadAId] = useState<string>('');
  const [headBId, setHeadBId] = useState<string>('');

  // Keep doc live from Firestore (survives hard refresh directly on sub-route)
  useEffect(() => {
    if (!competitionId) return;
    if (contextArena) setArenaDoc(contextArena);
    const ref = doc(db, 'arenas', competitionId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setArenaDoc({ ...(snap.data() as Arena), id: snap.id });
        } else {
          setArenaDoc(null);
        }
        setLoadingArena(false);
      },
      (err) => {
        console.error('Failed loading competition:', err);
        setLoadingArena(false);
      }
    );
    return () => unsub();
  }, [competitionId, contextArena]);

  // Real-time trades subscription
  useEffect(() => {
    if (!competitionId) return;
    const tradesRef = collection(db, 'arenas', competitionId, 'shared_trades');
    const q = query(tradesRef, orderBy('date', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CompetitionTrade[] = [];
        snap.forEach((d) => {
          list.push({ ...(d.data() as CompetitionTrade), id: d.id });
        });
        setTrades(list);
      },
      (err) => {
        console.error('Error loading competition trades:', err);
      }
    );
    return () => unsub();
  }, [competitionId]);

  const arena = arenaDoc;

  const activeSection: CompetitionRouteSection = VALID_SECTIONS.includes(section as CompetitionRouteSection)
    ? (section as CompetitionRouteSection)
    : subView
    ? 'performance'
    : 'overview';

  const rankedMembers = useMemo(() => {
    if (!arena) return [];
    const cap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
    const list = Object.values(arena.members || {}).filter((m) => m.status === 'accepted');
    return list.sort((a, b) => {
      const sA = a.stats || ({} as any);
      const sB = b.stats || ({} as any);
      switch (rankBy) {
        case 'pnl':
          return (sB.netPnl || 0) - (sA.netPnl || 0);
        case 'roi':
          return ((sB.netPnl || 0) / cap) - ((sA.netPnl || 0) / cap);
        case 'winRate':
          return (sB.winRate || 0) - (sA.winRate || 0);
        case 'tradeCount':
          return (sB.tradeCount || 0) - (sA.tradeCount || 0);
        case 'avgR':
          return (sB.avgR || 0) - (sA.avgR || 0);
        case 'maxDrawdown':
          return (sA.maxDrawdown || 0) - (sB.maxDrawdown || 0);
        case 'score':
          return (sB.score || 0) - (sA.score || 0);
        case 'totalR':
        default:
          return (sB.totalR || 0) - (sA.totalR || 0);
      }
    });
  }, [arena, rankBy]);

  useEffect(() => {
    if (rankedMembers.length > 0 && !headAId) {
      const mine = rankedMembers.find((m) => m.userId === user?.uid);
      setHeadAId(mine ? mine.userId : rankedMembers[0].userId);
    }
    if (rankedMembers.length > 1 && !headBId) {
      const other = rankedMembers.find((m) => m.userId !== (headAId || user?.uid));
      setHeadBId(other ? other.userId : rankedMembers[1].userId);
    }
  }, [rankedMembers, user?.uid, headAId, headBId]);

  const appliedFilterCount = useMemo(() => {
    let count = 0;
    if (advancedFilters.dateRange !== 'ALL') count++;
    if (advancedFilters.market !== 'ALL') count++;
    if (advancedFilters.session !== 'ALL') count++;
    if (advancedFilters.direction !== 'ALL') count++;
    if (advancedFilters.result !== 'ALL') count++;
    if (advancedFilters.traderId !== 'ALL') count++;
    return count;
  }, [advancedFilters]);

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      if (filterTraderId !== 'ALL' && t.userId !== filterTraderId) return false;
      if (filterMarket !== 'ALL' && t.market !== filterMarket) return false;
      if (filterSession !== 'ALL' && t.session !== filterSession) return false;
      if (filterResult !== 'ALL' && t.result !== filterResult) return false;
      if (advancedFilters.traderId !== 'ALL' && t.userId !== advancedFilters.traderId) return false;
      if (advancedFilters.market !== 'ALL' && t.market !== advancedFilters.market) return false;
      if (advancedFilters.session !== 'ALL' && t.session !== advancedFilters.session) return false;
      if (advancedFilters.direction !== 'ALL' && t.direction !== advancedFilters.direction) return false;
      if (advancedFilters.result !== 'ALL' && t.result !== advancedFilters.result) return false;
      if (tradebookSearch.trim()) {
        const q = tradebookSearch.toLowerCase();
        const match =
          t.userDisplayName?.toLowerCase().includes(q) ||
          t.market?.toLowerCase().includes(q) ||
          t.sharedNotes?.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [trades, filterTraderId, filterMarket, filterSession, filterResult, advancedFilters, tradebookSearch]);

  if (!competitionId) {
    return <Navigate to="/arena" replace />;
  }

  if (loadingArena) {
    return (
      <div className="max-w-7xl mx-auto py-16 text-center text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--accent)] mx-auto mb-3" />
        <p className="text-sm font-medium">Loading competition workspace...</p>
      </div>
    );
  }

  if (!arena) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          Competition Not Found
        </h2>
        <p className="text-xs text-slate-500">
          This competition may have been removed or you do not have access to view it.
        </p>
        <Button onClick={() => navigate('/arena')} variant="outline" className="gap-1.5 text-xs">
          <ArrowLeft className="w-4 h-4" />
          Back to Competition Arena
        </Button>
      </div>
    );
  }

  // Redirect bare /competitions/:id to /competitions/:id/overview cleanly
  if (!section && !subView) {
    return <Navigate to={`/competitions/${arena.id}/overview`} replace />;
  }

  const currency = arena.currency || 'USD';
  const baseCap = arena.originalStartingCapital || arena.startingCapital || arena.startingBalance || 5000;
  const isOwner = user?.uid === arena.ownerId;
  const isCompleted = arena.status === 'completed' || arena.state === 'ENDED' || (Boolean(arena.endDate) && arena.endDate < Date.now());
  const daysRemaining = Math.max(0, Math.ceil((arena.endDate - Date.now()) / 86400000));
  const userRankIndex = rankedMembers.findIndex((m) => m.userId === user?.uid);
  const userMember = userRankIndex >= 0 ? rankedMembers[userRankIndex] : null;
  const isUserDisqualified = Boolean(
    userMember?.isDisqualified || userMember?.complianceStatus === 'DISQUALIFIED'
  );

  const navigateToSection = (slug: CompetitionRouteSection) => {
    if (slug === 'performance') {
      navigate(`/competitions/${arena.id}/performance/equity`);
    } else {
      navigate(`/competitions/${arena.id}/${slug}`);
    }
  };

  const copyInviteCode = () => {
    navigator.clipboard.writeText(arena.code);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleEndCompetition = async () => {
    setActionError(null);
    try {
      await endCompetition(arena.id, user?.uid || '');
    } catch (err: any) {
      setActionError(err.message || 'Failed to conclude competition.');
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteCompetition(arena.id, user?.uid || '');
      setIsDeleteModalOpen(false);
      navigate('/arena');
    } catch (err: any) {
      setActionError(err.message || 'Failed to delete competition.');
    } finally {
      setIsDeleting(false);
    }
  };

  const getBadge = (slug: CompetitionRouteSection): string | undefined => {
    switch (slug) {
      case 'overview':
        return isCompleted ? 'ENDED' : 'LIVE';
      case 'leaderboard':
        return `${rankedMembers.length}`;
      case 'rules':
        return `${(arena.rules || []).length}`;
      case 'participants':
        return `${rankedMembers.length}`;
      case 'tradebook':
        return `${trades.length}`;
      case 'performance':
        return '10 Curves';
      case 'mini-challenge':
        return (arena.challenges || []).length > 0 ? `${(arena.challenges || []).length}` : undefined;
      case 'audit-log':
        return `${(arena.auditTrail || []).length}`;
      default:
        return undefined;
    }
  };

  const activeFeatureMeta = FEATURE_NAV.find((f) => f.slug === activeSection) || FEATURE_NAV[0];

  const traderA = rankedMembers.find((m) => m.userId === headAId) || rankedMembers[0];
  const traderB = rankedMembers.find((m) => m.userId === headBId) || rankedMembers[1];

  return (
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Compact Header with Back Arrow */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                activeSection === 'overview'
                  ? navigate('/arena')
                  : navigate(`/competitions/${arena.id}/overview`)
              }
              className="gap-1.5 text-xs shrink-0 h-9"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">
                {activeSection === 'overview' ? 'Arenas' : 'Overview'}
              </span>
            </Button>

            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                  {arena.name}
                </h1>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                  isCompleted
                    ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                    : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                }`}>
                  {isCompleted ? 'Completed' : 'Live Battle'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                  {activeFeatureMeta.title}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5 flex-wrap mt-0.5">
                <span>{rankedMembers.length} Traders</span>
                <span>•</span>
                <span>{isCompleted ? 'Ended' : `${daysRemaining} days left`}</span>
                <span>•</span>
                <span>{formatCurrencyWithSymbol(baseCap, currency, 0)} Capital</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copyInviteCode}
              title="Copy competition join code"
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 text-xs font-mono font-bold hover:border-[var(--accent-border)] cursor-pointer"
            >
              <span className="text-slate-400 font-sans text-[10px] uppercase">Code</span>
              <span>{arena.code}</span>
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />}
            </button>

            <Button variant="outline" size="sm" onClick={() => setIsRulesModalOpen(true)} className="text-xs h-9 gap-1.5">
              <Scale className="w-3.5 h-3.5" /> Rules
            </Button>

            {isOwner && !isCompleted && (
              <Button variant="outline" size="sm" onClick={handleEndCompetition} className="text-xs h-9">
                End Competition
              </Button>
            )}

            {isOwner && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsDeleteModalOpen(true)}
                className="text-xs h-9 text-rose-600 border-rose-200 dark:border-rose-900/50 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}

            {!isCompleted && (
              <Button
                size="sm"
                onClick={() => setIsLogTradeOpen(true)}
                disabled={isUserDisqualified}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs font-bold h-9 gap-1.5"
              >
                {isUserDisqualified ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{isUserDisqualified ? 'Locked' : 'Log Trade'}</span>
              </Button>
            )}
          </div>
        </div>

        {actionError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {actionError}
          </div>
        )}
      </div>

      {/* Main 2-Column Dedicated Workspace (Vertical Navigation — Zero Horizontal Scrolling Tabs) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Desktop Vertical Sidebar Navigation */}
        <aside className="hidden lg:block lg:col-span-4 xl:col-span-3 space-y-2">
          {FEATURE_NAV.map((feat) => (
            <CompetitionFeatureCard
              key={feat.slug}
              title={feat.title}
              description={feat.description}
              icon={feat.icon}
              tone={feat.tone}
              active={activeSection === feat.slug}
              badge={getBadge(feat.slug)}
              onClick={() => navigateToSection(feat.slug)}
            />
          ))}
        </aside>

        {/* Mobile Compact Feature Selector (Clean vertical select/button grid — no horizontal tabs) */}
        <div className="block lg:hidden col-span-1 space-y-2">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
            Competition Section
          </label>
          <select
            value={activeSection}
            onChange={(e) => navigateToSection(e.target.value as CompetitionRouteSection)}
            className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100"
          >
            {FEATURE_NAV.map((feat) => (
              <option key={feat.slug} value={feat.slug}>
                {feat.title}
              </option>
            ))}
          </select>
        </div>

        {/* Dedicated Route Content Panel */}
        <div className="lg:col-span-8 xl:col-span-9 min-w-0 space-y-5">
          {/* 1. OVERVIEW ROUTE */}
          {activeSection === 'overview' && (
            <div className="space-y-5">
              {/* Winner & Rule Violation Spotlights */}
              <WinnerSpotlightCard arena={arena} rankedMembers={rankedMembers} trades={trades} />
              <ViolationSpotlightCard arena={arena} members={rankedMembers} isHost={Boolean(isOwner)} />

              {/* Capital & Winning Rules Summary */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                  <div>
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      Competition Parameters & Capital Rules
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Calculated from original starting capital ({formatCurrencyWithSymbol(baseCap, currency, 0)})
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigateToSection('rules')}
                    className="text-xs"
                  >
                    Manage Rules →
                  </Button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Profit Target</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm mt-0.5 block">
                      {arena.profitTargetPercent ?? 5}% ({formatCurrencyWithSymbol(arena.profitTargetAmount ?? ((baseCap * (arena.profitTargetPercent ?? 5)) / 100), currency)})
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Max Drawdown</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm mt-0.5 block">
                      {arena.maxDrawdownPercent ?? 5}% ({formatCurrencyWithSymbol(arena.maxDrawdownAmount ?? ((baseCap * (arena.maxDrawdownPercent ?? 5)) / 100), currency)})
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Daily Drawdown</span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-sm mt-0.5 block">
                      {arena.dailyDrawdownEnabled === false
                        ? 'Disabled'
                        : `${arena.dailyDrawdownPercent ?? 2}% (${formatCurrencyWithSymbol(arena.dailyDrawdownAmount ?? ((baseCap * (arena.dailyDrawdownPercent ?? 2)) / 100), currency)})`}
                    </span>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Winning Criteria</span>
                    <span className="font-bold text-slate-900 dark:text-slate-100 text-xs mt-0.5 block truncate">
                      {arena.winningCriteria || 'Profit Target'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Vertical Feature Directory Cards linking directly to Dedicated Routes (NO inline expansion) */}
              <div className="space-y-3">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-400 px-1">
                  Competition Workspaces
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {FEATURE_NAV.filter((f) => f.slug !== 'overview').map((feat) => (
                    <CompetitionFeatureCard
                      key={feat.slug}
                      title={feat.title}
                      description={feat.description}
                      icon={feat.icon}
                      tone={feat.tone}
                      badge={getBadge(feat.slug)}
                      onClick={() => navigateToSection(feat.slug)}
                    />
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 2. LEADERBOARD ROUTE */}
          {activeSection === 'leaderboard' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Leaderboard & Rankings
                  </h2>
                  <p className="text-xs text-slate-500">
                    Requires minimum {arena.minTrades || 3} trades for podium qualification
                  </p>
                </div>
                <select
                  value={rankBy}
                  onChange={(e) => setRankBy(e.target.value)}
                  className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold"
                >
                  {RANK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>Rank by: {opt.label}</option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase font-semibold">
                      <th className="pb-3 pr-3">Rank</th>
                      <th className="pb-3 pr-4">Trader</th>
                      <th className="pb-3 pr-4 text-right">Return %</th>
                      <th className="pb-3 pr-4 text-right">Total R</th>
                      <th className="pb-3 pr-4 text-right">P&L</th>
                      <th className="pb-3 pr-4 text-right">Win Rate</th>
                      <th className="pb-3 pr-4 text-right">Trades</th>
                      <th className="pb-3 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {rankedMembers.map((m, idx) => {
                      const s = m.stats;
                      const pnl = s?.netPnl || 0;
                      const retPct = baseCap > 0 ? (pnl / baseCap) * 100 : 0;
                      return (
                        <tr
                          key={m.userId}
                          onClick={() => setSelectedMemberForDetail(m)}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
                        >
                          <td className="py-3.5 pr-3 font-bold">#{idx + 1}</td>
                          <td className="py-3.5 pr-4 font-bold text-slate-900 dark:text-slate-100">
                            {m.displayName || 'Trader'} {m.userId === user?.uid && '(You)'}
                          </td>
                          <td className={`py-3.5 pr-4 text-right font-mono font-bold ${retPct >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                            {retPct >= 0 ? `+${retPct.toFixed(2)}%` : `${retPct.toFixed(2)}%`}
                          </td>
                          <td className="py-3.5 pr-4 text-right font-bold">{s?.totalR || 0}R</td>
                          <td className="py-3.5 pr-4 text-right font-mono">{formatCurrencyWithSymbol(pnl, currency)}</td>
                          <td className="py-3.5 pr-4 text-right">{s?.winRate || 0}%</td>
                          <td className="py-3.5 pr-4 text-right">{s?.tradeCount || 0}</td>
                          <td className="py-3.5 text-right">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              m.isDisqualified
                                ? 'bg-rose-100 text-rose-700'
                                : (s?.tradeCount || 0) >= (arena.minTrades || 3)
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-700'
                            }`}>
                              {m.isDisqualified ? 'Disqualified' : (s?.tradeCount || 0) >= (arena.minTrades || 3) ? 'Qualified' : 'In Progress'}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {rankedMembers.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-400">
                          No participants registered yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 3. RULES ROUTE */}
          {activeSection === 'rules' && <CompetitionRulesView arena={arena} />}

          {/* 4. PARTICIPANTS ROUTE */}
          {activeSection === 'participants' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  Participants ({rankedMembers.length})
                </h2>
                <p className="text-xs text-slate-500">Select a trader card to inspect detailed competition analytics.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {rankedMembers.map((member, idx) => (
                  <div
                    key={member.userId}
                    onClick={() => setSelectedMemberForDetail(member)}
                    className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-[var(--accent-border)] cursor-pointer transition-all space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-sm text-slate-900 dark:text-slate-100">
                        {member.displayName || 'Trader'}
                      </div>
                      <span className="text-xs font-bold text-[var(--accent)]">Rank #{idx + 1}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs bg-slate-50 dark:bg-slate-800/40 p-2.5 rounded-xl">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Total R</span>
                        <strong>{member.stats?.totalR || 0}R</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Win Rate</span>
                        <strong>{member.stats?.winRate || 0}%</strong>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-400 block">Trades</span>
                        <strong>{member.stats?.tradeCount || 0}</strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. TRADEBOOK ROUTE */}
          {activeSection === 'tradebook' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Competition Tradebook
                  </h2>
                  <p className="text-xs text-slate-500">{filteredTrades.length} verified trades shown</p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setIsFilterModalOpen(true)} className="text-xs gap-1.5">
                  <Filter className="w-3.5 h-3.5" /> Filters {appliedFilterCount > 0 && `(${appliedFilterCount})`}
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-3 text-slate-400" />
                  <input
                    type="text"
                    value={tradebookSearch}
                    onChange={(e) => setTradebookSearch(e.target.value)}
                    placeholder="Search trader/market..."
                    className="w-full text-xs pl-8 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                  />
                </div>
                <select
                  value={filterTraderId}
                  onChange={(e) => setFilterTraderId(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ALL">All Traders</option>
                  {rankedMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>{m.displayName || 'Trader'}</option>
                  ))}
                </select>
                <select
                  value={filterMarket}
                  onChange={(e) => setFilterMarket(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ALL">All Markets</option>
                  {Array.from(new Set(trades.map((t) => t.market).filter(Boolean))).map((mk) => (
                    <option key={mk} value={mk}>{mk}</option>
                  ))}
                </select>
                <select
                  value={filterResult}
                  onChange={(e) => setFilterResult(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800"
                >
                  <option value="ALL">All Outcomes</option>
                  <option value="WIN">WIN</option>
                  <option value="LOSS">LOSS</option>
                  <option value="BREAK EVEN">BREAK EVEN</option>
                </select>
              </div>

              <div className="space-y-2.5">
                {filteredTrades.map((trade) => (
                  <div
                    key={trade.id}
                    onClick={() => setSelectedTradeForDetail(trade)}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[var(--accent-border)] flex flex-wrap items-center justify-between gap-3 cursor-pointer text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {trade.userDisplayName || 'Trader'} • {trade.market} ({trade.direction})
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {format(new Date(trade.date || trade.createdAt), 'MMM d, yyyy')} {trade.time || ''} • {trade.session || 'Session'}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`font-bold ${(trade.rMultiple || 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {(trade.rMultiple || 0) >= 0 ? `+${trade.rMultiple}R` : `${trade.rMultiple}R`}
                      </span>
                      {trade.pnl !== undefined && (
                        <span className="font-mono font-semibold">{formatCurrencyWithSymbol(trade.pnl, currency)}</span>
                      )}
                      {trade.hasViolation ? (
                        <span className="text-rose-600 font-bold flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" /> Breach
                        </span>
                      ) : (
                        <span className="text-emerald-600 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                        </span>
                      )}
                      {user && trade.userId === user.uid && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTrade(trade);
                          }}
                          className="px-2 py-1 rounded border border-[var(--accent-border)] text-[var(--accent)] font-semibold"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
                {filteredTrades.length === 0 && (
                  <div className="py-10 text-center text-xs text-slate-400">
                    No verified competition trades logged yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. PERFORMANCE CURVE ROUTE (+ 10 nested sub-views) */}
          {activeSection === 'performance' && (
            <CompetitionResponsiveCharts
              arena={arena}
              trades={trades}
              members={rankedMembers}
              activeSubView={(subView as PerformanceCurveSlug) || 'equity'}
              onSelectSubView={(slug) => navigate(`/competitions/${arena.id}/performance/${slug}`)}
            />
          )}

          {/* 7. HEAD-TO-HEAD ROUTE */}
          {activeSection === 'head-to-head' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Head-to-Head Comparison
                  </h2>
                  <p className="text-xs text-slate-500">Compare real participant performance directly side-by-side.</p>
                </div>
                <Button
                  size="sm"
                  onClick={() => setIsCompareModalOpen(true)}
                  className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs"
                >
                  Open Full Matrix
                </Button>
              </div>

              {rankedMembers.length < 2 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  At least 2 participants are required for head-to-head comparison.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <select
                      value={headAId}
                      onChange={(e) => setHeadAId(e.target.value)}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                    >
                      {rankedMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.displayName || 'Trader'}</option>
                      ))}
                    </select>
                    <select
                      value={headBId}
                      onChange={(e) => setHeadBId(e.target.value)}
                      className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-bold"
                    >
                      {rankedMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.displayName || 'Trader'}</option>
                      ))}
                    </select>
                  </div>

                  {traderA && traderB && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      {[traderA, traderB].map((t, idx) => (
                        <div key={`${t.userId}_${idx}`} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100">{t.displayName || 'Trader'}</div>
                          <div className="flex justify-between"><span>Total R:</span><strong>{t.stats?.totalR || 0}R</strong></div>
                          <div className="flex justify-between"><span>Net P&L:</span><strong>{formatCurrencyWithSymbol(t.stats?.netPnl || 0, currency)}</strong></div>
                          <div className="flex justify-between"><span>Win Rate:</span><strong>{t.stats?.winRate || 0}%</strong></div>
                          <div className="flex justify-between"><span>Max Drawdown:</span><strong>{formatCurrencyWithSymbol(t.stats?.maxDrawdown || 0, currency)}</strong></div>
                          <div className="flex justify-between"><span>Trades:</span><strong>{t.stats?.tradeCount || 0}</strong></div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 8. MINI CHALLENGE ROUTE */}
          {activeSection === 'mini-challenge' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Mini Challenges
                  </h2>
                  <p className="text-xs text-slate-500">Focused discipline & return sprints inside {arena.name}</p>
                </div>
                {!isCompleted && (
                  <Button
                    size="sm"
                    onClick={() => setIsChallengeModalOpen(true)}
                    className="bg-amber-600 hover:bg-amber-700 text-white text-xs gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" /> Launch Challenge
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(arena.challenges || []).map((ch) => (
                  <div key={ch.id} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-slate-900 dark:text-slate-100">{ch.title}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                        {ch.expiresAt && ch.expiresAt < Date.now() ? 'Ended' : 'Active'}
                      </span>
                    </div>
                    <p>Metric: <strong>{ch.metric}</strong> • Min Trades: <strong>{ch.minTrades}</strong></p>
                  </div>
                ))}
                {(!arena.challenges || arena.challenges.length === 0) && (
                  <div className="col-span-full py-10 text-center text-xs text-slate-400">
                    No mini-challenges created yet.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 9. COMPETITION AI ROUTE */}
          {activeSection === 'competition-ai' && (
            <CompetitionAiAnalyst
              arena={arena}
              trades={trades}
              currentUserId={user?.uid || ''}
              onFilterEvidence={(criteria) => {
                if (criteria.traderId) setFilterTraderId(criteria.traderId);
                if (criteria.market) setFilterMarket(criteria.market);
                if (criteria.session) setFilterSession(criteria.session);
                navigateToSection('tradebook');
              }}
            />
          )}

          {/* 10. AUDIT LOG ROUTE */}
          {activeSection === 'audit-log' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  Fair-Play Audit Log
                </h2>
                <p className="text-xs text-slate-500">Chronological trail of competition creation, rule edits, trades & compliance checks.</p>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {(arena.auditTrail || []).map((log) => (
                  <div key={log.id} className="py-3 flex items-start gap-3">
                    <Shield className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-slate-900 dark:text-slate-100">{log.action}</span>
                        <span className="text-[10px] text-slate-400">{format(new Date(log.timestamp), 'MMM d, yyyy HH:mm')}</span>
                      </div>
                      <p className="text-slate-600 dark:text-slate-400 mt-0.5 break-words">{log.details}</p>
                      <span className="text-[10px] text-slate-400">By {log.userName}</span>
                    </div>
                  </div>
                ))}
                {(!arena.auditTrail || arena.auditTrail.length === 0) && (
                  <div className="py-8 text-center text-slate-400">No audit trail events recorded yet.</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Supporting Modals */}
      <AddCompetitionTradeModal
        arena={arena}
        isOpen={isLogTradeOpen}
        onClose={() => setIsLogTradeOpen(false)}
        onTradeAdded={() => {}}
      />
      <CompetitionRulesModal
        arena={arena}
        isOpen={isRulesModalOpen}
        onClose={() => setIsRulesModalOpen(false)}
      />
      <MiniChallengeModal
        arena={arena}
        isOpen={isChallengeModalOpen}
        onClose={() => setIsChallengeModalOpen(false)}
        onChallengeCreated={() => {}}
      />
      <CompareTradersModal
        arena={arena}
        trades={trades}
        isOpen={isCompareModalOpen}
        onClose={() => {
          setIsCompareModalOpen(false);
          setCompareInitialTraderId(undefined);
        }}
        currentUserId={user?.uid || ''}
        initialTraderBId={compareInitialTraderId}
      />
      <TradeDetailModal
        trade={selectedTradeForDetail}
        arena={arena}
        isOpen={Boolean(selectedTradeForDetail)}
        onClose={() => setSelectedTradeForDetail(null)}
        onEditTrade={(t) => {
          setSelectedTradeForDetail(null);
          setEditingTrade(t);
        }}
      />
      {editingTrade && (
        <EditCompetitionTradeModal
          trade={editingTrade}
          arena={arena}
          isOpen={Boolean(editingTrade)}
          onClose={() => setEditingTrade(null)}
          onTradeUpdated={() => setEditingTrade(null)}
        />
      )}
      <TraderDetailModal
        member={selectedMemberForDetail}
        arena={arena}
        trades={trades}
        isOpen={Boolean(selectedMemberForDetail)}
        onClose={() => setSelectedMemberForDetail(null)}
        currentUserId={user?.uid || ''}
        onCompare={(traderId) => {
          setSelectedMemberForDetail(null);
          setCompareInitialTraderId(traderId);
          setIsCompareModalOpen(true);
        }}
      />
      <CompetitionFilterModal
        isOpen={isFilterModalOpen}
        onClose={() => setIsFilterModalOpen(false)}
        filters={advancedFilters}
        onApply={(newFilters) => {
          setAdvancedFilters(newFilters);
          setIsFilterModalOpen(false);
        }}
        onReset={() => {
          setAdvancedFilters({
            dateRange: 'ALL',
            market: 'ALL',
            strategy: 'ALL',
            session: 'ALL',
            direction: 'ALL',
            result: 'ALL',
            timeframe: 'ALL',
            riskTier: 'ALL',
            holdingDuration: 'ALL',
            traderId: 'ALL'
          });
          setIsFilterModalOpen(false);
        }}
        availableTraders={rankedMembers.map((m) => ({ id: m.userId, name: m.displayName || 'Trader' }))}
        availableMarkets={arena.allowedMarkets || []}
      />

      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/40 p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">Delete Competition</h3>
            <p className="text-xs text-slate-500">
              Permanently remove <strong>{arena.name}</strong> and its tradebook? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setIsDeleteModalOpen(false)} disabled={isDeleting}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleConfirmDelete}
                disabled={isDeleting}
                className="bg-rose-600 hover:bg-rose-700 text-white"
              >
                {isDeleting ? 'Deleting...' : 'Delete Competition'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
