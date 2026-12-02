export type InstrumentId = 'EUR_USD' | 'GBP_USD' | 'USD_JPY' | 'XAU_USD';

export type TimeframeId = 'M1' | 'M5' | 'M15' | 'H1' | 'H4' | 'D';

export interface InstrumentSpec {
  id: InstrumentId;
  symbol: string;
  name: string;
  base: string;
  quote: string;
  decimals: number;
  pipScale: number;
  minMove: number;
}

export const INSTRUMENTS: Record<InstrumentId, InstrumentSpec> = {
  EUR_USD: {
    id: 'EUR_USD',
    symbol: 'EUR/USD',
    name: 'Euro / U.S. Dollar',
    base: 'EUR',
    quote: 'USD',
    decimals: 5,
    pipScale: 10000,
    minMove: 0.00001,
  },
  GBP_USD: {
    id: 'GBP_USD',
    symbol: 'GBP/USD',
    name: 'British Pound / U.S. Dollar',
    base: 'GBP',
    quote: 'USD',
    decimals: 5,
    pipScale: 10000,
    minMove: 0.00001,
  },
  USD_JPY: {
    id: 'USD_JPY',
    symbol: 'USD/JPY',
    name: 'U.S. Dollar / Japanese Yen',
    base: 'USD',
    quote: 'JPY',
    decimals: 3,
    pipScale: 100,
    minMove: 0.001,
  },
  XAU_USD: {
    id: 'XAU_USD',
    symbol: 'XAU/USD',
    name: 'Gold / U.S. Dollar',
    base: 'XAU',
    quote: 'USD',
    decimals: 2,
    pipScale: 10,
    minMove: 0.01,
  },
};

export const INSTRUMENT_LIST: InstrumentId[] = [
  'EUR_USD',
  'GBP_USD',
  'USD_JPY',
  'XAU_USD',
];

export const TIMEFRAMES: { id: TimeframeId; label: string; seconds: number }[] = [
  { id: 'M1', label: '1m', seconds: 60 },
  { id: 'M5', label: '5m', seconds: 300 },
  { id: 'M15', label: '15m', seconds: 900 },
  { id: 'H1', label: '1H', seconds: 3600 },
  { id: 'H4', label: '4H', seconds: 14400 },
  { id: 'D', label: '1D', seconds: 86400 },
];

export interface CandleBar {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  complete: boolean;
}

export interface CandlesResponse {
  instrument: InstrumentId;
  granularity: TimeframeId;
  candles: CandleBar[];
  fetchedAt: string;
}

export interface InstrumentQuote {
  instrument: InstrumentId;
  bid: number;
  ask: number;
  mid: number;
  spreadPips: number;
  dailyOpen: number | null;
  dailyHigh: number | null;
  dailyLow: number | null;
  change: number | null;
  changePct: number | null;
  tradeable: boolean;
  time: number;
}

export interface PricingResponse {
  quotes: Record<InstrumentId, InstrumentQuote>;
  fetchedAt: string;
}

export interface OandaStatusResponse {
  configured: boolean;
  environment: 'practice' | 'live';
  hasAccountId: boolean;
  connected?: boolean;
  error?: string;
}
