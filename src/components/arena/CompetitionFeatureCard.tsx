import React from 'react';
import { ChevronRight } from 'lucide-react';

export type CompetitionTone =
  | 'blue'
  | 'green'
  | 'gold'
  | 'orange'
  | 'pink'
  | 'purple'
  | 'red'
  | 'teal'
  | 'grey'
  | 'violet';

export interface CompetitionFeatureCardProps {
  title: string;
  description: string;
  icon: React.ElementType;
  tone: CompetitionTone;
  active?: boolean;
  badge?: string | number;
  onClick: () => void;
  className?: string;
}

const TONE_GLOW_MAP: Record<CompetitionTone, {
  rgb: string;
  borderLight: string;
  borderDark: string;
  activeBorderLight: string;
  activeBorderDark: string;
  iconBgLight: string;
  iconBgDark: string;
  iconColor: string;
  badgeBgLight: string;
  badgeBgDark: string;
  badgeColorLight: string;
  badgeColorDark: string;
}> = {
  blue: {
    rgb: '59, 130, 246',
    borderLight: 'border-blue-200/80',
    borderDark: 'dark:border-blue-500/30',
    activeBorderLight: 'border-blue-500',
    activeBorderDark: 'dark:border-blue-400',
    iconBgLight: 'bg-blue-100/80',
    iconBgDark: 'dark:bg-blue-500/20',
    iconColor: 'text-blue-600 dark:text-blue-400',
    badgeBgLight: 'bg-blue-100',
    badgeBgDark: 'dark:bg-blue-950/80',
    badgeColorLight: 'text-blue-700',
    badgeColorDark: 'dark:text-blue-300'
  },
  green: {
    rgb: '34, 197, 94',
    borderLight: 'border-emerald-200/80',
    borderDark: 'dark:border-emerald-500/30',
    activeBorderLight: 'border-emerald-500',
    activeBorderDark: 'dark:border-emerald-400',
    iconBgLight: 'bg-emerald-100/80',
    iconBgDark: 'dark:bg-emerald-500/20',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
    badgeBgLight: 'bg-emerald-100',
    badgeBgDark: 'dark:bg-emerald-950/80',
    badgeColorLight: 'text-emerald-700',
    badgeColorDark: 'dark:text-emerald-300'
  },
  gold: {
    rgb: '245, 185, 65',
    borderLight: 'border-amber-200/80',
    borderDark: 'dark:border-amber-500/30',
    activeBorderLight: 'border-amber-500',
    activeBorderDark: 'dark:border-amber-400',
    iconBgLight: 'bg-amber-100/80',
    iconBgDark: 'dark:bg-amber-500/20',
    iconColor: 'text-amber-600 dark:text-amber-400',
    badgeBgLight: 'bg-amber-100',
    badgeBgDark: 'dark:bg-amber-950/80',
    badgeColorLight: 'text-amber-800',
    badgeColorDark: 'dark:text-amber-300'
  },
  orange: {
    rgb: '249, 115, 22',
    borderLight: 'border-orange-200/80',
    borderDark: 'dark:border-orange-500/30',
    activeBorderLight: 'border-orange-500',
    activeBorderDark: 'dark:border-orange-400',
    iconBgLight: 'bg-orange-100/80',
    iconBgDark: 'dark:bg-orange-500/20',
    iconColor: 'text-orange-600 dark:text-orange-400',
    badgeBgLight: 'bg-orange-100',
    badgeBgDark: 'dark:bg-orange-950/80',
    badgeColorLight: 'text-orange-800',
    badgeColorDark: 'dark:text-orange-300'
  },
  pink: {
    rgb: '236, 72, 153',
    borderLight: 'border-pink-200/80',
    borderDark: 'dark:border-pink-500/30',
    activeBorderLight: 'border-pink-500',
    activeBorderDark: 'dark:border-pink-400',
    iconBgLight: 'bg-pink-100/80',
    iconBgDark: 'dark:bg-pink-500/20',
    iconColor: 'text-pink-600 dark:text-pink-400',
    badgeBgLight: 'bg-pink-100',
    badgeBgDark: 'dark:bg-pink-950/80',
    badgeColorLight: 'text-pink-800',
    badgeColorDark: 'dark:text-pink-300'
  },
  purple: {
    rgb: '168, 85, 247',
    borderLight: 'border-purple-200/80',
    borderDark: 'dark:border-purple-500/30',
    activeBorderLight: 'border-purple-500',
    activeBorderDark: 'dark:border-purple-400',
    iconBgLight: 'bg-purple-100/80',
    iconBgDark: 'dark:bg-purple-500/20',
    iconColor: 'text-purple-600 dark:text-purple-400',
    badgeBgLight: 'bg-purple-100',
    badgeBgDark: 'dark:bg-purple-950/80',
    badgeColorLight: 'text-purple-800',
    badgeColorDark: 'dark:text-purple-300'
  },
  red: {
    rgb: '239, 68, 68',
    borderLight: 'border-rose-200/80',
    borderDark: 'dark:border-rose-500/30',
    activeBorderLight: 'border-rose-500',
    activeBorderDark: 'dark:border-rose-400',
    iconBgLight: 'bg-rose-100/80',
    iconBgDark: 'dark:bg-rose-500/20',
    iconColor: 'text-rose-600 dark:text-rose-400',
    badgeBgLight: 'bg-rose-100',
    badgeBgDark: 'dark:bg-rose-950/80',
    badgeColorLight: 'text-rose-800',
    badgeColorDark: 'dark:text-rose-300'
  },
  violet: {
    rgb: '147, 51, 234',
    borderLight: 'border-violet-200/80',
    borderDark: 'dark:border-violet-500/30',
    activeBorderLight: 'border-violet-500',
    activeBorderDark: 'dark:border-violet-400',
    iconBgLight: 'bg-violet-100/80',
    iconBgDark: 'dark:bg-violet-500/20',
    iconColor: 'text-violet-600 dark:text-violet-400',
    badgeBgLight: 'bg-violet-100',
    badgeBgDark: 'dark:bg-violet-950/80',
    badgeColorLight: 'text-violet-800',
    badgeColorDark: 'dark:text-violet-300'
  },
  teal: {
    rgb: '20, 184, 166',
    borderLight: 'border-teal-200/80',
    borderDark: 'dark:border-teal-500/30',
    activeBorderLight: 'border-teal-500',
    activeBorderDark: 'dark:border-teal-400',
    iconBgLight: 'bg-teal-100/80',
    iconBgDark: 'dark:bg-teal-500/20',
    iconColor: 'text-teal-600 dark:text-teal-400',
    badgeBgLight: 'bg-teal-100',
    badgeBgDark: 'dark:bg-teal-950/80',
    badgeColorLight: 'text-teal-800',
    badgeColorDark: 'dark:text-teal-300'
  },
  grey: {
    rgb: '148, 163, 184',
    borderLight: 'border-slate-300/80',
    borderDark: 'dark:border-slate-600/40',
    activeBorderLight: 'border-slate-500',
    activeBorderDark: 'dark:border-slate-400',
    iconBgLight: 'bg-slate-200/80',
    iconBgDark: 'dark:bg-slate-700/40',
    iconColor: 'text-slate-600 dark:text-slate-300',
    badgeBgLight: 'bg-slate-200',
    badgeBgDark: 'dark:bg-slate-800',
    badgeColorLight: 'text-slate-700',
    badgeColorDark: 'dark:text-slate-300'
  }
};

