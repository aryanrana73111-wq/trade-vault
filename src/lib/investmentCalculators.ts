export interface SIPResult {
  invested: number;
  estimatedValue: number;
  estimatedGains: number;
  yearlyBreakdown: { year: number; invested: number; value: number; gains: number }[];
}

export interface StepUpSIPResult {
  invested: number;
  estimatedValue: number;
  estimatedGains: number;
  yearlyBreakdown: { year: number; monthlyContribution: number; invested: number; value: number; gains: number }[];
}

export interface SWPResult {
  totalWithdrawn: number;
  remainingValue: number;
  estimatedReturn: number;
  exhaustedMonths: number | null;
  yearlyBreakdown: { year: number; withdrawn: number; balance: number }[];
}

export interface LumpSumResult {
  invested: number;
  estimatedValue: number;
  estimatedGains: number;
  yearlyBreakdown: { year: number; invested: number; value: number }[];
}

/**
 * Standard end-of-month compounding SIP calculator matching TradeVault spec.
 */
export function calculateSIP(
  monthlyInvestment: number,
  annualReturnPercent: number,
  years: number,
  frequency: 'monthly' | 'quarterly' | 'weekly' = 'monthly'
): SIPResult {
  if (
    monthlyInvestment < 0 ||
    annualReturnPercent <= -1200 ||
    years <= 0 ||
    !Number.isFinite(monthlyInvestment) ||
    !Number.isFinite(annualReturnPercent) ||
    !Number.isFinite(years)
  ) {
    throw new Error('Invalid SIP inputs');
  }

  const periodsPerYear = frequency === 'weekly' ? 52 : frequency === 'quarterly' ? 4 : 12;
  const totalPeriods = Math.round(years * periodsPerYear);
  const periodicRate = annualReturnPercent / (periodsPerYear * 100);
  const contributionPerPeriod =
    frequency === 'weekly'
      ? (monthlyInvestment * 12) / 52
      : frequency === 'quarterly'
        ? monthlyInvestment * 3
        : monthlyInvestment;

  const invested = contributionPerPeriod * totalPeriods;
  const futureValue =
    periodicRate === 0
      ? invested
      : contributionPerPeriod * ((Math.pow(1 + periodicRate, totalPeriods) - 1) / periodicRate);

  const yearlyBreakdown: SIPResult['yearlyBreakdown'] = [];
  const totalWholeYears = Math.max(1, Math.ceil(years));
  for (let y = 1; y <= totalWholeYears; y++) {
    const p = Math.min(totalPeriods, Math.round(y * periodsPerYear));
    const invY = contributionPerPeriod * p;
    const valY =
      periodicRate === 0
        ? invY
        : contributionPerPeriod * ((Math.pow(1 + periodicRate, p) - 1) / periodicRate);
    yearlyBreakdown.push({
      year: y,
      invested: Math.round(invY),
      value: Math.round(valY),
      gains: Math.round(valY - invY),
    });
  }

  return {
    invested: Math.round(invested * 100) / 100,
    estimatedValue: Math.round(futureValue * 100) / 100,
    estimatedGains: Math.round((futureValue - invested) * 100) / 100,
    yearlyBreakdown,
  };
}

/**
 * Step-Up SIP Calculator with annual contribution percentage escalation.
 * Uses end-of-month compounding matching standard financial assumptions.
 */
