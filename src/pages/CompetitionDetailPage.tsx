import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, Navigate } from 'react-router-dom';
import { useArena } from '@/contexts/ArenaContext';
import { useAuth } from '@/contexts/AuthContext';
import { Arena, ArenaMember, CompetitionTrade, PrizeFulfillmentStatus, PrizePoolConfig, VerifiedWinnerEvent } from '@/types';
import { db } from '@/lib/firebase';
import { collection, doc, onSnapshot, orderBy, query } from 'firebase/firestore';
import {
  deleteCompetition,
  deleteExecutedCompetitionTrade,
  endCompetition,
  finalizeExpiredCompetitionIfNeeded,
  joinCompetition,
  reconcileCompetitionAggregatesIfNeeded,
  removeCompetitionParticipant,
  disqualifyCompetitionParticipant,
  updateCompetitionPoster,
  updateCompetitionPrizePool,
  updateCompetitionVisibility,
  updatePrizeFulfillmentStatus
} from '@/lib/arenaService';
import { resolveCompetitionImageAccess } from '@/lib/competitionImageStorage';
import { canViewCompetition, resolveCompetitionVisibility } from '@/lib/arenaVisibility';
import {
  hasSeenWinnerCelebration,
  markWinnerCelebrationSeen
} from '@/lib/competitionNotificationService';
import {
  evaluateParticipantEligibility,
  resolveMinimumTradingDaysRule
} from '@/lib/minimumTradingDays';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import { format } from 'date-fns';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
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
import { CompareTradersModal } from '@/components/arena/CompareTradersModal';
import { TradeDetailModal } from '@/components/arena/TradeDetailModal';
import { EditCompetitionTradeModal } from '@/components/arena/EditCompetitionTradeModal';
import { TraderDetailModal } from '@/components/arena/TraderDetailModal';
import { CompetitionFilterModal, CompetitionFilterState } from '@/components/arena/CompetitionFilterModal';
import { PrizePoolCard } from '@/components/arena/PrizePoolCard';
import { EditPrizePoolModal } from '@/components/arena/EditPrizePoolModal';
import { MinimumTradingDaysPanel } from '@/components/arena/MinimumTradingDaysPanel';
import { WinnerCelebrationModal } from '@/components/arena/WinnerCelebrationModal';
import { CompetitionOverviewTabs } from '@/components/arena/CompetitionOverviewTabs';
import {
  CompetitionLeaderboardView,
  computeOfficialLeaderboardRanks
} from '@/components/arena/CompetitionLeaderboardView';
import {
  CompetitionImageUploader,
  type UploadedCompetitionImageValue
} from '@/components/arena/CompetitionImageUploader';
import { CompetitionGlassShell } from '@/components/arena/CompetitionGlassPrimitives';
import { CompetitionFloatingBottomNav } from '@/components/arena/CompetitionFloatingBottomNav';
import {
  ArrowLeft,
  Ban,
  BookOpen,
  ChartNoAxesCombined,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Filter,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Lock,
  MoreVertical,
  Pencil,
  Plus,
  Scale,
  Search,
  ShieldAlert,
  Swords,
  Trash2,
  Trophy,
  Users,
  UserX,
  AlertTriangle,
  X
} from 'lucide-react';

export type CompetitionRouteSection =
  | 'overview'
  | 'leaderboard'
  | 'rules'
  | 'participants'
  | 'tradebook'
  | 'performance'
  | 'head-to-head';

