// Community open-source indicator engine (pure ES module, zero deps)
// SuperTrend, LazyBear Squeeze Momentum, UT Bot, WaveTrend, Hull Suite, Chandelier Exit, Donchian.

const sma = (arr, len) => {
  const out = new Array(arr.length).fill(null)
  let sum = 0
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i]
    if (i >= len) sum -= arr[i - len]
    if (i >= len - 1) out[i] = sum / len
  }
  return out
}

const wma = (arr, len) => {
  const out = new Array(arr.length).fill(null)
  const denom = (len * (len + 1)) / 2
  for (let i = len - 1; i < arr.length; i++) {
    let acc = 0, ok = true
    for (let j = 0; j < len; j++) {
      const v = arr[i - len + 1 + j]
      if (v == null) { ok = false; break }
      acc += v * (j + 1)
    }
    if (ok) out[i] = acc / denom
  }
  return out
}

const ema = (arr, len) => {
  const out = new Array(arr.length).fill(null)
  const k = 2 / (len + 1)
  let prev = null
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i]
    if (v == null) continue
    prev = prev == null ? v : v * k + prev * (1 - k)
    if (i >= len - 1) out[i] = prev
  }
  return out
}

const rma = (arr, len) => {
  const out = new Array(arr.length).fill(null)
  let sum = 0, prev = null
  for (let i = 0; i < arr.length; i++) {
    if (i < len) {
      sum += arr[i]
      if (i === len - 1) { prev = sum / len; out[i] = prev }
    } else {
      prev = (prev * (len - 1) + arr[i]) / len
      out[i] = prev
    }
  }
  return out
}

const stdev = (arr, len) => {
  const m = sma(arr, len)
  const out = new Array(arr.length).fill(null)
  for (let i = len - 1; i < arr.length; i++) {
    let s = 0
    for (let j = 0; j < len; j++) s += (arr[i - j] - m[i]) ** 2
    out[i] = Math.sqrt(s / len)
  }
  return out
}

const tr = (bars) =>
  bars.map((b, i) => {
    if (i === 0) return b.high - b.low
    const pc = bars[i - 1].close
    return Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc))
  })

export const atr = (bars, len = 14) => rma(tr(bars), len)

const linreg = (arr, len) => {
  const out = new Array(arr.length).fill(null)
  const xSum = (len * (len - 1)) / 2
  const x2Sum = (len * (len - 1) * (2 * len - 1)) / 6
  const denom = len * x2Sum - xSum * xSum
  for (let i = len - 1; i < arr.length; i++) {
    let ySum = 0, xySum = 0, ok = true
    for (let x = 0; x < len; x++) {
      const y = arr[i - len + 1 + x]
      if (y == null) { ok = false; break }
      ySum += y; xySum += x * y
    }
    if (!ok) continue
    const slope = (len * xySum - xSum * ySum) / denom
    const intercept = (ySum - slope * xSum) / len
    out[i] = intercept + slope * (len - 1)
  }
  return out
}

