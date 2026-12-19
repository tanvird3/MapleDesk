import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Moon, Sun } from 'lucide-react';
import JSZip from 'jszip';
import { DEFAULT_STRATEGY_CONFIG, lookupTickerMeta } from './shared/tsxUniverse';
import { analyzeStockBars, getTsxSessionPhase } from './shared/signalEngine';
import { generateShinyBundleFiles } from './shared/shinyGenerator';
import type {
  IntervalOption,
  MarketScanResponse,
  OhlcBar,
  StockSignal,
  StrategyConfig,
  TsxSessionPhase,
} from './shared/types';
import { SignalsView } from './components/SignalsView';
import { StrategyView } from './components/StrategyView';
import { BacktestView } from './components/BacktestView';
import { RsConnectView } from './components/RsConnectView';

type TabId = 'signals' | 'strategy' | 'backtest' | 'rsconnect';

const STORAGE_CONFIG_KEY = 'mapledesk_strategy_v1';
const STORAGE_THEME_KEY = 'mapledesk_theme_v1';

interface RawTickerData {
  symbol: string;
  currency: string;
  dataSource: 'live' | 'fallback';
  bars: OhlcBar[];
}

export default function App() {
  const [tab, setTab] = useState<TabId>('signals');
  const [interval, setIntervalOpt] = useState<IntervalOption>('5m');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light') return false;
      if (saved === 'dark') return true;
    } catch {
      // ignore
    }
    return true;
  });

  const [config, setConfig] = useState<StrategyConfig>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<StrategyConfig>;
        return {
          ...DEFAULT_STRATEGY_CONFIG,
          ...parsed,
          tickers:
            Array.isArray(parsed.tickers) && parsed.tickers.length > 0
              ? parsed.tickers
              : DEFAULT_STRATEGY_CONFIG.tickers,
        };
      }
    } catch {
      // ignore
    }
    return DEFAULT_STRATEGY_CONFIG;
  });

  const [rawMap, setRawMap] = useState<Record<string, RawTickerData>>({});
  const [dataSource, setDataSource] = useState<'live' | 'mixed' | 'fallback'>('live');
  const [notice, setNotice] = useState<string | undefined>(undefined);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSymbol, setSelectedSymbol] = useState<string | null>('RY.TO');
  const [addingTicker, setAddingTicker] = useState(false);
  const [tickerError, setTickerError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [sessionPhase, setSessionPhase] = useState<TsxSessionPhase>(() => getTsxSessionPhase());

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(STORAGE_THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Persist strategy config
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  // Update TSX session clock every 30s
  useEffect(() => {
    const id = window.setInterval(() => setSessionPhase(getTsxSessionPhase()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const tickersRef = useRef(config.tickers);
  tickersRef.current = config.tickers;

  const fetchScan = useCallback(
    async (iv: IntervalOption, force = false) => {
      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          interval: iv,
          tickers: tickersRef.current.join(','),
        });
        if (force) qs.set('force', '1');
        const resp = await fetch(`/api/tsx/scan?${qs.toString()}`);
        if (!resp.ok) {
          throw new Error(`Market scan failed (${resp.status})`);
        }
        const data = (await resp.json()) as MarketScanResponse;
        const nextMap: Record<string, RawTickerData> = {};
        for (const s of data.stocks) {
          nextMap[s.symbol] = {
            symbol: s.symbol,
            currency: s.currency,
            dataSource: s.dataSource,
            bars: s.bars.map((b) => ({
              time: b.time,
              iso: b.iso,
              label: b.label,
              sessionDate: b.sessionDate,
              open: b.open,
              high: b.high,
              low: b.low,
              close: b.close,
              volume: b.volume,
            })),
          };
        }
        setRawMap(nextMap);
        setDataSource(data.dataSource);
        setNotice(data.notice);
        setFetchedAt(data.fetchedAt);
        setSessionPhase(data.marketPhase);
        setSelectedSymbol((prev) =>
          prev && nextMap[prev] ? prev : data.stocks[0]?.symbol ?? null
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load TSX market data');
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void fetchScan(interval, false);
  }, [interval, fetchScan]);

  useEffect(() => {
    if (!autoRefresh) return;
    const ms = Math.max(30, config.refreshSeconds) * 1000;
    const id = window.setInterval(() => {
      void fetchScan(interval, true);
    }, ms);
    return () => window.clearInterval(id);
  }, [autoRefresh, config.refreshSeconds, interval, fetchScan]);

  // Recompute indicators & signals instantaneously whenever strategy config changes
  const stocks = useMemo<StockSignal[]>(() => {
    const out: StockSignal[] = [];
    for (const sym of config.tickers) {
      const raw = rawMap[sym];
      if (!raw || raw.bars.length === 0) continue;
      out.push(
        analyzeStockBars(
          lookupTickerMeta(sym),
          raw.bars,
          interval,
          config,
          raw.dataSource,
          raw.currency
        )
      );
    }
    return out;
  }, [rawMap, config, interval]);

  const handleAddTicker = async (rawSymbol: string) => {
    setTickerError(null);
    const cleaned = rawSymbol.trim().toUpperCase();
    const sym = cleaned.includes('.') ? cleaned : `${cleaned}.TO`;
    if (!/^[A-Z0-9.-]{1,12}$/.test(sym)) {
      setTickerError('Enter a valid Canadian ticker such as L.TO, MFC.TO, or HIVE.V.');
      return;
    }
    if (config.tickers.includes(sym)) {
      setSelectedSymbol(sym);
      return;
    }
    setAddingTicker(true);
    try {
      const resp = await fetch(
        `/api/tsx/quote?symbol=${encodeURIComponent(sym)}&interval=${interval}`
      );
      if (!resp.ok) {
        const body = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Failed to load ${sym}`);
      }
      const stock = (await resp.json()) as StockSignal;
      setRawMap((prev) => ({
        ...prev,
        [stock.symbol]: {
          symbol: stock.symbol,
          currency: stock.currency,
          dataSource: stock.dataSource,
          bars: stock.bars.map((b) => ({
            time: b.time,
            iso: b.iso,
            label: b.label,
            sessionDate: b.sessionDate,
            open: b.open,
            high: b.high,
            low: b.low,
            close: b.close,
            volume: b.volume,
          })),
        },
      }));
      setConfig((prev) => ({
        ...prev,
        tickers: prev.tickers.includes(stock.symbol)
          ? prev.tickers
          : [stock.symbol, ...prev.tickers],
      }));
      setSelectedSymbol(stock.symbol);
    } catch (err) {
      setTickerError(err instanceof Error ? err.message : `Unable to add ${sym}`);
    } finally {
      setAddingTicker(false);
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    try {
      const resp = await fetch('/api/shiny/bundle.zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      if (!resp.ok) throw new Error('Server ZIP export failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mapledesk-tsx-shiny-rsconnect.zip';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Client-side ZIP fallback so export always succeeds
      const files = generateShinyBundleFiles(config);
      const zip = new JSZip();
      const folder = zip.folder('mapledesk-tsx-shiny');
      for (const f of files) folder?.file(f.path, f.content);
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'mapledesk-tsx-shiny-rsconnect.zip';
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  const lastSyncLabel = fetchedAt
    ? new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Toronto',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(fetchedAt)) + ' ET'
    : 'Syncing…';

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F6F9] dark:bg-[#0B1016] text-slate-900 dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 bg-white/95 dark:bg-[#0E141D]/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-6">
        {/* Zone 1: Single text element wordmark */}
        <button
          type="button"
          onClick={() => setTab('signals')}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          MapleDesk
        </button>

        {/* Zone 2: 4 single-line navigation links */}
        <nav className="flex items-center gap-4 sm:gap-7 overflow-x-auto no-scrollbar" aria-label="Primary navigation">
          {([
            { id: 'signals', label: 'Signals' },
            { id: 'strategy', label: 'Strategy' },
            { id: 'backtest', label: 'Backtest' },
            { id: 'rsconnect', label: 'RStudio Connect' },
          ] as const).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`py-1 text-sm font-medium whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-600 text-slate-900 dark:text-slate-100'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <button
          type="button"
          onClick={handleDownloadZip}
          disabled={downloading}
          className="px-3.5 py-2 text-xs font-medium rounded-md bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{downloading ? 'Exporting…' : 'Download Shiny'}</span>
          <span className="sm:hidden">ZIP</span>
        </button>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        {error && (
          <div className="mb-4 px-4 py-3 rounded-lg bg-rose-50 dark:bg-rose-950/35 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void fetchScan(interval, true)}
              className="px-2.5 py-1 rounded border border-rose-300 dark:border-rose-700 font-medium hover:bg-rose-100 dark:hover:bg-rose-900/40 whitespace-nowrap cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {tab === 'signals' && (
          <SignalsView
            stocks={stocks}
            loading={loading}
            dataSource={dataSource}
            notice={notice}
            interval={interval}
            onIntervalChange={(iv) => setIntervalOpt(iv)}
            onRefresh={() => void fetchScan(interval, true)}
            onAddTicker={handleAddTicker}
            addingTicker={addingTicker}
            tickerError={tickerError}
            selectedSymbol={selectedSymbol}
            onSelectSymbol={setSelectedSymbol}
            config={config}
            sessionPhase={sessionPhase}
            autoRefresh={autoRefresh}
            onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
          />
        )}

        {tab === 'strategy' && (
          <StrategyView config={config} onChange={setConfig} />
        )}

        {tab === 'backtest' && (
          <BacktestView stocks={stocks} config={config} />
        )}

        {tab === 'rsconnect' && (
          <RsConnectView
            config={config}
            onDownloadZip={handleDownloadZip}
            downloading={downloading}
          />
        )}
      </main>

      {/* Quiet Footer */}
      <footer className="mt-8 border-t border-slate-200 dark:border-slate-800 bg-white/60 dark:bg-[#0E141D]/60">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div>
            MapleDesk TSX · Last scan <span className="font-mono tabular-nums">{lastSyncLabel}</span> · Technical research signals only, not investment advice.
          </div>
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer transition-colors"
          >
            {darkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            {darkMode ? 'Light Mode' : 'Dark Mode'}
          </button>
        </div>
      </footer>
    </div>
  );
}
