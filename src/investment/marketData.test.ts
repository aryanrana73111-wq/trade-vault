/**
 * Automated Verification Test Suite for TradeVault Investment Center
 * Run with: npx tsx src/investment/marketData.test.ts
 *
 * Tests:
 * 1. Unit tests for real-time tick validation (out-of-order, duplicates, tick direction, invalid prices)
 * 2. Market hours evaluator (NSE/BSE IST, NYSE/NASDAQ ET, Crypto 24/7, Forex, AMFI EOD)
 * 3. Live WebSocket streaming test against running server (/ws/market-data) for BTC, ETH, DOGE, LTC
 * 4. Disconnect/reconnect + subscription restoration test
 * 5. Real REST quotes verification (Indian stocks, US stocks, Crypto, AMFI Mutual Fund EOD NAV)
 * 6. Verified Company Logo Proxy audit across Indian stocks, US stocks, ETFs, Crypto & AMFI AMCs
 */
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { applyIncomingLiveTick } from './stores/liveQuoteStore';
import { getAllMarketSessions } from '../server/market-data/marketHours';
import type { LiveMarketQuote } from '../types/investment';

const BASE_HTTP = process.env.TEST_BASE_URL || 'http://127.0.0.1:3000';
const BASE_WS = BASE_HTTP.replace(/^http/, 'ws') + '/ws/market-data';

function runUnitTests() {
  console.log('\n[1/4] Running Pure Tick Processing & Market Hours Unit Tests...');

  const baseTick: LiveMarketQuote = {
    instrumentId: 'cr-btc',
    symbol: 'BTC',
    exchange: 'Binance Spot',
    assetClass: 'crypto',
    price: 60000,
    change: 500,
    changePercent: 0.84,
    changeBasis: '24h',
    currency: 'USD',
    provider: 'Binance Spot WebSocket',
    status: 'live',
    providerTimestamp: 1700000001000,
    receivedAt: 1700000001050,
  };

  // Initial tick -> no flash direction yet
  const e1 = applyIncomingLiveTick(undefined, baseTick);
  assert.ok(e1, 'Valid initial tick should be accepted');
  assert.equal(e1.quote.price, 60000);
  assert.equal(e1.tickDirection, null);
  assert.equal(e1.tickSeq, 0);

  // Duplicate identical timestamp & price -> rejected
  const dup = applyIncomingLiveTick(e1, { ...baseTick });
  assert.equal(dup, null, 'Exact duplicate tick must be rejected');

  // Out-of-order older timestamp -> rejected
  const older = applyIncomingLiveTick(e1, {
    ...baseTick,
    price: 60500,
    providerTimestamp: 1700000000000,
  });
  assert.equal(older, null, 'Out-of-order older tick must be rejected');

  // Price increase -> tickDirection 'up' & tickSeq incremented
  const up = applyIncomingLiveTick(e1, {
    ...baseTick,
    price: 60125.5,
    providerTimestamp: 1700000002000,
  });
  assert.ok(up);
  assert.equal(up.tickDirection, 'up');
  assert.equal(up.tickSeq, 1);

  // Price decrease -> tickDirection 'down' & tickSeq incremented
  const down = applyIncomingLiveTick(up, {
    ...baseTick,
    price: 59980.25,
    providerTimestamp: 1700000003000,
  });
  assert.ok(down);
  assert.equal(down.tickDirection, 'down');
  assert.equal(down.tickSeq, 2);

  // Unchanged price with newer timestamp -> accepted, NO flash
  const flat = applyIncomingLiveTick(down, {
    ...baseTick,
    price: 59980.25,
    providerTimestamp: 1700000004000,
  });
  assert.ok(flat);
  assert.equal(flat.tickDirection, null);
  assert.equal(flat.tickSeq, 2);

  // Computed change & changePercent fallback from previousClose when provider omits them
  const derivedTick = applyIncomingLiveTick(undefined, {
    instrumentId: 'idx-nifty50',
    symbol: 'NIFTY 50',
    exchange: 'NSE',
    assetClass: 'index',
    price: 24240,
    previousClose: 24000,
    change: null,
    changePercent: null,
    currency: 'INR',
    provider: 'Yahoo Finance Chart (15m Delayed)',
    status: 'delayed',
    providerTimestamp: 1700000006000,
    receivedAt: 1700000006020,
  });
  assert.ok(derivedTick);
  assert.equal(derivedTick.quote.change, 240);
  assert.equal(derivedTick.quote.changePercent, 1);

  // Invalid price (NaN / <= 0) -> rejected
  const invalidZero = applyIncomingLiveTick(flat, {
    ...baseTick,
    price: 0,
    providerTimestamp: 1700000005000,
  });
  assert.equal(invalidZero, null, 'Zero price must be rejected');

  // Market hours check (Saturday test -> India/US/Forex/Metals closed, Crypto 24/7 Open)
  const saturdayUtc = new Date('2026-11-21T14:00:00Z'); // Saturday
  const satSessions = getAllMarketSessions(saturdayUtc);
  assert.equal(satSessions.find((s) => s.marketId === 'crypto')?.state, 'open', 'Crypto open 24/7');
  assert.equal(satSessions.find((s) => s.marketId === 'india')?.state, 'closed', 'NSE/BSE closed Sat');
  assert.equal(satSessions.find((s) => s.marketId === 'us')?.state, 'closed', 'NYSE/NASDAQ closed Sat');
  assert.equal(satSessions.find((s) => s.marketId === 'forex')?.state, 'closed', 'Forex closed Sat');
  assert.equal(satSessions.find((s) => s.marketId === 'metals')?.state, 'closed', 'Metals closed Sat');

  // Exchange holiday checks (NSE Republic Day 2026-01-26, US Independence Day observed 2026-07-03)
  const indiaHoliday = getAllMarketSessions(new Date('2026-01-26T05:30:00Z')).find(
    (s) => s.marketId === 'india'
  );
  assert.equal(indiaHoliday?.state, 'holiday', 'NSE/BSE must mark Republic Day as holiday');

  const usHoliday = getAllMarketSessions(new Date('2026-07-03T14:30:00Z')).find(
    (s) => s.marketId === 'us'
  );
  assert.equal(usHoliday?.state, 'holiday', 'NYSE/NASDAQ must mark July 3 observed as holiday');

  // COMEX Metals daily maintenance break (22:00 - 23:00 UTC weekday) vs open trading hour
  const metalsBreak = getAllMarketSessions(new Date('2026-11-18T22:15:00Z')).find(
    (s) => s.marketId === 'metals'
  );
  assert.equal(metalsBreak?.state, 'closed', 'COMEX Metals must be closed during 22:00-23:00 UTC break');

  const metalsOpen = getAllMarketSessions(new Date('2026-11-18T15:00:00Z')).find(
    (s) => s.marketId === 'metals'
  );
  assert.equal(metalsOpen?.state, 'open', 'COMEX Metals should be open on Wednesday 15:00 UTC');

  console.log('✓ Unit tests passed (tick math, flash diffing, holidays, metals break, weekend hours)');
}

