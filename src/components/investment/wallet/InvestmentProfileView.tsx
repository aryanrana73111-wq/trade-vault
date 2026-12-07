import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  Briefcase,
  ChevronRight,
  GraduationCap,
  HelpCircle,
  Palette,
  RefreshCw,
  Server,
  ShieldAlert,
} from 'lucide-react';
import { formatCurrencyWhole, formatRelativeAge } from '@/lib/investmentFormat';
import { PortfolioAnalyticsComputed } from '@/lib/investmentCalculators';
import {
  InvestmentModuleId,
  InvestmentPortfolio,
  MarketSessionInfo,
} from '@/types/investment';
import { UserAvatar } from '@/components/UserAvatar';

interface InvestmentProfileViewProps {
  avatarUrl?: string | null;
  displayName: string;
  email?: string | null;
  tradingStyle?: string | null;
  portfolios: InvestmentPortfolio[];
  activePortfolioId: string;
  onSelectPortfolio: (id: string) => void;
  demoMode: boolean;
  onToggleDemoMode: () => void;
  portfolioAnalytics: PortfolioAnalyticsComputed;
  portfolioCurrency: 'INR' | 'USD';
  marketSessions: MarketSessionInfo[];
  lastUpdatedAt: number | null;
  loadingQuotes: boolean;
  onSyncQuotes: () => void;
  onOpenProviders: () => void;
  onOpenHowTo: () => void;
  onOpenAiAdvisor: () => void;
  onSelectModule: (modId: InvestmentModuleId) => void;
}

