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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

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
