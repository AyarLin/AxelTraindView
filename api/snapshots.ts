import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  extractPngFromDataUrl,
  isValidPngBuffer,
  MAX_SNAPSHOT_BYTES,
  saveSnapshot,
} from '../lib/snapshots.ts';

interface VercelReq extends IncomingMessage {
  body?: unknown;
}

interface VercelRes extends ServerResponse {
  status: (code: number) => VercelRes;
  json: (body: unknown) => void;
}

async function readRawBody(req: VercelReq): Promise<Buffer> {
  if (Buffer.isBuffer(req.body)) return req.body;
  if (req.body instanceof Uint8Array) return Buffer.from(req.body);
  if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');

  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_SNAPSHOT_BYTES * 2) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

export default async function handler(req: VercelReq, res: VercelRes) {
  res.setHeader('Cache-Control', 'no-store, max-age=0');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  try {
    const contentType = String(req.headers['content-type'] || '').toLowerCase();
    let pngBuf: Buffer | null = null;

    if (contentType.includes('image/png')) {
      const raw = await readRawBody(req);
      if (!isValidPngBuffer(raw)) {
        return res.status(400).json({ error: 'Invalid PNG snapshot image.' });
      }
      pngBuf = raw;
    } else {
      let bodyObj: Record<string, unknown> | null = null;
      if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        bodyObj = req.body as Record<string, unknown>;
      } else {
        const raw = await readRawBody(req);
        const text = raw.toString('utf8').trim();
        if (text) {
          bodyObj = JSON.parse(text) as Record<string, unknown>;
        }
      }
      pngBuf = extractPngFromDataUrl(bodyObj?.dataUrl);
      if (!pngBuf) {
        return res.status(400).json({ error: 'Invalid PNG snapshot payload.' });
      }
    }

    const result = await saveSnapshot(pngBuf);
    return res.status(201).json(result);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      return res.status(413).json({ error: 'Snapshot image exceeds size limit.' });
    }
    return res.status(500).json({ error: 'Failed to store chart snapshot.' });
  }
}
