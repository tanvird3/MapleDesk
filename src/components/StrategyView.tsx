import { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { StrategyConfig } from '../shared/types';
import { DEFAULT_STRATEGY_CONFIG } from '../shared/tsxUniverse';
import { fmtCad } from '../lib/format';

interface StrategyViewProps {
  config: StrategyConfig;
  onChange: (next: StrategyConfig) => void;
}

const CHECKLIST_ITEMS = [
  'TSX session is inside a prime window (09:45–11:30 ET or 13:30–15:45 ET), not opening 15-min noise.',
  'Price is cleanly aligned with session VWAP (above VWAP for longs, below VWAP for shorts).',
  'Relative Volume (RVOL) confirms institutional participation at or above your minimum threshold.',
  'Check CAD earnings, Bank of Canada rate announcements, and WTI crude / gold futures headlines.',
  'Position size obeys your fixed max risk % rule with a hard stop-loss order entered immediately.',
  'Combined correlated exposure capped (e.g., max 2 positions across Canadian Big 6 banks or Energy).',
];

export function StrategyView({ config, onChange }: StrategyViewProps) {
  const [checks, setChecks] = useState<boolean[]>(() => {
    try {
      const saved = localStorage.getItem('mapledesk_pretrade_checks');
      if (saved) {
        const parsed = JSON.parse(saved) as boolean[];
        if (Array.isArray(parsed) && parsed.length === CHECKLIST_ITEMS.length) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return CHECKLIST_ITEMS.map(() => false);
  });

  useEffect(() => {
    try {
      localStorage.setItem('mapledesk_pretrade_checks', JSON.stringify(checks));
    } catch {
      // ignore storage errors
    }
  }, [checks]);

  const setNum = (key: keyof StrategyConfig, value: string) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return;
    onChange({ ...config, [key]: n });
  };

  const maxRiskCad = config.capitalCad * (config.riskPerTradePct / 100);
  const completedChecks = checks.filter(Boolean).length;

  return (
    <div className="flex flex-col gap-6">
      {/* Live Parameter Workbench */}
      <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Strategy Parameters
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Adjusting any rule immediately recalculates live TSX signals, position sizing, backtest trades, and the exported R Shiny bundle.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_STRATEGY_CONFIG, tickers: config.tickers })}
            className="px-3 py-1.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 pt-5">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Account Capital (CAD)</span>
            <input
              type="number"
              min={1000}
              step={2500}
              value={config.capitalCad}
              onChange={(e) => setNum('capitalCad', e.target.value)}
              className="h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
            <span className="text-[11px] font-mono text-slate-500">Risk budget: {fmtCad(maxRiskCad)} / trade</span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Max Risk / Trade ({config.riskPerTradePct.toFixed(2)}%)
            </span>
            <input
              type="range"
              min={0.25}
              max={3}
              step={0.25}
              value={config.riskPerTradePct}
              onChange={(e) => setNum('riskPerTradePct', e.target.value)}
              className="accent-emerald-600 mt-2 cursor-pointer"
            />
            <span className="text-[11px] text-slate-500">Recommended intraday: 0.5%–1.0%</span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              ATR Stop Multiplier ({config.atrStopMult.toFixed(2)}×)
            </span>
            <input
              type="range"
              min={0.75}
              max={3}
              step={0.25}
              value={config.atrStopMult}
              onChange={(e) => setNum('atrStopMult', e.target.value)}
              className="accent-emerald-600 mt-2 cursor-pointer"
            />
            <span className="text-[11px] text-slate-500">Wider stops reduce whipsaw risk</span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Target 1 ({config.tp1RMult.toFixed(2)}R) / Target 2 ({config.tp2RMult.toFixed(2)}R)
            </span>
            <input
              type="range"
              min={1}
              max={3.5}
              step={0.25}
              value={config.tp1RMult}
              onChange={(e) => {
                const tp1 = Number(e.target.value);
                onChange({ ...config, tp1RMult: tp1, tp2RMult: Math.max(tp1 + 0.5, config.tp2RMult) });
              }}
              className="accent-emerald-600 mt-2 cursor-pointer"
            />
            <span className="text-[11px] text-slate-500">Scale 50% out at Target 1</span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Fast EMA Length</span>
            <input
              type="number"
              min={3}
              max={30}
              value={config.emaFast}
              onChange={(e) => setNum('emaFast', e.target.value)}
              className="h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Slow EMA Length</span>
            <input
              type="number"
              min={10}
              max={60}
              value={config.emaSlow}
              onChange={(e) => setNum('emaSlow', e.target.value)}
              className="h-9 px-3 text-sm font-mono tabular-nums rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Min Relative Volume ({config.minRvol.toFixed(1)}x)
            </span>
            <input
              type="range"
              min={0.8}
              max={2.5}
              step={0.1}
              value={config.minRvol}
              onChange={(e) => setNum('minRvol', e.target.value)}
              className="accent-emerald-600 mt-2 cursor-pointer"
            />
            <span className="text-[11px] text-slate-500">Confirms breakout liquidity</span>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Buy / Sell Score Threshold (±{config.buyThreshold})
            </span>
            <input
              type="range"
              min={15}
              max={65}
              step={5}
              value={config.buyThreshold}
              onChange={(e) => {
                const v = Number(e.target.value);
                onChange({ ...config, buyThreshold: v, sellThreshold: -v });
              }}
              className="accent-emerald-600 mt-2 cursor-pointer"
            />
            <span className="text-[11px] text-slate-500">Higher = fewer, higher-conviction alerts</span>
          </label>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-6 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={config.allowShort}
              onChange={(e) => onChange({ ...config, allowShort: e.target.checked })}
              className="w-4 h-4 accent-emerald-600 rounded"
            />
            Generate Short-Sell signals on bearish setups
          </label>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">Opening Range</span>
            <select
              value={config.orbMinutes}
              onChange={(e) => setNum('orbMinutes', e.target.value)}
              className="h-8 px-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value={15}>15 min</option>
              <option value={30}>30 min</option>
              <option value={45}>45 min</option>
              <option value={60}>60 min</option>
            </select>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500 dark:text-slate-400">Shiny Refresh Interval</span>
            <select
              value={config.refreshSeconds}
              onChange={(e) => setNum('refreshSeconds', e.target.value)}
              className="h-8 px-2 text-xs font-mono rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
            >
              <option value={30}>30s</option>
              <option value={60}>60s</option>
              <option value={120}>120s</option>
              <option value={300}>300s</option>
            </select>
          </div>
        </div>
      </div>

      {/* Written Playbook (2-column editorial layout) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              01. TSX Intraday Session Schedule (Eastern Time)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Timing discipline eliminates most retail day-trading losses on Toronto Stock Exchange names.
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {[
              { time: '09:30 – 09:45', title: 'Opening Volatility — Stand Aside', desc: 'Spreads are widest and institutional orders reprice overnight news. Let the first 15 minutes settle.' },
              { time: '09:45 – 11:30', title: 'Prime Momentum & ORB Window', desc: 'Highest liquidity window. Execute Opening Range Breakouts and VWAP pullbacks with RVOL confirmation.' },
              { time: '11:30 – 13:30', title: 'Midday Chop — Caution', desc: 'Institutional volume dips across TSX banks and industrials. Cut position sizes in half or hold cash.' },
              { time: '13:30 – 15:45', title: 'Power Hour Continuation', desc: 'Macro bond/FX and US equity flows align Canadian energy, gold, and tech names for late trends.' },
              { time: `15:45 – 16:00`, title: 'Hard Flatten — No Overnight Risk', desc: `Close all intraday trades by ${config.hardFlattenTime} ET prior to the closing auction.` },
            ].map((row) => (
              <div key={row.time} className="py-3 grid grid-cols-12 gap-3">
                <div className="col-span-4 font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                  {row.time}
                </div>
                <div className="col-span-8">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{row.title}</div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{row.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              02. Multi-Factor Scoring Rubric (-100 to +100)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Both the web terminal and R Shiny app apply identical deterministic weights to every TSX ticker.
            </p>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {[
              { name: 'VWAP Alignment', pts: '±25 pts', rule: 'Long bias when close > session VWAP + 0.15%; strong bias > 0.60%. Inverse for shorts.' },
              { name: `EMA ${config.emaFast}/${config.emaSlow}/${config.emaTrend} Stack`, pts: '±20 pts', rule: `Full points when EMA ${config.emaFast} crosses EMA ${config.emaSlow} aligned with EMA ${config.emaTrend} trend filter.` },
              { name: `RSI (${config.rsiPeriod}) Momentum`, pts: '±15 pts', rule: `Rewards healthy momentum (52–${config.rsiOverbought}) or oversold reversal (≤ ${config.rsiOversold}); penalizes exhaustion.` },
              { name: 'MACD (12,26,9) Impulse', pts: '±15 pts', rule: 'Awards full points when histogram polarity and slope expand in the trade direction.' },
              { name: `Opening Range (${config.orbMinutes}m)`, pts: '±15 pts', rule: 'Triggers when price closes decisively outside the initial session high/low range.' },
              { name: 'Relative Volume (RVOL)', pts: '±10 pts', rule: `Adds conviction when bar volume exceeds ${config.minRvol.toFixed(1)}× the 20-bar rolling average.` },
            ].map((item) => (
              <div key={item.name} className="py-2.5 flex items-start justify-between gap-4">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">{item.name}</div>
                  <div className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">{item.rule}</div>
                </div>
                <span className="font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400 shrink-0">
                  {item.pts}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Entry / Exit Rules & Pre-Trade Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-4">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            03. Exact Execution & Risk Management Rules
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            <div>
              <div className="font-semibold text-emerald-700 dark:text-emerald-400 mb-1">Long Entry Protocol</div>
              <p>
                Enter only when composite score reaches <strong>+{config.buyThreshold}</strong> or higher, candle closes above VWAP, and stop-loss risk fits inside {config.riskPerTradePct}% of equity. Avoid chasing spikes more than 1.5× ATR above VWAP—wait for a controlled pullback to EMA {config.emaFast}.
              </p>
            </div>
            <div>
              <div className="font-semibold text-rose-700 dark:text-rose-400 mb-1">Short Entry Protocol</div>
              <p>
                Enter short (margin account required) when composite score drops to <strong>{config.sellThreshold}</strong> or lower after a failed retest of VWAP or ORB Low. Always confirm borrow availability with your Canadian broker (Questrade, IBKR Canada, Wealthsimple Trade).
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Scaling & Stop Trailing</div>
              <p>
                Sell/cover 50% of the position at <strong>Target 1 ({config.tp1RMult}R)</strong> and immediately move the stop-loss to your entry price (breakeven). Trail the remaining 50% behind EMA {config.emaSlow} toward <strong>Target 2 ({config.tp2RMult}R)</strong>.
              </p>
            </div>
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Daily Loss Limit & Fees</div>
              <p>
                Stop trading for the session after reaching a <strong>-2R daily drawdown</strong> ({fmtCad(maxRiskCad * 2, 0)}). Stick to liquid TSX board-lot names (&gt; 1M avg shares/day) so ECN fees and spreads stay below 5% of your target profit.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-6">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              04. Pre-Trade Checklist
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {completedChecks} / {CHECKLIST_ITEMS.length}
            </span>
          </div>
          <div className="space-y-2.5">
            {CHECKLIST_ITEMS.map((text, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() =>
                  setChecks((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                }
                className="w-full text-left flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer group"
              >
                <span
                  className={`mt-0.5 w-4 h-4 rounded shrink-0 flex items-center justify-center border transition-colors ${
                    checks[idx]
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-slate-300 dark:border-slate-600 group-hover:border-emerald-500'
                  }`}
                >
                  {checks[idx] && <Check className="w-3 h-3" />}
                </span>
                <span className={checks[idx] ? 'line-through text-slate-400 dark:text-slate-500' : ''}>
                  {text}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
