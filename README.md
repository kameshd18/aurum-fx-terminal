# AURUM Terminal — React/Vite + Python API

Modern unified trading terminal combining:
- **React 18 + Vite + Tailwind CSS v4** frontend with **zero-lag TradingView Live Widget** + **60fps Canvas SMC Auto-Draw** mode toggle.
- **Forex Factory Live Economic Calendar** (`nfs.faireconomy.media`) with impact & currency filters.
- **Gold & Forex → Executable Alpaca Paper ETF Mapping** (`XAU/USD → GLD`, `XAG/USD → SLV`, `EUR/USD → FXE`, `GBP/USD → FXB`, `USD/JPY → FXY`, `AUD/USD → FXA`, `USD/CAD → UUP`) plus US Stocks (`NVDA`, `TSLA`, `AMZN`, `NFLX`, `SPY`).
- **Projected Stop-Loss Fallback**: if a skill rule blocks the default sizing, computes a projected ATR stop-loss & take-profit bracket and clearly displays it before you confirm.
- **All 11 `day-trader-skill` Tools** wired into the **11-Skill Hub** tab.
- **Strategy Manager**: toggle GitHub indicators & ICT concepts, adjust weights, add custom strategies, Export/Import JSON.

## Run Locally
```powershell
python trading-terminal/backend/server.py
```
Open **http://127.0.0.1:8795**.

## Rebuild Frontend After Edits
```powershell
cd trading-terminal/frontend
npm run build
```

## Safety
- Hard-locked to `https://paper-api.alpaca.markets` (paper account `PA...` only).
- Every order requires explicit checkbox + confirmation click in the modal, and attaches a stop-loss + take-profit bracket.
- Education & paper trading only — not financial advice.
