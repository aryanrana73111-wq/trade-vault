import React, { useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Briefcase,
  Calculator,
  ChevronRight,
  Coins,
  Compass,
  FileText,
  FlaskConical,
  Globe2,
  GraduationCap,
  LayoutDashboard,
  LineChart,
  NotebookPen,
  PieChart,
  Radar,
  Scale,
  SearchCode,
  ShieldAlert,
  Sparkles,
  Star,
  Stethoscope,
  Target,
  TrendingUp,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { MODULE_BY_ID } from '@/config/investmentModulesConfig';
import { useLiveQuote } from '@/investment/hooks/useLiveQuoteStream';
import { formatAssetPrice } from '@/lib/investmentFormat';
import {
  AssetMetadata,
  InvestmentAssetClass,
  InvestmentModuleId,
  MarketQuote,
} from '@/types/investment';
import { AssetLogo } from '@/components/investment/AssetLogo';
import { InvestmentGlobalSearch } from '@/components/investment/InvestmentGlobalSearch';

type AssetFilterKey =
  | 'all'
  | 'indian'
  | 'us'
  | 'crypto'
  | 'forex'
  | 'metals'
  | 'mf';

interface InvestmentExploreViewProps {
  quotesMap: Map<string, MarketQuote>;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
  onSelectModule: (
    modId: InvestmentModuleId,
    extra?: { desk?: 'us' | 'crypto' | 'forex' | 'metals' | 'mf' | 'rankings' }
  ) => void;
}

const ASSET_FILTERS: { id: AssetFilterKey; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'indian', label: 'Indian Stocks' },
  { id: 'us', label: 'US Stocks' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'forex', label: 'Forex' },
  { id: 'metals', label: 'Metals' },
  { id: 'mf', label: 'Mutual Funds' },
];

