// Netlify Function handling /api/* routes for the free hosted AURUM Terminal.
// Public market feeds (Yahoo Finance + Forex Factory) work 24/7 with zero keys.
// Optional Alpaca Paper execution uses runtime env vars ALPACA_API_KEY / ALPACA_SECRET_KEY.
// Note: Local Windows MT5 Desktop Bridge cannot run inside cloud serverless functions.

const FF_CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const ALPACA_PAPER_URL = "https://paper-api.alpaca.markets";

const INSTRUMENTS: Record<string, any> = {
  XAUUSD: { yahoo: "GC=F", label: "XAU/USD (Gold)", tv: "OANDA:XAUUSD", etf: "GLD", etf_label: "SPDR Gold Trust", pip: 0.1, decimals: 2, group: "metal" },
  XAGUSD: { yahoo: "SI=F", label: "XAG/USD (Silver)", tv: "OANDA:XAGUSD", etf: "SLV", etf_label: "iShares Silver Trust", pip: 0.01, decimals: 3, group: "metal" },
  EURUSD: { yahoo: "EURUSD=X", label: "EUR/USD", tv: "OANDA:EURUSD", etf: "FXE", etf_label: "Invesco Euro ETF", pip: 0.0001, decimals: 5, group: "forex" },
  GBPUSD: { yahoo: "GBPUSD=X", label: "GBP/USD", tv: "OANDA:GBPUSD", etf: "FXB", etf_label: "Invesco Pound ETF", pip: 0.0001, decimals: 5, group: "forex" },
  USDJPY: { yahoo: "JPY=X", label: "USD/JPY", tv: "OANDA:USDJPY", etf: "FXY", etf_label: "Invesco Yen ETF (inv.)", pip: 0.01, decimals: 3, group: "forex" },
  AUDUSD: { yahoo: "AUDUSD=X", label: "AUD/USD", tv: "OANDA:AUDUSD", etf: "FXA", etf_label: "Invesco Aussie ETF", pip: 0.0001, decimals: 5, group: "forex" },
  USDCAD: { yahoo: "CAD=X", label: "USD/CAD", tv: "OANDA:USDCAD", etf: "UUP", etf_label: "US Dollar Bullish ETF", pip: 0.0001, decimals: 5, group: "forex" },
  GLD: { yahoo: "GLD", label: "GLD (Gold ETF)", tv: "AMEX:GLD", etf: "GLD", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "etf" },
  SLV: { yahoo: "SLV", label: "SLV (Silver ETF)", tv: "AMEX:SLV", etf: "SLV", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "etf" },
  FXE: { yahoo: "FXE", label: "FXE (Euro ETF)", tv: "AMEX:FXE", etf: "FXE", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "etf" },
  UUP: { yahoo: "UUP", label: "UUP (USD ETF)", tv: "AMEX:UUP", etf: "UUP", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "etf" },
  SPY: { yahoo: "SPY", label: "SPY (S&P 500)", tv: "AMEX:SPY", etf: "SPY", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "stock" },
  NVDA: { yahoo: "NVDA", label: "NVDA", tv: "NASDAQ:NVDA", etf: "NVDA", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "stock" },
  TSLA: { yahoo: "TSLA", label: "TSLA", tv: "NASDAQ:TSLA", etf: "TSLA", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "stock" },
  AMZN: { yahoo: "AMZN", label: "AMZN", tv: "NASDAQ:AMZN", etf: "AMZN", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "stock" },
  NFLX: { yahoo: "NFLX", label: "NFLX", tv: "NASDAQ:NFLX", etf: "NFLX", etf_label: "Direct Alpaca Paper", pip: 0.01, decimals: 2, group: "stock" },
};

const TF_MAP: Record<string, { interval: string; range: string; aggregate?: number }> = {
  "15m": { interval: "15m", range: "10d" },
  "1h": { interval: "1h", range: "30d" },
  "4h": { interval: "1h", range: "60d", aggregate: 4 },
  "1d": { interval: "1d", range: "1y" },
};

