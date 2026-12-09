import 'dotenv/config';
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  fetchOandaCandles,
  fetchOandaPricing,
  getOandaStatus,
  ProxyError,
  validateCount,
  validateInstrument,
  validateInstrumentList,
  validateTimeframe,
  validateToTimestamp,
} from './lib/oanda.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

const SNAPSHOT_DIR = path.join(os.tmpdir(), 'vantagefx-snapshots');
const MAX_SNAPSHOT_BYTES = 8 * 1024 * 1024;
const MAX_SNAPSHOT_CACHE = 100;
const snapshotCache = new Map<string, Buffer>();

function ensureSnapshotDir() {
  try {
    fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
  } catch {
    // Ignore directory creation errors
  }
}

function storeSnapshot(id: string, buf: Buffer) {
  snapshotCache.set(id, buf);
  if (snapshotCache.size > MAX_SNAPSHOT_CACHE) {
    const oldestKey = snapshotCache.keys().next().value;
    if (oldestKey) snapshotCache.delete(oldestKey);
  }
  try {
    ensureSnapshotDir();
    fs.writeFileSync(path.join(SNAPSHOT_DIR, `${id}.png`), buf);
  } catch {
    // Ignore temp disk persistence errors
  }
}

function loadSnapshot(id: string): Buffer | null {
  const cached = snapshotCache.get(id);
  if (cached) return cached;
  try {
    const filePath = path.join(SNAPSHOT_DIR, `${id}.png`);
    if (fs.existsSync(filePath)) {
      const buf = fs.readFileSync(filePath);
      snapshotCache.set(id, buf);
      return buf;
    }
  } catch {
    // Ignore disk read errors
  }
  return null;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.post('/api/snapshots', express.json({ limit: '12mb' }), (req, res) => {
    const raw = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    const match = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(raw);
    if (!match) {
      res.status(400).json({ error: 'Invalid PNG snapshot payload.' });
      return;
    }
    const buf = Buffer.from(match[1], 'base64');
    if (buf.length === 0 || buf.length > MAX_SNAPSHOT_BYTES) {
      res.status(413).json({ error: 'Snapshot image exceeds size limit.' });
      return;
    }
    const id = crypto.randomBytes(6).toString('base64url');
    storeSnapshot(id, buf);
    res.status(201).json({ id, url: `/api/snapshots/${id}.png` });
  });

  app.get('/api/snapshots/:id', (req, res) => {
    const rawId = req.params.id.replace(/\.png$/i, '');
    if (!/^[A-Za-z0-9_-]{4,32}$/.test(rawId)) {
      res.status(400).send('Invalid snapshot ID.');
      return;
    }
    const buf = loadSnapshot(rawId);
    if (!buf) {
      res.status(404).send('Snapshot not found or expired.');
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="vantagefx-${rawId}.png"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.status(200).send(buf);
  });

  app.get('/api/oanda/status', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    try {
      const status = await getOandaStatus();
      res.status(200).json(status);
    } catch {
      res.status(500).json({
        configured: false,
        environment: 'practice',
        hasAccountId: false,
        connected: false,
        error: 'Unable to verify OANDA configuration.',
      });
    }
  });

  app.get('/api/oanda/candles', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    try {
      const instrument = validateInstrument(req.query.instrument);
      const granularity = validateTimeframe(req.query.granularity ?? 'H1');
      const count = validateCount(req.query.count);
      const to = validateToTimestamp(req.query.to);
      const data = await fetchOandaCandles(instrument, granularity, count, to);
      res.status(200).json(data);
    } catch (err) {
      if (err instanceof ProxyError) {
        res.status(err.status).json({ code: err.code, error: err.message });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Failed to fetch candles.' });
    }
  });

  app.get('/api/oanda/pricing', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, max-age=0');
    try {
      const instruments = validateInstrumentList(req.query.instruments);
      const data = await fetchOandaPricing(instruments);
      res.status(200).json(data);
    } catch (err) {
      if (err instanceof ProxyError) {
        res.status(err.status).json({ code: err.code, error: err.message });
        return;
      }
      res.status(500).json({ code: 'INTERNAL_ERROR', error: 'Failed to fetch pricing.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VantageFX server listening on http://localhost:${PORT}`);
  });
}

startServer();