const MODULE_CATEGORIES: {
  id: string;
  label: string;
  description: string;
  items: {
    moduleId: InvestmentModuleId;
    desk?: 'us' | 'crypto' | 'forex' | 'metals' | 'mf' | 'rankings';
    customTitle?: string;
    customSubtitle?: string;
    icon: React.ComponentType<{ className?: string }>;
    toneClass: string;
  }[];
}[] = [
  {
    id: 'markets',
    label: 'Markets & Discovery',
    description: 'Live multi-asset desks, screeners, indices & Indian/Global exchanges',
    items: [
      {
        moduleId: 'mod-discover-stocks',
        icon: Compass,
        toneClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
      },
      {
        moduleId: 'mod-overview',
        icon: LayoutDashboard,
        toneClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
      },
      {
        moduleId: 'mod-global-markets',
        desk: 'us',
        customTitle: 'US Stocks & ETFs Desk',
        customSubtitle: 'NASDAQ & NYSE equities, sector SPDRs, and benchmark index ETFs.',
        icon: Globe2,
        toneClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
      },
      {
        moduleId: 'mod-global-markets',
        desk: 'crypto',
        customTitle: 'Crypto Live Spot Desk',
        customSubtitle: '24/7 WebSocket streaming quotes across major cryptocurrencies.',
        icon: Activity,
        toneClass: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
      },
      {
        moduleId: 'mod-global-markets',
        desk: 'forex',
        customTitle: 'Forex & Currency Strength',
        customSubtitle: 'Major & INR spot pairs, cross-rate converter, and FX heatmap.',
        icon: LineChart,
        toneClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
      },
      {
        moduleId: 'mod-global-markets',
        desk: 'metals',
        customTitle: 'Metals & Commodities',
        customSubtitle: 'Gold, Silver, Crude Oil, Copper, and volatility comparison.',
        icon: Coins,
        toneClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
      },
      {
        moduleId: 'mod-global-markets',
        desk: 'mf',
        customTitle: 'Mutual Funds (AMFI NAV)',
        customSubtitle: 'Official AMFI EOD NAVs, 5Y category rankings & Direct vs Regular.',
        icon: PieChart,
        toneClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      },
      {
        moduleId: 'mod-global-markets',
        desk: 'rankings',
        customTitle: 'Cross-Asset Screener',
        customSubtitle: '5Y CAGR & drawdown leaderboard across Indian, US, Crypto & Funds.',
        icon: BarChart3,
        toneClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
      },
    ],
  },
  {
    id: 'research',
    label: 'Research & Fundamentals',
    description: 'Deep equity tearsheets, valuations, peer benchmarking & screening',
    items: [
      {
        moduleId: 'mod-company-research',
        icon: SearchCode,
        toneClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
      },
      {
        moduleId: 'mod-compare-stocks',
        icon: Scale,
        toneClass: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
      },
      {
        moduleId: 'mod-ai-screener',
        icon: Sparkles,
        toneClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
      },
      {
        moduleId: 'mod-peer-benchmarking',
        icon: BarChart3,
        toneClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
      },
      {
        moduleId: 'mod-research-reports',
        icon: FileText,
        toneClass: 'bg-slate-500/12 text-slate-700 dark:text-slate-300 border-slate-500/25',
      },
    ],
  },
  {
    id: 'portfolio',
    label: 'Portfolio & Decision Ledgers',
    description: 'FIFO positions, dividends, risk analytics, theses & watchlists',
    items: [
      {
        moduleId: 'mod-my-portfolio',
        icon: Briefcase,
        toneClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      },
      {
        moduleId: 'mod-watchlist-alerts',
        icon: Star,
        toneClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
      },
      {
        moduleId: 'mod-dividend-center',
        icon: PieChart,
        toneClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      },
      {
        moduleId: 'mod-risk-center',
        icon: ShieldAlert,
        toneClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
      },
      {
        moduleId: 'mod-investment-journal',
        icon: NotebookPen,
        toneClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
      },
      {
        moduleId: 'mod-thesis-tracker',
        icon: Target,
        toneClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
      },
    ],
  },
  {
    id: 'intelligence',
    label: 'Intelligence & Valuation',
    description: 'AI advisor, quantitative strategies, market breadth & fair-value DCF',
    items: [
      {
        moduleId: 'mod-ai-advisor',
        icon: Bot,
        toneClass: 'bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 border-indigo-500/25',
      },
      {
        moduleId: 'mod-investment-strategies',
        icon: TrendingUp,
        toneClass: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
      },
      {
        moduleId: 'mod-market-intelligence',
        icon: Activity,
        toneClass: 'bg-sky-500/12 text-sky-600 dark:text-sky-400 border-sky-500/25',
      },
      {
        moduleId: 'mod-insider-tracker',
        icon: UserCheck,
        toneClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
      },
      {
        moduleId: 'mod-fair-value-alerts',
        icon: Radar,
        toneClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
      },
    ],
  },
  {
    id: 'tools',
    label: 'Planning, Calculators & Academy',
    description: 'SIP trackers, compound simulators, goal planning, diagnostics & education',
    items: [
      {
        moduleId: 'mod-sip-investment',
        icon: Wallet,
        toneClass: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 border-emerald-500/25',
      },
      {
        moduleId: 'mod-sip-simulator',
        icon: Calculator,
        toneClass: 'bg-blue-500/12 text-blue-600 dark:text-blue-400 border-blue-500/25',
      },
      {
        moduleId: 'mod-goal-planner',
        icon: Target,
        toneClass: 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25',
      },
      {
        moduleId: 'mod-what-if',
        icon: FlaskConical,
        toneClass: 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25',
      },
      {
        moduleId: 'mod-portfolio-doctor',
        icon: Stethoscope,
        toneClass: 'bg-teal-500/12 text-teal-600 dark:text-teal-400 border-teal-500/25',
      },
      {
        moduleId: 'mod-investor-academy',
        icon: GraduationCap,
        toneClass: 'bg-violet-500/12 text-violet-600 dark:text-violet-400 border-violet-500/25',
      },
    ],
  },
];

function matchesAssetFilter(assetClass: InvestmentAssetClass, filter: AssetFilterKey): boolean {
  if (filter === 'all') return true;
  if (filter === 'indian') return assetClass === 'indian_equity' || assetClass === 'indian_index';
  if (filter === 'us') return assetClass === 'us_equity' || assetClass === 'us_index' || assetClass === 'us_etf';
  if (filter === 'crypto') return assetClass === 'crypto';
  if (filter === 'forex') return assetClass === 'forex';
  if (filter === 'metals') return assetClass === 'metal' || assetClass === 'commodity';
  if (filter === 'mf') return assetClass === 'mutual_fund';
  return true;
}

