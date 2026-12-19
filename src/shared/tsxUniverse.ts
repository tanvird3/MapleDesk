import type { StrategyConfig, TsxTickerMeta } from './types';

export const TSX_UNIVERSE: TsxTickerMeta[] = [
  { symbol: 'RY.TO', name: 'Royal Bank of Canada', sector: 'Financials', exchange: 'TSX', avgDailyVolumeM: 5.4, basePrice: 176.4 },
  { symbol: 'TD.TO', name: 'Toronto-Dominion Bank', sector: 'Financials', exchange: 'TSX', avgDailyVolumeM: 6.2, basePrice: 82.15 },
  { symbol: 'BNS.TO', name: 'Bank of Nova Scotia', sector: 'Financials', exchange: 'TSX', avgDailyVolumeM: 4.8, basePrice: 74.6 },
  { symbol: 'BMO.TO', name: 'Bank of Montreal', sector: 'Financials', exchange: 'TSX', avgDailyVolumeM: 2.9, basePrice: 138.9 },
  { symbol: 'CM.TO', name: 'CIBC', sector: 'Financials', exchange: 'TSX', avgDailyVolumeM: 3.1, basePrice: 89.25 },
  { symbol: 'SHOP.TO', name: 'Shopify Inc.', sector: 'Technology', exchange: 'TSX', avgDailyVolumeM: 3.7, basePrice: 152.8 },
  { symbol: 'CSU.TO', name: 'Constellation Software', sector: 'Technology', exchange: 'TSX', avgDailyVolumeM: 0.06, basePrice: 4480.0 },
  { symbol: 'CNQ.TO', name: 'Canadian Natural Resources', sector: 'Energy', exchange: 'TSX', avgDailyVolumeM: 7.9, basePrice: 46.85 },
  { symbol: 'SU.TO', name: 'Suncor Energy Inc.', sector: 'Energy', exchange: 'TSX', avgDailyVolumeM: 6.8, basePrice: 53.4 },
  { symbol: 'ENB.TO', name: 'Enbridge Inc.', sector: 'Energy', exchange: 'TSX', avgDailyVolumeM: 9.2, basePrice: 60.15 },
  { symbol: 'TRP.TO', name: 'TC Energy Corp.', sector: 'Energy', exchange: 'TSX', avgDailyVolumeM: 4.1, basePrice: 67.3 },
  { symbol: 'CP.TO', name: 'Canadian Pacific Kansas City', sector: 'Industrials', exchange: 'TSX', avgDailyVolumeM: 2.3, basePrice: 109.75 },
  { symbol: 'CNR.TO', name: 'Canadian National Railway', sector: 'Industrials', exchange: 'TSX', avgDailyVolumeM: 1.9, basePrice: 149.2 },
  { symbol: 'ATD.TO', name: 'Alimentation Couche-Tard', sector: 'Consumer', exchange: 'TSX', avgDailyVolumeM: 2.1, basePrice: 77.9 },
  { symbol: 'DOL.TO', name: 'Dollarama Inc.', sector: 'Consumer', exchange: 'TSX', avgDailyVolumeM: 0.9, basePrice: 144.6 },
  { symbol: 'BCE.TO', name: 'BCE Inc.', sector: 'Telecom', exchange: 'TSX', avgDailyVolumeM: 4.6, basePrice: 34.8 },
  { symbol: 'T.TO', name: 'TELUS Corporation', sector: 'Telecom', exchange: 'TSX', avgDailyVolumeM: 5.1, basePrice: 21.45 },
  { symbol: 'AEM.TO', name: 'Agnico Eagle Mines', sector: 'Materials', exchange: 'TSX', avgDailyVolumeM: 2.2, basePrice: 118.5 },
  { symbol: 'ABX.TO', name: 'Barrick Gold Corp.', sector: 'Materials', exchange: 'TSX', avgDailyVolumeM: 5.7, basePrice: 24.9 },
  { symbol: 'XIU.TO', name: 'iShares S&P/TSX 60 ETF', sector: 'ETF', exchange: 'TSX', avgDailyVolumeM: 8.5, basePrice: 39.2 },
];

export const DEFAULT_STRATEGY_CONFIG: StrategyConfig = {
  capitalCad: 50000,
  riskPerTradePct: 1.0,
  emaFast: 9,
  emaSlow: 21,
  emaTrend: 50,
  rsiPeriod: 14,
  rsiOversold: 32,
  rsiOverbought: 68,
  atrPeriod: 14,
  atrStopMult: 1.5,
  tp1RMult: 1.5,
  tp2RMult: 2.5,
  minRvol: 1.2,
  buyThreshold: 25,
  strongBuyThreshold: 55,
  sellThreshold: -25,
  strongSellThreshold: -55,
  orbMinutes: 30,
  hardFlattenTime: '15:45',
  refreshSeconds: 60,
  tickers: TSX_UNIVERSE.map((t) => t.symbol),
  allowShort: true,
};

export function lookupTickerMeta(symbol: string): TsxTickerMeta {
  const normalized = symbol.trim().toUpperCase();
  const existing = TSX_UNIVERSE.find((t) => t.symbol === normalized);
  if (existing) return existing;
  return {
    symbol: normalized,
    name: normalized.replace(/\.(TO|V)$/i, ''),
    sector: 'Industrials',
    exchange: normalized.endsWith('.V') ? 'TSXV' : 'TSX',
    avgDailyVolumeM: 1.0,
    basePrice: 25.0,
  };
}
