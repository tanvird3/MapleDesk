import type { SignalLabel } from '../shared/types';

export function fmtCad(value: number, decimals = 2): string {
  const sign = value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toLocaleString('en-CA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtSignedCad(value: number, decimals = 2): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  return `${sign}$${Math.abs(value).toLocaleString('en-CA', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function fmtPct(value: number, signed = true): string {
  const prefix = signed && value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(2)}%`;
}

export function fmtVolume(vol: number): string {
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)}M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)}K`;
  return String(Math.round(vol));
}

export function signalTextColor(signal: SignalLabel): string {
  switch (signal) {
    case 'Strong Buy':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'Buy':
      return 'text-emerald-600 dark:text-emerald-400';
    case 'Strong Sell':
      return 'text-rose-700 dark:text-rose-400';
    case 'Sell':
      return 'text-rose-600 dark:text-rose-400';
    default:
      return 'text-slate-600 dark:text-slate-400';
  }
}

export function signalScoreTone(score: number): string {
  if (score >= 25) return 'text-emerald-700 dark:text-emerald-400';
  if (score <= -25) return 'text-rose-700 dark:text-rose-400';
  return 'text-slate-600 dark:text-slate-400';
}

export function isBuySignal(signal: SignalLabel): boolean {
  return signal === 'Strong Buy' || signal === 'Buy';
}

export function isSellSignal(signal: SignalLabel): boolean {
  return signal === 'Strong Sell' || signal === 'Sell';
}