export const InvestmentExploreView: React.FC<InvestmentExploreViewProps> = ({
  quotesMap,
  onOpenAsset,
  onSelectModule,
}) => {
  const [assetFilter, setAssetFilter] = useState<AssetFilterKey>('all');

  const filteredAssets = useMemo(() => {
    const list = INVESTMENT_ASSET_CATALOG.filter((a) => matchesAssetFilter(a.assetClass, assetFilter));
    return list.slice(0, 8);
  }, [assetFilter]);

  return (
    <div className="space-y-6">
      {/* Header + Search */}
      <header className="space-y-3">
        <div className="pl-12 lg:pl-0">
          <h1 className="text-lg sm:text-xl font-extrabold text-[var(--inv-text)] tracking-tight">
            Explore Markets &amp; Tools
          </h1>
          <p className="text-xs text-[var(--inv-text-secondary)]">
            Search global equities, crypto, forex, metals, mutual funds, and quantitative research workspaces.
          </p>
        </div>
        <div className="w-full lg:max-w-2xl">
          <InvestmentGlobalSearch />
        </div>
      </header>

      {/* Asset Class Quick Browse */}
      <section className="investment-glass-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
            Live Markets
          </h2>
          <button
            type="button"
            onClick={() => onSelectModule('mod-discover-stocks')}
            className="text-xs font-bold text-[var(--accent)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
          >
            Full Stock Screener <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {ASSET_FILTERS.map((f) => {
            const active = assetFilter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setAssetFilter(f.id)}
                className={`px-3.5 min-h-[36px] rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                    : 'bg-[var(--inv-elevated)] border border-[var(--inv-border)] text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {filteredAssets.map((asset) => (
            <ExploreAssetCard
              key={asset.id}
              asset={asset}
              fallbackQuote={quotesMap.get(asset.id)}
              onOpenAsset={onOpenAsset}
            />
          ))}
        </div>
      </section>

      {/* Categorized Visual Workspaces (All 24 Modules + Global Desks) */}
      <div className="space-y-5">
        {MODULE_CATEGORIES.map((category) => (
          <section key={category.id} className="space-y-3">
            <div className="px-1">
              <h2 className="text-sm sm:text-base font-extrabold text-[var(--inv-text)] tracking-tight">
                {category.label}
              </h2>
              <p className="text-xs text-[var(--inv-text-muted)]">{category.description}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {category.items.map((item, idx) => {
                const meta = MODULE_BY_ID.get(item.moduleId);
                const title = item.customTitle || meta?.title || item.moduleId;
                const subtitle = item.customSubtitle || meta?.subtitle || '';
                const Icon = item.icon || BookOpen;

                return (
                  <button
                    key={`${item.moduleId}-${item.desk || idx}`}
                    type="button"
                    onClick={() =>
                      onSelectModule(item.moduleId, item.desk ? { desk: item.desk } : undefined)
                    }
                    className="investment-glass-card investment-glass-card--interactive !rounded-2xl hover:bg-[var(--inv-hover)]/60 p-4 text-left flex items-start gap-3.5 transition-all cursor-pointer group"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${item.toneClass}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--inv-text)] group-hover:text-[var(--accent)] transition-colors truncate">
                          {title}
                        </span>
                        <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] group-hover:text-[var(--accent)] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </div>
                      <p className="text-xs text-[var(--inv-text-secondary)] line-clamp-2 leading-relaxed">
                        {subtitle}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
};

const ExploreAssetCard: React.FC<{
  asset: AssetMetadata;
  fallbackQuote?: MarketQuote;
  onOpenAsset: (asset: AssetMetadata, quote?: MarketQuote) => void;
}> = ({ asset, fallbackQuote, onOpenAsset }) => {
  const { quote: liveQuote, tickDirection, tickSeq } = useLiveQuote(asset.id, fallbackQuote);
  const q = liveQuote || fallbackQuote;
  const pct = q?.changePercent ?? null;
  const isUp = (pct ?? 0) >= 0;
  const flashClass =
    tickDirection === 'up' ? 'price-flash-up' : tickDirection === 'down' ? 'price-flash-down' : '';

  return (
    <button
      type="button"
      onClick={() => onOpenAsset(asset, q)}
      className="rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]/65 hover:border-[var(--accent-border)] hover:bg-[var(--inv-hover)] p-3.5 text-left flex items-center justify-between gap-2.5 transition-all cursor-pointer"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <AssetLogo
          assetId={asset.id}
          symbol={asset.symbol}
          name={asset.name}
          assetClass={asset.assetClass}
          size="sm"
        />
        <div className="min-w-0">
          <div className="text-xs font-bold text-[var(--inv-text)] truncate">{asset.symbol}</div>
          <div className="text-[11px] text-[var(--inv-text-muted)] truncate">{asset.name}</div>
        </div>
      </div>

      <div key={tickSeq} className={`text-right font-mono tabular-nums shrink-0 rounded px-1 ${flashClass}`}>
        <div className="text-xs font-bold text-[var(--inv-text)]">
          {formatAssetPrice(q?.price ?? null, q?.currency || asset.currency, asset.assetClass)}
        </div>
        <div
          className={`text-[11px] font-bold ${
            pct === null
              ? 'text-[var(--inv-text-muted)]'
              : isUp
                ? 'text-[var(--inv-gain)]'
                : 'text-[var(--inv-loss)]'
          }`}
        >
          {pct === null ? 'Unavailable' : `${isUp ? '+' : ''}${pct.toFixed(2)}%`}
        </div>
      </div>
    </button>
  );
};
