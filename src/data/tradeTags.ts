export const STANDARD_TRADE_TAGS = [
  'Liquidity Sweep',
  'FVG (Fair Value Gap)',
  'MSS (Market Structure Shift)',
  'Order Block',
  'Breakout',
  'Reversal',
  'Trend Continuation',
  'Supply / Demand',
  'Range Expansion',
  'Key Support / Resistance',
  'Asian Range Sweep',
  'London Fix Momentum',
  'NY Silver Bullet'
] as const;

export type StandardTradeTag = typeof STANDARD_TRADE_TAGS[number];
