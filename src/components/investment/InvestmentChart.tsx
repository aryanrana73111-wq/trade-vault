import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  createChart,
  CandlestickSeries,
  LineSeries,
  AreaSeries,
  HistogramSeries,
  ColorType,
  IChartApi,
  ISeriesApi,
} from 'lightweight-charts';
import { Maximize2, Minimize2, SlidersHorizontal } from 'lucide-react';
import { HistoricalBar, MarketQuote } from '@/types/investment';

export interface TechnicalSummaryMetrics {
  latestClose: number;
  sma20: number | null;
  sma50: number | null;
  sma100: number | null;
  sma200: number | null;
  ema9: number | null;
  ema20: number | null;
  ema50: number | null;
  rsi14: number | null;
  macd: { macd: number; signal: number; histogram: number } | null;
  atr14: number | null;
  vwap: number | null;
  supertrend: { value: number; direction: 'up' | 'down' } | null;
  volumeVsAvg20: number | null;
  shortTrend: string;
  mediumTrend: string;
  longTrend: string;
}

interface InvestmentChartProps {
  bars: HistoricalBar[];
  chartType?: 'candlestick' | 'line' | 'area';
  height?: number;
  showSma20?: boolean;
  showSma50?: boolean;
  showSma100?: boolean;
  showSma200?: boolean;
  showEma9?: boolean;
  showEma20?: boolean;
  showEma50?: boolean;
  showBollinger?: boolean;
  showVolume?: boolean;
  showRsiPanel?: boolean;
  showMacdPanel?: boolean;
  showVwap?: boolean;
  showAtr14?: boolean;
  showSupertrend?: boolean;
  currency?: string;
  /** Optional genuine live quote for updating ONLY the active candle when market is open / 24/7 */
  liveQuote?: MarketQuote | null;
  /** If true, renders interactive indicator panel, chart-type switcher, fullscreen button, and Technical Summary */
  interactiveToolbar?: boolean;
  onTechnicalSummaryChange?: (summary: TechnicalSummaryMetrics | null) => void;
}

function calcSMA(bars: HistoricalBar[], period: number) {
  if (bars.length < period) return [];
  const out: { time: number; value: number }[] = [];
  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += bars[j].close;
    out.push({ time: bars[i].unixTime, value: Number((sum / period).toFixed(4)) });
  }
  return out;
}

function calcEMA(bars: HistoricalBar[], period: number) {
  if (bars.length < period) return [];
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += bars[i].close;
  let prev = sum / period;
  const out: { time: number; value: number }[] = [
    { time: bars[period - 1].unixTime, value: Number(prev.toFixed(4)) },
  ];
  for (let i = period; i < bars.length; i++) {
    prev = bars[i].close * k + prev * (1 - k);
    out.push({ time: bars[i].unixTime, value: Number(prev.toFixed(4)) });
  }
  return out;
}

function calcBollinger(bars: HistoricalBar[], period = 20, mult = 2) {
  const upper: { time: number; value: number }[] = [];
  const lower: { time: number; value: number }[] = [];
  if (bars.length < period) return { upper, lower };
  for (let i = period - 1; i < bars.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += bars[j].close;
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) sq += Math.pow(bars[j].close - mean, 2);
    const std = Math.sqrt(sq / period);
    upper.push({ time: bars[i].unixTime, value: Number((mean + mult * std).toFixed(4)) });
    lower.push({ time: bars[i].unixTime, value: Number((mean - mult * std).toFixed(4)) });
  }
  return { upper, lower };
}

