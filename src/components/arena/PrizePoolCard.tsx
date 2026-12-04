import React, { useState } from 'react';
import { Award, CheckCircle2, Clock, Gift, Pencil, Sparkles, Trophy, Users } from 'lucide-react';
import { PremiumCard } from '@/components/ui/PremiumCard';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatCurrencyWithSymbol } from '@/lib/competitionRuleEngine';
import { resolveCompetitionImageAccess } from '@/lib/competitionImageStorage';
import type { Arena, PrizeFulfillmentStatus, PrizePoolConfig, PrizeType } from '@/types';

const PRIZE_TYPE_LABELS: Record<PrizeType, string> = {
  cash: 'Cash Prize',
  physical_item: 'Physical Item',
  food_gift: 'Food / Gift',
  recognition: 'Recognition / Badge',
  custom: 'Custom Reward',
};

const FULFILLMENT_LABELS: Record<PrizeFulfillmentStatus, { label: string; className: string }> = {
  pending: {
    label: 'Pending',
    className: 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600/60',
  },
  awarded: {
    label: 'Awarded',
    className: 'bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-200 border-sky-400/40',
  },
  fulfilled: {
    label: 'Fulfilled',
    className: 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border-emerald-400/40',
  },
};

export function formatPrizePoolSummary(prizePool?: PrizePoolConfig, fallbackCurrency = 'USD'): string {
  if (!prizePool || !prizePool.enabled || !prizePool.title?.trim()) return '';
  const parts: string[] = [];
  if (typeof prizePool.amount === 'number' && prizePool.amount > 0) {
    parts.push(formatCurrencyWithSymbol(prizePool.amount, prizePool.currency || fallbackCurrency));
  }
  parts.push(PRIZE_TYPE_LABELS[prizePool.prizeType] || 'Custom Reward');
  if (prizePool.winnerCount && prizePool.winnerCount > 1) {
    parts.push(`${prizePool.winnerCount} Winners`);
  }
  return parts.join(' • ');
}

interface PrizePoolCardProps {
  arena: Arena;
  isHost: boolean;
  onEdit: () => void;
  onUpdateFulfillment?: (status: PrizeFulfillmentStatus) => Promise<void>;
  variant?: 'card' | 'banner';
}