export function calculateStepUpSIP(
  initialMonthly: number,
  annualStepUpPercent: number,
  annualReturnPercent: number,
  years: number
): StepUpSIPResult {
  if (
    initialMonthly < 0 ||
    annualStepUpPercent < 0 ||
    annualReturnPercent <= -1200 ||
    years <= 0 ||
    !Number.isFinite(initialMonthly) ||
    !Number.isFinite(annualStepUpPercent) ||
    !Number.isFinite(annualReturnPercent) ||
    !Number.isFinite(years)
  ) {
    throw new Error('Invalid Step-Up SIP inputs');
  }

  const totalYears = Math.max(1, Math.round(years));
  const monthlyRate = annualReturnPercent / 1200;

  let totalInvested = 0;
  let balance = 0;
  let currentMonthly = initialMonthly;
  const yearlyBreakdown: StepUpSIPResult['yearlyBreakdown'] = [];

  for (let y = 1; y <= totalYears; y++) {
    for (let m = 1; m <= 12; m++) {
      balance = balance * (1 + monthlyRate) + currentMonthly;
      totalInvested += currentMonthly;
    }
    yearlyBreakdown.push({
      year: y,
      monthlyContribution: Math.round(currentMonthly),
      invested: Math.round(totalInvested),
      value: Math.round(balance),
      gains: Math.round(balance - totalInvested),
    });
    currentMonthly = currentMonthly * (1 + annualStepUpPercent / 100);
  }

  return {
    invested: Math.round(totalInvested * 100) / 100,
    estimatedValue: Math.round(balance * 100) / 100,
    estimatedGains: Math.round((balance - totalInvested) * 100) / 100,
    yearlyBreakdown,
  };
}

/**
 * Systematic Withdrawal Plan (SWP) Calculator.
 */
export function calculateSWP(
  initialInvestment: number,
  withdrawalAmount: number,
  annualReturnPercent: number,
  years: number,
  frequency: 'monthly' | 'quarterly' = 'monthly'
): SWPResult {
  if (
    initialInvestment < 0 ||
    withdrawalAmount < 0 ||
    annualReturnPercent <= -1200 ||
    years <= 0 ||
    !Number.isFinite(initialInvestment) ||
    !Number.isFinite(withdrawalAmount) ||
    !Number.isFinite(annualReturnPercent) ||
    !Number.isFinite(years)
  ) {
    throw new Error('Invalid SWP inputs');
  }

  const periodsPerYear = frequency === 'quarterly' ? 4 : 12;
  const monthsPerPeriod = 12 / periodsPerYear;
  const totalPeriods = Math.round(years * periodsPerYear);
  const periodicRate = annualReturnPercent / (periodsPerYear * 100);

  let balance = initialInvestment;
  let totalWithdrawn = 0;
  let exhaustedMonths: number | null = null;
  const yearlyBreakdown: SWPResult['yearlyBreakdown'] = [];

  for (let p = 1; p <= totalPeriods; p++) {
    balance = balance * (1 + periodicRate);
    if (balance >= withdrawalAmount) {
      balance -= withdrawalAmount;
      totalWithdrawn += withdrawalAmount;
    } else if (balance > 0) {
      totalWithdrawn += balance;
      balance = 0;
      if (exhaustedMonths === null) exhaustedMonths = Math.round(p * monthsPerPeriod);
    } else {
      if (exhaustedMonths === null) exhaustedMonths = Math.round((p - 1) * monthsPerPeriod);
    }

    if (p % periodsPerYear === 0 || p === totalPeriods) {
      yearlyBreakdown.push({
        year: Math.ceil(p / periodsPerYear),
        withdrawn: Math.round(totalWithdrawn),
        balance: Math.round(balance),
      });
    }
  }

  return {
    totalWithdrawn: Math.round(totalWithdrawn * 100) / 100,
    remainingValue: Math.round(balance * 100) / 100,
    estimatedReturn: Math.round((totalWithdrawn + balance - initialInvestment) * 100) / 100,
    exhaustedMonths,
    yearlyBreakdown,
  };
}

/**
 * Lump-Sum Compounding Calculator.
 */
export function calculateLumpSum(
  initialAmount: number,
  annualReturnPercent: number,
  years: number
): LumpSumResult {
  if (
    initialAmount < 0 ||
    annualReturnPercent < -100 ||
    years <= 0 ||
    !Number.isFinite(initialAmount) ||
    !Number.isFinite(annualReturnPercent) ||
    !Number.isFinite(years)
  ) {
    throw new Error('Invalid Lump-Sum inputs');
  }

  const rate = annualReturnPercent / 100;
  const futureValue = initialAmount * Math.pow(1 + rate, years);
  const totalWholeYears = Math.max(1, Math.ceil(years));
  const yearlyBreakdown: LumpSumResult['yearlyBreakdown'] = [];

  for (let y = 1; y <= totalWholeYears; y++) {
    const t = Math.min(years, y);
    yearlyBreakdown.push({
      year: y,
      invested: Math.round(initialAmount),
      value: Math.round(initialAmount * Math.pow(1 + rate, t)),
    });
  }

  return {
    invested: Math.round(initialAmount * 100) / 100,
    estimatedValue: Math.round(futureValue * 100) / 100,
    estimatedGains: Math.round((futureValue - initialAmount) * 100) / 100,
    yearlyBreakdown,
  };
}