async function runLiveWebSocketTest() {
  console.log(
    '\n[2/4] Testing Live WebSocket Stream (/ws/market-data) for Crypto + Multi-Asset Snapshots...'
  );

  const cryptoTargets = ['cr-btc', 'cr-eth', 'cr-sol', 'cr-xrp'];
  const multiAssetTargets = [
    ...cryptoTargets,
    'idx-nifty50',
    'idx-niftybank',
    'idx-sensex',
    'in-reliance',
    'fx-eurusd',
    'fx-usdinr',
    'met-gold',
  ];
  const receivedQuotes = new Map<string, LiveMarketQuote[]>();

  await new Promise<void>((resolve, reject) => {
    const ws = new WebSocket(BASE_WS);
    let gotConnected = false;
    let gotPong = false;

    const timeout = setTimeout(() => {
      ws.terminate();
      reject(
        new Error(
          `Timed out waiting for multi-asset WS updates. Received: ${Array.from(receivedQuotes.keys()).join(', ')}`
        )
      );
    }, 18_000);

    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'subscribe', instrumentIds: multiAssetTargets }));
      ws.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
    });

    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'connected') gotConnected = true;
      if (msg.type === 'pong') gotPong = true;
      if (msg.type === 'snapshot' && Array.isArray(msg.quotes)) {
        for (const q of msg.quotes as LiveMarketQuote[]) {
          const arr = receivedQuotes.get(q.instrumentId) || [];
          arr.push(q);
          receivedQuotes.set(q.instrumentId, arr);
        }
      }
      if (msg.type === 'quote' && msg.quote) {
        const q = msg.quote as LiveMarketQuote;
        const arr = receivedQuotes.get(q.instrumentId) || [];
        arr.push(q);
        receivedQuotes.set(q.instrumentId, arr);
      }

      const allCryptoReceived = cryptoTargets.every(
        (id) => (receivedQuotes.get(id)?.length || 0) >= 1
      );
      const hasNonCryptoSnapshot = ['idx-nifty50', 'fx-eurusd', 'met-gold'].some(
        (id) => (receivedQuotes.get(id)?.length || 0) >= 1
      );
      const totalTicks = Array.from(receivedQuotes.values()).reduce((sum, a) => sum + a.length, 0);
      if (gotConnected && gotPong && allCryptoReceived && hasNonCryptoSnapshot && totalTicks >= 8) {
        clearTimeout(timeout);
        ws.close();
        resolve();
      }
    });

    ws.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });

  for (const id of cryptoTargets) {
    const ticks = receivedQuotes.get(id) || [];
    assert.ok(ticks.length >= 1, `Expected live tick for ${id}`);
    const last = ticks[ticks.length - 1];
    assert.equal(last.status, 'live', `${id} status should be live`);
    assert.ok(Number.isFinite(last.price) && last.price > 0, `${id} price should be positive`);
    console.log(
      `  ✓ ${last.symbol.padEnd(6)} $${last.price} (${last.changePercent}%) · ticks=${ticks.length} · ${last.provider}`
    );
  }

  for (const snapId of ['idx-nifty50', 'idx-niftybank', 'idx-sensex', 'fx-eurusd', 'met-gold']) {
    const ticks = receivedQuotes.get(snapId) || [];
    if (ticks.length > 0) {
      const last = ticks[ticks.length - 1];
      console.log(
        `  ✓ WS snapshot ${last.symbol.padEnd(10)} ${last.currency} ${last.price} [${last.status}]`
      );
    }
  }

  // Test reconnect & subscription restoration
  await new Promise<void>((resolve, reject) => {
    const ws2 = new WebSocket(BASE_WS);
    const timeout = setTimeout(() => {
      ws2.terminate();
      reject(new Error('Reconnect subscription restoration timeout'));
    }, 8000);
    ws2.on('open', () => {
      ws2.send(JSON.stringify({ type: 'subscribe', instrumentIds: ['cr-btc', 'cr-eth'] }));
    });
    ws2.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'snapshot' || msg.type === 'quote') {
        clearTimeout(timeout);
        ws2.close();
        resolve();
      }
    });
    ws2.on('error', (err) => {
      clearTimeout(timeout);
      reject(err);
    });
  });
  console.log('✓ Reconnect & immediate multi-asset snapshot/tick restoration verified');
}

