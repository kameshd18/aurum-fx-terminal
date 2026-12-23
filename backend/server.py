#!/usr/bin/env python3
"""
AURUM Terminal Backend — Zero-dependency Python API server.

Connects:
- React/Vite production SPA (trading-terminal/frontend/dist)
- Live Forex Factory Economic Calendar (nfs.faireconomy.media JSON feed)
- Live Yahoo Finance OHLC for FX pairs, Metals, Alpaca FX/Gold ETFs, and US Stocks
- ALL 11 day-trader-skill scripts in .agents/skills/trader-*
- Strictly PAPER-LOCKED Alpaca API (https://paper-api.alpaca.markets, PA... account)
"""

from __future__ import annotations

import datetime as dt
import hmac
import json
import math
import mimetypes
import os
import pathlib
import re
import secrets
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import brokers as fx_brokers

# Hard-locked Alpaca Paper endpoint — never configurable to live.
ALPACA_PAPER_BASE = "https://paper-api.alpaca.markets"
FF_CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json"
HOST = "127.0.0.1"
PORT = int(os.environ.get("TERMINAL_PORT", "8795"))

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
TERMINAL_DIR = pathlib.Path(__file__).resolve().parent.parent
DIST_DIR = TERMINAL_DIR / "frontend" / "dist"
SKILLS_DIR = ROOT / ".agents" / "skills"
TRADER_DIR = ROOT / "trader"
STATE_DIR = TRADER_DIR / "state"
DESK_LOG_FILE = STATE_DIR / "terminal_log.json"

DESK_TOKEN = secrets.token_urlsafe(24)
PYTHON_EXE = sys.executable or "python"
SYMBOL_RE = re.compile(r"^[A-Z]{1,5}(\.[A-Z])?$")

# FX & Metals mapped to their executable Alpaca Paper ETF proxies
INSTRUMENTS: dict[str, dict[str, Any]] = {
    "XAUUSD": {"yahoo": "GC=F", "label": "XAU/USD (Gold)", "tv": "OANDA:XAUUSD", "etf": "GLD", "etf_label": "SPDR Gold Trust", "pip": 0.1, "decimals": 2, "group": "metal"},
    "XAGUSD": {"yahoo": "SI=F", "label": "XAG/USD (Silver)", "tv": "OANDA:XAGUSD", "etf": "SLV", "etf_label": "iShares Silver Trust", "pip": 0.01, "decimals": 3, "group": "metal"},
    "EURUSD": {"yahoo": "EURUSD=X", "label": "EUR/USD", "tv": "OANDA:EURUSD", "etf": "FXE", "etf_label": "Invesco Euro ETF", "pip": 0.0001, "decimals": 5, "group": "forex"},
    "GBPUSD": {"yahoo": "GBPUSD=X", "label": "GBP/USD", "tv": "OANDA:GBPUSD", "etf": "FXB", "etf_label": "Invesco Pound ETF", "pip": 0.0001, "decimals": 5, "group": "forex"},
    "USDJPY": {"yahoo": "JPY=X", "label": "USD/JPY", "tv": "OANDA:USDJPY", "etf": "FXY", "etf_label": "Invesco Yen ETF (inv.)", "pip": 0.01, "decimals": 3, "group": "forex", "invert_etf": True},
    "AUDUSD": {"yahoo": "AUDUSD=X", "label": "AUD/USD", "tv": "OANDA:AUDUSD", "etf": "FXA", "etf_label": "Invesco Aussie ETF", "pip": 0.0001, "decimals": 5, "group": "forex"},
    "USDCAD": {"yahoo": "CAD=X", "label": "USD/CAD", "tv": "OANDA:USDCAD", "etf": "UUP", "etf_label": "US Dollar Bullish ETF", "pip": 0.0001, "decimals": 5, "group": "forex"},
    "GLD": {"yahoo": "GLD", "label": "GLD (Gold ETF)", "tv": "AMEX:GLD", "etf": "GLD", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "etf"},
    "SLV": {"yahoo": "SLV", "label": "SLV (Silver ETF)", "tv": "AMEX:SLV", "etf": "SLV", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "etf"},
    "FXE": {"yahoo": "FXE", "label": "FXE (Euro ETF)", "tv": "AMEX:FXE", "etf": "FXE", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "etf"},
    "UUP": {"yahoo": "UUP", "label": "UUP (USD ETF)", "tv": "AMEX:UUP", "etf": "UUP", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "etf"},
    "SPY": {"yahoo": "SPY", "label": "SPY (S&P 500)", "tv": "AMEX:SPY", "etf": "SPY", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "stock"},
    "NVDA": {"yahoo": "NVDA", "label": "NVDA", "tv": "NASDAQ:NVDA", "etf": "NVDA", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "stock"},
    "TSLA": {"yahoo": "TSLA", "label": "TSLA", "tv": "NASDAQ:TSLA", "etf": "TSLA", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "stock"},
    "AMZN": {"yahoo": "AMZN", "label": "AMZN", "tv": "NASDAQ:AMZN", "etf": "AMZN", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "stock"},
    "NFLX": {"yahoo": "NFLX", "label": "NFLX", "tv": "NASDAQ:NFLX", "etf": "NFLX", "etf_label": "Direct Alpaca Paper", "pip": 0.01, "decimals": 2, "group": "stock"},
}

TF_MAP = {
    "15m": {"interval": "15m", "range": "10d"},
    "1h": {"interval": "1h", "range": "30d"},
    "4h": {"interval": "1h", "range": "60d", "aggregate": 4},
    "1d": {"interval": "1d", "range": "1y"},
}

DEFAULT_STOCK_UNIVERSE = (
    "AAPL,MSFT,NVDA,AMZN,META,GOOGL,TSLA,AMD,NFLX,INTC,AVGO,ORCL,CRM,CSCO,QCOM,"
    "GLD,SLV,FXE,FXB,FXY,UUP,SPY,QQQ,JPM,BAC,V,MA,UNH,XOM,WMT,KO,GM,F"
)

_CAL_CACHE: dict[str, Any] = {"ts": 0.0, "events": []}
_CAL_LOCK = threading.Lock()


