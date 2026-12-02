# VantageFX — Private Forex Charting Terminal

A private, single-user forex charting platform powered by **TradingView Lightweight Charts** and the **OANDA v20 REST API**, with server-side API proxy routes designed for **GitHub + Vercel** deployment.

## Features

- **Instruments**: `EUR_USD`, `GBP_USD`, `USD_JPY`, `XAU_USD`
- **Timeframes**: `M1`, `M5`, `M15`, `H1`, `H4`, `D`
- **TradingView Lightweight Charts v5**: Candlestick series, toggleable tick-volume histogram overlay, live Bid/Ask horizontal price lines, crosshair magnet mode, and dynamic OHLCV legend
- **Live Updates**: 2-second polling for watchlist Bid/Ask quotes, pip spreads, daily range/change %, and active forming candle updates (automatically paused when tab is hidden)
- **Token Security**: OANDA personal access token (`OANDA_API_KEY`) is kept strictly server-side inside Vercel serverless routes (`/api/oanda/*`) and Express (`server.ts`)
- **Theme**: Dark mode default with crisp light mode toggle

## Environment Variables

Configure these server-side environment variables in `.env` (local) or **Vercel Project Settings → Environment Variables**:

| Variable | Required | Description |
| --- | --- | --- |
| `OANDA_API_KEY` | Yes | Your OANDA v20 personal access token |
| `OANDA_ACCOUNT_ID` | No | OANDA v20 Account ID (auto-discovered if omitted) |
| `OANDA_ENV` | No | `practice` (default, `api-fxpractice.oanda.com`) or `live` (`api-fxtrade.oanda.com`) |

## Local Development

```bash
npm install
cp .env.example .env
# Add your OANDA_API_KEY to .env
npm run dev
```

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import the project in [Vercel](https://vercel.com).
3. Add `OANDA_API_KEY` (and optionally `OANDA_ACCOUNT_ID` and `OANDA_ENV`) under **Environment Variables**.
4. Deploy — Vercel builds the Vite frontend (`dist/`) and automatically serves `/api/oanda/status`, `/api/oanda/candles`, and `/api/oanda/pricing` as serverless functions.
