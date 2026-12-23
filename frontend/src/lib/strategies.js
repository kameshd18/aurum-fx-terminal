export const STORAGE_KEY = 'aurum_terminal_strategies_v2'

export const DEFAULT_REGISTRY = {
  minConfluenceScore: 65,
  riskPercent: 1.0,
  strategies: [
    { id: 'supertrend', name: 'SuperTrend (10, 3)', group: 'indicator', enabled: true, weight: 1.5, source: 'github.com/everget/tradingview-pinescript-indicators' },
    { id: 'squeeze_momentum', name: 'Squeeze Momentum (LazyBear)', group: 'indicator', enabled: true, weight: 1.5, source: 'LazyBear Open-Source' },
    { id: 'ut_bot', name: 'UT Bot Alerts (QuantNomad)', group: 'indicator', enabled: true, weight: 1.2, source: 'QuantNomad ATR Stop' },
    { id: 'wavetrend', name: 'WaveTrend (WT_LB)', group: 'indicator', enabled: true, weight: 1.0, source: 'LazyBear Open-Source' },
    { id: 'hull_suite', name: 'Hull Suite (HMA 34)', group: 'indicator', enabled: true, weight: 1.2, source: 'Alan Hull / InSilico' },
    { id: 'chandelier_exit', name: 'Chandelier Exit (22, 3)', group: 'indicator', enabled: true, weight: 0.9, source: 'github.com/everget/tradingview-pinescript-indicators' },
    { id: 'donchian', name: 'Donchian Breakout (20)', group: 'indicator', enabled: true, weight: 1.2, source: 'Classic Turtle Channel' },
    { id: 'ict_fvg', name: 'ICT Fair Value Gap (FVG)', group: 'concept', enabled: true, weight: 1.6, source: 'github.com/joshyattridge/smartmoneyconcepts' },
    { id: 'ict_ob', name: 'ICT Order Block (OB)', group: 'concept', enabled: true, weight: 1.5, source: 'github.com/joshyattridge/smartmoneyconcepts' },
    { id: 'ict_structure', name: 'Structure (BOS / CHoCH)', group: 'concept', enabled: true, weight: 1.8, source: 'ICT / Smart Money Concepts' },
    { id: 'ict_sweep', name: 'Liquidity Sweep (BSL/SSL)', group: 'concept', enabled: true, weight: 1.5, source: 'ICT / Smart Money Concepts' },
    { id: 'asian_range', name: 'Asian Range Breakout', group: 'concept', enabled: true, weight: 1.1, source: 'Session Liquidity' },
    { id: 'wyckoff', name: 'Wyckoff Spring / Upthrust', group: 'concept', enabled: false, weight: 1.0, source: 'Wyckoff Method' },
  ],
  customRules: [],
}

export function loadRegistry() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (raw && Array.isArray(raw.strategies)) return raw
  } catch {
    // ignore
  }
  return JSON.parse(JSON.stringify(DEFAULT_REGISTRY))
}

export function saveRegistry(reg) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(reg))
}
