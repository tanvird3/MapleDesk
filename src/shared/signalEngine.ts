import type {
  BacktestResult,
  BacktestTrade,
  EquityPoint,
  FactorVote,
  IndicatorBar,
  IntervalOption,
  OhlcBar,
  SignalLabel,
  StockSignal,
  StrategyConfig,
  TradePlan,
  TsxSessionPhase,
  TsxTickerMeta,
} from './types';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

export function getTorontoParts(date: Date = new Date()): {
  dateStr: string;
  timeStr: string;
  hour: number;
  minute: number;
  weekday: string;
  minutesSinceMidnight: number;
} {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = dtf.formatToParts(date);
  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = Number(pick('hour')) % 24;
  const minute = Number(pick('minute'));
  const dateStr = `${pick('year')}-${pick('month')}-${pick('day')}`;
  const timeStr = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return {
    dateStr,
    timeStr,
    hour,
    minute,
    weekday: pick('weekday'),
    minutesSinceMidnight: hour * 60 + minute,
  };
}

export function getTsxSessionPhase(date: Date = new Date()): TsxSessionPhase {
  const p = getTorontoParts(date);
  const isWeekend = p.weekday === 'Sat' || p.weekday === 'Sun';
  const m = p.minutesSinceMidnight;

  if (isWeekend) {
    return {
      torontoTimeStr: `${p.weekday} ${p.timeStr} ET`,
      isOpen: false,
      phase: 'After Hours / Closed',
      guidance: 'TSX is closed for the weekend. Review setups, backtest parameters, and prepare Monday watchlists.',
      nextMilestone: 'Opens Mon 09:30 ET',
    };
  }
  if (m < 9 * 60 + 30) {
    return {
      torontoTimeStr: `${p.timeStr} ET`,
      isOpen: false,
      phase: 'Pre-Market',
      guidance: 'Map prior-day high/low and pre-market catalysts. Avoid entering orders before opening spreads tighten.',
      nextMilestone: 'Opening Bell 09:30 ET',
    };
  }
  if (m < 9 * 60 + 45) {
    return {
      torontoTimeStr: `${p.timeStr} ET`,
      isOpen: true,
      phase: 'Opening Volatility (Avoid)',
      guidance: 'Wide bid-ask spreads and fakeouts dominate the first 15 minutes. Wait for Opening Range to form.',
      nextMilestone: 'Prime Window 09:45 ET',
    };
  }
  if (m < 11 * 60 + 30) {
    return {
      torontoTimeStr: `${p.timeStr} ET`,
      isOpen: true,
      phase: 'Prime Momentum / ORB',
      guidance: 'Highest institutional volume and cleanest breakouts. Prioritize ORB + VWAP alignment with RVOL >= 1.2x.',
      nextMilestone: 'Midday Window 11:30 ET',
    };
  }
  if (m < 13 * 60 + 30) {
    return {
      torontoTimeStr: `${p.timeStr} ET`,
      isOpen: true,
      phase: 'Midday Chop (Caution)',
      guidance: 'Lower liquidity and frequent VWAP mean reversion. Cut size in half or wait for afternoon trend confirmation.',
      nextMilestone: 'Power Hour 13:30 ET',
    };
  }
  if (m < 15 * 60 + 45) {
    return {
      torontoTimeStr: `${p.timeStr} ET`,
      isOpen: true,
      phase: 'Power Hour',
      guidance: 'Institutional rebalancing drives afternoon trends. Focus on continuation trades above/below VWAP.',
      nextMilestone: 'Hard Flatten 15:45 ET',
    };
  }
  if (m < 16 * 60) {
    return {
      torontoTimeStr: `${p.timeStr} ET`,
      isOpen: true,
      phase: 'Closing Auction (Flatten)',
      guidance: 'Close all intraday positions before 15:55 ET to eliminate overnight gap risk.',
      nextMilestone: 'Market Close 16:00 ET',
    };
  }
  return {
    torontoTimeStr: `${p.timeStr} ET`,
    isOpen: false,
    phase: 'After Hours / Closed',
    guidance: 'Regular TSX session ended at 16:00 ET. Use closing bars to audit signals and refine tomorrow’s plan.',
    nextMilestone: 'Next Open 09:30 ET',
  };
}

