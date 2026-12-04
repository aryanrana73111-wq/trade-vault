import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export type ConfirmDialogVariant = 'default' | 'danger' | 'warning';

export interface ConfirmDialogDetailItem {
  label: string;
  value: string;
  highlight?: 'positive' | 'negative' | 'accent' | 'neutral';
}

export interface ConfirmDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  title: string;
  message?: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmDialogVariant;
  details?: ConfirmDialogDetailItem[];
  note?: React.ReactNode;
  isLoading?: boolean;
  error?: string | null;
}

/**
 * Accessible reusable confirmation dialog for important Competition Arena and Account actions.
 * Features:
 * - role="alertdialog" + aria-modal + aria-labelledby + aria-describedby
 * - Focus trap inside dialog + focus restoration to triggering element on close
 * - Escape key support (disabled while action is in-flight)
 * - Double-click prevention with loading indicator & inline error handling
 * - Restrained danger styling & mobile-responsive layout
 */
export function ConfirmDialog({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'default',
  details,
  note,
  isLoading: externalLoading = false,
  error: externalError = null,
}: ConfirmDialogProps) {
  const bodyContent = message ?? description;
  const [internalLoading, setInternalLoading] = useState(false);
  const [internalError, setInternalError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  const busy = externalLoading || internalLoading;
  const displayError = externalError || internalError;

  // Reset internal error when opening/closing
  useEffect(() => {
    if (isOpen) {
      setInternalError(null);
      previouslyFocusedRef.current = document.activeElement as HTMLElement | null;
      // Focus Cancel button for destructive actions, Confirm button for safe defaults
      requestAnimationFrame(() => {
        if (variant === 'danger') {
          cancelBtnRef.current?.focus();
        } else {
          confirmBtnRef.current?.focus();
        }
      });
    } else if (previouslyFocusedRef.current) {
      previouslyFocusedRef.current.focus?.();
      previouslyFocusedRef.current = null;
    }
  }, [isOpen, variant]);

  // Escape key & focus trap
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!busy) {
          e.preventDefault();
          onClose();
        }
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusables = dialogRef.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, busy, onClose]);

  const handleConfirmClick = async () => {
    if (busy) return;
    setInternalLoading(true);
    setInternalError(null);
    try {
      await onConfirm();
    } catch (err: any) {
      setInternalError(err?.message || 'Action failed. Please try again.');
    } finally {
      setInternalLoading(false);
    }
  };

  if (!isOpen) return null;

  const iconContainerClass =
    variant === 'danger'
      ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400 border-rose-500/25'
      : variant === 'warning'
      ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400 border-amber-500/25'
      : 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]';

  const confirmBtnClass =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white border-transparent shadow-xs'
      : variant === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white border-transparent shadow-xs'
      : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--accent-foreground)] border-transparent shadow-xs';

  const dialog = (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={() => {
        if (!busy) onClose();
      }}
      role="presentation"
    >
      <div
        ref={dialogRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="tv-confirm-dialog-title"
        aria-describedby="tv-confirm-dialog-message"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#1e1e1e] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150"
      >
        <div className="p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3.5">
            <div
              className={cn(
                'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 mt-0.5',
                iconContainerClass
              )}
            >
              {variant === 'danger' ? (
                <ShieldAlert className="w-5 h-5" />
              ) : variant === 'warning' ? (
                <AlertTriangle className="w-5 h-5" />
              ) : (
                <CheckCircle2 className="w-5 h-5" />
              )}
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <h3
                  id="tv-confirm-dialog-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-100 leading-snug"
                >
                  {title}
                </h3>
                <button
                  type="button"
                  onClick={() => !busy && onClose()}
                  disabled={busy}
                  aria-label="Close confirmation dialog"
                  className="p-1 -mr-1 -mt-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors disabled:opacity-40 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                id="tv-confirm-dialog-message"
                className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed"
              >
                {bodyContent}
              </div>
            </div>
          </div>

          {details && details.length > 0 && (
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-black/25 p-3 space-y-1.5 text-xs">
              {details.map((item, index) => (
                <div key={`${item.label}-${index}`} className="flex items-center justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400">{item.label}</span>
                  <span
                    className={cn(
                      'font-semibold font-mono text-right truncate',
                      item.highlight === 'positive'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : item.highlight === 'negative'
                        ? 'text-rose-600 dark:text-rose-400'
                        : item.highlight === 'accent'
                        ? 'text-[var(--accent)]'
                        : 'text-slate-900 dark:text-slate-100'
                    )}
                  >
                    {item.value}
                  </span>
                </div>
              ))}
            </div>
          )}

          {note && (
            <div className="rounded-xl border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-white/[0.03] px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 flex items-start gap-2 leading-relaxed">
              <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">{note}</div>
            </div>
          )}

          {displayError && (
            <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="flex-1">{displayError}</span>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2 border-t border-slate-100 dark:border-white/[0.08]">
            <Button
              ref={cancelBtnRef}
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={busy}
              className="w-full sm:w-auto h-9 text-xs font-semibold cursor-pointer"
            >
              {cancelLabel}
            </Button>
            <Button
              ref={confirmBtnRef}
              type="button"
              size="sm"
              onClick={handleConfirmClick}
              disabled={busy}
              className={cn(
                'w-full sm:w-auto h-9 text-xs font-bold gap-1.5 min-w-[120px] cursor-pointer',
                confirmBtnClass
              )}
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{busy ? 'Processing...' : confirmLabel}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(dialog, document.body);
  }
  return dialog;
}