export const InvestmentProfileView: React.FC<InvestmentProfileViewProps> = ({
  avatarUrl,
  displayName,
  email,
  tradingStyle,
  portfolios,
  activePortfolioId,
  onSelectPortfolio,
  demoMode,
  onToggleDemoMode,
  portfolioAnalytics,
  portfolioCurrency,
  marketSessions,
  lastUpdatedAt,
  loadingQuotes,
  onSyncQuotes,
  onOpenProviders,
  onOpenHowTo,
  onOpenAiAdvisor,
  onSelectModule,
}) => {
  const navigate = useNavigate();

  return (
    <div className="space-y-5">
      <header className="pl-12 lg:pl-0">
        <h1 className="text-lg sm:text-xl font-extrabold text-[var(--inv-text)] tracking-tight">
          Investment Profile &amp; Preferences
        </h1>
        <p className="text-xs text-[var(--inv-text-secondary)]">
          Account identity, active FIFO portfolio settings, live market feeds, and learning tools.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* User & Portfolio Summary */}
        <div className="lg:col-span-6 space-y-5">
          <section className="investment-glass-card p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <UserAvatar avatarUrl={avatarUrl} size="lg" className="border-[var(--inv-border)]" />
              <div className="min-w-0 space-y-0.5">
                <h2 className="text-base font-extrabold text-[var(--inv-text)] truncate">
                  {displayName}
                </h2>
                {email && (
                  <p className="text-xs text-[var(--inv-text-secondary)] truncate">{email}</p>
                )}
                <p className="text-[11px] font-mono text-[var(--accent)]">
                  {tradingStyle || 'TradeVault Investor'} · Account-Synced Ledger
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[var(--inv-border-subtle)]">
              <div className="p-3 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                <div className="text-[11px] text-[var(--inv-text-muted)]">Current Valuation</div>
                <div className="metric-value text-base font-extrabold text-[var(--inv-text)] mt-0.5">
                  {formatCurrencyWhole(portfolioAnalytics.totalCurrentValue, portfolioCurrency)}
                </div>
              </div>
              <div className="p-3 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)]">
                <div className="text-[11px] text-[var(--inv-text-muted)]">Holdings</div>
                <div className="metric-value text-base font-extrabold text-[var(--inv-text)] mt-0.5">
                  {portfolioAnalytics.holdings.length} Active
                </div>
              </div>
            </div>
          </section>

          {/* Portfolio & Ledger Controls */}
          <section className="investment-glass-card p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[var(--accent)]" />
              <h3 className="text-sm font-extrabold text-[var(--inv-text)]">
                Active Portfolio &amp; Display Mode
              </h3>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-[var(--inv-text-muted)] mb-1">
                  Selected Ledger
                </label>
                <select
                  aria-label="Active Portfolio"
                  value={activePortfolioId}
                  onChange={(e) => onSelectPortfolio(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-bold text-[var(--inv-text)]"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.baseCurrency})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]">
                <div>
                  <div className="text-xs font-bold text-[var(--inv-text)]">
                    Illustrative Demo Preview
                  </div>
                  <div className="text-[11px] text-[var(--inv-text-muted)]">
                    Preview analytics with sample equity holdings without altering your ledger.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleDemoMode}
                  className={`px-3.5 min-h-[34px] rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
                    demoMode
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'bg-[var(--inv-panel)] border border-[var(--inv-border)] text-[var(--inv-text-secondary)]'
                  }`}
                >
                  {demoMode ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Data Feeds, AI & TradeVault Settings */}
        <div className="lg:col-span-6 space-y-5">
          {/* Market Data Feeds & Exchange Hours */}
          <section className="investment-glass-card p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Server className="w-4 h-4 text-[var(--accent)]" />
                <h3 className="text-sm font-extrabold text-[var(--inv-text)]">
                  Market Data Feeds
                </h3>
              </div>
              <button
                type="button"
                disabled={loadingQuotes}
                onClick={onSyncQuotes}
                className="inv-btn-secondary inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-xl text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingQuotes ? 'animate-spin' : ''}`} />
                {loadingQuotes ? 'Syncing...' : 'Refresh Quotes'}
              </button>
            </div>

            {lastUpdatedAt && (
              <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                Last quote update: {formatRelativeAge(lastUpdatedAt)}
              </div>
            )}

            <div className="divide-y divide-[var(--inv-border-subtle)] rounded-2xl border border-[var(--inv-border-subtle)] bg-[var(--inv-elevated)]/60 overflow-hidden">
              {marketSessions.map((s) => (
                <div
                  key={s.marketId}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        s.state === 'open'
                          ? 'bg-emerald-500'
                          : s.state === 'pre_market' || s.state === 'after_hours'
                            ? 'bg-amber-500'
                            : 'bg-slate-400 dark:bg-slate-600'
                      }`}
                    />
                    <span className="font-semibold text-[var(--inv-text)] truncate">{s.label}</span>
                  </div>
                  <span className="font-mono text-[11px] text-[var(--inv-text-secondary)] shrink-0">
                    {s.statusText}
                  </span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={onOpenProviders}
              className="w-full inv-btn-secondary min-h-[42px] px-4 rounded-2xl text-xs font-bold flex items-center justify-between cursor-pointer"
            >
              <span>Inspect Provider Capabilities &amp; Status Matrix</span>
              <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)]" />
            </button>
          </section>

          {/* Quick Preferences & Tools */}
          <section className="investment-glass-card overflow-hidden divide-y divide-[var(--inv-border-subtle)]">
            <button
              type="button"
              onClick={onOpenAiAdvisor}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--inv-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Bot className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)]">
                    AI Investment Advisor
                  </div>
                  <div className="text-[11px] text-[var(--inv-text-muted)]">
                    Saved chat history grounded in live market quotes &amp; your ledger
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onSelectModule('mod-investor-academy')}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--inv-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-violet-500/12 text-violet-500 flex items-center justify-center shrink-0">
                  <GraduationCap className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)]">
                    Institutional Investor Academy
                  </div>
                  <div className="text-[11px] text-[var(--inv-text-muted)]">
                    10 interactive modules on ROE, DCF valuation, XIRR &amp; risk control
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={onOpenHowTo}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--inv-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-sky-500/12 text-sky-500 flex items-center justify-center shrink-0">
                  <HelpCircle className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)]">
                    Investment Center Guide
                  </div>
                  <div className="text-[11px] text-[var(--inv-text-muted)]">
                    Walkthrough of research tools, FIFO accounting &amp; live feeds
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/settings')}
              className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-[var(--inv-hover)] text-left transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <span className="w-9 h-9 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0">
                  <Palette className="w-4 h-4" />
                </span>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--inv-text)]">
                    Theme &amp; Accent Color Settings
                  </div>
                  <div className="text-[11px] text-[var(--inv-text-muted)]">
                    Switch Light, Dark, System mode and customize TradeVault accent color
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--inv-text-muted)] shrink-0" />
            </button>
          </section>

          <div className="investment-glass-card p-4 text-[11px] text-[var(--inv-text-secondary)] flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              TradeVault Investment Center provides verified exchange quotes, fundamentals, and FIFO tracking strictly for research and education. It does not execute orders or provide registered investment advice.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
