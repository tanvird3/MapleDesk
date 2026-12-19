import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import JSZip from 'jszip';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_STRATEGY_CONFIG, lookupTickerMeta } from './src/shared/tsxUniverse.js';
import {
  analyzeStockBars,
  getTorontoParts,
  getTsxSessionPhase,
} from './src/shared/signalEngine.js';
import { generateShinyBundleFiles } from './src/shared/shinyGenerator.js';
import type {
  IntervalOption,
  MarketScanResponse,
  OhlcBar,
  StockSignal,
  StrategyConfig,
} from './src/shared/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
app.use(express.json({ limit: '1mb' }));

// Simple in-memory cache (45 seconds TTL) for Yahoo Finance intraday bars
interface CacheEntry {
  bars: OhlcBar[];
  source: 'live' | 'fallback';
  currency: string;
  fetchedAt: number;
}
const barCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 45_000;

function formatBarLabel(unixSec: number, interval: IntervalOption): { label: string; sessionDate: string } {
  const d = new Date(unixSec * 1000);
  const parts = getTorontoParts(d);
  if (interval === '1d') {
    const label = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Toronto',
      month: 'short',
      day: '2-digit',
    }).format(d);
    return { label, sessionDate: parts.dateStr };
  }
  const md = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    month: 'short',
    day: '2-digit',
  }).format(d);
  return { label: `${md} ${parts.timeStr}`, sessionDate: parts.dateStr };
}

// Deterministic seeded pseudo-random helper for fallback demo bars
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateFallbackBars(symbol: string, basePrice: number, interval: IntervalOption): OhlcBar[] {
  const seedBase = symbol.split('').reduce((acc, ch) => acc + ch.charCodeAt(0) * 31, 0);
  const todayKey = getTorontoParts(new Date()).dateStr.replace(/-/g, '');
  const rng = mulberry32(seedBase + Number(todayKey));

  const bars: OhlcBar[] = [];
  const stepSec = interval === '5m' ? 300 : interval === '15m' ? 900 : 86400;

  // Build 2 recent trading sessions for intraday, or 100 daily bars
  const sessionBias = (rng() - 0.48) * 0.00055; // mix of bullish, neutral, and bearish symbols
  const wavePhase = rng() * Math.PI * 2;
  const volScale = symbol === 'SHOP.TO' || symbol === 'AEM.TO' ? 0.0046 : symbol === 'XIU.TO' || symbol === 'ENB.TO' ? 0.0019 : 0.0028;

  let price = basePrice * (0.985 + rng() * 0.03);
  const now = new Date();
  const anchorMidnightUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 14, 30, 0) / 1000;

  if (interval === '1d') {
    const count = 95;
    for (let i = count; i >= 1; i--) {
      const t = anchorMidnightUtc - i * 86400;
      const d = new Date(t * 1000);
      const day = d.getUTCDay();
      if (day === 0 || day === 6) continue;
      const r = sessionBias * 4 + (rng() - 0.49) * volScale * 4.5 + Math.sin(i / 6 + wavePhase) * volScale * 1.4;
      const open = price;
      const close = Math.max(1, open * (1 + r));
      const wick = Math.abs((rng() - 0.2) * volScale * 3.5) * open;
      const high = Math.max(open, close) + wick * 0.6;
      const low = Math.max(0.5, Math.min(open, close) - wick * 0.6);
      const meta = lookupTickerMeta(symbol);
      const volume = Math.round(meta.avgDailyVolumeM * 1_000_000 * (0.7 + rng() * 0.75));
      const { label, sessionDate } = formatBarLabel(t, interval);
      bars.push({
        time: t,
        iso: new Date(t * 1000).toISOString(),
        label,
        sessionDate,
        open: Math.round(open * 100) / 100,
        high: Math.round(high * 100) / 100,
        low: Math.round(low * 100) / 100,
        close: Math.round(close * 100) / 100,
        volume,
      });
      price = close;
    }
    return bars;
  }

  // Intraday: generate 2 full TSX sessions (09:30 to 16:00 ET = 390 minutes)
  const barsPerDay = Math.floor(390 / (interval === '5m' ? 5 : 15));
  const sessionOffsets = [2, 1];
  // Shift backwards if today is weekend
  let refDate = new Date(anchorMidnightUtc * 1000);
  while (refDate.getUTCDay() === 0 || refDate.getUTCDay() === 6) {
    refDate = new Date(refDate.getTime() - 86400 * 1000);
  }
  const baseDaySec = Math.floor(refDate.getTime() / 1000);

  for (const offsetDays of sessionOffsets) {
    let daySec = baseDaySec - offsetDays * 86400;
    while (new Date(daySec * 1000).getUTCDay() === 0 || new Date(daySec * 1000).getUTCDay() === 6) {
      daySec -= 86400;
    }
    const dayDrift = offsetDays === 1 ? sessionBias : (rng() - 0.5) * 0.00035;
    for (let j = 0; j < barsPerDay; j++) {
      const t = daySec + j * stepSec;
      const uShape = 1.65 - 0.9 * Math.sin((j / barsPerDay) * Math.PI); // heavier volume at open & close
      const cycle = Math.sin(j / 7 + wavePhase) * volScale * 0.55;
      const r = dayDrift + cycle + (rng() - 0.5) * volScale * 1.9;
      const open = price;
      const close = Math.max(1, open * (1 + r));
      const wickUp = Math.abs(rng() * volScale * 0.95) * open;
      const wickDn = Math.abs(rng() * volScale * 0.95) * open;
      const high = Math.max(open, close) + wickUp;
      const low = Math.max(0.5, Math.min(open, close) - wickDn);
      const meta = lookupTickerMeta(symbol);
      const baseBarVol = (meta.avgDailyVolumeM * 1_000_000) / barsPerDay;
      const volume = Math.round(baseBarVol * uShape * (0.6 + rng() * 1.1));
      const { label, sessionDate } = formatBarLabel(t, interval);
      bars.push({
        time: t,
        iso: new Date(t * 1000).toISOString(),
        label,
        sessionDate,
        open: Math.round(open * 100) / 100,
        high: Math.round(high * 100) / 100,
        low: Math.round(low * 100) / 100,
        close: Math.round(close * 100) / 100,
        volume: Math.max(100, volume),
      });
      price = close;
    }
  }
  return bars;
}

