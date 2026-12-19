import { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  Minus,
  Plus,
  RefreshCw,
  Search,
} from 'lucide-react';
import type {
  IntervalOption,
  SectorName,
  StockSignal,
  StrategyConfig,
  TsxSessionPhase,
} from '../shared/types';
import {
  fmtCad,
  fmtPct,
  isBuySignal,
  isSellSignal,
  signalScoreTone,
  signalTextColor,
} from '../lib/format';
import { CandlestickChart } from './CandlestickChart';

interface SignalsViewProps {
  stocks: StockSignal[];
  loading: boolean;
  dataSource: 'live' | 'mixed' | 'fallback';
  notice?: string;
  interval: IntervalOption;
  onIntervalChange: (next: IntervalOption) => void;
  onRefresh: () => void;
  onAddTicker: (symbol: string) => Promise<void>;
  addingTicker: boolean;
  tickerError: string | null;
  selectedSymbol: string | null;
  onSelectSymbol: (sym: string) => void;
  config: StrategyConfig;
  sessionPhase: TsxSessionPhase;
  autoRefresh: boolean;
  onToggleAutoRefresh: () => void;
}

type SignalFilter = 'all' | 'buy' | 'sell' | 'hold';
type SortKey = 'score' | 'dayChangePct' | 'rvol' | 'rsi' | 'price';

