import React, { useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ColumnDef,
  SortingState,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
} from '@tanstack/react-table';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';

export const MotionReveal: React.FC<{
  children: React.ReactNode;
  delay?: number;
  className?: string;
}> = ({ children, delay = 0, className = '' }) => {
  const reduced = useReducedMotion();
  if (reduced) {
    return <div className={className}>{children}</div>;
  }
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay, ease: [0.16, 1, 0.3, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

export const SectionHeader: React.FC<{
  number?: string;
  title: string;
  subtitle?: string;
  badge?: string;
  rightSlot?: React.ReactNode;
}> = ({ number, title, subtitle, badge, rightSlot }) => (
  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3.5 border-b border-[var(--inv-border)]">
    <div className="space-y-1 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        {number && (
          <span className="font-mono text-[11px] font-bold tracking-widest text-[var(--inv-primary)] border border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] px-2 py-0.5 rounded-md">
            {number}
          </span>
        )}
        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-[var(--inv-text)] truncate">
          {title}
        </h2>
        {badge && (
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-md border border-[var(--inv-violet-border)] bg-[var(--inv-violet-soft)] text-[var(--inv-violet)]">
            {badge}
          </span>
        )}
      </div>
      {subtitle && <p className="text-xs sm:text-sm text-[var(--inv-text-secondary)] leading-relaxed">{subtitle}</p>}
    </div>
    {rightSlot && <div className="flex flex-wrap items-center gap-2 shrink-0">{rightSlot}</div>}
  </div>
);

