import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Loader2, Search, X } from 'lucide-react';
import { InvestmentAssetClass, InvestmentInstrument, MarketQuote } from '@/types/investment';
import { AssetLogo } from './AssetLogo';
import { liveQuoteStore } from '@/investment/stores/liveQuoteStore';
import { formatAssetPrice } from '@/lib/investmentFormat';

export type AssetSearchResult = InvestmentInstrument;

interface InvestmentGlobalSearchProps {
  onSelect?: (asset: AssetSearchResult) => void;
  placeholder?: string;
  compact?: boolean;
}

const GROUP_LABELS: Record<string, string> = {
  indian_equity: 'Indian Stocks (NSE / BSE)',
  us_equity: 'US Stocks',
  crypto: 'Cryptocurrency',
  forex: 'Forex Pairs',
  metal: 'Metals & Commodities',
  commodity: 'Metals & Commodities',
  us_etf: 'ETFs',
  mutual_fund: 'Mutual Funds',
  indian_index: 'Indian Indices',
  us_index: 'Global Indices',
};

const FILTER_OPTIONS: { id: string; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'indian_equity', label: 'Indian Stocks' },
  { id: 'us_equity', label: 'US Stocks' },
  { id: 'forex', label: 'Forex' },
  { id: 'metal,commodity', label: 'Metals' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'us_etf', label: 'ETFs' },
  { id: 'mutual_fund', label: 'Mutual Funds' },
];

