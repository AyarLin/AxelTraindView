import type {
  CandlesResponse,
  InstrumentId,
  OandaStatusResponse,
  PricingResponse,
  TimeframeId,
} from '../types/forex';

export class ApiClientError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function parseJsonResponse<T>(res: Response): Promise<T> {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = payload as { code?: string; error?: string };
    throw new ApiClientError(
      res.status,
      err.code ?? 'REQUEST_FAILED',
      err.error ?? `Request failed (${res.status})`
    );
  }
  return payload as T;
}

export async function fetchStatus(signal?: AbortSignal): Promise<OandaStatusResponse> {
  const res = await fetch('/api/oanda/status', {
    method: 'GET',
    cache: 'no-store',
    signal,
  });
  return parseJsonResponse<OandaStatusResponse>(res);
}

export async function fetchCandles(
  instrument: InstrumentId,
  granularity: TimeframeId,
  count = 2000,
  signal?: AbortSignal,
  to?: number
): Promise<CandlesResponse> {
  const params = new URLSearchParams({
    instrument,
    granularity,
    count: String(count),
  });
  if (to !== undefined) {
    params.set('to', String(to));
  }
  const res = await fetch(`/api/oanda/candles?${params.toString()}`, {
    method: 'GET',
    cache: 'no-store',
    signal,
  });
  return parseJsonResponse<CandlesResponse>(res);
}

export async function fetchPricing(
  instruments: InstrumentId[],
  signal?: AbortSignal
): Promise<PricingResponse> {
  const params = new URLSearchParams({
    instruments: instruments.join(','),
  });
  const res = await fetch(`/api/oanda/pricing?${params.toString()}`, {
    method: 'GET',
    cache: 'no-store',
    signal,
  });
  return parseJsonResponse<PricingResponse>(res);
}
