import React, { useMemo, useState } from 'react';
import { Clock, Globe2, Layers, Sparkles, X, Zap } from 'lucide-react';
import {
  getGlobalMarketTimelineState,
  MarketSessionId,
  SessionHourOverrides,
  TimelineOverlapBand,
  TimelineSessionTrack,
} from '@/lib/marketSessions';
import { cn } from '@/lib/utils';

export interface GlobalMarketSessionTimelineProps {
  now: Date;
  defaultTimeZone?: string;
  sessionOverrides?: SessionHourOverrides;
}

const HOUR_TICKS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

export const GlobalMarketSessionTimeline: React.FC<GlobalMarketSessionTimelineProps> = ({
  now,
  defaultTimeZone,
  sessionOverrides,
}) => {
  const localTimeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  }, []);

  const [displayTimeZone, setDisplayTimeZone] = useState<string>(
    defaultTimeZone || localTimeZone
  );
  const [selectedSessionId, setSelectedSessionId] = useState<MarketSessionId | null>(null);
  const [selectedOverlap, setSelectedOverlap] = useState<TimelineOverlapBand | null>(null);
  const [isNeedleHovered, setIsNeedleHovered] = useState(false);

  const timeZoneOptions = useMemo(() => {
    const base = [
      { value: localTimeZone, label: `Local (${localTimeZone.split('/').pop()?.replace(/_/g, ' ') || localTimeZone})` },
      { value: 'UTC', label: 'UTC' },
      { value: 'America/New_York', label: 'New York (ET)' },
      { value: 'Europe/London', label: 'London (GMT/BST)' },
      { value: 'Asia/Tokyo', label: 'Tokyo (JST)' },
      { value: 'Australia/Sydney', label: 'Sydney (AEST/AEDT)' },
    ];
    const seen = new Set<string>();
    return base.filter((opt) => {
      if (seen.has(opt.value)) return false;
      seen.add(opt.value);
      return true;
    });
  }, [localTimeZone]);

  const timeline = useMemo(
    () => getGlobalMarketTimelineState(now, displayTimeZone, sessionOverrides),
    [now, displayTimeZone, sessionOverrides]
  );

  const selectedTrack: TimelineSessionTrack | null = useMemo(() => {
    if (!selectedSessionId) return null;
    return timeline.tracks.find((t) => t.id === selectedSessionId) || null;
  }, [timeline.tracks, selectedSessionId]);

  const handleSelectTrack = (id: MarketSessionId) => {
    setSelectedOverlap(null);
    setSelectedSessionId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="tv-session-timeline rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-slate-900/55 p-3 sm:p-4 space-y-3 min-w-0">
      {/* Top Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
            <Layers className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 shrink-0" />
            <span>24h Liquidity &amp; Overlap Timeline</span>
          </div>
          {timeline.isWeekend && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300/70 dark:border-slate-700">
              Weekend Scheduled View
            </span>
          )}
        </div>

        {/* Display Timezone Selector */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold text-slate-600 dark:text-slate-300">
            <Clock className="w-3 h-3 text-slate-400" />
            {timeline.displayClockFormatted}
          </span>
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-lg px-2 py-1">
            <Globe2 className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" />
            <select
              aria-label="Timeline display timezone"
              value={displayTimeZone}
              onChange={(e) => setDisplayTimeZone(e.target.value)}
              className="bg-transparent text-[11px] font-semibold text-slate-800 dark:text-slate-200 focus:outline-none cursor-pointer pr-1"
            >
              {timeZoneOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Prominent Active Overlaps & High Liquidity Banner */}
      {timeline.activeOverlaps.length > 0 && (
        <div className="rounded-xl bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-emerald-500/20 border border-amber-500/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 shadow-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-slate-950 flex items-center justify-center shrink-0 shadow-sm animate-pulse">
              <Zap className="w-4 h-4 fill-slate-950" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5 flex-wrap">
                <span>High Liquidity Overlap Active:</span>
                <span className="font-extrabold uppercase tracking-wide">
                  {timeline.activeOverlaps.map(o => o.label).join(' & ')}
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                Peak institutional volume &amp; volatility window. Tap overlap bar below for exact local timing.
              </p>
            </div>
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-800 dark:text-amber-200 text-[10px] font-mono font-bold border border-amber-500/30 shrink-0 self-start sm:self-center">
            LIVE PEAK
          </span>
        </div>
      )}

      {/* Interactive 24-Hour Horizontal Ruler + Tracks */}
      <div className="relative pt-1">
        {/* Desktop & Mobile responsive track matrix (zero horizontal page overflow) */}
        <div className="space-y-2">
          {/* Hour Axis Ruler */}
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="w-24 sm:w-40 shrink-0 text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Session
            </div>
            <div className="relative flex-1 h-5 min-w-0">
              {HOUR_TICKS.map((hr) => {
                const leftPct = (hr / 24) * 100;
                const alignClass =
                  hr === 0
                    ? 'translate-x-0'
                    : hr === 24
                    ? '-translate-x-full'
                    : '-translate-x-1/2';
                const hideSmall = hr % 6 !== 0 ? 'hidden sm:block' : 'block';
                return (
                  <span
                    key={hr}
                    style={{ left: `${leftPct}%` }}
                    className={cn(
                      'absolute top-0 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 select-none',
                      alignClass,
                      hideSmall
                    )}
                  >
                    {String(hr).padStart(2, '0')}:00
                  </span>
                );
              })}
            </div>
          </div>

          {/* Track Container with Shared Live Time Needle */}
          <div className="relative space-y-2">
            {/* Shared vertical grid + live needle anchored strictly to the track column */}
            <div className="flex items-stretch gap-2 sm:gap-3 pointer-events-none absolute inset-0 z-10">
              <div className="w-24 sm:w-40 shrink-0" />
              <div className="relative flex-1 min-w-0">
                {HOUR_TICKS.slice(1, -1).map((hr) => (
                  <div
                    key={hr}
                    style={{
                      left: `${(hr / 24) * 100}%`,
                      backgroundColor: 'var(--timeline-grid-line)',
                    }}
                    className="absolute top-0 bottom-0 w-px"
                  />
                ))}

                {/* Live Current Time Needle */}
                <div
                  style={{ left: `${timeline.nowPct}%` }}
                  className="tv-session-needle pointer-events-auto"
                  onMouseEnter={() => setIsNeedleHovered(true)}
                  onMouseLeave={() => setIsNeedleHovered(false)}
                >
                  <div
                    className={cn(
                      'absolute -top-2 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded text-[9px] font-mono font-bold whitespace-nowrap shadow-md transition-opacity',
                      'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950',
                      isNeedleHovered ? 'opacity-100 scale-105' : 'opacity-90'
                    )}
                  >
                    {timeline.displayClockFormatted.split(' ')[0]}
                  </div>
                </div>
              </div>
            </div>

            {/* 4 Session Tracks */}
            {timeline.tracks.map((track) => {
              const isSelected = selectedSessionId === track.id;
              return (
                <div
                  key={track.id}
                  className="flex items-center gap-2 sm:gap-3 group"
                >
                  {/* Track Label Column */}
                  <button
                    type="button"
                    onClick={() => handleSelectTrack(track.id)}
                    aria-pressed={isSelected}
                    className={cn(
                      'w-24 sm:w-40 shrink-0 text-left flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg transition-colors min-w-0 cursor-pointer',
                      isSelected
                        ? 'bg-slate-200/70 dark:bg-slate-800/90'
                        : 'hover:bg-slate-100/80 dark:hover:bg-slate-800/50'
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        style={{ backgroundColor: track.color }}
                        className={cn(
                          'w-2.5 h-2.5 rounded-full shrink-0 shadow-sm',
                          track.isOpen && 'ring-2 ring-white/50 dark:ring-slate-900/80'
                        )}
                      />
                      <span className="text-[11px] sm:text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">
                        <span className="sm:hidden">{track.shortName}</span>
                        <span className="hidden sm:inline">{track.name}</span>
                      </span>
                    </div>
                    <span
                      className={cn(
                        'hidden sm:inline-flex px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider shrink-0',
                        track.isOpen
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-slate-200/70 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                      )}
                    >
                      {track.isOpen ? 'Live' : 'Off'}
                    </span>
                  </button>

                  {/* 3D Rail + Segments */}
                  <div className="tv-session-track-rail flex-1 min-w-0">
                    {track.segments.map((seg, idx) => (
                      <button
                        key={`${track.id}_${idx}`}
                        type="button"
                        onClick={() => handleSelectTrack(track.id)}
                        title={`${track.name}: ${track.displayHoursLabel} (${track.isOpen ? 'Open now' : 'Closed'})`}
                        aria-label={`Inspect ${track.name}`}
                        style={{
                          left: `${seg.leftPct}%`,
                          width: `${seg.widthPct}%`,
                          ['--session-color' as string]: track.color,
                        }}
                        className={cn(
                          'tv-session-bar-3d cursor-pointer flex items-center justify-between px-2 overflow-hidden',
                          track.isOpen ? 'is-active' : 'is-closed',
                          isSelected && 'is-selected',
                          seg.edge === 'start' && 'rounded-r-none border-r-0',
                          seg.edge === 'end' && 'rounded-l-none border-l-0'
                        )}
                      >
                        <div className="tv-session-bar-shimmer" />
                        <span className="relative z-10 text-[10px] font-bold tracking-wide text-slate-900 dark:text-white drop-shadow-xs truncate">
                          {track.badgeText}
                        </span>
                        {seg.widthPct >= 22 && (
                          <span className="relative z-10 hidden md:inline text-[9px] font-mono font-semibold text-slate-800/90 dark:text-white/90 truncate ml-1">
                            {track.localHoursLabel.split(' ')[0]}–{track.localHoursLabel.split(' ')[2]}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}

            {/* Overlap Highlight Strip */}
            {timeline.overlaps.length > 0 && (
              <div className="flex items-center gap-2 sm:gap-3 pt-1.5">
                <div className="w-24 sm:w-40 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0 animate-spin" style={{ animationDuration: '4s' }} />
                  <span className="truncate">Overlaps</span>
                </div>
                <div className="relative flex-1 h-7 rounded-lg bg-slate-200/90 dark:bg-slate-950/80 border border-slate-300/80 dark:border-white/[0.12] overflow-hidden min-w-0 shadow-inner">
                  {timeline.overlaps.map((band) => {
                    const isSelectedBand = selectedOverlap?.id === band.id;
                    return (
                      <button
                        key={band.id}
                        type="button"
                        onClick={() => {
                          setSelectedSessionId(null);
                          setSelectedOverlap((prev) => (prev?.id === band.id ? null : band));
                        }}
                        title={`${band.label} (${band.displayWindowLabel})`}
                        style={{
                          left: `${band.leftPct}%`,
                          width: `${band.widthPct}%`,
                        }}
                        className={cn(
                          'absolute top-0.5 bottom-0.5 rounded-md px-1.5 flex items-center justify-center text-[10px] sm:text-[11px] font-black truncate cursor-pointer transition-all shadow-xs',
                          band.isCurrentlyActive
                            ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 border border-amber-300 shadow-amber-500/30'
                            : 'bg-amber-500/20 border border-amber-500/40 text-amber-900 dark:text-amber-200 hover:bg-amber-500/30',
                          isSelectedBand && 'ring-2 ring-amber-400 scale-[1.02] z-20'
                        )}
                      >
                        <span className="truncate">{band.label.replace(' Overlap', '')}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Color Legend & Interaction Hint */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-white/[0.06] text-[10px] text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-3">
          {timeline.tracks.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => handleSelectTrack(t.id)}
              className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
            >
              <span style={{ backgroundColor: t.color }} className="w-2 h-2 rounded-full shrink-0" />
              <span className="font-medium">{t.name}</span>
            </button>
          ))}
        </div>
        <span className="hidden sm:inline">Tap any session bar or overlap zone to inspect exact hours</span>
      </div>

      {/* Selected Session Inspector Panel */}
      {selectedTrack && (
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/90 dark:bg-slate-950/70 p-3 space-y-2 animate-in fade-in duration-150">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                style={{ backgroundColor: selectedTrack.color }}
                className="w-3 h-3 rounded-full shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white">
                    {selectedTrack.name}
                  </span>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                      selectedTrack.isOpen
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/35'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                    )}
                  >
                    {selectedTrack.isOpen ? 'Open Now' : 'Closed'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {selectedTrack.description}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedSessionId(null)}
              aria-label="Close session inspector"
              className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-white/[0.06] p-2">
              <div className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                Local Market Hours
              </div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {selectedTrack.localHoursLabel}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                Local clock: {selectedTrack.localTimeFormatted} {selectedTrack.timeZoneAbbr}
              </div>
            </div>

            <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-white/[0.06] p-2">
              <div className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                Your Display Window ({timeline.displayTimeZoneAbbr})
              </div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {selectedTrack.displayHoursLabel}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                UTC: {selectedTrack.utcWindowLabel}
              </div>
            </div>

            <div className="rounded-lg bg-white/80 dark:bg-slate-900/80 border border-slate-200/70 dark:border-white/[0.06] p-2">
              <div className="text-[10px] uppercase font-semibold text-slate-500 dark:text-slate-400">
                Next Transition
              </div>
              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {selectedTrack.nextTransitionType === 'closes' ? 'Closes' : 'Opens'} in {selectedTrack.nextTransitionCountdown}
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                {selectedTrack.nextTransitionDisplayFormatted}
              </div>
            </div>
          </div>

          {selectedTrack.progressPct !== null && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                <span>Session Progress</span>
                <span className="font-mono font-semibold">{Math.round(selectedTrack.progressPct)}% elapsed</span>
              </div>
              <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  style={{
                    width: `${selectedTrack.progressPct}%`,
                    backgroundColor: selectedTrack.color,
                  }}
                  className="h-full rounded-full transition-all duration-300"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Selected Overlap Inspector Panel */}
      {selectedOverlap && (
        <div className="rounded-xl border border-amber-500/35 bg-amber-50/70 dark:bg-amber-950/25 p-3 flex items-center justify-between gap-3 animate-in fade-in duration-150">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                {selectedOverlap.label}
              </span>
              <span
                className={cn(
                  'px-2 py-0.5 rounded-full text-[10px] font-bold uppercase',
                  selectedOverlap.isCurrentlyActive
                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300'
                    : 'bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                )}
              >
                {selectedOverlap.isCurrentlyActive ? 'Active Now' : 'Scheduled'}
              </span>
            </div>
            <p className="text-[11px] font-mono text-slate-700 dark:text-slate-300 mt-1">
              Overlap window: {selectedOverlap.displayWindowLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedOverlap(null)}
            aria-label="Close overlap details"
            className="p-1 rounded-lg text-slate-500 hover:text-slate-800 dark:hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