export function calcRSI14(bars: HistoricalBar[]): { time: number; value: number }[] {
  if (bars.length < 16) return [];
  const res: { time: number; value: number }[] = [];
  let gains = 0;
  let losses = 0;
  for (let i = 1; i <= 14; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    if (diff >= 0) gains += diff;
    else losses += Math.abs(diff);
  }
  let avgGain = gains / 14;
  let avgLoss = losses / 14;
  const rs0 = avgLoss === 0 ? 100 : avgGain / avgLoss;
  res.push({ time: bars[14].unixTime, value: Number((100 - 100 / (1 + rs0)).toFixed(2)) });

  for (let i = 15; i < bars.length; i++) {
    const diff = bars[i].close - bars[i - 1].close;
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * 13 + g) / 14;
    avgLoss = (avgLoss * 13 + l) / 14;
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    res.push({ time: bars[i].unixTime, value: Number((100 - 100 / (1 + rs)).toFixed(2)) });
  }
  return res;
}

export function calcMACDSeries(bars: HistoricalBar[]) {
  if (bars.length < 35) return { macd: [], signal: [], histogram: [] };
  const ema = (vals: number[], period: number) => {
    const k = 2 / (period + 1);
    const out: number[] = [vals[0]];
    for (let i = 1; i < vals.length; i++) {
      out.push(vals[i] * k + out[i - 1] * (1 - k));
    }
    return out;
  };
  const closes = bars.map((b) => b.close);
  const ema12 = ema(closes, 12);
  const ema26 = ema(closes, 26);
  const macdRaw = closes.map((_, i) => ema12[i] - ema26[i]);
  const sigRaw = ema(macdRaw, 9);

  const macd: { time: number; value: number }[] = [];
  const signal: { time: number; value: number }[] = [];
  const histogram: { time: number; value: number; color: string }[] = [];
  for (let i = 26; i < bars.length; i++) {
    const m = Number(macdRaw[i].toFixed(4));
    const s = Number(sigRaw[i].toFixed(4));
    const h = Number((m - s).toFixed(4));
    macd.push({ time: bars[i].unixTime, value: m });
    signal.push({ time: bars[i].unixTime, value: s });
    histogram.push({
      time: bars[i].unixTime,
      value: h,
      color: h >= 0 ? 'rgba(32, 201, 151, 0.7)' : 'rgba(255, 101, 117, 0.65)',
    });
  }
  return { macd, signal, histogram };
}

export function calcMACD(bars: HistoricalBar[]): { macd: number; signal: number; histogram: number } | null {
  const s = calcMACDSeries(bars);
  if (s.macd.length === 0) return null;
  const idx = s.macd.length - 1;
  return {
    macd: s.macd[idx].value,
    signal: s.signal[idx].value,
    histogram: s.histogram[idx].value,
  };
}

export function calcATR14(bars: HistoricalBar[]): { time: number; value: number }[] {
  if (bars.length < 15) return [];
  const tr: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const h = bars[i].high;
    const l = bars[i].low;
    const pc = bars[i - 1].close;
    tr.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  let atr = tr.slice(0, 14).reduce((a, b) => a + b, 0) / 14;
  const out: { time: number; value: number }[] = [
    { time: bars[14].unixTime, value: Number(atr.toFixed(4)) },
  ];
  for (let i = 14; i < tr.length; i++) {
    atr = (atr * 13 + tr[i]) / 14;
    out.push({ time: bars[i + 1].unixTime, value: Number(atr.toFixed(4)) });
  }
  return out;
}

function calcVWAP(bars: HistoricalBar[]): { time: number; value: number }[] {
  // Only valid when actual volume data exists
  const hasVolume = bars.some((b) => (b.volume || 0) > 0);
  if (!hasVolume || bars.length < 2) return [];
  let cumPV = 0;
  let cumV = 0;
  const out: { time: number; value: number }[] = [];
  for (const b of bars) {
    const v = b.volume || 0;
    if (v <= 0) continue;
    const tp = (b.high + b.low + b.close) / 3;
    cumPV += tp * v;
    cumV += v;
    if (cumV > 0) {
      out.push({ time: b.unixTime, value: Number((cumPV / cumV).toFixed(4)) });
    }
  }
  return out;
}

/**
 * Documented Supertrend (ATR Period = 10, Multiplier = 3)
 */
