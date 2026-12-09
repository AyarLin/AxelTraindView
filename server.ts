import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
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
import {
  extractPngFromDataUrl,
  isValidPngBuffer,
  readSnapshot,
  saveSnapshot,
  validateSnapshotId,
} from './lib/snapshots.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.post(
    '/api/snapshots',
    express.raw({ type: 'image/png', limit: '12mb' }),
    express.json({ limit: '12mb' }),
    async (req, res) => {
      try {
        let pngBuf: Buffer | null = null;
        if (Buffer.isBuffer(req.body)) {
          if (isValidPngBuffer(req.body)) pngBuf = req.body;
        } else {
          pngBuf = extractPngFromDataUrl(
            (req.body as Record<string, unknown> | undefined)?.dataUrl
          );
        }
        if (!pngBuf) {
          res.status(400).json({ error: 'Invalid PNG snapshot payload.' });
          return;
        }
        const saved = await saveSnapshot(pngBuf);
        res.status(201).json(saved);
      } catch {
        res.status(500).json({ error: 'Failed to store chart snapshot.' });
      }
    }
  );

  app.get('/api/snapshots/:id', async (req, res) => {
    const id = validateSnapshotId(req.params.id);
    if (!id) {
      res.status(400).send('Invalid snapshot ID.');
      return;
    }
    const buf = await readSnapshot(id);
    if (!buf) {
      res.status(404).send('Snapshot not found or expired.');
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `inline; filename="vantagefx-${id}.png"`);
    res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=2592000');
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
