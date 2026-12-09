import { get, put } from '@vercel/blob';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SNAPSHOT_DIR = path.join(os.tmpdir(), 'vantagefx-snapshots');
export const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
const MAX_SNAPSHOT_CACHE = 100;
const snapshotCache = new Map<string, Buffer>();

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function blobPathname(id: string): string {
  return `vantagefx-snapshots/${id}.png`;
}

function getBlobToken(): string | undefined {
  const direct = process.env.BLOB_READ_WRITE_TOKEN?.trim();
  if (direct) return direct;
  for (const [key, val] of Object.entries(process.env)) {
    if (
      key.endsWith('_READ_WRITE_TOKEN') &&
      typeof val === 'string' &&
      val.trim().startsWith('vercel_blob_rw_')
    ) {
      return val.trim();
    }
  }
  return undefined;
}

function isBlobConfigured(): boolean {
  if (getBlobToken()) return true;
  return Boolean(
    process.env.BLOB_STORE_ID?.trim() && process.env.VERCEL_OIDC_TOKEN?.trim()
  );
}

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

async function uploadToVercelBlob(
  id: string,
  buf: Buffer
): Promise<{ url: string; isPrivate: boolean } | null> {
  if (!isBlobConfigured()) return null;
  const token = getBlobToken();
  const pathname = blobPathname(id);
  const baseOpts = {
    contentType: 'image/png',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 2592000,
    ...(token ? { token } : {}),
  };

  try {
    const blob = await put(pathname, buf, { ...baseOpts, access: 'public' });
    return { url: blob.url, isPrivate: false };
  } catch (publicErr) {
    try {
      const blob = await put(pathname, buf, { ...baseOpts, access: 'private' });
      return { url: blob.url, isPrivate: true };
    } catch (privateErr) {
      console.error('[snapshots] Vercel Blob upload failed:', publicErr, privateErr);
      return null;
    }
  }
}

async function readStreamToBuffer(stream: ReadableStream<Uint8Array>): Promise<Buffer> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function loadFromVercelBlob(id: string): Promise<Buffer | null> {
  if (!isBlobConfigured()) return null;
  const token = getBlobToken();
  const pathname = blobPathname(id);
  const baseOpts = token ? { token } : {};

  for (const access of ['public', 'private'] as const) {
    try {
      const res = await get(pathname, { ...baseOpts, access });
      if (res && res.statusCode === 200 && res.stream) {
        const buf = await readStreamToBuffer(res.stream);
        if (isValidPngBuffer(buf)) return buf;
      }
    } catch {
      // Try next access level
    }
  }
  return null;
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

  const blobRes = await uploadToVercelBlob(id, buf);
  if (blobRes) {
    // Public blobs can be shared directly via Vercel CDN URL;
    // private blobs are served safely through /api/snapshots/:id.png
    return {
      id,
      url: blobRes.isPrivate ? `/api/snapshots/${id}.png` : blobRes.url,
    };
  }

  await saveToKv(id, buf);
  return { id, url: `/api/snapshots/${id}.png` };
}

export async function readSnapshot(id: string): Promise<Buffer | null> {
  const local = loadLocalSnapshot(id);
  if (local) return local;

  const blobBuf = await loadFromVercelBlob(id);
  if (blobBuf) {
    storeLocalSnapshot(id, blobBuf);
    return blobBuf;
  }

  const kvBuf = await loadFromKv(id);
  if (kvBuf) {
    storeLocalSnapshot(id, kvBuf);
    return kvBuf;
  }

  return null;
}
