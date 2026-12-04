import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateSIP,
  calculateStepUpSIP,
  calculateSWP,
  calculateLumpSum,
  calculateCAGR,
  calculateAbsoluteReturn,
  calculateInflationAdjustedRate,
  computePerformanceMetrics,
} from './investmentCalculators';

test('calculateSIP computes standard end-of-month compounding accurately', () => {
  const res = calculateSIP(10000, 12, 10);
  // M = 10000, r = 0.01, n = 120 -> 10000 * ((1.01^120 - 1)/0.01) = 2300386.89
  assert.equal(res.invested, 1200000);
  assert.ok(Math.abs(res.estimatedValue - 2300386.89) < 1);
  assert.ok(Math.abs(res.estimatedGains - 1100386.89) < 1);
  assert.equal(res.yearlyBreakdown.length, 10);
});

test('calculateSIP handles zero return rate without division by zero', () => {
  const res = calculateSIP(5000, 0, 5);
  assert.equal(res.invested, 300000);
  assert.equal(res.estimatedValue, 300000);
  assert.equal(res.estimatedGains, 0);
});

test('calculateSIP rejects invalid inputs', () => {
  assert.throws(() => calculateSIP(-100, 12, 5));
  assert.throws(() => calculateSIP(1000, 12, 0));
  assert.throws(() => calculateSIP(1000, -1500, 5));
});

test('calculateStepUpSIP escalates monthly contribution annually', () => {
  const flat = calculateSIP(10000, 12, 5);
  const step = calculateStepUpSIP(10000, 10, 12, 5);
  assert.ok(step.invested > flat.invested);
  assert.ok(step.estimatedValue > flat.estimatedValue);
  assert.equal(step.yearlyBreakdown.length, 5);
  assert.equal(step.yearlyBreakdown[0].monthlyContribution, 10000);
  assert.equal(step.yearlyBreakdown[1].monthlyContribution, 11000);
});

test('calculateSWP tracks withdrawals and exhaustion', () => {
  const sustainable = calculateSWP(1000000, 5000, 12, 5);
  assert.equal(sustainable.totalWithdrawn, 300000);
  assert.ok(sustainable.remainingValue > 1000000);
  assert.equal(sustainable.exhaustedMonths, null);

  const depleted = calculateSWP(100000, 20000, 0, 2);
  assert.equal(depleted.totalWithdrawn, 100000);
  assert.equal(depleted.remainingValue, 0);
  assert.equal(depleted.exhaustedMonths, 5);
});

test('calculateLumpSum computes compound growth', () => {
  const res = calculateLumpSum(100000, 10, 3);
  assert.equal(res.invested, 100000);
  assert.ok(Math.abs(res.estimatedValue - 133100) < 0.1);
  assert.ok(Math.abs(res.estimatedGains - 33100) < 0.1);
});

test('calculateCAGR & calculateAbsoluteReturn handle positive and negative returns', () => {
  assert.ok(Math.abs(calculateCAGR(100, 200, 5) - 14.8698) < 0.01);
  assert.ok(calculateCAGR(100, 50, 2) < 0);
  assert.equal(calculateAbsoluteReturn(100, 75), -25);
  assert.ok(calculateInflationAdjustedRate(12, 6) < 6);
});

test('computePerformanceMetrics calculates 5Y return, CAGR, max drawdown and volatility', () => {
  const bars = [
    { timestamp: '2021-01-01', close: 100, high: 102, low: 98 },
    { timestamp: '2022-01-01', close: 120, high: 122, low: 118 },
    { timestamp: '2023-01-01', close: 90, high: 95, low: 88 },
    { timestamp: '2024-01-01', close: 150, high: 155, low: 145 },
    { timestamp: '2026-01-01', close: 200, high: 205, low: 195 },
  ];
  const metrics = computePerformanceMetrics(bars, 60);
  assert.ok(metrics !== null);
  assert.equal(metrics.totalReturnPct, 100);
  assert.equal(metrics.maxDrawdownPct, 25); // 120 -> 90 is 25% drawdown
  assert.equal(metrics.benchmarkRelativePct, 40);
  assert.ok(metrics.spanYears >= 4.9);
});
