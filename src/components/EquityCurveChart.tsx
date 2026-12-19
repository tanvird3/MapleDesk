import { useMemo, useState } from 'react';
import type { EquityPoint } from '../shared/types';
import { fmtCad, fmtPct } from '../lib/format';

interface EquityCurveChartProps {
  points: EquityPoint[];
  initialCapital: number;
}

export function EquityCurveChart({ points, initialCapital }: EquityCurveChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const width = 920;
  const height = 270;
  const padL = 68;
  const padR = 20;
  const padT = 18;
  const padB = 34;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const bounds = useMemo(() => {
    let minV = initialCapital;
    let maxV = initialCapital;
    for (const p of points) {
      minV = Math.min(minV, p.equity, p.benchmark);
      maxV = Math.max(maxV, p.equity, p.benchmark);
    }
    const span = Math.max(100, maxV - minV);
    return { minV: minV - span * 0.1, maxV: maxV + span * 0.1 };
  }, [points, initialCapital]);

  const xOf = (i: number) =>
    points.length <= 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;

  const yOf = (v: number) => {
    const r = (v - bounds.minV) / Math.max(1, bounds.maxV - bounds.minV);
    return padT + (1 - r) * plotH;
  };

  const eqPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.equity).toFixed(1)}`)
    .join(' ');
  const benchPath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i).toFixed(1)} ${yOf(p.benchmark).toFixed(1)}`)
    .join(' ');
  const areaPath =
    points.length > 1
      ? `${eqPath} L ${xOf(points.length - 1).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xOf(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map(
    (f) => bounds.minV + (bounds.maxV - bounds.minV) * f
  );

  const active = hoverIdx !== null ? points[hoverIdx] : points[points.length - 1];

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (points.length < 2) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(padL + plotW, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (points.length - 1));
    setHoverIdx(Math.max(0, Math.min(points.length - 1, idx)));
  };

  const eqRet = active ? ((active.equity - initialCapital) / initialCapital) * 100 : 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-sans font-medium text-slate-900 dark:text-slate-100">
            {active ? active.label : 'Equity'}
          </span>
          <span>
            Strategy{' '}
            <span className={eqRet >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
              {active ? `${fmtCad(active.equity, 0)} (${fmtPct(eqRet)})` : '—'}
            </span>
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            TSX Basket {active ? fmtCad(active.benchmark, 0) : '—'}
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Drawdown {active ? `${active.drawdownPct.toFixed(2)}%` : '0.00%'}
          </span>
        </div>
        <div className="flex items-center gap-4 font-sans text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-emerald-500 inline-block" />Strategy Equity</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0 border-t border-dashed border-slate-400 inline-block" />Buy & Hold Avg</span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block select-none"
        onMouseMove={handleMove}
        onMouseLeave={() => setHoverIdx(null)}
        role="img"
        aria-label="Strategy equity curve compared to average TSX basket return"
      >
        {yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={padL}
              x2={padL + plotW}
              y1={yOf(t)}
              y2={yOf(t)}
              className="stroke-slate-200 dark:stroke-slate-800/80"
            />
            <text
              x={padL - 8}
              y={yOf(t) + 3.5}
              textAnchor="end"
              className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
            >
              {fmtCad(t, 0)}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} className="fill-emerald-500/10" />}
        {benchPath && (
          <path d={benchPath} fill="none" stroke="#94A3B8" strokeWidth="1.25" strokeDasharray="4 4" />
        )}
        {eqPath && <path d={eqPath} fill="none" stroke="#10B981" strokeWidth="2" />}

        {hoverIdx !== null && active && (
          <g>
            <line
              x1={xOf(hoverIdx)}
              x2={xOf(hoverIdx)}
              y1={padT}
              y2={padT + plotH}
              className="stroke-slate-400 dark:stroke-slate-500"
              strokeDasharray="3 3"
            />
            <circle cx={xOf(hoverIdx)} cy={yOf(active.equity)} r="4" fill="#10B981" />
          </g>
        )}

        <text x={padL} y={height - 10} className="fill-slate-500 font-mono text-[10px]">
          {points[0]?.label ?? 'Start'}
        </text>
        <text x={padL + plotW} y={height - 10} textAnchor="end" className="fill-slate-500 font-mono text-[10px]">
          {points[points.length - 1]?.label ?? 'Latest'}
        </text>
      </svg>
    </div>
  );
}