def now_utc_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def read_json(path: pathlib.Path, default: Any = None) -> Any:
    try:
        if not path.exists():
            return default
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def write_json(path: pathlib.Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    tmp.replace(path)


def log_event(event: str, level: str = "info", detail: str = "") -> None:
    rows = read_json(DESK_LOG_FILE, [])
    if not isinstance(rows, list):
        rows = []
    rows.insert(0, {"ts": now_utc_iso(), "level": level, "event": event, "detail": detail})
    write_json(DESK_LOG_FILE, rows[:150])


def get_alpaca_credentials() -> tuple[str | None, str | None, str]:
    k = os.environ.get("ALPACA_API_KEY")
    s = os.environ.get("ALPACA_SECRET_KEY")
    if k and s:
        return k, s, "env"

    mcp_path = pathlib.Path.home() / ".gemini" / "config" / "mcp_config.json"
    mcp_data = read_json(mcp_path, {})
    if isinstance(mcp_data, dict):
        env_block = mcp_data.get("mcpServers", {}).get("alpaca", {}).get("env", {})
        if isinstance(env_block, dict):
            ak, sk = env_block.get("ALPACA_API_KEY"), env_block.get("ALPACA_SECRET_KEY")
            if ak and sk and "PASTE_YOUR" not in str(ak) and "YOUR_NEW" not in str(ak):
                return str(ak), str(sk), "mcp_config"
    return None, None, "missing"


def alpaca_req(method: str, path: str, body: dict[str, Any] | None = None) -> tuple[int, Any]:
    key, secret, _ = get_alpaca_credentials()
    if not key or not secret:
        return 0, {"error": "Alpaca Paper API keys not found."}
    url = f"{ALPACA_PAPER_BASE}{path}"
    assert url.startswith("https://paper-api.alpaca.markets/"), "Paper-only lock!"
    headers = {
        "APCA-API-KEY-ID": key,
        "APCA-API-SECRET-KEY": secret,
        "Accept": "application/json",
    }
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            raw = r.read().decode("utf-8")
            return r.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            return exc.code, json.loads(raw)
        except json.JSONDecodeError:
            return exc.code, {"message": raw[:400]}
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return 0, {"error": str(exc)}


def get_account_snapshot() -> dict[str, Any]:
    key, secret, src = get_alpaca_credentials()
    if not key or not secret:
        return {"connected": False, "source": "missing", "error": "No Alpaca paper keys configured."}
    st, acct = alpaca_req("GET", "/v2/account")
    if st != 200 or not isinstance(acct, dict):
        return {"connected": False, "source": src, "error": acct.get("message") or acct.get("error") or f"HTTP {st}"}
    acct_num = str(acct.get("account_number", ""))
    _, pos = alpaca_req("GET", "/v2/positions")
    _, ords = alpaca_req("GET", "/v2/orders?status=open&nested=true&limit=50")
    return {
        "connected": True,
        "source": src,
        "is_paper": acct_num.startswith("PA"),
        "account_number": acct_num,
        "status": acct.get("status"),
        "cash": float(acct.get("cash") or 0),
        "equity": float(acct.get("equity") or 0),
        "buying_power": float(acct.get("buying_power") or 0),
        "portfolio_value": float(acct.get("portfolio_value") or 0),
        "positions": pos if isinstance(pos, list) else [],
        "open_orders": ords if isinstance(ords, list) else [],
        "checked_at": now_utc_iso(),
    }


def fetch_yahoo(symbol: str, interval: str, rng: str) -> list[dict[str, Any]]:
    last_err = "Unknown error"
    for host in ("query2.finance.yahoo.com", "query1.finance.yahoo.com"):
        url = f"https://{host}/v8/finance/chart/{urllib.parse.quote(symbol)}?range={rng}&interval={interval}"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; AURUMTerminal/2.0)"})
        try:
            with urllib.request.urlopen(req, timeout=12) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                result = (data.get("chart", {}).get("result") or [None])[0]
                if not result:
                    last_err = f"Empty payload from {host}"
                    continue
                ts = result.get("timestamp") or []
                q = (result.get("indicators", {}).get("quote") or [{}])[0]
                opens, highs, lows, closes = q.get("open") or [], q.get("high") or [], q.get("low") or [], q.get("close") or []
                vols = q.get("volume") or []
                seen: dict[int, dict[str, Any]] = {}
                for i, t in enumerate(ts):
                    o = opens[i] if i < len(opens) else None
                    h = highs[i] if i < len(highs) else None
                    l = lows[i] if i < len(lows) else None
                    c = closes[i] if i < len(closes) else None
                    if None in (o, h, l, c):
                        continue
                    v = vols[i] if i < len(vols) and vols[i] is not None else 0
                    ti = int(t)
                    seen[ti] = {"time": ti, "open": float(o), "high": float(h), "low": float(l), "close": float(c), "volume": float(v)}
                return [seen[k] for k in sorted(seen)]
        except Exception as exc:
            last_err = str(exc)
    raise RuntimeError(last_err)


