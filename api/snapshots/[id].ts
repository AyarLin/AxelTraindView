import type { IncomingMessage, ServerResponse } from 'node:http';
import { readSnapshot, validateSnapshotId } from '../../lib/snapshots.ts';

interface VercelReq extends IncomingMessage {
  query?: Record<string, string | string[] | undefined>;
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  send?: (body: unknown) => void;
}

function extractId(req: VercelReq): string {
  const qId = req.query?.id;
  if (typeof qId === 'string' && qId) return qId;
  if (Array.isArray(qId) && qId[0]) return qId[0];

  const urlPath = (req.url || '').split('?')[0];
  const segments = urlPath.split('/').filter(Boolean);
  return segments[segments.length - 1] || '';
}

export default async function handler(req: VercelReq, res: VercelRes) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.statusCode = 405;
    res.end('Method not allowed.');
    return;
  }

  const rawId = extractId(req);
  const id = validateSnapshotId(rawId);
  if (!id) {
    res.statusCode = 400;
    res.end('Invalid snapshot ID.');
    return;
  }

  const buf = await readSnapshot(id);
  if (!buf) {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    res.statusCode = 404;
    res.end('Snapshot not found or expired.');
    return;
  }

  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `inline; filename="vantagefx-${id}.png"`);
  res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000');
  res.setHeader('CDN-Cache-Control', 'public, max-age=2592000');
  res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=2592000');
  res.statusCode = 200;
  if (typeof res.send === 'function') {
    res.send(buf);
  } else {
    res.end(buf);
  }
}
