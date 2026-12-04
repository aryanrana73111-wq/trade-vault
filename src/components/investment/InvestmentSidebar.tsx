import React, { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Briefcase,
  Calculator,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  FileText,
  FlaskConical,
  Globe2,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  NotebookPen,
  PieChart,
  Radar,
  Scale,
  Search,
  Server,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
  Target,
  TrendingUp,
  UserCheck,
  X,
} from 'lucide-react';
import { INVESTMENT_SIDEBAR_GROUPS } from '@/config/investmentModulesConfig';
import { InvestmentModuleId, InvestmentSidebarGroupId } from '@/types/investment';

const MODULE_ICONS: Record<InvestmentModuleId, React.ElementType> = {
  'mod-overview': LayoutDashboard,
  'mod-discover-stocks': Compass,
  'mod-company-research': Search,
  'mod-compare-stocks': Scale,
  'mod-ai-screener': Sparkles,
  'mod-peer-benchmarking': BarChart3,
  'mod-research-reports': FileText,
  'mod-my-portfolio': Briefcase,
  'mod-watchlist-alerts': Bell,
  'mod-dividend-center': PieChart,
  'mod-risk-center': ShieldAlert,
  'mod-investment-journal': NotebookPen,
  'mod-thesis-tracker': Target,
  'mod-ai-advisor': Bot,
  'mod-investment-strategies': TrendingUp,
  'mod-market-intelligence': Activity,
  'mod-insider-tracker': UserCheck,
  'mod-fair-value-alerts': Radar,
  'mod-sip-investment': Calculator,
  'mod-sip-simulator': SlidersHorizontal,
  'mod-goal-planner': Award,
  'mod-what-if': FlaskConical,
  'mod-portfolio-doctor': Stethoscope,
  'mod-investor-academy': GraduationCap,
  'mod-global-markets': Globe2,
};

