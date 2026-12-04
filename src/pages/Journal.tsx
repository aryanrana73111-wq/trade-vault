import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Trade, Strategy } from '@/types';
import { Card, Input, Badge } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { formatCurrency } from '@/lib/utils';
import { format } from 'date-fns';
import { 
  Search, 
  Filter, 
  ChevronDown, 
  Check, 
  X, 
  ArrowRight, 
  Calculator, 
  ShieldAlert, 
  Trash2, 
  AlertTriangle, 
  Loader2, 
  Plus, 
  CheckCircle2, 
  BookOpenCheck,
  Newspaper,
  Edit3,
  Eye,
  Info,
  Zap,
  Camera,
  LineChart,
  LayoutGrid,
  List,
  Tag,
  Image as ImageIcon
} from 'lucide-react';
import { STANDARD_TRADE_TAGS } from '@/data/tradeTags';
import { cn } from '@/lib/utils';
import { useData } from '@/contexts/DataContext';
import { useAuth } from '@/contexts/AuthContext';
import { SafeDeleteModal } from '@/components/SafeDeleteModal';
import { TradeEditModal } from '@/components/journal/TradeEditModal';
import { TradeDetailModal } from '@/components/journal/TradeDetailModal';
import { CompletionReminderModal } from '@/components/journal/CompletionReminderModal';
import { MissingDataBanner } from '@/components/journal/MissingDataBanner';
import { MissingInfoPopover } from '@/components/journal/MissingInfoPopover';
import { PremiumCard, PremiumCardTone } from '@/components/ui/PremiumCard';
import { getTradeCompleteness } from '@/lib/tradeCompleteness';
import { ConnectedTradingAccount } from '@/types/mt5';
import { mt5ClientService } from '@/services/mt5ClientService';
import { PageHeader } from '@/components/navigation/PageHeader';

interface NotificationState {
  type: 'success' | 'error';
  message: string;
}

