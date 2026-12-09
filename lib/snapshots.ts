import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SNAPSHOT_DIR = path.join(os.tmpdir(), 'vantagefx-snapshots');
export const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
const MAX_SNAPSHOT_CACHE = 100;
const snapshotCache = new Map<string, Buffer>();

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function isValidPngBuffer(buf: Buffer): boolean {
  return (
    buf.length > PNG_MAGIC.length &&
    buf.length <= MAX_SNAPSHOT_BYTES &&
    buf.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)
  );
}

export function validateSnapshotId(rawId: string): string | null {
  const clean = rawId.replace(/\.png$/i, '');
  if (!/^[A-Za-z0-9_-]{4,32}$/.test(clean)) return null;
  return clean;
}

export function extractPngFromDataUrl(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== 'string') return null;
  const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) return null;
  const buf = Buffer.from(match[1], 'base64');
  return isValidPngBuffer(buf) ? buf : null;
}

function storeLocalSnapshot(id: string, buf: Buffer): void {
  snapshotCache.set(id, buf);
  if (snapshotCache.size > MAX_SNAPSHOT_CACHE) {
    const oldestKey = snapshotCache.keys().next().value;
    if (oldestKey) snapshotCache.delete(oldestKey);
  }
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    fs.writeFileSync(path.join(SNAPSHOT_DIR, `${id}.png`), buf);
  } catch {
    // Ignore ephemeral filesystem write failures
  }
}

function loadLocalSnapshot(id: string): Buffer | null {
  const cached = snapshotCache.get(id);
  if (cached) return cached;
  try {
    const filePath = path.join(SNAPSHOT_DIR, `${id}.png`);
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      if (isValidPngBuffer(buf)) {
        snapshotCache.set(id, buf);
        return buf;
      }
    }
  } catch {
    // Ignore ephemeral filesystem read failures
  }
  return null;
}

function getKvConfig(): { url: string; token: string } | null {
  const url =
    process.env.KV_REST_API_URL?.trim() ||
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    '';
  const token =
    process.env.KV_REST_API_TOKEN?.trim() ||
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

async function uploadToVercelBlob(id: string, buf: Buffer): Promise<string | null> {
  const token = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (!token) return null;
  try {
    const res = await fetch(
      `https://blob.vercel-storage.com/vantagefx-snapshots/${id}.png`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-api-version': '7',
          'x-content-type': 'image/png',
          'x-add-random-suffix': '0',
          'x-cache-control-max-age': '2592000',
        },
        body: new Uint8Array(buf),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { url?: string };
    return typeof data.url === 'string' && data.url ? data.url : null;
  } catch {
    return null;
  }
}

async function saveToKv(id: string, buf: Buffer): Promise<boolean> {
  const kv = getKvConfig();
  if (!kv) return false;
  try {
    const res = await fetch(
      `${kv.url}/set/vantagefx:snap:${encodeURIComponent(id)}?EX=2592000`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${kv.token}`,
          'Content-Type': 'text/plain',
        },
        body: buf.toString('base64'),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function loadFromKv(id: string): Promise<Buffer | null> {
  const kv = getKvConfig();
  if (!kv) return null;
  try {
    const res = await fetch(
      `${kv.url}/get/vantagefx:snap:${encodeURIComponent(id)}`,
      {
        headers: { Authorization: `Bearer ${kv.token}` },
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: unknown };
    if (typeof data.result !== 'string' || !data.result) return null;
    const buf = Buffer.from(data.result, 'base64');
    return isValidPngBuffer(buf) ? buf : null;
  } catch {
    return null;
  }
}

export async function saveSnapshot(buf: Buffer): Promise<{ id: string; url: string }> {
  const id = crypto.randomBytes(6).toString('base64url');
  storeLocalSnapshot(id, buf);

  const blobUrl = await uploadToVercelBlob(id, buf);
  if (blobUrl) {
    return { id, url: blobUrl };
  }

  await saveToKv(id, buf);
  return { id, url: `/api/snapshots/${id}.png` };
}

export async function readSnapshot(id: string): Promise<Buffer | null> {
  const local = loadLocalSnapshot(id);
  if (local) return local;

  const kvBuf = await loadFromKv(id);
  if (kvBuf) {
    storeLocalSnapshot(id, kvBuf);
    return kvBuf;
  }

  return null;
}
