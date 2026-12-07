import React from 'react';

/**
 * Multi-layer dynamic accent lighting synced automatically to TradeVault's global --accent.
 */
export const CompetitionAmbientGlow: React.FC<{ className?: string }> = ({ className = '' }) => {
  return (
    <div aria-hidden="true" className={`competition-ambient-glow ${className}`}>
      <div className="competition-ambient-glow__primary" />
      <div className="competition-ambient-glow__secondary" />
    </div>
  );
};

interface CompetitionGlassShellProps {
  children: React.ReactNode;
  className?: string;
  withDockClearance?: boolean;
}

/**
 * Seamless translucent container for Competition Arena pages.
 * Blends directly into TradeVault's global --app-background without opaque black boxes.
 */
export const CompetitionGlassShell: React.FC<CompetitionGlassShellProps> = ({
  children,
  className = '',
  withDockClearance = false,
}) => {
  return (
    <div
      className={`competition-glass-shell ${
        withDockClearance ? 'competition-bottom-nav-clearance' : ''
      } ${className}`}
    >
      <CompetitionAmbientGlow />
      <div className="relative z-10">{children}</div>
    </div>
  );
};

interface CompetitionGlassCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'section' | 'div' | 'article';
  interactive?: boolean;
  accentTint?: boolean;
}

/**
 * Reusable frosted glass card styled via Competition Arena's --comp-glass-* and --accent tokens.
 */
export const CompetitionGlassCard: React.FC<CompetitionGlassCardProps> = ({
  as = 'section',
  interactive = false,
  accentTint = false,
  className = '',
  children,
  ...rest
}) => {
  const Tag = as;
  return (
    <Tag
      className={`competition-glass-card relative overflow-hidden ${
        interactive ? 'competition-glass-card--interactive' : ''
      } ${className}`}
      {...rest}
    >
      {accentTint && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{
            background:
              'radial-gradient(ellipse 85% 90% at 50% -15%, color-mix(in srgb, var(--accent) 22%, transparent), color-mix(in srgb, var(--accent) 6%, transparent) 55%, transparent 80%)',
          }}
        />
      )}
      {children}
    </Tag>
  );
};

export const CompetitionGlassInfo: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div className={`competition-glass-info ${className}`}>{children}</div>
);