function calcSupertrend(bars: HistoricalBar[], period = 10, mult = 3) {
  if (bars.length < period + 2) return [];
  const tr: number[] = [bars[0].high - bars[0].low];
  for (let i = 1; i < bars.length; i++) {
    tr.push(
      Math.max(
        bars[i].high - bars[i].low,
        Math.abs(bars[i].high - bars[i - 1].close),
        Math.abs(bars[i].low - bars[i - 1].close)
      )
    );
  }
  const atr: number[] = new Array(bars.length).fill(0);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += tr[i];
  atr[period - 1] = sum / period;
  for (let i = period; i < bars.length; i++) {
    atr[i] = (atr[i - 1] * (period - 1) + tr[i]) / period;
  }

  const out: { time: number; value: number; direction: 'up' | 'down' }[] = [];
  let prevFinalUpper = 0;
  let prevFinalLower = 0;
  let prevTrend: 'up' | 'down' = 'up';

  for (let i = period - 1; i < bars.length; i++) {
    const hl2 = (bars[i].high + bars[i].low) / 2;
    const basicUpper = hl2 + mult * atr[i];
    const basicLower = hl2 - mult * atr[i];

    const finalUpper =
      i === period - 1 || basicUpper < prevFinalUpper || bars[i - 1].close > prevFinalUpper
        ? basicUpper
        : prevFinalUpper;
    const finalLower =
      i === period - 1 || basicLower > prevFinalLower || bars[i - 1].close < prevFinalLower
        ? basicLower
        : prevFinalLower;

    let trend: 'up' | 'down' = prevTrend;
    if (prevTrend === 'up' && bars[i].close < finalLower) trend = 'down';
    else if (prevTrend === 'down' && bars[i].close > finalUpper) trend = 'up';

    out.push({
      time: bars[i].unixTime,
      value: Number((trend === 'up' ? finalLower : finalUpper).toFixed(4)),
      direction: trend,
    });

    prevFinalUpper = finalUpper;
    prevFinalLower = finalLower;
    prevTrend = trend;
  }
  return out;
}

export function computeTechnicalSummary(bars: HistoricalBar[]): TechnicalSummaryMetrics | null {
  const clean = bars.filter((b) => Number.isFinite(b.close) && b.close > 0);
  if (clean.length < 5) return null;
  const last = clean[clean.length - 1];
  const sma20Arr = calcSMA(clean, 20);
  const sma50Arr = calcSMA(clean, 50);
  const sma100Arr = calcSMA(clean, 100);
  const sma200Arr = calcSMA(clean, 200);
  const ema9Arr = calcEMA(clean, 9);
  const ema20Arr = calcEMA(clean, 20);
  const ema50Arr = calcEMA(clean, 50);
  const rsiArr = calcRSI14(clean);
  const macdVal = calcMACD(clean);
  const atrArr = calcATR14(clean);
  const vwapArr = calcVWAP(clean);
  const stArr = calcSupertrend(clean, 10, 3);

  const sma20 = sma20Arr[sma20Arr.length - 1]?.value ?? null;
  const sma50 = sma50Arr[sma50Arr.length - 1]?.value ?? null;
  const sma100 = sma100Arr[sma100Arr.length - 1]?.value ?? null;
  const sma200 = sma200Arr[sma200Arr.length - 1]?.value ?? null;
  const ema9 = ema9Arr[ema9Arr.length - 1]?.value ?? null;
  const ema20 = ema20Arr[ema20Arr.length - 1]?.value ?? null;
  const ema50 = ema50Arr[ema50Arr.length - 1]?.value ?? null;
  const rsi14 = rsiArr[rsiArr.length - 1]?.value ?? null;
  const atr14 = atrArr[atrArr.length - 1]?.value ?? null;
  const vwap = vwapArr[vwapArr.length - 1]?.value ?? null;
  const stLast = stArr[stArr.length - 1];

  // Volume vs 20-bar average
  let volumeVsAvg20: number | null = null;
  const volBars = clean.slice(-21).filter((b) => (b.volume || 0) > 0);
  if (volBars.length >= 10 && (last.volume || 0) > 0) {
    const avg = volBars.slice(0, -1).reduce((a, b) => a + (b.volume || 0), 0) / (volBars.length - 1);
    if (avg > 0) volumeVsAvg20 = Number(((last.volume! / avg) * 100).toFixed(1));
  }

  const shortTrend =
    ema9 !== null && ema20 !== null
      ? last.close >= ema20 && ema9 >= ema20
        ? 'Above EMA 9 & EMA 20'
        : last.close < ema20 && ema9 < ema20
          ? 'Below EMA 9 & EMA 20'
          : 'Mixed near EMA 20'
      : 'Insufficient bars';

  const mediumTrend =
    sma50 !== null
      ? last.close >= sma50
        ? 'Above SMA 50'
        : 'Below SMA 50'
      : 'Insufficient bars (<50)';

  const longTrend =
    sma200 !== null
      ? last.close >= sma200
        ? 'Above SMA 200'
        : 'Below SMA 200'
      : 'Insufficient bars (<200)';

  return {
    latestClose: last.close,
    sma20,
    sma50,
    sma100,
    sma200,
    ema9,
    ema20,
    ema50,
    rsi14,
    macd: macdVal,
    atr14,
    vwap,
    supertrend: stLast ? { value: stLast.value, direction: stLast.direction } : null,
    volumeVsAvg20,
    shortTrend,
    mediumTrend,
    longTrend,
  };
}