def aggregate_bars(bars: list[dict[str, Any]], hours: int) -> list[dict[str, Any]]:
    sec = hours * 3600
    buckets: dict[int, dict[str, Any]] = {}
    for b in bars:
        k = (b["time"] // sec) * sec
        if k not in buckets:
            buckets[k] = dict(b, time=k)
        else:
            p = buckets[k]
            p["high"] = max(p["high"], b["high"])
            p["low"] = min(p["low"], b["low"])
            p["close"] = b["close"]
            p["volume"] += b["volume"]
    return [buckets[k] for k in sorted(buckets)]


def fetch_ff_calendar(force: bool = False) -> dict[str, Any]:
    with _CAL_LOCK:
        if not force and time.monotonic() - _CAL_CACHE["ts"] < 300 and _CAL_CACHE["events"]:
            return {"ok": True, "cached": True, "events": _CAL_CACHE["events"], "source": FF_CALENDAR_URL}
    req = urllib.request.Request(FF_CALENDAR_URL, headers={"User-Agent": "Mozilla/5.0 (compatible; AURUMTerminal/2.0)"})
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            events = data if isinstance(data, list) else []
            with _CAL_LOCK:
                _CAL_CACHE["ts"] = time.monotonic()
                _CAL_CACHE["events"] = events
            return {"ok": True, "cached": False, "events": events, "source": FF_CALENDAR_URL, "fetchedAt": now_utc_iso()}
    except Exception as exc:
        with _CAL_LOCK:
            if _CAL_CACHE["events"]:
                return {"ok": True, "cached": True, "events": _CAL_CACHE["events"], "warning": str(exc)}
        return {"ok": False, "events": [], "error": f"Forex Factory calendar unavailable: {exc}"}


def run_skill(skill: str, script: str, args: list[str], timeout: int = 60) -> dict[str, Any]:
    path = SKILLS_DIR / skill / script
    if not path.exists():
        return {"ok": False, "returncode": -1, "stdout": "", "stderr": f"Skill script not found: {skill}/{script}"}
    try:
        proc = subprocess.run(
            [PYTHON_EXE, str(path), *args],
            cwd=str(ROOT),
            capture_output=True,
            text=True,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
        )
        return {
            "ok": proc.returncode == 0,
            "returncode": proc.returncode,
            "stdout": proc.stdout.strip(),
            "stderr": proc.stderr.strip(),
        }
    except subprocess.TimeoutExpired:
        return {"ok": False, "returncode": -1, "stdout": "", "stderr": f"{script} timed out ({timeout}s)"}
    except Exception as exc:
        return {"ok": False, "returncode": -1, "stdout": "", "stderr": str(exc)}


def get_clock() -> dict[str, Any]:
    r = run_skill("trader-alerts", "alerts.py", ["clock"], timeout=10)
    txt = r["stdout"] or r["stderr"]
    return {"open": r["returncode"] == 0, "summary": txt.splitlines()[0] if txt else "Clock unavailable", "raw": txt}


def sanitize_config(cfg: dict[str, Any]) -> dict[str, Any]:
    out = dict(cfg)
    if "sec_user_agent" in out:
        v = str(out.get("sec_user_agent") or "")
        out["sec_user_agent"] = "Configured locally" if (v and "example.com" not in v.lower()) else "Not configured"
    out["paper"] = True
    return out


def compute_projected_etf_bracket(sym: str, direction: str, cfg: dict[str, Any], broker: str = "alpaca") -> dict[str, Any]:
    """
    Fetch fresh OHLC for an executable symbol (Alpaca ETF/Stock OR FX/Gold pair for MT5/OANDA/Capital)
    and compute a projected ATR-based stop-loss and take-profit bracket.
    """
    inst = INSTRUMENTS.get(sym.upper())
    yahoo_sym = inst["yahoo"] if inst else sym.upper()
    decimals = int(inst["decimals"]) if inst else 2
    bars = fetch_yahoo(yahoo_sym, "1h", "14d")
    if len(bars) < 20:
        raise ValueError(f"Not enough bar data for {sym}")
    trs = []
    for i in range(1, len(bars)):
        pc = bars[i - 1]["close"]
        b = bars[i]
        trs.append(max(b["high"] - b["low"], abs(b["high"] - pc), abs(b["low"] - pc)))
    atr = sum(trs[-14:]) / min(14, len(trs))
    last = bars[-1]["close"]

    is_fx_broker = broker.lower() in ("mt5", "oanda", "capital")
    side = "sell" if (is_fx_broker and direction == "bear") else "buy"
    risk_ps = max(atr * 1.5, last * 0.004)
    if side == "buy":
        stop = round(last - risk_ps, decimals)
        tp = round(last + risk_ps * 2.0, decimals)
    else:
        stop = round(last + risk_ps, decimals)
        tp = round(last - risk_ps * 2.0, decimals)
    risk_ps = round(abs(last - stop), decimals)

    if broker.lower() == "mt5":
        return {
            "symbol": sym.upper(),
            "side": side,
            "qty": 0.01,
            "decimals": decimals,
            "entry": round(last, decimals),
            "stop": stop,
            "target": tp,
            "risk_per_share": risk_ps,
            "max_loss": round(risk_ps * (1.0 if "XAU" in sym.upper() else (50.0 if "XAG" in sym.upper() else 1000.0)), 2),
            "reward_risk": 2.0,
            "atr": round(atr, decimals),
            "notional": 0.01,
            "projected_stop_applied": False,
            "note": f"MT5 Demo minimum lot (0.01) with 1.5× ATR stop-loss and 2R take-profit ({side.upper()}).",
        }

    budget = float(cfg.get("budget", 5000))
    max_loss = float(cfg.get("max_loss_per_trade_usd", 50))
    max_order = float(cfg.get("max_order_usd", 4000))
    max_pos = budget * (float(cfg.get("max_position_pct", 75)) / 100.0)

    raw_qty = min(
        math.floor(max_loss / max(risk_ps, 0.01)),
        math.floor(max_order / last),
        math.floor(max_pos / last),
    )
    projected_override = False
    reason = ""
    if raw_qty < 1:
        qty = 1
        projected_override = True
        reason = f"Rule limit (${max_loss:.0f} max loss) fit 0 shares; projected 1 share with ATR stop-loss at ${stop:.{decimals}f}."
    else:
        qty = raw_qty
        if direction == "bear":
            reason = "Signal bias is bearish on proxy; long bracket prepared only if confirmed manually."

    return {
        "symbol": sym.upper(),
        "side": side,
        "qty": qty,
        "decimals": decimals,
        "entry": round(last, decimals),
        "stop": stop,
        "target": tp,
        "risk_per_share": risk_ps,
        "max_loss": round(qty * risk_ps, 2),
        "reward_risk": round(abs(tp - last) / max(risk_ps, 0.00001), 2),
        "atr": round(atr, decimals),
        "notional": round(qty * last, 2),
        "projected_stop_applied": projected_override,
        "note": reason,
    }


def execute_paper_order(payload: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    cfg = read_json(TRADER_DIR / "config.json", {})
    if cfg.get("paper") is not True:
        return 403, {"ok": False, "error": "Hard-locked safety block: paper must be true."}
    if payload.get("confirmation") != "EXECUTE PAPER BRACKET":
        return 400, {"ok": False, "error": "Explicit modal confirmation required."}

    acct = get_account_snapshot()
    if not acct.get("connected"):
        return 502, {"ok": False, "error": f"Alpaca offline: {acct.get('error')}"}
    if not acct.get("is_paper"):
        return 403, {"ok": False, "error": "SAFETY BLOCK: Account is not a PA... paper account."}

    action = payload.get("action")
    if action == "place_bracket":
        sym = str(payload.get("symbol", "")).upper().strip()
        if not SYMBOL_RE.match(sym):
            return 400, {"ok": False, "error": f"Invalid Alpaca stock/ETF symbol: {sym}"}
        qty = int(payload.get("qty", 0))
        stop = float(payload.get("stop", 0))
        target = float(payload.get("target", 0))
        entry = float(payload.get("entry", 0))
        use_projected_stop = bool(payload.get("use_projected_stop", True))

        if qty <= 0:
            return 400, {"ok": False, "error": "Quantity must be >= 1."}
        # If stop/target hit a rule issue or are missing, automatically apply projected stop-loss!
        projected_applied = False
        if use_projected_stop and (stop <= 0 or target <= 0 or stop >= entry or target <= entry):
            proj = compute_projected_etf_bracket(sym, "bull", cfg)
            entry, stop, target = proj["entry"], proj["stop"], proj["target"]
            projected_applied = True
        if stop <= 0 or target <= 0 or stop >= target:
            return 400, {"ok": False, "error": "Bracket requires valid stop-loss and take-profit prices."}

        body = {
            "symbol": sym,
            "qty": str(qty),
            "side": "buy",
            "type": "market",
            "time_in_force": "day",
            "order_class": "bracket",
            "stop_loss": {"stop_price": f"{stop:.2f}"},
            "take_profit": {"limit_price": f"{target:.2f}"},
        }
        st, resp = alpaca_req("POST", "/v2/orders", body)
        if st in (200, 201):
            log_event(
                f"PAPER BRACKET: BUY {qty} {sym}",
                "success",
                f"SL ${stop:.2f} | TP ${target:.2f} | Projected stop: {projected_applied or bool(payload.get('projected_stop_applied'))} | ID {resp.get('id')}",
            )
            return 200, {"ok": True, "order": resp, "projected_stop_applied": projected_applied}
        log_event(f"Paper order rejected: {sym}", "error", resp.get("message") or str(resp))
        return 400, {"ok": False, "error": resp.get("message") or resp.get("error") or f"HTTP {st}"}

    if action == "flatten":
        sym = str(payload.get("symbol", "")).upper().strip()
        if not SYMBOL_RE.match(sym):
            return 400, {"ok": False, "error": "Invalid symbol."}
        for o in acct.get("open_orders") or []:
            if o.get("symbol") == sym and o.get("id"):
                alpaca_req("DELETE", f"/v2/orders/{urllib.parse.quote(str(o['id']))}")
        st, resp = alpaca_req("DELETE", f"/v2/positions/{urllib.parse.quote(sym)}")
        if st in (200, 204):
            log_event(f"FLATTEN PAPER: {sym}", "success", "Canceled open bracket legs and closed position.")
            return 200, {"ok": True, "result": resp}
        return 400, {"ok": False, "error": resp.get("message") or f"HTTP {st}"}

    if action == "cancel":
        oid = str(payload.get("order_id", "")).strip()
        if not re.match(r"^[a-fA-F0-9-]+$", oid):
            return 400, {"ok": False, "error": "Invalid order ID."}
        st, resp = alpaca_req("DELETE", f"/v2/orders/{oid}")
        if st in (200, 204):
            log_event("Canceled paper order", "info", oid)
            return 200, {"ok": True}
        return 400, {"ok": False, "error": resp.get("message") or f"HTTP {st}"}

    return 400, {"ok": False, "error": f"Unknown action: {action}"}


def run_skill_hub(skill: str, params: dict[str, Any]) -> dict[str, Any]:
    """Dispatch any of the 11 day-trader-skill tools cleanly."""
    sym = str(params.get("symbol", "NVDA")).upper().strip()
    if sym and not SYMBOL_RE.match(sym):
        sym = "NVDA"
    cfg = read_json(TRADER_DIR / "config.json", {})
    has_sec = bool(cfg.get("sec_user_agent") and "example.com" not in str(cfg.get("sec_user_agent", "")).lower())

    if skill == "scanner":
        mode = str(params.get("mode", "daily"))
        if mode not in ("daily", "orb"):
            mode = "daily"
        syms = str(params.get("symbols") or DEFAULT_STOCK_UNIVERSE)
        res = run_skill("trader-scanner", "scan.py", [mode, "--symbols", syms], timeout=90)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"], "data": read_json(TRADER_DIR / "watchlist.json")}

    if skill == "news":
        args = ["--tickers", sym, "--hours", "72", "--dry-run"]
        if not has_sec:
            args.append("--no-sec")
        res = run_skill("trader-news", "news.py", args, timeout=30)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"]}

    if skill == "entry":
        now_arg = []
        if not get_clock()["open"]:
            d = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=5)).date() - dt.timedelta(days=1)
            while d.weekday() >= 5:
                d -= dt.timedelta(days=1)
            now_arg = ["--now", f"{d.isoformat()} 15:55"]
        res = run_skill("trader-entry", "entry.py", ["check", sym, "--write", *now_arg], timeout=25)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"], "data": read_json(TRADER_DIR / "entry.json")}

    if skill == "exit":
        target = str(params.get("target", "2R"))
        if not re.match(r"^\d+(\.\d+)?R$", target, re.I):
            target = "2R"
        now_arg = []
        if not get_clock()["open"]:
            d = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=5)).date() - dt.timedelta(days=1)
            while d.weekday() >= 5:
                d -= dt.timedelta(days=1)
            now_arg = ["--now", f"{d.isoformat()} 15:55"]
        res = run_skill("trader-exit", "exit.py", ["plan", "--stop", "or-mid", "--target", target, "--write", *now_arg], timeout=20)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"], "data": read_json(TRADER_DIR / "plan.json")}

    if skill == "timemachine":
        res = run_skill("trader-timemachine", "timemachine.py", ["run", "--until", "15:55", "--write"], timeout=45)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"]}

    if skill == "budget":
        res = run_skill("trader-budget", "size.py", ["--write"], timeout=15)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"], "data": read_json(TRADER_DIR / "orders.json")}

    if skill == "risk":
        res = run_skill("trader-risk", "check.py", [], timeout=15)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"], "data": read_json(TRADER_DIR / "state" / "risk.json")}

    if skill == "broker":
        res = run_skill("trader-broker", "ticket.py", ["show"], timeout=15)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"]}

    if skill == "alerts":
        sub = str(params.get("sub", "list"))
        if sub == "clock":
            args = ["clock"]
        elif sub == "check":
            args = ["check"]
        elif sub == "quote":
            args = ["quote", sym, "--write"]
        else:
            args = ["list"]
        res = run_skill("trader-alerts", "alerts.py", args, timeout=20)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"]}

    if skill == "analyst":
        if not has_sec:
            return {"skill": skill, "ok": False, "output": "Set sec_user_agent (Name email) in trader/config.json locally to run SEC EDGAR Earnings Analyst."}
        res = run_skill("trader-analyst", "facts.py", [sym], timeout=30)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"]}

    if skill == "pelosi":
        member = str(params.get("member", "pelosi")).strip() or "pelosi"
        if not re.match(r"^[A-Za-z .'-]{2,40}$", member):
            member = "pelosi"
        res = run_skill("trader-pelosi", "ptr.py", ["index", "--member", member], timeout=30)
        return {"skill": skill, "ok": res["ok"], "output": res["stdout"] or res["stderr"]}

    return {"skill": skill, "ok": False, "output": f"Unknown skill: {skill}"}


