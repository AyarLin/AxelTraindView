import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  fetchOandaCandles,
  ProxyError,
  validateCount,
  validateInstrument,
  validateTimeframe,
  validateToTimestamp,
} from '../../lib/oanda.ts';

interface VercelReq extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

function firstParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' });
  }

  try {
    const instrument = validateInstrument(firstParam(req.query?.instrument));
    const granularity = validateTimeframe(firstParam(req.query?.granularity) ?? 'H1');
    const count = validateCount(firstParam(req.query?.count));
    const to = validateToTimestamp(firstParam(req.query?.to));

    const data = await fetchOandaCandles(instrument, granularity, count, to);
    return res.status(200).json(data);
  } catch (err) {
    if (err instanceof ProxyError) {
      return res.status(err.status).json({ code: err.code, error: err.message });
    }
    return res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Failed to fetch candles.' });
  }
}
