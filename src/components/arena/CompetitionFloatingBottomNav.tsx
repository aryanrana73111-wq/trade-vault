import React from 'react';
import { BookOpen, Scale, Swords, Trophy, Users } from 'lucide-react';

export type CompetitionTab =
  | 'participants'
  | 'rules'
  | 'leaderboard'
  | 'head-to-head'
  | 'tradebook';

export interface CompetitionDockSlot {
  id: CompetitionTab;
  label: string;
  featured?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

/**
 * Exact 5-icon Competition Detail floating dock order (strictly icon-only, zero visible text labels):
 * 1. Participants
 * 2. Rules & Fair Play
 * 3. Leaderboard (Center Featured Elevated Button)
 * 4. Head-to-Head Compare
 * 5. Competition Tradebook
 */
export const COMPETITION_DOCK_TABS: readonly CompetitionDockSlot[] = [
  { id: 'participants', label: 'Participants', icon: Users },
  { id: 'rules', label: 'Rules & Fair Play', icon: Scale },
  { id: 'leaderboard', label: 'Leaderboard', featured: true, icon: Trophy },
  { id: 'head-to-head', label: 'Head-to-Head Compare', icon: Swords },
  { id: 'tradebook', label: 'Competition Tradebook', icon: BookOpen },
];

export const CompetitionLeaderboardCenterButton: React.FC<{
  active: boolean;
  label?: string;
  onClick: () => void;
}> = ({ active, label = 'Leaderboard', onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label={label}
    title={label}
    aria-current={active ? 'page' : undefined}
    data-testid="competition-dock-leaderboard"
    className={`competition-dock-item competition-dock-featured ${active ? 'is-active' : ''}`}
  >
    <Trophy className={`w-6 h-6 ${active ? 'stroke-[2.3]' : 'stroke-[2.1]'}`} />
  </button>
);

export const CompetitionNavIcon: React.FC<{
  slot: CompetitionDockSlot;
  active: boolean;
  onClick: () => void;
}> = ({ slot, active, onClick }) => {
  if (slot.featured) {
    return (
      <CompetitionLeaderboardCenterButton
        active={active}
        label={slot.label}
        onClick={onClick}
      />
    );
  }

  const Icon = slot.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={slot.label}
      title={slot.label}
      aria-current={active ? 'page' : undefined}
      data-testid={`competition-dock-${slot.id}`}
      className={`competition-dock-item ${active ? 'is-active' : ''}`}
    >
      <Icon className={`w-[21px] h-[21px] ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
    </button>
  );
};

interface CompetitionFloatingBottomNavProps {
  competitionId?: string;
  activeSection: string;
  onSelectSection: (tab: CompetitionTab) => void;
  hidden?: boolean;
}

/**
 * Curved icon-only floating glass bottom dock rendered EXCLUSIVELY inside a valid,
 * authorized Specific Competition Detail Page on mobile and tablet viewports.
 */
export const CompetitionFloatingBottomNav: React.FC<CompetitionFloatingBottomNavProps> = ({
  competitionId,
  activeSection,
  onSelectSection,
  hidden = false,
}) => {
  if (!competitionId || hidden) {
    return null;
  }

  return (
    <nav
      aria-label="Competition Detail Navigation"
      data-testid="competition-floating-bottom-nav"
      className="competition-no-print competition-glass-dock"
    >
      {COMPETITION_DOCK_TABS.map((slot) => (
        <CompetitionNavIcon
          key={slot.id}
          slot={slot}
          active={activeSection === slot.id}
          onClick={() => onSelectSection(slot.id)}
        />
      ))}
    </nav>
  );
};

export const CompetitionFloatingDock = CompetitionFloatingBottomNav;