export const MetricCard: React.FC<{
  label: string;
  value: string;
  sublabel?: string;
  changePct?: number | null;
  changeLabel?: string;
  badge?: string;
  onClick?: () => void;
}> = ({ label, value, sublabel, changePct, changeLabel, badge, onClick }) => {
  const isUp = changePct !== null && changePct !== undefined && changePct > 0;
  const isDown = changePct !== null && changePct !== undefined && changePct < 0;

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`financial-card p-4 flex flex-col justify-between gap-2 ${
        onClick ? 'cursor-pointer hover:bg-[var(--inv-hover)]' : ''
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--inv-text-secondary)] truncate">
          {label}
        </span>
        {badge && (
          <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--inv-primary)] border border-[var(--inv-primary-border)] bg-[var(--inv-primary-soft)] px-1.5 py-0.5 rounded shrink-0">
            {badge}
          </span>
        )}
      </div>

      <div className="flex items-baseline justify-between gap-2 min-w-0">
        <div className="metric-value text-lg sm:text-xl font-bold text-[var(--inv-text)] tracking-tight truncate">
          {value}
        </div>
        {changePct !== null && changePct !== undefined && (
          <span
            className={`inline-flex items-center gap-0.5 font-mono text-xs font-bold tabular-nums shrink-0 ${
              isUp
                ? 'text-[var(--inv-gain)]'
                : isDown
                  ? 'text-[var(--inv-loss)]'
                  : 'text-[var(--inv-text-muted)]'
            }`}
          >
            {isUp ? (
              <ArrowUpRight className="w-3.5 h-3.5" />
            ) : isDown ? (
              <ArrowDownRight className="w-3.5 h-3.5" />
            ) : null}
            {isUp ? '+' : ''}
            {changePct.toFixed(2)}%
            {changeLabel ? (
              <span className="text-[10px] text-[var(--inv-text-muted)] ml-0.5">{changeLabel}</span>
            ) : null}
          </span>
        )}
      </div>

      {sublabel && <div className="text-[11px] font-mono text-[var(--inv-text-muted)] truncate">{sublabel}</div>}
    </div>
  );
};

export const DataDisclosureBar: React.FC<{
  source: string;
  reportingDate?: string;
  currency?: string;
  calculationMethod?: string;
  limitations?: string;
}> = ({ source, reportingDate, currency, calculationMethod, limitations }) => (
  <div className="rounded-xl border border-[var(--inv-border)] bg-[var(--inv-elevated)] px-3.5 py-2.5 text-[11px] font-mono text-[var(--inv-text-secondary)] flex flex-wrap items-center gap-x-4 gap-y-1">
    <span className="inline-flex items-center gap-1.5 text-[var(--inv-text)] font-semibold">
      <Info className="w-3.5 h-3.5 text-[var(--inv-primary)] shrink-0" />
      Source: {source}
    </span>
    {reportingDate && <span>As of: {reportingDate}</span>}
    {currency && <span>Currency: {currency}</span>}
    {calculationMethod && <span>Method: {calculationMethod}</span>}
    {limitations && <span className="text-[var(--inv-text-muted)]">{limitations}</span>}
  </div>
);

export const UnavailableFeedPanel: React.FC<{
  title: string;
  sourceName: string;
  reason: string;
  actionSlot?: React.ReactNode;
}> = ({ title, sourceName, reason, actionSlot }) => (
  <div className="rounded-xl border border-[var(--inv-amber-border)] bg-[var(--inv-panel)] p-4 sm:p-5 space-y-2.5 shadow-xs">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <AlertCircle className="w-4 h-4 text-[var(--inv-amber)] shrink-0" />
        <span className="text-sm font-bold text-[var(--inv-text)]">{title}</span>
      </div>
      <span className="font-mono text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border border-[var(--inv-amber-border)] bg-[var(--inv-amber-soft)] text-[var(--inv-amber)]">
        DATA UNAVAILABLE
      </span>
    </div>
    <p className="text-xs text-[var(--inv-text-secondary)] leading-relaxed">{reason}</p>
    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] font-mono text-[var(--inv-text-muted)]">
      <span>Expected Feed: {sourceName}</span>
      {actionSlot}
    </div>
  </div>
);

interface SortableDataTableProps<T extends object> {
  data: T[];
  columns: ColumnDef<T, any>[];
  initialSorting?: SortingState;
  onRowClick?: (row: T) => void;
  emptyMessage?: string;
  centerHeaders?: boolean;
  pageSize?: number;
}

export function SortableDataTable<T extends object>({
  data,
  columns,
  initialSorting = [],
  onRowClick,
  emptyMessage = 'No records match the active criteria.',
  centerHeaders = true,
  pageSize = 25,
}: SortableDataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [page, setPage] = useState(0);

  const table = useReactTable({
    data,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  const allRows = table.getRowModel().rows;
  const totalPages = Math.max(1, Math.ceil(allRows.length / pageSize));
  const safePage = Math.min(page, totalPages - 1);
  const visibleRows = useMemo(
    () => allRows.slice(safePage * pageSize, (safePage + 1) * pageSize),
    [allRows, safePage, pageSize]
  );

  if (data.length === 0) {
    return (
      <div className="rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)] p-8 text-center text-xs text-[var(--inv-text-muted)]">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--inv-border)] bg-[var(--inv-panel)] overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-[var(--inv-border)] bg-[var(--inv-elevated)]">
                {hg.headers.map((header, idx) => {
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  const isFirst = idx === 0;
                  return (
                    <th
                      key={header.id}
                      onClick={canSort ? header.column.getToggleSortingHandler() : undefined}
                      className={`py-3 px-3.5 font-semibold uppercase tracking-wider text-[10px] text-[var(--inv-text-secondary)] align-middle whitespace-nowrap select-none ${
                        isFirst && !centerHeaders ? 'text-left' : 'text-center'
                      } ${canSort ? 'cursor-pointer hover:text-[var(--inv-text)] transition-colors' : ''}`}
                    >
                      <span className="inline-flex items-center gap-1 justify-center">
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {canSort &&
                          (sorted === 'asc' ? (
                            <ChevronUp className="w-3 h-3 text-[var(--inv-primary)]" />
                          ) : sorted === 'desc' ? (
                            <ChevronDown className="w-3 h-3 text-[var(--inv-primary)]" />
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-45" />
                          ))}
                      </span>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {visibleRows.map((row) => (
              <tr
                key={row.id}
                onClick={onRowClick ? () => onRowClick(row.original) : undefined}
                className={`border-b border-[var(--inv-border-subtle)] last:border-b-0 bg-[var(--inv-panel)] transition-colors ${
                  onRowClick ? 'cursor-pointer hover:bg-[var(--inv-hover)]' : 'hover:bg-[var(--inv-hover)]'
                }`}
              >
                {row.getVisibleCells().map((cell, idx) => {
                  const isFirst = idx === 0;
                  return (
                    <td
                      key={cell.id}
                      className={`py-3 px-3.5 align-middle whitespace-nowrap text-[var(--inv-text)] ${
                        isFirst && !centerHeaders ? 'text-left' : 'text-center'
                      }`}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="px-4 py-2.5 border-t border-[var(--inv-border)] bg-[var(--inv-elevated)] flex items-center justify-between text-[11px] font-mono text-[var(--inv-text-secondary)]">
          <span>
            Rows {safePage * pageSize + 1}–{Math.min((safePage + 1) * pageSize, allRows.length)} of{' '}
            {allRows.length}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-panel)] text-[var(--inv-text)] disabled:opacity-40 cursor-pointer hover:border-[var(--inv-primary-border)]"
            >
              Prev
            </button>
            <span>
              {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="px-2.5 py-1 rounded-lg border border-[var(--inv-border)] bg-[var(--inv-panel)] text-[var(--inv-text)] disabled:opacity-40 cursor-pointer hover:border-[var(--inv-primary-border)]"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const FINTECH_SERIES_PALETTE = [
  { stroke: '#3B82F6', dash: undefined },
  { stroke: '#10B981', dash: undefined },
  { stroke: '#8B5CF6', dash: '5 4' },
  { stroke: '#F59E0B', dash: undefined },
  { stroke: '#EC4899', dash: '3 3' },
];

export const MonochromeAreaChart: React.FC<{
  data: Record<string, any>[];
  xKey: string;
  series: { key: string; label: string }[];
  height?: number;
  valueFormatter?: (v: number) => string;
}> = ({ data, xKey, series, height = 260, valueFormatter }) => (
  <div style={{ width: '100%', height }}>
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
        <defs>
          <linearGradient id="finAreaPrimary" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#3B82F6" stopOpacity={0.28} />
            <stop offset="95%" stopColor="#3B82F6" stopOpacity={0.01} />
          </linearGradient>
          <linearGradient id="finAreaSecondary" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
            <stop offset="95%" stopColor="#10B981" stopOpacity={0.0} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey={xKey}
          stroke="var(--chart-axis)"
          tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
          tickLine={false}
          axisLine={{ stroke: 'var(--inv-border)' }}
        />
        <YAxis
          stroke="var(--chart-axis)"
          tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
          tickLine={false}
          axisLine={false}
          width={64}
          tickFormatter={(v) => (valueFormatter ? valueFormatter(Number(v)) : String(v))}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--chart-tooltip-bg)',
            borderColor: 'var(--chart-tooltip-border)',
            borderRadius: '10px',
            fontSize: '11px',
            fontFamily: 'IBM Plex Mono, monospace',
            color: 'var(--chart-tooltip-text)',
          }}
          formatter={(val: any, name: any) => [
            valueFormatter ? valueFormatter(Number(val)) : String(val),
            name,
          ]}
        />
        {series.map((s, idx) => {
          const style = FINTECH_SERIES_PALETTE[idx % FINTECH_SERIES_PALETTE.length];
          return (
            <Area
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={style.stroke}
              strokeWidth={idx === 0 ? 2.2 : 1.7}
              strokeDasharray={style.dash}
              fill={idx === 0 ? 'url(#finAreaPrimary)' : 'url(#finAreaSecondary)'}
              dot={false}
              activeDot={{ r: 4, fill: style.stroke, stroke: '#FFFFFF', strokeWidth: 1.5 }}
            />
          );
        })}
      </AreaChart>
    </ResponsiveContainer>
  </div>
);

export const MonochromeMultiLineChart: React.FC<{
  data: Record<string, any>[];
  xKey: string;
  series: { key: string; label: string }[];
  height?: number;
  valueFormatter?: (v: number) => string;
}> = ({ data, xKey, series, height = 280, valueFormatter }) => (
  <div style={{ width: '100%', height }}>
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey={xKey}
          stroke="var(--chart-axis)"
          tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
          tickLine={false}
          axisLine={{ stroke: 'var(--inv-border)' }}
        />
        <YAxis
          stroke="var(--chart-axis)"
          tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
          tickLine={false}
          axisLine={false}
          width={64}
          tickFormatter={(v) => (valueFormatter ? valueFormatter(Number(v)) : String(v))}
        />
        <Tooltip
          contentStyle={{
            backgroundColor: 'var(--chart-tooltip-bg)',
            borderColor: 'var(--chart-tooltip-border)',
            borderRadius: '10px',
            fontSize: '11px',
            fontFamily: 'IBM Plex Mono, monospace',
            color: 'var(--chart-tooltip-text)',
          }}
          formatter={(val: any, name: any) => [
            valueFormatter ? valueFormatter(Number(val)) : String(val),
            name,
          ]}
        />
        {series.map((s, idx) => {
          const style = FINTECH_SERIES_PALETTE[idx % FINTECH_SERIES_PALETTE.length];
          return (
            <Line
              key={s.key}
              type="monotone"
              dataKey={s.key}
              name={s.label}
              stroke={style.stroke}
              strokeWidth={idx === 0 ? 2.2 : 1.8}
              strokeDasharray={style.dash}
              dot={false}
              connectNulls
            />
          );
        })}
      </LineChart>
    </ResponsiveContainer>
  </div>
);

export const MonochromeBarChart: React.FC<{
  data: Record<string, any>[];
  xKey: string;
  bars: { key: string; label: string }[];
  height?: number;
  valueFormatter?: (v: number) => string;
}> = ({ data, xKey, bars, height = 240, valueFormatter }) => (
  <div style={{ width: '100%', height }}>
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey={xKey}
          stroke="var(--chart-axis)"
          tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
          tickLine={false}
          axisLine={{ stroke: 'var(--inv-border)' }}
        />
        <YAxis
          stroke="var(--chart-axis)"
          tick={{ fill: 'var(--chart-axis)', fontSize: 10, fontFamily: 'IBM Plex Mono, monospace' }}
          tickLine={false}
          axisLine={false}
          width={60}
          tickFormatter={(v) => (valueFormatter ? valueFormatter(Number(v)) : String(v))}
        />
        <Tooltip
          cursor={{ fill: 'rgba(79, 140, 255, 0.08)' }}
          contentStyle={{
            backgroundColor: 'var(--chart-tooltip-bg)',
            borderColor: 'var(--chart-tooltip-border)',
            borderRadius: '10px',
            fontSize: '11px',
            fontFamily: 'IBM Plex Mono, monospace',
            color: 'var(--chart-tooltip-text)',
          }}
          formatter={(val: any, name: any) => [
            valueFormatter ? valueFormatter(Number(val)) : String(val),
            name,
          ]}
        />
        {bars.map((b, idx) => (
          <Bar
            key={b.key}
            dataKey={b.key}
            name={b.label}
            fill={idx === 0 ? '#3B82F6' : idx === 1 ? '#10B981' : '#8B5CF6'}
            radius={[4, 4, 0, 0]}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  </div>
);