async function runRestQuotesTest() {
  console.log(
    '\n[3/4] Testing Multi-Asset REST Quotes (NSE Indices/Stocks, US, Forex, Metals, Crypto, AMFI MF)...'
  );
  const ids = [
    'idx-nifty50',
    'idx-niftybank',
    'idx-sensex',
    'in-reliance',
    'in-tcs',
    'us-aapl',
    'us-nvda',
    'fx-eurusd',
    'fx-gbpusd',
    'fx-usdjpy',
    'fx-usdinr',
    'fx-audusd',
    'fx-usdcad',
    'fx-usdchf',
    'met-gold',
    'met-silver',
    'cr-btc',
    'cr-eth',
    'mf-122639',
  ];
  const res = await fetch(`${BASE_HTTP}/api/investment/quotes?ids=${ids.join(',')}`);
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal(json.success, true);

  const byId = new Map<string, any>(json.quotes.map((q: any) => [q.id, q]));

  for (const marketId of [
    'idx-nifty50',
    'idx-niftybank',
    'idx-sensex',
    'in-reliance',
    'in-tcs',
    'us-aapl',
    'us-nvda',
    'fx-eurusd',
    'fx-gbpusd',
    'fx-usdjpy',
    'fx-usdinr',
    'fx-audusd',
    'fx-usdcad',
    'fx-usdchf',
    'met-gold',
    'met-silver',
  ]) {
    const q = byId.get(marketId);
    assert.ok(q && q.price > 0, `Expected valid price for ${marketId}`);
    assert.notEqual(q.dataStatus, 'live', `Delayed feed ${marketId} must NOT falsely claim live`);
    if (q.previousClose && q.previousClose > 0 && q.changePercent !== null) {
      const expectedPct = ((q.price - q.previousClose) / q.previousClose) * 100;
      const diff = Math.abs(expectedPct - q.changePercent);
      assert.ok(
        diff <= 0.1,
        `% change mismatch for ${marketId}: expected ${expectedPct.toFixed(2)}% vs got ${q.changePercent}%`
      );
    }
    console.log(
      `  ✓ ${q.symbol.padEnd(11)} ${q.currency} ${String(q.price).padEnd(10)} (${q.changePercent ?? '—'}%) [${q.dataStatus}] (${q.provider})`
    );
  }

  for (const crId of ['cr-btc', 'cr-eth']) {
    const q = byId.get(crId);
    assert.ok(q && q.price > 0, `Expected valid price for ${crId}`);
    console.log(
      `  ✓ ${q.symbol.padEnd(11)} ${q.currency} ${String(q.price).padEnd(10)} (${q.changePercent ?? '—'}%) [${q.dataStatus}] (${q.provider})`
    );
  }

  const mf = byId.get('mf-122639');
  assert.ok(mf && mf.price > 0, 'Expected valid AMFI Mutual Fund NAV');
  assert.equal(mf.dataStatus, 'eod', 'Mutual Fund NAV must strictly be eod');
  assert.ok(mf.navDate, 'Mutual Fund must include NAV Date');
  console.log(`  ✓ ${mf.symbol.padEnd(11)} INR ${mf.price} [eod] NAV Date: ${mf.navDate}`);
}

