import React, { useEffect, useState } from 'react';
import { X, Server, RefreshCw, CheckCircle2, AlertTriangle, Lock, Radio } from 'lucide-react';
import { ProviderCapability } from '@/types/investment';
import { marketDataService } from '@/services/marketDataProvider';
import { formatShortTimestamp } from '@/lib/investmentFormat';

interface ProviderSettingsPanelProps {
  onClose: () => void;
}

export const ProviderSettingsPanel: React.FC<ProviderSettingsPanelProps> = ({ onClose }) => {
  const [providers, setProviders] = useState<ProviderCapability[]>([]);
  const [loading, setLoading] = useState(true);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { success: boolean; status: string; message?: string }>
  >({});

  const loadProviders = async () => {
    setLoading(true);
    try {
      const list = await marketDataService.getProviders();
      setProviders(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProviders();
  }, []);

  const handleTest = async (id: string) => {
    setTestingId(id);
    try {
      const res = await marketDataService.testProvider(id);
      setTestResults((prev) => ({ ...prev, [id]: res }));
      await loadProviders();
    } catch (err: any) {
      setTestResults((prev) => ({
        ...prev,
        [id]: {
          success: false,
          status: 'Provider Error',
          message: err?.message || 'Test request failed',
        },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const getStatusClass = (status: ProviderCapability['status']) => {
    if (status === 'Verified Live' || status === 'Connected') {
      return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35';
    }
    if (status === 'Verified Delayed' || status === 'End of Day') {
      return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/35';
    }
    return 'bg-slate-100 dark:bg-slate-800/70 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-white/10';
  };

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
              <Server className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                Market Data Providers & Capability Matrix
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Live WebSocket streams, delayed feeds, EOD NAV & verified logo proxy · Secrets remain strictly server-side
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
          <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#1e2638] text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2">
            <Lock className="w-4 h-4 text-[var(--accent)] shrink-0 mt-0.5" />
            <span>
              Optional authenticated providers (<code>UPSTOX_ACCESS_TOKEN</code> for NSE/BSE live,{' '}
              <code>TWELVE_DATA_API_KEY</code> for US/FX WebSocket, <code>FMP_API_KEY</code> for GAAP statements) are
              configured exclusively on the Node server — never exposed to browser JS.
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-slate-500">Checking provider capabilities...</div>
          ) : (
            <div className="space-y-3">
              {providers.map((p) => {
                const test = testResults[p.id];
                return (
                  <div
                    key={p.id}
                    className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent)]">
                          {p.role || p.updateType}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 dark:text-white">{p.name}</span>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold font-mono border ${getStatusClass(
                            p.status
                          )}`}
                        >
                          {p.status === 'Verified Live' && <Radio className="w-2.5 h-2.5 animate-pulse" />}
                          {p.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-semibold">Plan:</span> {p.dataPlan || p.updateType} ·{' '}
                        <span className="font-semibold">Live WS:</span> {p.liveCapability ? 'Yes' : 'No'} ·{' '}
                        <span className="font-semibold">Delayed/EOD:</span> {p.delayedCapability ? 'Yes' : p.updateType === 'Daily EOD' ? 'Daily EOD' : 'No'}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {p.dataTypes} · {p.limitations}
                      </div>
                      {p.lastSuccessfulRequest && (
                        <div className="text-[11px] font-mono text-slate-400">
                          Last verified tick/request: {formatShortTimestamp(p.lastSuccessfulRequest)}
                        </div>
                      )}
                      {test && (
                        <div
                          className={`text-xs font-medium flex items-center gap-1.5 pt-1 ${
                            test.success ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          {test.success ? (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          ) : (
                            <AlertTriangle className="w-3.5 h-3.5" />
                          )}
                          <span>
                            Test result: {test.status}
                            {test.message ? ` — ${test.message}` : ''}
                          </span>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleTest(p.id)}
                      disabled={testingId === p.id}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-white/10 hover:border-[var(--accent)] text-slate-700 dark:text-slate-200 cursor-pointer shrink-0 disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${testingId === p.id ? 'animate-spin' : ''}`} />
                      {testingId === p.id ? 'Testing...' : 'Test Connection'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
