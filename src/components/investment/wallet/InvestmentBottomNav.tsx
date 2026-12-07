import React from 'react';
import { Bookmark, BriefcaseBusiness, Compass, House, UserRound } from 'lucide-react';

export type InvestmentWalletTab = 'home' | 'explore' | 'portfolio' | 'watchlist' | 'profile';

interface InvestmentBottomNavProps {
  activeTab: InvestmentWalletTab;
  onSelectTab: (tab: InvestmentWalletTab) => void;
  alertCount?: number;
}

export const InvestmentCenterExploreButton: React.FC<{
  active: boolean;
  onClick: () => void;
}> = ({ active, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    aria-label="Explore"
    title="Explore"
    aria-current={active ? 'page' : undefined}
    className={`investment-dock-item investment-explore-float ${active ? 'is-active' : ''}`}
  >
    <Compass className={`w-6 h-6 ${active ? 'stroke-[2.3]' : 'stroke-[2.1]'}`} />
  </button>
);

const DOCK_SLOTS: {
  id: InvestmentWalletTab;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'portfolio', label: 'Portfolio', icon: BriefcaseBusiness },
  { id: 'explore', label: 'Explore' },
  { id: 'watchlist', label: 'Watchlist', icon: Bookmark },
  { id: 'profile', label: 'Profile', icon: UserRound },
];

export const InvestmentBottomDock: React.FC<InvestmentBottomNavProps> = ({
  activeTab,
  onSelectTab,
  alertCount = 0,
}) => {
  return (
    <nav
      aria-label="Investment Center Navigation"
      data-testid="investment-bottom-nav"
      className="inv-no-print investment-glass-dock"
    >
      {DOCK_SLOTS.map((item) => {
        const active = activeTab === item.id;
        if (item.id === 'explore') {
          return (
            <InvestmentCenterExploreButton
              key={item.id}
              active={active}
              onClick={() => onSelectTab('explore')}
            />
          );
        }

        const Icon = item.icon!;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectTab(item.id)}
            aria-label={item.label}
            title={item.label}
            aria-current={active ? 'page' : undefined}
            className={`investment-dock-item ${active ? 'is-active' : ''}`}
          >
            <Icon className={`w-[21px] h-[21px] ${active ? 'stroke-[2.3]' : 'stroke-[1.9]'}`} />
            {item.id === 'watchlist' && alertCount > 0 && (
              <span
                aria-label={`${alertCount} triggered alerts`}
                className="absolute top-2 right-2 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-[var(--app-background)]"
              />
            )}
          </button>
        );
      })}
    </nav>
  );
};

export const InvestmentBottomNav = InvestmentBottomDock;
