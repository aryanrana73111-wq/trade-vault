import React, { useEffect, useState } from 'react';
import { Trophy, Lock, Globe } from 'lucide-react';
import type { Arena } from '@/types';
import { resolveCompetitionVisibility } from '@/lib/arenaVisibility';
import { resolveCompetitionImageAccess } from '@/lib/competitionImageStorage';

interface CompetitionPosterBannerProps {
  arena: Arena;
  statusLabel: string;
  statusToneClass: string;
  aspectClass?: string;
}

/**
 * Shared Competition Poster / Banner surface keeping strict separation between
 * the Competition Poster (`arena.posterUrl`) and Prize Pool Image (`arena.prizePool.imageUrl`).
 * Falls back strictly to the branded TradeVault SVG/CSS banner (zero stock or prize substitutions).
 */
export const CompetitionPosterBanner: React.FC<CompetitionPosterBannerProps> = ({
  arena,
  statusLabel,
  statusToneClass,
  aspectClass = 'aspect-[16/9]',
}) => {
  const [posterFailed, setPosterFailed] = useState(false);
  const [resolvedPosterUrl, setResolvedPosterUrl] = useState<string | null>(
    arena.posterUrl && !arena.posterUrl.startsWith('blob:') ? arena.posterUrl : null
  );

  useEffect(() => {
    setPosterFailed(false);
    const fallback = arena.posterUrl && !arena.posterUrl.startsWith('blob:') ? arena.posterUrl : null;
    if (!arena.posterStoragePath) {
      setResolvedPosterUrl(fallback);
      return;
    }
    let cancelled = false;
    resolveCompetitionImageAccess(arena.id, arena.posterStoragePath, fallback)
      .then((url) => {
        if (!cancelled) {
          setResolvedPosterUrl(url);
        }
      })
      .catch(() => {
        if (!cancelled) setResolvedPosterUrl(fallback);
      });
    return () => {
      cancelled = true;
    };
  }, [arena.id, arena.posterStoragePath, arena.posterUrl]);

  const hasPoster = Boolean(resolvedPosterUrl && !resolvedPosterUrl.startsWith('blob:') && !posterFailed);
  const visibility = resolveCompetitionVisibility(arena);

  return (
    <div className={`relative w-full ${aspectClass} overflow-hidden bg-[#0f172a] select-none`}>
      {hasPoster ? (
        <img
          src={resolvedPosterUrl!}
          alt={arena.name}
          loading="lazy"
          onError={() => setPosterFailed(true)}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
        />
      ) : (
        <div
          className="w-full h-full relative flex items-center justify-center overflow-hidden"
          style={{
            background:
              'radial-gradient(120% 100% at 15% 15%, rgba(37, 99, 235, 0.32), transparent 55%), radial-gradient(90% 90% at 85% 85%, rgba(245, 158, 11, 0.22), transparent 60%), linear-gradient(135deg, #0b1120 0%, #111c33 55%, #0f172a 100%)',
          }}
        >
          <svg
            aria-hidden="true"
            className="absolute inset-0 w-full h-full opacity-[0.14]"
            xmlns="http://www.w3.org/2000/svg"
          >
            <defs>
              <pattern id={`tv-grid-${arena.id}`} width="28" height="28" patternUnits="userSpaceOnUse">
                <path d="M 28 0 L 0 0 0 28" fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect width="100%" height="100%" fill={`url(#tv-grid-${arena.id})`} />
          </svg>

          <div className="relative z-10 flex flex-col items-center justify-center text-center px-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-400/15 border border-amber-300/30 flex items-center justify-center shadow-lg mb-2">
              <Trophy className="w-6 h-6 text-amber-300" />
            </div>
            <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300/90 font-mono">
              TradeVault Arena
            </span>
          </div>
        </div>
      )}

      {/* Subtle bottom gradient for readable overlay labels */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/20 pointer-events-none"
      />

      {/* Top Overlay: Status & Visibility */}
      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold tracking-wide backdrop-blur-md border ${statusToneClass}`}
        >
          {statusLabel}
        </span>

        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-950/70 text-slate-200 border border-white/15 backdrop-blur-md">
          {visibility === 'public' ? (
            <>
              <Globe className="w-3 h-3 text-sky-300" />
              <span>Public</span>
            </>
          ) : (
            <>
              <Lock className="w-3 h-3 text-amber-300" />
              <span>Private</span>
            </>
          )}
        </span>
      </div>
    </div>
  );
};