export function calcEma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period || period < 1) return out;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function calcRsi(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (values.length <= period) return out;
  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export function calcAtr(bars: OhlcBar[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(bars.length).fill(null);
  if (bars.length <= period) return out;
  const trs: number[] = [];
  for (let i = 0; i < bars.length; i++) {
    if (i === 0) {
      trs.push(bars[i].high - bars[i].low);
    } else {
      const prevClose = bars[i - 1].close;
      trs.push(
        Math.max(
          bars[i].high - bars[i].low,
          Math.abs(bars[i].high - prevClose),
          Math.abs(bars[i].low - prevClose)
        )
      );
    }
  }
  let sum = 0;
  for (let i = 0; i < period; i++) sum += trs[i];
  let prev = sum / period;
  out[period - 1] = prev;
  for (let i = period; i < bars.length; i++) {
    prev = (prev * (period - 1) + trs[i]) / period;
    out[i] = prev;
  }
  return out;
}

export function calcMacd(values: number[]): {
  macd: (number | null)[];
  signal: (number | null)[];
  hist: (number | null)[];
} {
  const ema12 = calcEma(values, 12);
  const ema26 = calcEma(values, 26);
  const macd: (number | null)[] = new Array(values.length).fill(null);
  const compactMacd: number[] = [];
  const compactIdx: number[] = [];

  for (let i = 0; i < values.length; i++) {
    if (ema12[i] !== null && ema26[i] !== null) {
      const v = ema12[i]! - ema26[i]!;
      macd[i] = v;
      compactMacd.push(v);
      compactIdx.push(i);
    }
  }
  const signalCompact = calcEma(compactMacd, 9);
  const signal: (number | null)[] = new Array(values.length).fill(null);
  const hist: (number | null)[] = new Array(values.length).fill(null);
  for (let j = 0; j < compactIdx.length; j++) {
    const idx = compactIdx[j];
    const s = signalCompact[j];
    if (s !== null) {
      signal[idx] = s;
      hist[idx] = macd[idx]! - s;
    }
  }
  return { macd, signal, hist };
}

function classifyScore(score: number, cfg: StrategyConfig): SignalLabel {
  if (score >= cfg.strongBuyThreshold) return 'Strong Buy';
  if (score >= cfg.buyThreshold) return 'Buy';
  if (score <= cfg.strongSellThreshold) return 'Strong Sell';
  if (score <= cfg.sellThreshold) return 'Sell';
  return 'Hold';
}

function scoreBar(
  bar: {
    close: number;
    vwap: number | null;
    emaFast: number | null;
    emaSlow: number | null;
    emaTrend: number | null;
    rsi: number | null;
    macdHist: number | null;
    prevMacdHist: number | null;
    rvol: number | null;
    orbHigh: number | null;
    orbLow: number | null;
  },
  cfg: StrategyConfig
): { score: number; factors: FactorVote[] } {
  const factors: FactorVote[] = [];
  let rawScore = 0;

  // 1. VWAP Bias (max +/-25)
  if (bar.vwap !== null) {
    const pct = ((bar.close - bar.vwap) / bar.vwap) * 100;
    let pts = 0;
    let dir: FactorVote['direction'] = 'Neutral';
    let detail = 'Price trading right at session VWAP';
    if (pct > 0.15) {
      pts = pct > 0.6 ? 25 : 18;
      dir = 'Bullish';
      detail = `Price +${pct.toFixed(2)}% above VWAP (institutional buyers in control)`;
    } else if (pct < -0.15) {
      pts = pct < -0.6 ? -25 : -18;
      dir = 'Bearish';
      detail = `Price ${pct.toFixed(2)}% below VWAP (distribution pressure)`;
    }
    rawScore += pts;
    factors.push({
      name: 'VWAP Alignment',
      value: `$${bar.vwap.toFixed(2)}`,
      direction: dir,
      points: pts,
      maxPoints: 25,
      detail,
    });
  }

  // 2. EMA Trend Stack (max +/-20)
  if (bar.emaFast !== null && bar.emaSlow !== null) {
    let pts = 0;
    let dir: FactorVote['direction'] = 'Neutral';
    let detail = 'EMAs flat / intertwined';
    const aboveTrend = bar.emaTrend === null ? true : bar.close > bar.emaTrend;
    const belowTrend = bar.emaTrend === null ? true : bar.close < bar.emaTrend;

    if (bar.emaFast > bar.emaSlow) {
      pts = aboveTrend ? 20 : 10;
      dir = 'Bullish';
      detail = aboveTrend
        ? `EMA ${cfg.emaFast} > EMA ${cfg.emaSlow} above EMA ${cfg.emaTrend}`
        : `EMA ${cfg.emaFast} > EMA ${cfg.emaSlow} (counter-trend bounce)`;
    } else if (bar.emaFast < bar.emaSlow) {
      pts = belowTrend ? -20 : -10;
      dir = 'Bearish';
      detail = belowTrend
        ? `EMA ${cfg.emaFast} < EMA ${cfg.emaSlow} below EMA ${cfg.emaTrend}`
        : `EMA ${cfg.emaFast} < EMA ${cfg.emaSlow} (pullback within uptrend)`;
    }
    rawScore += pts;
    factors.push({
      name: `EMA ${cfg.emaFast}/${cfg.emaSlow}`,
      value: `${bar.emaFast.toFixed(2)} / ${bar.emaSlow.toFixed(2)}`,
      direction: dir,
      points: pts,
      maxPoints: 20,
      detail,
    });
  }

  // 3. RSI Momentum & Exhaustion (max +/-15)
  if (bar.rsi !== null) {
    let pts = 0;
    let dir: FactorVote['direction'] = 'Neutral';
    let detail = 'RSI in balanced mid-range';
    if (bar.rsi <= cfg.rsiOversold) {
      pts = 15;
      dir = 'Bullish';
      detail = `Oversold mean-reversion zone (<= ${cfg.rsiOversold})`;
    } else if (bar.rsi >= 52 && bar.rsi < cfg.rsiOverbought) {
      pts = 10;
      dir = 'Bullish';
      detail = 'Healthy upward momentum without exhaustion';
    } else if (bar.rsi >= cfg.rsiOverbought) {
      pts = -15;
      dir = 'Bearish';
      detail = `Overbought exhaustion zone (>= ${cfg.rsiOverbought})`;
    } else if (bar.rsi <= 48 && bar.rsi > cfg.rsiOversold) {
      pts = -10;
      dir = 'Bearish';
      detail = 'Weak downward momentum below midline 50';
    }
    rawScore += pts;
    factors.push({
      name: `RSI (${cfg.rsiPeriod})`,
      value: bar.rsi.toFixed(1),
      direction: dir,
      points: pts,
      maxPoints: 15,
      detail,
    });
  }

  // 4. MACD Histogram & Impulse (max +/-15)
  if (bar.macdHist !== null) {
    const rising = bar.prevMacdHist !== null && bar.macdHist > bar.prevMacdHist;
    const falling = bar.prevMacdHist !== null && bar.macdHist < bar.prevMacdHist;
    let pts = 0;
    let dir: FactorVote['direction'] = 'Neutral';
    let detail = 'MACD histogram flat';
    if (bar.macdHist > 0 && rising) {
      pts = 15;
      dir = 'Bullish';
      detail = 'Positive and expanding bullish impulse';
    } else if (bar.macdHist > 0) {
      pts = 7;
      dir = 'Bullish';
      detail = 'Positive MACD histogram (momentum moderating)';
    } else if (bar.macdHist < 0 && falling) {
      pts = -15;
      dir = 'Bearish';
      detail = 'Negative and expanding bearish impulse';
    } else if (bar.macdHist < 0) {
      pts = -7;
      dir = 'Bearish';
      detail = 'Negative MACD histogram (selling pressure easing)';
    }
    rawScore += pts;
    factors.push({
      name: 'MACD (12,26,9)',
      value: `${bar.macdHist >= 0 ? '+' : ''}${bar.macdHist.toFixed(3)}`,
      direction: dir,
      points: pts,
      maxPoints: 15,
      detail,
    });
  }

  // 5. Opening Range Breakout (max +/-15)
  if (bar.orbHigh !== null && bar.orbLow !== null) {
    let pts = 0;
    let dir: FactorVote['direction'] = 'Neutral';
    let detail = `Inside Opening Range ($${bar.orbLow.toFixed(2)}–$${bar.orbHigh.toFixed(2)})`;
    if (bar.close > bar.orbHigh) {
      pts = 15;
      dir = 'Bullish';
      detail = `Breakout above ${cfg.orbMinutes}m ORB High ($${bar.orbHigh.toFixed(2)})`;
    } else if (bar.close < bar.orbLow) {
      pts = -15;
      dir = 'Bearish';
      detail = `Breakdown below ${cfg.orbMinutes}m ORB Low ($${bar.orbLow.toFixed(2)})`;
    }
    rawScore += pts;
    factors.push({
      name: 'Opening Range',
      value: `${bar.orbLow.toFixed(2)}–${bar.orbHigh.toFixed(2)}`,
      direction: dir,
      points: pts,
      maxPoints: 15,
      detail,
    });
  }

  // 6. Relative Volume Confirmation (max +/-10)
  if (bar.rvol !== null) {
    const confirmed = bar.rvol >= cfg.minRvol;
    let pts = 0;
    let dir: FactorVote['direction'] = 'Neutral';
    let detail = `Average volume (${bar.rvol.toFixed(2)}x vs threshold ${cfg.minRvol.toFixed(1)}x)`;
    if (confirmed && rawScore > 0) {
      pts = 10;
      dir = 'Bullish';
      detail = `High RVOL (${bar.rvol.toFixed(2)}x) confirms buyer breakout`;
    } else if (confirmed && rawScore < 0) {
      pts = -10;
      dir = 'Bearish';
      detail = `High RVOL (${bar.rvol.toFixed(2)}x) confirms seller breakdown`;
    } else if (bar.rvol < 0.75) {
      detail = `Thin volume (${bar.rvol.toFixed(2)}x) — higher fakeout risk`;
    }
    rawScore += pts;
    factors.push({
      name: 'Relative Volume',
      value: `${bar.rvol.toFixed(2)}x`,
      direction: dir,
      points: pts,
      maxPoints: 10,
      detail,
    });
  }

  const clamped = Math.max(-100, Math.min(100, Math.round(rawScore)));
  return { score: clamped, factors };
}

export function buildIndicatorBars(
  rawBars: OhlcBar[],
  interval: IntervalOption,
  cfg: StrategyConfig
): IndicatorBar[] {
  const closes = rawBars.map((b) => b.close);
  const emaFastArr = calcEma(closes, cfg.emaFast);
  const emaSlowArr = calcEma(closes, cfg.emaSlow);
  const emaTrendArr = calcEma(closes, cfg.emaTrend);
  const rsiArr = calcRsi(closes, cfg.rsiPeriod);
  const atrArr = calcAtr(rawBars, cfg.atrPeriod);
  const macdObj = calcMacd(closes);

  const orbBarsNeeded = interval === '5m' ? Math.max(1, Math.round(cfg.orbMinutes / 5)) : interval === '15m' ? Math.max(1, Math.round(cfg.orbMinutes / 15)) : 0;

  let currentSession = '';
  let cumPV = 0;
  let cumV = 0;
  let cumP2V = 0;
  let sessionCount = 0;
  let orbHighRunning = -Infinity;
  let orbLowRunning = Infinity;
  let lockedOrbHigh: number | null = null;
  let lockedOrbLow: number | null = null;

  const out: IndicatorBar[] = [];

  for (let i = 0; i < rawBars.length; i++) {
    const b = rawBars[i];
    const tp = (b.high + b.low + b.close) / 3;
    const vol = Math.max(b.volume, 1);

    if (interval !== '1d') {
      if (b.sessionDate !== currentSession) {
        currentSession = b.sessionDate;
        cumPV = 0;
        cumV = 0;
        cumP2V = 0;
        sessionCount = 0;
        orbHighRunning = -Infinity;
        orbLowRunning = Infinity;
        lockedOrbHigh = null;
        lockedOrbLow = null;
      }
      cumPV += tp * vol;
      cumV += vol;
      cumP2V += tp * tp * vol;
      sessionCount++;

      if (sessionCount <= orbBarsNeeded) {
        orbHighRunning = Math.max(orbHighRunning, b.high);
        orbLowRunning = Math.min(orbLowRunning, b.low);
      }
      if (sessionCount >= orbBarsNeeded && orbBarsNeeded > 0) {
        lockedOrbHigh = orbHighRunning;
        lockedOrbLow = orbLowRunning;
      }
    } else {
      // Rolling 20-day anchor for daily VWAP approximation
      const start = Math.max(0, i - 19);
      cumPV = 0;
      cumV = 0;
      cumP2V = 0;
      for (let j = start; j <= i; j++) {
        const tpj = (rawBars[j].high + rawBars[j].low + rawBars[j].close) / 3;
        const vj = Math.max(rawBars[j].volume, 1);
        cumPV += tpj * vj;
        cumV += vj;
        cumP2V += tpj * tpj * vj;
      }
      lockedOrbHigh = i > 0 ? Math.max(...rawBars.slice(Math.max(0, i - 5), i).map((x) => x.high)) : null;
      lockedOrbLow = i > 0 ? Math.min(...rawBars.slice(Math.max(0, i - 5), i).map((x) => x.low)) : null;
    }

    const vwap = cumV > 0 ? cumPV / cumV : null;
    const variance = vwap !== null && cumV > 0 ? Math.max(0, cumP2V / cumV - vwap * vwap) : 0;
    const std = Math.sqrt(variance);

    // 20-bar rolling RVOL
    const volStart = Math.max(0, i - 20);
    const histVols = rawBars.slice(volStart, i).map((x) => x.volume);
    const avgVol = histVols.length > 0 ? histVols.reduce((a, c) => a + c, 0) / histVols.length : vol;
    const rvol = avgVol > 0 ? b.volume / avgVol : 1;

    const scored = scoreBar(
      {
        close: b.close,
        vwap,
        emaFast: emaFastArr[i],
        emaSlow: emaSlowArr[i],
        emaTrend: emaTrendArr[i],
        rsi: rsiArr[i],
        macdHist: macdObj.hist[i],
        prevMacdHist: i > 0 ? macdObj.hist[i - 1] : null,
        rvol,
        orbHigh: lockedOrbHigh,
        orbLow: lockedOrbLow,
      },
      cfg
    );

    out.push({
      ...b,
      vwap: vwap !== null ? round4(vwap) : null,
      vwapUpper1: vwap !== null ? round4(vwap + std) : null,
      vwapLower1: vwap !== null ? round4(vwap - std) : null,
      emaFast: emaFastArr[i] !== null ? round4(emaFastArr[i]!) : null,
      emaSlow: emaSlowArr[i] !== null ? round4(emaSlowArr[i]!) : null,
      emaTrend: emaTrendArr[i] !== null ? round4(emaTrendArr[i]!) : null,
      rsi: rsiArr[i] !== null ? round2(rsiArr[i]!) : null,
      macd: macdObj.macd[i] !== null ? round4(macdObj.macd[i]!) : null,
      macdSignal: macdObj.signal[i] !== null ? round4(macdObj.signal[i]!) : null,
      macdHist: macdObj.hist[i] !== null ? round4(macdObj.hist[i]!) : null,
      atr: atrArr[i] !== null ? round4(atrArr[i]!) : null,
      rvol: round2(rvol),
      orbHigh: lockedOrbHigh !== null ? round4(lockedOrbHigh) : null,
      orbLow: lockedOrbLow !== null ? round4(lockedOrbLow) : null,
      barScore: scored.score,
      barSignal: classifyScore(scored.score, cfg),
    });
  }

  return out;
}

export function buildTradePlan(
  lastBar: IndicatorBar,
  signal: SignalLabel,
  cfg: StrategyConfig,
  interval: IntervalOption
): TradePlan {
  const price = lastBar.close;
  const fallbackAtr = price * 0.008;
  const atr = lastBar.atr && lastBar.atr > 0 ? lastBar.atr : fallbackAtr;
  const rawRisk = Math.max(atr * cfg.atrStopMult, price * 0.0025);
  const maxRiskCad = cfg.capitalCad * (cfg.riskPerTradePct / 100);
  const maxSharesByCapital = Math.max(1, Math.floor((cfg.capitalCad * 0.35) / price));
  const rawShares = Math.floor(maxRiskCad / rawRisk);
  const suggestedShares = Math.max(0, Math.min(rawShares, maxSharesByCapital));

  const isBuy = signal === 'Strong Buy' || signal === 'Buy';
  const isSell = signal === 'Strong Sell' || signal === 'Sell';

  if (isBuy) {
    const entry = round2(price);
    const stopLoss = round2(entry - rawRisk);
    const target1 = round2(entry + rawRisk * cfg.tp1RMult);
    const target2 = round2(entry + rawRisk * cfg.tp2RMult);
    const orbRef = lastBar.orbHigh !== null ? `$${lastBar.orbHigh.toFixed(2)}` : `$${(lastBar.vwap ?? price).toFixed(2)}`;
    return {
      action: 'Buy Long',
      entryPrice: entry,
      triggerCondition:
        lastBar.orbHigh !== null && price > lastBar.orbHigh
          ? `Hold above ORB High (${orbRef}) & VWAP ($${(lastBar.vwap ?? price).toFixed(2)}) on RVOL >= ${cfg.minRvol.toFixed(1)}x`
          : `Reclaim VWAP ($${(lastBar.vwap ?? price).toFixed(2)}) with ${cfg.emaFast}-EMA curl above ${cfg.emaSlow}-EMA`,
      timingWindow: interval === '1d' ? 'Close/Open confirmation (09:45–10:15 ET)' : '09:45–11:15 ET or 13:30–15:15 ET',
      avoidWindow: '09:30–09:45 ET spreads · 12:00–13:15 ET midday chop',
      hardExitTime: `${cfg.hardFlattenTime} ET (TSX Intraday Flatten)`,
      stopLoss,
      target1,
      target2,
      riskPerShare: round2(rawRisk),
      rewardToRisk1: cfg.tp1RMult,
      rewardToRisk2: cfg.tp2RMult,
      suggestedShares,
      positionValueCad: round2(suggestedShares * entry),
      maxRiskCad: round2(suggestedShares * rawRisk),
      expectedProfitT1Cad: round2(suggestedShares * rawRisk * cfg.tp1RMult),
      expectedProfitT2Cad: round2(suggestedShares * rawRisk * cfg.tp2RMult),
    };
  }

  if (isSell) {
    const entry = round2(price);
    const stopLoss = round2(entry + rawRisk);
    const target1 = round2(Math.max(0.01, entry - rawRisk * cfg.tp1RMult));
    const target2 = round2(Math.max(0.01, entry - rawRisk * cfg.tp2RMult));
    const orbRef = lastBar.orbLow !== null ? `$${lastBar.orbLow.toFixed(2)}` : `$${(lastBar.vwap ?? price).toFixed(2)}`;
    return {
      action: cfg.allowShort ? 'Sell Short' : 'Stand Aside',
      entryPrice: entry,
      triggerCondition:
        cfg.allowShort
          ? lastBar.orbLow !== null && price < lastBar.orbLow
            ? `Rejection below ORB Low (${orbRef}) & VWAP ($${(lastBar.vwap ?? price).toFixed(2)})`
            : `Failed VWAP bounce ($${(lastBar.vwap ?? price).toFixed(2)}) with ${cfg.emaFast}-EMA below ${cfg.emaSlow}-EMA`
          : 'Exit existing longs; shorting disabled in strategy settings',
      timingWindow: interval === '1d' ? 'Close/Open confirmation (09:45–10:15 ET)' : '09:45–11:15 ET or 13:30–15:15 ET',
      avoidWindow: '09:30–09:45 ET squeezes · 12:00–13:15 ET lunch drift',
      hardExitTime: `${cfg.hardFlattenTime} ET (TSX Intraday Flatten)`,
      stopLoss,
      target1,
      target2,
      riskPerShare: round2(rawRisk),
      rewardToRisk1: cfg.tp1RMult,
      rewardToRisk2: cfg.tp2RMult,
      suggestedShares: cfg.allowShort ? suggestedShares : 0,
      positionValueCad: cfg.allowShort ? round2(suggestedShares * entry) : 0,
      maxRiskCad: cfg.allowShort ? round2(suggestedShares * rawRisk) : 0,
      expectedProfitT1Cad: cfg.allowShort ? round2(suggestedShares * rawRisk * cfg.tp1RMult) : 0,
      expectedProfitT2Cad: cfg.allowShort ? round2(suggestedShares * rawRisk * cfg.tp2RMult) : 0,
    };
  }

  return {
    action: 'Stand Aside',
    entryPrice: round2(price),
    triggerCondition: `Wait for decisive close above $${(lastBar.orbHigh ?? price + rawRisk * 0.5).toFixed(2)} (Long) or below $${(lastBar.orbLow ?? price - rawRisk * 0.5).toFixed(2)} (Short)`,
    timingWindow: 'Monitor 09:45–11:15 ET & 13:30–15:15 ET',
    avoidWindow: 'Do not force trades inside VWAP equilibrium band',
    hardExitTime: `${cfg.hardFlattenTime} ET`,
    stopLoss: round2(price - rawRisk),
    target1: round2(price + rawRisk * cfg.tp1RMult),
    target2: round2(price + rawRisk * cfg.tp2RMult),
    riskPerShare: round2(rawRisk),
    rewardToRisk1: cfg.tp1RMult,
    rewardToRisk2: cfg.tp2RMult,
    suggestedShares: 0,
    positionValueCad: 0,
    maxRiskCad: 0,
    expectedProfitT1Cad: 0,
    expectedProfitT2Cad: 0,
  };
}

export function analyzeStockBars(
  meta: TsxTickerMeta,
  rawBars: OhlcBar[],
  interval: IntervalOption,
  cfg: StrategyConfig,
  dataSource: 'live' | 'fallback',
  currency = 'CAD'
): StockSignal {
  const indicatorBars = buildIndicatorBars(rawBars, interval, cfg);
  const last = indicatorBars[indicatorBars.length - 1];
  const prevBar = indicatorBars.length > 1 ? indicatorBars[indicatorBars.length - 2] : last;

  // Determine prior session close
  const lastSession = last.sessionDate;
  const priorSessionBars = indicatorBars.filter((b) => b.sessionDate !== lastSession);
  const prevClose =
    interval === '1d'
      ? prevBar.close
      : priorSessionBars.length > 0
      ? priorSessionBars[priorSessionBars.length - 1].close
      : indicatorBars[0].open;

  const sessionBars =
    interval === '1d' ? [last] : indicatorBars.filter((b) => b.sessionDate === lastSession);
  const dayHigh = Math.max(...sessionBars.map((b) => b.high));
  const dayLow = Math.min(...sessionBars.map((b) => b.low));
  const volume = sessionBars.reduce((acc, b) => acc + b.volume, 0);

  const scored = scoreBar(
    {
      close: last.close,
      vwap: last.vwap,
      emaFast: last.emaFast,
      emaSlow: last.emaSlow,
      emaTrend: last.emaTrend,
      rsi: last.rsi,
      macdHist: last.macdHist,
      prevMacdHist: prevBar.macdHist,
      rvol: last.rvol,
      orbHigh: last.orbHigh,
      orbLow: last.orbLow,
    },
    cfg
  );

  const signal = classifyScore(scored.score, cfg);
  const absScore = Math.abs(scored.score);
  const conviction: StockSignal['conviction'] =
    absScore >= 55 ? 'High' : absScore >= 25 ? 'Moderate' : 'Low';
  const tradePlan = buildTradePlan(last, signal, cfg, interval);

  const dayChange = round2(last.close - prevClose);
  const dayChangePct = prevClose > 0 ? round2((dayChange / prevClose) * 100) : 0;

  let summary = '';
  if (signal === 'Strong Buy' || signal === 'Buy') {
    summary = `Bullish confluence (${scored.score > 0 ? '+' : ''}${scored.score}): ${last.close >= (last.vwap ?? 0) ? 'above' : 'near'} VWAP with EMA ${cfg.emaFast}/${cfg.emaSlow} momentum. Enter only inside prime TSX windows with ${cfg.atrStopMult}× ATR stop.`;
  } else if (signal === 'Strong Sell' || signal === 'Sell') {
    summary = `Bearish confluence (${scored.score}): trading ${last.close <= (last.vwap ?? Infinity) ? 'below' : 'near'} VWAP with downside momentum. ${cfg.allowShort ? 'Favor breakdown shorts' : 'Protect profits / avoid longs'} with strict ATR stop.`;
  } else {
    summary = `Mixed intraday signals (${scored.score > 0 ? '+' : ''}${scored.score}): wait for price to escape Opening Range or reclaim VWAP on higher relative volume before risking capital.`;
  }

  return {
    symbol: meta.symbol,
    name: meta.name,
    sector: meta.sector,
    exchange: meta.exchange,
    interval,
    dataSource,
    lastUpdated: new Date().toISOString(),
    currency,
    price: round2(last.close),
    prevClose: round2(prevClose),
    dayChange,
    dayChangePct,
    dayHigh: round2(dayHigh),
    dayLow: round2(dayLow),
    volume,
    vwap: round2(last.vwap ?? last.close),
    emaFast: round2(last.emaFast ?? last.close),
    emaSlow: round2(last.emaSlow ?? last.close),
    emaTrend: round2(last.emaTrend ?? last.close),
    rsi: round2(last.rsi ?? 50),
    macdHist: round4(last.macdHist ?? 0),
    atr: round2(last.atr ?? last.close * 0.008),
    rvol: round2(last.rvol ?? 1),
    orbHigh: last.orbHigh !== null ? round2(last.orbHigh) : null,
    orbLow: last.orbLow !== null ? round2(last.orbLow) : null,
    signal,
    score: scored.score,
    conviction,
    summary,
    factors: scored.factors,
    tradePlan,
    bars: indicatorBars,
  };
}

export function runBacktest(stocks: StockSignal[], cfg: StrategyConfig): BacktestResult {
  const initialCapital = cfg.capitalCad;
  let equity = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdownPct = 0;

  const trades: BacktestTrade[] = [];
  const rawEvents: { time: number; label: string; pnl: number; benchRet: number }[] = [];

  for (const stock of stocks) {
    const bars = stock.bars;
    if (bars.length < 35) continue;

    let inPos: {
      dir: 'Long' | 'Short';
      entryIdx: number;
      entryTime: string;
      entryTimeSec: number;
      entryPrice: number;
      stop: number;
      target: number;
      shares: number;
      riskPerShare: number;
    } | null = null;

    const firstClose = bars[25].close;
    const lastClose = bars[bars.length - 1].close;
    const stockBenchRet = firstClose > 0 ? (lastClose - firstClose) / firstClose : 0;

    for (let i = 26; i < bars.length; i++) {
      const b = bars[i];
      const nextSessionChange =
        stock.interval !== '1d' && i + 1 < bars.length && bars[i + 1].sessionDate !== b.sessionDate;
      const isLastBar = i === bars.length - 1;

      if (inPos) {
        let exitPrice: number | null = null;
        let exitReason: BacktestTrade['exitReason'] | null = null;

        if (inPos.dir === 'Long') {
          if (b.low <= inPos.stop) {
            exitPrice = inPos.stop;
            exitReason = 'Stop Loss';
          } else if (b.high >= inPos.target) {
            exitPrice = inPos.target;
            exitReason = 'Target Hit';
          } else if (b.barScore <= cfg.sellThreshold) {
            exitPrice = b.close;
            exitReason = 'Signal Reversal';
          } else if (nextSessionChange || isLastBar) {
            exitPrice = b.close;
            exitReason = 'End of Session';
          }
        } else {
          if (b.high >= inPos.stop) {
            exitPrice = inPos.stop;
            exitReason = 'Stop Loss';
          } else if (b.low <= inPos.target) {
            exitPrice = inPos.target;
            exitReason = 'Target Hit';
          } else if (b.barScore >= cfg.buyThreshold) {
            exitPrice = b.close;
            exitReason = 'Signal Reversal';
          } else if (nextSessionChange || isLastBar) {
            exitPrice = b.close;
            exitReason = 'End of Session';
          }
        }

        if (exitPrice !== null && exitReason !== null) {
          const pnlPerShare =
            inPos.dir === 'Long' ? exitPrice - inPos.entryPrice : inPos.entryPrice - exitPrice;
          const grossPnl = pnlPerShare * inPos.shares;
          // Model modest Canadian brokerage / ECN slippage ($0.01/share each way)
          const commission = Math.min(9.95, Math.max(1.0, inPos.shares * 0.01)) * 2;
          const pnlCad = round2(grossPnl - commission);
          const returnPct = round2((pnlPerShare / inPos.entryPrice) * 100);
          const rMultiple = inPos.riskPerShare > 0 ? round2(pnlPerShare / inPos.riskPerShare) : 0;

          trades.push({
            id: `${stock.symbol}-${i}`,
            symbol: stock.symbol,
            direction: inPos.dir,
            entryTime: inPos.entryTime,
            exitTime: b.label,
            entryPrice: round2(inPos.entryPrice),
            exitPrice: round2(exitPrice),
            stopLoss: round2(inPos.stop),
            target: round2(inPos.target),
            shares: inPos.shares,
            exitReason,
            pnlCad,
            returnPct,
            rMultiple,
            holdBars: i - inPos.entryIdx,
          });
          rawEvents.push({ time: b.time, label: b.label, pnl: pnlCad, benchRet: stockBenchRet });
          inPos = null;
        }
        continue;
      }

      if (nextSessionChange || isLastBar) continue;
      const atr = b.atr && b.atr > 0 ? b.atr : b.close * 0.008;
      const riskPerShare = Math.max(atr * cfg.atrStopMult, b.close * 0.0025);
      const riskBudget = initialCapital * (cfg.riskPerTradePct / 100);
      const shares = Math.max(
        1,
        Math.min(Math.floor(riskBudget / riskPerShare), Math.floor((initialCapital * 0.25) / b.close))
      );

      if (b.barScore >= cfg.buyThreshold) {
        inPos = {
          dir: 'Long',
          entryIdx: i,
          entryTime: b.label,
          entryTimeSec: b.time,
          entryPrice: b.close,
          stop: b.close - riskPerShare,
          target: b.close + riskPerShare * cfg.tp1RMult,
          shares,
          riskPerShare,
        };
      } else if (cfg.allowShort && b.barScore <= cfg.sellThreshold) {
        inPos = {
          dir: 'Short',
          entryIdx: i,
          entryTime: b.label,
          entryTimeSec: b.time,
          entryPrice: b.close,
          stop: b.close + riskPerShare,
          target: Math.max(0.01, b.close - riskPerShare * cfg.tp1RMult),
          shares,
          riskPerShare,
        };
      }
    }
  }

  rawEvents.sort((a, b) => a.time - b.time);

  const avgBenchRet =
    stocks.length > 0
      ? stocks.reduce((acc, s) => {
          if (s.bars.length < 26) return acc;
          const f = s.bars[25].close;
          const l = s.bars[s.bars.length - 1].close;
          return acc + (f > 0 ? (l - f) / f : 0);
        }, 0) / stocks.length
      : 0;

  const equityCurve: EquityPoint[] = [
    { index: 0, label: 'Start', equity: round2(initialCapital), benchmark: round2(initialCapital), drawdownPct: 0 },
  ];

  rawEvents.forEach((ev, idx) => {
    equity += ev.pnl;
    if (equity > peakEquity) peakEquity = equity;
    const dd = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdownPct) maxDrawdownPct = dd;
    const benchProgress = (idx + 1) / Math.max(1, rawEvents.length);
    equityCurve.push({
      index: idx + 1,
      label: ev.label,
      equity: round2(equity),
      benchmark: round2(initialCapital * (1 + avgBenchRet * benchProgress)),
      drawdownPct: round2(dd),
    });
  });

  const winningTrades = trades.filter((t) => t.pnlCad > 0);
  const losingTrades = trades.filter((t) => t.pnlCad <= 0);
  const grossWin = winningTrades.reduce((a, t) => a + t.pnlCad, 0);
  const grossLoss = Math.abs(losingTrades.reduce((a, t) => a + t.pnlCad, 0));
  const netPnlCad = round2(equity - initialCapital);

  return {
    trades: trades.slice().reverse(),
    equityCurve,
    initialCapital,
    finalEquity: round2(equity),
    netPnlCad,
    netReturnPct: round2((netPnlCad / initialCapital) * 100),
    benchmarkReturnPct: round2(avgBenchRet * 100),
    winRatePct: trades.length > 0 ? round2((winningTrades.length / trades.length) * 100) : 0,
    profitFactor: grossLoss > 0 ? round2(grossWin / grossLoss) : grossWin > 0 ? 9.99 : 0,
    maxDrawdownPct: round2(maxDrawdownPct),
    totalTrades: trades.length,
    winningTrades: winningTrades.length,
    losingTrades: losingTrades.length,
    avgRMultiple:
      trades.length > 0
        ? round2(trades.reduce((a, t) => a + t.rMultiple, 0) / trades.length)
        : 0,
    avgHoldBars:
      trades.length > 0
        ? round2(trades.reduce((a, t) => a + t.holdBars, 0) / trades.length)
        : 0,
  };
}