interface Bar { time: number; open: number; high: number; low: number; close: number; volume: number }

function aggregateBars(bars: Bar[], hours: number): Bar[] {
  const sec = hours * 3600;
  const buckets = new Map<number, Bar>();
  for (const b of bars) {
    const k = Math.floor(b.time / sec) * sec;
    const prev = buckets.get(k);
    if (!prev) buckets.set(k, { ...b, time: k });
    else {
      prev.high = Math.max(prev.high, b.high);
      prev.low = Math.min(prev.low, b.low);
      prev.close = b.close;
      prev.volume += b.volume;
    }
  }
  return Array.from(buckets.values()).sort((a, b) => a.time - b.time);
}

async function fetchYahoo(symbol: string, interval: string, range: string): Promise<Bar[]> {
  let lastErr = "No response";
  for (const host of ["query2.finance.yahoo.com", "query1.finance.yahoo.com"]) {
    const url = `https://${host}/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=${interval}`;
    try {
      const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; AURUMTerminal/3.0)" } });
      if (!r.ok) { lastErr = `HTTP ${r.status}`; continue; }
      const d = await r.json();
      const res = d?.chart?.result?.[0];
      if (!res) continue;
      const ts: number[] = res.timestamp || [];
      const q = res.indicators?.quote?.[0] || {};
      const seen = new Map<number, Bar>();
      for (let i = 0; i < ts.length; i++) {
        const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i];
        if (o == null || h == null || l == null || c == null) continue;
        seen.set(Number(ts[i]), { time: Number(ts[i]), open: Number(o), high: Number(h), low: Number(l), close: Number(c), volume: Number(q.volume?.[i] || 0) });
      }
      return Array.from(seen.values()).sort((a, b) => a.time - b.time);
    } catch (err) { lastErr = String(err); }
  }
  throw new Error(lastErr);
}

async function alpacaInfo() {
  const key = Netlify.env.get("ALPACA_API_KEY");
  const secret = Netlify.env.get("ALPACA_SECRET_KEY");
  if (!key || !secret) {
    return { connected: false, error: "Set ALPACA_API_KEY & ALPACA_SECRET_KEY in Netlify Site Env Vars (paper keys only).", positions: [], open_orders: [] };
  }
  const h = { "APCA-API-KEY-ID": key, "APCA-API-SECRET-KEY": secret, Accept: "application/json" };
  const ar = await fetch(`${ALPACA_PAPER_URL}/v2/account`, { headers: h });
  if (!ar.ok) return { connected: false, error: `HTTP ${ar.status}`, positions: [], open_orders: [] };
  const a = await ar.json();
  const [pr, or] = await Promise.all([
    fetch(`${ALPACA_PAPER_URL}/v2/positions`, { headers: h }),
    fetch(`${ALPACA_PAPER_URL}/v2/orders?status=open&nested=true`, { headers: h }),
  ]);
  return {
    connected: true,
    is_paper: String(a.account_number || "").startsWith("PA"),
    account_number: a.account_number,
    status: a.status,
    cash: Number(a.cash || 0),
    equity: Number(a.equity || 0),
    buying_power: Number(a.buying_power || 0),
    positions: pr.ok ? await pr.json() : [],
    open_orders: or.ok ? await or.json() : [],
  };
}

