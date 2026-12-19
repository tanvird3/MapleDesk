export type SignalLabel =
  | 'Strong Buy'
  | 'Buy'
  | 'Hold'
  | 'Sell'
  | 'Strong Sell';

export type IntervalOption = '5m' | '15m' | '1d';

export type SectorName =
  | 'Financials'
  | 'Energy'
  | 'Technology'
  | 'Industrials'
  | 'Materials'
  | 'Consumer'
  | 'Telecom'
  | 'ETF';

export interface TsxTickerMeta {
  symbol: string;
  name: string;
  sector: SectorName;
  exchange: 'TSX' | 'TSXV';
  avgDailyVolumeM: number;
  basePrice?: number;
}

export interface OhlcBar {
  time: number; // unix seconds
  iso: string;
  label: string; // e.g. "10:15 ET" or "Dec 18"
  sessionDate: string; // YYYY-MM-DD in America/Toronto
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface IndicatorBar extends OhlcBar {
  vwap: number | null;
  vwapUpper1: number | null;
  vwapLower1: number | null;
  emaFast: number | null;
  emaSlow: number | null;
  emaTrend: number | null;
  rsi: number | null;
  macd: number | null;
  macdSignal: number | null;
  macdHist: number | null;
  atr: number | null;
  rvol: number | null;
  orbHigh: number | null;
  orbLow: number | null;
  barSignal: SignalLabel;
  barScore: number;
}

export interface FactorVote {
  name: string;
  value: string;
  direction: 'Bullish' | 'Bearish' | 'Neutral';
  points: number;
  maxPoints: number;
  detail: string;
}

export interface TradePlan {
  action: 'Buy Long' | 'Sell Short' | 'Stand Aside';
  entryPrice: number;
  triggerCondition: string;
  timingWindow: string;
  avoidWindow: string;
  hardExitTime: string;
  stopLoss: number;
  target1: number;
  target2: number;
  riskPerShare: number;
  rewardToRisk1: number;
  rewardToRisk2: number;
  suggestedShares: number;
  positionValueCad: number;
  maxRiskCad: number;
  expectedProfitT1Cad: number;
  expectedProfitT2Cad: number;
}

export interface StockSignal {
  symbol: string;
  name: string;
  sector: SectorName;
  exchange: 'TSX' | 'TSXV';
  interval: IntervalOption;
  dataSource: 'live' | 'fallback';
  lastUpdated: string;
  currency: string;
  price: number;
  prevClose: number;
  dayChange: number;
  dayChangePct: number;
  dayHigh: number;
  dayLow: number;
  volume: number;
  vwap: number;
  emaFast: number;
  emaSlow: number;
  emaTrend: number;
  rsi: number;
  macdHist: number;
  atr: number;
  rvol: number;
  orbHigh: number | null;
  orbLow: number | null;
  signal: SignalLabel;
  score: number; // -100 to +100
  conviction: 'High' | 'Moderate' | 'Low';
  summary: string;
  factors: FactorVote[];
  tradePlan: TradePlan;
  bars: IndicatorBar[];
}

export interface StrategyConfig {
  capitalCad: number;
  riskPerTradePct: number;
  emaFast: number;
  emaSlow: number;
  emaTrend: number;
  rsiPeriod: number;
  rsiOversold: number;
  rsiOverbought: number;
  atrPeriod: number;
  atrStopMult: number;
  tp1RMult: number;
  tp2RMult: number;
  minRvol: number;
  buyThreshold: number;
  strongBuyThreshold: number;
  sellThreshold: number;
  strongSellThreshold: number;
  orbMinutes: number;
  hardFlattenTime: string;
  refreshSeconds: number;
  tickers: string[];
  allowShort: boolean;
}

export interface BacktestTrade {
  id: string;
  symbol: string;
  direction: 'Long' | 'Short';
  entryTime: string;
  exitTime: string;
  entryPrice: number;
  exitPrice: number;
  stopLoss: number;
  target: number;
  shares: number;
  exitReason: 'Target Hit' | 'Stop Loss' | 'Signal Reversal' | 'End of Session';
  pnlCad: number;
  returnPct: number;
  rMultiple: number;
  holdBars: number;
}

export interface EquityPoint {
  index: number;
  label: string;
  equity: number;
  benchmark: number;
  drawdownPct: number;
}

export interface BacktestResult {
  trades: BacktestTrade[];
  equityCurve: EquityPoint[];
  initialCapital: number;
  finalEquity: number;
  netPnlCad: number;
  netReturnPct: number;
  benchmarkReturnPct: number;
  winRatePct: number;
  profitFactor: number;
  maxDrawdownPct: number;
  totalTrades: number;
  winningTrades: number;
  losingTrades: number;
  avgRMultiple: number;
  avgHoldBars: number;
}

export interface MarketScanResponse {
  stocks: StockSignal[];
  dataSource: 'live' | 'mixed' | 'fallback';
  interval: IntervalOption;
  fetchedAt: string;
  marketPhase: TsxSessionPhase;
  notice?: string;
}

export interface TsxSessionPhase {
  torontoTimeStr: string;
  isOpen: boolean;
  phase:
    | 'Pre-Market'
    | 'Opening Volatility (Avoid)'
    | 'Prime Momentum / ORB'
    | 'Midday Chop (Caution)'
    | 'Power Hour'
    | 'Closing Auction (Flatten)'
    | 'After Hours / Closed';
  guidance: string;
  nextMilestone: string;
}