async function fetchYahooBars(
  symbol: string,
  interval: IntervalOption
): Promise<{ bars: OhlcBar[]; currency: string } | null> {
  const range = interval === '5m' ? '5d' : interval === '15m' ? '10d' : '6mo';
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?interval=${interval}&range=${range}&includePrePost=false`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5500);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MapleDesk-TSX/1.0',
        Accept: 'application/json',
      },
    });
    if (!resp.ok) return null;
    const json = (await resp.json()) as {
      chart?: {
        result?: Array<{
          meta?: { currency?: string };
          timestamp?: number[];
          indicators?: {
            quote?: Array<{
              open?: Array<number | null>;
              high?: Array<number | null>;
              low?: Array<number | null>;
              close?: Array<number | null>;
              volume?: Array<number | null>;
            }>;
          };
        }>;
      };
    };
    const res = json.chart?.result?.[0];
    const ts = res?.timestamp;
    const q = res?.indicators?.quote?.[0];
    if (!ts || !q || !q.close || ts.length < 30) return null;

    const bars: OhlcBar[] = [];
    for (let i = 0; i < ts.length; i++) {
      const o = q.open?.[i];
      const h = q.high?.[i];
      const l = q.low?.[i];
      const c = q.close?.[i];
      const v = q.volume?.[i];
      if (o == null || h == null || l == null || c == null || !Number.isFinite(c)) continue;
      const { label, sessionDate } = formatBarLabel(ts[i], interval);
      bars.push({
        time: ts[i],
        iso: new Date(ts[i] * 1000).toISOString(),
        label,
        sessionDate,
        open: o,
        high: h,
        low: l,
        close: c,
        volume: v && v > 0 ? v : 100,
      });
    }
    if (bars.length < 30) return null;
    return { bars, currency: res?.meta?.currency ?? 'CAD' };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}

async function getBarsCached(
  symbol: string,
  interval: IntervalOption,
  forceRefresh = false
): Promise<CacheEntry> {
  const key = `${symbol}:${interval}`;
  const cached = barCache.get(key);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached;
  }

  const live = await fetchYahooBars(symbol, interval);
  if (live) {
    const entry: CacheEntry = {
      bars: live.bars,
      source: 'live',
      currency: live.currency,
      fetchedAt: Date.now(),
    };
    barCache.set(key, entry);
    return entry;
  }

  const meta = lookupTickerMeta(symbol);
  const entry: CacheEntry = {
    bars: generateFallbackBars(symbol, meta.basePrice ?? 40, interval),
    source: 'fallback',
    currency: 'CAD',
    fetchedAt: Date.now(),
  };
  barCache.set(key, entry);
  return entry;
}

function sanitizeInterval(raw: unknown): IntervalOption {
  if (raw === '15m' || raw === '1d') return raw;
  return '5m';
}

function sanitizeSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!/^[A-Z0-9.-]{1,12}$/.test(cleaned)) return null;
  return cleaned.includes('.') ? cleaned : `${cleaned}.TO`;
}

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

// Full TSX basket scan
app.get('/api/tsx/scan', async (req: Request, res: Response) => {
  try {
    const interval = sanitizeInterval(req.query.interval);
    const force = req.query.force === '1';
    const rawTickers = typeof req.query.tickers === 'string' ? req.query.tickers : '';
    const requested = rawTickers
      ? rawTickers
          .split(',')
          .map(sanitizeSymbol)
          .filter((s): s is string => s !== null)
          .slice(0, 30)
      : DEFAULT_STRATEGY_CONFIG.tickers;

    const uniqueSymbols = Array.from(new Set(requested));
    const entries = await Promise.all(
      uniqueSymbols.map(async (sym) => ({
        sym,
        data: await getBarsCached(sym, interval, force),
      }))
    );

    const stocks: StockSignal[] = entries.map(({ sym, data }) =>
      analyzeStockBars(
        lookupTickerMeta(sym),
        data.bars,
        interval,
        DEFAULT_STRATEGY_CONFIG,
        data.source,
        data.currency
      )
    );

    const liveCount = stocks.filter((s) => s.dataSource === 'live').length;
    const dataSource: MarketScanResponse['dataSource'] =
      liveCount === stocks.length ? 'live' : liveCount === 0 ? 'fallback' : 'mixed';

    const payload: MarketScanResponse = {
      stocks,
      dataSource,
      interval,
      fetchedAt: new Date().toISOString(),
      marketPhase: getTsxSessionPhase(),
      notice:
        dataSource === 'fallback'
          ? 'Live Yahoo Finance feed is unreachable from this server right now; showing deterministic TSX simulated bars so all charts, signals, and strategy tools remain interactive.'
          : dataSource === 'mixed'
          ? `Loaded ${liveCount} of ${stocks.length} tickers live from Yahoo Finance; remaining tickers use simulated fallback bars.`
          : undefined,
    };
    res.json(payload);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to scan TSX universe',
    });
  }
});

// Single custom TSX/TSXV symbol fetch
app.get('/api/tsx/quote', async (req: Request, res: Response) => {
  try {
    const sym = sanitizeSymbol(req.query.symbol);
    if (!sym) {
      res.status(400).json({ error: 'Invalid ticker symbol. Use e.g. RY.TO or SHOP.TO.' });
      return;
    }
    const interval = sanitizeInterval(req.query.interval);
    const data = await getBarsCached(sym, interval, req.query.force === '1');
    const analyzed = analyzeStockBars(
      lookupTickerMeta(sym),
      data.bars,
      interval,
      DEFAULT_STRATEGY_CONFIG,
      data.source,
      data.currency
    );
    res.json(analyzed);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to fetch ticker',
    });
  }
});

// Download ready-to-deploy RStudio Connect Shiny bundle (.zip)
app.post('/api/shiny/bundle.zip', async (req: Request, res: Response) => {
  try {
    const body = (req.body ?? {}) as Partial<StrategyConfig>;
    const cfg: StrategyConfig = {
      ...DEFAULT_STRATEGY_CONFIG,
      ...body,
      capitalCad: Math.max(1000, Number(body.capitalCad ?? DEFAULT_STRATEGY_CONFIG.capitalCad)),
      riskPerTradePct: Math.min(5, Math.max(0.1, Number(body.riskPerTradePct ?? DEFAULT_STRATEGY_CONFIG.riskPerTradePct))),
      tickers:
        Array.isArray(body.tickers) && body.tickers.length > 0
          ? body.tickers.map(sanitizeSymbol).filter((s): s is string => s !== null).slice(0, 40)
          : DEFAULT_STRATEGY_CONFIG.tickers,
    };

    const files = generateShinyBundleFiles(cfg);
    const zip = new JSZip();
    const folder = zip.folder('mapledesk-tsx-shiny');
    for (const f of files) {
      folder?.file(f.path, f.content);
    }

    const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="mapledesk-tsx-shiny-rsconnect.zip"');
    res.send(buffer);
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate Shiny bundle',
    });
  }
});

async function start() {
  const isBundledProd =
    process.env.NODE_ENV === 'production' ||
    path.basename(__filename) === 'server.js';
  if (!isBundledProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MapleDesk TSX server listening on http://localhost:${PORT}`);
  });
}

start();
