import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, Info } from 'lucide-react';
import { INVESTMENT_ASSET_CATALOG, CATALOG_BY_ID } from '@/config/investmentCatalog';
import { HistoricalBar, PerformanceAnalytics } from '@/types/investment';
import { AssetCard } from '../AssetCard';
import { InvestmentChart } from '../InvestmentChart';
import { marketDataService } from '@/services/marketDataProvider';
import { computePerformanceMetrics } from '@/lib/investmentCalculators';
import { InvestmentWorkspaceProps } from './workspaceTypes';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF', 'AUD', 'CAD', 'NZD', 'INR'] as const;

export const ForexWorkspace: React.FC<InvestmentWorkspaceProps> = ({
  featureId,
  quotesMap,
  onOpenAsset,
  isWatchlisted,
  onQuickToggleWatchlist,
  compareAssetIds,
  onToggleCompare,
}) => {
  const forexAssets = useMemo(
    () => INVESTMENT_ASSET_CATALOG.filter((a) => a.assetClass === 'forex'),
    []
  );

  // Feature 20: Converter state
  const [fromCcy, setFromCcy] = useState<string>('USD');
  const [toCcy, setToCcy] = useState<string>('INR');
  const [amount, setAmount] = useState<string>('1000');

  // Feature 23: Chart pair state
  const [chartPairId, setChartPairId] = useState<string>('fx-eurusd');
  const [chartRange, setChartRange] = useState<string>('6m');
  const [chartBars, setChartBars] = useState<HistoricalBar[]>([]);
  const [loadingChart, setLoadingChart] = useState(false);

  // Features 22 & 24: Multi-pair historical stats (1D, 1W, 1M + ATR/Volatility)
  const [fxStats, setFxStats] = useState<
    Record<
      string,
      {
        d1: number | null;
        w1: number | null;
        m1: number | null;
        dailyRangePct: number | null;
        analytics: PerformanceAnalytics | null;
      }
    >
  >({});
  const [loadingStats, setLoadingStats] = useState(false);

  // Derive USD-relative conversion rate table cleanly from real quotes
  const usdRates = useMemo(() => {
    const map: Record<string, number | null> = { USD: 1 };
    const getPx = (id: string) => quotesMap.get(id)?.price ?? null;

    const eurusd = getPx('fx-eurusd');
    const gbpusd = getPx('fx-gbpusd');
    const audusd = getPx('fx-audusd');
    const nzdusd = getPx('fx-nzdusd');
    const usdjpy = getPx('fx-usdjpy');
    const usdchf = getPx('fx-usdchf');
    const usdcad = getPx('fx-usdcad');
    const usdinr = getPx('fx-usdinr');

    map.EUR = eurusd ? 1 / eurusd : null;
    map.GBP = gbpusd ? 1 / gbpusd : null;
    map.AUD = audusd ? 1 / audusd : null;
    map.NZD = nzdusd ? 1 / nzdusd : null;
    map.JPY = usdjpy;
    map.CHF = usdchf;
    map.CAD = usdcad;
    map.INR = usdinr;
    return map;
  }, [quotesMap]);

  // Feature 21: Currency Strength Index across 9 currencies based on live % changes
  const currencyStrengths = useMemo(() => {
    const pct = (id: string) => quotesMap.get(id)?.changePercent ?? null;
    const vals: Record<string, number[]> = {
      USD: [],
      EUR: [],
      GBP: [],
      JPY: [],
      CHF: [],
      AUD: [],
      CAD: [],
      NZD: [],
      INR: [],
    };

    const addPair = (id: string, base: string, quote: string) => {
      const p = pct(id);
      if (p === null) return;
      vals[base]?.push(p);
      vals[quote]?.push(-p);
    };

    addPair('fx-eurusd', 'EUR', 'USD');
    addPair('fx-gbpusd', 'GBP', 'USD');
    addPair('fx-usdjpy', 'USD', 'JPY');
    addPair('fx-usdchf', 'USD', 'CHF');
    addPair('fx-audusd', 'AUD', 'USD');
    addPair('fx-usdcad', 'USD', 'CAD');
    addPair('fx-nzdusd', 'NZD', 'USD');
    addPair('fx-usdinr', 'USD', 'INR');
    addPair('fx-eurgbp', 'EUR', 'GBP');
    addPair('fx-eurjpy', 'EUR', 'JPY');
    addPair('fx-eurinr', 'EUR', 'INR');
    addPair('fx-gbpinr', 'GBP', 'INR');

    return Object.entries(vals)
      .map(([ccy, arr]) => ({
        currency: ccy,
        score: arr.length > 0 ? arr.reduce((a, b) => a + b, 0) / arr.length : null,
        pairCount: arr.length,
      }))
      .sort((a, b) => (b.score ?? -99) - (a.score ?? -99));
  }, [quotesMap]);

  // Load 6M/1M historical stats for Heatmap & Volatility features
  useEffect(() => {
    if (featureId !== 'fx-heatmap' && featureId !== 'fx-volatility') return;
    let active = true;
    setLoadingStats(true);
    Promise.all(
      forexAssets.map(async (fx) => {
        try {
          const { bars } = await marketDataService.getHistoricalWithMetrics(fx.id, '3mo');
          const m = computePerformanceMetrics(bars);
          const q = quotesMap.get(fx.id);
          const last = bars[bars.length - 1]?.close;
          const prev5 = bars.length > 5 ? bars[bars.length - 6]?.close : null;
          const prev21 = bars.length > 21 ? bars[bars.length - 22]?.close : null;
          const w1 = last && prev5 ? ((last - prev5) / prev5) * 100 : null;
          const m1 = last && prev21 ? ((last - prev21) / prev21) * 100 : null;
          const dailyRangePct =
            q?.high24h && q?.low24h && q?.price ? ((q.high24h - q.low24h) / q.price) * 100 : null;
          return {
            id: fx.id,
            d1: q?.changePercent ?? null,
            w1: w1 !== null ? Number(w1.toFixed(2)) : null,
            m1: m1 !== null ? Number(m1.toFixed(2)) : null,
            dailyRangePct: dailyRangePct !== null ? Number(dailyRangePct.toFixed(2)) : null,
            analytics: m as any,
          };
        } catch {
          return { id: fx.id, d1: null, w1: null, m1: null, dailyRangePct: null, analytics: null };
        }
      })
    )
      .then((list) => {
        if (!active) return;
        const map: typeof fxStats = {};
        list.forEach((item) => {
          map[item.id] = item;
        });
        setFxStats(map);
      })
      .finally(() => {
        if (active) setLoadingStats(false);
      });

    return () => {
      active = false;
    };
  }, [featureId, forexAssets, quotesMap]);

  // Load Forex chart history when on feature 23
  useEffect(() => {
    if (featureId !== 'fx-charts') return;
    let active = true;
    setLoadingChart(true);
    marketDataService
      .getHistoricalWithMetrics(chartPairId, chartRange)
      .then((res) => {
        if (active) setChartBars(res.bars);
      })
      .finally(() => {
        if (active) setLoadingChart(false);
      });
    return () => {
      active = false;
    };
  }, [featureId, chartPairId, chartRange]);

  // FEATURE 20: CROSS RATES & CONVERTER
  if (featureId === 'fx-converter') {
    const numAmt = parseFloat(amount) || 0;
    const fromUsd = usdRates[fromCcy];
    const toUsd = usdRates[toCcy];
    const rate = fromUsd && toUsd ? toUsd / fromUsd : null;
    const converted = rate !== null ? numAmt * rate : null;

    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Cross Rates & Currency Converter</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Live indicative mid-market currency conversions derived from spot FX rates.
          </p>
        </div>

        <div className="p-4 sm:p-5 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold mb-1">Amount & From Currency</label>
              <div className="flex gap-2">
                <input
                  type="number"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm font-mono rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
                />
                <select
                  value={fromCcy}
                  onChange={(e) => setFromCcy(e.target.value)}
                  className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
                >
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex justify-center pb-1">
              <button
                type="button"
                onClick={() => {
                  setFromCcy(toCcy);
                  setToCcy(fromCcy);
                }}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-white/10 hover:border-[var(--accent)] cursor-pointer"
                title="Swap currencies"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold mb-1">To Currency</label>
              <select
                value={toCcy}
                onChange={(e) => setToCcy(e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#171d2b]"
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-[#171d2b] border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <div className="text-xs text-slate-500">Indicative Converted Output</div>
              <div className="text-2xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                {converted !== null
                  ? `${converted.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })} ${toCcy}`
                  : 'Spot rate unavailable'}
              </div>
            </div>
            {rate !== null && (
              <div className="text-xs font-mono text-slate-500">
                1 {fromCcy} = {rate.toFixed(4)} {toCcy}
              </div>
            )}
          </div>

          <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0" />
            <span>
              Rates are indicative interbank mid-rates. Actual bank transfers or broker executions incur spreads and fees.
            </span>
          </div>
        </div>

        {/* Cross Rates Matrix */}
        <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                <th className="p-3 align-middle">Base / Quote</th>
                {['USD', 'EUR', 'GBP', 'JPY', 'INR'].map((c) => (
                  <th key={c} className="p-3 text-center align-middle">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {['USD', 'EUR', 'GBP', 'JPY', 'INR'].map((rowC) => (
                <tr key={rowC} className="border-b border-slate-100 dark:border-white/5">
                  <td className="p-3 align-middle font-bold text-slate-900 dark:text-white">{rowC}</td>
                  {['USD', 'EUR', 'GBP', 'JPY', 'INR'].map((colC) => {
                    const r1 = usdRates[rowC];
                    const r2 = usdRates[colC];
                    const v = r1 && r2 ? r2 / r1 : null;
                    return (
                      <td key={colC} className="p-3 text-center align-middle text-slate-700 dark:text-slate-300">
                        {rowC === colC ? '1.0000' : v ? v.toFixed(colC === 'JPY' || colC === 'INR' ? 3 : 4) : '—'}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // FEATURE 21: CURRENCY STRENGTH DASHBOARD
  if (featureId === 'fx-strength') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Currency Strength Dashboard</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Transparent 24h momentum index computed as the equal-weighted average % change across each currency’s tracked FX crosses.
          </p>
        </div>

        <div className="space-y-2.5 p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
          {currencyStrengths.map((item) => {
            const val = item.score;
            const widthPct = val !== null ? Math.min(100, Math.abs(val) * 60) : 0;
            return (
              <div key={item.currency} className="grid grid-cols-12 items-center gap-3 text-xs">
                <div className="col-span-3 sm:col-span-2 font-bold font-mono text-slate-900 dark:text-white">
                  {item.currency}{' '}
                  <span className="text-[10px] font-normal text-slate-400">({item.pairCount} pairs)</span>
                </div>
                <div className="col-span-6 sm:col-span-8 h-3 rounded-full bg-slate-100 dark:bg-white/5 overflow-hidden">
                  {val !== null && (
                    <div
                      className={`h-full rounded-full ${val >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                      style={{ width: `${Math.max(4, widthPct)}%` }}
                    />
                  )}
                </div>
                <div
                  className={`col-span-3 sm:col-span-2 text-right font-mono tabular-nums font-bold ${
                    val === null
                      ? 'text-slate-400'
                      : val >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {val !== null ? `${val >= 0 ? '+' : ''}${val.toFixed(3)}%` : '—'}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // FEATURE 22: FOREX HEATMAP
  if (featureId === 'fx-heatmap') {
    return (
      <div className="space-y-5">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Forex Multi-Timeframe Heatmap</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            1-Day, 1-Week (5 trading days), and 1-Month (21 trading days) percentage moves across tracked FX crosses.
          </p>
        </div>

        {loadingStats ? (
          <div className="py-10 text-center text-xs text-slate-500">Computing 1D / 1W / 1M FX returns...</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {forexAssets.map((fx) => {
              const st = fxStats[fx.id];
              const badge = (v: number | null | undefined) =>
                v === null || v === undefined
                  ? 'bg-slate-100 dark:bg-white/5 text-slate-400'
                  : v >= 0
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';

              return (
                <div
                  key={fx.id}
                  onClick={() => onOpenAsset(fx, quotesMap.get(fx.id))}
                  className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] hover:border-[var(--accent)] cursor-pointer space-y-2.5"
                >
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">{fx.symbol}</span>
                    <span className="text-[11px] font-mono text-slate-500">{fx.sector}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center font-mono tabular-nums text-xs">
                    <div className={`p-2 rounded-lg font-bold ${badge(st?.d1)}`}>
                      <div className="text-[9px] uppercase opacity-75">1D</div>
                      {st?.d1 !== null && st?.d1 !== undefined ? `${st.d1 >= 0 ? '+' : ''}${st.d1}%` : '—'}
                    </div>
                    <div className={`p-2 rounded-lg font-bold ${badge(st?.w1)}`}>
                      <div className="text-[9px] uppercase opacity-75">1W</div>
                      {st?.w1 !== null && st?.w1 !== undefined ? `${st.w1 >= 0 ? '+' : ''}${st.w1}%` : '—'}
                    </div>
                    <div className={`p-2 rounded-lg font-bold ${badge(st?.m1)}`}>
                      <div className="text-[9px] uppercase opacity-75">1M</div>
                      {st?.m1 !== null && st?.m1 !== undefined ? `${st.m1 >= 0 ? '+' : ''}${st.m1}%` : '—'}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // FEATURE 23: FOREX HISTORICAL CHARTS
  if (featureId === 'fx-charts') {
    const activeFx = CATALOG_BY_ID.get(chartPairId) || forexAssets[0];
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Forex Historical Charts</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Real exchange OHLC candlesticks for major & INR crosses ({activeFx.symbol}).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={chartPairId}
              onChange={(e) => setChartPairId(e.target.value)}
              className="px-3 py-2 text-xs font-bold rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]"
            >
              {forexAssets.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.symbol} — {f.name}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-white/5 p-1 rounded-xl">
              {['1w', '1m', '3m', '6m', '1y', '5y'].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setChartRange(r)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold uppercase cursor-pointer ${
                    chartRange === r ? 'bg-[var(--accent)] text-[var(--accent-foreground)]' : 'text-slate-500'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232]">
          {loadingChart ? (
            <div className="h-[340px] flex items-center justify-center text-xs text-slate-500">
              Loading real FX OHLC candlesticks...
            </div>
          ) : (
            <InvestmentChart bars={chartBars} chartType="candlestick" height={340} />
          )}
        </div>
      </div>
    );
  }

  // FEATURE 24: FOREX VOLATILITY & DAILY RANGE
  if (featureId === 'fx-volatility') {
    return (
      <div className="space-y-4">
        <div>
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Forex Volatility & Daily Range</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Session High–Low range %, 14-day Average True Range (ATR-14), and 3-month annualized volatility.
          </p>
        </div>

        {loadingStats ? (
          <div className="py-10 text-center text-xs text-slate-500">Calculating ATR-14 & volatility metrics...</div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-[#1b2232] overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 text-left">
                  <th className="p-3 align-middle">Pair</th>
                  <th className="p-3 text-center align-middle">Spot Rate</th>
                  <th className="p-3 text-center align-middle">Daily Range %</th>
                  <th className="p-3 text-center align-middle">ATR (14)</th>
                  <th className="p-3 text-center align-middle">Ann. Volatility</th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {forexAssets.map((fx) => {
                  const q = quotesMap.get(fx.id);
                  const st = fxStats[fx.id];
                  return (
                    <tr
                      key={fx.id}
                      onClick={() => onOpenAsset(fx, q)}
                      className="border-b border-slate-100 dark:border-white/5 hover:bg-slate-50 dark:hover:bg-white/5 cursor-pointer"
                    >
                      <td className="p-3 align-middle font-sans font-bold text-slate-900 dark:text-white">{fx.symbol}</td>
                      <td className="p-3 text-center align-middle">{q?.price ? q.price.toFixed(4) : '—'}</td>
                      <td className="p-3 text-center align-middle">
                        {st?.dailyRangePct !== null && st?.dailyRangePct !== undefined ? `${st.dailyRangePct}%` : '—'}
                      </td>
                      <td className="p-3 text-center align-middle">
                        {st?.analytics?.atr14 ? st.analytics.atr14.toFixed(4) : '—'}
                      </td>
                      <td className="p-3 text-center align-middle font-bold">
                        {st?.analytics ? `${st.analytics.annualizedVolatilityPct.toFixed(2)}%` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  // DEFAULT FEATURE 19: FOREX PAIR EXPLORER
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">Forex Pair Explorer</h2>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Major USD crosses, INR pairs (USD/INR, EUR/INR, GBP/INR), and active minor pairs.
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
        {forexAssets.map((fx) => (
          <AssetCard
            key={fx.id}
            asset={fx}
            quote={quotesMap.get(fx.id)}
            isWatchlisted={isWatchlisted(fx.id)}
            isCompared={compareAssetIds.includes(fx.id)}
            onToggleWatchlist={onQuickToggleWatchlist}
            onToggleCompare={onToggleCompare}
            onSelect={onOpenAsset}
          />
        ))}
      </div>
    </div>
  );
};
