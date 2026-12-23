"""
Multi-Broker Paper Trading Adapters for AURUM Terminal.

STRICTLY DEMO / PRACTICE / PAPER ENDPOINTS ONLY:
- Alpaca:      https://paper-api.alpaca.markets
- OANDA v20:   https://api-fxpractice.oanda.com
- Capital.com: https://demo-api-capital.backend-capital.com
- MT5:         Local MetaTrader 5 terminal bridge (must report demo trade_mode)

Credentials are read ONLY from environment variables, local .env, or
~/.gemini/config/mcp_config.json (Alpaca) and are NEVER returned or logged.
"""

from __future__ import annotations

import json
import os
import pathlib
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

ALPACA_PAPER_URL = "https://paper-api.alpaca.markets"
OANDA_PRACTICE_URL = "https://api-fxpractice.oanda.com"
CAPITAL_DEMO_URL = "https://demo-api-capital.backend-capital.com"

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
TERMINAL_DIR = pathlib.Path(__file__).resolve().parent.parent

OANDA_MAP = {
    "XAUUSD": "XAU_USD",
    "XAGUSD": "XAG_USD",
    "EURUSD": "EUR_USD",
    "GBPUSD": "GBP_USD",
    "USDJPY": "USD_JPY",
    "AUDUSD": "AUD_USD",
    "USDCAD": "USD_CAD",
}

CAPITAL_MAP = {
    "XAUUSD": "GOLD",
    "XAGUSD": "SILVER",
    "EURUSD": "EURUSD",
    "GBPUSD": "GBPUSD",
    "USDJPY": "USDJPY",
    "AUDUSD": "AUDUSD",
    "USDCAD": "USDCAD",
}


def _read_dotenv() -> dict[str, str]:
    vals: dict[str, str] = {}
    for p in (ROOT / ".env", TERMINAL_DIR / ".env"):
        if not p.exists():
            continue
        try:
            for raw in p.read_text(encoding="utf-8").splitlines():
                line = raw.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                vals[k.strip()] = v.strip().strip('"').strip("'")
        except OSError:
            pass
    return vals


def get_env(name: str) -> str:
    if os.environ.get(name):
        return str(os.environ[name])
    return _read_dotenv().get(name, "")


