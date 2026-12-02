import type {
  CandleBar,
  CandlesResponse,
  InstrumentId,
  InstrumentQuote,
  OandaStatusResponse,
  PricingResponse,
  TimeframeId,
} from '../src/types/forex.ts';
import { INSTRUMENT_LIST, INSTRUMENTS } from '../src/types/forex.ts';

const ALLOWED_INSTRUMENTS = new Set<string>(INSTRUMENT_LIST);
const ALLOWED_TIMEFRAMES = new Set<string>(['M1', 'M5', 'M15', 'H1', 'H4', 'D']);

const OANDA_HOSTS = {
  practice: 'https://api-fxpractice.oanda.com',
  live: 'https://api-fxtrade.oanda.com',
} as const;

let cachedAccountId: string | null = null;

interface DailyRef {
  open: number;
  high: number;
  low: number;
  expiresAt: number;
}

const dailyRefCache = new Map<InstrumentId, DailyRef>();

export class ProxyError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function getOandaConfig(): {
  apiKey: string | null;
  accountId: string | null;
  environment: 'practice' | 'live';
  baseUrl: string;
} {
  const apiKey = process.env.OANDA_API_KEY?.trim() || null;
  const accountId = process.env.OANDA_ACCOUNT_ID?.trim() || null;
  const rawEnv = process.env.OANDA_ENV?.trim().toLowerCase();
  const environment: 'practice' | 'live' = rawEnv === 'live' ? 'live' : 'practice';

  return {
    apiKey,
    accountId,
    environment,
    baseUrl: OANDA_HOSTS[environment],
  };
}

export function validateInstrument(value: unknown): InstrumentId {
  if (typeof value !== 'string' || !ALLOWED_INSTRUMENTS.has(value)) {
    throw new ProxyError(
      400,
      'INVALID_INSTRUMENT',
      `Unsupported instrument. Allowed: ${INSTRUMENT_LIST.join(', ')}`
    );
  }
  return value as InstrumentId;
}

export function validateTimeframe(value: unknown): TimeframeId {
  if (typeof value !== 'string' || !ALLOWED_TIMEFRAMES.has(value)) {
    throw new ProxyError(
      400,
      'INVALID_TIMEFRAME',
      'Unsupported granularity. Allowed: M1, M5, M15, H1, H4, D'
    );
  }
  return value as TimeframeId;
}

export function validateCount(value: unknown): number {
  if (value === undefined || value === null || value === '') {
    return 1000;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 5000) {
    throw new ProxyError(
      400,
      'INVALID_COUNT',
      'Count must be an integer between 1 and 5000.'
    );
  }
  return parsed;
}

export function validateToTimestamp(value: unknown): number | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0 || parsed > 9_999_999_999) {
    throw new ProxyError(
      400,
      'INVALID_TO_TIMESTAMP',
      'The `to` parameter must be a valid UNIX timestamp in seconds.'
    );
  }
  return parsed;
}

export function validateInstrumentList(value: unknown): InstrumentId[] {
  if (value === undefined || value === null || value === '') {
    return [...INSTRUMENT_LIST];
  }
  if (typeof value !== 'string') {
    throw new ProxyError(400, 'INVALID_INSTRUMENTS', 'Instruments must be a comma-separated list.');
  }
  const items = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  if (items.length === 0 || items.length > INSTRUMENT_LIST.length) {
    throw new ProxyError(400, 'INVALID_INSTRUMENTS', 'Invalid instruments list.');
  }

  return items.map(validateInstrument);
}

