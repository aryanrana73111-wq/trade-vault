import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import * as Widgets from './TradingViewNewsWidgets';

describe('TradingViewNewsWidgets Configuration and Exports', () => {
  describe('TradingView Ticker Tape Symbols', () => {
    it('matches the exact provider symbols required by the specification', () => {
      const requiredSymbols = [
        'FOREXCOM:SPXUSD',
        'FOREXCOM:NSXUSD',
        'FOREXCOM:DJI',
        'FX:EURUSD',
        'BITSTAMP:BTCUSD',
        'BITSTAMP:ETHUSD',
        'CMCMARKETS:GOLD',
      ];

      assert.equal(Widgets.TICKER_TAPE_SYMBOLS, requiredSymbols.join(','));

      const parsedSymbols = Widgets.TICKER_TAPE_SYMBOLS.split(',');
      assert.equal(parsedSymbols.length, 7);
      for (const sym of requiredSymbols) {
        assert.ok(parsedSymbols.includes(sym));
      }
    });
  });

  describe('Retained Widget Component Exports', () => {
    it('exports TradingViewTickerTape, TradingViewEconomicMap, TradingViewNewsFeed, and useResolvedTheme', () => {
      assert.equal(typeof Widgets.TradingViewTickerTape, 'function');
      assert.equal(typeof Widgets.TradingViewEconomicMap, 'function');
      assert.equal(typeof Widgets.TradingViewNewsFeed, 'function');
      assert.equal(typeof Widgets.useResolvedTheme, 'function');
    });

    it('does not export removed S&P 500 Stock Heatmap or Forex Exchange Cross Rates widgets', () => {
      assert.equal('TradingViewForexTable' in Widgets, false);
      assert.equal('TradingViewStockHeatmap' in Widgets, false);
    });
  });
});