def _http_json(method: str, url: str, headers: dict[str, str], body: dict[str, Any] | None = None) -> tuple[int, Any, Any]:
    data = None
    h = dict(headers)
    if body is not None:
        h["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=h, method=method.upper())
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            raw = r.read().decode("utf-8")
            return r.status, (json.loads(raw) if raw else {}), r.headers
    except urllib.error.HTTPError as exc:
        raw = exc.read().decode("utf-8", errors="replace")
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = {"message": raw[:400]}
        return exc.code, parsed, exc.headers
    except (urllib.error.URLError, TimeoutError, OSError) as exc:
        return 0, {"error": str(exc)}, {}


# --- 1. OANDA v20 Practice API ---
def oanda_status() -> dict[str, Any]:
    token = get_env("OANDA_API_KEY")
    acct_id = get_env("OANDA_ACCOUNT_ID")
    if not token or not acct_id:
        return {
            "broker": "oanda",
            "name": "OANDA v20 Practice",
            "endpoint": OANDA_PRACTICE_URL,
            "connected": False,
            "assets": "Spot Forex (EUR/USD, GBP/USD, USD/JPY) + Spot Gold (XAU/USD)",
            "setup_env": ["OANDA_API_KEY", "OANDA_ACCOUNT_ID"],
            "error": "Add OANDA_API_KEY and OANDA_ACCOUNT_ID to trading-terminal/.env (never paste in chat).",
        }
    st, data, _ = _http_json(
        "GET",
        f"{OANDA_PRACTICE_URL}/v3/accounts/{urllib.parse.quote(acct_id)}/summary",
        {"Authorization": f"Bearer {token}", "Accept": "application/json"},
    )
    if st == 200 and isinstance(data, dict) and data.get("account"):
        a = data["account"]
        return {
            "broker": "oanda",
            "name": "OANDA v20 Practice",
            "endpoint": OANDA_PRACTICE_URL,
            "connected": True,
            "is_paper": True,
            "account_number": a.get("id"),
            "currency": a.get("currency", "USD"),
            "equity": float(a.get("NAV") or a.get("balance") or 0),
            "cash": float(a.get("balance") or 0),
            "open_trade_count": int(a.get("openTradeCount") or 0),
            "assets": "Spot Forex + Spot Gold (XAU/USD)",
        }
    return {
        "broker": "oanda",
        "name": "OANDA v20 Practice",
        "endpoint": OANDA_PRACTICE_URL,
        "connected": False,
        "error": data.get("errorMessage") or data.get("error") or f"HTTP {st}",
        "setup_env": ["OANDA_API_KEY", "OANDA_ACCOUNT_ID"],
    }


def oanda_place_order(symbol: str, side: str, units: int, stop: float, target: float) -> tuple[int, dict[str, Any]]:
    token = get_env("OANDA_API_KEY")
    acct_id = get_env("OANDA_ACCOUNT_ID")
    if not token or not acct_id:
        return 400, {"ok": False, "error": "OANDA Practice API keys not configured in .env."}
    inst = OANDA_MAP.get(symbol.upper(), symbol.upper().replace("/", "_"))
    signed_units = abs(int(units)) if side.lower() == "buy" else -abs(int(units))
    dec = 3 if "JPY" in inst else (2 if "XAU" in inst or "XAG" in inst else 5)
    body = {
        "order": {
            "type": "MARKET",
            "instrument": inst,
            "units": str(signed_units),
            "timeInForce": "FOK",
            "positionFill": "DEFAULT",
            "stopLossOnFill": {"price": f"{stop:.{dec}f}"},
            "takeProfitOnFill": {"price": f"{target:.{dec}f}"},
        }
    }
    st, data, _ = _http_json(
        "POST",
        f"{OANDA_PRACTICE_URL}/v3/accounts/{urllib.parse.quote(acct_id)}/orders",
        {"Authorization": f"Bearer {token}", "Accept": "application/json"},
        body,
    )
    if st in (200, 201):
        return 200, {"ok": True, "order": data}
    return 400, {"ok": False, "error": data.get("errorMessage") or data.get("error") or f"HTTP {st}"}


# --- 2. Capital.com Demo REST API ---
def _capital_session() -> tuple[str | None, str | None, str]:
    api_key = get_env("CAPITAL_API_KEY")
    identifier = get_env("CAPITAL_IDENTIFIER")
    password = get_env("CAPITAL_PASSWORD")
    if not (api_key and identifier and password):
        return None, None, "Add CAPITAL_API_KEY, CAPITAL_IDENTIFIER, and CAPITAL_PASSWORD to trading-terminal/.env."
    st, data, headers = _http_json(
        "POST",
        f"{CAPITAL_DEMO_URL}/api/v1/session",
        {"X-CAP-API-KEY": api_key, "Accept": "application/json"},
        {"identifier": identifier, "password": password},
    )
    if st == 200 and headers:
        return headers.get("CST"), headers.get("X-SECURITY-TOKEN"), ""
    return None, None, data.get("errorCode") or data.get("error") or f"HTTP {st}"


def capital_status() -> dict[str, Any]:
    cst, sec, err = _capital_session()
    if not cst or not sec:
        return {
            "broker": "capital",
            "name": "Capital.com Demo REST",
            "endpoint": CAPITAL_DEMO_URL,
            "connected": False,
            "assets": "FX, Gold, Silver & Index CFDs (Demo)",
            "setup_env": ["CAPITAL_API_KEY", "CAPITAL_IDENTIFIER", "CAPITAL_PASSWORD"],
            "error": err,
        }
    st, data, _ = _http_json(
        "GET",
        f"{CAPITAL_DEMO_URL}/api/v1/accounts",
        {"CST": cst, "X-SECURITY-TOKEN": sec, "Accept": "application/json"},
    )
    if st == 200 and isinstance(data, dict):
        accts = data.get("accounts") or []
        a = accts[0] if accts else {}
        bal = a.get("balance") or {}
        return {
            "broker": "capital",
            "name": "Capital.com Demo REST",
            "endpoint": CAPITAL_DEMO_URL,
            "connected": True,
            "is_paper": True,
            "account_number": a.get("accountId", "DEMO"),
            "currency": a.get("currency", "USD"),
            "equity": float(bal.get("balance") or 0),
            "cash": float(bal.get("available") or 0),
            "assets": "FX, Gold, Silver & Index CFDs",
        }
    return {"broker": "capital", "name": "Capital.com Demo REST", "endpoint": CAPITAL_DEMO_URL, "connected": False, "error": f"HTTP {st}"}


def capital_place_order(symbol: str, side: str, size: float, stop: float, target: float) -> tuple[int, dict[str, Any]]:
    cst, sec, err = _capital_session()
    if not cst or not sec:
        return 400, {"ok": False, "error": err}
    epic = CAPITAL_MAP.get(symbol.upper(), symbol.upper())
    body = {
        "epic": epic,
        "direction": "BUY" if side.lower() == "buy" else "SELL",
        "size": float(size),
        "guaranteedStop": False,
        "stopLevel": round(float(stop), 5),
        "profitLevel": round(float(target), 5),
    }
    st, data, _ = _http_json(
        "POST",
        f"{CAPITAL_DEMO_URL}/api/v1/positions",
        {"CST": cst, "X-SECURITY-TOKEN": sec, "Accept": "application/json"},
        body,
    )
    if st in (200, 201):
        return 200, {"ok": True, "order": data}
    return 400, {"ok": False, "error": data.get("errorCode") or data.get("error") or f"HTTP {st}"}


# --- 3. MetaTrader 5 (MT5) Local Bridge ---
def mt5_status() -> dict[str, Any]:
    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        return {
            "broker": "mt5",
            "name": "MetaTrader 5 (Demo Bridge)",
            "endpoint": "Local Windows MT5 Terminal",
            "connected": False,
            "assets": "Any FX / Gold demo broker (Pepperstone, IC Markets, Exness)",
            "setup_env": ["pip install MetaTrader5 + keep MT5 desktop logged into a DEMO account"],
            "error": "MetaTrader5 Python package not installed yet.",
        }
    if not mt5.initialize():
        return {
            "broker": "mt5",
            "name": "MetaTrader 5 (Demo Bridge)",
            "endpoint": "Local Windows MT5 Terminal",
            "connected": False,
            "error": "MT5 desktop terminal is not running or logged in.",
        }
    info = mt5.account_info()
    if not info:
        mt5.shutdown()
        return {"broker": "mt5", "name": "MetaTrader 5 (Demo Bridge)", "connected": False, "error": "Could not read MT5 account info."}
    is_demo = getattr(info, "trade_mode", 2) == 0  # ACCOUNT_TRADE_MODE_DEMO == 0
    out = {
        "broker": "mt5",
        "name": "MetaTrader 5 (Demo Bridge)",
        "endpoint": "Local Windows MT5 Terminal",
        "connected": is_demo,
        "is_paper": is_demo,
        "account_number": str(info.login),
        "currency": info.currency,
        "equity": float(info.equity),
        "cash": float(info.balance),
        "server": info.server,
        "assets": "Spot FX & Gold via MT5 Demo",
        "error": "" if is_demo else "SAFETY BLOCK: Logged-in MT5 account is NOT a demo account!",
    }
    mt5.shutdown()
    return out


def mt5_place_order(symbol: str, side: str, lots: float, stop: float, target: float) -> tuple[int, dict[str, Any]]:
    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        return 400, {"ok": False, "error": "Install MetaTrader5 (`pip install MetaTrader5`) on Windows first."}
    if not mt5.initialize():
        return 400, {"ok": False, "error": "MT5 desktop terminal not open/logged in."}
    try:
        info = mt5.account_info()
        if not info or getattr(info, "trade_mode", 2) != 0:
            return 403, {"ok": False, "error": "SAFETY BLOCK: MT5 account must be a DEMO account (trade_mode == 0)."}
        sym = symbol.upper().replace("/", "").replace("_", "")
        if not mt5.symbol_select(sym, True):
            return 400, {"ok": False, "error": f"Symbol {sym} not available in MT5 Market Watch."}
        tick = mt5.symbol_info_tick(sym)
        if not tick:
            return 400, {"ok": False, "error": f"No live tick for {sym}."}
        is_buy = side.lower() == "buy"
        info_sym = mt5.symbol_info(sym)
        if not info_sym:
            return 400, {"ok": False, "error": f"Symbol info unavailable for {sym}."}
        ti = mt5.terminal_info()
        if ti and not ti.trade_allowed:
            return 400, {"ok": False, "error": "MT5 'Algo Trading' button is OFF. In MetaTrader 5, enable Tools → Options → Expert Advisors → Allow Algorithmic Trading, then click the Algo Trading toolbar button so it turns GREEN."}
        digits = int(getattr(info_sym, "digits", 5))
        # Auto-pick supported filling mode (bit 1 = FOK, bit 2 = IOC)
        fm = int(getattr(info_sym, "filling_mode", 1))
        if fm & 1:
            fill_type = mt5.ORDER_FILLING_FOK
        elif fm & 2:
            fill_type = mt5.ORDER_FILLING_IOC
        else:
            fill_type = mt5.ORDER_FILLING_RETURN

        vol_min = float(getattr(info_sym, "volume_min", 0.01) or 0.01)
        vol_step = float(getattr(info_sym, "volume_step", 0.01) or 0.01)
        vol = max(vol_min, round(round(float(lots) / vol_step) * vol_step, 2))
        price = float(tick.ask if is_buy else tick.bid)
        dist = abs(float(target) - float(stop)) / 3.0 if (target and stop) else max(price * 0.003, 10 ** (-digits + 2))
        sl_price = float(stop)
        tp_price = float(target)
        # Ensure SL/TP sit on the valid side of live MT5 bid/ask
        if is_buy and (sl_price >= price or tp_price <= price):
            sl_price = price - dist
            tp_price = price + dist * 2.0
        elif (not is_buy) and (sl_price <= price or tp_price >= price):
            sl_price = price + dist
            tp_price = price - dist * 2.0

        req = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": sym,
            "volume": vol,
            "type": mt5.ORDER_TYPE_BUY if is_buy else mt5.ORDER_TYPE_SELL,
            "price": round(price, digits),
            "sl": round(sl_price, digits),
            "tp": round(tp_price, digits),
            "deviation": 30,
            "magic": 20261222,
            "comment": "AURUM Paper Desk",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": fill_type,
        }
        res = mt5.order_send(req)
        if res and res.retcode == mt5.TRADE_RETCODE_DONE:
            return 200, {"ok": True, "order": {"ticket": res.order, "price": res.price, "volume": res.volume, "symbol": sym, "side": side, "sl": round(sl_price, digits), "tp": round(tp_price, digits)}}
        return 400, {"ok": False, "error": f"MT5 rejected (code {getattr(res, 'retcode', '?')}): {getattr(res, 'comment', 'unknown')}"}
    finally:
        mt5.shutdown()


