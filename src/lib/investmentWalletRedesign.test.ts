import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGenuinePortfolioHistorySeries,
  validatePortfolioTransactionInput,
} from './investmentPortfolioHistory';
import type { HistoricalBar, InvestmentTransaction, MarketQuote } from '@/types/investment';

function makeTx(
  overrides: Partial<InvestmentTransaction> & Pick<InvestmentTransaction, 'id' | 'assetId' | 'type' | 'quantity' | 'price' | 'tradeDate'>
): InvestmentTransaction {
  return {
    userId: 'user-1',
    portfolioId: 'default',
    symbol: overrides.assetId.toUpperCase(),
    name: overrides.assetId,
    assetClass: 'indian_equity',
    currency: 'INR',
    fees: 0,
    createdAt: Date.parse(`${overrides.tradeDate}T09:30:00Z`),
    updatedAt: Date.parse(`${overrides.tradeDate}T09:30:00Z`),
    ...overrides,
  };
}

function makeBar(timestamp: string, close: number): HistoricalBar {
  return {
    timestamp,
    unixTime: Math.floor(Date.parse(timestamp) / 1000),
    open: close,
    high: close,
    low: close,
    close,
    volume: 1000,
  };
}

test('buildGenuinePortfolioHistorySeries returns empty history when uninvested', () => {
  const res = buildGenuinePortfolioHistorySeries({
    transactions: [],
    barsByAssetId: {},
    range: '1M',
    currentTimestampMs: Date.parse('2026-12-06T12:00:00Z'),
  });
  assert.equal(res.hasHistory, false);
  assert.deepEqual(res.points, []);
  assert.equal(res.startDate, null);
  assert.equal(res.endDate, null);
});

test('buildGenuinePortfolioHistorySeries replays FIFO lots over real historical close bars', () => {
  const transactions: InvestmentTransaction[] = [
    makeTx({
      id: 't1',
      assetId: 'in-reliance',
      type: 'BUY',
      quantity: 10,
      price: 1000,
      fees: 100,
      tradeDate: '2026-11-10',
    }),
    makeTx({
      id: 't2',
      assetId: 'in-reliance',
      type: 'BUY',
      quantity: 10,
      price: 1200,
      fees: 0,
      tradeDate: '2026-11-20',
    }),
    makeTx({
      id: 't3',
      assetId: 'in-reliance',
      type: 'SELL',
      quantity: 5,
      price: 1300,
      fees: 0,
      tradeDate: '2026-11-25',
    }),
  ];

  const barsByAssetId: Record<string, HistoricalBar[]> = {
    'in-reliance': [
      makeBar('2026-11-10T00:00:00Z', 1020),
      makeBar('2026-11-20T00:00:00Z', 1250),
      makeBar('2026-11-25T00:00:00Z', 1300),
      makeBar('2026-12-01T00:00:00Z', 1400),
    ],
  };

  const fallbackQuotes: Record<string, MarketQuote> = {
    'in-reliance': {
      assetId: 'in-reliance',
      symbol: 'RELIANCE',
      exchange: 'NSE',
      currency: 'INR',
      price: 1450,
      change: 50,
      changePercent: 3.57,
      previousClose: 1400,
      high24h: 1460,
      low24h: 1390,
      volume: 10000,
      timestamp: Date.parse('2026-12-06T12:00:00Z'),
      freshness: 'live',
      provider: 'test',
      isFallback: false,
    },
  };

  const res = buildGenuinePortfolioHistorySeries({
    transactions,
    barsByAssetId,
    fallbackQuotes,
    range: 'ALL',
    currentTimestampMs: Date.parse('2026-12-06T12:00:00Z'),
  });

  assert.equal(res.hasHistory, true);
  assert.equal(res.points.length, 5);
  // Day 1 (Nov 10): 10 qty @ 1020 close, invested = 10*1000 + 100 = 10100
  assert.equal(res.points[0].date, '2026-11-10');
  assert.equal(res.points[0].invested, 10100);
  assert.equal(res.points[0].value, 10200);
  // Day 2 (Nov 20): 20 qty @ 1250 = 25000, invested = 10100 + 12000 = 22100
  assert.equal(res.points[1].date, '2026-11-20');
  assert.equal(res.points[1].invested, 22100);
  assert.equal(res.points[1].value, 25000);
  // Day 3 (Nov 25): FIFO sells 5 from first lot (unitCost 1010), remaining invested = 5*1010 + 10*1200 = 17050; 15 qty @ 1300 = 19500
  assert.equal(res.points[2].date, '2026-11-25');
  assert.equal(res.points[2].invested, 17050);
  assert.equal(res.points[2].value, 19500);
  // Today (Dec 06): 15 qty @ live quote 1450 = 21750
  assert.equal(res.points[4].date, '2026-12-06');
  assert.equal(res.points[4].value, 21750);
  assert.equal(res.points[4].pnl, 4700);
});