export const InvestmentChart: React.FC<InvestmentChartProps> = ({
  bars,
  chartType: initialChartType = 'candlestick',
  height = 340,
  showSma20 = false,
  showSma50 = false,
  showSma100 = false,
  showSma200 = false,
  showEma9 = false,
  showEma20 = false,
  showEma50 = false,
  showBollinger = false,
  showVolume = true,
  showRsiPanel = false,
  showMacdPanel = false,
  showVwap = false,
  showAtr14 = false,
  showSupertrend = false,
  liveQuote = null,
  interactiveToolbar = false,
  onTechnicalSummaryChange,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const rsiRef = useRef<HTMLDivElement>(null);
  const macdRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<any> | null>(null);
  const lastCandleRef = useRef<HistoricalBar | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [chartType, setChartType] = useState<'candlestick' | 'line' | 'area'>(initialChartType);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showIndicatorDrawer, setShowIndicatorDrawer] = useState(false);

  // Interactive indicator states (seeded from props)
  const [ind, setInd] = useState({
    sma20: showSma20,
    sma50: showSma50,
    sma100: showSma100,
    sma200: showSma200,
    ema9: showEma9,
    ema20: showEma20,
    ema50: showEma50,
    bb: showBollinger,
    vol: showVolume,
    rsi: showRsiPanel,
    macd: showMacdPanel,
    vwap: showVwap,
    atr: showAtr14,
    supertrend: showSupertrend,
  });

  useEffect(() => {
    if (!interactiveToolbar) {
      setChartType(initialChartType);
      setInd({
        sma20: showSma20,
        sma50: showSma50,
        sma100: showSma100,
        sma200: showSma200,
        ema9: showEma9,
        ema20: showEma20,
        ema50: showEma50,
        bb: showBollinger,
        vol: showVolume,
        rsi: showRsiPanel,
        macd: showMacdPanel,
        vwap: showVwap,
        atr: showAtr14,
        supertrend: showSupertrend,
      });
    }
  }, [
    interactiveToolbar,
    initialChartType,
    showSma20,
    showSma50,
    showSma100,
    showSma200,
    showEma9,
    showEma20,
    showEma50,
    showBollinger,
    showVolume,
    showRsiPanel,
    showMacdPanel,
    showVwap,
    showAtr14,
    showSupertrend,
  ]);

  // Sync theme reactively
  useEffect(() => {
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    return () => observer.disconnect();
  }, []);

  // Sanitize & deduplicate OHLC bars
  const cleanBars = useMemo(() => {
    const out: HistoricalBar[] = [];
    const seen = new Set<number>();
    for (const b of [...bars].sort((a, b) => a.unixTime - b.unixTime)) {
      if (
        !seen.has(b.unixTime) &&
        Number.isFinite(b.open) &&
        Number.isFinite(b.high) &&
        Number.isFinite(b.low) &&
        Number.isFinite(b.close) &&
        b.close > 0 &&
        b.high >= b.low
      ) {
        seen.add(b.unixTime);
        out.push(b);
      }
    }
    return out;
  }, [bars]);

  const summary = useMemo(() => computeTechnicalSummary(cleanBars), [cleanBars]);

  useEffect(() => {
    onTechnicalSummaryChange?.(summary);
  }, [summary, onTechnicalSummaryChange]);

  const effectiveHeight = isFullscreen
    ? Math.max(460, typeof window !== 'undefined' ? window.innerHeight - 230 : 520)
    : height;

  useEffect(() => {
    if (!containerRef.current || cleanBars.length === 0) return;

    const textColor = isDark ? '#94a3b8' : '#475569';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.08)' : '#e2e8f0';
    const borderColor = isDark ? 'rgba(148, 163, 184, 0.2)' : '#cbd5e1';
    const labelBg = isDark ? '#151d32' : '#1e293b';
    const upColor = isDark ? '#20c997' : '#07875e';
    const downColor = isDark ? '#ff6575' : '#d83e50';
    const lineMainColor = isDark ? '#4f8cff' : '#2864d7';

    const chart = createChart(containerRef.current, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor,
        fontFamily: '"IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: gridColor },
        horzLines: { color: gridColor },
      },
      crosshair: {
        mode: 0,
        vertLine: { color: isDark ? '#64748b' : '#94a3b8', labelBackgroundColor: labelBg },
        horzLine: { color: isDark ? '#64748b' : '#94a3b8', labelBackgroundColor: labelBg },
      },
      width: containerRef.current.clientWidth,
      height: effectiveHeight,
      rightPriceScale: { borderColor },
      timeScale: { borderColor, timeVisible: true, secondsVisible: false },
    });
    chartRef.current = chart;

    if (chartType === 'candlestick') {
      const s = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderVisible: true,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: upColor,
        wickDownColor: downColor,
      });
      s.setData(
        cleanBars.map((b) => ({
          time: b.unixTime as any,
          open: b.open,
          high: b.high,
          low: b.low,
          close: b.close,
        }))
      );
      mainSeriesRef.current = s;
    } else if (chartType === 'line') {
      const s = chart.addSeries(LineSeries, { color: lineMainColor, lineWidth: 2 });
      s.setData(cleanBars.map((b) => ({ time: b.unixTime as any, value: b.close })));
      mainSeriesRef.current = s;
    } else {
      const s = chart.addSeries(AreaSeries, {
        lineColor: lineMainColor,
        topColor: isDark ? 'rgba(79, 140, 255, 0.28)' : 'rgba(40, 100, 215, 0.22)',
        bottomColor: isDark ? 'rgba(79, 140, 255, 0.02)' : 'rgba(40, 100, 215, 0.01)',
        lineWidth: 2,
      });
      s.setData(cleanBars.map((b) => ({ time: b.unixTime as any, value: b.close })));
      mainSeriesRef.current = s;
    }

    lastCandleRef.current = { ...cleanBars[cleanBars.length - 1] };

    if (ind.vol && cleanBars.some((b) => (b.volume || 0) > 0)) {
      const vol = chart.addSeries(HistogramSeries, {
        color: isDark ? 'rgba(79, 140, 255, 0.35)' : 'rgba(40, 100, 215, 0.28)',
        priceFormat: { type: 'volume' },
        priceScaleId: '',
      });
      vol.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
      vol.setData(
        cleanBars.map((b) => ({
          time: b.unixTime as any,
          value: b.volume || 0,
          color:
            b.close >= b.open
              ? isDark
                ? 'rgba(32, 201, 151, 0.42)'
                : 'rgba(7, 135, 94, 0.36)'
              : isDark
                ? 'rgba(255, 101, 117, 0.38)'
                : 'rgba(216, 62, 80, 0.34)',
        }))
      );
    }

    if (ind.sma20 && cleanBars.length >= 20) {
      chart.addSeries(LineSeries, { color: '#3b82f6', lineWidth: 2, title: 'SMA 20' }).setData(calcSMA(cleanBars, 20) as any);
    }
    if (ind.sma50 && cleanBars.length >= 50) {
      chart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 2, title: 'SMA 50' }).setData(calcSMA(cleanBars, 50) as any);
    }
    if (ind.sma100 && cleanBars.length >= 100) {
      chart.addSeries(LineSeries, { color: '#14b8a6', lineWidth: 2, lineStyle: 2, title: 'SMA 100' }).setData(calcSMA(cleanBars, 100) as any);
    }
    if (ind.sma200 && cleanBars.length >= 200) {
      chart.addSeries(LineSeries, { color: '#9270ff', lineWidth: 2, lineStyle: 2, title: 'SMA 200' }).setData(calcSMA(cleanBars, 200) as any);
    }
    if (ind.ema9 && cleanBars.length >= 9) {
      chart.addSeries(LineSeries, { color: '#ec4899', lineWidth: 1, title: 'EMA 9' }).setData(calcEMA(cleanBars, 9) as any);
    }
    if (ind.ema20 && cleanBars.length >= 20) {
      chart.addSeries(LineSeries, { color: '#06b6d4', lineWidth: 1, lineStyle: 1, title: 'EMA 20' }).setData(calcEMA(cleanBars, 20) as any);
    }
    if (ind.ema50 && cleanBars.length >= 50) {
      chart.addSeries(LineSeries, { color: '#eab308', lineWidth: 1, title: 'EMA 50' }).setData(calcEMA(cleanBars, 50) as any);
    }
    if (ind.vwap) {
      const vData = calcVWAP(cleanBars);
      if (vData.length > 0) {
        chart.addSeries(LineSeries, { color: '#a855f7', lineWidth: 2, lineStyle: 3, title: 'VWAP' }).setData(vData as any);
      }
    }
    if (ind.supertrend && cleanBars.length >= 12) {
      const stData = calcSupertrend(cleanBars, 10, 3);
      if (stData.length > 0) {
        chart
          .addSeries(LineSeries, { color: '#14b8a6', lineWidth: 2, lineStyle: 2, title: 'Supertrend(10,3)' })
          .setData(stData.map((p) => ({ time: p.time as any, value: p.value })));
      }
    }
    if (ind.bb && cleanBars.length >= 20) {
      const bb = calcBollinger(cleanBars, 20, 2);
      chart.addSeries(LineSeries, { color: 'rgba(146, 112, 255, 0.65)', lineWidth: 1, lineStyle: 2 }).setData(bb.upper as any);
      chart.addSeries(LineSeries, { color: 'rgba(146, 112, 255, 0.65)', lineWidth: 1, lineStyle: 2 }).setData(bb.lower as any);
    }

    chart.timeScale().fitContent();

    // Optional RSI-14 Subplot
    let rsiChart: IChartApi | null = null;
    if (ind.rsi && rsiRef.current && cleanBars.length >= 16) {
      rsiChart = createChart(rsiRef.current, {
        layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor, fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontSize: 10 },
        grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
        width: rsiRef.current.clientWidth,
        height: 105,
        rightPriceScale: { borderColor },
        timeScale: { borderColor, visible: false },
      });
      rsiChart.addSeries(LineSeries, { color: '#9270ff', lineWidth: 2, title: 'RSI 14' }).setData(calcRSI14(cleanBars) as any);
      rsiChart.timeScale().fitContent();
    }

    // Optional MACD Subplot
    let macdChart: IChartApi | null = null;
    if (ind.macd && macdRef.current && cleanBars.length >= 35) {
      macdChart = createChart(macdRef.current, {
        layout: { background: { type: ColorType.Solid, color: 'transparent' }, textColor, fontFamily: '"IBM Plex Mono", ui-monospace, monospace', fontSize: 10 },
        grid: { vertLines: { color: gridColor }, horzLines: { color: gridColor } },
        width: macdRef.current.clientWidth,
        height: 110,
        rightPriceScale: { borderColor },
        timeScale: { borderColor, visible: false },
      });
      const mSeries = calcMACDSeries(cleanBars);
      macdChart.addSeries(HistogramSeries, { priceScaleId: 'right' }).setData(mSeries.histogram as any);
      macdChart.addSeries(LineSeries, { color: lineMainColor, lineWidth: 2, title: 'MACD' }).setData(mSeries.macd as any);
      macdChart.addSeries(LineSeries, { color: '#f59e0b', lineWidth: 2, lineStyle: 2, title: 'Signal' }).setData(mSeries.signal as any);
      macdChart.timeScale().fitContent();
    }

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
      if (rsiRef.current && rsiChart) {
        rsiChart.applyOptions({ width: rsiRef.current.clientWidth });
      }
      if (macdRef.current && macdChart) {
        macdChart.applyOptions({ width: macdRef.current.clientWidth });
      }
    });
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      if (rsiChart) rsiChart.remove();
      if (macdChart) macdChart.remove();
    };
  }, [cleanBars, chartType, effectiveHeight, ind, isDark]);

  // Live Active Candle Updates (ONLY from live WS or active-session intraday updates — NEVER fabricates on closed markets)
  useEffect(() => {
    const isFreshDelayedSessionTick =
      liveQuote?.dataStatus === 'delayed' &&
      typeof liveQuote.providerTimestamp === 'number' &&
      lastCandleRef.current !== null &&
      liveQuote.providerTimestamp >= lastCandleRef.current.unixTime * 1000 &&
      Date.now() - liveQuote.providerTimestamp < 35 * 60 * 1000;

    if (
      !liveQuote ||
      (liveQuote.dataStatus !== 'live' && !isFreshDelayedSessionTick) ||
      liveQuote.price === null ||
      !Number.isFinite(liveQuote.price) ||
      liveQuote.price <= 0 ||
      !mainSeriesRef.current ||
      !lastCandleRef.current
    ) {
      return;
    }

    const prev = lastCandleRef.current;
    const price = liveQuote.price;
    const updated: HistoricalBar = {
      ...prev,
      close: price,
      high: Math.max(prev.high, price),
      low: Math.min(prev.low, price),
    };
    lastCandleRef.current = updated;

    try {
      if (chartType === 'candlestick') {
        mainSeriesRef.current.update({
          time: updated.unixTime as any,
          open: updated.open,
          high: updated.high,
          low: updated.low,
          close: updated.close,
        });
      } else {
        mainSeriesRef.current.update({
          time: updated.unixTime as any,
          value: updated.close,
        });
      }
    } catch {
      // Ignore out-of-order candle update
    }
  }, [liveQuote?.price, liveQuote?.providerTimestamp, liveQuote?.dataStatus, chartType]);

  if (!cleanBars || cleanBars.length === 0) {
    return (
      <div
        className="w-full rounded-xl border border-dashed border-slate-200 dark:border-white/10 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400 px-4 text-center"
        style={{ height }}
      >
        Historical OHLC price bars are currently unavailable for the selected timeframe/interval.
      </div>
    );
  }

  const toggleInd = (k: keyof typeof ind) => setInd((p) => ({ ...p, [k]: !p[k] }));
  const activeIndCount = Object.values(ind).filter(Boolean).length;

  const wrapperClass = isFullscreen
    ? 'fixed inset-0 z-[80] bg-[#f4f7fc] dark:bg-[#0b1020] p-4 sm:p-6 overflow-y-auto flex flex-col gap-3'
    : 'w-full space-y-2.5 min-w-0';

  return (
    <div className={wrapperClass}>
      {interactiveToolbar && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#131824] border border-slate-200 dark:border-white/10">
              {(['candlestick', 'line', 'area'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setChartType(t)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize cursor-pointer transition-colors whitespace-nowrap ${
                    chartType === t
                      ? 'bg-[var(--accent)] text-[var(--accent-foreground)]'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowIndicatorDrawer((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer whitespace-nowrap transition-colors ${
                  showIndicatorDrawer
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] border-[var(--accent-border)]'
                    : 'border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Indicators ({activeIndCount})
              </button>

              <button
                type="button"
                onClick={() => setIsFullscreen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[var(--accent)] cursor-pointer whitespace-nowrap"
                title={isFullscreen ? 'Exit Full-Screen' : 'Full-Screen Chart'}
              >
                {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isFullscreen ? 'Exit' : 'Full Screen'}</span>
              </button>
            </div>
          </div>

          {showIndicatorDrawer && (
            <div className="p-3 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-[#131824]/80 flex flex-wrap gap-1.5">
              {(
                [
                  ['sma20', 'SMA 20', 20],
                  ['sma50', 'SMA 50', 50],
                  ['sma100', 'SMA 100', 100],
                  ['sma200', 'SMA 200', 200],
                  ['ema9', 'EMA 9', 9],
                  ['ema20', 'EMA 20', 20],
                  ['ema50', 'EMA 50', 50],
                  ['bb', 'Bollinger (20,2)', 20],
                  ['vwap', 'VWAP', 2],
                  ['supertrend', 'Supertrend (10,3)', 12],
                  ['vol', 'Volume', 1],
                  ['rsi', 'RSI 14', 16],
                  ['macd', 'MACD', 35],
                  ['atr', 'ATR 14 (Summary)', 15],
                ] as [keyof typeof ind, string, number][]
              ).map(([key, label, minBars]) => {
                const disabled = cleanBars.length < minBars;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={disabled}
                    onClick={() => toggleInd(key)}
                    title={disabled ? `Requires at least ${minBars} candles` : label}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                      disabled
                        ? 'opacity-40 cursor-not-allowed border-slate-200 dark:border-white/10 text-slate-400'
                        : ind[key]
                          ? 'bg-[var(--accent)] text-[var(--accent-foreground)] border-transparent cursor-pointer'
                          : 'bg-white dark:bg-[#1b2232] border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 cursor-pointer hover:border-[var(--accent)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div ref={containerRef} className="w-full overflow-hidden" />

      {ind.rsi && cleanBars.length >= 16 && (
        <div className="border-t border-slate-200 dark:border-white/10 pt-1.5">
          <div className="text-[11px] font-mono text-slate-500 mb-0.5">
            RSI (14){summary?.rsi14 !== null && summary?.rsi14 !== undefined ? ` · ${summary.rsi14}` : ''}
          </div>
          <div ref={rsiRef} className="w-full overflow-hidden" />
        </div>
      )}

      {ind.macd && cleanBars.length >= 35 && (
        <div className="border-t border-slate-200 dark:border-white/10 pt-1.5">
          <div className="text-[11px] font-mono text-slate-500 mb-0.5">
            MACD (12, 26, 9)
            {summary?.macd ? ` · Line ${summary.macd.macd.toFixed(2)} · Signal ${summary.macd.signal.toFixed(2)}` : ''}
          </div>
          <div ref={macdRef} className="w-full overflow-hidden" />
        </div>
      )}
    </div>
  );
};