async function oandaFetch<T>(path: string, apiKey: string, baseUrl: string): Promise<T> {
  const url = `${baseUrl}${path}`;
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Accept-Datetime-Format': 'UNIX',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    throw new ProxyError(
      504,
      'UPSTREAM_TIMEOUT',
      isTimeout ? 'OANDA v20 API request timed out.' : 'Unable to reach OANDA v20 API.'
    );
  }

  if (!response.ok) {
    if (response.status === 401 || response.status === 403) {
      cachedAccountId = null;
      throw new ProxyError(
        401,
        'OANDA_AUTH_FAILED',
        'OANDA API authentication failed. Verify OANDA_API_KEY and OANDA_ENV.'
      );
    }
    if (response.status === 429) {
      throw new ProxyError(429, 'RATE_LIMITED', 'OANDA API rate limit reached.');
    }
    let upstreamMessage = `OANDA API error (${response.status})`;
    try {
      const body = (await response.json()) as { errorMessage?: string };
      if (body && typeof body.errorMessage === 'string') {
        upstreamMessage = body.errorMessage;
      }
    } catch {
      // Ignore unparseable body
    }
    throw new ProxyError(response.status >= 500 ? 502 : response.status, 'UPSTREAM_ERROR', upstreamMessage);
  }

  return (await response.json()) as T;
}

async function resolveAccountId(apiKey: string, configuredAccountId: string | null, baseUrl: string): Promise<string> {
  if (configuredAccountId) {
    return configuredAccountId;
  }
  if (cachedAccountId) {
    return cachedAccountId;
  }

  const data = await oandaFetch<{ accounts?: Array<{ id: string }> }>('/v3/accounts', apiKey, baseUrl);
  const firstId = data.accounts?.[0]?.id;
  if (!firstId) {
    throw new ProxyError(
      404,
      'NO_ACCOUNT_FOUND',
      'No OANDA account found for this API token. Set OANDA_ACCOUNT_ID explicitly.'
    );
  }
  cachedAccountId = firstId;
  return firstId;
}

interface RawOandaCandle {
  complete: boolean;
  volume: number;
  time: string;
  mid?: {
    o: string;
    h: string;
    l: string;
    c: string;
  };
}

interface RawOandaCandlesResponse {
  instrument: string;
  granularity: string;
  candles: RawOandaCandle[];
}

export async function fetchOandaCandles(
  instrument: InstrumentId,
  granularity: TimeframeId,
  count: number,
  to?: number
): Promise<CandlesResponse> {
  const { apiKey, baseUrl } = getOandaConfig();
  if (!apiKey) {
    throw new ProxyError(
      503,
      'NOT_CONFIGURED',
      'OANDA_API_KEY is not configured on the server.'
    );
  }

  const params = new URLSearchParams({
    granularity,
    count: String(count),
    price: 'M',
  });
  if (to !== undefined) {
    params.set('to', String(to));
  }

  const path = `/v3/instruments/${encodeURIComponent(instrument)}/candles?${params.toString()}`;

  const raw = await oandaFetch<RawOandaCandlesResponse>(path, apiKey, baseUrl);

  const candles: CandleBar[] = [];
  for (const item of raw.candles ?? []) {
    if (!item.mid) continue;
    const time = Math.floor(Number(item.time));
    const open = Number(item.mid.o);
    const high = Number(item.mid.h);
    const low = Number(item.mid.l);
    const close = Number(item.mid.c);
    if (!Number.isFinite(time) || !Number.isFinite(open) || !Number.isFinite(close)) {
      continue;
    }
    candles.push({
      time,
      open,
      high,
      low,
      close,
      volume: Number.isFinite(item.volume) ? item.volume : 0,
      complete: Boolean(item.complete),
    });
  }

  return {
    instrument,
    granularity,
    candles,
    fetchedAt: new Date().toISOString(),
  };
}

async function getDailyReference(
  instrument: InstrumentId,
  apiKey: string,
  baseUrl: string
): Promise<{ open: number; high: number; low: number } | null> {
  const now = Date.now();
  const cached = dailyRefCache.get(instrument);
  if (cached && cached.expiresAt > now) {
    return { open: cached.open, high: cached.high, low: cached.low };
  }

  try {
    const raw = await oandaFetch<RawOandaCandlesResponse>(
      `/v3/instruments/${encodeURIComponent(instrument)}/candles?granularity=D&count=2&price=M`,
      apiKey,
      baseUrl
    );
    const latest = raw.candles?.[raw.candles.length - 1];
    if (latest?.mid) {
      const open = Number(latest.mid.o);
      const high = Number(latest.mid.h);
      const low = Number(latest.mid.l);
      if (Number.isFinite(open) && Number.isFinite(high) && Number.isFinite(low)) {
        dailyRefCache.set(instrument, {
          open,
          high,
          low,
          expiresAt: now + 30_000,
        });
        return { open, high, low };
      }
    }
  } catch {
    // Non-fatal fallback
  }
  return cached ? { open: cached.open, high: cached.high, low: cached.low } : null;
}

