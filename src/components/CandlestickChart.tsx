import { useMemo, useState } from 'react';
import type { IndicatorBar, StockSignal } from '../shared/types';
import { fmtCad, fmtVolume } from '../lib/format';

interface CandlestickChartProps {
  stock: StockSignal;
  emaFastLen: number;
  emaSlowLen: number;
}

export function CandlestickChart({
  stock,
  emaFastLen,
  emaSlowLen,
}: CandlestickChartProps) {
  const [showVwap, setShowVwap] = useState(true);
  const [showEma, setShowEma] = useState(true);
  const [showOrb, setShowOrb] = useState(true);
  const [showLevels, setShowLevels] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const visibleBars = useMemo<IndicatorBar[]>(() => {
    const slice = stock.bars.slice(-84);
    return slice.length > 0 ? slice : stock.bars;
  }, [stock.bars]);

  const width = 920;
  const priceH = 268;
  const volTop = 282;
  const volH = 56;
  const rsiTop = 356;
  const rsiH = 66;
  const macdTop = 440;
  const macdH = 58;
  const totalH = 526;
  const padL = 12;
  const padR = 72;
  const plotW = width - padL - padR;

  const stats = useMemo(() => {
    let minP = Infinity;
    let maxP = -Infinity;
    let maxV = 1;
    let maxMacd = 0.01;

    for (const b of visibleBars) {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
      if (showVwap && b.vwap !== null) {
        minP = Math.min(minP, b.vwap);
        maxP = Math.max(maxP, b.vwap);
      }
      if (showOrb && b.orbHigh !== null && b.orbLow !== null) {
        minP = Math.min(minP, b.orbLow);
        maxP = Math.max(maxP, b.orbHigh);
      }
      if (b.volume > maxV) maxV = b.volume;
      if (b.macdHist !== null) maxMacd = Math.max(maxMacd, Math.abs(b.macdHist));
      if (b.macd !== null) maxMacd = Math.max(maxMacd, Math.abs(b.macd));
    }

    if (showLevels && stock.tradePlan.action !== 'Stand Aside') {
      minP = Math.min(minP, stock.tradePlan.stopLoss, stock.tradePlan.target1);
      maxP = Math.max(maxP, stock.tradePlan.stopLoss, stock.tradePlan.target1);
    }

    const span = Math.max(0.1, maxP - minP);
    return {
      minP: minP - span * 0.07,
      maxP: maxP + span * 0.07,
      maxV,
      maxMacd: maxMacd * 1.15,
    };
  }, [visibleBars, showVwap, showOrb, showLevels, stock.tradePlan]);

  const xOf = (i: number) =>
    visibleBars.length <= 1 ? padL + plotW / 2 : padL + (i / (visibleBars.length - 1)) * plotW;

  const yPrice = (p: number) => {
    const ratio = (p - stats.minP) / Math.max(0.0001, stats.maxP - stats.minP);
    return 14 + (1 - ratio) * (priceH - 22);
  };

  const yRsi = (r: number) => rsiTop + (1 - r / 100) * rsiH;
  const yMacd = (m: number) => macdTop + macdH / 2 - (m / stats.maxMacd) * (macdH / 2 - 4);

  const buildPath = (fn: (b: IndicatorBar) => number | null, yFn: (v: number) => number) => {
    let d = '';
    let open = false;
    visibleBars.forEach((b, i) => {
      const val = fn(b);
      if (val === null || !Number.isFinite(val)) {
        open = false;
        return;
      }
      d += `${open ? 'L' : 'M'} ${xOf(i).toFixed(1)} ${yFn(val).toFixed(1)} `;
      open = true;
    });
    return d;
  };

  const vwapPath = useMemo(() => buildPath((b) => b.vwap, yPrice), [visibleBars, stats]);
  const emaFastPath = useMemo(() => buildPath((b) => b.emaFast, yPrice), [visibleBars, stats]);
  const emaSlowPath = useMemo(() => buildPath((b) => b.emaSlow, yPrice), [visibleBars, stats]);
  const orbHighPath = useMemo(() => buildPath((b) => b.orbHigh, yPrice), [visibleBars, stats]);
  const orbLowPath = useMemo(() => buildPath((b) => b.orbLow, yPrice), [visibleBars, stats]);
  const rsiPath = useMemo(() => buildPath((b) => b.rsi, yRsi), [visibleBars]);
  const macdLinePath = useMemo(() => buildPath((b) => b.macd, yMacd), [visibleBars, stats]);
  const macdSigPath = useMemo(() => buildPath((b) => b.macdSignal, yMacd), [visibleBars, stats]);

  const vwapBandArea = useMemo(() => {
    const ptsTop: string[] = [];
    const ptsBot: string[] = [];
    visibleBars.forEach((b, i) => {
      if (b.vwapUpper1 !== null && b.vwapLower1 !== null) {
        ptsTop.push(`${xOf(i).toFixed(1)},${yPrice(b.vwapUpper1).toFixed(1)}`);
        ptsBot.unshift(`${xOf(i).toFixed(1)},${yPrice(b.vwapLower1).toFixed(1)}`);
      }
    });
    if (ptsTop.length < 2) return '';
    return `M ${ptsTop.join(' L ')} L ${ptsBot.join(' L ')} Z`;
  }, [visibleBars, stats]);

  const candleW = Math.max(3, Math.min(9, plotW / Math.max(12, visibleBars.length) * 0.62));

  const priceTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let i = 0; i <= 4; i++) {
      ticks.push(stats.minP + ((stats.maxP - stats.minP) * i) / 4);
    }
    return ticks;
  }, [stats]);

  const xTickIndices = useMemo(() => {
    const step = Math.max(1, Math.floor(visibleBars.length / 6));
    const arr: number[] = [];
    for (let i = 0; i < visibleBars.length; i += step) arr.push(i);
    return arr;
  }, [visibleBars.length]);

  const signalMarkers = useMemo(() => {
    const markers: { idx: number; dir: 'buy' | 'sell'; y: number }[] = [];
    for (let i = 2; i < visibleBars.length; i++) {
      const prev = visibleBars[i - 1].barSignal;
      const cur = visibleBars[i].barSignal;
      const prevBuy = prev === 'Buy' || prev === 'Strong Buy';
      const curBuy = cur === 'Buy' || cur === 'Strong Buy';
      const prevSell = prev === 'Sell' || prev === 'Strong Sell';
      const curSell = cur === 'Sell' || cur === 'Strong Sell';

      if (curBuy && !prevBuy) {
        markers.push({ idx: i, dir: 'buy', y: yPrice(visibleBars[i].low) + 12 });
      } else if (curSell && !prevSell) {
        markers.push({ idx: i, dir: 'sell', y: yPrice(visibleBars[i].high) - 12 });
      }
    }
    return markers.slice(-8);
  }, [visibleBars, stats]);

  const activeBar = hoverIdx !== null ? visibleBars[hoverIdx] : visibleBars[visibleBars.length - 1];

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padL, Math.min(padL + plotW, relX));
    const idx = Math.round(((clamped - padL) / plotW) * (visibleBars.length - 1));
    setHoverIdx(Math.max(0, Math.min(visibleBars.length - 1, idx)));
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Overlay Toggles & Live OHLC Readout */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300">
          <span className="font-sans font-medium text-slate-900 dark:text-slate-100">
            {activeBar.label}
          </span>
          <span>O <span className="text-slate-900 dark:text-slate-100">{activeBar.open.toFixed(2)}</span></span>
          <span>H <span className="text-slate-900 dark:text-slate-100">{activeBar.high.toFixed(2)}</span></span>
          <span>L <span className="text-slate-900 dark:text-slate-100">{activeBar.low.toFixed(2)}</span></span>
          <span>C <span className={activeBar.close >= activeBar.open ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>{activeBar.close.toFixed(2)}</span></span>
          <span>Vol <span className="text-slate-900 dark:text-slate-100">{fmtVolume(activeBar.volume)}</span></span>
          {activeBar.vwap !== null && (
            <span className="text-amber-600 dark:text-amber-400">VWAP {activeBar.vwap.toFixed(2)}</span>
          )}
        </div>

        <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800/80 p-0.5 rounded-md">
          {[
            { label: 'VWAP', active: showVwap, toggle: () => setShowVwap((v) => !v) },
            { label: `EMA ${emaFastLen}/${emaSlowLen}`, active: showEma, toggle: () => setShowEma((v) => !v) },
            { label: 'ORB', active: showOrb, toggle: () => setShowOrb((v) => !v) },
            { label: 'Plan Levels', active: showLevels, toggle: () => setShowLevels((v) => !v) },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={btn.toggle}
              className={`px-2.5 py-1 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                btn.active
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Responsive SVG Chart */}
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${totalH}`}
          className="w-full h-auto block select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`${stock.symbol} intraday candlestick chart with VWAP, EMA, RSI and MACD`}
        >
          {/* Horizontal grid lines */}
          {priceTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={padL}
                x2={padL + plotW}
                y1={yPrice(t)}
                y2={yPrice(t)}
                className="stroke-slate-200 dark:stroke-slate-800/80"
                strokeWidth="1"
              />
              <text
                x={padL + plotW + 8}
                y={yPrice(t) + 3.5}
                className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
              >
                {t.toFixed(2)}
              </text>
            </g>
          ))}

          {/* VWAP 1-sigma band */}
          {showVwap && vwapBandArea && (
            <path d={vwapBandArea} className="fill-amber-500/8 dark:fill-amber-400/10" />
          )}

          {/* Opening Range High / Low */}
          {showOrb && orbHighPath && (
            <path d={orbHighPath} fill="none" stroke="#64748B" strokeWidth="1" strokeDasharray="3 3" opacity="0.8" />
          )}
          {showOrb && orbLowPath && (
            <path d={orbLowPath} fill="none" stroke="#64748B" strokeWidth="1" strokeDasharray="3 3" opacity="0.8" />
          )}

          {/* Trade Plan Stop / Target horizontal lines */}
          {showLevels && stock.tradePlan.action !== 'Stand Aside' && (
            <g>
              <line
                x1={padL}
                x2={padL + plotW}
                y1={yPrice(stock.tradePlan.stopLoss)}
                y2={yPrice(stock.tradePlan.stopLoss)}
                stroke="#F43F5E"
                strokeWidth="1.2"
                strokeDasharray="5 4"
              />
              <text
                x={padL + 6}
                y={yPrice(stock.tradePlan.stopLoss) - 4}
                className="fill-rose-600 dark:fill-rose-400 font-mono text-[10px] font-medium"
              >
                Stop {fmtCad(stock.tradePlan.stopLoss)}
              </text>

              <line
                x1={padL}
                x2={padL + plotW}
                y1={yPrice(stock.tradePlan.target1)}
                y2={yPrice(stock.tradePlan.target1)}
                stroke="#10B981"
                strokeWidth="1.2"
                strokeDasharray="5 4"
              />
              <text
                x={padL + 6}
                y={yPrice(stock.tradePlan.target1) - 4}
                className="fill-emerald-600 dark:fill-emerald-400 font-mono text-[10px] font-medium"
              >
                Target 1 {fmtCad(stock.tradePlan.target1)}
              </text>
            </g>
          )}

          {/* Candlesticks */}
          {visibleBars.map((b, i) => {
            const x = xOf(i);
            const up = b.close >= b.open;
            const color = up ? '#10B981' : '#F43F5E';
            const topBody = yPrice(Math.max(b.open, b.close));
            const botBody = yPrice(Math.min(b.open, b.close));
            const bodyH = Math.max(1.5, botBody - topBody);
            return (
              <g key={b.time}>
                <line x1={x} x2={x} y1={yPrice(b.high)} y2={yPrice(b.low)} stroke={color} strokeWidth="1" />
                <rect
                  x={x - candleW / 2}
                  y={topBody}
                  width={candleW}
                  height={bodyH}
                  fill={color}
                  rx="0.5"
                />
              </g>
            );
          })}

          {/* Overlay Lines */}
          {showVwap && vwapPath && (
            <path d={vwapPath} fill="none" stroke="#F59E0B" strokeWidth="1.75" />
          )}
          {showEma && emaFastPath && (
            <path d={emaFastPath} fill="none" stroke="#38BDF8" strokeWidth="1.25" />
          )}
          {showEma && emaSlowPath && (
            <path d={emaSlowPath} fill="none" stroke="#818CF8" strokeWidth="1.25" />
          )}

          {/* Entry Signal Triangles */}
          {signalMarkers.map((m, k) => {
            const x = xOf(m.idx);
            const d =
              m.dir === 'buy'
                ? `M ${x} ${m.y - 6} L ${x - 4.5} ${m.y + 2} L ${x + 4.5} ${m.y + 2} Z`
                : `M ${x} ${m.y + 6} L ${x - 4.5} ${m.y - 2} L ${x + 4.5} ${m.y - 2} Z`;
            return <path key={k} d={d} fill={m.dir === 'buy' ? '#10B981' : '#F43F5E'} />;
          })}

          {/* Volume Panel */}
          <line x1={padL} x2={padL + plotW} y1={volTop} y2={volTop} className="stroke-slate-200 dark:stroke-slate-800" />
          <text x={padL} y={volTop - 4} className="fill-slate-400 font-mono text-[9.5px]">Volume</text>
          {visibleBars.map((b, i) => {
            const x = xOf(i);
            const h = Math.max(1.5, (b.volume / stats.maxV) * volH);
            const up = b.close >= b.open;
            return (
              <rect
                key={`v-${b.time}`}
                x={x - candleW / 2}
                y={volTop + volH - h}
                width={candleW}
                height={h}
                fill={up ? '#10B981' : '#F43F5E'}
                opacity="0.4"
              />
            );
          })}

          {/* RSI Panel */}
          <line x1={padL} x2={padL + plotW} y1={rsiTop} y2={rsiTop} className="stroke-slate-200 dark:stroke-slate-800" />
          <line x1={padL} x2={padL + plotW} y1={yRsi(70)} y2={yRsi(70)} className="stroke-rose-500/35" strokeDasharray="3 3" />
          <line x1={padL} x2={padL + plotW} y1={yRsi(30)} y2={yRsi(30)} className="stroke-emerald-500/35" strokeDasharray="3 3" />
          <text x={padL} y={rsiTop - 4} className="fill-slate-400 font-mono text-[9.5px]">
            RSI (14) {activeBar.rsi !== null ? `· ${activeBar.rsi.toFixed(1)}` : ''}
          </text>
          <text x={padL + plotW + 8} y={yRsi(70) + 3} className="fill-slate-500 font-mono text-[9.5px]">70</text>
          <text x={padL + plotW + 8} y={yRsi(30) + 3} className="fill-slate-500 font-mono text-[9.5px]">30</text>
          {rsiPath && <path d={rsiPath} fill="none" stroke="#38BDF8" strokeWidth="1.4" />}

          {/* MACD Panel */}
          <line x1={padL} x2={padL + plotW} y1={macdTop + macdH / 2} y2={macdTop + macdH / 2} className="stroke-slate-300 dark:stroke-slate-700" />
          <text x={padL} y={macdTop - 4} className="fill-slate-400 font-mono text-[9.5px]">
            MACD (12,26,9) {activeBar.macdHist !== null ? `· ${activeBar.macdHist >= 0 ? '+' : ''}${activeBar.macdHist.toFixed(3)}` : ''}
          </text>
          {visibleBars.map((b, i) => {
            if (b.macdHist === null) return null;
            const x = xOf(i);
            const zero = macdTop + macdH / 2;
            const valY = yMacd(b.macdHist);
            const h = Math.max(1, Math.abs(valY - zero));
            return (
              <rect
                key={`m-${b.time}`}
                x={x - candleW * 0.4}
                y={Math.min(zero, valY)}
                width={candleW * 0.8}
                height={h}
                fill={b.macdHist >= 0 ? '#10B981' : '#F43F5E'}
                opacity="0.55"
              />
            );
          })}
          {macdLinePath && <path d={macdLinePath} fill="none" stroke="#38BDF8" strokeWidth="1.2" />}
          {macdSigPath && <path d={macdSigPath} fill="none" stroke="#F59E0B" strokeWidth="1.1" />}

          {/* X-axis timestamps */}
          {xTickIndices.map((idx) => (
            <text
              key={`xt-${idx}`}
              x={xOf(idx)}
              y={totalH - 6}
              textAnchor="middle"
              className="fill-slate-500 dark:fill-slate-400 font-mono text-[10px]"
            >
              {visibleBars[idx].label}
            </text>
          ))}

          {/* Interactive crosshair */}
          {hoverIdx !== null && (
            <g>
              <line
                x1={xOf(hoverIdx)}
                x2={xOf(hoverIdx)}
                y1={14}
                y2={macdTop + macdH}
                className="stroke-slate-400 dark:stroke-slate-500"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
              <circle
                cx={xOf(hoverIdx)}
                cy={yPrice(visibleBars[hoverIdx].close)}
                r="3.5"
                fill="#10B981"
                className="stroke-white dark:stroke-slate-950"
                strokeWidth="1.5"
              />
            </g>
          )}
        </svg>
      </div>

      {/* Subtle legend row */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-amber-500 inline-block" />VWAP (±1σ)</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-sky-400 inline-block" />EMA {emaFastLen}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0.5 bg-indigo-400 inline-block" />EMA {emaSlowLen}</span>
        <span className="inline-flex items-center gap-1.5"><span className="w-3 h-0 border-t border-dashed border-slate-500 inline-block" />ORB High/Low</span>
        <span className="inline-flex items-center gap-1.5"><span className="text-emerald-500">▲</span>Buy flip</span>
        <span className="inline-flex items-center gap-1.5"><span className="text-rose-500">▼</span>Sell flip</span>
      </div>
    </div>
  );
}
