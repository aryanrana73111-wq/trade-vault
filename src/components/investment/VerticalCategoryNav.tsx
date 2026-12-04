import React, { useState } from 'react';
import {
  LayoutDashboard,
  IndianRupee,
  Globe,
  ArrowLeftRight,
  Gem,
  Coins,
  PieChart,
  SlidersHorizontal,
  Microscope,
  Calculator,
  ChevronDown,
  ChevronRight,
  Search,
} from 'lucide-react';
import { INVESTMENT_CATEGORIES_TREE } from '@/config/investmentFeatures';
import { InvestmentCategoryId } from '@/types/investment';

const ICON_MAP: Record<string, React.ElementType> = {
  LayoutDashboard,
  IndianRupee,
  Globe,
  ArrowLeftRight,
  Gem,
  Coins,
  PieChart,
  SlidersHorizontal,
  Microscope,
  Calculator,
};

interface VerticalCategoryNavProps {
  activeFeatureId: string;
  onSelectFeature: (categoryId: InvestmentCategoryId, featureId: string) => void;
  variant: 'sidebar' | 'mobile-overview';
}

export const VerticalCategoryNav: React.FC<VerticalCategoryNavProps> = ({
  activeFeatureId,
  onSelectFeature,
  variant,
}) => {
  const [filterText, setFilterText] = useState('');

  // Auto-expand whichever category contains the active feature by default
  const activeCatId =
    INVESTMENT_CATEGORIES_TREE.find((c) => c.features.some((f) => f.id === activeFeatureId))?.id ||
    'overview';

  const [expandedIds, setExpandedIds] = useState<Set<InvestmentCategoryId>>(
    () => new Set([activeCatId, 'overview'])
  );

  const toggleCategory = (id: InvestmentCategoryId) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const normFilter = filterText.trim().toLowerCase();

  return (
    <div className="space-y-3">
      {/* Feature Filter Input */}
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={filterText}
          onChange={(e) => setFilterText(e.target.value)}
          placeholder="Filter 60 investment tools..."
          className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2b] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[var(--accent)]"
        />
      </div>

      {/* Vertical Expandable 10 Categories -> 60 Features */}
      <nav aria-label="Investment Categories" className="space-y-1.5">
        {INVESTMENT_CATEGORIES_TREE.map((cat) => {
          const Icon = ICON_MAP[cat.iconName] || LayoutDashboard;
          const matchingFeatures = normFilter
            ? cat.features.filter(
                (f) =>
                  f.title.toLowerCase().includes(normFilter) ||
                  f.shortDesc.toLowerCase().includes(normFilter) ||
                  String(f.number) === normFilter
              )
            : cat.features;

          if (normFilter && matchingFeatures.length === 0 && !cat.title.toLowerCase().includes(normFilter)) {
            return null;
          }

          const isExpanded = normFilter ? true : expandedIds.has(cat.id);
          const hasActive = cat.features.some((f) => f.id === activeFeatureId);

          return (
            <div
              key={cat.id}
              className={`rounded-xl border transition-colors ${
                hasActive
                  ? 'border-[var(--accent-border)] bg-white dark:bg-[#1b2232]'
                  : 'border-slate-200/80 dark:border-white/10 bg-white/70 dark:bg-[#181e2c]'
              }`}
            >
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left cursor-pointer hover:bg-slate-50 dark:hover:bg-white/[0.03] rounded-xl transition-colors"
                aria-expanded={isExpanded}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      hasActive
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                        : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {cat.title}
                    </div>
                    {variant === 'mobile-overview' && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                        {cat.description}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[10px] font-mono text-slate-400">{matchingFeatures.length}</span>
                  {isExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-400" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-400" />
                  )}
                </div>
              </button>

              {isExpanded && (
                <div className="px-2 pb-2 pt-0.5 space-y-0.5 border-t border-slate-100 dark:border-white/[0.05]">
                  {matchingFeatures.map((feat) => {
                    const isActive = feat.id === activeFeatureId && variant === 'sidebar';
                    return (
                      <button
                        key={feat.id}
                        type="button"
                        onClick={() => onSelectFeature(cat.id, feat.id)}
                        className={`w-full flex items-start gap-2 px-2.5 py-2 rounded-lg text-left transition-all cursor-pointer ${
                          isActive
                            ? 'bg-[var(--accent-soft)] text-[var(--accent)] font-semibold'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/80 dark:hover:bg-white/[0.05]'
                        }`}
                      >
                        <span
                          className={`text-[10px] font-mono tabular-nums mt-0.5 shrink-0 w-4 ${
                            isActive ? 'text-[var(--accent)] font-bold' : 'text-slate-400'
                          }`}
                        >
                          {String(feat.number).padStart(2, '0')}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs leading-snug truncate">{feat.title}</div>
                          {variant === 'mobile-overview' && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                              {feat.shortDesc}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
};
