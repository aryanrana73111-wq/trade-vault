import React, { useEffect, useMemo, useState } from 'react';
import { ColumnDef } from '@tanstack/react-table';
import {
  Bell,
  Briefcase,
  CheckCircle2,
  NotebookPen,
  PieChart,
  Plus,
  RefreshCw,
  ShieldAlert,
  Star,
  Target,
  Trash2,
} from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import {
  calculateCorrelationMatrix,
  PortfolioHoldingComputed,
} from '@/lib/investmentCalculators';
import { formatAssetPrice } from '@/lib/investmentFormat';
import { marketDataService } from '@/services/marketDataProvider';
import {
  InvestmentAlertRule,
  InvestmentGoal,
  InvestmentJournalEntry,
  InvestmentPortfolio,
  InvestmentThesisEntry,
  InvestmentTransaction,
} from '@/types/investment';
import {
  DataDisclosureBar,
  MetricCard,
  MonochromeBarChart,
  MotionReveal,
  SectionHeader,
  SortableDataTable,
} from '@/components/investment/monochrome/MonochromePrimitives';
import { MonochromeWorkspaceProps } from './monochromeTypes';

export const MonochromePortfolioModules: React.FC<MonochromeWorkspaceProps> = ({
  uid,
  activeModuleId,
  onSelectModule,
  quotesMap,
  onOpenAsset,
  portfolios,
  activePortfolioId,
  setActivePortfolioId,
  transactions,
  portfolioAnalytics,
  demoMode,
  setDemoMode,
  onSavePortfolio,
  onDeletePortfolio,
  onSaveTransaction,
  onDeleteTransaction,
  watchlists,
  onCreateWatchlist,
  onDeleteWatchlist,
  onUpdateWatchlistAssets,
  alertRules,
  alertEvents,
  onSaveAlertRule,
  onToggleAlertRule,
  onDeleteAlertRule,
  onEvaluateAlerts,
  journalEntries,
  onSaveJournalEntry,
  onDeleteJournalEntry,
  theses,
  onSaveThesis,
  onDeleteThesis,
}) => {
  // Module 08: Portfolio & Transaction State
  const [newPortfolioName, setNewPortfolioName] = useState('');
  const [txAssetId, setTxAssetId] = useState('in-reliance');
  const [txType, setTxType] = useState<'BUY' | 'SELL' | 'DIVIDEND'>('BUY');
  const [txQty, setTxQty] = useState('10');
  const [txPrice, setTxPrice] = useState('');
  const [txFees, setTxFees] = useState('20');
  const [txDate, setTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [txNotes, setTxNotes] = useState('');

  // Module 09: Watchlist & Alerts State
  const [newWlName, setNewWlName] = useState('');
  const [selectedWlId, setSelectedWlId] = useState('');
  const [addWlAssetId, setAddWlAssetId] = useState('in-reliance');
  const [alertAssetId, setAlertAssetId] = useState('in-reliance');
  const [alertCond, setAlertCond] = useState<InvestmentAlertRule['conditionType']>('price_above');
  const [alertVal, setAlertVal] = useState('');
  const [evaluatingAlerts, setEvaluatingAlerts] = useState(false);
  const [evalMessage, setEvalMessage] = useState<string | null>(null);

  // Module 10: Dividend Center State
  const [dividendYieldMap, setDividendYieldMap] = useState<Record<string, number | null>>({});
  const [upcomingEvents, setUpcomingEvents] = useState<any[]>([]);

  // Module 11: Risk Center State
  const [corrResult, setCorrResult] = useState<{ symbols: string[]; matrix: (number | null)[][] } | null>(null);
  const [loadingRisk, setLoadingRisk] = useState(false);
  const [posCapital, setPosCapital] = useState('500000');
  const [posRiskPct, setPosRiskPct] = useState('1.5');
  const [posEntry, setPosEntry] = useState('1350');
  const [posStop, setPosStop] = useState('1260');

  // Module 12: Journal State
  const [jAssetId, setJAssetId] = useState('in-reliance');
  const [jAction, setJAction] = useState<InvestmentJournalEntry['actionType']>('Buy Rationale');
  const [jTitle, setJTitle] = useState('');
  const [jRationale, setJRationale] = useState('');
  const [jLessons, setJLessons] = useState('');
  const [jTags, setJTags] = useState('long-term, moat');
  const [jSearch, setJSearch] = useState('');

  // Module 13: Thesis Tracker State
  const [tAssetId, setTAssetId] = useState('in-reliance');
  const [tThesis, setTThesis] = useState('');
  const [tGrowth, setTGrowth] = useState('');
  const [tValuation, setTValuation] = useState('');
  const [tKpis, setTKpis] = useState('');
  const [tRisks, setTRisks] = useState('');
  const [tInvalidation, setTInvalidation] = useState('');
  const [tStatus, setTStatus] = useState<InvestmentThesisEntry['status']>('Intact');
  const [tReviewDate, setTReviewDate] = useState(() =>
    new Date(Date.now() + 90 * 86400 * 1000).toISOString().slice(0, 10)
  );

  // Ensure selected Watchlist stays synced
  useEffect(() => {
    if (!selectedWlId && watchlists.length > 0) {
      setSelectedWlId(watchlists[0].id);
    }
  }, [watchlists, selectedWlId]);

  // Fetch Dividend yields + calendar when in Dividend Center
  useEffect(() => {
    if (activeModuleId !== 'mod-dividend-center') return;
    let cancelled = false;
    const ids =
      portfolioAnalytics.holdings.length > 0
        ? portfolioAnalytics.holdings.slice(0, 6).map((h) => h.assetId)
        : ['in-coalindia', 'in-itc', 'in-powergrid', 'in-ongc', 'in-tcs'];

    Promise.all(
      ids.map(async (id) => {
        const res = await marketDataService.getStockResearch(id).catch(() => null);
        return [id, res?.research?.fundamentals.dividendYield.value ?? null] as const;
      })
    ).then((pairs) => {
      if (cancelled) return;
      const m: Record<string, number | null> = {};
      pairs.forEach(([id, y]) => (m[id] = y));
      setDividendYieldMap(m);
    });

    fetch('/api/investment/earnings?country=IN')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && Array.isArray(json?.events)) {
          setUpcomingEvents(json.events.slice(0, 8));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [activeModuleId, portfolioAnalytics.holdings]);

  // Compute Real Correlation Matrix for Risk Center
  useEffect(() => {
    if (activeModuleId !== 'mod-risk-center') return;
    let cancelled = false;
    setLoadingRisk(true);
    const targetIds =
      portfolioAnalytics.holdings.length >= 2
        ? portfolioAnalytics.holdings.slice(0, 5).map((h) => h.assetId)
        : ['in-reliance', 'in-tcs', 'in-hdfcbank', 'in-itc', 'idx-nifty50'];

    Promise.all(
      targetIds.map(async (id) => {
        const meta = CATALOG_BY_ID.get(id);
        const hist = await marketDataService.getHistoricalWithMetrics(id, '6m', '1d').catch(() => null);
        return {
          symbol: meta?.symbol || id,
          bars: hist?.bars || [],
        };
      })
    )
      .then((series) => {
        if (!cancelled) {
          const valid = series.filter((s) => s.bars.length >= 20);
          if (valid.length >= 2) {
            setCorrResult(calculateCorrelationMatrix(valid));
          } else {
            setCorrResult(null);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingRisk(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeModuleId, portfolioAnalytics.holdings]);

  const holdingColumns = useMemo<ColumnDef<PortfolioHoldingComputed>[]>(
    () => [
      {
        accessorKey: 'symbol',
        header: 'Holding',
        cell: ({ row }) => (
          <div className="text-left">
            <div className="font-bold text-[var(--inv-text)]">{row.original.symbol}</div>
            <div className="text-[10px] text-[var(--inv-text-muted)] truncate max-w-[140px]">{row.original.sector}</div>
          </div>
        ),
      },
      {
        accessorKey: 'quantity',
        header: 'Qty',
        cell: ({ row }) => <span className="font-mono text-[var(--inv-text)]">{row.original.quantity}</span>,
      },
      {
        accessorKey: 'avgCost',
        header: 'Avg Cost',
        cell: ({ row }) => (
          <span className="font-mono text-[var(--inv-text-secondary)]">
            {formatAssetPrice(row.original.avgCost, row.original.currency, row.original.assetClass as any)}
          </span>
        ),
      },
      {
        accessorKey: 'currentPrice',
        header: 'CMP',
        cell: ({ row }) => (
          <span className="font-mono font-bold text-[var(--inv-text)]">
            {formatAssetPrice(row.original.currentPrice, row.original.currency, row.original.assetClass as any)}
          </span>
        ),
      },
      {
        accessorKey: 'currentValue',
        header: 'Value',
        cell: ({ row }) => (
          <span className="font-mono font-bold text-[var(--inv-text)]">
            ₹{row.original.currentValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </span>
        ),
      },
      {
        accessorKey: 'unrealizedPnl',
        header: 'Unrealized P&L',
        cell: ({ row }) => {
          const v = row.original.unrealizedPnl;
          return (
            <span className={`font-mono font-semibold ${v >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'}`}>
              {v >= 0 ? '+' : '-'}₹{Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 })} (
              {row.original.unrealizedPnlPct >= 0 ? '+' : ''}
              {row.original.unrealizedPnlPct.toFixed(1)}%)
            </span>
          );
        },
      },
      {
        accessorKey: 'weightPct',
        header: 'Weight %',
        cell: ({ row }) => <span className="font-mono text-[var(--inv-text-secondary)]">{row.original.weightPct.toFixed(1)}%</span>,
      },
    ],
    []
  );

  // ==================== MODULE 08: MY PORTFOLIO ====================
  if (activeModuleId === 'mod-my-portfolio') {
    const handleAddTransaction = async (e: React.FormEvent) => {
      e.preventDefault();
      const asset = CATALOG_BY_ID.get(txAssetId);
      if (!asset) return;
      const qty = Number(txQty);
      const liveP = quotesMap.get(asset.id)?.price ?? 0;
      const price = Number(txPrice) || liveP;
      if (qty <= 0 || price <= 0) return;

      const tx: InvestmentTransaction = {
        id: `tx-${Date.now()}`,
        userId: uid || 'guest',
        portfolioId: activePortfolioId || 'port-core',
        assetId: asset.id,
        symbol: asset.symbol,
        name: asset.name,
        exchange: asset.exchange,
        sector: asset.sector,
        assetClass: asset.assetClass,
        currency: asset.currency,
        type: txType,
        quantity: qty,
        price,
        fees: Number(txFees) || 0,
        tradeDate: txDate,
        notes: txNotes.trim(),
        createdAt: Date.now(),
      };
      setDemoMode(false);
      await onSaveTransaction(tx);
      setTxNotes('');
      setTxPrice('');
    };

    const filteredTx = transactions.filter(
      (t) => !activePortfolioId || t.portfolioId === activePortfolioId
    );

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="08"
          title="My Portfolio & FIFO Ledger"
          subtitle="Deterministic FIFO lot accounting, realized/unrealized P&L, sector weights, and Actual/365 XIRR across multiple portfolios."
          badge={demoMode ? 'DEMO DATA' : `${portfolioAnalytics.holdings.length} OPEN POSITIONS`}
          rightSlot={
            <div className="flex flex-wrap items-center gap-2">
              {portfolios.length > 0 && (
                <select
                  value={activePortfolioId}
                  onChange={(e) => setActivePortfolioId(e.target.value)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.baseCurrency})
                    </option>
                  ))}
                </select>
              )}
              {transactions.length === 0 && (
                <button
                  type="button"
                  onClick={() => setDemoMode(!demoMode)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer ${
                    demoMode ? 'inv-btn-primary font-semibold' : 'inv-btn-secondary'
                  }`}
                >
                  {demoMode ? 'Exit Demo Data' : 'Load Demo Data'}
                </button>
              )}
            </div>
          }
        />

        {/* Portfolio KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <MetricCard
            label="Net Current Value"
            value={`₹${portfolioAnalytics.totalCurrentValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
            changePct={portfolioAnalytics.totalUnrealizedPnlPct}
            sublabel={`Cost Basis: ₹${portfolioAnalytics.totalInvestedCost.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          />
          <MetricCard
            label="Unrealized P&L"
            value={`${portfolioAnalytics.totalUnrealizedPnl >= 0 ? '+' : '-'}₹${Math.abs(
              portfolioAnalytics.totalUnrealizedPnl
            ).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
            changePct={portfolioAnalytics.totalUnrealizedPnlPct}
            sublabel={`Day P&L: ₹${portfolioAnalytics.dayPnl.toLocaleString('en-IN', { maximumFractionDigits: 0 })}`}
          />
          <MetricCard
            label="Realized P&L + Dividends"
            value={`₹${(portfolioAnalytics.totalRealizedPnl + portfolioAnalytics.totalDividends).toLocaleString(
              'en-IN',
              { maximumFractionDigits: 0 }
            )}`}
            sublabel={`Realized: ₹${portfolioAnalytics.totalRealizedPnl.toLocaleString('en-IN')} · Div: ₹${portfolioAnalytics.totalDividends.toLocaleString('en-IN')}`}
          />
          <MetricCard
            label="Portfolio XIRR"
            value={portfolioAnalytics.xirrPct !== null ? `${portfolioAnalytics.xirrPct.toFixed(2)}%` : 'N/A'}
            changePct={portfolioAnalytics.xirrPct}
            sublabel={portfolioAnalytics.cagrPct !== null ? `Simple CAGR: ${portfolioAnalytics.cagrPct.toFixed(2)}%` : 'Add dated cashflows'}
          />
        </div>

        {/* Create Portfolio & Record Transaction */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={handleAddTransaction} className="lg:col-span-2 financial-card p-4 space-y-3">
            <div className="text-xs font-bold text-[var(--inv-text)] flex items-center gap-2">
              <Plus className="w-4 h-4 text-[var(--inv-primary)]" /> Record Transaction (FIFO Ledger)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <select
                value={txAssetId}
                onChange={(e) => setTxAssetId(e.target.value)}
                className="col-span-2 sm:col-span-1 px-2.5 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                {INVESTMENT_ASSET_CATALOG.filter((a) =>
                  ['indian_equity', 'us_equity', 'us_etf', 'crypto', 'mutual_fund'].includes(a.assetClass)
                ).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol} · {a.name}
                  </option>
                ))}
              </select>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as any)}
                className="px-2.5 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                <option value="BUY">BUY</option>
                <option value="SELL">SELL</option>
                <option value="DIVIDEND">DIVIDEND</option>
              </select>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="px-2.5 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
              <input
                type="number"
                step="any"
                required
                value={txQty}
                onChange={(e) => setTxQty(e.target.value)}
                placeholder="Quantity"
                className="px-2.5 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
              <input
                type="number"
                step="any"
                value={txPrice}
                onChange={(e) => setTxPrice(e.target.value)}
                placeholder={
                  quotesMap.get(txAssetId)?.price
                    ? `Price (CMP ${quotesMap.get(txAssetId)?.price})`
                    : 'Execution Price'
                }
                className="px-2.5 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
              <input
                type="number"
                step="any"
                value={txFees}
                onChange={(e) => setTxFees(e.target.value)}
                placeholder="Brokerage/Fees"
                className="px-2.5 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={txNotes}
                onChange={(e) => setTxNotes(e.target.value)}
                placeholder="Execution note / rationale..."
                className="flex-1 min-w-[180px] px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
              <button
                type="submit"
                className="inv-btn-primary px-4 py-2 rounded-lg text-xs font-bold cursor-pointer"
              >
                Save to Portfolio
              </button>
            </div>
          </form>

          <div className="financial-card p-4 space-y-3">
            <div className="text-xs font-bold text-[var(--inv-text)] flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-[var(--inv-violet)]" /> Manage Portfolios
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newPortfolioName}
                onChange={(e) => setNewPortfolioName(e.target.value)}
                placeholder="New portfolio name..."
                className="flex-1 px-2.5 py-1.5 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newPortfolioName.trim()) return;
                  const p: InvestmentPortfolio = {
                    id: `port-${Date.now()}`,
                    userId: uid || 'guest',
                    name: newPortfolioName.trim(),
                    baseCurrency: 'INR',
                    benchmarkId: 'idx-nifty50',
                    cashBalance: 0,
                    createdAt: Date.now(),
                    updatedAt: Date.now(),
                  };
                  await onSavePortfolio(p);
                  setActivePortfolioId(p.id);
                  setNewPortfolioName('');
                }}
                className="inv-btn-primary px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
              >
                Create
              </button>
            </div>
            <div className="space-y-1.5 max-h-28 overflow-y-auto">
              {portfolios.map((p) => (
                <div
                  key={p.id}
                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                    p.id === activePortfolioId
                      ? 'border-[var(--inv-primary)] bg-[var(--inv-primary-soft)]'
                      : 'border-[var(--inv-border)] bg-[var(--inv-elevated)] hover:bg-[var(--inv-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActivePortfolioId(p.id)}
                    className="font-semibold text-[var(--inv-text)] truncate cursor-pointer"
                  >
                    {p.name}
                  </button>
                  {portfolios.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeletePortfolio(p.id)}
                      className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Holdings Table */}
        <SortableDataTable
          data={portfolioAnalytics.holdings}
          columns={holdingColumns}
          centerHeaders={false}
          emptyMessage="No open holdings in this portfolio. Record a BUY transaction or toggle Load Demo Data to inspect analytics."
          onRowClick={(h) => {
            const a = CATALOG_BY_ID.get(h.assetId);
            if (a) onOpenAsset(a, quotesMap.get(a.id));
          }}
        />

        {/* Transaction Ledger */}
        {filteredTx.length > 0 && (
          <div className="financial-card p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--inv-text-secondary)]">
              Transaction History ({filteredTx.length})
            </h3>
            <div className="divide-y divide-[var(--inv-border-subtle)]">
              {filteredTx.slice(0, 15).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${
                        tx.type === 'BUY'
                          ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-[var(--inv-gain)]'
                          : tx.type === 'SELL'
                            ? 'border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-[var(--inv-loss)]'
                            : 'border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)]'
                      }`}
                    >
                      {tx.type}
                    </span>
                    <div className="min-w-0">
                      <span className="font-bold text-[var(--inv-text)]">{tx.symbol}</span>{' '}
                      <span className="font-mono text-[var(--inv-text-secondary)]">
                        {tx.quantity} @ {tx.price} · {tx.tradeDate}
                      </span>
                      {tx.notes && <div className="text-[11px] text-[var(--inv-text-muted)] truncate">{tx.notes}</div>}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteTransaction(tx.id)}
                    className="p-1.5 text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                    title="Delete transaction"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </MotionReveal>
    );
  }

  // ==================== MODULE 09: WATCHLIST & ALERTS ====================
  if (activeModuleId === 'mod-watchlist-alerts') {
    const activeWl = watchlists.find((w) => w.id === selectedWlId) || watchlists[0];

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="09"
          title="Watchlist & Market Alert Engine"
          subtitle="Manage multi-asset watchlists and evaluate live threshold rules (price, 52W levels, % moves, fair value, and events)."
          badge={`${alertRules.filter((r) => r.active).length} ACTIVE RULES`}
          rightSlot={
            <button
              type="button"
              disabled={evaluatingAlerts}
              onClick={async () => {
                setEvaluatingAlerts(true);
                const hits = await onEvaluateAlerts();
                setEvalMessage(`Evaluated ${alertRules.length} rules — ${hits} new alert(s) triggered.`);
                setEvaluatingAlerts(false);
              }}
              className="inv-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${evaluatingAlerts ? 'animate-spin' : ''}`} />
              Evaluate Now
            </button>
          }
        />

        {evalMessage && (
          <div className="p-3 rounded-lg border border-[var(--inv-teal-border)] bg-[var(--inv-teal-soft)] text-xs font-mono text-[var(--inv-text)]">
            {evalMessage}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Watchlists Panel */}
          <div className="financial-card p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
                <Star className="w-4 h-4 text-[var(--inv-amber)]" /> Saved Watchlists
              </h3>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newWlName}
                  onChange={(e) => setNewWlName(e.target.value)}
                  placeholder="New list..."
                  className="px-2.5 py-1 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] w-28"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!newWlName.trim()) return;
                    await onCreateWatchlist(newWlName.trim());
                    setNewWlName('');
                  }}
                  className="inv-btn-primary px-2.5 py-1 rounded text-xs font-bold cursor-pointer"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {watchlists.map((w) => (
                <div
                  key={w.id}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs transition-colors ${
                    w.id === activeWl?.id
                      ? 'bg-[var(--inv-primary)] text-white border-[var(--inv-primary)] font-semibold'
                      : 'bg-[var(--inv-elevated)] text-[var(--inv-text-secondary)] border-[var(--inv-border)] hover:text-[var(--inv-text)]'
                  }`}
                >
                  <button type="button" onClick={() => setSelectedWlId(w.id)} className="cursor-pointer">
                    {w.name} ({w.assetIds.length})
                  </button>
                  {watchlists.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteWatchlist(w.id)}
                      className="opacity-75 hover:opacity-100 cursor-pointer"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>

            {activeWl && (
              <>
                <div className="flex gap-2">
                  <select
                    value={addWlAssetId}
                    onChange={(e) => setAddWlAssetId(e.target.value)}
                    className="flex-1 px-2.5 py-1.5 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                  >
                    {INVESTMENT_ASSET_CATALOG.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.symbol} · {a.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      if (!activeWl.assetIds.includes(addWlAssetId)) {
                        onUpdateWatchlistAssets(activeWl.id, [...activeWl.assetIds, addWlAssetId]);
                      }
                    }}
                    className="inv-btn-primary px-3 py-1.5 rounded text-xs font-bold cursor-pointer"
                  >
                    + Track
                  </button>
                </div>

                <div className="divide-y divide-[var(--inv-border-subtle)]">
                  {activeWl.assetIds.map((id) => {
                    const a = CATALOG_BY_ID.get(id);
                    if (!a) return null;
                    const q = quotesMap.get(id);
                    return (
                      <div key={id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => onOpenAsset(a, q)}
                          className="text-left hover:underline cursor-pointer min-w-0"
                        >
                          <div className="font-bold text-[var(--inv-text)]">{a.symbol}</div>
                          <div className="text-[11px] text-[var(--inv-text-muted)] truncate">{a.name}</div>
                        </button>
                        <div className="flex items-center gap-3 shrink-0 font-mono">
                          <div className="text-right">
                            <div className="font-bold text-[var(--inv-text)]">
                              {formatAssetPrice(q?.price ?? null, a.currency, a.assetClass)}
                            </div>
                            {q?.changePercent !== null && q?.changePercent !== undefined && (
                              <div
                                className={`text-[10px] font-semibold ${
                                  q.changePercent >= 0 ? 'text-[var(--inv-gain)]' : 'text-[var(--inv-loss)]'
                                }`}
                              >
                                {q.changePercent >= 0 ? '+' : ''}
                                {q.changePercent.toFixed(2)}%
                              </div>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateWatchlistAssets(
                                activeWl.id,
                                activeWl.assetIds.filter((x) => x !== id)
                              )
                            }
                            className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Alerts Builder & Logs */}
          <div className="financial-card p-4 space-y-4">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[var(--inv-primary)]" /> Create Price / Fair-Value / Event Alert
            </h3>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const asset = CATALOG_BY_ID.get(alertAssetId);
                const val = Number(alertVal);
                if (!asset || !Number.isFinite(val) || val <= 0) return;
                await onSaveAlertRule({
                  assetId: asset.id,
                  symbol: asset.symbol,
                  assetName: asset.name,
                  conditionType: alertCond,
                  thresholdValue: val,
                  active: true,
                  dataSource: quotesMap.get(asset.id)?.provider || 'Exchange Feed',
                });
                setAlertVal('');
              }}
              className="grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              <select
                value={alertAssetId}
                onChange={(e) => setAlertAssetId(e.target.value)}
                className="px-2.5 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                {INVESTMENT_ASSET_CATALOG.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.symbol}
                  </option>
                ))}
              </select>
              <select
                value={alertCond}
                onChange={(e) => setAlertCond(e.target.value as any)}
                className="px-2.5 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
              >
                <option value="price_above">Price Above</option>
                <option value="price_below">Price Below</option>
                <option value="pct_move_abs">% Move (&gt;=)</option>
                <option value="fair_value_below">Below Fair Value</option>
                <option value="week52_high">52W High Breakout</option>
                <option value="week52_low">52W Low Breakdown</option>
                <option value="volume_spike">Volume Spike</option>
              </select>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  step="any"
                  required
                  value={alertVal}
                  onChange={(e) => setAlertVal(e.target.value)}
                  placeholder="Threshold"
                  className="flex-1 px-2.5 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono min-w-0"
                />
                <button type="submit" className="inv-btn-primary px-3 py-2 rounded text-xs font-bold cursor-pointer">
                  Save
                </button>
              </div>
            </form>

            <div className="divide-y divide-[var(--inv-border-subtle)] max-h-56 overflow-y-auto">
              {alertRules.length === 0 ? (
                <div className="py-4 text-xs text-[var(--inv-text-muted)]">No alert rules created yet.</div>
              ) : (
                alertRules.map((r) => (
                  <div key={r.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-bold text-[var(--inv-text)]">{r.symbol}</span>{' '}
                      <span className="font-mono text-[var(--inv-text-secondary)]">
                        {r.conditionType.replace(/_/g, ' ')} {r.thresholdValue}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleAlertRule(r.id, !r.active)}
                        className={`px-2 py-0.5 rounded font-mono text-[10px] font-bold border cursor-pointer ${
                          r.active
                            ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-[var(--inv-gain)]'
                            : 'border-[var(--inv-border)] bg-[var(--inv-elevated)] text-[var(--inv-text-muted)]'
                        }`}
                      >
                        {r.active ? 'ACTIVE' : 'PAUSED'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlertRule(r.id)}
                        className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {alertEvents.length > 0 && (
              <div className="pt-2 border-t border-[var(--inv-border)] space-y-1">
                <div className="text-[10px] font-mono uppercase text-[var(--inv-text-muted)]">Trigger Log</div>
                {alertEvents.slice(0, 5).map((ev) => (
                  <div key={ev.id} className="text-[11px] font-mono text-[var(--inv-text-secondary)]">
                    [{new Date(ev.triggeredAt).toLocaleTimeString()}] {ev.message}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </MotionReveal>
    );
  }

  // ==================== MODULE 10: DIVIDEND CENTER ====================
  if (activeModuleId === 'mod-dividend-center') {
    const divTxs = transactions.filter((t) => t.type === 'DIVIDEND');
    const yieldRows = Object.entries(dividendYieldMap).map(([id, yld]) => {
      const a = CATALOG_BY_ID.get(id);
      const q = quotesMap.get(id);
      return {
        assetId: id,
        symbol: a?.symbol || id,
        name: a?.name || id,
        price: q?.price ?? null,
        currency: a?.currency || 'INR',
        yieldPct: yld,
      };
    });

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="10"
          title="Dividend & Cashflow Center"
          subtitle="Track recorded portfolio dividend income alongside trailing disclosed dividend yields and corporate schedules."
          badge={`₹${portfolioAnalytics.totalDividends.toLocaleString('en-IN')} LOGGED`}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <MetricCard
            label="Logged Dividend Cashflow"
            value={`₹${portfolioAnalytics.totalDividends.toLocaleString('en-IN')}`}
            sublabel={`${divTxs.length} dividend transaction(s)`}
          />
          <MetricCard
            label="Tracked Dividend Leaders"
            value={String(yieldRows.filter((r) => (r.yieldPct ?? 0) > 0).length)}
            sublabel="Live yield disclosed via Yahoo Finance"
          />
          <MetricCard
            label="Corporate Event Feed"
            value={String(upcomingEvents.length)}
            sublabel="NSE/Global upcoming earnings & corporate windows"
          />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="financial-card p-4 space-y-3">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <PieChart className="w-4 h-4 text-[var(--inv-teal)]" /> Disclosed Trailing Dividend Yields
            </h3>
            <div className="divide-y divide-[var(--inv-border-subtle)]">
              {yieldRows.map((r) => (
                <div key={r.assetId} className="py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-[var(--inv-text)]">{r.symbol}</div>
                    <div className="text-[11px] text-[var(--inv-text-muted)]">{r.name}</div>
                  </div>
                  <div className="font-mono text-right">
                    <div
                      className={`font-bold ${
                        r.yieldPct !== null && r.yieldPct > 0
                          ? 'text-[var(--inv-gain)]'
                          : 'text-[var(--inv-text-muted)]'
                      }`}
                    >
                      {r.yieldPct !== null ? `${r.yieldPct.toFixed(2)}%` : 'Not Disclosed'}
                    </div>
                    <div className="text-[10px] text-[var(--inv-text-muted)]">
                      CMP {formatAssetPrice(r.price, r.currency, 'indian_equity')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="financial-card p-4 space-y-3">
            <h3 className="text-sm font-bold text-[var(--inv-text)]">Upcoming Earnings &amp; Corporate Calendar</h3>
            {upcomingEvents.length === 0 ? (
              <div className="p-4 text-xs text-[var(--inv-text-muted)] border border-dashed border-[var(--inv-border)] bg-[var(--inv-elevated)] rounded-lg">
                No upcoming corporate events disclosed in current calendar window. Exact ex-dividend dates require NSE corporate action feed.
              </div>
            ) : (
              <div className="divide-y divide-[var(--inv-border-subtle)]">
                {upcomingEvents.map((ev, idx) => (
                  <div key={idx} className="py-2 flex items-center justify-between text-xs font-mono">
                    <span className="font-bold text-[var(--inv-text)]">{ev.symbol || ev.company}</span>
                    <span className="text-[var(--inv-primary)] font-semibold">{ev.date || ev.quarter || 'Scheduled'}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </MotionReveal>
    );
  }

  // ==================== MODULE 11: RISK CENTER ====================
  if (activeModuleId === 'mod-risk-center') {
    const topWeight = portfolioAnalytics.holdings[0]?.weightPct || 0;
    const topSectorWeight = portfolioAnalytics.sectorWeights[0]?.weightPct || 0;
    const hhi = portfolioAnalytics.holdings.reduce((s, h) => s + Math.pow(h.weightPct / 100, 2), 0);

    const cap = Number(posCapital) || 0;
    const rp = Number(posRiskPct) || 0;
    const ent = Number(posEntry) || 0;
    const stp = Number(posStop) || 0;
    const riskPerShare = Math.abs(ent - stp);
    const maxLoss = (cap * rp) / 100;
    const recQty = riskPerShare > 0 ? Math.floor(maxLoss / riskPerShare) : 0;

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="11"
          title="Portfolio Risk & Correlation Center"
          subtitle="Quantify single-stock concentration (HHI), sector exposure, pairwise Pearson correlation, and ATR/stop position sizing."
          badge={portfolioAnalytics.holdings.length > 0 ? 'PORTFOLIO AUDIT' : 'BENCHMARK SAMPLE'}
        />

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <MetricCard
            label="Top Position Weight"
            value={`${topWeight.toFixed(1)}%`}
            sublabel={
              topWeight > 25
                ? 'Concentrated (>25% single-stock threshold)'
                : portfolioAnalytics.holdings[0]?.symbol || 'No open positions'
            }
          />
          <MetricCard
            label="Top Sector Concentration"
            value={`${topSectorWeight.toFixed(1)}%`}
            sublabel={portfolioAnalytics.sectorWeights[0]?.sector || 'Unallocated'}
          />
          <MetricCard
            label="Concentration Index (HHI)"
            value={portfolioAnalytics.holdings.length > 0 ? hhi.toFixed(2) : '0.00'}
            sublabel="0.15 = Diversified · >0.25 = Concentrated"
          />
        </div>

        {/* Correlation Matrix */}
        <div className="financial-card p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[var(--inv-text)] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[var(--inv-amber)]" /> 6-Month Daily Return Correlation Matrix (Pearson r)
            </h3>
            <span className="text-[11px] font-mono text-[var(--inv-text-muted)]">1.00 = Perfect Co-Movement · 0.00 = Uncorrelated</span>
          </div>

          {loadingRisk ? (
            <div className="py-8 text-center text-xs text-[var(--inv-text-muted)]">Computing aligned historical return matrix...</div>
          ) : corrResult ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono border-collapse">
                <thead>
                  <tr className="border-b border-[var(--inv-border)] bg-[var(--inv-elevated)]">
                    <th className="py-2.5 px-3 text-left text-[var(--inv-text-secondary)]">Asset</th>
                    {corrResult.symbols.map((sym) => (
                      <th key={sym} className="py-2.5 px-3 text-center text-[var(--inv-text)]">
                        {sym}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {corrResult.symbols.map((sym, i) => (
                    <tr key={sym} className="border-b border-[var(--inv-border-subtle)] last:border-b-0 bg-[var(--inv-panel)]">
                      <td className="py-2.5 px-3 text-left font-bold text-[var(--inv-text)]">{sym}</td>
                      {corrResult.matrix[i].map((val, j) => (
                        <td
                          key={`${i}-${j}`}
                          className={`py-2.5 px-3 text-center ${
                            i === j
                              ? 'text-[var(--inv-primary)] font-bold bg-[var(--inv-primary-soft)]'
                              : val !== null && Math.abs(val) >= 0.7
                                ? 'text-[var(--inv-amber)] font-semibold bg-[var(--inv-amber-soft)]'
                                : 'text-[var(--inv-text-secondary)]'
                          }`}
                        >
                          {val !== null ? val.toFixed(2) : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-6 text-center text-xs text-[var(--inv-text-muted)]">
              Insufficient overlapping historical daily closes for correlation computation.
            </div>
          )}
        </div>

        {/* Position Sizing Calculator */}
        <div className="financial-card p-4 space-y-3">
          <h3 className="text-sm font-bold text-[var(--inv-text)]">Risk-Based Position Sizing Calculator</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--inv-text-muted)] mb-1">Account Capital</label>
              <input
                type="number"
                value={posCapital}
                onChange={(e) => setPosCapital(e.target.value)}
                className="w-full px-3 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--inv-text-muted)] mb-1">Risk / Trade (%)</label>
              <input
                type="number"
                step="0.1"
                value={posRiskPct}
                onChange={(e) => setPosRiskPct(e.target.value)}
                className="w-full px-3 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--inv-text-muted)] mb-1">Entry Price</label>
              <input
                type="number"
                step="any"
                value={posEntry}
                onChange={(e) => setPosEntry(e.target.value)}
                className="w-full px-3 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono uppercase text-[var(--inv-text-muted)] mb-1">Invalidation / Stop</label>
              <input
                type="number"
                step="any"
                value={posStop}
                onChange={(e) => setPosStop(e.target.value)}
                className="w-full px-3 py-2 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
              />
            </div>
          </div>
          <div className="p-3 rounded-lg border border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] flex flex-wrap items-center justify-between gap-3 text-xs font-mono text-[var(--inv-text-secondary)]">
            <span>Max Risk Amount: <strong className="text-[var(--inv-loss)]">₹{maxLoss.toLocaleString('en-IN')}</strong></span>
            <span>Recommended Quantity: <strong className="text-[var(--inv-primary)]">{recQty} shares</strong></span>
            <span>Capital Required: <strong className="text-[var(--inv-text)]">₹{(recQty * ent).toLocaleString('en-IN')}</strong></span>
          </div>
        </div>
      </MotionReveal>
    );
  }

  // ==================== MODULE 12: INVESTMENT JOURNAL ====================
  if (activeModuleId === 'mod-investment-journal') {
    const filteredJournal = journalEntries.filter((j) =>
      `${j.title} ${j.symbol || ''} ${j.rationale} ${j.lessonsLearned}`
        .toLowerCase()
        .includes(jSearch.trim().toLowerCase())
    );

    return (
      <MotionReveal className="space-y-5">
        <SectionHeader
          number="12"
          title="Investment Decision Journal"
          subtitle="Document buy/sell rationales, behavioral observations, and post-investment lessons privately in Firestore."
          badge={`${journalEntries.length} ENTRIES`}
        />

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!jTitle.trim() || !jRationale.trim()) return;
            const asset = CATALOG_BY_ID.get(jAssetId);
            await onSaveJournalEntry({
              id: `jnl-${Date.now()}`,
              userId: uid || 'guest',
              assetId: asset?.id,
              symbol: asset?.symbol,
              assetName: asset?.name,
              actionType: jAction,
              title: jTitle.trim(),
              rationale: jRationale.trim(),
              lessonsLearned: jLessons.trim(),
              entryDate: new Date().toISOString().slice(0, 10),
              tags: jTags
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean),
              createdAt: Date.now(),
              updatedAt: Date.now(),
            });
            setJTitle('');
            setJRationale('');
            setJLessons('');
          }}
          className="financial-card p-4 space-y-3"
        >
          <div className="text-xs font-bold text-[var(--inv-text)] flex items-center gap-2">
            <NotebookPen className="w-4 h-4 text-[var(--inv-violet)]" /> New Decision Entry
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={jAssetId}
              onChange={(e) => setJAssetId(e.target.value)}
              className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            >
              {INVESTMENT_ASSET_CATALOG.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.symbol} · {a.name}
                </option>
              ))}
            </select>
            <select
              value={jAction}
              onChange={(e) => setJAction(e.target.value as any)}
              className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            >
              <option value="Buy Rationale">Buy Rationale</option>
              <option value="Sell Rationale">Sell Rationale</option>
              <option value="Review Note">Review Note</option>
              <option value="Lesson Learned">Lesson Learned</option>
              <option value="Mistake Audit">Mistake Audit</option>
            </select>
            <input
              type="text"
              required
              value={jTitle}
              onChange={(e) => setJTitle(e.target.value)}
              placeholder="Headline (e.g. Accumulated on margin expansion)"
              className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <textarea
              rows={2}
              required
              value={jRationale}
              onChange={(e) => setJRationale(e.target.value)}
              placeholder="Decision rationale, numbers, and expectations..."
              className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            />
            <textarea
              rows={2}
              value={jLessons}
              onChange={(e) => setJLessons(e.target.value)}
              placeholder="Behavioral check & key takeaway..."
              className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <input
              type="text"
              value={jTags}
              onChange={(e) => setJTags(e.target.value)}
              placeholder="Comma-separated tags"
              className="px-3 py-1.5 rounded border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] w-64"
            />
            <button type="submit" className="inv-btn-primary px-4 py-2 rounded-lg text-xs font-bold cursor-pointer">
              Save Journal Entry
            </button>
          </div>
        </form>

        <div className="space-y-3">
          <input
            type="text"
            value={jSearch}
            onChange={(e) => setJSearch(e.target.value)}
            placeholder="Search journal entries..."
            className="w-full sm:w-80 px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          />
          {filteredJournal.length === 0 ? (
            <div className="financial-card p-8 text-center text-xs text-[var(--inv-text-muted)]">
              No journal entries recorded yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredJournal.map((j) => {
                const actionColor =
                  j.actionType === 'Buy Rationale'
                    ? 'text-[var(--inv-gain)]'
                    : j.actionType === 'Sell Rationale'
                      ? 'text-[var(--inv-loss)]'
                      : j.actionType === 'Mistake Audit'
                        ? 'text-[var(--inv-amber)]'
                        : 'text-[var(--inv-primary)]';
                return (
                  <div key={j.id} className="financial-card p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[10px] font-mono uppercase text-[var(--inv-text-muted)]">
                          <span className={`font-bold ${actionColor}`}>{j.actionType}</span> · {j.symbol || 'General'} · {j.entryDate}
                        </div>
                        <h4 className="text-sm font-bold text-[var(--inv-text)] mt-0.5">{j.title}</h4>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteJournalEntry(j.id)}
                        className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">{j.rationale}</p>
                    {j.lessonsLearned && (
                      <p className="text-xs text-[var(--inv-text-secondary)] border-t border-[var(--inv-border-subtle)] pt-2">
                        <strong className="text-[var(--inv-text)]">Lesson:</strong> {j.lessonsLearned}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </MotionReveal>
    );
  }

  // ==================== MODULE 13: THESIS TRACKER ====================
  return (
    <MotionReveal className="space-y-5">
      <SectionHeader
        number="13"
        title="Equity Thesis Tracker"
        subtitle="Maintain pre-committed growth assumptions, valuation guardrails, and thesis invalidation conditions per company."
        badge={`${theses.length} THESES`}
      />

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!tThesis.trim()) return;
          const asset = CATALOG_BY_ID.get(tAssetId);
          if (!asset) return;
          await onSaveThesis({
            id: `ths-${Date.now()}`,
            userId: uid || 'guest',
            assetId: asset.id,
            symbol: asset.symbol,
            assetName: asset.name,
            originalThesis: tThesis.trim(),
            expectedGrowthAssumption: tGrowth.trim() || '12–15% EPS CAGR',
            valuationAssumption: tValuation.trim() || 'Fair P/E band',
            keyPerformanceIndicators: tKpis.trim() || 'ROCE, Operating Margin',
            keyRisks: tRisks.trim(),
            invalidationConditions: tInvalidation.trim() || 'ROCE drops below 12% for 4 quarters',
            status: tStatus,
            reviewDate: tReviewDate,
            recentDevelopments: '',
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          setTThesis('');
          setTRisks('');
        }}
        className="financial-card p-4 space-y-3"
      >
        <div className="text-xs font-bold text-[var(--inv-text)] flex items-center gap-2">
          <Target className="w-4 h-4 text-[var(--inv-teal)]" /> Register Conviction Thesis
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <select
            value={tAssetId}
            onChange={(e) => setTAssetId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          >
            {INVESTMENT_ASSET_CATALOG.map((a) => (
              <option key={a.id} value={a.id}>
                {a.symbol} · {a.name}
              </option>
            ))}
          </select>
          <select
            value={tStatus}
            onChange={(e) => setTStatus(e.target.value as any)}
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          >
            <option value="Intact">Status: Intact</option>
            <option value="Monitor Closely">Status: Monitor Closely</option>
            <option value="Invalidated">Status: Invalidated</option>
            <option value="Realized">Status: Realized</option>
          </select>
          <input
            type="date"
            value={tReviewDate}
            onChange={(e) => setTReviewDate(e.target.value)}
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)] font-mono"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <textarea
            rows={2}
            required
            value={tThesis}
            onChange={(e) => setTThesis(e.target.value)}
            placeholder="Core thesis & durable competitive advantage..."
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          />
          <textarea
            rows={2}
            value={tInvalidation}
            onChange={(e) => setTInvalidation(e.target.value)}
            placeholder="Explicit invalidation trigger (when to exit)..."
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <input
            value={tGrowth}
            onChange={(e) => setTGrowth(e.target.value)}
            placeholder="Expected Growth (e.g. 15% PAT CAGR)"
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          />
          <input
            value={tValuation}
            onChange={(e) => setTValuation(e.target.value)}
            placeholder="Valuation Guardrail (e.g. P/E < 28x)"
            className="px-3 py-2 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
          />
          <button type="submit" className="inv-btn-primary px-4 py-2 rounded-lg text-xs font-bold cursor-pointer">
            Save Thesis
          </button>
        </div>
      </form>

      {theses.length === 0 ? (
        <div className="financial-card p-8 text-center text-xs text-[var(--inv-text-muted)]">
          No equity theses registered yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {theses.map((th) => {
            const statusClass =
              th.status === 'Intact'
                ? 'border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-[var(--inv-gain)]'
                : th.status === 'Monitor Closely'
                  ? 'border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)]'
                  : th.status === 'Invalidated'
                    ? 'border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-[var(--inv-loss)]'
                    : 'border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] text-[var(--inv-primary)]';
            return (
              <div key={th.id} className="financial-card p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-[var(--inv-text)]">{th.symbol}</span>
                      <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${statusClass}`}>
                        {th.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--inv-text-muted)]">
                      {th.assetName} · Review: {th.reviewDate}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteThesis(th.id)}
                    className="text-[var(--inv-text-muted)] hover:text-[var(--inv-loss)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">{th.originalThesis}</p>
                <div className="grid grid-cols-2 gap-2 text-[11px] font-mono text-[var(--inv-text-muted)] pt-1 border-t border-[var(--inv-border-subtle)]">
                  <div>Growth: {th.expectedGrowthAssumption}</div>
                  <div>Valuation: {th.valuationAssumption}</div>
                </div>
                <div className="text-[11px] text-[var(--inv-text-secondary)]">
                  <strong className="text-[var(--inv-loss)]">Invalidation Trigger:</strong> {th.invalidationConditions}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </MotionReveal>
  );
};
