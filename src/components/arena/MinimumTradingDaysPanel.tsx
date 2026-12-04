import React, { useMemo } from 'react';
import { CalendarDays, CheckCircle2, Clock, ShieldAlert, AlertTriangle } from 'lucide-react';
import {
  calculateParticipantTradingDays,
  evaluateParticipantEligibility,
  resolveMinimumTradingDaysRule,
  resolveCompetitionTimezone,
} from '@/lib/minimumTradingDays';
import type { Arena, ArenaMember, CompetitionTrade } from '@/types';

interface MinimumTradingDaysPanelProps {
  arena: Arena;
  trades: CompetitionTrade[];
  members: ArenaMember[];
  currentUserId?: string;
  isHost: boolean;
}

export function MinimumTradingDaysPanel({
  arena,
  trades,
  members,
  currentUserId,
  isHost,
}: MinimumTradingDaysPanelProps) {
  const rule = useMemo(() => resolveMinimumTradingDaysRule(arena), [arena]);
  const timezone = useMemo(() => resolveCompetitionTimezone(arena.timezone), [arena.timezone]);

  const currentProgress = useMemo(() => {
    if (!currentUserId) return null;
    return calculateParticipantTradingDays(trades, arena, currentUserId);
  }, [trades, arena, currentUserId]);

  const currentMember = useMemo(
    () => members.find((m) => m.userId === currentUserId) || (currentUserId ? arena.members?.[currentUserId] : null),
    [members, arena.members, currentUserId]
  );

  const currentEligibility = useMemo(() => {
    if (!currentMember) return null;
    return evaluateParticipantEligibility(arena, currentMember, trades);
  }, [arena, currentMember, trades]);

  const participantRows = useMemo(() => {
    return members.map((member) => evaluateParticipantEligibility(arena, member, trades));
  }, [arena, members, trades]);

  if (!rule.enabled) {
    return null;
  }

  const pct =
    currentProgress && rule.requiredDays > 0
      ? Math.min(100, Math.round((currentProgress.completedTradingDays / rule.requiredDays) * 100))
      : 0;

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center shrink-0">
            <CalendarDays className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Minimum Trading Days Rule
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Unique eligible calendar dates in <span className="font-mono font-semibold">{timezone}</span> • Multiple trades on the same date count as 1 day
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] text-xs font-bold font-mono">
          Required: {rule.requiredDays} Day{rule.requiredDays === 1 ? '' : 's'}
        </span>
      </div>

      {/* Participant Personal Progress */}
      {currentProgress && currentEligibility && (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100">
                {currentProgress.completedTradingDays} / {rule.requiredDays} Trading Days Completed
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {currentProgress.isMet
                  ? 'Minimum trading days requirement satisfied.'
                  : `${currentProgress.remainingTradingDays} More Trading Day${currentProgress.remainingTradingDays === 1 ? '' : 's'} Required`}
              </div>
            </div>

            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                currentEligibility.eligibilityStatus === 'Eligible' || currentProgress.isMet
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                  : currentEligibility.eligibilityStatus === 'Target Achieved — Eligibility Pending'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35'
                  : currentEligibility.eligibilityStatus === 'Disqualified' ||
                    currentEligibility.eligibilityStatus === 'Not Eligible — Minimum Trading Days Not Completed'
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              {currentProgress.isMet ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : currentEligibility.eligibilityStatus === 'Target Achieved — Eligibility Pending' ? (
                <AlertTriangle className="w-3.5 h-3.5" />
              ) : (
                <Clock className="w-3.5 h-3.5" />
              )}
              <span>{currentEligibility.eligibilityStatus}</span>
            </span>
          </div>

          {/* Progress Bar */}
          <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                currentProgress.isMet ? 'bg-emerald-500' : 'bg-[var(--accent)]'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {currentProgress.qualifyingTradingDates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-slate-500 font-medium mr-1">Qualifying dates:</span>
              {currentProgress.qualifyingTradingDates.map((d) => (
                <span
                  key={d}
                  className="px-2 py-0.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-slate-700 dark:text-slate-300"
                >
                  {d}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Host Participant-Wise Progress Table */}
      {isHost && participantRows.length > 0 && (
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Host View — Participant Trading Days Progress
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-400 uppercase font-semibold">
                  <th className="pb-2 pr-3">Participant</th>
                  <th className="pb-2 pr-3 text-right">Days</th>
                  <th className="pb-2 pr-3">Qualifying Dates</th>
                  <th className="pb-2 text-right">Eligibility</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {participantRows.map((row) => (
                  <tr key={row.userId}>
                    <td className="py-2.5 pr-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {row.member.displayName || 'Trader'}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono font-bold whitespace-nowrap">
                      <span className={row.tradingDays.isMet ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-700 dark:text-slate-300'}>
                        {row.tradingDays.completedTradingDays} / {rule.requiredDays}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-[11px] font-mono text-slate-500">
                      {row.tradingDays.qualifyingTradingDates.length > 0
                        ? row.tradingDays.qualifyingTradingDates.join(', ')
                        : '—'}
                    </td>
                    <td className="py-2.5 text-right whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          row.eligibilityStatus === 'Eligible'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : row.eligibilityStatus === 'Target Achieved — Eligibility Pending'
                            ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            : row.eligibilityStatus === 'Disqualified' ||
                              row.eligibilityStatus === 'Not Eligible — Minimum Trading Days Not Completed'
                            ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {row.eligibilityStatus === 'Disqualified' && <ShieldAlert className="w-3 h-3" />}
                        {row.eligibilityStatus}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
