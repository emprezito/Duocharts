import type { EquityPoint } from '../types';
import { formatMoney } from '../lib/format';

type EquityChartProps = {
  equity: EquityPoint[];
  initialCapital: number;
};

export function EquityChart({ equity, initialCapital }: EquityChartProps) {
  if (equity.length < 2) {
    return <div className="chart-empty">Run a simulation to build the equity curve.</div>;
  }

  const width = 640;
  const height = 120;
  const values = equity.map((point) => point.value);
  const min = Math.min(initialCapital, ...values);
  const max = Math.max(initialCapital, ...values);
  const padding = (max - min) * 0.08 || 1;
  const low = min - padding;
  const high = max + padding;
  const x = (index: number) => (index / (equity.length - 1)) * width;
  const y = (value: number) => height - ((value - low) / (high - low)) * height;
  const points = equity.map((point, index) => `${x(index).toFixed(2)},${y(point.value).toFixed(2)}`).join(' ');
  const baseline = y(initialCapital);
  const last = equity[equity.length - 1].value;
  const positive = last >= initialCapital;

  return (
    <div className="equitychart">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Equity curve">
        <defs>
          <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={positive ? '#149a6e' : '#e15d6f'} stopOpacity="0.22" />
            <stop offset="100%" stopColor={positive ? '#149a6e' : '#e15d6f'} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((share) => (
          <line
            key={share}
            x1="0"
            x2={width}
            y1={height * share}
            y2={height * share}
            stroke="#eff1eb"
            strokeDasharray="3 5"
          />
        ))}
        <line
          x1="0"
          x2={width}
          y1={baseline}
          y2={baseline}
          stroke="#c6cebf"
          strokeDasharray="4 4"
        />
        <polygon
          points={`0,${height} ${points} ${width},${height}`}
          fill="url(#equityFill)"
        />
        <polyline
          fill="none"
          stroke={positive ? '#149a6e' : '#e15d6f'}
          strokeWidth="2.2"
          strokeLinejoin="round"
          strokeLinecap="round"
          points={points}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="equitylabels">
        <span>{formatMoney(low)}</span>
        <span>{formatMoney(initialCapital)} start</span>
        <span>{formatMoney(high)}</span>
      </div>
    </div>
  );
}