export default function Journal() {
  const [searchParams] = useSearchParams();
  const initialStrategy = searchParams.get('strategy') || '';
  const navigate = useNavigate();
  const { activeDashboard } = useAuth();
  
  const { 
    trades: rawTrades, 
    strategies, 
    updateTrade, 
    deleteTrade, 
    deleteMultipleTrades, 
    deleteAllTradeData 
  } = useData();

  const [trades, setTrades] = useState<Trade[]>([]);
  const [searchTerm, setSearchTerm] = useState(initialStrategy);
  const [filterDirection, setFilterDirection] = useState<string>('ALL');
  const [filterSetupQuality, setFilterSetupQuality] = useState<string>('ALL');
  const [filterDataStatus, setFilterDataStatus] = useState<'ALL' | 'COMPLETE' | 'MISSING' | 'NEEDS_REVIEW' | 'PARTIAL'>('ALL');
  const [filterMacroCatalyst, setFilterMacroCatalyst] = useState<'ALL' | 'NEWS_ONLY' | 'NO_NEWS'>('ALL');
  const [filterTag, setFilterTag] = useState<string>('ALL');
  const [viewMode, setViewMode] = useState<'list' | 'gallery'>('list');
  const [filterAccount, setFilterAccount] = useState<string>('ALL');
  const [connectedAccounts, setConnectedAccounts] = useState<ConnectedTradingAccount[]>([]);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  useEffect(() => {
    mt5ClientService.getConnectedAccounts().then(setConnectedAccounts).catch(() => {});
    const unsub = mt5ClientService.subscribeConnectedAccounts(setConnectedAccounts);
    return () => unsub();
  }, []);

  // Trade Edit & Detail modal state
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);
  const [detailTrade, setDetailTrade] = useState<Trade | null>(null);
  const [reminderTrade, setReminderTrade] = useState<Trade | null>(null);

  // Multi-selection state
  const [selectedTradeIds, setSelectedTradeIds] = useState<string[]>([]);

  // Deletion modals state
  const [tradeToDelete, setTradeToDelete] = useState<Trade | null>(null);
  const [bulkDeleteModalOpen, setBulkDeleteModalOpen] = useState(false);
  const [clearAllModalOpen, setClearAllModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Notification / Toast
  const [notification, setNotification] = useState<NotificationState | null>(null);

  useEffect(() => {
    const seen = new Set<string>();
    const unique = rawTrades.filter(t => {
      if (!t?.id || seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
    setTrades(unique.sort((a, b) => b.date - a.date));

    // Cleanup selected IDs that no longer exist
    setSelectedTradeIds(prev => prev.filter(id => unique.some(t => t.id === id)));
  }, [rawTrades]);

  // Auto-dismiss notification after 4 seconds
  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => setNotification(null), 4000);
    return () => clearTimeout(timer);
  }, [notification]);

  const filteredTrades = trades.filter(t => {
    const strategyObj = strategies.find(s => s.id === t.strategy);
    const strategyName = strategyObj ? strategyObj.name : t.strategy;
    
    const matchesSearch = (t.market || '').toLowerCase().includes(searchTerm.toLowerCase()) || 
                          (strategyName || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesDirection = filterDirection === 'ALL' || t.direction === filterDirection;
    const matchesSetupQuality = filterSetupQuality === 'ALL' || t.setupQuality === filterSetupQuality;

    let matchesDataStatus = true;
    if (filterDataStatus !== 'ALL') {
      const completeness = getTradeCompleteness(t);
      if (filterDataStatus === 'COMPLETE') {
        matchesDataStatus = completeness.status === 'Complete';
      } else if (filterDataStatus === 'MISSING') {
        matchesDataStatus = completeness.status !== 'Complete';
      } else if (filterDataStatus === 'NEEDS_REVIEW') {
        matchesDataStatus = completeness.status === 'Needs Review';
      } else if (filterDataStatus === 'PARTIAL') {
        matchesDataStatus = completeness.status === 'Partially Complete';
      }
    }

    let matchesMacro = true;
    const hasNews = Boolean(t.newsEventId || t.newsEventName);
    if (filterMacroCatalyst === 'NEWS_ONLY') {
      matchesMacro = hasNews;
    } else if (filterMacroCatalyst === 'NO_NEWS') {
      matchesMacro = !hasNews;
    }

    let matchesAccount = true;
    if (filterAccount === 'MANUAL_ONLY') {
      matchesAccount = t.tradeSource !== 'mt5' && t.tradeSource !== 'competition_mt5' && !t.mt5TicketId;
    } else if (filterAccount === 'MT5_ALL') {
      matchesAccount = t.tradeSource === 'mt5' || t.tradeSource === 'competition_mt5' || Boolean(t.mt5TicketId);
    } else if (filterAccount !== 'ALL') {
      matchesAccount = t.tradingAccountId === filterAccount || t.mt5AccountId === filterAccount || t.accountId === filterAccount;
    }

    const matchesTag = filterTag === 'ALL' || (Array.isArray(t.tags) && t.tags.includes(filterTag));

    return matchesSearch && matchesDirection && matchesSetupQuality && matchesDataStatus && matchesMacro && matchesAccount && matchesTag;
  });

  const handleUpdateResult = (id: string, result: 'WIN' | 'LOSS' | 'BREAK EVEN' | 'PENDING') => {
    const trade = trades.find(t => t.id === id);
    if (trade) {
      let pnl = 0;
      if (result === 'WIN') {
        const risk = trade.risk || 0;
        const rr = trade.rrRatio || 0;
        pnl = risk * rr;
      } else if (result === 'LOSS') {
        pnl = -(trade.risk || 0);
      } else if (result === 'PENDING') {
        pnl = 0;
      }
      const rMultiple = result === 'PENDING' ? undefined : (trade.risk && trade.risk > 0 ? pnl / trade.risk : undefined);
      updateTrade(id, { result, pnl: result === 'PENDING' ? undefined : pnl, rMultiple });
    }
  };

  // Selection handlers
  const handleToggleSelect = (id: string) => {
    setSelectedTradeIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredTrades.map(t => t.id);
    const areAllSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selectedTradeIds.includes(id));
    if (areAllSelected) {
      setSelectedTradeIds(prev => prev.filter(id => !allFilteredIds.includes(id)));
    } else {
      setSelectedTradeIds(prev => Array.from(new Set([...prev, ...allFilteredIds])));
    }
  };

  // Single delete execution
  const handleConfirmSingleDelete = async () => {
    if (!tradeToDelete) return;
    setIsDeleting(true);
    try {
      await deleteTrade(tradeToDelete.id);
      setSelectedTradeIds(prev => prev.filter(id => id !== tradeToDelete.id));
      setNotification({
        type: 'success',
        message: `Trade for ${tradeToDelete.market} (${tradeToDelete.direction}) deleted from journal.`
      });
      setTradeToDelete(null);
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.message || 'Failed to delete trade. Please try again.'
      });
    } finally {
      setIsDeleting(false);
    }
  };

  // Bulk delete execution
  const handleConfirmBulkDelete = async () => {
    if (selectedTradeIds.length === 0) return;
    setIsDeleting(true);
    const count = selectedTradeIds.length;
    try {
      await deleteMultipleTrades(selectedTradeIds);
      setSelectedTradeIds([]);
      setBulkDeleteModalOpen(false);
      setNotification({
        type: 'success',
        message: `Successfully deleted ${count} selected trade${count > 1 ? 's' : ''} from journal.`
      });
    } catch (err: any) {
      setNotification({
        type: 'error',
        message: err.message || 'Failed to delete selected trades. Please try again.'
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const activeFilterCount =
    (filterDataStatus !== 'ALL' ? 1 : 0) +
    (filterSetupQuality !== 'ALL' ? 1 : 0) +
    (filterDirection !== 'ALL' ? 1 : 0) +
    (filterMacroCatalyst !== 'ALL' ? 1 : 0) +
    (filterTag !== 'ALL' ? 1 : 0) +
    (filterAccount !== 'ALL' ? 1 : 0);

  const resetAllFilters = () => {
    setSearchTerm('');
    setFilterDataStatus('ALL');
    setFilterSetupQuality('ALL');
    setFilterDirection('ALL');
    setFilterMacroCatalyst('ALL');
    setFilterTag('ALL');
    setFilterAccount('ALL');
  };

  const areAllFilteredSelected = filteredTrades.length > 0 && 
    filteredTrades.every(t => selectedTradeIds.includes(t.id));

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] md:pb-12">
      {/* Universal Page Header */}
      <PageHeader
        title="Trade Journal"
        subtitle="Review, manage, and audit your logged trades."
        fallbackPath="/dashboard"
        badge="Audit"
        actions={
          <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 w-full sm:w-auto">
            {/* View Mode Toggle: List vs Screenshot Gallery (Phase 10) */}
            <div className="flex items-center rounded-xl border border-slate-200/80 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#161c2b] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  viewMode === 'list' 
                    ? "bg-white dark:bg-[#222b40] text-[var(--accent)] shadow-xs" 
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                )}
              >
                <List className="w-3.5 h-3.5" />
                <span>List</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('gallery')}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  viewMode === 'gallery' 
                    ? "bg-white dark:bg-[#222b40] text-[var(--accent)] shadow-xs" 
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                )}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Gallery</span>
              </button>
            </div>

            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
              <Button 
                variant="outline" 
                onClick={() => navigate('/add')}
                className="h-9 px-3 gap-1.5 text-xs whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span>Add Trade</span>
              </Button>

              {trades.length > 0 && (
                <Button
                  variant="outline"
                  onClick={() => setClearAllModalOpen(true)}
                  className="h-9 px-3 gap-1.5 text-xs whitespace-nowrap text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30 border-rose-200 dark:border-rose-900/50"
                  title="Delete all trade journal records for active dashboard"
                >
                  <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" /> <span>Clear Journal</span>
                </Button>
              )}
            </div>
          </div>
        }
      />

      {/* Floating Notification Toast */}
      <AnimatePresence>
        {notification && (
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: 'easeOut' }}
            className={cn(
              "p-4 rounded-xl border flex items-center justify-between shadow-sm",
              notification.type === 'success' 
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200" 
                : "bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200"
            )}
          >
            <div className="flex items-center gap-3">
              {notification.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              )}
              <span className="text-sm font-medium">{notification.message}</span>
            </div>
            <button 
              onClick={() => setNotification(null)} 
              className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1"
              aria-label="Dismiss notification"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Missing Data & Completeness Status Banner */}
      <MissingDataBanner
        trades={trades}
        onSelectFilter={(filterId) => {
          if (filterId === 'All' || filterId === 'ALL') setFilterDataStatus('ALL');
          else if (filterId === 'Needs Review' || filterId === 'needs-review') setFilterDataStatus('NEEDS_REVIEW');
          else if (filterId === 'complete') setFilterDataStatus('COMPLETE');
          else setFilterDataStatus('MISSING');
        }}
        activeFilter={filterDataStatus === 'MISSING' ? 'incomplete' : filterDataStatus === 'NEEDS_REVIEW' ? 'Needs Review' : filterDataStatus === 'COMPLETE' ? 'complete' : undefined}
      />

      {/* Search and Filters Card */}
      <Card className="p-3.5 sm:p-4 flex flex-col gap-3 dark:bg-[#161c2b]/90 dark:border-white/[0.1]">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
            <Input 
              placeholder="Search market or strategy..." 
              className="pl-9"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Mobile Filter Trigger Button */}
          <button
            type="button"
            onClick={() => setIsMobileFiltersOpen(true)}
            className={cn(
              "md:hidden h-10 px-3 rounded-xl border flex items-center gap-1.5 text-xs font-semibold shrink-0 transition-all cursor-pointer",
              activeFilterCount > 0
                ? "bg-[var(--accent-soft)] border-[var(--accent-border)] text-[var(--accent)]"
                : "bg-white dark:bg-[#1e263a] border-slate-200/85 dark:border-white/[0.12] text-slate-700 dark:text-slate-200"
            )}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--accent)] text-[var(--accent-foreground)] text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Mobile Active Filter Summary Pills */}
        {(activeFilterCount > 0 || searchTerm) && (
          <div className="flex md:hidden items-center gap-1.5 overflow-x-auto pb-0.5">
            {filterDataStatus !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterDataStatus('ALL')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                <span>Status: {filterDataStatus}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filterSetupQuality !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterSetupQuality('ALL')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                <span>Setup: {filterSetupQuality}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filterDirection !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterDirection('ALL')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                <span>{filterDirection}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filterMacroCatalyst !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterMacroCatalyst('ALL')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                <span>{filterMacroCatalyst === 'NEWS_ONLY' ? 'News Catalyst' : 'No News'}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filterTag !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterTag('ALL')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                <span>#{filterTag}</span>
                <X className="w-3 h-3" />
              </button>
            )}
            {filterAccount !== 'ALL' && (
              <button
                type="button"
                onClick={() => setFilterAccount('ALL')}
                className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]"
              >
                <span>Account Filter</span>
                <X className="w-3 h-3" />
              </button>
            )}
            <button
              type="button"
              onClick={resetAllFilters}
              className="shrink-0 px-2 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400 underline"
            >
              Reset
            </button>
          </div>
        )}

        {/* Desktop Inline Filter Controls */}
        <div className="hidden md:flex flex-wrap gap-2">
          {/* Data Status Filter */}
          <select 
            className="h-10 rounded-xl border border-slate-200/85 dark:border-white/[0.12] bg-white/80 dark:bg-[#1a2234] backdrop-blur-md text-slate-900 dark:text-slate-100 px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)] transition-all shadow-xs"
            value={filterDataStatus}
            onChange={(e) => setFilterDataStatus(e.target.value as any)}
            title="Filter by Data Completion Status"
          >
            <option value="ALL">All Completeness (100%)</option>
            <option value="COMPLETE">✓ Complete Trades Only</option>
            <option value="MISSING">● Trades with Missing Data</option>
            <option value="NEEDS_REVIEW">▲ Needs Review</option>
            <option value="PARTIAL">● Partially Complete</option>
          </select>

          {/* Setup Quality Filter */}
          <select 
            className="h-10 rounded-xl border border-slate-200/85 dark:border-white/[0.12] bg-white/80 dark:bg-[#1a2234] backdrop-blur-md text-slate-900 dark:text-slate-100 px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)] transition-all shadow-xs"
            value={filterSetupQuality}
            onChange={(e) => setFilterSetupQuality(e.target.value)}
          >
            <option value="ALL">All Qualities</option>
            <option value="A+">A+ Setups</option>
            <option value="B">B Setups</option>
            <option value="C">C Setups</option>
          </select>

          {/* Direction Filter */}
          <select 
            className="h-10 rounded-xl border border-slate-200/85 dark:border-white/[0.12] bg-white/80 dark:bg-[#1a2234] backdrop-blur-md text-slate-900 dark:text-slate-100 px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)] transition-all shadow-xs"
            value={filterDirection}
            onChange={(e) => setFilterDirection(e.target.value)}
          >
            <option value="ALL">All Directions</option>
            <option value="BUY">BUY / Long</option>
            <option value="SELL">SELL / Short</option>
          </select>

          {/* Macro Catalyst Filter */}
          <select 
            className="h-10 rounded-xl border border-slate-200/85 dark:border-white/[0.12] bg-white/80 dark:bg-[#1a2234] backdrop-blur-md text-slate-900 dark:text-slate-100 px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)] transition-all shadow-xs"
            value={filterMacroCatalyst}
            onChange={(e) => setFilterMacroCatalyst(e.target.value as any)}
            title="Filter by Macro Economic Catalyst"
          >
            <option value="ALL">All Macro Contexts</option>
            <option value="NEWS_ONLY">⚡ Linked News Catalyst Only</option>
            <option value="NO_NEWS">Standard Sessions (No News)</option>
          </select>

          {/* Setup Tag / Pattern Filter (Phase 12) */}
          <select 
            className="h-10 rounded-xl border border-slate-200/85 dark:border-white/[0.12] bg-white/80 dark:bg-[#1a2234] backdrop-blur-md text-slate-900 dark:text-slate-100 px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)] transition-all shadow-xs"
            value={filterTag}
            onChange={(e) => setFilterTag(e.target.value)}
            title="Filter by Setup Pattern or Tag"
          >
            <option value="ALL">All Setup Patterns / Tags</option>
            {STANDARD_TRADE_TAGS.map(t => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>

          {/* Account Filter */}
          <select 
            className="h-10 rounded-xl border border-slate-200/85 dark:border-white/[0.12] bg-white/80 dark:bg-[#1a2234] backdrop-blur-md text-slate-900 dark:text-slate-100 px-3 py-2 text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)] transition-all shadow-xs"
            value={filterAccount}
            onChange={(e) => setFilterAccount(e.target.value)}
            title="Filter by Trading Account / Source"
          >
            <option value="ALL">All Accounts (Manual + MT5)</option>
            <option value="MANUAL_ONLY">Manual Trades Only</option>
            <option value="MT5_ALL">All MT5 Accounts</option>
            {connectedAccounts.map(acc => (
              <option key={acc.id} value={acc.id}>
                MT5: {acc.accountName || acc.broker} ({acc.accountNumber})
              </option>
            ))}
          </select>
        </div>
      </Card>

      {/* Multi-Selection Control Bar */}
      {filteredTrades.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-3.5 py-2.5 text-sm bg-white/80 dark:bg-[#161c2b]/90 backdrop-blur-md rounded-2xl border border-slate-200/80 dark:border-white/[0.1] shadow-xs">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={areAllFilteredSelected}
                onChange={handleSelectAllFiltered}
                className="rounded border-slate-300 dark:border-slate-600 accent-[var(--accent)] text-[var(--accent)] focus:ring-[var(--accent-ring)] w-4 h-4 cursor-pointer"
              />
              <span>Select All ({filteredTrades.length} displayed)</span>
            </label>
            {selectedTradeIds.length > 0 && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                • {selectedTradeIds.length} trade{selectedTradeIds.length > 1 ? 's' : ''} selected
              </span>
            )}
          </div>

          {selectedTradeIds.length > 0 && (
            <div className="flex items-center gap-2.5 self-end sm:self-auto">
              <button
                type="button"
                onClick={() => setSelectedTradeIds([])}
                className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 underline cursor-pointer"
              >
                Deselect
              </button>
              <Button
                size="sm"
                onClick={() => setBulkDeleteModalOpen(true)}
                className="gap-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold shadow-xs"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedTradeIds.length})
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Trades List or Empty State */}
      <div className="space-y-4">
        {trades.length === 0 ? (
          <motion.div 
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
          >
            <PremiumCard
              tone="accent"
              striped={true}
              glow={true}
              className="text-center py-16 px-4"
            >
              <div className="w-12 h-12 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] mx-auto flex items-center justify-center mb-3 shadow-[0_0_15px_var(--accent-soft)]">
                <BookOpenCheck className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mb-1">Your Trade Journal is Empty</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mb-5">
                No trades have been recorded yet in this dashboard. Add your trades to track performance, win rate, and execution habits.
              </p>
              <Button onClick={() => navigate('/add')} className="gap-2">
                <Plus className="w-4 h-4" /> Add Your First Trade
              </Button>
            </PremiumCard>
          </motion.div>
        ) : filteredTrades.length === 0 ? (
          <motion.div 
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: 'easeOut' }}
            className="text-center py-12 text-slate-500 dark:text-slate-400 border border-dashed rounded-2xl border-slate-300 dark:border-white/[0.12] bg-white/50 dark:bg-[#161c2b]/60"
          >
            <p className="text-sm font-medium mb-3">No trades found matching your filters.</p>
            {(activeFilterCount > 0 || searchTerm) && (
              <Button variant="outline" size="sm" onClick={resetAllFilters}>
                Reset Filters
              </Button>
            )}
          </motion.div>
        ) : viewMode === 'gallery' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredTrades.map((trade) => {
              const screenshotUrl = trade.screenshot || trade.entryScreenshot || trade.exitScreenshot || trade.mt5ScreenshotUrl;
              const galleryTone: PremiumCardTone = trade.result === 'WIN' ? 'green' : trade.result === 'LOSS' ? 'red' : 'neutral';
              return (
                <PremiumCard
                  key={trade.id}
                  tone={galleryTone}
                  striped={true}
                  glow={true}
                  className="overflow-hidden shadow-xs hover:shadow-md transition-all flex flex-col justify-between group"
                >
                  <div 
                    className="relative aspect-video bg-slate-100 dark:bg-[#141a28] border-b border-slate-200/60 dark:border-white/[0.08] cursor-pointer overflow-hidden"
                    onClick={() => setDetailTrade(trade)}
                  >

                    {screenshotUrl ? (
                      <img 
                        src={screenshotUrl} 
                        alt={`${trade.market} execution screenshot`} 
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-1.5 p-4 text-center">
                        <ImageIcon className="w-8 h-8 opacity-40" />
                        <span className="text-xs font-medium">No Screenshot Attached</span>
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs ${
                        trade.direction === 'BUY'
                          ? 'bg-emerald-500 text-white'
                          : 'bg-rose-500 text-white'
                      }`}>
                        {trade.direction}
                      </span>
                      {trade.result && (
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs ${
                          trade.result === 'WIN' 
                            ? 'bg-emerald-600 text-white'
                            : trade.result === 'LOSS'
                              ? 'bg-rose-600 text-white'
                              : 'bg-slate-700 text-white'
                        }`}>
                          {trade.result}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <h4 className="font-bold text-slate-900 dark:text-slate-100 text-base">{trade.market}</h4>
                        <span className={`font-mono font-bold text-sm ${
                          (trade.pnl || 0) > 0 
                            ? 'text-emerald-600 dark:text-emerald-400' 
                            : (trade.pnl || 0) < 0 
                              ? 'text-rose-600 dark:text-rose-400' 
                              : 'text-slate-600 dark:text-slate-400'
                        }`}>
                          {trade.pnl !== undefined && trade.pnl !== null 
                            ? ((trade.pnl > 0 ? '+' : '') + formatCurrency(trade.pnl))
                            : 'Pending'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {format(new Date(trade.date), 'MMM dd, yyyy')} {trade.time ? `• ${trade.time}` : ''}
                      </p>

                      {/* Tags */}
                      {trade.tags && trade.tags.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-2.5">
                          {trade.tags.slice(0, 3).map(tag => (
                            <span key={tag} className="text-[10px] px-2 py-0.5 rounded-md bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-medium">
                              #{tag}
                            </span>
                          ))}
                          {trade.tags.length > 3 && (
                            <span className="text-[10px] text-slate-400">+{trade.tags.length - 3}</span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setDetailTrade(trade)}
                        className="text-xs h-7 px-2.5"
                      >
                        <Eye className="w-3 h-3 mr-1" /> View Detail
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => setEditingTrade(trade)}
                        className="text-xs h-7 px-2.5"
                      >
                        <Edit3 className="w-3 h-3 mr-1" /> Edit
                      </Button>
                    </div>
                  </div>
                </PremiumCard>
              );
            })}
          </div>
        ) : (
          <AnimatePresence mode="popLayout" initial={true}>
            {filteredTrades.map((trade, index) => (
              <TradeCard 
                key={trade.id} 
                index={index}
                trade={trade} 
                strategies={strategies} 
                isSelected={selectedTradeIds.includes(trade.id)}
                onToggleSelect={() => handleToggleSelect(trade.id)}
                onRequestDelete={() => setTradeToDelete(trade)}
                onUpdateResult={handleUpdateResult} 
                onEdit={() => setEditingTrade(trade)}
                onViewDetails={() => setDetailTrade(trade)}
              />
            ))}
          </AnimatePresence>
        )}
      </div>

      {/* Modal: Single Trade Delete Confirmation */}
      {tradeToDelete && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => !isDeleting && setTradeToDelete(null)}
        >
          <div 
            className="relative w-full max-w-md glass-modal rounded-3xl shadow-2xl border border-rose-200/40 dark:border-rose-900/40 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <div className="w-12 h-12 rounded-2xl bg-rose-100/80 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-4 border border-rose-200/60 dark:border-rose-800/40">
                <Trash2 className="w-6 h-6" />
              </div>

              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-1">
                Delete Trade Record?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                Are you sure you want to permanently delete this journal entry?
              </p>

              {/* Trade Details Summary */}
              <div className="p-3.5 bg-slate-100/60 dark:bg-slate-800/40 backdrop-blur-xs border border-slate-200/80 dark:border-white/[0.08] rounded-2xl mb-4 text-xs space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Market:</span>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{tradeToDelete.market} ({tradeToDelete.direction})</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Date:</span>
                  <span className="text-slate-700 dark:text-slate-300">{format(new Date(tradeToDelete.date), 'MMM dd, yyyy')}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500 font-medium">Result / P&L:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {tradeToDelete.result || 'PENDING'} 
                    {tradeToDelete.pnl !== undefined ? ` • ${tradeToDelete.pnl >= 0 ? '+' : ''}${formatCurrency(tradeToDelete.pnl)}` : ''}
                  </span>
                </div>
                {tradeToDelete.strategy && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500 font-medium">Strategy:</span>
                    <span className="text-slate-700 dark:text-slate-300">{tradeToDelete.strategy}</span>
                  </div>
                )}
              </div>

              <div className="p-3 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 mb-5">
                Deleting this trade permanently updates your analytics, win rate, and equity curve calculations. This cannot be undone.
              </div>

              <div className="flex items-center justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => setTradeToDelete(null)}
                  disabled={isDeleting}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirmSingleDelete}
                  disabled={isDeleting}
                  className="bg-rose-600 hover:bg-rose-700 text-white gap-2 font-semibold"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Deleting...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" /> Delete Trade
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bulk Delete Confirmation */}
      {bulkDeleteModalOpen && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => !isDeleting && setBulkDeleteModalOpen(false)}
        >
          <div 
            className="relative w-full max-w-md glass-modal rounded-3xl shadow-2xl border border-rose-200/40 dark:border-rose-900/40 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-6">
              <div className="w-12 h-12 rounded-2xl bg-rose-100/80 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-4 border border-rose-200/60 dark:border-rose-800/40">
                <AlertTriangle className="w-6 h-6" />
              </div>

              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-1">
                Delete {selectedTradeIds.length} Selected Trades?
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 mb-4">
                You are about to permanently delete {selectedTradeIds.length} trade record{selectedTradeIds.length > 1 ? 's' : ''} from your journal.
              </p>

              <div className="p-3 bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/60 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300 mb-5">
                This will update all performance statistics, win rate, and equity curve calculations for this dashboard. This action cannot be undone.
              </div>

              <div className="flex items-center justify-end gap-3">
                <Button
                  variant="outline"
                  onClick={() => setBulkDeleteModalOpen(false)}
                  disabled={isDeleting}
                >
                  Cancel
                </Button>
                <Button
                  onClick={handleConfirmBulkDelete}
                  disabled={isDeleting}
                  className="bg-rose-600 hover:bg-rose-700 text-white gap-2 font-semibold"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" /> Deleting {selectedTradeIds.length} Trades...
                    </>
                  ) : (
                    <>
                      <Trash2 className="w-4 h-4" /> Delete {selectedTradeIds.length} Trades
                    </>
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Safe Delete Modal: Delete All Trade Data */}
      {clearAllModalOpen && activeDashboard && (
        <SafeDeleteModal
          isOpen={clearAllModalOpen}
          onClose={() => setClearAllModalOpen(false)}
          onConfirm={async () => {
            await deleteAllTradeData();
            setSelectedTradeIds([]);
            setNotification({
              type: 'success',
              message: `All trade records in "${activeDashboard.name}" have been permanently deleted.`
            });
          }}
          title={`Clear All Trade Journal Data`}
          description={`You are about to permanently delete all ${trades.length} recorded trades in "${activeDashboard.name}".`}
          itemsToDelete={[
            `All ${trades.length} trade entries, notes, and screenshots in "${activeDashboard.name}"`,
            `All trade history and performance logs for this dashboard`,
            `Trade-derived win rate, P&L, drawdown, and KPIs for this dashboard`
          ]}
          itemsPreserved={[
            `Strategies in "${activeDashboard.name}" remain saved`,
            `Rules, Learnings, and Academy progress remain intact`,
            `Your other dashboards remain completely unaffected`
          ]}
          expectedConfirmationText="DELETE"
          confirmButtonLabel="Delete All Journal Data"
        />
      )}

      {/* Edit Trade Modal */}
      {editingTrade && (
        <TradeEditModal
          trade={editingTrade}
          isOpen={Boolean(editingTrade)}
          onClose={() => setEditingTrade(null)}
          onSaved={(updatedTrade) => {
            setEditingTrade(null);
            const statusCheck = getTradeCompleteness(updatedTrade);
            if (statusCheck.status !== 'Complete') {
              setReminderTrade(updatedTrade);
            } else {
              setNotification({
                type: 'success',
                message: `Trade ${updatedTrade.market} (${updatedTrade.direction}) updated and 100% complete!`
              });
            }
          }}
        />
      )}

      {/* Trade Detail Modal (Full 9-Section Deep View) */}
      {detailTrade && (
        <TradeDetailModal
          trade={detailTrade}
          isOpen={Boolean(detailTrade)}
          onClose={() => setDetailTrade(null)}
          onEditFullTrade={(t) => {
            setDetailTrade(null);
            setEditingTrade(t);
          }}
        />
      )}

      {/* Mobile Filter Bottom Sheet Drawer */}
      {isMobileFiltersOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-slate-950/60 backdrop-blur-xs flex items-end justify-center animate-in fade-in duration-150"
          onClick={() => setIsMobileFiltersOpen(false)}
        >
          <div
            className="w-full max-h-[85dvh] overflow-y-auto rounded-t-3xl bg-white dark:bg-[#161c2b] border-t border-slate-200 dark:border-white/[0.12] shadow-2xl flex flex-col animate-in slide-in-from-bottom duration-200"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Journal Filters"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.1] flex items-center justify-between sticky top-0 bg-white/95 dark:bg-[#161c2b]/95 backdrop-blur-md z-10">
              <div className="flex items-center gap-2">
                <Filter className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="font-bold text-slate-900 dark:text-slate-100 text-base">
                  Filter Journal Trades
                </h3>
                {activeFilterCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)]">
                    {activeFilterCount} active
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsMobileFiltersOpen(false)}
                className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
                aria-label="Close filters"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Completion Status
                </label>
                <select
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)]"
                  value={filterDataStatus}
                  onChange={(e) => setFilterDataStatus(e.target.value as any)}
                >
                  <option value="ALL">All Completeness (100%)</option>
                  <option value="COMPLETE">✓ Complete Trades Only</option>
                  <option value="MISSING">● Trades with Missing Data</option>
                  <option value="NEEDS_REVIEW">▲ Needs Review</option>
                  <option value="PARTIAL">● Partially Complete</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Setup Quality
                  </label>
                  <select
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)]"
                    value={filterSetupQuality}
                    onChange={(e) => setFilterSetupQuality(e.target.value)}
                  >
                    <option value="ALL">All Qualities</option>
                    <option value="A+">A+ Setups</option>
                    <option value="B">B Setups</option>
                    <option value="C">C Setups</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                    Direction
                  </label>
                  <select
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)]"
                    value={filterDirection}
                    onChange={(e) => setFilterDirection(e.target.value)}
                  >
                    <option value="ALL">All Directions</option>
                    <option value="BUY">BUY / Long</option>
                    <option value="SELL">SELL / Short</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Macro Catalyst
                </label>
                <select
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)]"
                  value={filterMacroCatalyst}
                  onChange={(e) => setFilterMacroCatalyst(e.target.value as any)}
                >
                  <option value="ALL">All Macro Contexts</option>
                  <option value="NEWS_ONLY">⚡ Linked News Catalyst Only</option>
                  <option value="NO_NEWS">Standard Sessions (No News)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Setup Pattern / Tag
                </label>
                <select
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)]"
                  value={filterTag}
                  onChange={(e) => setFilterTag(e.target.value)}
                >
                  <option value="ALL">All Setup Patterns / Tags</option>
                  {STANDARD_TRADE_TAGS.map(t => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
                  Account Source
                </label>
                <select
                  className="w-full h-11 rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#111622] text-slate-900 dark:text-slate-100 px-3 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] focus:border-[var(--accent)]"
                  value={filterAccount}
                  onChange={(e) => setFilterAccount(e.target.value)}
                >
                  <option value="ALL">All Accounts (Manual + MT5)</option>
                  <option value="MANUAL_ONLY">Manual Trades Only</option>
                  <option value="MT5_ALL">All MT5 Accounts</option>
                  {connectedAccounts.map(acc => (
                    <option key={acc.id} value={acc.id}>
                      MT5: {acc.accountName || acc.broker} ({acc.accountNumber})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-4 py-3.5 pb-[max(env(safe-area-inset-bottom,16px),16px)] border-t border-slate-200 dark:border-white/[0.1] bg-slate-50/90 dark:bg-[#141b2a]/95 flex items-center gap-3 sticky bottom-0">
              <Button
                type="button"
                variant="outline"
                onClick={resetAllFilters}
                className="flex-1 h-11 text-sm font-semibold"
              >
                Reset All
              </Button>
              <Button
                type="button"
                onClick={() => setIsMobileFiltersOpen(false)}
                className="flex-1 h-11 text-sm font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)]"
              >
                Apply Filters ({filteredTrades.length})
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Post-Save Completion Reminder Modal */}
      {reminderTrade && (
        <CompletionReminderModal
          trade={reminderTrade}
          isOpen={Boolean(reminderTrade)}
          onClose={() => setReminderTrade(null)}
          onCompleteNow={(t) => {
            setReminderTrade(null);
            setEditingTrade(t);
          }}
        />
      )}
    </div>
  );
}

interface TradeCardProps {
  trade: Trade;
  strategies: Strategy[];
  isSelected: boolean;
  onToggleSelect: () => void;
  onRequestDelete: () => void;
  onUpdateResult: (id: string, r: any) => void;
  onEdit: () => void;
  onViewDetails: () => void;
  index?: number;
}

const TradeCard: React.FC<TradeCardProps> = ({ 
  trade, 
  strategies, 
  isSelected,
  onToggleSelect,
  onRequestDelete,
  onUpdateResult,
  onEdit,
  onViewDetails,
  index = 0
}) => {
  const [expanded, setExpanded] = useState(false);
  const navigate = useNavigate();
  
  const completeness = getTradeCompleteness(trade);
  
  const strategyObj = strategies.find(s => s.id === trade.strategy || s.name === trade.strategy);
  const strategyDisplayName = strategyObj ? strategyObj.name : trade.strategy;

  const handleStrategyClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (strategyObj) {
      navigate(`/strategies/${strategyObj.id}`);
    }
  };

  const tone: PremiumCardTone = trade.result === 'WIN' ? 'green' : trade.result === 'LOSS' ? 'red' : 'neutral';

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 16, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.18, ease: 'easeOut' } }}
      transition={{ 
        duration: 0.34, 
        ease: [0.22, 1, 0.36, 1],
        delay: Math.min(index * 0.035, 0.35) 
      }}
      className={cn(
        "tv-premium-card tv-premium-card--striped tv-premium-card--glow rounded-2xl overflow-hidden transition-all duration-200",
        `tv-premium-card--${tone}`,
        isSelected && "ring-2 ring-[var(--accent-ring)] border-[var(--accent)]"
      )}
    >
      <div 
        className="tv-premium-card__content p-3.5 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3.5 md:gap-4 cursor-pointer bg-transparent"
        onClick={() => setExpanded(!expanded)}
      >
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 min-w-0 w-full md:w-auto md:min-w-[220px]">
          {/* Checkbox for bulk selection */}
          <div 
            className="p-1 cursor-pointer shrink-0 mt-0.5 sm:mt-0"
            onClick={(e) => {
              e.stopPropagation();
              onToggleSelect();
            }}
          >
            <input
              type="checkbox"
              checked={isSelected}
              onChange={(e) => {
                e.stopPropagation();
                onToggleSelect();
              }}
              className="rounded border-slate-300 dark:border-slate-600 accent-[var(--accent)] text-[var(--accent)] focus:ring-[var(--accent-ring)] w-4 h-4 cursor-pointer"
              aria-label={`Select trade ${trade.market}`}
            />
          </div>

          <div className={cn(
            "w-1.5 h-10 sm:h-12 rounded-full shrink-0",
            trade.direction === 'BUY' ? "bg-green-500" : "bg-red-500"
          )} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
              <span className="font-bold text-base sm:text-lg text-slate-900 dark:text-slate-100">{trade.market}</span>
              <Badge variant={trade.direction === 'BUY' ? 'success' : 'danger'}>{trade.direction}</Badge>
              {trade.tradeSource === 'mt5' && (
                <span 
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center gap-1"
                  title={`Imported from MT5: ${trade.brokerServer || ''} (Ticket #${trade.externalTradeId || ''})`}
                >
                  <Zap className="w-2.5 h-2.5" />
                  <span>MT5</span>
                </span>
              )}
              {(trade.tradeSource === 'mt5_screenshot' || trade.mt5ScreenshotUrl) && (
                <span 
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-1"
                  title={`Imported from MT5 Screenshot${trade.rawSymbol ? ` (${trade.rawSymbol})` : ''}`}
                >
                  <Camera className="w-2.5 h-2.5" />
                  <span>MT5 Vision</span>
                </span>
              )}
              {(trade.tradeSource === 'chart' || trade.chartContext) && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate(`/charts?symbol=${encodeURIComponent(trade.market)}&tradeId=${trade.id}`);
                  }}
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] flex items-center gap-1 hover:opacity-85 transition-opacity"
                  title="Chart Trade: Click to open in Charts"
                >
                  <LineChart className="w-2.5 h-2.5" />
                  <span>Chart Trade</span>
                </button>
              )}
              {(trade.newsEventName || trade.newsEventId) && (
                <span 
                  className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200 dark:border-purple-900/60 flex items-center gap-1"
                  title={`Macro Catalyst: ${trade.newsEventName || 'Linked Event'}`}
                >
                  <Newspaper className="w-2.5 h-2.5" />
                  <span className="max-w-[120px] truncate">{trade.newsEventName || 'Catalyst'}</span>
                </span>
              )}
            </div>
            <div className="flex items-center gap-x-2 gap-y-1.5 mt-1 flex-wrap">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {format(new Date(trade.date), 'MMM dd, yyyy')} {trade.time ? `• ${trade.time}` : ''}
              </span>
              
              {/* Completeness Status Badge with Interactive Popover */}
              <MissingInfoPopover
                completeness={completeness}
                onCompleteTrade={onEdit}
              />

              {trade.tags && trade.tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-1">
                  {trade.tags.slice(0, 3).map(tag => (
                    <span key={tag} className="text-[10px] px-1.5 py-0.2 bg-[var(--accent-soft)] text-[var(--accent)] rounded font-medium border border-[var(--accent-border)]">
                      #{tag}
                    </span>
                  ))}
                  {trade.tags.length > 3 && (
                    <span className="text-[10px] text-slate-400">+{trade.tags.length - 3}</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-4 sm:gap-x-8 gap-y-2.5 flex-1 w-full md:w-auto pt-2.5 md:pt-0 border-t border-slate-200/60 dark:border-white/[0.08] md:border-t-0">
          <div>
            <div className="text-[11px] sm:text-xs text-slate-400 font-medium uppercase tracking-wider">Entry</div>
            <div className="font-medium text-sm sm:text-base text-slate-900 dark:text-slate-100 font-mono">{trade.entry !== undefined ? trade.entry : '-'}</div>
          </div>
          <div>
            <div className="text-[11px] sm:text-xs text-slate-400 font-medium uppercase tracking-wider">Stop Loss</div>
            <div className="font-medium text-sm sm:text-base text-slate-900 dark:text-slate-100 font-mono">{trade.stopLoss !== undefined ? trade.stopLoss : '-'}</div>
          </div>
          <div>
            <div className="text-[11px] sm:text-xs text-slate-400 font-medium uppercase tracking-wider">Take Profit</div>
            <div className="font-medium text-sm sm:text-base text-slate-900 dark:text-slate-100 font-mono">{trade.takeProfit !== undefined ? trade.takeProfit : '-'}</div>
          </div>
          <div>
            <div className="text-[11px] sm:text-xs text-slate-400 font-medium uppercase tracking-wider">R:R</div>
            <div className="font-medium text-sm sm:text-base text-slate-900 dark:text-slate-100 font-mono">{trade.rrRatio ? `1 : ${trade.rrRatio}` : '-'}</div>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 justify-between w-full md:w-auto pt-2.5 md:pt-0 border-t border-slate-200/60 dark:border-white/[0.08] md:border-t-0">
          <div className="text-left md:text-right min-w-0 md:min-w-[90px]">
            {trade.result === 'PENDING' ? (
              <div className="text-xs font-semibold text-yellow-700 dark:text-yellow-400 bg-yellow-50 dark:bg-yellow-950/40 px-2.5 py-1 rounded-full border border-yellow-200 dark:border-yellow-900 inline-block">PENDING</div>
            ) : trade.pnl !== undefined ? (
               <div className={cn("font-bold text-base font-mono", trade.pnl > 0 ? "text-emerald-600 dark:text-emerald-400" : (trade.pnl < 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-500"))}>
                 {trade.pnl > 0 ? '+' : ''}{formatCurrency(trade.pnl)}
               </div>
            ) : (
              <div className="text-xs text-slate-400">Result Pending</div>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Primary [Edit Trade] Button */}
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              className="h-9 sm:h-8 px-2.5 gap-1 text-xs font-semibold text-[var(--accent)] border-[var(--accent-border)] hover:bg-[var(--accent-soft)]"
              title="Edit all fields of this trade"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>Edit</span>
            </Button>

            {/* Quick [Details] Button */}
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation();
                onViewDetails();
              }}
              className="h-9 sm:h-8 px-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.08]"
              title="View full trade details"
            >
              <Eye className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Details</span>
            </Button>

            {/* Quick delete icon button */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onRequestDelete();
              }}
              className="p-2 sm:p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
              title="Delete this trade"
              aria-label="Delete trade record"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <ChevronDown className={cn("w-4 h-4 text-slate-400 transition-transform", expanded && "rotate-180")} />
          </div>
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            key={`expanded-content-${trade.id}`}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="p-3.5 sm:p-5 border-t border-slate-200/60 dark:border-white/[0.1] bg-slate-50/85 dark:bg-[#141b2a]/90 backdrop-blur-xs space-y-4 sm:space-y-5">
          {/* Quick Actions & Status Strip in Expanded View */}
          <div className="p-3.5 bg-white/85 dark:bg-[#1a2234]/90 backdrop-blur-md border border-slate-200/80 dark:border-white/[0.1] rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3">
              <div className={cn(
                "w-9 h-9 rounded-lg flex items-center justify-center font-bold text-xs shrink-0",
                completeness.status === 'Complete'
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                  : completeness.status === 'Needs Review'
                  ? "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
              )}>
                {completeness.percentage}%
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Trade Completeness: {completeness.status}
                  </span>
                  {trade.auditHistory && trade.auditHistory.length > 0 && (
                    <span className="text-[10px] bg-slate-100 dark:bg-[#232b40] text-slate-600 dark:text-slate-300 px-1.5 py-0.5 rounded font-mono">
                      {trade.auditHistory.length} edit audit{trade.auditHistory.length > 1 ? 's' : ''}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {completeness.missingItems.length === 0 
                    ? 'All standard journal fields completed.' 
                    : `Missing: ${completeness.missingItems.map(m => m.label).join(', ')}`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  navigate(`/charts?symbol=${encodeURIComponent(trade.market)}&tradeId=${trade.id}`);
                }}
                className="gap-1.5 text-xs font-semibold text-[var(--accent)] border-[var(--accent-border)] hover:bg-[var(--accent-soft)] h-9 sm:h-8"
                title="Open this trade in the interactive chart"
              >
                <LineChart className="w-3.5 h-3.5" />
                <span>Open in Charts</span>
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  onViewDetails();
                }}
                className="gap-1.5 text-xs font-semibold h-9 sm:h-8"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Full Inspection</span>
              </Button>
              <Button
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit();
                }}
                className="gap-1.5 text-xs font-semibold bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] h-9 sm:h-8"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Trade</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4 pb-4 border-b border-slate-200 dark:border-white/[0.08]">
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Risk Amount</h4>
                <div className="font-medium text-slate-900 dark:text-slate-100">{trade.risk ? formatCurrency(trade.risk) : '-'}</div>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider mb-1">Position Size</h4>
                <div className="font-medium text-slate-900 dark:text-slate-100">{trade.positionSize || '-'}</div>
              </div>
            </div>

            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Context</h4>
              <div className="text-sm text-slate-600 dark:text-slate-400 flex flex-wrap gap-2 mb-2">
                {trade.session && <Badge variant="neutral">{trade.session}</Badge>}
                {trade.timeframe && <Badge variant="neutral">{trade.timeframe}</Badge>}
                {trade.marketCondition && <Badge variant="neutral">{trade.marketCondition}</Badge>}
              </div>
              <div className="text-sm text-slate-600 dark:text-slate-400 mt-2">
                {strategyDisplayName ? (
                  <div className="flex items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Strategy:</span>
                    {strategyObj ? (
                      <button 
                        onClick={handleStrategyClick}
                        className="font-medium text-[var(--accent)] hover:opacity-85 hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        {strategyDisplayName} <ArrowRight className="w-3 h-3" />
                      </button>
                    ) : (
                      <span className="font-medium text-slate-700 dark:text-slate-300">{strategyDisplayName}</span>
                    )}
                  </div>
                ) : (
                  <span className="text-slate-500 dark:text-slate-400">No strategy specified.</span>
                )}

                {trade.newsEventName && (
                  <div className="mt-2.5 pt-2 border-t border-slate-100 dark:border-white/[0.08] flex flex-wrap items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1 text-xs">
                      <Newspaper className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Macro Catalyst:
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/news?tab=calendar&eventId=${trade.newsEventId || ''}`);
                      }}
                      className="text-xs font-semibold text-[var(--accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      {trade.newsEventName}
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    {trade.newsImpact && (
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                        trade.newsImpact === 'HIGH' ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-400' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {trade.newsImpact}
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">Emotions</h4>
              <div className="flex flex-wrap gap-1.5">
                {trade.emotions?.length ? trade.emotions.map(e => (
                  <Badge key={e} variant="neutral" className="bg-white dark:bg-[#232b40]">{e}</Badge>
                )) : <span className="text-sm text-slate-500 dark:text-slate-400">None recorded</span>}
              </div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-1">General Notes</h4>
              <div className="text-sm text-slate-600 dark:text-slate-300">{trade.notes || "No notes provided."}</div>
            </div>
          </div>
          <div className="space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-red-700 dark:text-red-400 mb-1 flex items-center gap-1">
                <X className="w-4 h-4" /> Mistakes
              </h4>
              <div className="text-sm text-slate-600 dark:text-slate-300 bg-red-50/50 dark:bg-red-950/25 p-3 rounded-xl border border-red-100 dark:border-red-900/40">{trade.mistake || "No mistakes recorded."}</div>
            </div>
            <div>
              <h4 className="text-sm font-semibold text-green-700 dark:text-green-400 mb-1 flex items-center gap-1">
                <Check className="w-4 h-4" /> Learnings
              </h4>
              <div className="text-sm text-slate-600 dark:text-slate-300 bg-green-50/50 dark:bg-green-950/25 p-3 rounded-xl border border-green-100 dark:border-green-900/40">{trade.learning || "No learnings recorded."}</div>
            </div>
            
            {(!trade.result || trade.result === 'PENDING') && (
              <div className="pt-4 border-t border-slate-200 dark:border-white/[0.08]">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">Mark Result</h4>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" className="text-green-600 border-green-200 hover:bg-green-50 flex-1 sm:flex-none" onClick={(e) => { e.stopPropagation(); onUpdateResult(trade.id, 'WIN'); }}>WIN</Button>
                  <Button size="sm" variant="outline" className="text-red-600 border-red-200 hover:bg-red-50 flex-1 sm:flex-none" onClick={(e) => { e.stopPropagation(); onUpdateResult(trade.id, 'LOSS'); }}>LOSS</Button>
                  <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={(e) => { e.stopPropagation(); onUpdateResult(trade.id, 'BREAK EVEN'); }}>BE</Button>
                </div>
              </div>
            )}

            {/* In-Card Delete Action */}
            <div className="pt-3 flex items-center justify-end">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onRequestDelete();
                }}
                className="px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Trade Record</span>
              </button>
            </div>
          </div>
        </div>

          {/* Trade Ecosystem Actions */}
          <div className="md:col-span-2 pt-4 border-t border-slate-200 dark:border-white/[0.08]">
            <div className="p-3.5 bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 rounded-lg bg-[var(--accent)] text-[var(--accent-foreground)] shrink-0">
                  <ShieldAlert className="w-4 h-4" />
                </div>
                <div>
                  <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100">
                    Trade Ecosystem Actions (Trade #{trade.id.slice(-6)})
                  </h5>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Single source of truth: analyze this trade without creating duplicate records.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/learning-rules?tab=rules', {
                      state: {
                        prefilledRule: {
                          text: `[Trade ${trade.market} Protocol] ${trade.learning || trade.mistake || 'Enforce planned invalidation and 1% risk limit.'}`,
                          category: 'Execution',
                          priority: 'Important'
                        }
                      }
                    });
                  }}
                  className="px-2.5 py-2 sm:py-1.5 rounded-lg bg-white dark:bg-[#1e263a] hover:bg-slate-100 dark:hover:bg-[#27314a] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/[0.12] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600" />
                  <span>Create Rule from Trade</span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    navigate('/calculator', {
                      state: {
                        prefill: {
                          symbol: trade.market,
                          direction: trade.direction,
                          entryPrice: trade.entry ? trade.entry.toString() : '',
                          stopLossPrice: trade.stopLoss ? trade.stopLoss.toString() : '',
                          takeProfitPrice: trade.takeProfit ? trade.takeProfit.toString() : '',
                          riskPercent: trade.riskPercent ? trade.riskPercent.toString() : '1.0'
                        }
                      }
                    });
                  }}
                  className="px-2.5 py-2 sm:py-1.5 rounded-lg bg-white dark:bg-[#1e263a] hover:bg-slate-100 dark:hover:bg-[#27314a] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-white/[0.12] text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Calculator className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Practice in Risk Calculator</span>
                </button>
              </div>
            </div>
          </div>

          {trade.screenshot && (
            <div className="md:col-span-2 pt-4 border-t border-slate-200 dark:border-white/[0.08]">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Chart Screenshot</h4>
              <img src={trade.screenshot} alt="Trade chart screenshot" className="w-full max-w-4xl rounded-lg border border-slate-200 dark:border-white/[0.1] shadow-sm object-contain bg-white dark:bg-[#161c2b]" />
            </div>
          )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