export default async (req: Request) => {
  const url = new URL(req.url);
  const path = url.pathname;

  if (path === "/api/bootstrap") {
    return Response.json({
      instruments: INSTRUMENTS,
      timeframes: Object.keys(TF_MAP),
      clock: { open: false, summary: "Hosted cloud view — live FX runs 24/5" },
      paper_endpoint: ALPACA_PAPER_URL,
      hosted: true,
    });
  }

  if (path === "/api/market") {
    const sym = (url.searchParams.get("symbol") || "XAUUSD").toUpperCase();
    const tf = (url.searchParams.get("tf") || "1h").toLowerCase();
    const inst = INSTRUMENTS[sym];
    const tfDef = TF_MAP[tf];
    if (!inst || !tfDef) return Response.json({ error: "Unsupported symbol or timeframe." }, { status: 400 });
    try {
      let bars = await fetchYahoo(inst.yahoo, tfDef.interval, tfDef.range);
      if (tfDef.aggregate) bars = aggregateBars(bars, tfDef.aggregate);
      const last = bars[bars.length - 1], prev = bars[bars.length - 2] || last;
      const changePct = prev?.close ? ((last.close - prev.close) / prev.close) * 100 : 0;
      return Response.json({ symbol: sym, meta: inst, tf, last: last?.close ?? null, changePct, bars, fetchedAt: new Date().toISOString() });
    } catch (err) {
      return Response.json({ error: String(err) }, { status: 502 });
    }
  }

  if (path === "/api/calendar") {
    try {
      const r = await fetch(FF_CALENDAR_URL, { headers: { "User-Agent": "Mozilla/5.0 (compatible; AURUMTerminal/3.0)" } });
      const events = r.ok ? await r.json() : [];
      return Response.json({ ok: r.ok, events: Array.isArray(events) ? events : [], source: FF_CALENDAR_URL });
    } catch (err) {
      return Response.json({ ok: false, events: [], error: String(err) }, { status: 502 });
    }
  }

  if (path === "/api/strength") {
    const raw: Record<string, number[]> = { USD: [], EUR: [], GBP: [], JPY: [], AUD: [], CAD: [], XAU: [] };
    const pairs: [string, string, string][] = [
      ["EURUSD=X", "EUR", "USD"], ["GBPUSD=X", "GBP", "USD"], ["JPY=X", "USD", "JPY"],
      ["AUDUSD=X", "AUD", "USD"], ["CAD=X", "USD", "CAD"], ["GC=F", "XAU", "USD"],
    ];
    await Promise.all(pairs.map(async ([y, b, q]) => {
      try {
        const bars = await fetchYahoo(y, "1h", "5d");
        if (bars.length >= 25 && bars[bars.length - 25].close) {
          const pct = ((bars[bars.length - 1].close - bars[bars.length - 25].close) / bars[bars.length - 25].close) * 100;
          raw[b].push(pct); raw[q].push(-pct);
        }
      } catch {}
    }));
    const avgs: Record<string, number> = {};
    for (const [k, v] of Object.entries(raw)) avgs[k] = v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    const vals = Object.values(avgs);
    const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    const ranked = Object.entries(avgs).map(([currency, pct]) => ({
      currency, pct24h: Number(pct.toFixed(3)), score: Math.round(((pct - lo) / span) * 100),
    })).sort((a, b) => b.score - a.score);
    return Response.json({ ranked, updatedAt: new Date().toISOString() });
  }

  if (path === "/api/mtf") {
    const sym = (url.searchParams.get("symbol") || "XAUUSD").toUpperCase();
    const inst = INSTRUMENTS[sym];
    if (!inst) return Response.json({ error: "Unsupported symbol." }, { status: 400 });
    const matrix: Record<string, any> = {};
    await Promise.all(Object.entries(TF_MAP).map(async ([tfk, def]) => {
      try {
        let bars = await fetchYahoo(inst.yahoo, def.interval, def.range);
        if (def.aggregate) bars = aggregateBars(bars, def.aggregate);
        if (bars.length >= 21) {
          const c = bars.map((b) => b.close);
          const e9 = c.slice(-9).reduce((a, b) => a + b, 0) / 9;
          const e21 = c.slice(-21).reduce((a, b) => a + b, 0) / 21;
          const slope = c[c.length - 1] - c[c.length - 5];
          const bias = e9 > e21 && slope >= 0 ? "bull" : e9 < e21 && slope <= 0 ? "bear" : "neutral";
          const chgPct = c[c.length - 2] ? ((c[c.length - 1] - c[c.length - 2]) / c[c.length - 2]) * 100 : 0;
          matrix[tfk] = { bias, last: Number(c[c.length - 1].toFixed(inst.decimals)), chgPct: Number(chgPct.toFixed(3)) };
        }
      } catch { matrix[tfk] = { bias: "neutral", last: null, chgPct: 0 }; }
    }));
    return Response.json({ symbol: sym, matrix });
  }

  if (path === "/api/brokers") {
    const alp = await alpacaInfo();
    return Response.json({
      brokers: [
        { broker: "alpaca", name: "Alpaca Paper Trading", endpoint: ALPACA_PAPER_URL, ...alp, assets: "US Stocks + Gold/FX Proxy ETFs" },
        { broker: "oanda", name: "OANDA v20 Practice", endpoint: "https://api-fxpractice.oanda.com", connected: false, error: "Add OANDA_API_KEY & OANDA_ACCOUNT_ID in Netlify Env Vars." },
        { broker: "capital", name: "Capital.com Demo REST", endpoint: "https://demo-api-capital.backend-capital.com", connected: false, error: "Add Capital.com demo env vars in Netlify." },
        { broker: "mt5", name: "MetaTrader 5 (Local Windows Only)", endpoint: "Desktop Terminal", connected: false, error: "MT5 requires your local Windows PC (run trading-terminal/backend/server.py locally)." },
      ],
    });
  }

  if (path === "/api/positions/all") {
    const alp = await alpacaInfo();
    return Response.json({ positions: alp.positions || [], orders: alp.open_orders || [], alpaca: alp, mt5: { connected: false, positions: [], orders: [] } });
  }

  if (path === "/api/alpaca/account") {
    return Response.json(await alpacaInfo());
  }

  if (path === "/api/alpaca/project") {
    const sym = (url.searchParams.get("symbol") || "GLD").toUpperCase();
    const dir = (url.searchParams.get("dir") || "bull").toLowerCase();
    const inst = INSTRUMENTS[sym];
    if (!inst) return Response.json({ error: "Unsupported symbol." }, { status: 400 });
    const bars = await fetchYahoo(inst.yahoo, "1h", "14d");
    const trs = bars.slice(1).map((b, i) => Math.max(b.high - b.low, Math.abs(b.high - bars[i].close), Math.abs(b.low - bars[i].close)));
    const atr = trs.slice(-14).reduce((a, b) => a + b, 0) / Math.min(14, trs.length || 1);
    const last = bars[bars.length - 1].close;
    const risk = Math.max(atr * 1.5, last * 0.004);
    const stop = dir === "bear" ? last + risk : last - risk;
    const target = dir === "bear" ? last - risk * 2 : last + risk * 2;
    return Response.json({
      ok: true,
      ticket: {
        symbol: sym, side: dir === "bear" ? "sell" : "buy", qty: 1, decimals: inst.decimals,
        entry: Number(last.toFixed(inst.decimals)), stop: Number(stop.toFixed(inst.decimals)), target: Number(target.toFixed(inst.decimals)),
        max_loss: Number(risk.toFixed(2)), reward_risk: 2.0, projected_stop_applied: true,
        note: "Cloud preview projection. Connect Alpaca env vars or run locally for MT5.",
      },
    });
  }

  if (path === "/api/pipeline/run" || path === "/api/skills/run") {
    return Response.json({
      ok: false,
      output: "The 11 local Python scripts run on your Windows PC via `python trading-terminal/backend/server.py`. Hosted Netlify serves live charts, FX/Gold scanners, Forex Factory calendar, strength meter, MTF heatmap, scorecard & journal 24/7.",
      steps: [],
      risk_status: "LOCAL_ONLY",
    });
  }

  return Response.json({ error: "Endpoint not available on static cloud host." }, { status: 404 });
};

export const config = {
  path: "/api/*",
};
