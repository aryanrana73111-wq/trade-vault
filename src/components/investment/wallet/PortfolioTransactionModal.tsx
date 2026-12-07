import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Search, X } from 'lucide-react';
import { CATALOG_BY_ID, INVESTMENT_ASSET_CATALOG } from '@/config/investmentCatalog';
import { PortfolioHoldingComputed } from '@/lib/investmentCalculators';
import { formatAssetPrice } from '@/lib/investmentFormat';
import { validatePortfolioTransactionInput } from '@/lib/investmentPortfolioHistory';
import { InvestmentTransaction, MarketQuote } from '@/types/investment';
import { AssetLogo } from '@/components/investment/AssetLogo';

interface PortfolioTransactionModalProps {
  open: boolean;
  initialType?: 'BUY' | 'SELL';
  initialAssetId?: string;
  portfolioId: string;
  portfolioName: string;
  holdings: PortfolioHoldingComputed[];
  quotesMap: Map<string, MarketQuote>;
  onSaveTransaction: (
    tx: Omit<InvestmentTransaction, 'id' | 'userId' | 'createdAt'>
  ) => Promise<void>;
  onClose: () => void;
}

export const PortfolioTransactionModal: React.FC<PortfolioTransactionModalProps> = ({
  open,
  initialType = 'BUY',
  initialAssetId,
  portfolioId,
  portfolioName,
  holdings,
  quotesMap,
  onSaveTransaction,
  onClose,
}) => {
  const [type, setType] = useState<'BUY' | 'SELL'>(initialType);
  const [assetId, setAssetId] = useState<string>(
    initialAssetId || holdings[0]?.assetId || 'in-reliance'
  );
  const [assetQuery, setAssetQuery] = useState('');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('');
  const [fees, setFees] = useState('0');
  const [tradeDate, setTradeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!open) return;
    setType(initialType);
    const defaultId =
      initialAssetId ||
      (initialType === 'SELL' ? holdings[0]?.assetId : undefined) ||
      'in-reliance';
    setAssetId(defaultId);
    const qPrice = quotesMap.get(defaultId)?.price;
    setPrice(qPrice !== null && qPrice !== undefined ? String(qPrice) : '');
    setQty('1');
    setFees('0');
    setTradeDate(new Date().toISOString().slice(0, 10));
    setNotes('');
    setError(null);
    setSavedNotice(false);
    setAssetQuery('');
  }, [open, initialType, initialAssetId]);

  const selectedAsset = CATALOG_BY_ID.get(assetId);
  const selectedQuote = quotesMap.get(assetId);
  const heldHolding = holdings.find((h) => h.assetId === assetId);
  const heldQty = heldHolding?.quantity ?? 0;

  const selectableAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    const base =
      type === 'SELL' && holdings.length > 0 && !q
        ? holdings
            .map((h) => CATALOG_BY_ID.get(h.assetId))
            .filter((a): a is NonNullable<typeof a> => Boolean(a))
        : INVESTMENT_ASSET_CATALOG;
    if (!q) return base.slice(0, 40);
    return INVESTMENT_ASSET_CATALOG.filter(
      (a) =>
        a.symbol.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.exchange.toLowerCase().includes(q)
    ).slice(0, 40);
  }, [assetQuery, type, holdings]);

  if (!open) return null;

  const numericQty = Number(qty);
  const numericPrice = Number(price);
  const numericFees = Number(fees || 0);
  const totalEst =
    Number.isFinite(numericQty) && Number.isFinite(numericPrice)
      ? Math.max(0, numericQty * numericPrice + (type === 'BUY' ? numericFees : -numericFees))
      : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const check = validatePortfolioTransactionInput({
      type,
      assetId,
      quantity: numericQty,
      price: numericPrice,
      fees: numericFees,
      tradeDate,
      heldQuantity: heldQty,
    });
    if (!check.valid) {
      setError(check.error || 'Please check transaction inputs.');
      return;
    }

    const meta = CATALOG_BY_ID.get(assetId);
    const h = heldHolding;
    setSubmitting(true);
    try {
      await onSaveTransaction({
        portfolioId,
        assetId,
        symbol: meta?.symbol || h?.symbol || assetId,
        name: meta?.name || h?.name || assetId,
        exchange: meta?.exchange || h?.exchange || 'NSE',
        sector: meta?.sector || h?.sector,
        assetClass: meta?.assetClass || (h?.assetClass as any) || 'indian_equity',
        currency: meta?.currency || selectedQuote?.currency || h?.currency || 'INR',
        type,
        quantity: numericQty,
        price: numericPrice,
        fees: numericFees,
        tradeDate,
        notes: notes.trim(),
      });
      setSavedNotice(true);
      setTimeout(() => {
        onClose();
      }, 450);
    } catch (err: any) {
      setError(err?.message || 'Could not save portfolio transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayCurrency = selectedAsset?.currency || selectedQuote?.currency || heldHolding?.currency || 'INR';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={type === 'BUY' ? 'Record Buy Investment' : 'Record Sell Investment'}
    >
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl border border-[var(--investment-glass-border)] bg-[var(--investment-glass-background-strong)] backdrop-blur-2xl shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col">
        <div className="px-5 py-4 border-b border-[var(--inv-border)] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-extrabold text-[var(--inv-text)]">
              Record Portfolio {type === 'BUY' ? 'Buy' : 'Sell'}
            </h2>
            <p className="text-[11px] text-[var(--inv-text-muted)]">
              Portfolio: <span className="font-semibold text-[var(--inv-text-secondary)]">{portfolioName}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction modal"
            className="w-9 h-9 rounded-xl border border-[var(--inv-border)] flex items-center justify-center text-[var(--inv-text-muted)] hover:text-[var(--inv-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 overflow-y-auto">
          {/* BUY / SELL Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border)]">
            {(['BUY', 'SELL'] as const).map((t) => {
              const active = type === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setType(t);
                    setError(null);
                  }}
                  className={`min-h-[40px] rounded-xl text-xs font-bold transition-all cursor-pointer ${
                    active
                      ? t === 'BUY'
                        ? 'bg-[var(--accent)] text-[var(--accent-foreground)] shadow-xs'
                        : 'bg-rose-600 text-white shadow-xs'
                      : 'text-[var(--inv-text-secondary)] hover:text-[var(--inv-text)]'
                  }`}
                >
                  {t === 'BUY' ? 'Buy / Add Holding' : 'Sell / Reduce Holding'}
                </button>
              );
            })}
          </div>

          {/* Asset Picker (editable unless locked to a specific asset, still switchable cleanly) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <label className="font-semibold text-[var(--inv-text-secondary)]">Asset</label>
              <span className="font-mono text-[11px] text-[var(--inv-text-muted)]">
                Held: <strong className="text-[var(--inv-text)]">{heldQty.toLocaleString('en-US', { maximumFractionDigits: 4 })}</strong>
              </span>
            </div>

            {selectedAsset && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-elevated)]">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AssetLogo
                    assetId={selectedAsset.id}
                    symbol={selectedAsset.symbol}
                    name={selectedAsset.name}
                    assetClass={selectedAsset.assetClass}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--inv-text)] truncate">
                      {selectedAsset.name}
                    </div>
                    <div className="text-[11px] font-mono text-[var(--inv-text-muted)]">
                      {selectedAsset.symbol} · {selectedAsset.exchange}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono font-bold text-[var(--inv-text)]">
                    {formatAssetPrice(selectedQuote?.price ?? null, displayCurrency, selectedAsset.assetClass)}
                  </div>
                  {selectedQuote?.price ? (
                    <button
                      type="button"
                      onClick={() => setPrice(String(selectedQuote.price))}
                      className="text-[10px] font-semibold text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Use Live Price
                    </button>
                  ) : null}
                </div>
              </div>
            )}

            {!initialAssetId && (
              <div className="space-y-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[var(--inv-text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={assetQuery}
                    onChange={(e) => setAssetQuery(e.target.value)}
                    placeholder="Filter asset catalog by symbol or name..."
                    className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
                  />
                </div>
                <select
                  aria-label="Select Asset"
                  value={assetId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setAssetId(nextId);
                    const nextP = quotesMap.get(nextId)?.price;
                    if (nextP !== null && nextP !== undefined) setPrice(String(nextP));
                    setError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-semibold text-[var(--inv-text)]"
                >
                  {selectableAssets.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.symbol} — {a.name} ({a.exchange})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--inv-text-secondary)] mb-1">
                Quantity
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-sm font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--inv-text-secondary)] mb-1">
                Price ({displayCurrency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                required
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="Execution price"
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-sm font-mono text-[var(--inv-text)]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-[var(--inv-text-secondary)] mb-1">
                Trade Date
              </label>
              <input
                type="date"
                required
                value={tradeDate}
                onChange={(e) => setTradeDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-[var(--inv-text-secondary)] mb-1">
                Fees / Brokerage ({displayCurrency})
              </label>
              <input
                type="number"
                step="any"
                min="0"
                value={fees}
                onChange={(e) => setFees(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs font-mono text-[var(--inv-text)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--inv-text-secondary)] mb-1">
              Note (Optional)
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Core accumulation tranche"
              className="w-full px-3 py-2 rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] text-xs text-[var(--inv-text)]"
            />
          </div>

          <div className="p-3 rounded-2xl bg-[var(--inv-elevated)] border border-[var(--inv-border-subtle)] flex items-center justify-between text-xs">
            <span className="text-[var(--inv-text-secondary)]">Estimated Net Value</span>
            <span className="font-mono font-extrabold text-[var(--inv-text)]">
              {formatAssetPrice(totalEst, displayCurrency, selectedAsset?.assetClass)}
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-xl border border-[var(--inv-loss-border)] bg-[var(--inv-loss-soft)] text-xs text-[var(--inv-loss)] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {savedNotice && (
            <div className="p-3 rounded-xl border border-[var(--inv-gain-border)] bg-[var(--inv-gain-soft)] text-xs text-[var(--inv-gain)] flex items-center gap-2 font-semibold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Saved transaction to FIFO ledger.
            </div>
          )}

          <div className="flex items-start gap-2 text-[11px] text-[var(--inv-text-muted)]">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>
              Records a genuine FIFO entry in your TradeVault ledger. Live broker order routing is not executed.
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-2xl text-sm font-bold inv-btn-primary cursor-pointer disabled:opacity-50"
          >
            {submitting
              ? 'Saving Entry...'
              : type === 'BUY'
                ? 'Save Buy Entry'
                : 'Save Sell Entry'}
          </button>
        </form>
      </div>
    </div>
  );
};