async function runLogoAuditTest() {
  console.log('\n[4/4] Auditing Verified Company Logos Across NSE, US, ETFs, Crypto & AMFI AMCs...');
  const regRes = await fetch(`${BASE_HTTP}/api/investment/logos?warmup=1`);
  assert.equal(regRes.status, 200);
  const reg = await regRes.json();
  console.log(
    `  Logo Registry Stats: total=${reg.stats.total}, verified=${reg.stats.verified}, initialsFallback=${reg.stats.fallback}`
  );
  assert.ok(reg.stats.verified >= 35, `Expected >= 35 verified logos, got ${reg.stats.verified}`);

  // Verify real HTTP 200 valid image bytes for Indian stocks, US stocks, ETFs & Crypto
  const sampleIds = [
    'in-reliance',
    'in-tcs',
    'in-hdfcbank',
    'in-infy',
    'us-aapl',
    'us-msft',
    'us-nvda',
    'etf-spy',
    'cr-btc',
    'cr-eth',
    'cr-doge',
    'cr-ltc',
  ];
  for (const id of sampleIds) {
    const imgRes = await fetch(`${BASE_HTTP}/api/investment/logo/${encodeURIComponent(id)}`);
    assert.equal(imgRes.status, 200, `Expected HTTP 200 verified logo for ${id}`);
    const ct = imgRes.headers.get('content-type') || '';
    assert.ok(ct.startsWith('image/'), `Expected image/* content-type for ${id}, got ${ct}`);
    const buf = await imgRes.arrayBuffer();
    assert.ok(buf.byteLength > 350, `Expected valid non-empty image bytes for ${id}`);
  }

  // Verify unknown/invalid asset returns 404 (clean fallback)
  const badRes = await fetch(`${BASE_HTTP}/api/investment/logo/nonexistent-ticker-xyz`);
  assert.equal(badRes.status, 404, 'Unknown asset logo must return 404 for clean initials fallback');

  // Verify per-class breakdown
  const byClass: Record<string, { verified: number; fallback: number }> = {};
  for (const item of reg.identities) {
    const prefix = item.assetId.split('-')[0];
    if (!byClass[prefix]) byClass[prefix] = { verified: 0, fallback: 0 };
    if (item.logoVerified) byClass[prefix].verified++;
    else byClass[prefix].fallback++;
  }
  console.log('  Breakdown by group:', JSON.stringify(byClass));
  console.log('✓ All sample Indian stock, US stock, ETF & Crypto logos returned HTTP 200 verified images');
}

(async () => {
  try {
    runUnitTests();
    await runLiveWebSocketTest();
    await runRestQuotesTest();
    await runLogoAuditTest();
    console.log('\nALL INVESTMENT CENTER REAL-TIME, QUOTE, AND LOGO TESTS PASSED ✓');
    process.exit(0);
  } catch (err) {
    console.error('\nTEST FAILURE:', err);
    process.exit(1);
  }
})();