export const InvestmentGlobalSearch: React.FC<InvestmentGlobalSearchProps> = ({
  onSelect,
  placeholder = 'Search stocks, companies, Forex, crypto, metals and funds...',
  compact = false,
}) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [assetClassFilter, setAssetClassFilter] = useState('all');
  const [results, setResults] = useState<AssetSearchResult[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [mobileFullscreen, setMobileFullscreen] = useState(false);
  const [quickQuotes, setQuickQuotes] = useState<Record<string, MarketQuote>>({});

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close desktop dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Debounced server-side search across ALL 8,100+ NSE/BSE equities + global catalog
  useEffect(() => {
    const normalized = query.trim();
    if (normalized.length < 2) {
      setResults([]);
      setTotalMatches(0);
      setError(null);
      setLoading(false);
      setActiveIndex(-1);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const url = `/api/investment/search?q=${encodeURIComponent(normalized)}&assetClass=${encodeURIComponent(assetClassFilter)}&limit=28`;
        const response = await fetch(url, {
          signal: controller.signal,
          credentials: 'include',
        });
        if (!response.ok) throw new Error('Search service unavailable');
        const data = await response.json();
        const rows: AssetSearchResult[] = Array.isArray(data.results) ? data.results : [];
        setResults(rows);
        setTotalMatches(typeof data.total === 'number' ? data.total : rows.length);
        setActiveIndex(rows.length > 0 ? 0 : -1);

        // Fetch live/delayed quote snippets for the top 6 matches in background
        const topIds = rows.slice(0, 6).map((r) => r.assetId);
        if (topIds.length > 0) {
          fetch(`/api/investment/quotes?ids=${encodeURIComponent(topIds.join(','))}`, {
            signal: controller.signal,
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((qData) => {
              if (!qData || !Array.isArray(qData.quotes)) return;
              const map: Record<string, MarketQuote> = {};
              for (const q of qData.quotes) {
                map[q.id] = q;
              }
              setQuickQuotes(map);
            })
            .catch(() => {});
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setError('Unable to search assets right now.');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, assetClassFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, AssetSearchResult[]>();
    for (const r of results) {
      const label = GROUP_LABELS[r.assetClass] || 'Other Markets';
      const arr = map.get(label) || [];
      arr.push(r);
      map.set(label, arr);
    }
    return Array.from(map.entries());
  }, [results]);

  const flatOrder = useMemo(() => grouped.flatMap(([, items]) => items), [grouped]);

  const handleSelectItem = (item: AssetSearchResult) => {
    setIsOpen(false);
    setMobileFullscreen(false);
    setQuery('');
    if (onSelect) {
      onSelect(item);
      return;
    }
    if (item.assetClass === 'indian_equity') {
      navigate(`/investment/india/stocks/${encodeURIComponent(item.assetId)}`);
    } else {
      navigate(`/investment/asset/${encodeURIComponent(item.assetId)}`);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && query.trim().length >= 2) setIsOpen(true);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1 < flatOrder.length ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : flatOrder.length - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && flatOrder[activeIndex]) {
      e.preventDefault();
      handleSelectItem(flatOrder[activeIndex]);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
      setMobileFullscreen(false);
      inputRef.current?.blur();
    }
  };

  const renderResultsList = () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return (
        <div className="p-4 text-xs text-slate-500 dark:text-slate-400 space-y-2.5">
          <p>
            Search across all synchronized active <strong>NSE &amp; BSE stocks</strong> (Mainboard &amp; SME), US equities, Forex, Metals, Crypto, ETFs, and AMFI Mutual Funds by company name, symbol, BSE code, or ISIN.
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            {['Jio', 'Vodafone Idea', 'Reliance', 'INE002A01018', 'TCS', 'BTC', 'NVDA'].map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setQuery(sample);
                  setIsOpen(true);
                  inputRef.current?.focus();
                }}
                className="px-2.5 py-1 rounded-lg text-[11px] font-mono bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-slate-300 hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] cursor-pointer transition-colors"
              >
                {sample}
              </button>
            ))}
          </div>
        </div>
      );
    }

    if (loading) {
      return (
        <div className="p-5 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" />
          Searching synchronized exchange catalog...
        </div>
      );
    }

    if (error) {
      return (
        <div role="alert" className="p-4 text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      );
    }

    if (flatOrder.length === 0) {
      return (
        <div className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
          No active instruments found matching <strong className="text-slate-800 dark:text-slate-200">"{trimmed}"</strong>.
        </div>
      );
    }

    let runningIdx = -1;
    return (
      <div className="max-h-[65vh] sm:max-h-[420px] overflow-y-auto divide-y divide-slate-100 dark:divide-white/5">
        <div className="px-3.5 py-2 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-[#131824]/70">
          <span>
            Showing {flatOrder.length} of {totalMatches.toLocaleString()} matches
          </span>
          <span className="font-mono">↑↓ Navigate · Enter Open</span>
        </div>

        {grouped.map(([groupTitle, items]) => (
          <div key={groupTitle} className="py-1.5">
            <div className="px-3.5 py-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {groupTitle}
            </div>
            {items.map((item) => {
              runningIdx++;
              const idx = runningIdx;
              const isActive = idx === activeIndex;
              const wsQuote = liveQuoteStore.getEntry(item.assetId)?.quote;
              const q = wsQuote || quickQuotes[item.assetId];
              const statusLabel = q
                ? q.dataStatus === 'live'
                  ? 'Live'
                  : q.dataStatus === 'eod'
                    ? 'EOD'
                    : q.dataStatus === 'delayed'
                      ? 'Delayed'
                      : null
                : null;

              return (
                <button
                  key={`${item.assetId}-${item.exchange}`}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => handleSelectItem(item)}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[var(--accent-soft)]'
                      : 'hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AssetLogo
                      assetId={item.assetId}
                      symbol={item.symbol}
                      name={item.name}
                      assetClass={item.assetClass as InvestmentAssetClass}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">
                        {item.name}
                      </div>
                      <div className="flex items-center gap-1.5 text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                        <span className="font-semibold text-slate-700 dark:text-slate-300">
                          {item.symbol}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{item.exchange}</span>
                        {item.board && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{item.board}</span>
                          </>
                        )}
                        {item.bseCode && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>BSE {item.bseCode}</span>
                          </>
                        )}
                        {item.isin && (
                          <>
                            <span aria-hidden="true" className="hidden sm:inline">·</span>
                            <span className="hidden sm:inline">{item.isin}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {q && q.price !== null && (
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {formatAssetPrice(q.price, q.currency || item.currency, item.assetClass)}
                        </div>
                        <div className="text-[10px] flex items-center justify-end gap-1">
                          {q.changePercent !== null && (
                            <span
                              className={
                                q.changePercent >= 0
                                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                                  : 'text-rose-600 dark:text-rose-400 font-semibold'
                              }
                            >
                              {q.changePercent >= 0 ? '+' : ''}
                              {q.changePercent.toFixed(2)}%
                            </span>
                          )}
                          {statusLabel && (
                            <span className="text-slate-400 dark:text-slate-500">· {statusLabel}</span>
                          )}
                        </div>
                      </div>
                    )}
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                </button>
              );
            })}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div ref={wrapperRef} className="relative w-full min-w-0">
      {/* Main Input Bar */}
      <div
        className={`flex items-center gap-2 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#151b29] focus-within:border-[var(--accent)] focus-within:ring-2 focus-within:ring-[var(--accent-soft)] transition-all ${
          compact ? 'px-3 py-2' : 'px-3.5 py-2.5'
        }`}
      >
        <Search className="w-4 h-4 text-slate-400 shrink-0" />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            setIsOpen(true);
            if (typeof window !== 'undefined' && window.innerWidth < 640) {
              setMobileFullscreen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          aria-label="Search all investments"
          className="w-full bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none min-w-0"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setResults([]);
              inputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Desktop Dropdown */}
      {isOpen && !mobileFullscreen && (
        <div className="hidden sm:block absolute left-0 right-0 top-[calc(100%+6px)] z-50 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#171d2c] shadow-2xl overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-100 dark:border-white/5 flex items-center gap-1 overflow-x-auto no-scrollbar">
            {FILTER_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAssetClassFilter(f.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  assetClassFilter === f.id
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/5'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {renderResultsList()}
        </div>
      )}

      {/* Mobile Full-Screen Dedicated Search Sheet */}
      {mobileFullscreen && (
        <div className="sm:hidden fixed inset-0 z-[70] bg-white dark:bg-[#0f1420] flex flex-col pt-[env(safe-area-inset-top)]">
          <div className="p-3 border-b border-slate-200 dark:border-white/10 flex items-center gap-2">
            <div className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl border border-[var(--accent)] bg-slate-50 dark:bg-[#171d2c]">
              <Search className="w-4 h-4 text-[var(--accent)] shrink-0" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={placeholder}
                aria-label="Search all investments mobile"
                className="w-full bg-transparent text-sm text-slate-900 dark:text-white focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="p-1 text-slate-400"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                setMobileFullscreen(false);
                setIsOpen(false);
              }}
              className="px-2.5 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          </div>
          <div className="px-3 py-2 border-b border-slate-200 dark:border-white/10 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {FILTER_OPTIONS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setAssetClassFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 ${
                  assetClassFilter === f.id
                    ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-400'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto">{renderResultsList()}</div>
        </div>
      )}
    </div>
  );
};