const VALID_SECTIONS: CompetitionRouteSection[] = [
  'overview',
  'leaderboard',
  'rules',
  'participants',
  'tradebook',
  'performance',
  'head-to-head'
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
    description: 'Official scorecards, podium race & prize pool',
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
  }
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
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [compareInitialTraderId, setCompareInitialTraderId] = useState<string | undefined>(undefined);
  const [selectedTradeForDetail, setSelectedTradeForDetail] = useState<CompetitionTrade | null>(null);
  const [editingTrade, setEditingTrade] = useState<CompetitionTrade | null>(null);
  const [selectedMemberForDetail, setSelectedMemberForDetail] = useState<ArenaMember | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isEndConfirmOpen, setIsEndConfirmOpen] = useState(false);
  const [isEndingCompetition, setIsEndingCompetition] = useState(false);
  const [isEditPrizePoolOpen, setIsEditPrizePoolOpen] = useState(false);
  const [isEditPosterOpen, setIsEditPosterOpen] = useState(false);
  const [posterUploadValue, setPosterUploadValue] = useState<UploadedCompetitionImageValue | null>(null);
  const [isPosterUploading, setIsPosterUploading] = useState(false);
  const [savingPoster, setSavingPoster] = useState(false);
  const [posterModalError, setPosterModalError] = useState<string | null>(null);
  const [resolvedPosterUrl, setResolvedPosterUrl] = useState<string | null>(null);
  const [isDisqualificationModalOpen, setIsDisqualificationModalOpen] = useState(false);
  const [removingMember, setRemovingMember] = useState<ArenaMember | null>(null);
  const [disqualifyingMember, setDisqualifyingMember] = useState<ArenaMember | null>(null);
  const [isMutatingMember, setIsMutatingMember] = useState(false);
  const [tradesLoaded, setTradesLoaded] = useState(false);
  const reconciledAggregatesRef = useRef<Record<string, boolean>>({});
  const [deletingTradeTarget, setDeletingTradeTarget] = useState<CompetitionTrade | null>(null);
  const [isDeletingTrade, setIsDeletingTrade] = useState(false);
  const [openTradeMenuId, setOpenTradeMenuId] = useState<string | null>(null);
  const finalizedExpiredRef = useRef<Record<string, boolean>>({});
  const [celebrationWinnerEvent, setCelebrationWinnerEvent] = useState<VerifiedWinnerEvent | null>(null);
  const [isWinnerModalOpen, setIsWinnerModalOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [joiningRestricted, setJoiningRestricted] = useState(false);
  const [joinRestrictedError, setJoinRestrictedError] = useState<string | null>(null);
  const [pendingVisibility, setPendingVisibility] = useState<'public' | 'private' | null>(null);
  const [updatingVisibility, setUpdatingVisibility] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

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
    setAccessDenied(false);
    setPosterFailed(false);
    if (contextArena) setArenaDoc(contextArena);
    const ref = doc(db, 'arenas', competitionId);
    const unsub = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) {
          setArenaDoc({ ...(snap.data() as Arena), id: snap.id });
          setAccessDenied(false);
        } else {
          setArenaDoc(null);
        }
        setLoadingArena(false);
      },
      (err: any) => {
        if (err?.code === 'permission-denied') {
          setAccessDenied(true);
          setArenaDoc(null);
        }
        console.error('Failed loading competition:', err);
        setLoadingArena(false);
      }
    );
    return () => unsub();
  }, [competitionId, contextArena]);

  // Real-time trades subscription
  useEffect(() => {
    if (!competitionId) return;
    setTradesLoaded(false);
    const tradesRef = collection(db, 'arenas', competitionId, 'shared_trades');
    const q = query(tradesRef, orderBy('date', 'desc'));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: CompetitionTrade[] = [];
        snap.forEach((d) => {
          const data = d.data() as CompetitionTrade & Record<string, any>;
          if (
            data.isDeleted === true ||
            (data.deletedAt !== undefined && data.deletedAt !== null && data.deletedAt !== false) ||
            String(data.status || '').toLowerCase() === 'deleted'
          ) {
            return;
          }
          const tCompId = data.competitionId || data.arenaId;
          if (tCompId && tCompId !== competitionId) {
            return;
          }
          list.push({ ...data, id: d.id });
        });
        setTrades(list);
        setTradesLoaded(true);
      },
      (err) => {
        console.error('Error loading competition trades:', err);
        setTradesLoaded(true);
      }
    );
    return () => unsub();
  }, [competitionId]);

  // One-time ref-guarded self-healing aggregate reconciliation from live eligible shared_trades
  useEffect(() => {
    if (!arenaDoc?.id || !user?.uid || !tradesLoaded) return;
    if (reconciledAggregatesRef.current[arenaDoc.id]) return;

    reconciledAggregatesRef.current[arenaDoc.id] = true;
    reconcileCompetitionAggregatesIfNeeded(arenaDoc, trades, user.uid).catch(() => {
      delete reconciledAggregatesRef.current[arenaDoc.id];
    });
  }, [arenaDoc?.id, tradesLoaded, user?.uid, trades.length]);

  // Automatically finalize expired competitions (e.g. Highest Return at Competition End) once endDate passes
  useEffect(() => {
    if (!arenaDoc || !arenaDoc.id || !arenaDoc.endDate) return;
    if (arenaDoc.endDate > Date.now()) return;
    if (arenaDoc.winnerEvent && arenaDoc.state === 'ENDED') return;
    if (arenaDoc.state === 'ARCHIVED' || arenaDoc.state === 'CANCELLED') return;
    if (finalizedExpiredRef.current[arenaDoc.id]) return;

    finalizedExpiredRef.current[arenaDoc.id] = true;
    finalizeExpiredCompetitionIfNeeded(arenaDoc, trades).catch(() => {
      delete finalizedExpiredRef.current[arenaDoc.id];
    });
  }, [arenaDoc?.id, arenaDoc?.endDate, arenaDoc?.state, arenaDoc?.winnerEvent?.eventId, trades.length]);

  // Verified Final Winner Celebration popup — triggers ONLY once per verified winnerEventId per user
  useEffect(() => {
    const winnerEvent = arenaDoc?.winnerEvent;
    if (!winnerEvent || !winnerEvent.eventId || !user?.uid) return;
    let cancelled = false;

    hasSeenWinnerCelebration(user.uid, winnerEvent.eventId).then((seen) => {
      if (!cancelled && !seen) {
        setCelebrationWinnerEvent(winnerEvent);
        setIsWinnerModalOpen(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [arenaDoc?.winnerEvent?.eventId, user?.uid]);

  // Resolve authorized poster URL cleanly for both public and private competitions
  useEffect(() => {
    if (!arenaDoc?.id) {
      setResolvedPosterUrl(null);
      return;
    }
    let cancelled = false;
    resolveCompetitionImageAccess(
      arenaDoc.id,
      arenaDoc.posterStoragePath,
      arenaDoc.posterUrl
    )
      .then((url) => {
        if (!cancelled) {
          setResolvedPosterUrl(url);
          setPosterFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedPosterUrl(
            arenaDoc.posterUrl && !arenaDoc.posterUrl.startsWith('blob:') ? arenaDoc.posterUrl : null
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [arenaDoc?.id, arenaDoc?.posterStoragePath, arenaDoc?.posterUrl]);

  // Auto-open disqualification / breach modal once per breach event in this session
  useEffect(() => {
    if (!arenaDoc?.id || !user?.uid) return;
    const member = arenaDoc.members?.[user.uid];
    const isDq = Boolean(member?.isDisqualified || member?.complianceStatus === 'DISQUALIFIED');
    if (!isDq) {
      setIsDisqualificationModalOpen(false);
      return;
    }
    const breachKey =
      member?.breachEventId ||
      `${member?.disqualifiedRuleType || 'dq'}_${member?.disqualifiedAt || 0}`;
    const storageKey = `tv_dq_seen_${arenaDoc.id}_${user.uid}_${breachKey}`;
    try {
      if (sessionStorage.getItem(storageKey) !== '1') {
        setIsDisqualificationModalOpen(true);
      }
    } catch {
      setIsDisqualificationModalOpen(true);
    }
  }, [
    arenaDoc?.id,
    user?.uid,
    arenaDoc?.members,
  ]);

  const arena = arenaDoc;

  const activeSection: CompetitionRouteSection = VALID_SECTIONS.includes(section as CompetitionRouteSection)
    ? (section as CompetitionRouteSection)
    : subView
    ? 'performance'
    : 'overview';

  const officialEntries = useMemo(() => {
    if (!arena) return [];
    return computeOfficialLeaderboardRanks(arena, Object.values(arena.members || {}), trades);
  }, [arena, trades]);

  const rankedMembers = useMemo(
    () => officialEntries.map((e) => e.member),
    [officialEntries]
  );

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
      <CompetitionGlassShell>
        <div className="max-w-7xl mx-auto py-16 text-center text-slate-500 dark:text-slate-400">
          <Loader2 className="w-8 h-8 animate-spin text-[var(--accent)] mx-auto mb-3" />
          <p className="text-sm font-medium">Loading competition workspace...</p>
        </div>
      </CompetitionGlassShell>
    );
  }

  const handleRestrictedJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joiningRestricted || !user?.uid || !joinCodeInput.trim()) return;
    setJoiningRestricted(true);
    setJoinRestrictedError(null);
    try {
      const joined = await joinCompetition(
        user.uid,
        joinCodeInput.trim(),
        {
          profile: true,
          performance: true,
          tradeDetails: true,
          research: true,
          psychology: true,
          screenshots: true,
        },
        {
          fullName: user.displayName || 'Trader',
          avatarUrl: user.photoURL || undefined,
        }
      );
      setArenaDoc(joined);
      setAccessDenied(false);
      setJoinCodeInput('');
      if (joined.id !== competitionId) {
        navigate(`/competitions/${joined.id}/overview`);
      }
    } catch (err: any) {
      if (err?.diagnostics) {
        console.warn('[CompetitionRestrictedJoinError]', err.diagnostics);
      }
      setJoinRestrictedError(err?.message || 'Unable to join with that invitation code.');
    } finally {
      setJoiningRestricted(false);
    }
  };

  if (!arena || accessDenied || !canViewCompetition(arena, user?.uid)) {
    return (
      <CompetitionGlassShell>
        <div className="max-w-lg mx-auto py-12 px-4">
          <div className="competition-glass-card p-6 sm:p-8 text-center space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-500 flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                Private Competition or Unavailable
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                This competition is private to the creator and authorized joined participants, or it may have been removed. Enter an invitation code to join.
              </p>
            </div>

            <form onSubmit={handleRestrictedJoin} className="space-y-3 text-left">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  placeholder="Enter 4-digit invite code"
                  maxLength={12}
                  className="flex-1 h-10 px-3 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-sm font-mono font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
                <Button
                  type="submit"
                  disabled={joiningRestricted || !joinCodeInput.trim()}
                  className="h-10 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold text-xs px-4"
                >
                  {joiningRestricted ? 'Joining...' : 'Join'}
                </Button>
              </div>
              {joinRestrictedError && (
                <p className="text-xs text-rose-600 dark:text-rose-400">
                  {joinRestrictedError}
                </p>
              )}
            </form>

            <Button onClick={() => navigate('/arena')} variant="outline" className="gap-1.5 text-xs">
              <ArrowLeft className="w-4 h-4" />
              Back to Competition Arena
            </Button>
          </div>
        </div>
      </CompetitionGlassShell>
    );
  }

  // Redirect bare /competitions/:id or removed legacy sub-routes cleanly to /competitions/:id/overview
  if (
    (!section && !subView) ||
    section === 'mini-challenge' ||
    section === 'competition-ai' ||
    section === 'audit-log'
  ) {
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
  const userEligibility = userMember ? evaluateParticipantEligibility(arena, userMember, trades) : null;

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

  const minDaysRule = resolveMinimumTradingDaysRule(arena);
  const isJoinedParticipant = Boolean(
    user?.uid &&
      (arena.ownerId === user.uid ||
        arena.members?.[user.uid]?.status === 'accepted' ||
        (arena.memberIds || []).includes(user.uid))
  );

  const handleConfirmDeleteExecutedTrade = async () => {
    if (!user?.uid || !deletingTradeTarget || isDeletingTrade) return;
    setIsDeletingTrade(true);
    setActionError(null);
    try {
      await deleteExecutedCompetitionTrade(arena.id, deletingTradeTarget.id);
      setDeletingTradeTarget(null);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to delete executed trade.');
      throw err;
    } finally {
      setIsDeletingTrade(false);
    }
  };

  const handleEndCompetition = async () => {
    setActionError(null);
    setIsEndingCompetition(true);
    try {
      await endCompetition(arena.id, user?.uid || '');
      setIsEndConfirmOpen(false);
    } catch (err: any) {
      setActionError(err.message || 'Failed to conclude competition.');
      throw err;
    } finally {
      setIsEndingCompetition(false);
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
      throw err;
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSavePrizePool = async (prizePool: PrizePoolConfig) => {
    if (!user) return;
    await updateCompetitionPrizePool(arena.id, user.uid, prizePool, {
      displayName: user.displayName || 'Host'
    });
  };

  const handleUpdatePrizeFulfillment = async (status: PrizeFulfillmentStatus) => {
    if (!user) return;
    await updatePrizeFulfillmentStatus(arena.id, user.uid, status, {
      displayName: user.displayName || 'Host'
    });
  };

  const handleConfirmRemoveParticipant = async () => {
    if (!user || !removingMember) return;
    setIsMutatingMember(true);
    setActionError(null);
    try {
      await removeCompetitionParticipant(
        arena.id,
        removingMember.userId,
        user.uid,
        user.displayName || 'Host'
      );
      setRemovingMember(null);
    } catch (err: any) {
      setActionError(err.message || 'Failed to remove participant.');
      throw err;
    } finally {
      setIsMutatingMember(false);
    }
  };

  const handleConfirmDisqualifyParticipant = async () => {
    if (!user || !disqualifyingMember) return;
    setIsMutatingMember(true);
    setActionError(null);
    try {
      await disqualifyCompetitionParticipant(
        arena.id,
        disqualifyingMember.userId,
        user.uid,
        user.displayName || 'Host',
        'Host governance disqualification'
      );
      setDisqualifyingMember(null);
    } catch (err: any) {
      setActionError(err.message || 'Failed to disqualify participant.');
      throw err;
    } finally {
      setIsMutatingMember(false);
    }
  };

  const handleDismissWinnerModal = () => {
    setIsWinnerModalOpen(false);
    if (user?.uid && celebrationWinnerEvent?.eventId && arena?.id) {
      markWinnerCelebrationSeen(user.uid, celebrationWinnerEvent.eventId, arena.id).catch(() => {});
    }
  };

  const handleConfirmVisibilityChange = async () => {
    if (!user?.uid || !pendingVisibility) return;
    setUpdatingVisibility(true);
    setActionError(null);
    try {
      await updateCompetitionVisibility(arena.id, user.uid, pendingVisibility, {
        displayName: user.displayName || 'Host',
      });
      setArenaDoc((prev) => (prev ? { ...prev, visibility: pendingVisibility } : prev));
      setPendingVisibility(null);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update competition visibility.');
    } finally {
      setUpdatingVisibility(false);
    }
  };

  const handleJoinPublicArena = async () => {
    if (!user?.uid || joiningRestricted) return;
    setJoiningRestricted(true);
    setActionError(null);
    try {
      const joined = await joinCompetition(
        user.uid,
        arena.code,
        {
          profile: true,
          performance: true,
          tradeDetails: true,
          research: true,
          psychology: true,
          screenshots: true,
        },
        {
          fullName: user.displayName || 'Trader',
          avatarUrl: user.photoURL || undefined,
        }
      );
      setArenaDoc(joined);
    } catch (err: any) {
      setActionError(err?.message || 'Unable to join competition.');
    } finally {
      setJoiningRestricted(false);
    }
  };

  const handleDismissDisqualificationModal = () => {
    setIsDisqualificationModalOpen(false);
    if (arena?.id && user?.uid && userMember) {
      const breachKey =
        userMember.breachEventId ||
        `${userMember.disqualifiedRuleType || 'dq'}_${userMember.disqualifiedAt || 0}`;
      try {
        sessionStorage.setItem(`tv_dq_seen_${arena.id}_${user.uid}_${breachKey}`, '1');
      } catch {
        // ignore storage restrictions
      }
    }
  };

  const handleOpenEditPoster = () => {
    setPosterModalError(null);
    setPosterUploadValue(
      resolvedPosterUrl || arena.posterUrl
        ? {
            url: resolvedPosterUrl || arena.posterUrl || '',
            storagePath: arena.posterStoragePath,
            meta: arena.posterMeta,
          }
        : null
    );
    setIsEditPosterOpen(true);
  };

  const handleSavePoster = async () => {
    if (!user?.uid || isPosterUploading || savingPoster) return;
    setSavingPoster(true);
    setPosterModalError(null);
    try {
      await updateCompetitionPoster(
        arena.id,
        user.uid,
        posterUploadValue
          ? {
              posterUrl: posterUploadValue.url,
              posterStoragePath: posterUploadValue.storagePath,
              posterMeta: posterUploadValue.meta,
            }
          : null,
        { displayName: user.displayName || 'Host' }
      );
      setIsEditPosterOpen(false);
    } catch (err: any) {
      setPosterModalError(err?.message || 'Unable to update competition poster.');
    } finally {
      setSavingPoster(false);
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
      default:
        return undefined;
    }
  };

  const activeFeatureMeta = FEATURE_NAV.find((f) => f.slug === activeSection) || FEATURE_NAV[0];

  const traderA = rankedMembers.find((m) => m.userId === headAId) || rankedMembers[0];
  const traderB = rankedMembers.find((m) => m.userId === headBId) || rankedMembers[1];

  const visibility = resolveCompetitionVisibility(arena);

  const isAnyModalOpen = Boolean(
    isLogTradeOpen ||
      isRulesModalOpen ||
      isCompareModalOpen ||
      selectedTradeForDetail ||
      editingTrade ||
      selectedMemberForDetail ||
      isFilterModalOpen ||
      isEditPrizePoolOpen ||
      isEditPosterOpen ||
      (isDisqualificationModalOpen && userMember && isUserDisqualified) ||
      isWinnerModalOpen ||
      isEndConfirmOpen ||
      isDeleteModalOpen ||
      removingMember ||
      disqualifyingMember ||
      pendingVisibility ||
      deletingTradeTarget
  );

  return (
    <CompetitionGlassShell withDockClearance>
    <div className="max-w-7xl mx-auto space-y-5">
      {/* Compact Header with Optional Poster & Back Arrow */}
      <div className="competition-glass-card relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-32"
          style={{
            background:
              'radial-gradient(ellipse 85% 90% at 50% -20%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 78%)',
          }}
        />
        {resolvedPosterUrl && !resolvedPosterUrl.startsWith('blob:') && !posterFailed && (
          <div className="relative z-10 h-36 sm:h-48 w-full bg-slate-950/60 overflow-hidden border-b border-[var(--comp-glass-border-subtle)]">
            <img
              src={resolvedPosterUrl}
              alt={arena.name}
              onError={() => setPosterFailed(true)}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-slate-950/20" />
            {isOwner && (
              <button
                type="button"
                onClick={handleOpenEditPoster}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 text-white border border-white/20 text-xs font-semibold backdrop-blur-md cursor-pointer transition-colors"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Edit Poster</span>
              </button>
            )}
          </div>
        )}

        <div className="relative z-10 p-4 sm:p-5 space-y-3">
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
              className="gap-1.5 text-xs shrink-0 h-9 border-[var(--comp-glass-border)] bg-[var(--comp-glass-elevated)] backdrop-blur-md"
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
                    ? 'bg-slate-500/15 text-slate-600 dark:text-slate-400 border border-slate-400/25'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                }`}>
                  {isCompleted ? 'Completed' : 'Live Battle'}
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--comp-glass-elevated)] border border-[var(--comp-glass-border-subtle)] text-slate-700 dark:text-slate-300">
                  {visibility === 'public' ? <Globe className="w-3 h-3 text-[var(--accent)]" /> : <Lock className="w-3 h-3 text-amber-500" />}
                  {visibility === 'public' ? 'Public' : 'Private'}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                  {activeFeatureMeta.title}
                </span>
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2.5 flex-wrap mt-0.5">
                <span>{rankedMembers.length} Traders</span>
                <span>·</span>
                <span>{isCompleted ? 'Ended' : `${daysRemaining} days left`}</span>
                <span>·</span>
                <span>{formatCurrencyWithSymbol(baseCap, currency, 0)} Capital</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={copyInviteCode}
              title="Copy competition join code"
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] backdrop-blur-md text-xs font-mono font-bold hover:border-[var(--accent-border)] cursor-pointer transition-colors"
            >
              <span className="text-slate-400 font-sans text-[10px] uppercase">Code</span>
              <span>{arena.code}</span>
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-[var(--accent)]" />}
            </button>

            {isOwner && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenEditPoster}
                  className="text-xs h-9 gap-1.5 border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)]"
                  title="Upload or change competition poster"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>{resolvedPosterUrl ? 'Edit Poster' : 'Add Poster'}</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPendingVisibility(visibility === 'public' ? 'private' : 'public')}
                  className="text-xs h-9 gap-1.5 border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)]"
                  title="Change competition visibility"
                >
                  {visibility === 'public' ? <Globe className="w-3.5 h-3.5 text-[var(--accent)]" /> : <Lock className="w-3.5 h-3.5 text-amber-500" />}
                  <span>Make {visibility === 'public' ? 'Private' : 'Public'}</span>
                </Button>
              </>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsRulesModalOpen(true)}
              className="text-xs h-9 gap-1.5 border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)]"
            >
              <Scale className="w-3.5 h-3.5" /> Rules
            </Button>

            {isOwner && !isCompleted && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEndConfirmOpen(true)}
                className="text-xs h-9 border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)]"
              >
                End Competition
              </Button>
            )}

            {isOwner && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsDeleteModalOpen(true)}
                className="text-xs h-9 text-rose-600 border-rose-200/80 dark:border-rose-900/50 bg-[var(--comp-glass-elevated)] hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            )}

            {!isCompleted && !isJoinedParticipant && visibility === 'public' && (
              <Button
                size="sm"
                onClick={handleJoinPublicArena}
                disabled={joiningRestricted}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs font-bold h-9 gap-1.5 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{joiningRestricted ? 'Joining...' : 'Join Competition'}</span>
              </Button>
            )}

            {!isCompleted && isJoinedParticipant && (
              <Button
                size="sm"
                onClick={() => setIsLogTradeOpen(true)}
                disabled={isUserDisqualified}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs font-bold h-9 gap-1.5 shadow-sm"
              >
                {isUserDisqualified ? <Lock className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{isUserDisqualified ? 'Locked' : 'Add Trade'}</span>
              </Button>
            )}
          </div>
        </div>

        {actionError && (
          <div className="p-3 rounded-xl bg-rose-50/90 dark:bg-rose-950/45 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
            {actionError}
          </div>
        )}
        </div>
      </div>

      {/* Main 2-Column Dedicated Workspace (Desktop Vertical Sidebar; Mobile/Tablet uses Floating Glass Dock) */}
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

        {/* Dedicated Route Content Panel */}
        <div className="lg:col-span-8 xl:col-span-9 min-w-0 space-y-5">
          {/* 1. OVERVIEW ROUTE */}
          {activeSection === 'overview' && (
            <div className="space-y-5">
              {/* Prize Pool Banner + Verified Winner / Leader Spotlight */}
              <PrizePoolCard
                variant="banner"
                arena={arena}
                isHost={Boolean(isOwner)}
                onEdit={() => setIsEditPrizePoolOpen(true)}
                onUpdateFulfillment={handleUpdatePrizeFulfillment}
              />

              <WinnerSpotlightCard
                arena={arena}
                rankedMembers={rankedMembers}
                trades={trades}
              />

              {/* Profit Target Achieved — Eligibility Pending Banner */}
              {userEligibility &&
                userEligibility.hasHitProfitTarget &&
                !userEligibility.isEligibleForWin &&
                !isUserDisqualified && (
                  <div className="rounded-2xl border border-amber-300/60 dark:border-amber-500/40 bg-amber-50/90 dark:bg-amber-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-3">
                      <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div>
                        <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                          Profit Target Achieved — Eligibility Pending
                        </h3>
                        <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                          You have reached the profit target, but winner qualification remains pending until all mandatory rules are completed
                          {userEligibility.tradingDays.isEnabled && !userEligibility.tradingDays.isMet
                            ? ` (${userEligibility.tradingDays.remainingTradingDays} more trading day${userEligibility.tradingDays.remainingTradingDays === 1 ? '' : 's'} needed)`
                            : ''}
                          {!userEligibility.meetsMinTrades
                            ? ` (${Math.max(0, (arena.minTrades ?? 3) - userEligibility.tradeCount)} more trade${(arena.minTrades ?? 3) - userEligibility.tradeCount === 1 ? '' : 's'} needed)`
                            : ''}.
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => navigateToSection('leaderboard')}
                      className="text-xs border-amber-400/60 text-amber-900 dark:text-amber-200 shrink-0"
                    >
                      View Standings
                    </Button>
                  </div>
                )}

              {/* Disqualified Participant Alert Strip */}
              {isUserDisqualified && userMember && (
                <div className="rounded-2xl border border-rose-300/70 dark:border-rose-500/45 bg-rose-50 dark:bg-rose-950/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <h3 className="text-sm font-bold text-rose-900 dark:text-rose-200">
                        {userMember.disqualifiedRuleType === 'MAX_DAILY_LOSS' ||
                        userMember.resultStatus === 'daily_loss_breached'
                          ? 'YOU ARE OUT OF THIS COMPETITION — Daily Loss Limit Breached'
                          : 'MAXIMUM LOSS LIMIT REACHED — Account Disqualified'}
                      </h3>
                      <p className="text-xs text-rose-800 dark:text-rose-300/90 mt-0.5">
                        {userMember.disqualificationReason ||
                          'Your competition trading access has been locked due to a risk limit breach.'}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setIsDisqualificationModalOpen(true)}
                    className="text-xs border-rose-400/60 text-rose-800 dark:text-rose-200 shrink-0"
                  >
                    View Breach Details
                  </Button>
                </div>
              )}

              {/* Four-Tab Redesigned Competition Overview Analytics Workspace */}
              <CompetitionOverviewTabs
                arena={arena}
                trades={trades}
                members={rankedMembers}
                currentUserId={user?.uid}
                isHost={Boolean(isOwner)}
                onViewTrade={(t) => setSelectedTradeForDetail(t)}
                onEditTrade={(t) => setEditingTrade(t)}
                onDeleteTrade={(t) => setDeletingTradeTarget(t)}
              />

              <ViolationSpotlightCard
                arena={arena}
                members={rankedMembers}
                isHost={Boolean(isOwner)}
              />

              <MinimumTradingDaysPanel
                arena={arena}
                trades={trades}
                members={rankedMembers}
                currentUserId={user?.uid}
                isHost={Boolean(isOwner)}
              />

              {/* Capital & Winning Rules Summary */}
              <div className="competition-glass-card p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--comp-glass-border-subtle)] pb-3">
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
                    className="text-xs border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)]"
                  >
                    Manage Rules →
                  </Button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="competition-glass-info p-3">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Profit Target</span>
                    <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm mt-0.5 block">
                      {arena.profitTargetPercent ?? 5}% ({formatCurrencyWithSymbol(arena.profitTargetAmount ?? ((baseCap * (arena.profitTargetPercent ?? 5)) / 100), currency)})
                    </span>
                  </div>
                  <div className="competition-glass-info p-3">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Max Drawdown</span>
                    <span className="font-mono font-bold text-rose-600 dark:text-rose-400 text-sm mt-0.5 block">
                      {arena.maxDrawdownPercent ?? 5}% ({formatCurrencyWithSymbol(arena.maxDrawdownAmount ?? ((baseCap * (arena.maxDrawdownPercent ?? 5)) / 100), currency)})
                    </span>
                  </div>
                  <div className="competition-glass-info p-3">
                    <span className="text-[10px] uppercase font-bold text-slate-400 block">Daily Drawdown</span>
                    <span className="font-mono font-bold text-amber-600 dark:text-amber-400 text-sm mt-0.5 block">
                      {arena.dailyDrawdownEnabled === false
                        ? 'Disabled'
                        : `${arena.dailyDrawdownPercent ?? 2}% (${formatCurrencyWithSymbol(arena.dailyDrawdownAmount ?? ((baseCap * (arena.dailyDrawdownPercent ?? 2)) / 100), currency)})`}
                    </span>
                  </div>
                  <div className="competition-glass-info p-3">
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
            <CompetitionLeaderboardView
              arena={arena}
              members={rankedMembers}
              trades={trades}
              currentUserId={user?.uid}
              isHost={Boolean(isOwner)}
              onEditPrizePool={() => setIsEditPrizePoolOpen(true)}
              onUpdatePrizeFulfillment={handleUpdatePrizeFulfillment}
              onInspectTrader={(m) => setSelectedMemberForDetail(m)}
            />
          )}

          {/* 3. RULES ROUTE */}
          {activeSection === 'rules' && <CompetitionRulesView arena={arena} />}

          {/* 4. PARTICIPANTS ROUTE */}
          {activeSection === 'participants' && (
            <div className="competition-glass-card p-4 sm:p-6 space-y-5">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  Participants ({rankedMembers.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">Select a trader card to inspect detailed competition analytics.</p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {officialEntries.map((entry) => {
                  const member = entry.member;
                  const canHostManage = Boolean(isOwner && member.userId !== arena.ownerId);
                  const signedNet =
                    entry.netPnl >= 0
                      ? `+${formatCurrencyWithSymbol(entry.netPnl, currency, 2)}`
                      : `-${formatCurrencyWithSymbol(Math.abs(entry.netPnl), currency, 2)}`;
                  return (
                    <div
                      key={member.userId}
                      onClick={() => setSelectedMemberForDetail(member)}
                      className="competition-glass-info p-4 hover:border-[var(--accent-border)] cursor-pointer transition-all space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 dark:text-slate-100 truncate">
                            {member.displayName || 'Trader'}
                            {member.userId === arena.ownerId && (
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-[var(--comp-glass-elevated)] border border-[var(--comp-glass-border-subtle)] text-slate-500 dark:text-slate-300">HOST</span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {entry.statusLabel === 'Active / No Trades Yet'
                              ? 'Active / No Trades Yet'
                              : entry.eligibility.eligibilityStatus}
                            {minDaysRule.enabled && ` • ${entry.tradingDays.completedTradingDays}/${minDaysRule.requiredDays} days`}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-bold shrink-0 px-2 py-0.5 rounded-full ${
                            entry.isDisqualified
                              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                              : 'text-[var(--accent)] bg-[var(--accent-soft)]'
                          }`}
                        >
                          {entry.isDisqualified ? 'DQ' : `Rank ${entry.officialRankLabel}`}
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-2 text-center text-xs bg-[var(--comp-glass-bg)] border border-[var(--comp-glass-border-subtle)] p-2.5 rounded-xl tabular-nums">
                        <div>
                          <span className="text-[10px] text-slate-400 block">Net P&L</span>
                          <strong className={entry.netPnl >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {signedNet}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Total R</span>
                          <strong>{entry.totalR >= 0 ? `+${entry.totalR}R` : `${entry.totalR}R`}</strong>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Win Rate</span>
                          <strong>{entry.winRate}%</strong>
                          {entry.tradeCount === 0 && (
                            <span className="text-[9px] text-slate-400 block">Not enough data</span>
                          )}
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-400 block">Trades</span>
                          <strong>{entry.tradeCount}</strong>
                        </div>
                      </div>
                      {canHostManage && (
                        <div
                          className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--comp-glass-border-subtle)]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {!member.isDisqualified && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setDisqualifyingMember(member)}
                              className="h-7 px-2.5 text-[11px] text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-900/60 hover:bg-amber-50 dark:hover:bg-amber-950/30 gap-1"
                            >
                              <Ban className="w-3 h-3" />
                              Disqualify
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setRemovingMember(member)}
                            className="h-7 px-2.5 text-[11px] text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/30 gap-1"
                          >
                            <UserX className="w-3 h-3" />
                            Remove
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 5. TRADEBOOK ROUTE */}
          {activeSection === 'tradebook' && (
            <div className="competition-glass-card p-4 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Competition Tradebook
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{filteredTrades.length} verified trades shown</p>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsFilterModalOpen(true)}
                  className="text-xs gap-1.5 border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)]"
                >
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
                    className="w-full text-xs pl-8 pr-3 py-2 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
                <select
                  value={filterTraderId}
                  onChange={(e) => setFilterTraderId(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="ALL">All Traders</option>
                  {rankedMembers.map((m) => (
                    <option key={m.userId} value={m.userId}>{m.displayName || 'Trader'}</option>
                  ))}
                </select>
                <select
                  value={filterMarket}
                  onChange={(e) => setFilterMarket(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="ALL">All Markets</option>
                  {Array.from(new Set(trades.map((t) => t.market).filter(Boolean))).map((mk) => (
                    <option key={mk} value={mk}>{mk}</option>
                  ))}
                </select>
                <select
                  value={filterResult}
                  onChange={(e) => setFilterResult(e.target.value)}
                  className="text-xs px-3 py-2 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                >
                  <option value="ALL">All Outcomes</option>
                  <option value="WIN">WIN</option>
                  <option value="LOSS">LOSS</option>
                  <option value="BREAK EVEN">BREAK EVEN</option>
                </select>
              </div>

              <div className="space-y-2.5">
                {filteredTrades.map((trade) => {
                  const isOwnTrade = Boolean(user && trade.userId === user.uid);
                  const isMT5 = Boolean(
                    trade.tradeSource === 'competition_mt5' ||
                    trade.tradeSource === 'mt5' ||
                    trade.tradingAccountId ||
                    trade.mt5AccountId
                  );
                  const canEditRow = isOwnTrade && !isCompleted && !isUserDisqualified;
                  const canDeleteRow = isOwnTrade && !isCompleted && !isUserDisqualified && !isMT5;
                  const menuOpen = openTradeMenuId === trade.id;

                  return (
                    <div
                      key={trade.id}
                      onClick={() => setSelectedTradeForDetail(trade)}
                      className="competition-glass-info p-3.5 hover:border-[var(--accent-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer text-xs relative transition-colors"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-slate-900 dark:text-slate-100 truncate">
                          {trade.userDisplayName || 'Trader'} • {trade.market} ({trade.direction})
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {format(new Date(trade.date || trade.createdAt), 'MMM d, yyyy')} {trade.time || ''} • {trade.session || 'Session'}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className={`font-bold tabular-nums ${(trade.rMultiple || 0) >= 0 ? 'text-[#2FC8AE]' : 'text-[#F05252]'}`}>
                            {(trade.rMultiple || 0) >= 0 ? `+${trade.rMultiple}R` : `${trade.rMultiple}R`}
                          </span>
                          {trade.pnl !== undefined && (
                            <span className={`font-mono font-semibold tabular-nums ${trade.pnl >= 0 ? 'text-[#2FC8AE]' : 'text-[#F05252]'}`}>
                              {formatCurrencyWithSymbol(trade.pnl, currency)}
                            </span>
                          )}
                          {trade.hasViolation ? (
                            <span className="text-[#F05252] font-bold flex items-center gap-1">
                              <AlertTriangle className="w-3.5 h-3.5" /> Breach
                            </span>
                          ) : (
                            <span className="text-[#2FC8AE] font-semibold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Verified
                            </span>
                          )}
                        </div>

                        {/* Responsive Desktop & Mobile Action Menu */}
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setSelectedTradeForDetail(trade)}
                            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--comp-glass-border-subtle)] text-slate-600 dark:text-slate-300 hover:bg-[var(--comp-glass-hover)] font-semibold"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View Trade</span>
                          </button>

                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => setEditingTrade(trade)}
                              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--accent-border)] text-[var(--accent)] hover:bg-[var(--accent-soft)] font-semibold"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Edit Tradebook</span>
                            </button>
                          )}

                          {canDeleteRow && (
                            <button
                              type="button"
                              onClick={() => setDeletingTradeTarget(trade)}
                              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 font-semibold"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Delete Executed Trade</span>
                            </button>
                          )}

                          {/* Mobile Compact Menu Button (Zero horizontal overflow) */}
                          <div className="sm:hidden relative">
                            <button
                              type="button"
                              aria-label="Trade actions"
                              onClick={() => setOpenTradeMenuId(menuOpen ? null : trade.id)}
                              className="p-1.5 rounded-lg border border-[var(--comp-glass-border-subtle)] text-slate-600 dark:text-slate-300 hover:bg-[var(--comp-glass-hover)]"
                            >
                              <MoreVertical className="w-4 h-4" />
                            </button>
                            {menuOpen && (
                              <div className="absolute right-0 mt-1 w-48 rounded-xl border border-[var(--comp-glass-border)] bg-[var(--comp-glass-bg-strong)] backdrop-blur-xl shadow-xl z-30 py-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenTradeMenuId(null);
                                    setSelectedTradeForDetail(trade);
                                  }}
                                  className="w-full px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-[var(--comp-glass-hover)] flex items-center gap-2"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  View Trade
                                </button>
                                {canEditRow && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenTradeMenuId(null);
                                      setEditingTrade(trade);
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs font-semibold text-[var(--accent)] hover:bg-[var(--comp-glass-hover)] flex items-center gap-2"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    Edit Tradebook
                                  </button>
                                )}
                                {canDeleteRow && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenTradeMenuId(null);
                                      setDeletingTradeTarget(trade);
                                    }}
                                    className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete Executed Trade
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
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
            <div className="competition-glass-card p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                    Head-to-Head Comparison
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">Compare real participant performance directly side-by-side.</p>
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
                      className="h-10 px-3 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    >
                      {rankedMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.displayName || 'Trader'}</option>
                      ))}
                    </select>
                    <select
                      value={headBId}
                      onChange={(e) => setHeadBId(e.target.value)}
                      className="h-10 px-3 rounded-xl border border-[var(--comp-glass-border-subtle)] bg-[var(--comp-glass-elevated)] text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    >
                      {rankedMembers.map((m) => (
                        <option key={m.userId} value={m.userId}>{m.displayName || 'Trader'}</option>
                      ))}
                    </select>
                  </div>

                  {traderA && traderB && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      {[traderA, traderB].map((t, idx) => (
                        <div key={`${t.userId}_${idx}`} className="competition-glass-info p-4 space-y-2">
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
          onTradeDeleted={() => setEditingTrade(null)}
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

      {/* Host Edit Prize Pool Modal */}
      <EditPrizePoolModal
        isOpen={isEditPrizePoolOpen}
        arena={arena}
        onClose={() => setIsEditPrizePoolOpen(false)}
        onSave={handleSavePrizePool}
      />

      {/* Host Edit Poster Modal */}
      {isEditPosterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-poster-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#17191D] p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="edit-poster-title" className="text-base font-bold text-slate-900 dark:text-slate-100">
                  Competition Poster Banner
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Stored securely in Firebase Storage with validated image MIME bytes.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !isPosterUploading && !savingPoster && setIsEditPosterOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                aria-label="Close poster modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <CompetitionImageUploader
              competitionId={arena.id}
              kind="poster"
              userId={user?.uid}
              label="Poster Image"
              helperText="JPG, JPEG, PNG, or WebP up to 5 MB. Stored separately from any prize image."
              value={posterUploadValue}
              onChange={setPosterUploadValue}
              onPendingUploadChange={setIsPosterUploading}
              aspect="banner"
              imageVersion={arena.posterImageVersion || 1}
            />

            {posterModalError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                {posterModalError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isPosterUploading || savingPoster}
                onClick={() => setIsEditPosterOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isPosterUploading || savingPoster}
                onClick={handleSavePoster}
                className="bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] font-bold"
              >
                {savingPoster ? 'Saving...' : isPosterUploading ? 'Uploading...' : 'Save Poster'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Disqualification / Risk Limit Breach Modal */}
      {isDisqualificationModalOpen && userMember && isUserDisqualified && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="dq-modal-title"
        >
          <div className="w-full max-w-lg rounded-2xl border border-rose-300 dark:border-rose-500/40 bg-white dark:bg-[#14151A] text-slate-900 dark:text-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-rose-100 dark:bg-rose-500/20 border border-rose-200 dark:border-rose-400/40 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-6 h-6" />
                </div>
                <div>
                  <span className="inline-block px-2 py-0.5 rounded-full bg-rose-600 text-[10px] font-black uppercase tracking-wider text-white mb-1">
                    {userMember.resultStatus || 'disqualified'}
                  </span>
                  <h3 id="dq-modal-title" className="text-lg font-black text-slate-900 dark:text-white">
                    {userMember.disqualifiedRuleType === 'MAX_DAILY_LOSS' ||
                    userMember.resultStatus === 'daily_loss_breached'
                      ? 'YOU ARE OUT OF THIS COMPETITION'
                      : 'MAXIMUM LOSS LIMIT REACHED'}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDismissDisqualificationModal}
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
                aria-label="Close disqualification dialog"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-rose-800 dark:text-rose-100/90 leading-relaxed">
              {userMember.disqualifiedRuleType === 'MAX_DAILY_LOSS' ||
              userMember.resultStatus === 'daily_loss_breached'
                ? 'You have reached the configured Daily Loss Limit. Your competition trading access has been disabled.'
                : "You have breached the competition's maximum drawdown rule. You are no longer eligible to continue trading in this competition."}
            </p>

            <div className="grid grid-cols-2 gap-2.5 rounded-xl bg-rose-50/70 dark:bg-black/45 border border-rose-200/80 dark:border-white/10 p-3.5 text-xs tabular-nums">
              <div>
                <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block font-semibold">Rule Violated</span>
                <span className="font-bold text-rose-700 dark:text-rose-300">
                  {userMember.disqualifiedRuleName || 'Capital Risk Limit'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block font-semibold">Breach Timestamp</span>
                <span className="font-mono text-slate-800 dark:text-slate-200">
                  {userMember.disqualifiedAt
                    ? format(new Date(userMember.disqualifiedAt), 'MMM d, yyyy HH:mm')
                    : 'Recorded'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block font-semibold">Actual Loss</span>
                <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                  {userMember.disqualifiedActualValue !== undefined
                    ? formatCurrencyWithSymbol(Number(userMember.disqualifiedActualValue), currency)
                    : 'Breached'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-slate-500 dark:text-slate-400 block font-semibold">Configured Limit</span>
                <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                  {userMember.disqualifiedLimitValue !== undefined
                    ? formatCurrencyWithSymbol(Number(userMember.disqualifiedLimitValue), currency)
                    : '—'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  handleDismissDisqualificationModal();
                  navigateToSection('rules');
                }}
                className="border-slate-300 dark:border-white/20 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/10"
              >
                View Competition Rules
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  handleDismissDisqualificationModal();
                  navigateToSection('leaderboard');
                }}
                className="bg-rose-600 hover:bg-rose-700 text-white font-bold"
              >
                View Leaderboard
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Verified Final Winner Celebration Modal */}
      <WinnerCelebrationModal
        isOpen={isWinnerModalOpen}
        winnerEvent={celebrationWinnerEvent}
        onClose={handleDismissWinnerModal}
      />

      {/* Confirmation Dialogs */}
      <ConfirmDialog
        isOpen={isEndConfirmOpen}
        onClose={() => setIsEndConfirmOpen(false)}
        onConfirm={handleEndCompetition}
        title="End this competition?"
        description={`Concluding "${arena.name}" will finalize standings, evaluate Minimum Trading Days & winning criteria, and declare the official winner if eligible.`}
        confirmLabel="End Competition"
        variant="warning"
        isLoading={isEndingCompetition}
        details={[
          { label: 'Competition', value: arena.name },
          { label: 'Participants', value: `${rankedMembers.length}` },
          { label: 'Winning Criteria', value: arena.winningCriteria || 'Profit Target' },
          ...(minDaysRule.enabled
            ? [{ label: 'Min Trading Days', value: `${minDaysRule.requiredDays} unique day(s)` }]
            : [])
        ]}
      />

      <ConfirmDialog
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title="Delete this competition?"
        description={`Permanently remove "${arena.name}" and its competition tradebook? This action cannot be undone.`}
        confirmLabel="Delete Competition"
        variant="danger"
        isLoading={isDeleting}
      />

      <ConfirmDialog
        isOpen={Boolean(removingMember)}
        onClose={() => setRemovingMember(null)}
        onConfirm={handleConfirmRemoveParticipant}
        title="Remove this participant?"
        description={
          removingMember
            ? `Remove ${removingMember.displayName || 'this trader'} from "${arena.name}"? They will lose access to submit trades in this competition.`
            : ''
        }
        confirmLabel="Remove Participant"
        variant="danger"
        isLoading={isMutatingMember}
      />

      <ConfirmDialog
        isOpen={Boolean(disqualifyingMember)}
        onClose={() => setDisqualifyingMember(null)}
        onConfirm={handleConfirmDisqualifyParticipant}
        title="Disqualify this participant?"
        description={
          disqualifyingMember
            ? `Disqualify ${disqualifyingMember.displayName || 'this trader'}? Their trading privileges will be locked and they will be ineligible to win.`
            : ''
        }
        confirmLabel="Disqualify Participant"
        variant="danger"
        isLoading={isMutatingMember}
      />

      <ConfirmDialog
        isOpen={Boolean(pendingVisibility)}
        onClose={() => setPendingVisibility(null)}
        onConfirm={handleConfirmVisibilityChange}
        title={pendingVisibility === 'public' ? 'Make competition Public?' : 'Make competition Private?'}
        description={
          pendingVisibility === 'public'
            ? `"${arena.name}" will become visible to all TradeVault users in the Competition Arena directory, and anyone can join directly.`
            : `"${arena.name}" will become private and hidden from non-participants. New traders will need the invitation code (${arena.code}) to join.`
        }
        confirmLabel={pendingVisibility === 'public' ? 'Make Public' : 'Make Private'}
        variant={pendingVisibility === 'public' ? 'default' : 'warning'}
        isLoading={updatingVisibility}
      />
      <ConfirmDialog
        isOpen={Boolean(deletingTradeTarget)}
        onClose={() => {
          if (!isDeletingTrade) setDeletingTradeTarget(null);
        }}
        onConfirm={handleConfirmDeleteExecutedTrade}
        title="Delete Executed Trade?"
        description="Are you sure you want to delete this executed trade from the competition? Your competition performance, leaderboard, drawdown, and trading-day statistics will be recalculated."
        confirmLabel="Delete Trade"
        variant="danger"
        isLoading={isDeletingTrade}
        details={
          deletingTradeTarget
            ? [
                { label: 'Market', value: `${deletingTradeTarget.market} (${deletingTradeTarget.direction})` },
                { label: 'Result', value: deletingTradeTarget.result || 'OPEN' },
                {
                  label: 'P&L',
                  value: formatCurrencyWithSymbol(deletingTradeTarget.pnl || 0, currency),
                },
              ]
            : undefined
        }
      />
    </div>

    {/* Five-Icon Curved Glass Bottom Navigation — rendered strictly inside authorized Competition Detail view */}
    <CompetitionFloatingBottomNav
      competitionId={arena.id}
      activeSection={activeSection}
      onSelectSection={navigateToSection}
      hidden={isAnyModalOpen}
    />
    </CompetitionGlassShell>
  );
}