def mt5_positions() -> dict[str, Any]:
    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        return {"connected": False, "positions": [], "orders": []}
    if not mt5.initialize():
        return {"connected": False, "positions": [], "orders": []}
    try:
        ai = mt5.account_info()
        if not ai or getattr(ai, "trade_mode", 2) != 0:
            return {"connected": False, "positions": [], "orders": [], "error": "Not a demo account"}
        pos_list = []
        for p in (mt5.positions_get() or []):
            pos_list.append({
                "broker": "mt5",
                "ticket": int(p.ticket),
                "symbol": p.symbol,
                "side": "buy" if p.type == 0 else "sell",
                "qty": float(p.volume),
                "avg_entry_price": float(p.price_open),
                "current_price": float(p.price_current),
                "sl": float(p.sl),
                "tp": float(p.tp),
                "unrealized_pl": float(p.profit),
            })
        ord_list = []
        for o in (mt5.orders_get() or []):
            ord_list.append({
                "broker": "mt5",
                "id": str(o.ticket),
                "symbol": o.symbol,
                "side": "buy" if o.type in (0, 2, 4) else "sell",
                "qty": float(o.volume_current),
                "status": "pending",
            })
        return {"connected": True, "account_number": str(ai.login), "equity": float(ai.equity), "balance": float(ai.balance), "positions": pos_list, "orders": ord_list}
    finally:
        mt5.shutdown()