interface RawOandaPrice {
  instrument: string;
  time: string;
  tradeable: boolean;
  bids?: Array<{ price: string }>;
  asks?: Array<{ price: string }>;
}

interface RawOandaPricingResponse {
  time: string;
  prices: RawOandaPrice[];
}

export async function fetchOandaPricing(instruments: InstrumentId[]): Promise<PricingResponse> {
  const { apiKey, accountId: configuredAccountId, baseUrl } = getOandaConfig();
  if (!apiKey) {
    throw new ProxyError(
      503,
      'NOT_CONFIGURED',
      'OANDA_API_KEY is not configured on the server.'
    );
  }

  const accountId = await resolveAccountId(apiKey, configuredAccountId, baseUrl);
  const query = instruments.map((id) => encodeURIComponent(id)).join('%2C');
  const path = `/v3/accounts/${encodeURIComponent(accountId)}/pricing?instruments=${query}`;

  const [pricingRaw, dailyRefs] = await Promise.all([
    oandaFetch<RawOandaPricingResponse>(path, apiKey, baseUrl),
    Promise.all(instruments.map(async (id) => [id, await getDailyReference(id, apiKey, baseUrl)] as const)),
  ]);

  const refMap = new Map(dailyRefs);
  const quotes = {} as Record<InstrumentId, InstrumentQuote>;

  for (const item of pricingRaw.prices ?? []) {
    if (!ALLOWED_INSTRUMENTS.has(item.instrument)) continue;
    const id = item.instrument as InstrumentId;
    const spec = INSTRUMENTS[id];
    const bid = Number(item.bids?.[0]?.price ?? 0);
    const ask = Number(item.asks?.[0]?.price ?? 0);
    const mid = bid > 0 && ask > 0 ? (bid + ask) / 2 : bid || ask;
    const spreadPips = Number(((ask - bid) * spec.pipScale).toFixed(1));
    const ref = refMap.get(id) ?? null;
    const dailyOpen = ref?.open ?? null;
    const dailyHigh = ref ? Math.max(ref.high, mid) : null;
    const dailyLow = ref ? Math.min(ref.low, mid) : null;
    const change = dailyOpen !== null ? mid - dailyOpen : null;
    const changePct = dailyOpen !== null && dailyOpen > 0 ? ((mid - dailyOpen) / dailyOpen) * 100 : null;

    quotes[id] = {
      instrument: id,
      bid,
      ask,
      mid,
      spreadPips,
      dailyOpen,
      dailyHigh,
      dailyLow,
      change,
      changePct,
      tradeable: Boolean(item.tradeable),
      time: Math.floor(Number(item.time)),
    };
  }

  return {
    quotes,
    fetchedAt: new Date().toISOString(),
  };
}

export async function getOandaStatus(): Promise<OandaStatusResponse> {
  const { apiKey, accountId, environment, baseUrl } = getOandaConfig();
  if (!apiKey) {
    return {
      configured: false,
      environment,
      hasAccountId: Boolean(accountId),
      connected: false,
    };
  }

  try {
    const resolvedId = await resolveAccountId(apiKey, accountId, baseUrl);
    return {
      configured: true,
      environment,
      hasAccountId: Boolean(resolvedId),
      connected: true,
    };
  } catch (err) {
    return {
      configured: true,
      environment,
      hasAccountId: Boolean(accountId),
      connected: false,
      error: err instanceof Error ? err.message : 'Unable to verify OANDA account.',
    };
  }
}
