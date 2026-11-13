export interface ChecklistItemDef {
  id: string;
  label: string;
  type: 'pre' | 'post';
  description?: string;
}

export const DEFAULT_PRE_TRADE_CHECKLIST: ChecklistItemDef[] = [
  { id: 'pre_htf_bias', label: 'Higher-timeframe bias reviewed', type: 'pre', description: 'Daily / 4H directional market trend confirmed' },
  { id: 'pre_market_struct', label: 'Market structure identified', type: 'pre', description: 'Break of structure, swing high/low validated' },
  { id: 'pre_liquidity', label: 'Liquidity condition checked', type: 'pre', description: 'Liquidity pool, session high/low swept or targeted' },
  { id: 'pre_confirmation', label: 'Entry confirmation present', type: 'pre', description: 'Candlestick confirmation or lower-timeframe shift' },
  { id: 'pre_sl_defined', label: 'Stop-loss defined at technical invalidation', type: 'pre', description: 'Risk anchor placed beyond invalidation level' },
  { id: 'pre_risk_verified', label: 'Risk amount verified (<= account max limit)', type: 'pre', description: 'Calculated lot size matches desired dollar exposure' },
  { id: 'pre_rr_reviewed', label: 'Reward-to-risk minimum reviewed (>= 1.5R)', type: 'pre', description: 'Target price offers favorable mathematical expectancy' },
  { id: 'pre_rules_followed', label: 'Trading rules & plan followed', type: 'pre', description: 'Execution complies with strategy guidelines' }
];

export const DEFAULT_POST_TRADE_CHECKLIST: ChecklistItemDef[] = [
  { id: 'post_entry_quality', label: 'Entry quality rated objectively', type: 'post', description: 'Execution filled at planned price without chasing' },
  { id: 'post_exit_quality', label: 'Exit quality matches trade management plan', type: 'post', description: 'Target or stop hit without premature emotional tampering' },
  { id: 'post_discipline', label: 'Execution discipline preserved throughout trade', type: 'post', description: 'No FOMO, revenge sizing, or stop-loss widening' },
  { id: 'post_mistakes_logged', label: 'Mistakes & behavioral friction logged honestly', type: 'post', description: 'Any hesitation or impulse documented' },
  { id: 'post_lessons_extracted', label: 'Actionable takeaway extracted for tomorrow', type: 'post', description: 'Concrete lesson recorded in trade journal' },
  { id: 'post_screenshot_attached', label: 'Entry and exit charts attached for audit', type: 'post', description: 'Chart setup preserved for retrospective study' }
];
