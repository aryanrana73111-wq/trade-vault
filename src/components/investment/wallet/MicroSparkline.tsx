import React from 'react';
import { HistoricalBar } from '@/types/investment';

interface MicroSparklineProps {
  bars?: HistoricalBar[];
  positiveHint?: boolean | null;
  width?: number;
  height?: number;
}

export const MicroSparkline: React.FC<MicroSparklineProps> = ({
  bars = [],
  positiveHint = null,
  width = 68,
  height = 24,
}) => {
  const recent = bars.slice(-16).filter((b) => Number.isFinite(b.close) && b.close > 0);
  if (recent.length < 2) {
    return (
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        aria-hidden="true"
        className="opacity-35 shrink-0"
      >
        <line
          x1={2}
          y1={height / 2}
          x2={width - 2}
          y2={height / 2}
          stroke="currentColor"
          strokeWidth={1.2}
          strokeDasharray="2 3"
        />
      </svg>
    );
  }

  const closes = recent.map((b) => b.close);
  const min = Math.min(...closes);
  const max = Math.max(...closes);
  const span = max - min || 1;
  const padY = 3;
  const usableH = height - padY * 2;
  const stepX = (width - 4) / (closes.length - 1);

  const pts = closes.map((val, idx) => {
    const x = 2 + idx * stepX;
    const y = padY + (1 - (val - min) / span) * usableH;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const isUp =
    positiveHint !== null && positiveHint !== undefined
      ? positiveHint
      : closes[closes.length - 1] >= closes[0];
  const strokeColor = isUp ? '#10b981' : '#f43f5e';

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <polyline
        fill="none"
        stroke={strokeColor}
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
    </svg>
  );
};
