import React from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { useSmartNavigation } from '@/contexts/NavigationHistoryContext';

export function UnsavedChangesModal() {
  const { showUnsavedModal, pendingNavigationPath, discardAndNavigate, cancelNavigation } = useSmartNavigation();

  if (!showUnsavedModal || !pendingNavigationPath) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div 
        className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-2xl p-6 space-y-4 animate-in fade-in zoom-in-95"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-modal-title"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-500 shrink-0">
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h2 id="unsaved-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
              You have unsaved changes
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Leaving this page will discard any unsaved modifications.
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200/60 dark:border-white/5">
          Are you sure you want to navigate away? Your changes have not been saved to your trading journal or cloud vault yet.
        </p>

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            onClick={cancelNavigation}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors"
          >
            Stay on Page
          </button>
          <button
            type="button"
            onClick={() => discardAndNavigate(pendingNavigationPath)}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors"
          >
            Discard Changes & Leave
          </button>
        </div>
      </div>
    </div>
  );
}
