import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Search, 
  LayoutGrid, 
  Sparkles, 
  SlidersHorizontal,
  X,
  Compass
} from 'lucide-react';
import { 
  ALL_FEATURES, 
  FEATURE_CATEGORIES, 
  FeatureCategory, 
  FeatureItem 
} from '@/config/featuresNavigation';
import { FeatureCard } from '@/components/navigation/FeatureCard';

export default function AllFeaturesHub() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<FeatureCategory>('All');

  const filteredFeatures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ALL_FEATURES.filter(item => {
      // Category check
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      // Query check
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.keywords.some(k => k.toLowerCase().includes(q))
      );
    });
  }, [searchQuery, selectedCategory]);

  // Group by category when viewing 'All' and no search query
  const groupedFeatures = useMemo(() => {
    if (selectedCategory !== 'All' || searchQuery.trim().length > 0) {
      return null;
    }
    const groups: Record<string, FeatureItem[]> = {
      'Trading': [],
      'Research & Tools': [],
      'Account & Security': []
    };
    ALL_FEATURES.forEach(item => {
      if (groups[item.category]) {
        groups[item.category].push(item);
      }
    });
    return groups;
  }, [selectedCategory, searchQuery]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-24 px-1 sm:px-2">
      {/* Top Header & Breadcrumbs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 text-xs font-semibold rounded bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] font-mono">
              ALL FEATURES HUB
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <LayoutGrid className="w-7 h-7 text-[var(--accent)]" />
            <span>Platform Features Directory</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-2xl">
            Centralized hub for all TradeVault trading desks, portfolio tools, risk intelligence, prop firm management, and research workspaces.
          </p>
        </div>

        {/* Feature count badge */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="px-3.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700/60 text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>{ALL_FEATURES.length} Modules Available</span>
          </div>
        </div>
      </div>

      {/* Search Bar & Instant Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search features, tools, metrics (e.g. portfolio, funded, slippage, calculator, journal)..."
            className="w-full pl-10 pr-10 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--accent-ring)] shadow-xs"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Category Pills Filter */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar text-xs">
          {FEATURE_CATEGORIES.map(cat => {
            const isSelected = selectedCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3.5 py-1.5 rounded-xl font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-200 border border-transparent'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grid of Feature Cards */}
      {groupedFeatures ? (
        // Categorized View (when browsing 'All' without search filter)
        <div className="space-y-8">
          {Object.entries(groupedFeatures).map(([catName, items]) => (
            <div key={catName} className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200/60 dark:border-slate-800/60 pb-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                  <span>{catName}</span>
                </h2>
                <span className="text-xs font-semibold text-slate-400">
                  {items.length} {items.length === 1 ? 'Feature' : 'Features'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {items.map(feature => (
                  <FeatureCard key={feature.id} feature={feature} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        // Filtered / Search View
        <div>
          {filteredFeatures.length > 0 ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-500 pb-1">
                <span>
                  Showing {filteredFeatures.length} matching {filteredFeatures.length === 1 ? 'module' : 'modules'}
                  {searchQuery && ` for "${searchQuery}"`}
                </span>
                {selectedCategory !== 'All' && (
                  <span className="font-semibold text-[var(--accent)]">
                    Category: {selectedCategory}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {filteredFeatures.map(feature => (
                  <FeatureCard key={feature.id} feature={feature} />
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-16 px-4 rounded-3xl border border-dashed border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/40">
              <Compass className="w-10 h-10 text-slate-400 mx-auto mb-3 opacity-60" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                No matching features found
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                No sections matched "{searchQuery}". Try searching for terms like "journal", "portfolio", "funded", or "risk".
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('All');
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs font-semibold transition-colors cursor-pointer"
              >
                Clear Search & Filters
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
