import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Trophy, Volume2, VolumeX, Sparkles, CheckCircle2, Gift, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { UserAvatar } from '@/components/UserAvatar';
import {
  isWinnerCelebrationSoundEnabled,
  playWinnerCelebrationFanfare,
  setWinnerCelebrationSoundEnabled,
} from '@/lib/celebrationAudio';
import { resolveCompetitionImageAccess } from '@/lib/competitionImageStorage';
import type { VerifiedWinnerEvent } from '@/types';
import { format } from 'date-fns';

interface WinnerCelebrationModalProps {
  isOpen: boolean;
  winnerEvent: VerifiedWinnerEvent | null;
  onClose: () => void;
}

const PETAL_COLORS = ['#f59e0b', '#fbbf24', '#f472b6', '#fb7185', '#fde68a', '#34d399', '#60a5fa'];

export function WinnerCelebrationModal({
  isOpen,
  winnerEvent,
  onClose,
}: WinnerCelebrationModalProps) {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isWinnerCelebrationSoundEnabled());
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [resolvedPrizeImageUrl, setResolvedPrizeImageUrl] = useState<string | null>(
    winnerEvent?.prizeImageUrl && !winnerEvent.prizeImageUrl.startsWith('blob:')
      ? winnerEvent.prizeImageUrl
      : null
  );

  useEffect(() => {
    const fallback =
      winnerEvent?.prizeImageUrl && !winnerEvent.prizeImageUrl.startsWith('blob:')
        ? winnerEvent.prizeImageUrl
        : null;
    if (!winnerEvent?.competitionId || !winnerEvent?.prizeImageStoragePath) {
      setResolvedPrizeImageUrl(fallback);
      return;
    }
    let cancelled = false;
    resolveCompetitionImageAccess(
      winnerEvent.competitionId,
      winnerEvent.prizeImageStoragePath,
      fallback
    )
      .then((url) => {
        if (!cancelled) setResolvedPrizeImageUrl(url);
      })
      .catch(() => {
        if (!cancelled) setResolvedPrizeImageUrl(fallback);
      });
    return () => {
      cancelled = true;
    };
  }, [winnerEvent?.competitionId, winnerEvent?.prizeImageStoragePath, winnerEvent?.prizeImageUrl]);

  const reducedMotion = useMemo(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  // Pre-generate deterministic falling flower petals, confetti ribbons & gold sparkles
  const particles = useMemo(() => {
    return Array.from({ length: 36 }, (_, idx) => {
      const kind = idx % 3 === 0 ? 'petal' : idx % 3 === 1 ? 'confetti' : 'sparkle';
      return {
        id: idx,
        leftPct: ((idx * 37) % 94) + 3,
        delaySec: ((idx * 11) % 28) / 10,
        durationSec: 4.0 + ((idx * 7) % 26) / 10,
        sizePx: kind === 'petal' ? 12 : kind === 'confetti' ? 9 : 6,
        color: PETAL_COLORS[idx % PETAL_COLORS.length],
        kind,
        rotateDeg: (idx * 47) % 360,
        driftPx: (idx % 2 === 0 ? 1 : -1) * (18 + (idx % 16)),
      };
    });
  }, []);

  useEffect(() => {
    if (!isOpen || !winnerEvent) return;
    let cancelled = false;

    if (soundEnabled && !reducedMotion) {
      playWinnerCelebrationFanfare(false).then((played) => {
        if (!cancelled && !played) {
          setAudioBlocked(true);
        }
      });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, winnerEvent?.eventId, soundEnabled, reducedMotion, onClose]);

  const handleToggleSound = async () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    setWinnerCelebrationSoundEnabled(next);
    if (next) {
      const played = await playWinnerCelebrationFanfare(true);
      setAudioBlocked(!played);
    } else {
      setAudioBlocked(false);
    }
  };

  if (!isOpen || !winnerEvent) return null;

  const modalContent = (
    <div
      className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tv-winner-celebration-title"
      onClick={onClose}
    >
      {/* Tasteful Flower Petals, Confetti & Gold Sparkles Overlay (Disabled for prefers-reduced-motion) */}
      {!reducedMotion && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
          <style>{`
            @keyframes tv-petal-fall {
              0% { transform: translateY(-10vh) translateX(0px) rotate(0deg); opacity: 0; }
              12% { opacity: 0.92; }
              85% { opacity: 0.85; }
              100% { transform: translateY(108vh) translateX(28px) rotate(360deg); opacity: 0; }
            }
            @keyframes tv-trophy-float {
              0%, 100% { transform: translateY(0px) scale(1); }
              50% { transform: translateY(-5px) scale(1.04); }
            }
          `}</style>
          {particles.map((p) => (
            <span
              key={p.id}
              style={{
                position: 'absolute',
                top: '-24px',
                left: `${p.leftPct}%`,
                width: `${p.sizePx}px`,
                height:
                  p.kind === 'petal'
                    ? `${Math.round(p.sizePx * 1.45)}px`
                    : p.kind === 'confetti'
                    ? `${Math.round(p.sizePx * 0.55)}px`
                    : `${p.sizePx}px`,
                backgroundColor: p.color,
                borderRadius:
                  p.kind === 'petal'
                    ? '65% 35% 65% 35% / 55% 45% 55% 45%'
                    : p.kind === 'confetti'
                    ? '2px'
                    : '9999px',
                boxShadow: p.kind === 'sparkle' ? `0 0 10px ${p.color}` : 'none',
                animation: `tv-petal-fall ${p.durationSec}s ease-in-out ${p.delaySec}s infinite`,
                transform: `rotate(${p.rotateDeg}deg)`,
              }}
            />
          ))}
        </div>
      )}

      {/* Main Responsive Winner Card */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-10 w-full max-w-lg rounded-3xl border border-amber-400/40 bg-gradient-to-b from-slate-900 via-slate-950 to-slate-950 text-white shadow-[0_24px_80px_rgba(245,158,11,0.28)] overflow-hidden animate-in zoom-in-95 duration-200"
      >
        {/* Subtle top gold stripe accent */}
        <div className="h-1.5 w-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500" />

        {/* Top Control Row */}
        <div className="flex items-center justify-between px-5 pt-4">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-amber-300 text-[10px] font-extrabold uppercase tracking-wider">
            <Sparkles className="w-3 h-3" />
            Verified Final Winner
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSound}
              title={soundEnabled ? 'Mute celebration sound' : 'Play celebration sound'}
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4 text-amber-300" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close winner celebration"
              className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="px-6 pb-6 pt-3 text-center space-y-5">
          {/* Animated Trophy + Winner Avatar */}
          <div className="relative flex flex-col items-center">
            <div
              style={reducedMotion ? undefined : { animation: 'tv-trophy-float 2.6s ease-in-out infinite' }}
              className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-300 via-amber-400 to-amber-600 text-slate-950 flex items-center justify-center shadow-lg shadow-amber-500/30 mb-3"
            >
              <Trophy className="w-6 h-6 stroke-[2.2]" />
            </div>

            <div className="relative">
              <div className="p-1 rounded-full bg-gradient-to-tr from-amber-500 via-yellow-300 to-amber-500 shadow-lg shadow-amber-500/25">
                <UserAvatar
                  avatarUrl={winnerEvent.winnerAvatar}
                  size="xl"
                  className="border-2 border-slate-950"
                />
              </div>
              <span className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black shadow">
                #1
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-widest text-amber-300/90">
              {winnerEvent.competitionName}
            </p>
            <h2
              id="tv-winner-celebration-title"
              className="text-2xl sm:text-3xl font-black tracking-tight text-white"
            >
              {winnerEvent.winnerName}
            </h2>
            <p className="text-xs text-slate-300">
              Finalized on {format(new Date(winnerEvent.finalizedAt || Date.now()), 'MMM d, yyyy • HH:mm')}
            </p>
          </div>

          {/* Verified Result Metrics */}
          <div className="grid grid-cols-3 gap-2.5 bg-white/[0.04] border border-white/[0.08] rounded-2xl p-3.5">
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Return</span>
              <span className="text-sm sm:text-base font-mono font-black text-emerald-300">
                {winnerEvent.returnPct >= 0 ? `+${winnerEvent.returnPct.toFixed(2)}%` : `${winnerEvent.returnPct.toFixed(2)}%`}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Result</span>
              <span className="text-sm sm:text-base font-mono font-black text-white truncate block">
                {winnerEvent.verifiedResultLabel}
              </span>
            </div>
            <div>
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Total R</span>
              <span className="text-sm sm:text-base font-mono font-black text-sky-300">
                {winnerEvent.totalR >= 0 ? `+${winnerEvent.totalR}R` : `${winnerEvent.totalR}R`}
              </span>
            </div>
          </div>

          {/* Winning Criteria Satisfied */}
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-4 py-3 text-left flex items-start gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <div className="text-xs space-y-0.5 min-w-0">
              <div className="font-bold text-emerald-200">
                Criteria Met: {winnerEvent.winningCriteria}
              </div>
              <p className="text-emerald-100/80 leading-relaxed">
                {winnerEvent.criteriaSatisfied}
              </p>
            </div>
          </div>

          {/* Prize Pool Highlight (if configured) */}
          {(winnerEvent.prizeTitle || (resolvedPrizeImageUrl && !resolvedPrizeImageUrl.startsWith('blob:'))) && (
            <div className="rounded-xl bg-amber-500/12 border border-amber-400/35 px-4 py-3 text-left flex items-center gap-3">
              {resolvedPrizeImageUrl && !resolvedPrizeImageUrl.startsWith('blob:') ? (
                <img
                  src={resolvedPrizeImageUrl}
                  alt={winnerEvent.prizeTitle || 'Prize Reward'}
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                  className="w-12 h-12 rounded-xl object-cover border border-amber-300/40 shrink-0"
                />
              ) : (
                <Gift className="w-4 h-4 text-amber-300 shrink-0" />
              )}
              <div className="text-xs space-y-0.5 min-w-0">
                <div className="font-bold text-amber-200">
                  Prize Pool: {winnerEvent.prizeTitle || 'Official Competition Reward'}
                </div>
                {winnerEvent.prizeSummary && (
                  <p className="text-amber-100/80 leading-relaxed">{winnerEvent.prizeSummary}</p>
                )}
              </div>
            </div>
          )}

          {audioBlocked && soundEnabled && (
            <button
              type="button"
              onClick={() => {
                playWinnerCelebrationFanfare(true).then((ok) => setAudioBlocked(!ok));
              }}
              className="text-[11px] font-semibold text-amber-300 hover:underline cursor-pointer"
            >
              Tap to play victory chime
            </button>
          )}

          <div className="pt-1">
            <Button
              type="button"
              onClick={onClose}
              className="w-full h-11 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400 hover:brightness-105 text-slate-950 font-black text-sm rounded-xl shadow-lg shadow-amber-500/20 cursor-pointer"
            >
              Celebrate & Continue
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
