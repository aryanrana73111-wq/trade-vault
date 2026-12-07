import React from 'react';
import { Info, Plus, Server, X } from 'lucide-react';

interface CustodyTransferNoticeModalProps {
  mode: 'send' | 'receive' | null;
  onClose: () => void;
  onRecordBuyInstead: () => void;
  onOpenProviders: () => void;
}

export const CustodyTransferNoticeModal: React.FC<CustodyTransferNoticeModalProps> = ({
  mode,
  onClose,
  onRecordBuyInstead,
  onOpenProviders,
}) => {
  if (!mode) return null;

  const isSend = mode === 'send';

  return (
    <div
      className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isSend ? 'External Send Information' : 'External Receive Information'}
    >
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl border border-[var(--investment-glass-border)] bg-[var(--investment-glass-background-strong)] backdrop-blur-2xl shadow-2xl p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center shrink-0">
              <Info className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-[var(--inv-text)]">
                {isSend ? 'External Transfers Unsupported' : 'Custody Deposits Unsupported'}
              </h2>
              <p className="text-xs text-[var(--inv-text-muted)]">
                Portfolio Research &amp; Ledger Mode
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-9 h-9 rounded-xl border border-[var(--inv-border)] flex items-center justify-center text-[var(--inv-text-muted)] hover:text-[var(--inv-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[var(--inv-text-secondary)] leading-relaxed">
          TradeVault Investment Center tracks market intelligence, analytics, and your FIFO ledger. It does not custody funds or connect to external crypto wallets or demat accounts for {isSend ? 'outbound transfers' : 'inbound deposits'}.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onRecordBuyInstead();
            }}
            className="inv-btn-primary min-h-[44px] px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Record Holding Entry
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenProviders();
            }}
            className="inv-btn-secondary min-h-[44px] px-4 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Server className="w-3.5 h-3.5 text-[var(--accent)]" />
            Data Feeds Status
          </button>
        </div>
      </div>
    </div>
  );
};