def mt5_close_position(ticket: int) -> tuple[int, dict[str, Any]]:
    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        return 400, {"ok": False, "error": "MetaTrader5 package not installed."}
    if not mt5.initialize():
        return 400, {"ok": False, "error": "MT5 desktop terminal not open."}
    try:
        ai = mt5.account_info()
        if not ai or getattr(ai, "trade_mode", 2) != 0:
            return 403, {"ok": False, "error": "SAFETY BLOCK: Not a demo account."}
        ti = mt5.terminal_info()
        if ti and not ti.trade_allowed:
            return 400, {"ok": False, "error": "MT5 Algo Trading button is OFF."}
        matches = mt5.positions_get(ticket=int(ticket))
        if not matches:
            return 404, {"ok": False, "error": f"Position ticket {ticket} not found."}
        p = matches[0]
        sym = p.symbol
        info_sym = mt5.symbol_info(sym)
        tick = mt5.symbol_info_tick(sym)
        if not info_sym or not tick:
            return 400, {"ok": False, "error": f"No quote for {sym}."}
        is_buy_pos = p.type == 0
        fm = int(getattr(info_sym, "filling_mode", 1))
        fill_type = mt5.ORDER_FILLING_FOK if (fm & 1) else (mt5.ORDER_FILLING_IOC if (fm & 2) else mt5.ORDER_FILLING_RETURN)
        req = {
            "action": mt5.TRADE_ACTION_DEAL,
            "symbol": sym,
            "position": int(p.ticket),
            "volume": float(p.volume),
            "type": mt5.ORDER_TYPE_SELL if is_buy_pos else mt5.ORDER_TYPE_BUY,
            "price": float(tick.bid if is_buy_pos else tick.ask),
            "deviation": 30,
            "magic": 20261222,
            "comment": "AURUM Close Demo",
            "type_time": mt5.ORDER_TIME_GTC,
            "type_filling": fill_type,
        }
        res = mt5.order_send(req)
        if res and res.retcode == mt5.TRADE_RETCODE_DONE:
            return 200, {"ok": True, "ticket": int(p.ticket), "symbol": sym, "price": res.price}
        return 400, {"ok": False, "error": f"MT5 close rejected ({getattr(res, 'retcode', '?')}): {getattr(res, 'comment', 'unknown')}"}
    finally:
        mt5.shutdown()