export function CompetitionFeatureCard({
  title,
  description,
  icon: Icon,
  tone,
  active = false,
  badge,
  onClick,
  className = ''
}: CompetitionFeatureCardProps) {
  const t = TONE_GLOW_MAP[tone] || TONE_GLOW_MAP.blue;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={`relative isolation-isolate overflow-hidden flex w-full min-h-[76px] sm:min-h-[82px] items-center gap-3.5 p-3.5 sm:p-4 rounded-2xl text-left transition-all duration-200 cursor-pointer select-none group border ${
        active
          ? `${t.activeBorderLight} ${t.activeBorderDark} shadow-[0_0_24px_rgba(${t.rgb},0.22)] ring-1 ring-[rgba(${t.rgb},0.4)]`
          : `${t.borderLight} ${t.borderDark} hover:border-[rgba(${t.rgb},0.55)] hover:shadow-[0_4px_16px_rgba(${t.rgb},0.12)]`
      } bg-gradient-to-br from-white/95 via-slate-50/90 to-blue-50/20 dark:from-[#131d36]/95 dark:via-[#0c142b]/95 dark:to-[#171b38]/95 backdrop-blur-md ${className}`}
      style={{
        boxShadow: active
          ? `0 0 24px rgba(${t.rgb}, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.12)`
          : undefined
      }}
    >
      {/* Repeating Diagonal Pinstripes (135deg) */}
      <div
        className="absolute inset-0 pointer-events-none opacity-40 dark:opacity-25"
        style={{
          backgroundImage:
            'repeating-linear-gradient(135deg, rgba(255,255,255,0.05) 0px, rgba(255,255,255,0.05) 1px, transparent 1px, transparent 13px)'
        }}
      />

      {/* Subtle radial ambient corner glow */}
      <div
        className="absolute -top-10 -right-10 w-28 h-28 rounded-full pointer-events-none opacity-20 dark:opacity-30 blur-2xl transition-opacity duration-300 group-hover:opacity-40"
        style={{
          background: `radial-gradient(circle, rgba(${t.rgb}, 0.9) 0%, transparent 70%)`
        }}
      />

      {/* Feature Icon Container */}
      <div
        className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 border border-white/20 dark:border-white/10 transition-transform duration-200 group-hover:scale-105 ${t.iconBgLight} ${t.iconBgDark} ${t.iconColor}`}
        style={{
          boxShadow: `0 0 14px rgba(${t.rgb}, 0.2)`
        }}
      >
        <Icon className="w-5 h-5 sm:w-5.5 sm:h-5.5" strokeWidth={2} />
      </div>

      {/* Content Text */}
      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <div className="flex items-center gap-2 flex-wrap">
          <strong className="text-sm sm:text-[15px] font-bold text-slate-900 dark:text-slate-100 truncate tracking-tight">
            {title}
          </strong>
          {badge !== undefined && (
            <span
              className={`px-2 py-0.2 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 border border-current/20 ${t.badgeBgLight} ${t.badgeBgDark} ${t.badgeColorLight} ${t.badgeColorDark}`}
            >
              {badge}
            </span>
          )}
        </div>
        <small className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1 leading-snug">
          {description}
        </small>
      </div>

      {/* Right Navigation Arrow Indicator */}
      <div
        className={`shrink-0 transition-transform duration-200 ${
          active
            ? 'translate-x-0.5 text-slate-900 dark:text-white font-bold'
            : 'text-slate-400 dark:text-slate-500 group-hover:translate-x-1 group-hover:text-slate-700 dark:group-hover:text-slate-200'
        }`}
      >
        <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
      </div>
    </button>
  );
}
