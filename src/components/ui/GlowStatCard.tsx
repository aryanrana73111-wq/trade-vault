import React from 'react';
import { cn } from '@/lib/utils';
import { PremiumCard, PremiumCardTone } from './PremiumCard';

export type GlowStatVariant = 'success' | 'danger' | 'accent' | 'gold' | 'neutral' | 'violet';

export interface GlowStatCardProps {
  label: string;
  value: React.ReactNode;
  variant?: GlowStatVariant;
  subtext?: string;
  icon?: React.ReactNode;
  className?: string;
  onClick?: () => void;
}

const variantToToneMap: Record<GlowStatVariant, PremiumCardTone> = {
  success: 'green',
  danger: 'red',
  accent: 'blue',
  gold: 'gold',
  neutral: 'neutral',
  violet: 'violet',
};

export const GlowStatCard: React.FC<GlowStatCardProps> = ({
  label,
  value,
  variant = 'accent',
  subtext,
  icon,
  className,
  onClick,
}) => {
  const tone = variantToToneMap[variant] || 'blue';

  return (
    <PremiumCard
      tone={tone}
      striped={true}
      glow={true}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={cn(
        'p-3.5 sm:p-4',
        onClick && 'cursor-pointer hover:scale-[1.02] transition-transform',
        className
      )}
    >
      <div className="flex items-center justify-between gap-1 mb-1">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-400">
          {label}
        </div>
        {icon && <div className="text-slate-400 opacity-80 shrink-0">{icon}</div>}
      </div>
      <div
        className={cn(
          'text-xl sm:text-2xl font-black font-mono tracking-tight',
          tone === 'green' && 'text-emerald-400 drop-shadow-[0_0_12px_rgba(34,197,94,0.35)]',
          tone === 'red' && 'text-red-400 drop-shadow-[0_0_12px_rgba(239,68,68,0.35)]',
          tone === 'gold' && 'text-amber-400 drop-shadow-[0_0_14px_rgba(234,179,8,0.4)]',
          variant === 'accent' && 'text-[var(--accent)]',
          tone === 'violet' && variant !== 'accent' && 'text-purple-400 drop-shadow-[0_0_12px_rgba(168,85,247,0.35)]',
          tone === 'neutral' && 'text-slate-800 dark:text-slate-200'
        )}
      >
        {value}
      </div>
      {subtext && (
        <div className="text-[11px] text-slate-400/80 mt-1 truncate">
          {subtext}
        </div>
      )}
    </PremiumCard>
  );
};

export interface GlowStatGridProps {
  children: React.ReactNode;
  className?: string;
}

export const GlowStatGrid: React.FC<GlowStatGridProps> = ({ children, className }) => {
  return (
    <div className={cn('grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4', className)}>
      {children}
    </div>
  );
};