export function runIndicators(bars) {
  if (!bars || bars.length < 40) return { list: [], atrLast: 0, supertrend: null, hull: null }
  const closes = bars.map((b) => b.close)
  const a14 = atr(bars, 14)
  const atrLast = a14[a14.length - 1] || 0
  const last = bars.length - 1

  // 1. SuperTrend (10, 3)
  const a10 = atr(bars, 10)
  const upper = new Array(bars.length).fill(null)
  const lower = new Array(bars.length).fill(null)
  const dir = new Array(bars.length).fill(1)
  const stLine = new Array(bars.length).fill(null)
  for (let i = 0; i < bars.length; i++) {
    if (a10[i] == null) continue
    const hl2 = (bars[i].high + bars[i].low) / 2
    let bu = hl2 + 3 * a10[i], bl = hl2 - 3 * a10[i]
    if (i > 0 && upper[i - 1] != null) {
      bu = bu < upper[i - 1] || bars[i - 1].close > upper[i - 1] ? bu : upper[i - 1]
      bl = bl > lower[i - 1] || bars[i - 1].close < lower[i - 1] ? bl : lower[i - 1]
      dir[i] = dir[i - 1] === 1 ? (bars[i].close < bl ? -1 : 1) : (bars[i].close > bu ? 1 : -1)
    } else dir[i] = bars[i].close >= hl2 ? 1 : -1
    upper[i] = bu; lower[i] = bl
    stLine[i] = dir[i] === 1 ? bl : bu
  }
  const stFlip = dir[last] !== dir[last - 1]
  const supertrend = {
    id: 'supertrend', name: 'SuperTrend (10, 3)',
    source: 'github.com/everget/tradingview-pinescript-indicators',
    bias: dir[last] === 1 ? 'bull' : 'bear',
    signal: stFlip ? (dir[last] === 1 ? 'Fresh BUY Flip' : 'Fresh SELL Flip') : (dir[last] === 1 ? 'Bullish Trend' : 'Bearish Trend'),
    value: stLine[last],
    series: bars.map((b, i) => (stLine[i] == null ? null : { time: b.time, value: stLine[i], color: dir[i] === 1 ? '#10b981' : '#f43f5e' })).filter(Boolean),
  }

  // 2. LazyBear Squeeze Momentum
  const basis = sma(closes, 20), dev = stdev(closes, 20), rmaTr = sma(tr(bars), 20)
  const delta = new Array(bars.length).fill(null), sqzOn = new Array(bars.length).fill(false)
  for (let i = 19; i < bars.length; i++) {
    let hh = -Infinity, ll = Infinity
    for (let j = 0; j < 20; j++) { hh = Math.max(hh, bars[i - j].high); ll = Math.min(ll, bars[i - j].low) }
    delta[i] = closes[i] - ((hh + ll) / 2 + basis[i]) / 2
    sqzOn[i] = (basis[i] - 2 * dev[i]) > (basis[i] - 1.5 * rmaTr[i]) && (basis[i] + 2 * dev[i]) < (basis[i] + 1.5 * rmaTr[i])
  }
  const mom = linreg(delta, 20)
  const m = mom[last] ?? 0
  const fired = !sqzOn[last] && sqzOn[last - 1]
  const squeeze = {
    id: 'squeeze_momentum', name: 'Squeeze Momentum (LazyBear)',
    source: 'LazyBear Open-Source Port',
    bias: m > 0 ? 'bull' : m < 0 ? 'bear' : 'neutral',
    signal: fired ? (m > 0 ? 'Squeeze FIRED Up' : 'Squeeze FIRED Down') : sqzOn[last] ? 'Squeeze Coiling' : m > (mom[last - 1] ?? 0) ? 'Momentum Rising' : 'Momentum Falling',
    value: m,
  }

  // 3. UT Bot Alerts
  const utStop = new Array(bars.length).fill(0), utPos = new Array(bars.length).fill(0)
  for (let i = 1; i < bars.length; i++) {
    if (a10[i] == null) continue
    const nl = 2 * a10[i], c = bars[i].close, pc = bars[i - 1].close, ps = utStop[i - 1]
    utStop[i] = c > ps && pc > ps ? Math.max(ps, c - nl) : c < ps && pc < ps ? Math.min(ps, c + nl) : c > ps ? c - nl : c + nl
    utPos[i] = c > utStop[i] ? 1 : c < utStop[i] ? -1 : utPos[i - 1]
  }
  const utBot = {
    id: 'ut_bot', name: 'UT Bot Alerts (QuantNomad)',
    source: 'QuantNomad ATR Trailing Stop',
    bias: utPos[last] === 1 ? 'bull' : 'bear',
    signal: utPos[last] !== utPos[last - 1] ? (utPos[last] === 1 ? 'Fresh BUY Alert' : 'Fresh SELL Alert') : utPos[last] === 1 ? 'Above Stop' : 'Below Stop',
    value: utStop[last],
  }

  // 4. WaveTrend Oscillator
  const ap = bars.map((b) => (b.high + b.low + b.close) / 3)
  const esa = ema(ap, 10)
  const d = ema(ap.map((v, i) => (esa[i] == null ? null : Math.abs(v - esa[i]))), 10)
  const ci = ap.map((v, i) => (esa[i] == null || !d[i] ? 0 : (v - esa[i]) / (0.015 * d[i])))
  const wt1 = ema(ci, 21), wt2 = sma(wt1.map((v) => v ?? 0), 4)
  const wv1 = wt1[last] ?? 0, wv2 = wt2[last] ?? 0
  const waveTrend = {
    id: 'wavetrend', name: 'WaveTrend (WT_LB)',
    source: 'LazyBear Open-Source',
    bias: wv1 > wv2 ? 'bull' : 'bear',
    signal: wv1 > 53 ? 'Overbought' : wv1 < -53 ? 'Oversold' : wv1 > wv2 ? 'Bullish Cross' : 'Bearish Cross',
    value: wv1,
  }

  // 5. Hull Suite (HMA 34)
  const w1 = wma(closes, 17), w2 = wma(closes, 34)
  const hma = wma(closes.map((_, i) => (w1[i] == null || w2[i] == null ? null : 2 * w1[i] - w2[i])), 6)
  const rising = hma[last] != null && hma[last - 2] != null && hma[last] > hma[last - 2]
  const hull = {
    id: 'hull_suite', name: 'Hull Suite (HMA 34)',
    source: 'Alan Hull / InSilico',
    bias: rising ? 'bull' : 'bear',
    signal: rising ? 'Slope Up' : 'Slope Down',
    value: hma[last],
    series: bars.map((b, i) => (hma[i] == null ? null : { time: b.time, value: hma[i] })).filter(Boolean),
  }

  // 6. Chandelier Exit (22, 3)
  const a22 = atr(bars, 22)
  let chH = -Infinity, chL = Infinity
  for (let i = Math.max(0, last - 21); i <= last; i++) { chH = Math.max(chH, bars[i].high); chL = Math.min(chL, bars[i].low) }
  const ls = chH - 3 * (a22[last] || 0), ss = chL + 3 * (a22[last] || 0)
  const chBull = bars[last].close > (ls + ss) / 2
  const chandelier = {
    id: 'chandelier_exit', name: 'Chandelier Exit (22, 3)',
    source: 'github.com/everget/tradingview-pinescript-indicators',
    bias: chBull ? 'bull' : 'bear',
    signal: chBull ? 'Bullish Regime' : 'Bearish Regime',
    value: chBull ? ls : ss,
  }

  // 7. Donchian Breakout (20)
  let dh = -Infinity, dl = Infinity
  for (let i = Math.max(0, last - 20); i < last; i++) { dh = Math.max(dh, bars[i].high); dl = Math.min(dl, bars[i].low) }
  const dcUp = bars[last].close > dh, dcDn = bars[last].close < dl
  const donchian = {
    id: 'donchian', name: 'Donchian Breakout (20)',
    source: 'Classic Turtle Channel',
    bias: dcUp ? 'bull' : dcDn ? 'bear' : bars[last].close >= (dh + dl) / 2 ? 'bull' : 'bear',
    signal: dcUp ? '20-Bar High Breakout' : dcDn ? '20-Bar Low Breakdown' : 'Inside Channel',
    value: dcUp ? dh : dcDn ? dl : (dh + dl) / 2,
  }

  return { atrLast, supertrend, hull, list: [supertrend, squeeze, utBot, waveTrend, hull, chandelier, donchian] }
}
