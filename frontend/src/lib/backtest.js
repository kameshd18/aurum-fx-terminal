import { atr } from './indicators'

function simulateSignal(bars, a14, entryIndices, rrTarget = 2.0, maxHold = 24) {
  let wins = 0, losses = 0, grossWin = 0, grossLoss = 0, totalR = 0
  let lastExit = -1
  for (const sig of entryIndices) {
    const { i, dir } = sig
    if (i <= lastExit || i + 1 >= bars.length) continue
    const entry = bars[i].close
    const risk = Math.max((a14[i] || entry * 0.003) * 1.5, entry * 0.001)
    const sl = dir === 'bull' ? entry - risk : entry + risk
    const tp = dir === 'bull' ? entry + risk * rrTarget : entry - risk * rrTarget
    let resR = null
    let exitIdx = Math.min(bars.length - 1, i + maxHold)
    for (let k = i + 1; k <= exitIdx; k++) {
      const b = bars[k]
      if (dir === 'bull') {
        if (b.low <= sl) { resR = -1; exitIdx = k; break }
        if (b.high >= tp) { resR = rrTarget; exitIdx = k; break }
      } else {
        if (b.high >= sl) { resR = -1; exitIdx = k; break }
        if (b.low <= tp) { resR = rrTarget; exitIdx = k; break }
      }
    }
    if (resR === null) {
      const exitPrice = bars[exitIdx].close
      resR = (dir === 'bull' ? exitPrice - entry : entry - exitPrice) / risk
    }
    totalR += resR
    if (resR > 0) { wins++; grossWin += resR }
    else { losses++; grossLoss += Math.abs(resR) }
    lastExit = exitIdx
  }
  const trades = wins + losses
  return {
    trades,
    wins,
    losses,
    winRate: trades ? Math.round((wins / trades) * 100) : 0,
    profitFactor: grossLoss > 0 ? +(grossWin / grossLoss).toFixed(2) : (grossWin > 0 ? 9.9 : 0),
    avgR: trades ? +(totalR / trades).toFixed(2) : 0,
  }
}

export function runBacktestScorecard(bars) {
  if (!bars || bars.length < 60) return []
  const a14 = atr(bars, 14)

  // 1. Donchian 20 Breakout
  const dcSigs = []
  for (let i = 21; i < bars.length - 2; i++) {
    let hh = -Infinity, ll = Infinity
    for (let j = i - 20; j < i; j++) { hh = Math.max(hh, bars[j].high); ll = Math.min(ll, bars[j].low) }
    if (bars[i].close > hh) dcSigs.push({ i, dir: 'bull' })
    else if (bars[i].close < ll) dcSigs.push({ i, dir: 'bear' })
  }

  // 2. SuperTrend (10, 3) Flips
  const a10 = atr(bars, 10)
  const upper = new Array(bars.length).fill(null)
  const lower = new Array(bars.length).fill(null)
  const dir = new Array(bars.length).fill(1)
  const stSigs = []
  for (let i = 0; i < bars.length - 2; i++) {
    if (a10[i] == null) continue
    const hl2 = (bars[i].high + bars[i].low) / 2
    let bu = hl2 + 3 * a10[i], bl = hl2 - 3 * a10[i]
    if (i > 0 && upper[i - 1] != null) {
      bu = bu < upper[i - 1] || bars[i - 1].close > upper[i - 1] ? bu : upper[i - 1]
      bl = bl > lower[i - 1] || bars[i - 1].close < lower[i - 1] ? bl : lower[i - 1]
      dir[i] = dir[i - 1] === 1 ? (bars[i].close < bl ? -1 : 1) : (bars[i].close > bu ? 1 : -1)
      if (dir[i] !== dir[i - 1]) stSigs.push({ i, dir: dir[i] === 1 ? 'bull' : 'bear' })
    }
    upper[i] = bu; lower[i] = bl
  }

  // 3. ICT FVG Continuation
  const fvgSigs = []
  for (let i = 3; i < bars.length - 2; i++) {
    if (bars[i].low > bars[i - 2].high) fvgSigs.push({ i, dir: 'bull' })
    else if (bars[i].high < bars[i - 2].low) fvgSigs.push({ i, dir: 'bear' })
  }

  // 4. EMA 9/21 Momentum Cross
  const emaSigs = []
  let prevDiff = 0
  let e9 = bars[0].close, e21 = bars[0].close
  for (let i = 1; i < bars.length - 2; i++) {
    e9 = bars[i].close * (2 / 10) + e9 * (1 - 2 / 10)
    e21 = bars[i].close * (2 / 22) + e21 * (1 - 2 / 22)
    const d = e9 - e21
    if (i > 22) {
      if (prevDiff <= 0 && d > 0) emaSigs.push({ i, dir: 'bull' })
      else if (prevDiff >= 0 && d < 0) emaSigs.push({ i, dir: 'bear' })
    }
    prevDiff = d
  }

  // 5. ICT Liquidity Sweep Reversal
  const swSigs = []
  for (let i = 15; i < bars.length - 2; i++) {
    let hh = -Infinity, ll = Infinity
    for (let j = i - 12; j < i; j++) { hh = Math.max(hh, bars[j].high); ll = Math.min(ll, bars[j].low) }
    if (bars[i].low < ll && bars[i].close > ll) swSigs.push({ i, dir: 'bull' })
    else if (bars[i].high > hh && bars[i].close < hh) swSigs.push({ i, dir: 'bear' })
  }

  // 6. ICT BOS (10-bar structural close break)
  const bosSigs = []
  for (let i = 12; i < bars.length - 2; i++) {
    let sh = -Infinity, sl = Infinity
    for (let j = i - 10; j < i; j++) { sh = Math.max(sh, bars[j].high); sl = Math.min(sl, bars[j].low) }
    if (bars[i].close > sh && bars[i - 1].close <= sh) bosSigs.push({ i, dir: 'bull' })
    else if (bars[i].close < sl && bars[i - 1].close >= sl) bosSigs.push({ i, dir: 'bear' })
  }

  return [
    { name: 'SuperTrend (10,3) Flips', group: 'Indicator', ...simulateSignal(bars, a14, stSigs) },
    { name: 'Donchian 20 Breakout', group: 'Indicator', ...simulateSignal(bars, a14, dcSigs) },
    { name: 'EMA 9/21 Cross', group: 'Indicator', ...simulateSignal(bars, a14, emaSigs) },
    { name: 'ICT Fair Value Gap', group: 'ICT / SMC', ...simulateSignal(bars, a14, fvgSigs) },
    { name: 'ICT Liquidity Sweep', group: 'ICT / SMC', ...simulateSignal(bars, a14, swSigs) },
    { name: 'ICT BOS (10-bar)', group: 'ICT / SMC', ...simulateSignal(bars, a14, bosSigs) },
  ].sort((a, b) => b.avgR - a.avgR)
}
