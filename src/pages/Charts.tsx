import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart2,
  BookOpen,
  PlusCircle,
  Activity,
  Layers,
  Globe,
  TrendingUp,
  Monitor,
  Tablet,
  LayoutDashboard,
  Calculator,
  ArrowRight
} from 'lucide-react';
import { TradingViewAdvancedChart } from '@/components/charts/TradingViewAdvancedChart';
import {
  TradingViewMarketSummary,
  TradingViewMarketOverview,
  TradingViewMarketData,
  TradingViewWorldMarketSummary,
} from '@/components/charts/TradingViewWidgets';
import { PageHeader } from '@/components/navigation/PageHeader';
import { PremiumCard } from '@/components/ui/PremiumCard';
import { useTheme } from '@/components/ThemeProvider';

/**
 * ChartsPage - Multi-Asset Market Viewing Workspace
 *
 * Responsive Device Rule (Phase 1):
 * - Phone screens (< 768px): Displays clean mobile-friendly message explaining
 *   that Charts are available on tablet and desktop viewports.
 * - Tablet and Desktop (>= 768px): Full TradingView multi-asset technical ecosystem.
 */
export default function ChartsPage() {
  const { resolvedTheme } = useTheme();
  const [isPhoneViewport, setIsPhoneViewport] = useState(() => {
    return typeof window !== 'undefined' ? window.innerWidth < 768 : false;
  });

  useEffect(() => {
    const checkViewport = () => {
      setIsPhoneViewport(window.innerWidth < 768);
    };
    window.addEventListener('resize', checkViewport);
    return () => window.removeEventListener('resize', checkViewport);
  }, []);

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-[#141720] text-slate-900 dark:text-slate-100 flex flex-col pb-16">
      {/* =================================================================== */}
      {/* PHONE VIEWPORT ADVISORY (< 768px)                                   */}
      {/* =================================================================== */}
      {isPhoneViewport && (
        <PremiumCard tone="accent" striped glow className="md:hidden p-6 my-auto flex flex-col items-center justify-center text-center max-w-lg mx-auto">
          <div className="w-16 h-16 rounded-3xl bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center mb-5 shadow-xl">
            <Monitor className="w-8 h-8" />
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--accent-border)] mb-3">
            <Tablet className="w-3.5 h-3.5" />
            <span>Tablet & Desktop Optimized</span>
          </div>

          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white mb-2">
            Charts Available on Tablet & Desktop
          </h2>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mb-6 leading-relaxed max-w-md">
            TradeVault's multi-asset technical charting workspace, drawing tools, and cross-asset surveillance matrices require at least 768px of screen width for accurate execution and candlestick study.
          </p>

          <div className="w-full space-y-2.5">
            <Link
              to="/dashboard"
              className="w-full py-3 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition shadow-lg active:scale-98"
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Go to Performance Dashboard</span>
              <ArrowRight className="w-4 h-4 ml-auto opacity-70" />
            </Link>

            <Link
              to="/journal"
              className="w-full py-3 px-4 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition border border-slate-200 dark:border-white/[0.08]"
            >
              <BookOpen className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Open Trade Journal</span>
              <ArrowRight className="w-4 h-4 ml-auto opacity-50" />
            </Link>

            <Link
              to="/calculator"
              className="w-full py-3 px-4 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition border border-slate-200 dark:border-white/[0.08]"
            >
              <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Risk & Position Calculator</span>
              <ArrowRight className="w-4 h-4 ml-auto opacity-50" />
            </Link>

            <Link
              to="/add"
              className="w-full py-3 px-4 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 transition border border-slate-200 dark:border-white/[0.08]"
            >
              <PlusCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Log a New Trade</span>
              <ArrowRight className="w-4 h-4 ml-auto opacity-50" />
            </Link>
          </div>

          <div className="mt-8 pt-4 border-t border-slate-200 dark:border-white/[0.06] text-[11px] text-slate-500 flex items-center gap-2">
            <span>Minimum viewport width: 768 CSS px</span>
            <span>•</span>
            <span>Current: {typeof window !== 'undefined' ? `${window.innerWidth}px` : 'Mobile'}</span>
          </div>
        </PremiumCard>
      )}

      {/* =================================================================== */}
      {/* TABLET & DESKTOP CHARTS WORKSPACE (>= 768px)                        */}
      {/* =================================================================== */}
      <div className={`w-full max-w-[1720px] mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-6 ${isPhoneViewport ? 'hidden md:block' : 'block'}`}>
        {/* =================================================================== */}
        {/* 1. CHARTS WORKSPACE HEADER                                          */}
        {/* =================================================================== */}
        {/* Universal Page Header */}
        <PageHeader
          title="Trading Workspace"
          subtitle="Real-time technical analysis, cross-asset analytics, and global market surveillance."
          fallbackPath="/features"
          badge="TradingView Live"
          actions={
            <div className="flex items-center gap-2.5">
              <Link
                to="/journal"
                className="px-3.5 py-1.5 rounded-xl bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-white/[0.08] text-xs font-semibold flex items-center gap-2 transition shadow-sm"
                title="Open Trade Journal"
              >
                <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Trade Journal</span>
              </Link>

              <Link
                to="/add"
                className="px-3.5 py-1.5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] text-xs font-bold flex items-center gap-2 transition shadow-lg active:scale-95"
                title="Add Trade Execution"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Add Trade</span>
              </Link>
            </div>
          }
        />

        {/* =================================================================== */}
        {/* 2. MARKET SUMMARY (Horizontal Ticker Bar)                           */}
        {/* =================================================================== */}
        <section aria-label="Market Summary" className="w-full">
          <TradingViewMarketSummary direction="horizontal" theme={resolvedTheme} />
        </section>

        {/* =================================================================== */}
        {/* 3. PRIMARY ADVANCED CHART WORKSPACE                                 */}
        {/* =================================================================== */}
        <PremiumCard
          tone="blue"
          striped
          glow
          className="w-full overflow-hidden flex flex-col p-0"
        >
          <div className="px-5 py-3 border-b border-slate-200 dark:border-white/[0.06] bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white tracking-wide">
                TradingView Advanced Chart
              </h2>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:inline">
                • Interactive Multi-Asset Technical Analysis Workstation
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20 font-mono text-[11px] font-semibold">
                Default: NASDAQ:NDX • 15m
              </span>
              <span className="text-[10px] uppercase font-bold text-slate-600 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700/60">
                Symbol Search Enabled
              </span>
            </div>
          </div>

          {/* Full-width Main Chart Canvas */}
          <div className="w-full h-[640px] md:h-[720px] lg:h-[780px] relative bg-white dark:bg-[#0b0f19]">
            <TradingViewAdvancedChart
              symbol="NASDAQ:NDX"
              interval="15"
              allowSymbolChange={true}
              theme={resolvedTheme}
              className="w-full h-full"
            />
          </div>
        </PremiumCard>

        {/* =================================================================== */}
        {/* 4. MARKET OVERVIEW (Indices, Stocks, Crypto)                        */}
        {/* =================================================================== */}
        <section aria-label="Market Overview" className="w-full">
          <TradingViewMarketOverview theme={resolvedTheme} />
        </section>

        {/* =================================================================== */}
        {/* 5. CROSS-ASSET MARKET DATA TABLE                                    */}
        {/* =================================================================== */}
        <section aria-label="Cross-Asset Market Data" className="w-full">
          <TradingViewMarketData theme={resolvedTheme} />
        </section>

        {/* =================================================================== */}
        {/* 6. WORLD MARKET SUMMARY (Interactive Map)                           */}
        {/* =================================================================== */}
        <section aria-label="World Market Summary" className="w-full">
          <TradingViewWorldMarketSummary theme={resolvedTheme} />
        </section>
      </div>
    </div>
  );
}