test('buildGenuinePortfolioHistorySeries respects timeframe window 1W vs ALL', () => {
  const transactions: InvestmentTransaction[] = [
    makeTx({
      id: 't1',
      assetId: 'cr-btc',
      type: 'BUY',
      quantity: 1,
      price: 60000,
      tradeDate: '2026-10-01',
    }),
  ];
  const barsByAssetId: Record<string, HistoricalBar[]> = {
    'cr-btc': [
      makeBar('2026-10-01T00:00:00Z', 60000),
      makeBar('2026-11-01T00:00:00Z', 70000),
      makeBar('2026-12-02T00:00:00Z', 90000),
      makeBar('2026-12-05T00:00:00Z', 95000),
    ],
  };

  const allRes = buildGenuinePortfolioHistorySeries({
    transactions,
    barsByAssetId,
    range: 'ALL',
    currentTimestampMs: Date.parse('2026-12-06T12:00:00Z'),
  });
  const weekRes = buildGenuinePortfolioHistorySeries({
    transactions,
    barsByAssetId,
    range: '1W',
    currentTimestampMs: Date.parse('2026-12-06T12:00:00Z'),
  });

  assert.equal(allRes.startDate, '2026-10-01');
  assert.equal(weekRes.startDate, '2026-12-02');
  assert.ok(weekRes.points.every((p) => Number.isFinite(p.value) && p.invested === 60000));
});

test('validatePortfolioTransactionInput rejects invalid numbers and overselling', () => {
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'BUY',
      assetId: '',
      quantity: 1,
      price: 100,
      fees: 0,
      tradeDate: '2026-12-06',
      heldQuantity: 0,
    }).valid,
    false
  );
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'BUY',
      assetId: 'cr-btc',
      quantity: 0,
      price: 100,
      fees: 0,
      tradeDate: '2026-12-06',
      heldQuantity: 0,
    }).valid,
    false
  );
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'BUY',
      assetId: 'cr-btc',
      quantity: 1,
      price: -5,
      fees: 0,
      tradeDate: '2026-12-06',
      heldQuantity: 0,
    }).valid,
    false
  );
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'BUY',
      assetId: 'cr-btc',
      quantity: 1,
      price: 100,
      fees: -1,
      tradeDate: '2026-12-06',
      heldQuantity: 0,
    }).valid,
    false
  );
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'BUY',
      assetId: 'cr-btc',
      quantity: 1,
      price: 100,
      fees: 0,
      tradeDate: '12/06/2026',
      heldQuantity: 0,
    }).valid,
    false
  );
  // Cannot sell when unowned or oversell beyond heldQuantity
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'SELL',
      assetId: 'cr-btc',
      quantity: 0.5,
      price: 90000,
      fees: 0,
      tradeDate: '2026-12-06',
      heldQuantity: 0,
    }).valid,
    false
  );
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'SELL',
      assetId: 'cr-btc',
      quantity: 2.1,
      price: 90000,
      fees: 0,
      tradeDate: '2026-12-06',
      heldQuantity: 2,
    }).valid,
    false
  );
  // Valid BUY & SELL within heldQuantity succeed
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'BUY',
      assetId: 'cr-btc',
      quantity: 1.5,
      price: 90000,
      fees: 10,
      tradeDate: '2026-12-06',
      heldQuantity: 0,
    }).valid,
    true
  );
  assert.equal(
    validatePortfolioTransactionInput({
      type: 'SELL',
      assetId: 'cr-btc',
      quantity: 1.5,
      price: 95000,
      fees: 0,
      tradeDate: '2026-12-06',
      heldQuantity: 2,
    }).valid,
    true
  );
});
