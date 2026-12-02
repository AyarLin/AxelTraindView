import type { IncomingMessage, ServerResponse } from 'node:http';
import { getOandaStatus } from '../../lib/oanda.ts';

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

export default async function handler(req: IncomingMessage, res: VercelRes) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ code: 'METHOD_NOT_ALLOWED', error: 'Method not allowed.' });
  }

  try {
    const status = await getOandaStatus();
    return res.status(200).json(status);
  } catch {
    return res.status(500).json({
      configured: false,
      environment: 'practice',
      hasAccountId: false,
      connected: false,
      error: 'Unable to check OANDA server configuration.',
    });
  }
}
