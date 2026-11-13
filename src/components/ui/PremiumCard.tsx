import React from 'react';

export type PremiumCardTone =
  | 'accent'
  | 'blue'
  | 'green'
  | 'red'
  | 'orange'
  | 'gold'
  | 'grey'
  | 'pink'
  | 'purple'
  | 'violet'
  | 'teal'
  | 'neutral';

export interface PremiumCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  tone?: PremiumCardTone;
  striped?: boolean;
  glow?: boolean;
  interactive?: boolean;
  onClick?: React.MouseEventHandler<HTMLDivElement>;
}

/**
 * PremiumCard — GoatFunded-inspired glowing card component.
 * Features:
 * - Subtle diagonal stripe overlay (135deg)
 * - Multi-layer navy & charcoal gradient surface
 * - 10 distinct semantic color variants:
 *   blue, green, red, orange, gold, grey, pink, purple, teal, neutral
 * - Subtle colored border & radial glow highlights with --glow-rgb
 * - Light, Dark, and System theme compatibility
 * - Interactive hover elevation option
 */
export const PremiumCard = React.forwardRef<HTMLDivElement, PremiumCardProps>(
  (
    {
      children,
      className = '',
      tone = 'neutral',
      striped = true,
      glow = true,
      interactive = false,
      ...props
    },
    ref
  ) => {
    // Normalize tone alias (violet -> purple)
    const normalizedTone = tone === 'violet' ? 'purple' : tone;

    return (
      <div
        ref={ref}
        className={[
          'tv-premium-card',
          `tv-premium-card--${normalizedTone}`,
          striped ? 'tv-premium-card--striped' : '',
          glow ? 'tv-premium-card--glow' : '',
          interactive ? 'tv-premium-card--interactive' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        {...props}
      >
        <div className="tv-premium-card__content">{children}</div>
      </div>
    );
  }
);

PremiumCard.displayName = 'PremiumCard';
