import { Trade } from '@/types';

/**
 * Escapes a cell for RFC 4180 CSV compliance
 */
function escapeCSV(val: any): string {
  if (val === null || val === undefined) return '';
  const str = String(val);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports journal trade records to standard CSV file
 */
export function exportTradesToCSV(trades: Trade[], filenamePrefix: string = 'tradevault_trades'): void {
  const headers = [
    'Date',
    'Time',
    'Market',
    'Direction',
    'Entry Price',
    'Exit Price',
    'Stop Loss',
    'Take Profit',
    'Position Size',
    'Risk Amount',
    'Realized PnL',
    'Result',
    'R-Multiple',
    'Strategy',
    'Session',
    'Timeframe',
    'Market Condition',
    'Tags',
    'Emotions',
    'Mistake',
    'Lessons Learned',
    'Notes'
  ];

  const rows = trades.map(t => {
    const dateStr = t.date ? new Date(t.date).toISOString().split('T')[0] : '';
    const tagsStr = (t.tags || []).join('; ');
    const emotionsStr = (t.emotions || []).join('; ');

    return [
      escapeCSV(dateStr),
      escapeCSV(t.time || ''),
      escapeCSV(t.market || ''),
      escapeCSV(t.direction || ''),
      escapeCSV(t.entry ?? ''),
      escapeCSV(t.exitPrice ?? ''),
      escapeCSV(t.stopLoss ?? ''),
      escapeCSV(t.takeProfit ?? ''),
      escapeCSV(t.positionSize ?? ''),
      escapeCSV(t.risk ?? ''),
      escapeCSV(t.pnl ?? ''),
      escapeCSV(t.result ?? ''),
      escapeCSV(t.rMultiple ?? ''),
      escapeCSV(t.strategy ?? ''),
      escapeCSV(t.session ?? ''),
      escapeCSV(t.timeframe ?? ''),
      escapeCSV(t.marketCondition ?? ''),
      escapeCSV(tagsStr),
      escapeCSV(emotionsStr),
      escapeCSV(t.mistake ?? ''),
      escapeCSV(t.learning ?? ''),
      escapeCSV(t.notes ?? '')
    ].join(',');
  });

  const csvContent = [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filenamePrefix}_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports complete structured TradeVault JSON backup
 */
export function exportDataToJSON(payload: {
  trades: Trade[];
  strategies?: any[];
  settings?: any;
  version?: string;
}): void {
  const backupObject = {
    app: 'TradeVault',
    schemaVersion: '2.0',
    exportedAt: new Date().toISOString(),
    recordCounts: {
      trades: payload.trades.length,
      strategies: payload.strategies?.length || 0
    },
    ...payload
  };

  const jsonString = JSON.stringify(backupObject, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `tradevault_backup_${new Date().toISOString().split('T')[0]}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Validates and parses imported CSV text into Trade records
 * Detects duplicates against existing trade IDs or timestamp+market signatures
 */
export interface CSVParseResult {
  parsedTrades: Partial<Trade>[];
  duplicatesCount: number;
  invalidRowsCount: number;
  errors: string[];
  trades: Partial<Trade>[];
  totalRows: number;
  validRows: number;
  duplicateRows: number;
}

export function parseCSVToTrades(csvText: string, existingTrades: Trade[] = []): CSVParseResult {
  const lines = csvText.split(/\r\n|\n/).filter(line => line.trim().length > 0);
  if (lines.length < 2) {
    return {
      parsedTrades: [],
      trades: [],
      duplicatesCount: 0,
      invalidRowsCount: 0,
      totalRows: 0,
      validRows: 0,
      duplicateRows: 0,
      errors: ['CSV file is empty or does not contain a header row.']
    };
  }

  // Parse header
  const rawHeaders = splitCSVLine(lines[0]);
  const colIndex = buildHeaderMap(rawHeaders);

  const existingSignatures = new Set<string>();
  existingTrades.forEach(t => {
    const dStr = t.date ? new Date(t.date).toISOString().split('T')[0] : '';
    existingSignatures.add(`${dStr}_${t.market}_${t.entry}_${t.direction}`.toLowerCase());
  });

  const parsedTrades: Partial<Trade>[] = [];
  let duplicatesCount = 0;
  let invalidRowsCount = 0;
  const errors: string[] = [];

  for (let i = 1; i < lines.length; i++) {
    const rawCols = splitCSVLine(lines[i]);
    if (rawCols.length === 0 || (rawCols.length === 1 && !rawCols[0])) continue;

    const rowNum = i + 1;
    const dateVal = getCol(rawCols, colIndex.date);
    const marketVal = getCol(rawCols, colIndex.market);
    const dirVal = (getCol(rawCols, colIndex.direction) || 'BUY').toUpperCase();
    const entryVal = parseFloat(getCol(rawCols, colIndex.entry) || '');

    if (!dateVal || !marketVal || isNaN(entryVal)) {
      invalidRowsCount++;
      errors.push(`Row ${rowNum}: Missing required fields (Date, Market, or Entry Price).`);
      continue;
    }

    const parsedDate = new Date(dateVal).getTime();
    if (isNaN(parsedDate)) {
      invalidRowsCount++;
      errors.push(`Row ${rowNum}: Invalid date format "${dateVal}".`);
      continue;
    }

    const direction: 'BUY' | 'SELL' = dirVal.includes('SELL') || dirVal.includes('SHORT') ? 'SELL' : 'BUY';
    const sig = `${new Date(parsedDate).toISOString().split('T')[0]}_${marketVal}_${entryVal}_${direction}`.toLowerCase();

    if (existingSignatures.has(sig)) {
      duplicatesCount++;
      continue;
    }

    const exitPrice = parseFloat(getCol(rawCols, colIndex.exitPrice) || '');
    const stopLoss = parseFloat(getCol(rawCols, colIndex.stopLoss) || '');
    const takeProfit = parseFloat(getCol(rawCols, colIndex.takeProfit) || '');
    const positionSize = parseFloat(getCol(rawCols, colIndex.positionSize) || '');
    const risk = parseFloat(getCol(rawCols, colIndex.risk) || '');
    const pnl = parseFloat(getCol(rawCols, colIndex.pnl) || '');
    const rMultiple = parseFloat(getCol(rawCols, colIndex.rMultiple) || '');
    
    const rawResult = (getCol(rawCols, colIndex.result) || '').toUpperCase();
    let result: 'WIN' | 'LOSS' | 'BREAK EVEN' | 'PENDING' | undefined = undefined;
    if (rawResult.includes('WIN')) result = 'WIN';
    else if (rawResult.includes('LOSS')) result = 'LOSS';
    else if (rawResult.includes('BREAK') || rawResult.includes('BE')) result = 'BREAK EVEN';
    else if (!isNaN(pnl)) {
      result = pnl > 0 ? 'WIN' : pnl < 0 ? 'LOSS' : 'BREAK EVEN';
    }

    const rawTags = getCol(rawCols, colIndex.tags);
    const tags = rawTags ? rawTags.split(/[;,]/).map(t => t.trim()).filter(Boolean) : [];

    const rawEmotions = getCol(rawCols, colIndex.emotions);
    const emotions = rawEmotions ? rawEmotions.split(/[;,]/).map(e => e.trim()).filter(Boolean) : [];

    const tradeRecord: Partial<Trade> = {
      date: parsedDate,
      time: getCol(rawCols, colIndex.time) || undefined,
      market: marketVal,
      direction,
      entry: entryVal,
      exitPrice: isNaN(exitPrice) ? undefined : exitPrice,
      stopLoss: isNaN(stopLoss) ? undefined : stopLoss,
      takeProfit: isNaN(takeProfit) ? undefined : takeProfit,
      positionSize: isNaN(positionSize) ? undefined : positionSize,
      risk: isNaN(risk) ? undefined : risk,
      pnl: isNaN(pnl) ? undefined : pnl,
      result,
      rMultiple: isNaN(rMultiple) ? undefined : rMultiple,
      strategy: getCol(rawCols, colIndex.strategy) || undefined,
      session: getCol(rawCols, colIndex.session) || undefined,
      timeframe: getCol(rawCols, colIndex.timeframe) || undefined,
      marketCondition: getCol(rawCols, colIndex.marketCondition) || undefined,
      tags: tags.length > 0 ? tags : undefined,
      emotions: emotions.length > 0 ? emotions : undefined,
      mistake: getCol(rawCols, colIndex.mistake) || undefined,
      learning: getCol(rawCols, colIndex.learning) || undefined,
      notes: getCol(rawCols, colIndex.notes) || undefined,
      tradeSource: 'manual'
    };

    existingSignatures.add(sig);
    parsedTrades.push(tradeRecord);
  }

  return {
    parsedTrades,
    trades: parsedTrades,
    duplicatesCount,
    duplicateRows: duplicatesCount,
    invalidRowsCount,
    validRows: parsedTrades.length,
    totalRows: lines.length - 1,
    errors
  };
}

function splitCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  result.push(current.trim());
  return result;
}

function buildHeaderMap(headers: string[]): Record<string, number> {
  const norm = headers.map(h => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const find = (aliases: string[]) => norm.findIndex(h => aliases.some(a => h.includes(a)));

  return {
    date: find(['date', 'timestamp']),
    time: find(['time', 'hour']),
    market: find(['market', 'symbol', 'pair', 'ticker', 'instrument']),
    direction: find(['direction', 'type', 'side', 'buysell']),
    entry: find(['entryprice', 'entry', 'openprice', 'price']),
    exitPrice: find(['exitprice', 'exit', 'closeprice']),
    stopLoss: find(['stoploss', 'sl']),
    takeProfit: find(['takeprofit', 'tp', 'target']),
    positionSize: find(['positionsize', 'size', 'lots', 'volume', 'quantity']),
    risk: find(['riskamount', 'risk', 'initialrisk']),
    pnl: find(['realizedpnl', 'pnl', 'profit', 'netpnl']),
    result: find(['result', 'outcome', 'status']),
    rMultiple: find(['rmultiple', 'rmult', 'r']),
    strategy: find(['strategy', 'system', 'playbook']),
    session: find(['session']),
    timeframe: find(['timeframe', 'tf']),
    marketCondition: find(['marketcondition', 'condition']),
    tags: find(['tags', 'tag', 'setuptype', 'pattern']),
    emotions: find(['emotions', 'emotion', 'psychology']),
    mistake: find(['mistake', 'error']),
    learning: find(['learning', 'lesson', 'takeaway']),
    notes: find(['notes', 'comment', 'description'])
  };
}

function getCol(cols: string[], idx: number): string {
  if (idx === -1 || idx >= cols.length) return '';
  return cols[idx].replace(/^"|"$/g, '').trim();
}