def run_full_11_skill_pipeline(symbol: str, target: str = "2R") -> dict[str, Any]:
    """
    Runs the full day-trader-skill pipeline in one call and produces a single
    click-to-execute paper ticket card with Stop-Loss and Take-Profit pre-filled.
    """
    sym = symbol.upper().strip()
    if not SYMBOL_RE.match(sym):
        return {"ok": False, "error": f"Invalid ticker: {symbol}"}
    cfg = read_json(TRADER_DIR / "config.json", {})
    has_sec = bool(cfg.get("sec_user_agent") and "example.com" not in str(cfg.get("sec_user_agent", "")).lower())

    clock = get_clock()
    now_arg: list[str] = []
    if not clock["open"]:
        d = (dt.datetime.now(dt.timezone.utc) - dt.timedelta(hours=5)).date() - dt.timedelta(days=1)
        while d.weekday() >= 5:
            d -= dt.timedelta(days=1)
        now_arg = ["--now", f"{d.isoformat()} 15:55"]

    steps: list[dict[str, Any]] = []
    def record(id_: str, label: str, ok: bool, summary: str) -> None:
        steps.append({"id": id_, "label": label, "ok": ok, "summary": summary[:260]})

    # 1. scanner
    sc = run_skill("trader-scanner", "scan.py", ["daily", "--symbols", sym], timeout=25)
    record("scanner", "1. Chart Scanner", sc["ok"], sc["stdout"].splitlines()[-2] if len(sc["stdout"].splitlines()) >= 2 else (sc["stdout"] or sc["stderr"] or "Scanned"))

    # 2. news
    n_args = ["--tickers", sym, "--hours", "72", "--dry-run"]
    if not has_sec:
        n_args.append("--no-sec")
    nw = run_skill("trader-news", "news.py", n_args, timeout=25)
    headline_line = next((l.strip() for l in nw["stdout"].splitlines() if "Yahoo Finance" in l or "8-K" in l), "No major headlines found")
    record("news", "2. News Monitor", True, headline_line)

    # 3. entry
    en = run_skill("trader-entry", "entry.py", ["check", sym, "--write", *now_arg], timeout=25)
    en_data = read_json(TRADER_DIR / "entry.json", {})
    record("entry", "3. Entry Timer", en_data.get("status") == "triggered", en_data.get("status", "unknown") + (f" @ ${en_data.get('price')}" if en_data.get("price") else ""))

    # 4. exit
    if en_data.get("status") == "triggered":
        ex = run_skill("trader-exit", "exit.py", ["plan", "--stop", "or-mid", "--target", target, "--write", *now_arg], timeout=20)
        plan = read_json(TRADER_DIR / "plan.json", {}) if ex["ok"] else {}
        record("exit", "4. Exit Planner", ex["ok"], f"Entry ${plan.get('entry')} · SL ${plan.get('stop')} · TP ${plan.get('target')}" if ex["ok"] else (ex["stdout"] or ex["stderr"]))
    else:
        plan = {}
        record("exit", "4. Exit Planner", False, "No trigger — using projected ATR stop-loss fallback")

    # 5. timemachine
    tm_summary = "Skipped (using projected fallback)"
    tm_ok = False
    tm_stats = None
    if plan.get("entry"):
        tm = run_skill("trader-timemachine", "timemachine.py", ["run", "--until", "15:55", "--write"], timeout=40)
        tm_ok = tm["ok"]
        if tm["ok"]:
            tj = read_json(TRADER_DIR / "timemachine.json", {})
            mc = tj.get("mc") or {}
            tm_stats = {
                "p_target": mc.get("p_target"),
                "p_stop": mc.get("p_stop"),
                "p_neither": mc.get("p_neither"),
                "avg_R": mc.get("avg_R"),
                "seed": mc.get("seed"),
                "verdict": tj.get("verdict"),
            }
            tm_summary = tj.get("verdict") or "Completed 10k replays"
        else:
            tm_summary = tm["stderr"] or tm["stdout"]
    record("timemachine", "5. Time Machine", tm_ok, tm_summary)

    # 6. budget & 7. risk (with projected stop-loss fallback!)
    proj_ticket = compute_projected_etf_bracket(sym, "bull", cfg)
    budget_ok = False
    risk_status = "PROJECTED_STOP"
    if plan.get("entry"):
        bg = run_skill("trader-budget", "size.py", ["--write", *now_arg], timeout=15)
        budget_ok = bg["ok"]
        if budget_ok:
            rk = run_skill("trader-risk", "check.py", [*now_arg], timeout=15)
            risk_status = "PASS" if rk["ok"] else "BLOCK→PROJECTED"
            record("budget", "6. Budget Manager", True, bg["stdout"].splitlines()[0] if bg["stdout"] else "Sized")
            record("risk", "7. Risk Manager", rk["ok"], "PASS" if rk["ok"] else "Blocked by rule → projected ATR stop-loss applied")
            if rk["ok"]:
                ord_json = read_json(TRADER_DIR / "orders.json", {})
                orders_list = ord_json.get("orders") if isinstance(ord_json, dict) else (ord_json if isinstance(ord_json, list) else [])
                o0 = orders_list[0] if orders_list else None
                if o0 and o0.get("symbol") == sym:
                    proj_ticket = {
                        "symbol": sym,
                        "side": "buy",
                        "qty": int(o0.get("qty") or proj_ticket["qty"]),
                        "entry": float(plan.get("entry") or proj_ticket["entry"]),
                        "stop": float(o0.get("stop_loss_stop_price") or plan.get("stop") or proj_ticket["stop"]),
                        "target": float(o0.get("take_profit_limit_price") or plan.get("target") or proj_ticket["target"]),
                        "max_loss": round(int(o0.get("qty") or 1) * abs(float(plan.get("entry") or 0) - float(plan.get("stop") or 0)), 2),
                        "reward_risk": float(plan.get("reward_risk") or 2.0),
                        "projected_stop_applied": False,
                        "note": "Passed trader-risk cleanly.",
                    }
        else:
            record("budget", "6. Budget Manager", False, (bg["stdout"] or bg["stderr"])[:140])
            record("risk", "7. Risk Manager", False, "Using projected ATR stop-loss bracket")
    else:
        record("budget", "6. Budget Manager", False, "Fallback sizing via projected ATR bracket")
        record("risk", "7. Risk Manager", False, "Projected stop-loss attached for manual confirm")

    # 8. broker preview, 9. alerts clock, 10. analyst, 11. pelosi
    br = run_skill("trader-broker", "ticket.py", ["show"], timeout=10)
    record("broker", "8. Order Executor", True, "Paper ticket ready for 1-click confirm" if br["stdout"] else "Ticket prepared (manual confirm required)")
    record("alerts", "9. Price Alerts", True, clock["summary"])
    if has_sec:
        an = run_skill("trader-analyst", "facts.py", [sym], timeout=25)
        record("analyst", "10. Earnings Analyst", an["ok"], (an["stdout"].splitlines()[0] if an["stdout"] else an["stderr"])[:160])
    else:
        record("analyst", "10. Earnings Analyst", False, "Configure sec_user_agent in trader/config.json")
    pe = run_skill("trader-pelosi", "ptr.py", ["index", "--member", "pelosi"], timeout=20)
    record("pelosi", "11. Pelosi Tracker", pe["ok"], (pe["stdout"].splitlines()[0] if pe["stdout"] else pe["stderr"])[:160])

    log_event(f"11-Skill Pipeline: {sym}", "info", f"{risk_status} | SL ${proj_ticket['stop']:.2f} | TP ${proj_ticket['target']:.2f}")
    return {
        "ok": True,
        "symbol": sym,
        "risk_status": risk_status,
        "ticket": proj_ticket,
        "timemachine": tm_stats,
        "steps": steps,
    }


