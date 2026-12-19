import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { runBacktest } from '../shared/signalEngine';
import type { StockSignal, StrategyConfig } from '../shared/types';
import { fmtCad, fmtPct, fmtSignedCad } from '../lib/format';
import { EquityCurveChart } from './EquityCurveChart';

interface BacktestViewProps {
  stocks: StockSignal[];
  config: StrategyConfig;
}

export function BacktestView({ stocks, config }: BacktestViewProps) {
  const [scope, setScope] = useState<string>('ALL');

  const scopedStocks = useMemo(() => {
    if (scope === 'ALL') return stocks;
    return stocks.filter((s) => s.symbol === scope);
  }, [stocks, scope]);

  const result = useMemo(() => runBacktest(scopedStocks, config), [scopedStocks, config]);

  const exportCsv = () => {
    const header = [
      'Symbol',
      'Direction',
      'EntryTime',
      'ExitTime',
      'EntryPrice',
      'ExitPrice',
      'StopLoss',
      'Target',
      'Shares',
      'ExitReason',
      'PnL_CAD',
      'ReturnPct',
      'RMultiple',
      'HoldBars',
    ];
    const rows = result.trades.map((t) =>
      [
        t.symbol,
        t.direction,
        `"${t.entryTime}"`,
        `"${t.exitTime}"`,
        t.entryPrice,
        t.exitPrice,
        t.stopLoss,
        t.target,
        t.shares,
        `"${t.exitReason}"`,
        t.pnlCad,
        t.returnPct,
        t.rMultiple,
        t.holdBars,
      ].join(',')
    );
    const blob = new Blob([[header.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mapledesk-tsx-backtest-${scope.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header & Scope Filter */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Historical Strategy Backtest
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Simulated over the currently loaded TSX OHLCV bars with modeled Canadian ECN commissions ($0.01/sh, min $1.00 / max $9.95 each way).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <select
            value={scope}
            onChange={(e) => setScope(e.target.value)}
            aria-label="Select backtest scope"
            className="h-9 px-3 text-xs rounded-md bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">Full TSX Basket ({stocks.length} tickers)</option>
            {stocks.map((s) => (
              <option key={s.symbol} value={s.symbol}>
                {s.symbol} — {s.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={exportCsv}
            disabled={result.trades.length === 0}
            className="h-9 px-3 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111822] text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Net P&L (CAD)</div>
          <div
            className={`mt-1 text-xl font-mono font-semibold tabular-nums ${
              result.netPnlCad >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {fmtSignedCad(result.netPnlCad, 0)}
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            {fmtPct(result.netReturnPct)} vs {fmtPct(result.benchmarkReturnPct)} avg
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Win Rate</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {result.winRatePct.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            {result.winningTrades}W / {result.losingTrades}L ({result.totalTrades} trades)
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Profit Factor</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {result.profitFactor.toFixed(2)}
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Gross wins ÷ gross losses</div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Max Drawdown</div>
          <div className="mt-1 text-xl font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400">
            -{result.maxDrawdownPct.toFixed(2)}%
          </div>
          <div className="mt-0.5 text-[11px] text-slate-500">Peak-to-trough equity dip</div>
        </div>

        <div className="px-5 py-4 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Avg Expectancy</div>
          <div
            className={`mt-1 text-xl font-mono font-semibold tabular-nums ${
              result.avgRMultiple >= 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-rose-700 dark:text-rose-400'
            }`}
          >
            {result.avgRMultiple >= 0 ? '+' : ''}
            {result.avgRMultiple.toFixed(2)}R
          </div>
          <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-500">
            Avg hold {result.avgHoldBars.toFixed(1)} bars
          </div>
        </div>
      </div>

      {/* Equity Curve */}
      <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-5">
        <EquityCurveChart points={result.equityCurve} initialCapital={result.initialCapital} />
      </div>

      {/* Trade Log */}
      <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Simulated Trade Log ({result.trades.length} closed trades)
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Most recent exits first
          </span>
        </div>

        <div className="overflow-x-auto max-h-[420px]">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-slate-50 dark:bg-slate-900 text-[11px] font-medium text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="py-2.5 pl-5 pr-3">Symbol</th>
                <th className="py-2.5 px-3">Side</th>
                <th className="py-2.5 px-3">Entry Time</th>
                <th className="py-2.5 px-3">Exit Time</th>
                <th className="py-2.5 px-3 text-right">Entry</th>
                <th className="py-2.5 px-3 text-right">Exit</th>
                <th className="py-2.5 px-3 text-right">Shares</th>
                <th className="py-2.5 px-3">Exit Reason</th>
                <th className="py-2.5 px-3 text-right">R-Mult</th>
                <th className="py-2.5 pl-3 pr-5 text-right">Net P&L</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs font-mono tabular-nums">
              {result.trades.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-10 text-center font-sans text-slate-500 dark:text-slate-400">
                    No trades triggered with the current thresholds. Try lowering the Buy/Sell score threshold in Strategy.
                  </td>
                </tr>
              ) : (
                result.trades.slice(0, 120).map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/35 h-10">
                    <td className="py-2 pl-5 pr-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {t.symbol}
                    </td>
                    <td className={`py-2 px-3 font-sans font-medium whitespace-nowrap ${t.direction === 'Long' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {t.direction}
                    </td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">{t.entryTime}</td>
                    <td className="py-2 px-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">{t.exitTime}</td>
                    <td className="py-2 px-3 text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">{fmtCad(t.entryPrice)}</td>
                    <td className="py-2 px-3 text-right text-slate-800 dark:text-slate-200 whitespace-nowrap">{fmtCad(t.exitPrice)}</td>
                    <td className="py-2 px-3 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">{t.shares}</td>
                    <td className="py-2 px-3 font-sans text-slate-600 dark:text-slate-300 whitespace-nowrap">{t.exitReason}</td>
                    <td className={`py-2 px-3 text-right whitespace-nowrap ${t.rMultiple >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {t.rMultiple >= 0 ? '+' : ''}{t.rMultiple.toFixed(2)}R
                    </td>
                    <td className={`py-2 pl-3 pr-5 text-right font-semibold whitespace-nowrap ${t.pnlCad >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                      {fmtSignedCad(t.pnlCad)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