interface InvestmentSidebarProps {
  activeModuleId: InvestmentModuleId;
  onSelectModule: (moduleId: InvestmentModuleId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenProviders: () => void;
  onOpenGuide: () => void;
}

export const InvestmentSidebar: React.FC<InvestmentSidebarProps> = ({
  activeModuleId,
  onSelectModule,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  onOpenProviders,
  onOpenGuide,
}) => {
  const [expandedGroups, setExpandedGroups] = useState<Record<InvestmentSidebarGroupId, boolean>>({
    overview: true,
    research: true,
    portfolio: true,
    intelligence: true,
    tools: true,
    learning: true,
  });
  const [filterText, setFilterText] = useState('');

  const normalizedFilter = filterText.trim().toLowerCase();

  const filteredGroups = useMemo(() => {
    if (!normalizedFilter) return INVESTMENT_SIDEBAR_GROUPS;
    return INVESTMENT_SIDEBAR_GROUPS.map((g) => ({
      ...g,
      modules: g.modules.filter(
        (m) =>
          m.title.toLowerCase().includes(normalizedFilter) ||
          m.shortTitle.toLowerCase().includes(normalizedFilter) ||
          m.number.includes(normalizedFilter)
      ),
    })).filter((g) => g.modules.length > 0);
  }, [normalizedFilter]);

  const toggleGroup = (gid: InvestmentSidebarGroupId) => {
    setExpandedGroups((prev) => ({ ...prev, [gid]: !prev[gid] }));
  };

  const renderSidebarBody = (isCollapsedDesktop: boolean) => (
    <div className="flex flex-col gap-3 p-3">
      {/* Sidebar Header / Collapse Control */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#262626]">
        {!isCollapsedDesktop && (
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase tracking-widest text-[#737373]">
              MODULES · 24
            </div>
            <div className="text-xs font-bold text-white truncate">
              Intelligence Terminal
            </div>
          </div>
        )}
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex items-center justify-center w-7 h-7 rounded-md border border-[#262626] bg-[#0A0A0A] text-[#A3A3A3] hover:text-white hover:border-[#404040] cursor-pointer shrink-0"
          title={isCollapsedDesktop ? 'Expand Sidebar' : 'Collapse Sidebar'}
          aria-label={isCollapsedDesktop ? 'Expand Sidebar' : 'Collapse Sidebar'}
        >
          {isCollapsedDesktop ? <ChevronRight className="w-3.5 h-3.5" /> : <ChevronLeft className="w-3.5 h-3.5" />}
        </button>
        {mobileOpen && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden inline-flex items-center justify-center w-8 h-8 rounded-md border border-[#262626] bg-[#0A0A0A] text-white cursor-pointer"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Sidebar Quick Filter */}
      {!isCollapsedDesktop && (
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#737373] absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter 24 modules..."
            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-[#262626] bg-[#0A0A0A] text-xs text-white placeholder:text-[#737373] focus:outline-none focus:border-white"
          />
        </div>
      )}

      {/* 6 Expandable Groups · 24 Numbered Modules */}
      <nav aria-label="Investment Center Modules" className="space-y-3">
        {filteredGroups.map((group) => {
          const isExpanded = normalizedFilter ? true : expandedGroups[group.id];
          return (
            <div key={group.id} className="space-y-1">
              {!isCollapsedDesktop && (
                <button
                  type="button"
                  onClick={() => toggleGroup(group.id)}
                  className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-mono font-bold uppercase tracking-widest text-[#737373] hover:text-[#D4D4D4] cursor-pointer"
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    className={`w-3 h-3 transition-transform ${isExpanded ? 'rotate-0' : '-rotate-90'}`}
                  />
                </button>
              )}

              {(isExpanded || isCollapsedDesktop) && (
                <div className="space-y-0.5">
                  {group.modules.map((mod) => {
                    const Icon = MODULE_ICONS[mod.id] || BookOpen;
                    const active = activeModuleId === mod.id;
                    return (
                      <button
                        key={mod.id}
                        type="button"
                        onClick={() => {
                          onSelectModule(mod.id);
                          onCloseMobile();
                        }}
                        title={`${mod.number}. ${mod.title}`}
                        className={`w-full flex items-center gap-2.5 rounded-lg text-left transition-colors cursor-pointer ${
                          isCollapsedDesktop ? 'justify-center px-2 py-2.5' : 'px-2.5 py-2'
                        } ${
                          active
                            ? 'bg-white text-black font-semibold'
                            : 'text-[#A3A3A3] hover:text-white hover:bg-[#1C1C1C]'
                        }`}
                      >
                        <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-black' : 'text-[#8C8C8C]'}`} />
                        {!isCollapsedDesktop && (
                          <>
                            <span
                              className={`font-mono text-[10px] tabular-nums shrink-0 ${
                                active ? 'text-black/70' : 'text-[#737373]'
                              }`}
                            >
                              {mod.number}
                            </span>
                            <span className="text-xs truncate">{mod.title}</span>
                          </>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Multi-Asset Global Markets Shortcut (Preserves US/Crypto/Forex/Metals/MF Explorer) */}
        <div className="pt-2 border-t border-[#262626] space-y-1">
          {!isCollapsedDesktop && (
            <div className="px-2 py-1 text-[10px] font-mono font-bold uppercase tracking-widest text-[#737373]">
              MULTI-ASSET DESK
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              onSelectModule('mod-global-markets');
              onCloseMobile();
            }}
            title="Global Markets Explorer (US, Crypto, Forex, Metals, Mutual Funds)"
            className={`w-full flex items-center gap-2.5 rounded-lg text-left transition-colors cursor-pointer ${
              isCollapsedDesktop ? 'justify-center px-2 py-2.5' : 'px-2.5 py-2'
            } ${
              activeModuleId === 'mod-global-markets'
                ? 'bg-white text-black font-semibold'
                : 'text-[#A3A3A3] hover:text-white hover:bg-[#1C1C1C]'
            }`}
          >
            <Globe2 className="w-4 h-4 shrink-0" />
            {!isCollapsedDesktop && (
              <span className="text-xs truncate">Global Markets &amp; MF</span>
            )}
          </button>
        </div>
      </nav>

      {/* Bottom Utility Actions */}
      <div className="pt-2 border-t border-[#262626] space-y-1">
        <button
          type="button"
          onClick={() => {
            onOpenProviders();
            onCloseMobile();
          }}
          title="Market Data Providers & Live Health"
          className={`w-full flex items-center gap-2.5 rounded-lg text-xs text-[#A3A3A3] hover:text-white hover:bg-[#1C1C1C] cursor-pointer ${
            isCollapsedDesktop ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
          }`}
        >
          <Server className="w-4 h-4 shrink-0" />
          {!isCollapsedDesktop && <span>Data Providers</span>}
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenGuide();
            onCloseMobile();
          }}
          title="Terminal Documentation & Guide"
          className={`w-full flex items-center gap-2.5 rounded-lg text-xs text-[#A3A3A3] hover:text-white hover:bg-[#1C1C1C] cursor-pointer ${
            isCollapsedDesktop ? 'justify-center px-2 py-2' : 'px-2.5 py-2'
          }`}
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          {!isCollapsedDesktop && <span>Documentation</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Left Navigation Sidebar (No sticky positioning, flows naturally with page scroll) */}
      <aside
        className={`hidden lg:block shrink-0 rounded-xl border border-[#262626] bg-[#0A0A0A] transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[264px]'
        }`}
      >
        {renderSidebarBody(collapsed)}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileOpen && (
        <div
          className="lg:hidden fixed inset-0 z-[75] bg-black/75 backdrop-blur-xs flex"
          onClick={onCloseMobile}
        >
          <div
            className="w-[280px] max-w-[85vw] h-full bg-[#0A0A0A] border-r border-[#262626] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            {renderSidebarBody(false)}
          </div>
        </div>
      )}
    </>
  );
};