class TerminalHandler(BaseHTTPRequestHandler):
    def log_message(self, fmt: str, *args: Any) -> None:
        return

    def _send_json(self, code: int, obj: Any) -> None:
        raw = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict[str, Any]:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0 or n > 262144:
            return {}
        try:
            d = json.loads(self.rfile.read(n).decode("utf-8", errors="replace"))
            return d if isinstance(d, dict) else {}
        except json.JSONDecodeError:
            return {}

    def _csrf_ok(self) -> bool:
        tok = self.headers.get("X-Desk-Token", "")
        return bool(tok) and hmac.compare_digest(tok, DESK_TOKEN)

    def do_GET(self) -> None:
        p = urllib.parse.urlparse(self.path)
        qs = urllib.parse.parse_qs(p.query)

        if p.path == "/api/bootstrap":
            self._send_json(200, {
                "instruments": INSTRUMENTS,
                "timeframes": list(TF_MAP.keys()),
                "clock": get_clock(),
                "config": sanitize_config(read_json(TRADER_DIR / "config.json", {})),
                "watchlist": read_json(TRADER_DIR / "watchlist.json"),
                "plan": read_json(TRADER_DIR / "plan.json"),
                "logs": read_json(DESK_LOG_FILE, []),
                "paper_endpoint": ALPACA_PAPER_BASE,
            })
            return

        if p.path == "/api/alpaca/account":
            self._send_json(200, get_account_snapshot())
            return

        if p.path == "/api/positions/all":
            alp = get_account_snapshot()
            mt = fx_brokers.mt5_positions()
            merged_pos = []
            for x in (alp.get("positions") or []):
                merged_pos.append({
                    "broker": "alpaca",
                    "ticket": x.get("symbol"),
                    "symbol": x.get("symbol"),
                    "side": x.get("side", "long"),
                    "qty": float(x.get("qty") or 0),
                    "avg_entry_price": float(x.get("avg_entry_price") or 0),
                    "current_price": float(x.get("current_price") or 0),
                    "sl": None,
                    "tp": None,
                    "unrealized_pl": float(x.get("unrealized_pl") or 0),
                })
            for x in (mt.get("positions") or []):
                merged_pos.append(x)
            merged_ord = []
            for o in (alp.get("open_orders") or []):
                merged_ord.append({"broker": "alpaca", "id": o.get("id"), "symbol": o.get("symbol"), "side": o.get("side"), "qty": o.get("qty"), "status": o.get("status")})
            for o in (mt.get("orders") or []):
                merged_ord.append(o)
            self._send_json(200, {"positions": merged_pos, "orders": merged_ord, "alpaca": alp, "mt5": mt})
            return

        if p.path == "/api/mtf":
            sym = qs.get("symbol", ["XAUUSD"])[0].upper()
            inst = INSTRUMENTS.get(sym)
            if not inst:
                self._send_json(400, {"error": "Unsupported symbol."})
                return
            out = {}
            for tf_k in ("15m", "1h", "4h", "1d"):
                tf_def = TF_MAP[tf_k]
                try:
                    bars = fetch_yahoo(inst["yahoo"], tf_def["interval"], tf_def["range"])
                    if tf_def.get("aggregate"):
                        bars = aggregate_bars(bars, int(tf_def["aggregate"]))
                    if len(bars) >= 21:
                        c = [b["close"] for b in bars]
                        e9 = sum(c[-9:]) / 9.0
                        e21 = sum(c[-21:]) / 21.0
                        slope = c[-1] - c[-5]
                        bias = "bull" if (e9 > e21 and slope >= 0) else ("bear" if (e9 < e21 and slope <= 0) else "neutral")
                        chg = ((c[-1] - c[-2]) / c[-2]) * 100.0 if c[-2] else 0.0
                        out[tf_k] = {"bias": bias, "last": round(c[-1], inst["decimals"]), "chgPct": round(chg, 3)}
                    else:
                        out[tf_k] = {"bias": "neutral", "last": None, "chgPct": 0}
                except Exception:
                    out[tf_k] = {"bias": "neutral", "last": None, "chgPct": 0}
            self._send_json(200, {"symbol": sym, "matrix": out})
            return

        if p.path == "/api/strength":
            # Relative currency strength (0-100) from 24-hour FX & Gold returns
            raw: dict[str, list[float]] = {c: [] for c in ("USD", "EUR", "GBP", "JPY", "AUD", "CAD", "XAU")}
            pair_map = [
                ("EURUSD=X", "EUR", "USD"),
                ("GBPUSD=X", "GBP", "USD"),
                ("JPY=X", "USD", "JPY"),
                ("AUDUSD=X", "AUD", "USD"),
                ("CAD=X", "USD", "CAD"),
                ("GC=F", "XAU", "USD"),
            ]
            for ysym, base, quote in pair_map:
                try:
                    bars = fetch_yahoo(ysym, "1h", "5d")
                    if len(bars) >= 25 and bars[-25]["close"]:
                        pct = ((bars[-1]["close"] - bars[-25]["close"]) / bars[-25]["close"]) * 100.0
                        raw[base].append(pct)
                        raw[quote].append(-pct)
                except Exception:
                    pass
            avgs = {k: (sum(v) / len(v) if v else 0.0) for k, v in raw.items()}
            lo, hi = min(avgs.values()), max(avgs.values())
            span = (hi - lo) if (hi - lo) > 1e-6 else 1.0
            ranked = sorted(
                [{"currency": k, "pct24h": round(v, 3), "score": round(((v - lo) / span) * 100)} for k, v in avgs.items()],
                key=lambda x: x["score"],
                reverse=True,
            )
            self._send_json(200, {"ranked": ranked, "updatedAt": now_utc_iso()})
            return

        if p.path == "/api/brokers":
            alp = get_account_snapshot()
            alp_card = {
                "broker": "alpaca",
                "name": "Alpaca Paper Trading",
                "endpoint": ALPACA_PAPER_BASE,
                "connected": bool(alp.get("connected")),
                "is_paper": bool(alp.get("is_paper")),
                "account_number": alp.get("account_number"),
                "currency": "USD",
                "equity": alp.get("equity"),
                "cash": alp.get("cash"),
                "assets": "US Stocks + Gold/FX Proxy ETFs (GLD, SLV, FXE, FXB, FXY, UUP)",
                "error": alp.get("error", ""),
            }
            self._send_json(200, {
                "brokers": [
                    alp_card,
                    fx_brokers.oanda_status(),
                    fx_brokers.capital_status(),
                    fx_brokers.mt5_status(),
                ]
            })
            return

        if p.path == "/api/calendar":
            force = qs.get("force", ["0"])[0] == "1"
            self._send_json(200, fetch_ff_calendar(force=force))
            return

        if p.path == "/api/market":
            sym = qs.get("symbol", ["XAUUSD"])[0].upper()
            tf = qs.get("tf", ["1h"])[0].lower()
            inst = INSTRUMENTS.get(sym)
            tf_def = TF_MAP.get(tf)
            if not inst or not tf_def:
                self._send_json(400, {"error": "Unsupported symbol or timeframe."})
                return
            try:
                bars = fetch_yahoo(inst["yahoo"], tf_def["interval"], tf_def["range"])
                if tf_def.get("aggregate"):
                    bars = aggregate_bars(bars, int(tf_def["aggregate"]))
                last = bars[-1] if bars else None
                prev = bars[-2] if len(bars) >= 2 else last
                chg = ((last["close"] - prev["close"]) / prev["close"]) * 100.0 if (last and prev and prev["close"]) else 0.0
                self._send_json(200, {
                    "symbol": sym,
                    "meta": inst,
                    "tf": tf,
                    "last": last["close"] if last else None,
                    "changePct": chg,
                    "bars": bars,
                    "fetchedAt": now_utc_iso(),
                })
            except Exception as exc:
                self._send_json(502, {"error": f"Failed fetching {sym}: {exc}"})
            return

        if p.path == "/api/alpaca/project":
            sym = qs.get("symbol", ["GLD"])[0].upper()
            direction = qs.get("dir", ["bull"])[0].lower()
            broker = qs.get("broker", ["alpaca"])[0].lower()
            if not re.match(r"^[A-Z]{1,6}(\.[A-Z])?$", sym):
                self._send_json(400, {"error": "Invalid symbol."})
                return
            try:
                cfg = read_json(TRADER_DIR / "config.json", {})
                self._send_json(200, {"ok": True, "ticket": compute_projected_etf_bracket(sym, direction, cfg, broker=broker)})
            except Exception as exc:
                self._send_json(502, {"error": str(exc)})
            return

        # Serve compiled React SPA
        if not DIST_DIR.exists():
            self._send_json(503, {"error": "Frontend not built yet. Run npm run build in trading-terminal/frontend."})
            return
        rel = p.path.lstrip("/")
        if not rel or rel == "index.html":
            html = (DIST_DIR / "index.html").read_text(encoding="utf-8").replace("__DESK_TOKEN__", DESK_TOKEN)
            raw = html.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)
            return

        target = (DIST_DIR / rel).resolve()
        try:
            target.relative_to(DIST_DIR.resolve())
        except ValueError:
            self._send_json(403, {"error": "Forbidden"})
            return
        if not target.exists() or not target.is_file():
            # SPA fallback
            html = (DIST_DIR / "index.html").read_text(encoding="utf-8").replace("__DESK_TOKEN__", DESK_TOKEN)
            raw = html.encode("utf-8")
            self.send_response(HTTPStatus.OK)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
            return

        ctype, _ = mimetypes.guess_type(str(target))
        raw = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_POST(self) -> None:
        if not self._csrf_ok():
            self._send_json(403, {"ok": False, "error": "Invalid CSRF session token. Reload page."})
            return
        p = urllib.parse.urlparse(self.path)
        body = self._read_json()

        if p.path == "/api/alpaca/execute":
            code, res = execute_paper_order(body)
            self._send_json(code, res)
            return

        if p.path == "/api/brokers/execute":
            if body.get("confirmation") != "EXECUTE PAPER BRACKET":
                self._send_json(400, {"ok": False, "error": "Explicit modal confirmation required."})
                return
            broker = str(body.get("broker", "alpaca")).lower()
            action = str(body.get("action", "place_bracket")).lower()
            if action == "mt5_close":
                code, res = fx_brokers.mt5_close_position(int(body.get("ticket", 0)))
                if code == 200:
                    log_event(f"MT5 DEMO CLOSE #{body.get('ticket')}", "success", f"{res.get('symbol')} @ {res.get('price')}")
                self._send_json(code, res)
                return
            if action == "mt5_modify":
                code, res = fx_brokers.mt5_modify_position(int(body.get("ticket", 0)), float(body.get("sl", 0)), float(body.get("tp", 0)))
                if code == 200:
                    log_event(f"MT5 SL/TP MODIFIED #{body.get('ticket')}", "info", f"SL {res.get('sl')} | TP {res.get('tp')}")
                self._send_json(code, res)
                return
            sym = str(body.get("symbol", "")).upper().strip()
            side = str(body.get("side", "buy")).lower()
            qty = float(body.get("qty", 1))
            stop = float(body.get("stop", 0))
            target = float(body.get("target", 0))
            if action == "place_bracket" and (stop <= 0 or target <= 0):
                self._send_json(400, {"ok": False, "error": "Stop-loss and take-profit are required."})
                return
            if broker == "alpaca":
                code, res = execute_paper_order(body)
            elif broker == "oanda":
                code, res = fx_brokers.oanda_place_order(sym, side, int(qty), stop, target)
            elif broker == "capital":
                code, res = fx_brokers.capital_place_order(sym, side, qty, stop, target)
            elif broker == "mt5":
                code, res = fx_brokers.mt5_place_order(sym, side, qty, stop, target)
            else:
                code, res = 400, {"ok": False, "error": f"Unknown broker: {broker}"}
            if code == 200:
                log_event(f"{broker.upper()} DEMO {side.upper()} {qty} {sym}", "success", f"SL {stop} | TP {target}")
            self._send_json(code, res)
            return

        if p.path == "/api/pipeline/run":
            sym = str(body.get("symbol", "GLD")).upper().strip()
            target = str(body.get("target", "2R")).strip()
            if not re.match(r"^\d+(\.\d+)?R$", target, re.I):
                target = "2R"
            self._send_json(200, run_full_11_skill_pipeline(sym, target))
            return

        if p.path == "/api/alerts/webhook":
            msg = str(body.get("message", "AURUM Terminal test alert")).strip()[:1500]
            discord_url = str(body.get("discord_url") or fx_brokers.get_env("DISCORD_WEBHOOK_URL") or "").strip()
            tg_token = str(body.get("telegram_token") or fx_brokers.get_env("TELEGRAM_BOT_TOKEN") or "").strip()
            tg_chat = str(body.get("telegram_chat_id") or fx_brokers.get_env("TELEGRAM_CHAT_ID") or "").strip()
            sent = []
            errors = []
            if discord_url:
                if not discord_url.startswith("https://discord.com/api/webhooks/") and not discord_url.startswith("https://discordapp.com/api/webhooks/"):
                    errors.append("Discord URL must start with https://discord.com/api/webhooks/")
                else:
                    req = urllib.request.Request(
                        discord_url,
                        data=json.dumps({"content": msg}).encode("utf-8"),
                        headers={"Content-Type": "application/json", "User-Agent": "AURUMTerminal/3.0"},
                        method="POST",
                    )
                    try:
                        with urllib.request.urlopen(req, timeout=10) as r:
                            sent.append(f"discord ({r.status})")
                    except Exception as exc:
                        errors.append(f"discord: {exc}")
            if tg_token and tg_chat:
                tg_url = f"https://api.telegram.org/bot{urllib.parse.quote(tg_token, safe=':')}/sendMessage"
                req = urllib.request.Request(
                    tg_url,
                    data=json.dumps({"chat_id": tg_chat, "text": msg}).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                try:
                    with urllib.request.urlopen(req, timeout=10) as r:
                        sent.append(f"telegram ({r.status})")
                except Exception as exc:
                    errors.append(f"telegram: {exc}")
            if not sent and not errors:
                self._send_json(400, {"ok": False, "error": "Enter a Discord webhook URL or Telegram bot token + chat ID."})
                return
            self._send_json(200 if sent else 502, {"ok": bool(sent), "sent": sent, "errors": errors})
            return

        if p.path == "/api/skills/run":
            skill = str(body.get("skill", "")).strip()
            params = body.get("params") if isinstance(body.get("params"), dict) else {}
            self._send_json(200, run_skill_hub(skill, params))
            return

        if p.path == "/api/config":
            cfg = read_json(TRADER_DIR / "config.json", {})
            for k in ("budget", "max_loss_per_trade_usd", "max_daily_loss_usd", "cash_buffer_pct", "min_reward_risk"):
                if k in body:
                    try:
                        cfg[k] = float(body[k])
                    except (TypeError, ValueError):
                        pass
            if "max_trades_per_day" in body:
                try:
                    cfg["max_trades_per_day"] = int(body["max_trades_per_day"])
                except (TypeError, ValueError):
                    pass
            cfg["paper"] = True
            write_json(TRADER_DIR / "config.json", cfg)
            log_event("Updated paper rules", "info", f"Budget ${cfg.get('budget')} | Max loss ${cfg.get('max_loss_per_trade_usd')}")
            self._send_json(200, {"ok": True, "config": sanitize_config(cfg)})
            return

        self._send_json(404, {"error": "Unknown POST endpoint"})


def main() -> None:
    srv = ThreadingHTTPServer((HOST, PORT), TerminalHandler)
    print(f"AURUM Terminal running at http://{HOST}:{PORT}")
    print(f"Alpaca endpoint locked to: {ALPACA_PAPER_BASE} (paper only)")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping AURUM Terminal...")
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
