import React, { useState } from 'react';
import { X, HelpCircle, CheckCircle2, AlertTriangle } from 'lucide-react';
import { HOW_TO_USE_GUIDES } from '@/config/investmentFeatures';

interface HowToUseDrawerProps {
  onClose: () => void;
}

export const HowToUseDrawer: React.FC<HowToUseDrawerProps> = ({ onClose }) => {
  const [selectedId, setSelectedId] = useState(HOW_TO_USE_GUIDES[0].id);
  const guide = HOW_TO_USE_GUIDES.find((g) => g.id === selectedId) || HOW_TO_USE_GUIDES[0];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2b] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-200 dark:border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] text-[var(--accent)] flex items-center justify-center">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                How to Use Investment Center
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Plain-language workflows, data sources & metric guides
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-col md:flex-row flex-1 overflow-hidden">
          <div className="md:w-64 border-b md:border-b-0 md:border-r border-slate-200 dark:border-white/10 p-3 space-y-1 overflow-y-auto max-h-48 md:max-h-none bg-slate-50/70 dark:bg-[#131824]">
            {HOW_TO_USE_GUIDES.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedId(g.id)}
                className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  g.id === guide.id
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/5'
                }`}
              >
                {g.title}
              </button>
            ))}
          </div>

          <div className="flex-1 p-5 overflow-y-auto space-y-4">
            <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">{guide.title}</h3>

            <div className="p-3.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638]">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                What This Workflow Does
              </div>
              <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                {guide.whatItDoes}
              </p>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mb-1">Required Data Provider</div>
              <p className="text-xs text-slate-600 dark:text-slate-400">{guide.requiredData}</p>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mb-2">Step-by-Step</div>
              <ol className="space-y-2">
                {guide.steps.map((s, idx) => (
                  <li key={idx} className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300">
                    <CheckCircle2 className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            </div>

            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white mb-1">
                How to Interpret Metrics
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {guide.metricInterpretation}
              </p>
            </div>

            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-950 dark:text-amber-100">Important Limitations: </span>
                {guide.limitations}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