def mt5_modify_position(ticket: int, sl: float, tp: float) -> tuple[int, dict[str, Any]]:
    """Modify SL/TP on an open MT5 demo position (used for Break-Even & inline edit)."""
    try:
        import MetaTrader5 as mt5  # type: ignore
    except ImportError:
        return 400, {"ok": False, "error": "MetaTrader5 package not installed."}
    if not mt5.initialize():
        return 400, {"ok": False, "error": "MT5 desktop terminal not open."}
    try:
        ai = mt5.account_info()
        if not ai or getattr(ai, "trade_mode", 2) != 0:
            return 403, {"ok": False, "error": "SAFETY BLOCK: Not a demo account."}
        ti = mt5.terminal_info()
        if ti and not ti.trade_allowed:
            return 400, {"ok": False, "error": "MT5 Algo Trading button is OFF."}
        matches = mt5.positions_get(ticket=int(ticket))
        if not matches:
            return 404, {"ok": False, "error": f"Position ticket {ticket} not found."}
        p = matches[0]
        info_sym = mt5.symbol_info(p.symbol)
        digits = int(getattr(info_sym, "digits", 5)) if info_sym else 5
        req = {
            "action": mt5.TRADE_ACTION_SLTP,
            "symbol": p.symbol,
            "position": int(p.ticket),
            "sl": round(float(sl), digits),
            "tp": round(float(tp), digits),
        }
        res = mt5.order_send(req)
        if res and res.retcode == mt5.TRADE_RETCODE_DONE:
            return 200, {"ok": True, "ticket": int(p.ticket), "symbol": p.symbol, "sl": req["sl"], "tp": req["tp"]}
        return 400, {"ok": False, "error": f"MT5 modify rejected ({getattr(res, 'retcode', '?')}): {getattr(res, 'comment', 'unknown')}"}
    finally:
        mt5.shutdown()