/**
 * Compound Annual Growth Rate (CAGR) and Absolute Return (handles negative returns properly).
 */
export function calculateCAGR(initialValue: number, finalValue: number, years: number): number {
  if (!Number.isFinite(initialValue) || !Number.isFinite(finalValue) || !Number.isFinite(years)) return 0;
  if (initialValue <= 0 || years <= 0) return 0;
  if (finalValue <= 0) return -100;
  return (Math.pow(finalValue / initialValue, 1 / years) - 1) * 100;
}

export function calculateAbsoluteReturn(initialValue: number, finalValue: number): number {
  if (!Number.isFinite(initialValue) || !Number.isFinite(finalValue) || initialValue <= 0) return 0;
  return ((finalValue - initialValue) / initialValue) * 100;
}

export function calculateInflationAdjustedRate(nominalPercent: number, inflationPercent: number): number {
  const n = nominalPercent / 100;
  const i = inflationPercent / 100;
  if (1 + i <= 0) return nominalPercent;
  return (((1 + n) / (1 + i)) - 1) * 100;
}

/**
 * Quantitative historical analytics from price series (sorted ascending by timestamp).
 */
export function computePerformanceMetrics(
  bars: { timestamp: string | number; close: number; high?: number; low?: number }[],
  benchmarkReturnPct?: number
) {
  if (!bars || bars.length < 2) {
    return null;
  }

  const closes = bars.map((b) => b.close).filter((c) => Number.isFinite(c) && c > 0);
  if (closes.length < 2) return null;

  const first = closes[0];
  const last = closes[closes.length - 1];
  const totalReturnPct = ((last - first) / first) * 100;

  // Determine exact span in years
  const toMs = (t: string | number) => (typeof t === 'number' ? (t > 1e12 ? t : t * 1000) : Date.parse(t));
  const startMs = toMs(bars[0].timestamp);
  const endMs = toMs(bars[bars.length - 1].timestamp);
  const spanDays = Math.max(1, (endMs - startMs) / (1000 * 60 * 60 * 24));
  const spanYears = spanDays / 365.25;

  const cagrPct = spanYears >= 0.08 ? calculateCAGR(first, last, spanYears) : totalReturnPct;

  // Daily log returns for annualized volatility
  const dailyReturns: number[] = [];
  for (let i = 1; i < closes.length; i++) {
    dailyReturns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
  }
  const mean = dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length;
  const variance =
    dailyReturns.reduce((acc, r) => acc + Math.pow(r - mean, 2), 0) / Math.max(1, dailyReturns.length - 1);
  const annualizedVolatilityPct = Math.sqrt(variance) * Math.sqrt(252) * 100;

  // Maximum drawdown
  let peak = closes[0];
  let maxDrawdownPct = 0;
  for (const price of closes) {
    if (price > peak) peak = price;
    const dd = ((peak - price) / peak) * 100;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
  }

  // Yearly return breakdown (Best Year / Worst Year)
  const yearBuckets = new Map<number, { first: number; last: number }>();
  for (const b of bars) {
    if (!Number.isFinite(b.close) || b.close <= 0) continue;
    const yr = new Date(toMs(b.timestamp)).getUTCFullYear();
    const existing = yearBuckets.get(yr);
    if (!existing) {
      yearBuckets.set(yr, { first: b.close, last: b.close });
    } else {
      existing.last = b.close;
    }
  }
  const yearlyReturns = Array.from(yearBuckets.entries()).map(([year, { first: yFirst, last: yLast }]) => ({
    year,
    returnPct: ((yLast - yFirst) / yFirst) * 100,
  }));

  const bestYear = yearlyReturns.length > 0
    ? yearlyReturns.reduce((a, b) => (b.returnPct > a.returnPct ? b : a))
    : null;
  const worstYear = yearlyReturns.length > 0
    ? yearlyReturns.reduce((a, b) => (b.returnPct < a.returnPct ? b : a))
    : null;

  // 14-period ATR (if high/low exist)
  let atr14: number | null = null;
  const trs: number[] = [];
  for (let i = 1; i < bars.length; i++) {
    const curr = bars[i];
    const prev = bars[i - 1];
    if (curr.high !== undefined && curr.low !== undefined && prev.close > 0) {
      const tr = Math.max(
        curr.high - curr.low,
        Math.abs(curr.high - prev.close),
        Math.abs(curr.low - prev.close)
      );
      trs.push(tr);
    }
  }
  if (trs.length >= 14) {
    const recent14 = trs.slice(-14);
    atr14 = recent14.reduce((a, b) => a + b, 0) / 14;
  }

  return {
    totalReturnPct: Number(totalReturnPct.toFixed(2)),
    cagrPct: Number(cagrPct.toFixed(2)),
    annualizedVolatilityPct: Number(annualizedVolatilityPct.toFixed(2)),
    maxDrawdownPct: Number(maxDrawdownPct.toFixed(2)),
    spanYears: Number(spanYears.toFixed(2)),
    startDate: new Date(startMs).toISOString().split('T')[0],
    endDate: new Date(endMs).toISOString().split('T')[0],
    dataPoints: closes.length,
    bestYear: bestYear ? { year: bestYear.year, returnPct: Number(bestYear.returnPct.toFixed(2)) } : null,
    worstYear: worstYear ? { year: worstYear.year, returnPct: Number(worstYear.returnPct.toFixed(2)) } : null,
    atr14: atr14 !== null ? Number(atr14.toFixed(4)) : null,
    benchmarkRelativePct:
      benchmarkReturnPct !== undefined ? Number((totalReturnPct - benchmarkReturnPct).toFixed(2)) : null,
  };
}