export function SignalsView({
  stocks,
  loading,
  dataSource,
  notice,
  interval,
  onIntervalChange,
  onRefresh,
  onAddTicker,
  addingTicker,
  tickerError,
  selectedSymbol,
  onSelectSymbol,
  config,
  sessionPhase,
  autoRefresh,
  onToggleAutoRefresh,
}: SignalsViewProps) {
  const [filter, setFilter] = useState<SignalFilter>('all');
  const [sector, setSector] = useState<SectorName | 'All'>('All');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('score');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [newTicker, setNewTicker] = useState('');

  const sectors = useMemo(() => {
    const uniq = Array.from(new Set(stocks.map((s) => s.sector)));
    return ['All', ...uniq] as Array<SectorName | 'All'>;
  }, [stocks]);

  const counts = useMemo(() => {
    const buys = stocks.filter((s) => isBuySignal(s.signal)).length;
    const sells = stocks.filter((s) => isSellSignal(s.signal)).length;
    const holds = stocks.length - buys - sells;
    const avgRr =
      stocks.length > 0
        ? stocks.reduce((a, s) => a + s.tradePlan.rewardToRisk1, 0) / stocks.length
        : config.tp1RMult;
    return { buys, sells, holds, avgRr };
  }, [stocks, config.tp1RMult]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = stocks.filter((s) => {
      if (filter === 'buy' && !isBuySignal(s.signal)) return false;
      if (filter === 'sell' && !isSellSignal(s.signal)) return false;
      if (filter === 'hold' && (isBuySignal(s.signal) || isSellSignal(s.signal))) return false;
      if (sector !== 'All' && s.sector !== sector) return false;
      if (q && !s.symbol.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      let av = 0;
      let bv = 0;
      if (sortKey === 'score') {
        av = Math.abs(a.score);
        bv = Math.abs(b.score);
      } else {
        av = a[sortKey];
        bv = b[sortKey];
      }
      return sortDir === 'desc' ? bv - av : av - bv;
    });
  }, [stocks, filter, sector, search, sortKey, sortDir]);

  const selected = useMemo(() => {
    return (
      stocks.find((s) => s.symbol === selectedSymbol) ??
      filtered[0] ??
      stocks[0] ??
      null
    );
  }, [stocks, filtered, selectedSymbol]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTicker.trim().toUpperCase();
    if (!cleaned) return;
    await onAddTicker(cleaned);
    setNewTicker('');
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Data Source Notice if Fallback */}
      {notice && (
        <div className="px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800/60 rounded-lg">
          {notice}
        </div>
      )}

      {/* Top KPI Strip (4 columns, single-level hairline container) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">TSX Session (Eastern)</div>
          <div className="mt-1 text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
            {sessionPhase.phase}
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {sessionPhase.torontoTimeStr} · {sessionPhase.nextMilestone}
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Buy Signals</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {counts.buys}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Score ≥ +{config.buyThreshold} · {stocks.length} TSX scanned
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Active Sell Signals</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-rose-700 dark:text-rose-400">
            {counts.sells}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Score ≤ {config.sellThreshold} · {counts.holds} standing aside
          </div>
        </div>

        <div className="px-5 py-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Risk Template</div>
          <div className="mt-1 text-2xl font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {counts.avgRr.toFixed(1)}R
          </div>
          <div className="mt-0.5 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {fmtCad((config.capitalCad * config.riskPerTradePct) / 100, 0)} risk / trade ·{' '}
            {dataSource === 'live' ? 'Live Feed' : dataSource === 'mixed' ? 'Mixed Feed' : 'Simulated'}
          </div>
        </div>
      </div>

      {/* Selected Stock Chart & Action Plan (Focal Anchor) */}
      {selected && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
          {/* Left: Candlestick Chart */}
          <div className="xl:col-span-8 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col">
            <div className="flex flex-wrap items-baseline justify-between gap-3 mb-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative inline-flex items-center">
                    <select
                      aria-label="Select identified stock for chart"
                      value={selected.symbol}
                      onChange={(e) => onSelectSymbol(e.target.value)}
                      className="appearance-none h-9 pl-3 pr-8 rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-base font-mono font-semibold text-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-600 focus:outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                    >
                      {stocks.some((s) => isBuySignal(s.signal)) && (
                        <optgroup label="Buy Signals">
                          {stocks
                            .filter((s) => isBuySignal(s.signal))
                            .sort((a, b) => b.score - a.score)
                            .map((s) => (
                              <option key={s.symbol} value={s.symbol}>
                                {s.symbol} — {s.signal} (+{s.score})
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {stocks.some((s) => isSellSignal(s.signal)) && (
                        <optgroup label="Sell Signals">
                          {stocks
                            .filter((s) => isSellSignal(s.signal))
                            .sort((a, b) => a.score - b.score)
                            .map((s) => (
                              <option key={s.symbol} value={s.symbol}>
                                {s.symbol} — {s.signal} ({s.score})
                              </option>
                            ))}
                        </optgroup>
                      )}
                      {stocks.some((s) => !isBuySignal(s.signal) && !isSellSignal(s.signal)) && (
                        <optgroup label="Hold / Watch">
                          {stocks
                            .filter((s) => !isBuySignal(s.signal) && !isSellSignal(s.signal))
                            .sort((a, b) => Math.abs(b.score) - Math.abs(a.score))
                            .map((s) => (
                              <option key={s.symbol} value={s.symbol}>
                                {s.symbol} — {s.signal} ({s.score > 0 ? `+${s.score}` : s.score})
                              </option>
                            ))}
                        </optgroup>
                      )}
                    </select>
                    <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 absolute right-2.5 pointer-events-none" />
                  </div>
                  <span className="text-sm text-slate-600 dark:text-slate-400 truncate">{selected.name}</span>
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {selected.exchange} · {selected.sector} · {interval} bars · ATR {fmtCad(selected.atr)} · RVOL {selected.rvol.toFixed(2)}x
                </div>
              </div>

              <div className="text-right font-mono tabular-nums">
                <div className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {fmtCad(selected.price)} <span className="text-xs font-sans text-slate-500">CAD</span>
                </div>
                <div
                  className={`text-xs font-medium ${
                    selected.dayChange >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {selected.dayChange >= 0 ? '+' : ''}
                  {selected.dayChange.toFixed(2)} ({fmtPct(selected.dayChangePct)})
                </div>
              </div>
            </div>

            <CandlestickChart
              stock={selected}
              emaFastLen={config.emaFast}
              emaSlowLen={config.emaSlow}
            />
          </div>

          {/* Right: Action Plan & Factor Breakdown */}
          <div className="xl:col-span-4 bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4">
            <div className="flex flex-col gap-4">
              {/* Primary Call Header */}
              <div className="pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Current Signal · {selected.conviction} Conviction
                  </span>
                  <span className={`font-mono tabular-nums text-xs font-semibold ${signalScoreTone(selected.score)}`}>
                    Score {selected.score > 0 ? `+${selected.score}` : selected.score} / 100
                  </span>
                </div>
                <div className={`mt-1.5 flex items-center gap-2 text-2xl font-semibold ${signalTextColor(selected.signal)}`}>
                  {isBuySignal(selected.signal) ? (
                    <ArrowUpRight className="w-6 h-6 shrink-0" />
                  ) : isSellSignal(selected.signal) ? (
                    <ArrowDownRight className="w-6 h-6 shrink-0" />
                  ) : (
                    <Minus className="w-6 h-6 shrink-0" />
                  )}
                  <span>{selected.signal}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                  {selected.summary}
                </p>
              </div>

              {/* Entry / Stop / Target Grid */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm font-mono tabular-nums">
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Action & Entry</div>
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {fmtCad(selected.tradePlan.entryPrice)}
                  </div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    {selected.tradePlan.action}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Stop Loss ({config.atrStopMult}× ATR)</div>
                  <div className="font-semibold text-rose-700 dark:text-rose-400">
                    {fmtCad(selected.tradePlan.stopLoss)}
                  </div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    Risk {fmtCad(selected.tradePlan.riskPerShare)}/sh
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Target 1 ({config.tp1RMult}R)</div>
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {fmtCad(selected.tradePlan.target1)}
                  </div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    Scale 50% · +{fmtCad(selected.tradePlan.expectedProfitT1Cad, 0)}
                  </div>
                </div>
                <div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">Target 2 ({config.tp2RMult}R)</div>
                  <div className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {fmtCad(selected.tradePlan.target2)}
                  </div>
                  <div className="font-sans text-[11px] text-slate-500 dark:text-slate-400">
                    Trail stop · +{fmtCad(selected.tradePlan.expectedProfitT2Cad, 0)}
                  </div>
                </div>
              </div>

              {/* Exact When & Trigger */}
              <div className="py-3 border-y border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">When to Enter</span>
                  <span className="text-right font-medium text-slate-900 dark:text-slate-100">
                    {selected.tradePlan.timingWindow}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Hard Exit</span>
                  <span className="text-right font-mono text-slate-900 dark:text-slate-100">
                    {selected.tradePlan.hardExitTime}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Position Size</span>
                  <span className="text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {selected.tradePlan.suggestedShares} sh · {fmtCad(selected.tradePlan.positionValueCad, 0)}
                  </span>
                </div>
                <div className="pt-1 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  Trigger: {selected.tradePlan.triggerCondition}
                </div>
              </div>

              {/* Indicator Confluence Breakdown */}
              <div>
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 mb-2">
                  Factor Breakdown
                </div>
                <div className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {selected.factors.map((f) => (
                    <div key={f.name} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="text-slate-800 dark:text-slate-200 truncate">{f.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{f.detail}</div>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <div
                          className={
                            f.direction === 'Bullish'
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : f.direction === 'Bearish'
                              ? 'text-rose-700 dark:text-rose-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }
                        >
                          {f.points > 0 ? `+${f.points}` : f.points} pts
                        </div>
                        <div className="text-[11px] text-slate-500">{f.value}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Screener Toolbar */}
      <div className="bg-white dark:bg-[#111822] border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          {/* Left Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800/90 rounded-md">
              {([
                { id: 'all', label: `All (${stocks.length})` },
                { id: 'buy', label: `Buy (${counts.buys})` },
                { id: 'sell', label: `Sell (${counts.sells})` },
                { id: 'hold', label: `Hold (${counts.holds})` },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    filter === tab.id
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <select
              value={sector}
              onChange={(e) => setSector(e.target.value as SectorName | 'All')}
              aria-label="Filter by TSX sector"
              className="h-8 px-2.5 text-xs rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              {sectors.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'All' ? 'All Sectors' : sec}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter ticker or name"
                className="h-8 w-44 pl-8 pr-2.5 text-xs rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Right Controls: Interval, Add Ticker, Refresh */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800/90 rounded-md">
              {(['5m', '15m', '1d'] as IntervalOption[]).map((iv) => (
                <button
                  key={iv}
                  type="button"
                  onClick={() => onIntervalChange(iv)}
                  className={`px-2.5 py-1 text-xs font-mono font-medium rounded whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    interval === iv
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {iv}
                </button>
              ))}
            </div>

            <form onSubmit={handleAddSubmit} className="flex items-center gap-1">
              <input
                type="text"
                value={newTicker}
                onChange={(e) => setNewTicker(e.target.value)}
                placeholder="Add e.g. L.TO"
                className="h-8 w-28 px-2.5 text-xs font-mono uppercase rounded-md bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 placeholder:text-slate-400 placeholder:normal-case focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={addingTicker}
                className="h-8 px-2.5 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            <button
              type="button"
              onClick={onToggleAutoRefresh}
              className={`h-8 px-2.5 text-xs font-medium rounded-md border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                autoRefresh
                  ? 'border-emerald-500/50 text-emerald-700 dark:text-emerald-400 bg-emerald-500/10'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Auto {autoRefresh ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="h-8 px-3 text-xs font-medium rounded-md border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>

        {tickerError && (
          <div className="px-4 py-2 text-xs text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200 dark:border-rose-800/50">
            {tickerError}
          </div>
        )}

        {/* High-Density TSX Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pl-4 pr-3 whitespace-nowrap">Ticker</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">
                  <button type="button" onClick={() => toggleSort('price')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                    Price (CAD)
                  </button>
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">
                  <button type="button" onClick={() => toggleSort('dayChangePct')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                    Day %
                  </button>
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap">Signal</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">
                  <button type="button" onClick={() => toggleSort('score')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                    Score
                  </button>
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">Entry</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">Stop</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">Target 1</th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">
                  <button type="button" onClick={() => toggleSort('rsi')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                    RSI
                  </button>
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">
                  <button type="button" onClick={() => toggleSort('rvol')} className="hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer">
                    RVOL
                  </button>
                </th>
                <th className="py-2.5 px-3 whitespace-nowrap text-right">Shares</th>
                <th className="py-2.5 pl-3 pr-4 whitespace-nowrap">Timing Window</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {loading && stocks.length === 0 ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="h-11">
                    <td colSpan={12} className="px-4">
                      <div className="h-4 bg-slate-200/70 dark:bg-slate-800 rounded animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-10 text-center text-slate-500 dark:text-slate-400">
                    No TSX tickers match the current filter. Try switching to All or clearing the search box.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const active = selected?.symbol === s.symbol;
                  return (
                    <tr
                      key={s.symbol}
                      onClick={() => onSelectSymbol(s.symbol)}
                      className={`h-11 cursor-pointer transition-colors ${
                        active
                          ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-2 pl-4 pr-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">{s.symbol}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 max-w-[170px] truncate">{s.name} · {s.sector}</div>
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {fmtCad(s.price)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${
                          s.dayChangePct >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {fmtPct(s.dayChangePct)}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 font-semibold ${signalTextColor(s.signal)}`}>
                          {isBuySignal(s.signal) ? (
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          ) : isSellSignal(s.signal) ? (
                            <ArrowDownRight className="w-3.5 h-3.5" />
                          ) : (
                            <Minus className="w-3.5 h-3.5" />
                          )}
                          {s.signal}
                        </span>
                      </td>
                      <td className={`py-2 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${signalScoreTone(s.score)}`}>
                        {s.score > 0 ? `+${s.score}` : s.score}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {fmtCad(s.tradePlan.entryPrice)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        {fmtCad(s.tradePlan.stopLoss)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        {fmtCad(s.tradePlan.target1)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {s.rsi.toFixed(1)}
                      </td>
                      <td className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${s.rvol >= config.minRvol ? 'text-slate-900 dark:text-slate-100 font-semibold' : 'text-slate-500 dark:text-slate-400'}`}>
                        {s.rvol.toFixed(2)}x
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {s.tradePlan.suggestedShares}
                      </td>
                      <td className="py-2 pl-3 pr-4 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {s.tradePlan.action === 'Stand Aside' ? 'Wait for breakout' : interval === '1d' ? '09:45–10:15 ET' : '09:45–11:15 / 13:30–15:15'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
