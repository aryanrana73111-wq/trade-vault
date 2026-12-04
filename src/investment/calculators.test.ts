import assert from 'node:assert/strict';
import {
  calculateCorrelationMatrix,
  calculateDCFValuation,
  calculateGoalRequiredSip,
  calculateXIRR,
  computePortfolioFifo,
} from '../lib/investmentCalculators';

console.log('Running TradeVault Institutional Financial Calculator Tests...');

// 1. Test Exact Actual/365 XIRR solver
{
  const xirr1 = calculateXIRR([
    { amount: -100000, date: '2024-01-01' },
    { amount: 115000, date: '2025-01-01' }, // ~15% in 366 days (leap year 2024)
  ]);
  assert(xirr1 !== null, 'XIRR should resolve for valid dated outflow and inflow');
  assert(xirr1 > 14.5 && xirr1 < 15.2, `Expected XIRR ~15%, got ${xirr1}`);

  // Multiple SIP cashflows
  const xirrSip = calculateXIRR([
    { amount: -10000, date: '2024-01-01' },
    { amount: -10000, date: '2024-02-01' },
    { amount: -10000, date: '2024-03-01' },
    { amount: 33500, date: '2025-01-01' },
  ]);
  assert(xirrSip !== null && xirrSip > 10 && xirrSip < 16, `Expected SIP XIRR ~12-13%, got ${xirrSip}`);

  // Invalid single-sign cashflows must return null
  assert.equal(
    calculateXIRR([
      { amount: -5000, date: '2024-01-01' },
      { amount: -5000, date: '2024-02-01' },
    ]),
    null
  );
  console.log('✓ XIRR Actual/365 solver verified');
}

// 2. Test Deterministic FIFO Lot Accounting (BUY, BUY, partial SELL, DIVIDEND)
{
  const quoteMap = new Map([
    ['in-reliance', { price: 1500, change: 20, changePercent: 1.35, sector: 'Energy' }],
    ['in-itc', { price: 500, change: 5, changePercent: 1.01, sector: 'Consumer Staples' }],
  ]);

  const analytics = computePortfolioFifo(
    [
      {
        assetId: 'in-reliance',
        symbol: 'RELIANCE',
        name: 'Reliance Industries',
        exchange: 'NSE',
        sector: 'Energy',
        assetClass: 'indian_equity',
        currency: 'INR',
        type: 'BUY',
        quantity: 10,
        price: 1000,
        fees: 0,
        tradeDate: '2024-01-10',
      },
      {
        assetId: 'in-reliance',
        symbol: 'RELIANCE',
        name: 'Reliance Industries',
        exchange: 'NSE',
        sector: 'Energy',
        assetClass: 'indian_equity',
        currency: 'INR',
        type: 'BUY',
        quantity: 10,
        price: 1200,
        fees: 0,
        tradeDate: '2024-03-10',
      },
      {
        assetId: 'in-reliance',
        symbol: 'RELIANCE',
        name: 'Reliance Industries',
        exchange: 'NSE',
        sector: 'Energy',
        assetClass: 'indian_equity',
        currency: 'INR',
        type: 'SELL',
        quantity: 10,
        price: 1400,
        fees: 0,
        tradeDate: '2024-06-10',
      },
      {
        assetId: 'in-itc',
        symbol: 'ITC',
        name: 'ITC Ltd',
        exchange: 'NSE',
        sector: 'Consumer Staples',
        assetClass: 'indian_equity',
        currency: 'INR',
        type: 'BUY',
        quantity: 20,
        price: 400,
        fees: 0,
        tradeDate: '2024-04-01',
      },
      {
        assetId: 'in-itc',
        symbol: 'ITC',
        name: 'ITC Ltd',
        exchange: 'NSE',
        sector: 'Consumer Staples',
        assetClass: 'indian_equity',
        currency: 'INR',
        type: 'DIVIDEND',
        quantity: 20,
        price: 10,
        fees: 0,
        tradeDate: '2024-08-01',
      },
    ],
    quoteMap
  );

  // First 10 RELIANCE lot @ 1000 sold @ 1400 => Realized PnL = 4000; remaining 10 @ 1200
  const rel = analytics.holdings.find((h) => h.symbol === 'RELIANCE');
  assert(rel, 'RELIANCE holding should exist');
  assert.equal(rel.quantity, 10);
  assert.equal(rel.avgCost, 1200);
  assert.equal(rel.realizedPnl, 4000);
  assert.equal(rel.currentValue, 15000);
  assert.equal(rel.unrealizedPnl, 3000);

  assert.equal(analytics.totalDividends, 200);
  assert.equal(analytics.totalRealizedPnl, 4000);
  assert.equal(analytics.totalCurrentValue, 25000); // 15000 RELIANCE + 10000 ITC
  assert.equal(analytics.holdings[0].weightPct + analytics.holdings[1].weightPct, 100);
  console.log('✓ FIFO Lot Engine verified');
}

// 3. Test DCF Valuation & Gordon Growth guardrails
{
  const dcf = calculateDCFValuation({
    baseCashFlow: 1000,
    growthRatePct: 10,
    terminalGrowthPct: 4,
    discountRatePct: 11,
    projectionYears: 5,
    netDebt: 500,
    sharesOutstanding: 100,
    currentPrice: 120,
  });
  assert(dcf !== null, 'Valid DCF should return intrinsic valuation');
  assert(dcf.intrinsicValuePerShare > 0);
  assert(dcf.marginOfSafetyPct !== null);

  // Guardrail: WACC <= terminal growth must return null
  const invalidDcf = calculateDCFValuation({
    baseCashFlow: 1000,
    growthRatePct: 10,
    terminalGrowthPct: 12,
    discountRatePct: 10,
    sharesOutstanding: 100,
  });
  assert.equal(invalidDcf, null);
  console.log('✓ DCF Valuation & Terminal Guardrail verified');
}

// 4. Test Inflation-Adjusted Goal Required SIP
{
  const goal = calculateGoalRequiredSip({
    targetAmountToday: 1000000,
    currentSavings: 200000,
    years: 10,
    expectedAnnualReturnPct: 12,
    inflationPct: 6,
  });
  assert(goal.inflationAdjustedTarget > 1790000 && goal.inflationAdjustedTarget < 1800000);
  assert(goal.requiredMonthlySip > 4500 && goal.requiredMonthlySip < 5500);
  console.log('✓ Goal Planner SIP Math verified');
}

// 5. Test Correlation Matrix symmetry and bounds
{
  const makeBars = (mult: number) =>
    Array.from({ length: 30 }, (_, i) => ({
      unixTime: Math.floor(Date.UTC(2025, 0, i + 1) / 1000),
      close: 100 + i * mult + (i % 3 === 0 ? 2 : -1) * mult,
    }));
  const corr = calculateCorrelationMatrix([
    { symbol: 'SYM_A', bars: makeBars(1) },
    { symbol: 'SYM_B', bars: makeBars(2) },
  ]);
  assert.equal(corr.matrix[0][0], 1);
  assert.equal(corr.matrix[1][1], 1);
  assert(corr.matrix[0][1] !== null && corr.matrix[0][1] > 0.99);
  assert.equal(corr.matrix[0][1], corr.matrix[1][0]);
  console.log('✓ Pairwise Pearson Correlation Matrix verified');
}

console.log('All Investment Financial Calculator tests passed cleanly!');