// ============================================================================
// INSTITUTIONAL PORTFOLIO, VALUATION, RISK & XIRR MATH
// ============================================================================

export interface CashFlowPoint {
  amount: number; // Negative = outflow (investment), Positive = inflow (redemption / current value)
  date: Date | number | string;
}

/**
 * Exact XIRR (Extended Internal Rate of Return) using Actual/365 day-count convention.
 * Uses safeguarded Newton-Raphson with bisection fallback across [-0.99, 10.0].
 * Returns annualized percentage (e.g. 14.25 for 14.25% p.a.), or null if undefined.
 */
export function calculateXIRR(cashFlows: CashFlowPoint[]): number | null {
  if (!cashFlows || cashFlows.length < 2) return null;

  const parsed = cashFlows
    .map((cf) => {
      const ms =
        cf.date instanceof Date
          ? cf.date.getTime()
          : typeof cf.date === 'number'
            ? cf.date > 1e12
              ? cf.date
              : cf.date * 1000
            : Date.parse(cf.date);
      return { amount: cf.amount, ms };
    })
    .filter((cf) => Number.isFinite(cf.amount) && cf.amount !== 0 && Number.isFinite(cf.ms))
    .sort((a, b) => a.ms - b.ms);

  if (parsed.length < 2) return null;
  const hasPos = parsed.some((p) => p.amount > 0);
  const hasNeg = parsed.some((p) => p.amount < 0);
  if (!hasPos || !hasNeg) return null;

  const t0 = parsed[0].ms;
  const yearsArr = parsed.map((p) => (p.ms - t0) / (365 * 86400 * 1000));
  if (yearsArr[yearsArr.length - 1] <= 0.002) {
    return null; // Same-day flows cannot meaningfully annualize
  }

  const npv = (rate: number) => {
    if (rate <= -1) return Number.NaN;
    let sum = 0;
    for (let i = 0; i < parsed.length; i++) {
      sum += parsed[i].amount / Math.pow(1 + rate, yearsArr[i]);
    }
    return sum;
  };

  const dNpv = (rate: number) => {
    if (rate <= -1) return Number.NaN;
    let sum = 0;
    for (let i = 0; i < parsed.length; i++) {
      const t = yearsArr[i];
      sum -= (t * parsed[i].amount) / Math.pow(1 + rate, t + 1);
    }
    return sum;
  };

  // Newton-Raphson first
  let rate = 0.12;
  for (let iter = 0; iter < 60; iter++) {
    const f = npv(rate);
    const df = dNpv(rate);
    if (!Number.isFinite(f) || !Number.isFinite(df) || Math.abs(df) < 1e-12) break;
    const next = rate - f / df;
    if (Math.abs(next - rate) < 1e-7 && next > -0.99 && next < 20) {
      return Number((next * 100).toFixed(2));
    }
    if (next <= -0.99 || next > 20 || !Number.isFinite(next)) break;
    rate = next;
  }

  // Bisection fallback
  let low = -0.98;
  let high = 5.0;
  let fLow = npv(low);
  let fHigh = npv(high);
  if (!Number.isFinite(fLow) || !Number.isFinite(fHigh) || fLow * fHigh > 0) {
    return null;
  }
  for (let iter = 0; iter < 80; iter++) {
    const mid = (low + high) / 2;
    const fMid = npv(mid);
    if (!Number.isFinite(fMid)) return null;
    if (Math.abs(fMid) < 1e-6 || (high - low) < 1e-7) {
      return Number((mid * 100).toFixed(2));
    }
    if (fLow * fMid <= 0) {
      high = mid;
      fHigh = fMid;
    } else {
      low = mid;
      fLow = fMid;
    }
  }
  return Number((((low + high) / 2) * 100).toFixed(2));
}