export function PrizePoolCard({
  arena,
  isHost,
  onEdit,
  onUpdateFulfillment,
  variant = 'card',
}: PrizePoolCardProps) {
  const prizePool = arena.prizePool;
  const [pendingStatus, setPendingStatus] = useState<PrizeFulfillmentStatus | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [imageBroken, setImageBroken] = useState(false);
  const [resolvedPrizeImageUrl, setResolvedPrizeImageUrl] = useState<string | null>(
    prizePool?.imageUrl && !prizePool.imageUrl.startsWith('blob:') ? prizePool.imageUrl : null
  );

  React.useEffect(() => {
    setImageBroken(false);
    const fallback = prizePool?.imageUrl && !prizePool.imageUrl.startsWith('blob:') ? prizePool.imageUrl : null;
    if (!prizePool?.imageStoragePath || !arena.id) {
      setResolvedPrizeImageUrl(fallback);
      return;
    }
    let cancelled = false;
    resolveCompetitionImageAccess(arena.id, prizePool.imageStoragePath, fallback)
      .then((url) => {
        if (!cancelled) setResolvedPrizeImageUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedPrizeImageUrl(fallback);
      });
    return () => {
      cancelled = true;
    };
  }, [arena.id, prizePool?.imageStoragePath, prizePool?.imageUrl]);

  const hasPrize = Boolean(prizePool && prizePool.enabled && prizePool.title?.trim());

  if (!hasPrize) {
    return (
      <PremiumCard tone="gold" striped={true} glow={false} className={variant === 'banner' ? 'p-4 sm:p-5' : 'p-4'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 dark:bg-amber-400/15 border border-amber-400/40 dark:border-amber-300/35 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Trophy className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/15 border border-amber-400/35 dark:border-amber-300/30 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold uppercase tracking-wider">
                  Prize Pool
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white mt-1">
                No Prize Pool Configured
              </h3>
              <p className="text-xs text-slate-600 dark:text-amber-100/75">
                {isHost
                  ? 'Configure a cash prize, physical item, gift, or recognition reward for this competition.'
                  : 'This competition currently runs for official leaderboard ranking and prestige.'}
              </p>
            </div>
          </div>
          {isHost && (
            <Button
              type="button"
              size="sm"
              onClick={onEdit}
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-xs gap-1.5 cursor-pointer shrink-0"
            >
              <Trophy className="w-3.5 h-3.5" />
              Configure Prize Pool
            </Button>
          )}
        </div>
      </PremiumCard>
    );
  }

  const activePrize = prizePool!;
  const fulfillmentMeta = FULFILLMENT_LABELS[activePrize.fulfillmentStatus || 'pending'];
  const currency = activePrize.currency || arena.currency || 'USD';

  const handleConfirmFulfillment = async () => {
    if (!pendingStatus || !onUpdateFulfillment) return;
    setUpdatingStatus(true);
    try {
      await onUpdateFulfillment(pendingStatus);
      setPendingStatus(null);
    } finally {
      setUpdatingStatus(false);
    }
  };

  return (
    <>
      <PremiumCard tone="gold" striped={true} glow={true} className={variant === 'banner' ? 'p-5 sm:p-6' : 'p-4 sm:p-5'}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            {resolvedPrizeImageUrl && !resolvedPrizeImageUrl.startsWith('blob:') && !imageBroken ? (
              <img
                src={resolvedPrizeImageUrl}
                alt={activePrize.title}
                onError={() => setImageBroken(true)}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-amber-400/40 dark:border-amber-300/40 shadow-md shrink-0 bg-slate-100 dark:bg-black/30"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-amber-500/15 dark:bg-amber-400/20 border border-amber-400/40 dark:border-amber-300/40 text-amber-600 dark:text-amber-300 flex items-center justify-center shrink-0">
                <Trophy className="w-6 h-6" />
              </div>
            )}

            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 dark:bg-amber-400/20 border border-amber-400/40 dark:border-amber-300/40 text-amber-800 dark:text-amber-200 text-[10px] font-extrabold uppercase tracking-wider">
                  <Sparkles className="w-3 h-3" />
                  Prize Pool
                </span>
                <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-amber-100 text-[10px] font-semibold">
                  {PRIZE_TYPE_LABELS[activePrize.prizeType] || 'Custom Reward'}
                </span>
                <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${fulfillmentMeta.className}`}>
                  {fulfillmentMeta.label}
                </span>
                {activePrize.winnerCount && activePrize.winnerCount > 1 && (
                  <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-200/90 font-semibold">
                    <Users className="w-3 h-3" />
                    Top {activePrize.winnerCount}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5">
                <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white leading-snug">
                  {activePrize.title}
                </h3>
                {typeof activePrize.amount === 'number' && activePrize.amount > 0 && (
                  <span className="text-sm sm:text-base font-mono font-black text-amber-700 dark:text-amber-300">
                    {formatCurrencyWithSymbol(activePrize.amount, currency)}
                  </span>
                )}
              </div>

              {activePrize.description && (
                <p className="text-xs text-slate-600 dark:text-amber-100/85 leading-relaxed max-w-2xl">
                  {activePrize.description}
                </p>
              )}

              {activePrize.rankAllocation && activePrize.rankAllocation.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {activePrize.rankAllocation.map((alloc) => (
                    <span
                      key={alloc.rank}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50/90 dark:bg-black/35 border border-amber-300/60 dark:border-amber-300/25 text-[11px] text-slate-800 dark:text-amber-100"
                    >
                      <Award className="w-3 h-3 text-amber-600 dark:text-amber-300 shrink-0" />
                      <strong className="text-amber-700 dark:text-amber-300">{alloc.label || `#${alloc.rank}`}:</strong>
                      <span>{alloc.reward}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Host Controls */}
          {isHost && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {onUpdateFulfillment && (
                <div className="inline-flex items-center rounded-xl bg-slate-100 dark:bg-black/35 border border-slate-200 dark:border-white/10 p-1 gap-1">
                  {(['pending', 'awarded', 'fulfilled'] as PrizeFulfillmentStatus[]).map((st) => {
                    const isActive = (activePrize.fulfillmentStatus || 'pending') === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => {
                          if (!isActive) setPendingStatus(st);
                        }}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold capitalize transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-amber-400 text-slate-950'
                            : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-white dark:hover:bg-white/10'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onEdit}
                className="h-8 text-xs gap-1.5 border-amber-400/50 dark:border-amber-300/40 bg-white dark:bg-black/30 text-amber-800 dark:text-amber-100 hover:bg-amber-50 dark:hover:bg-amber-400/20 cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Edit Prize</span>
              </Button>
            </div>
          )}
        </div>
      </PremiumCard>

      <ConfirmDialog
        isOpen={Boolean(pendingStatus)}
        onClose={() => setPendingStatus(null)}
        onConfirm={handleConfirmFulfillment}
        isLoading={updatingStatus}
        title="Update Prize Fulfillment Status?"
        message={
          <>
            Mark prize <strong>{activePrize.title}</strong> as{' '}
            <strong className="capitalize">{pendingStatus}</strong>?
          </>
        }
        note="Fulfillment status is host-confirmed and logged in the competition audit trail."
        confirmLabel="Confirm Status"
        variant="default"
      />
    </>
  );
}