export interface PortfolioHoldingComputed {
  assetId: string;
  symbol: string;
  name: string;
  exchange: string;
  sector: string;
  assetClass: string;
  currency: string;
  quantity: number;
  avgCost: number;
  investedCost: number;
  currentPrice: number | null;
  dayChangePct: number | null;
  currentValue: number;
  unrealizedPnl: number;
  unrealizedPnlPct: number;
  realizedPnl: number;
  dividendIncome: number;
  weightPct: number;
}

export interface PortfolioAnalyticsComputed {
  holdings: PortfolioHoldingComputed[];
  totalInvestedCost: number;
  totalCurrentValue: number;
  totalUnrealizedPnl: number;
  totalUnrealizedPnlPct: number;
  totalRealizedPnl: number;
  totalDividends: number;
  dayPnl: number;
  xirrPct: number | null;
  cagrPct: number | null;
  sectorWeights: { sector: string; value: number; weightPct: number }[];
}

/**
 * Deterministic FIFO Portfolio Lot Engine.
 * Calculates open holdings, average cost basis, unrealized P&L, realized P&L, dividends, sector weights, and XIRR.
 */
export function computePortfolioFifo(
  transactions: {
    assetId: string;
    symbol: string;
    name: string;
    exchange: string;
    sector?: string;
    assetClass: string;
    currency: string;
    type: 'BUY' | 'SELL' | 'DIVIDEND';
    quantity: number;
    price: number;
    fees: number;
    tradeDate: string;
  }[],
  quotesMap: Map<string, { price: number | null; change?: number | null; changePercent?: number | null; sector?: string }>
): PortfolioAnalyticsComputed {
  const sorted = [...transactions].sort((a, b) => Date.parse(a.tradeDate) - Date.parse(b.tradeDate));

  interface Lot {
    qty: number;
    unitCost: number;
  }

  const stateByAsset = new Map<
    string,
    {
      assetId: string;
      symbol: string;
      name: string;
      exchange: string;
      sector: string;
      assetClass: string;
      currency: string;
      lots: Lot[];
      realizedPnl: number;
      dividendIncome: number;
    }
  >();

  const cashFlows: CashFlowPoint[] = [];

  for (const tx of sorted) {
    if (!stateByAsset.has(tx.assetId)) {
      stateByAsset.set(tx.assetId, {
        assetId: tx.assetId,
        symbol: tx.symbol,
        name: tx.name,
        exchange: tx.exchange,
        sector: tx.sector || quotesMap.get(tx.assetId)?.sector || 'Unclassified',
        assetClass: tx.assetClass,
        currency: tx.currency,
        lots: [],
        realizedPnl: 0,
        dividendIncome: 0,
      });
    }
    const entry = stateByAsset.get(tx.assetId)!;
    const qty = Math.max(0, Number(tx.quantity) || 0);
    const price = Math.max(0, Number(tx.price) || 0);
    const fees = Math.max(0, Number(tx.fees) || 0);

    if (tx.type === 'BUY' && qty > 0) {
      const totalOut = qty * price + fees;
      entry.lots.push({ qty, unitCost: totalOut / qty });
      cashFlows.push({ amount: -totalOut, date: tx.tradeDate });
    } else if (tx.type === 'SELL' && qty > 0) {
      const grossIn = qty * price - fees;
      let remainingToSell = qty;
      let costMatched = 0;
      while (remainingToSell > 0 && entry.lots.length > 0) {
        const head = entry.lots[0];
        const take = Math.min(remainingToSell, head.qty);
        costMatched += take * head.unitCost;
        head.qty -= take;
        remainingToSell -= take;
        if (head.qty <= 1e-8) entry.lots.shift();
      }
      entry.realizedPnl += grossIn - costMatched;
      cashFlows.push({ amount: grossIn, date: tx.tradeDate });
    } else if (tx.type === 'DIVIDEND') {
      const divAmt = qty > 0 && price > 0 ? qty * price - fees : Math.max(0, price - fees);
      entry.dividendIncome += divAmt;
      if (divAmt > 0) cashFlows.push({ amount: divAmt, date: tx.tradeDate });
    }
  }

  let totalInvestedCost = 0;
  let totalCurrentValue = 0;
  let totalRealizedPnl = 0;
  let totalDividends = 0;
  let dayPnl = 0;

  const rawHoldings: Omit<PortfolioHoldingComputed, 'weightPct'>[] = [];

  for (const st of stateByAsset.values()) {
    const qty = st.lots.reduce((sum, l) => sum + l.qty, 0);
    const investedCost = st.lots.reduce((sum, l) => sum + l.qty * l.unitCost, 0);
    const avgCost = qty > 1e-8 ? investedCost / qty : 0;

    const q = quotesMap.get(st.assetId);
    const currentPrice = q?.price ?? null;
    const effectivePrice = currentPrice !== null && currentPrice > 0 ? currentPrice : avgCost;
    const currentValue = qty * effectivePrice;
    const unrealizedPnl = currentPrice !== null ? currentValue - investedCost : 0;
    const unrealizedPnlPct = investedCost > 0 && currentPrice !== null ? (unrealizedPnl / investedCost) * 100 : 0;

    if (qty > 1e-8 && q?.change !== null && q?.change !== undefined) {
      dayPnl += qty * q.change;
    }

    totalInvestedCost += investedCost;
    totalCurrentValue += currentValue;
    totalRealizedPnl += st.realizedPnl;
    totalDividends += st.dividendIncome;

    if (qty > 1e-8 || Math.abs(st.realizedPnl) > 0.01 || st.dividendIncome > 0) {
      rawHoldings.push({
        assetId: st.assetId,
        symbol: st.symbol,
        name: st.name,
        exchange: st.exchange,
        sector: st.sector,
        assetClass: st.assetClass,
        currency: st.currency,
        quantity: Number(qty.toFixed(4)),
        avgCost: Number(avgCost.toFixed(2)),
        investedCost: Number(investedCost.toFixed(2)),
        currentPrice,
        dayChangePct: q?.changePercent ?? null,
        currentValue: Number(currentValue.toFixed(2)),
        unrealizedPnl: Number(unrealizedPnl.toFixed(2)),
        unrealizedPnlPct: Number(unrealizedPnlPct.toFixed(2)),
        realizedPnl: Number(st.realizedPnl.toFixed(2)),
        dividendIncome: Number(st.dividendIncome.toFixed(2)),
      });
    }
  }

  const holdings: PortfolioHoldingComputed[] = rawHoldings
    .filter((h) => h.quantity > 1e-8)
    .map((h) => ({
      ...h,
      weightPct: totalCurrentValue > 0 ? Number(((h.currentValue / totalCurrentValue) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.currentValue - a.currentValue);

  const sectorMap = new Map<string, number>();
  for (const h of holdings) {
    sectorMap.set(h.sector, (sectorMap.get(h.sector) || 0) + h.currentValue);
  }
  const sectorWeights = Array.from(sectorMap.entries())
    .map(([sector, value]) => ({
      sector,
      value: Number(value.toFixed(2)),
      weightPct: totalCurrentValue > 0 ? Number(((value / totalCurrentValue) * 100).toFixed(2)) : 0,
    }))
    .sort((a, b) => b.value - a.value);

  if (totalCurrentValue > 0) {
    cashFlows.push({ amount: totalCurrentValue, date: Date.now() });
  }
  const xirrPct = cashFlows.length >= 2 ? calculateXIRR(cashFlows) : null;

  // Approximate CAGR from earliest transaction to present if span > 30 days
  let cagrPct: number | null = null;
  if (sorted.length > 0 && totalInvestedCost > 0 && totalCurrentValue > 0) {
    const earliestMs = Date.parse(sorted[0].tradeDate);
    const years = (Date.now() - earliestMs) / (365.25 * 86400 * 1000);
    if (years >= 0.08) {
      cagrPct = Number(calculateCAGR(totalInvestedCost, totalCurrentValue, years).toFixed(2));
    }
  }

  const totalUnrealizedPnl = totalCurrentValue - totalInvestedCost;
  const totalUnrealizedPnlPct =
    totalInvestedCost > 0 ? (totalUnrealizedPnl / totalInvestedCost) * 100 : 0;

  return {
    holdings,
    totalInvestedCost: Number(totalInvestedCost.toFixed(2)),
    totalCurrentValue: Number(totalCurrentValue.toFixed(2)),
    totalUnrealizedPnl: Number(totalUnrealizedPnl.toFixed(2)),
    totalUnrealizedPnlPct: Number(totalUnrealizedPnlPct.toFixed(2)),
    totalRealizedPnl: Number(totalRealizedPnl.toFixed(2)),
    totalDividends: Number(totalDividends.toFixed(2)),
    dayPnl: Number(dayPnl.toFixed(2)),
    xirrPct,
    cagrPct,
    sectorWeights,
  };
}

/**
 * Institutional Discounted Cash Flow (DCF) Fair Value & Margin of Safety Calculator.
 */
export function calculateDCFValuation(params: {
  baseCashFlow: number; // Latest annual FCF or Net Income (same currency unit as price*shares)
  growthRatePct: number; // 5-year annual growth assumption (%)
  terminalGrowthPct: number; // Perpetual terminal growth (%)
  discountRatePct: number; // WACC / Required Return (%)
  projectionYears?: number; // Default 5 or 10
  netDebt?: number; // Total Debt minus Cash
  sharesOutstanding: number;
  currentPrice?: number | null;
}) {
  const years = Math.min(10, Math.max(3, params.projectionYears || 5));
  const g = params.growthRatePct / 100;
  const tg = params.terminalGrowthPct / 100;
  const r = params.discountRatePct / 100;

  if (r <= tg || params.sharesOutstanding <= 0 || !Number.isFinite(params.baseCashFlow)) {
    return null;
  }

  const projectedCashFlows: { year: number; cashFlow: number; presentValue: number }[] = [];
  let pvSum = 0;
  let lastCf = params.baseCashFlow;

  for (let y = 1; y <= years; y++) {
    lastCf = lastCf * (1 + g);
    const pv = lastCf / Math.pow(1 + r, y);
    pvSum += pv;
    projectedCashFlows.push({
      year: y,
      cashFlow: Number(lastCf.toFixed(2)),
      presentValue: Number(pv.toFixed(2)),
    });
  }

  const terminalValue = (lastCf * (1 + tg)) / (r - tg);
  const pvTerminalValue = terminalValue / Math.pow(1 + r, years);
  const enterpriseValue = pvSum + pvTerminalValue;
  const equityValue = enterpriseValue - (params.netDebt || 0);
  const intrinsicValuePerShare = equityValue / params.sharesOutstanding;

  let marginOfSafetyPct: number | null = null;
  if (params.currentPrice && params.currentPrice > 0 && intrinsicValuePerShare > 0) {
    marginOfSafetyPct = Number(
      (((intrinsicValuePerShare - params.currentPrice) / intrinsicValuePerShare) * 100).toFixed(2)
    );
  }

  return {
    projectedCashFlows,
    pvCashFlowsSum: Number(pvSum.toFixed(2)),
    pvTerminalValue: Number(pvTerminalValue.toFixed(2)),
    enterpriseValue: Number(enterpriseValue.toFixed(2)),
    equityValue: Number(equityValue.toFixed(2)),
    intrinsicValuePerShare: Number(intrinsicValuePerShare.toFixed(2)),
    marginOfSafetyPct,
  };
}

/**
 * Goal Planner Required Monthly SIP Calculator (inflation-adjusted optional).
 */
export function calculateGoalRequiredSip(params: {
  targetAmountToday: number;
  currentSavings: number;
  years: number;
  expectedAnnualReturnPct: number;
  inflationPct?: number;
}) {
  const years = Math.max(1, params.years);
  const inf = (params.inflationPct || 0) / 100;
  const inflationAdjustedTarget = params.targetAmountToday * Math.pow(1 + inf, years);
  const rAnnual = params.expectedAnnualReturnPct / 100;
  const futureValueCurrentSavings = params.currentSavings * Math.pow(1 + rAnnual, years);
  const shortfall = Math.max(0, inflationAdjustedTarget - futureValueCurrentSavings);

  const months = Math.round(years * 12);
  const rMonth = rAnnual / 12;
  const requiredMonthlySip =
    shortfall === 0
      ? 0
      : rMonth === 0
        ? shortfall / months
        : shortfall / ((Math.pow(1 + rMonth, months) - 1) / rMonth);

  return {
    inflationAdjustedTarget: Math.round(inflationAdjustedTarget),
    futureValueCurrentSavings: Math.round(futureValueCurrentSavings),
    shortfall: Math.round(shortfall),
    requiredMonthlySip: Math.round(requiredMonthlySip),
  };
}

/**
 * Pairwise Pearson Correlation Matrix across aligned closing prices.
 */
export function calculateCorrelationMatrix(
  seriesBySymbol: { symbol: string; bars: { unixTime: number; close: number }[] }[]
): { symbols: string[]; matrix: (number | null)[][] } {
  const symbols = seriesBySymbol.map((s) => s.symbol);
  const returnMaps = seriesBySymbol.map((s) => {
    const map = new Map<string, number>();
    for (let i = 1; i < s.bars.length; i++) {
      const prev = s.bars[i - 1].close;
      const cur = s.bars[i].close;
      if (prev > 0 && cur > 0) {
        const dayKey = new Date(s.bars[i].unixTime * 1000).toISOString().split('T')[0];
        map.set(dayKey, (cur - prev) / prev);
      }
    }
    return map;
  });

  const matrix: (number | null)[][] = symbols.map(() => symbols.map(() => null));
  for (let i = 0; i < symbols.length; i++) {
    matrix[i][i] = 1;
    for (let j = i + 1; j < symbols.length; j++) {
      const mapA = returnMaps[i];
      const mapB = returnMaps[j];
      const paired: [number, number][] = [];
      for (const [day, retA] of mapA.entries()) {
        const retB = mapB.get(day);
        if (retB !== undefined) paired.push([retA, retB]);
      }
      if (paired.length < 15) {
        matrix[i][j] = null;
        matrix[j][i] = null;
        continue;
      }
      const n = paired.length;
      const meanA = paired.reduce((s, p) => s + p[0], 0) / n;
      const meanB = paired.reduce((s, p) => s + p[1], 0) / n;
      let cov = 0;
      let varA = 0;
      let varB = 0;
      for (const [a, b] of paired) {
        const da = a - meanA;
        const db = b - meanB;
        cov += da * db;
        varA += da * da;
        varB += db * db;
      }
      const denom = Math.sqrt(varA * varB);
      const corr = denom > 0 ? Number((cov / denom).toFixed(2)) : null;
      matrix[i][j] = corr;
      matrix[j][i] = corr;
    }
  }
  return { symbols, matrix };
}

