// ICT / Smart Money Concepts & Price Action detector (pure ES module)

export function detectKillZone(date = new Date()) {
  const h = date.getUTCHours()
  if (h >= 0 && h < 5) return { name: 'Asian Range', active: true, note: 'Session liquidity building (00:00–05:00 UTC).' }
  if (h >= 7 && h < 10) return { name: 'London Kill Zone', active: true, note: 'High FX volatility (07:00–10:00 UTC).' }
  if (h >= 12 && h < 15) return { name: 'NY Kill Zone', active: true, note: 'Peak Gold & FX overlap (12:00–15:00 UTC).' }
  if (h >= 15 && h < 17) return { name: 'London Close', active: true, note: 'Reversal / retracement window (15:00–17:00 UTC).' }
  return { name: 'Off-Kill-Zone', active: false, note: 'Lower liquidity outside major opens.' }
}

export function analyzeSMC(bars, atrLast) {
  if (!bars || bars.length < 30) {
    return { fvgs: [], obs: [], structure: { trend: 'neutral', events: [] }, sweeps: [], asian: null, concepts: [], killZone: detectKillZone() }
  }

  // Swings
  const highs = [], lows = []
  for (let i = 3; i < bars.length - 3; i++) {
    let ih = true, il = true
    for (let j = 1; j <= 3; j++) {
      if (bars[i].high <= bars[i - j].high || bars[i].high <= bars[i + j].high) ih = false
      if (bars[i].low >= bars[i - j].low || bars[i].low >= bars[i + j].low) il = false
    }
    if (ih) highs.push({ index: i, time: bars[i].time, price: bars[i].high })
    if (il) lows.push({ index: i, time: bars[i].time, price: bars[i].low })
  }

  // FVGs
  const fvgsAll = []
  for (let i = 2; i < bars.length; i++) {
    const a = bars[i - 2], c = bars[i]
    if (c.low > a.high) {
      const mit = bars.slice(i + 1).some((b) => b.low <= a.high)
      fvgsAll.push({ type: 'bull', startTime: a.time, top: c.low, bottom: a.high, mitigated: mit })
    } else if (c.high < a.low) {
      const mit = bars.slice(i + 1).some((b) => b.high >= a.low)
      fvgsAll.push({ type: 'bear', startTime: a.time, top: a.low, bottom: c.high, mitigated: mit })
    }
  }
  const fvgs = (fvgsAll.filter((g) => !g.mitigated).slice(-5).length ? fvgsAll.filter((g) => !g.mitigated).slice(-5) : fvgsAll.slice(-5))

  // Order Blocks
  const obsAll = []
  const thresh = Math.max(atrLast * 1.15, 1e-8)
  for (let i = 2; i < bars.length - 1; i++) {
    const prev = bars[i - 1], disp = bars[i]
    if (Math.abs(disp.close - disp.open) < thresh) continue
    if (disp.close > disp.open && prev.close < prev.open) {
      const mit = bars.slice(i + 1).some((b) => b.low < prev.low)
      obsAll.push({ type: 'bull', startTime: prev.time, top: prev.high, bottom: prev.low, mitigated: mit })
    } else if (disp.close < disp.open && prev.close > prev.open) {
      const mit = bars.slice(i + 1).some((b) => b.high > prev.high)
      obsAll.push({ type: 'bear', startTime: prev.time, top: prev.high, bottom: prev.low, mitigated: mit })
    }
  }
  const obs = (obsAll.filter((o) => !o.mitigated).slice(-4).length ? obsAll.filter((o) => !o.mitigated).slice(-4) : obsAll.slice(-4))

  // BOS / CHoCH
  const events = []
  let trend = null, lastH = null, lastL = null
  const hMap = new Map(highs.map((s) => [s.index, s]))
  const lMap = new Map(lows.map((s) => [s.index, s]))
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i]
    if (lastH && b.close > lastH.price && !lastH.broken) {
      lastH.broken = true
      events.push({ kind: trend === 'bear' ? 'CHoCH' : 'BOS', dir: 'bull', fromTime: lastH.time, toTime: b.time, price: lastH.price })
      trend = 'bull'
    }
    if (lastL && b.close < lastL.price && !lastL.broken) {
      lastL.broken = true
      events.push({ kind: trend === 'bull' ? 'CHoCH' : 'BOS', dir: 'bear', fromTime: lastL.time, toTime: b.time, price: lastL.price })
      trend = 'bear'
    }
    if (hMap.has(i)) lastH = { ...hMap.get(i), broken: false }
    if (lMap.has(i)) lastL = { ...lMap.get(i), broken: false }
  }

  // Sweeps
  const sweeps = []
  const rH = highs.slice(-6), rL = lows.slice(-6)
  for (let i = Math.max(0, bars.length - 40); i < bars.length; i++) {
    const b = bars[i]
    for (const h of rH) if (h.index < i && b.high > h.price && b.close < h.price) { sweeps.push({ type: 'bear', label: 'BSL', time: b.time, price: b.high }); break }
    for (const l of rL) if (l.index < i && b.low < l.price && b.close > l.price) { sweeps.push({ type: 'bull', label: 'SSL', time: b.time, price: b.low }); break }
  }

  // Asian Range
  const latestDay = new Date(bars[bars.length - 1].time * 1000).toISOString().slice(0, 10)
  let ah = -Infinity, al = Infinity, ac = 0
  for (const b of bars) {
    const d = new Date(b.time * 1000)
    if (d.toISOString().slice(0, 10) === latestDay && d.getUTCHours() < 5) {
      ah = Math.max(ah, b.high); al = Math.min(al, b.low); ac++
    }
  }
  const lc = bars[bars.length - 1].close
  const asian = ac ? { high: ah, low: al, bias: lc > ah ? 'bull' : lc < al ? 'bear' : 'neutral', status: lc > ah ? 'Above Asian High' : lc < al ? 'Below Asian Low' : 'Inside Range' } : null

  // Wyckoff Spring/Upthrust
  const rng = bars.slice(-26, -1)
  const rh = Math.max(...rng.map((b) => b.high)), rl = Math.min(...rng.map((b) => b.low))
  const cur = bars[bars.length - 1]
  const wBias = cur.low < rl && cur.close > rl ? 'bull' : cur.high > rh && cur.close < rh ? 'bear' : 'neutral'
  const wSig = wBias === 'bull' ? 'Spring (Reclaimed Low)' : wBias === 'bear' ? 'Upthrust (Rejected High)' : 'Inside Range'

  const lf = fvgs[fvgs.length - 1], lo = obs[obs.length - 1], ls = events[events.length - 1], lsw = sweeps[sweeps.length - 1]
  const concepts = [
    { id: 'ict_fvg', name: 'ICT Fair Value Gap (FVG)', category: 'ICT / SMC', bias: lf?.type || 'neutral', signal: lf ? `${lf.type === 'bull' ? 'Bull' : 'Bear'} FVG (${lf.mitigated ? 'mitigated' : 'open'})` : 'None', desc: '3-candle imbalance left by rapid institutional displacement.' },
    { id: 'ict_ob', name: 'ICT Order Block (OB)', category: 'ICT / SMC', bias: lo?.type || 'neutral', signal: lo ? `${lo.type === 'bull' ? 'Demand' : 'Supply'} OB (${lo.mitigated ? 'tested' : 'fresh'})` : 'None', desc: 'Last opposite candle prior to an impulsive >1.15× ATR move.' },
    { id: 'ict_structure', name: 'Structure (BOS / CHoCH)', category: 'ICT / SMC', bias: ls?.dir || trend || 'neutral', signal: ls ? `${ls.kind} (${ls.dir})` : 'Ranging', desc: 'BOS confirms trend continuation; CHoCH flags a potential reversal.' },
    { id: 'ict_sweep', name: 'Liquidity Sweep', category: 'ICT / SMC', bias: lsw?.type || 'neutral', signal: lsw ? `${lsw.label} Sweep` : 'None recent', desc: 'Wick raid past swing high/low that snaps back inside.' },
    { id: 'asian_range', name: 'Asian Range Breakout', category: 'Session', bias: asian?.bias || 'neutral', signal: asian?.status || 'N/A on this TF', desc: 'Tracks 00:00–05:00 UTC range swept during London/NY opens.' },
    { id: 'wyckoff', name: 'Wyckoff Spring / Upthrust', category: 'Wyckoff', bias: wBias, signal: wSig, desc: 'False breakout/breakdown reclaiming the consolidation range.' },
  ]

  return { fvgs, obs, structure: { trend: trend || 'neutral', events: events.slice(-6) }, sweeps: sweeps.slice(-4), asian, concepts, killZone: detectKillZone() }
}

export function buildPlan(bars, meta, indData, smcData, strategies) {
  const all = [...(indData.list || []), ...(smcData.concepts || [])]
  const map = new Map(strategies.map((s) => [s.id, s]))
  let bullW = 0, bearW = 0, totalW = 0
  const contributors = []
  for (const s of all) {
    const cfg = map.get(s.id)
    if (!cfg || !cfg.enabled) continue
    const w = Number(cfg.weight || 1)
    totalW += w
    if (s.bias === 'bull') bullW += w
    if (s.bias === 'bear') bearW += w
    contributors.push({ ...s, weight: w })
  }
  const direction = bullW > bearW ? 'bull' : bearW > bullW ? 'bear' : 'neutral'
  const scorePct = totalW > 0 ? Math.round((Math.max(bullW, bearW) / totalW) * 100) : 0
  const agreeCount = contributors.filter((c) => c.bias === direction).length
  const entry = bars[bars.length - 1].close
  const risk = (indData.atrLast || entry * 0.004) * 1.5
  const stop = direction === 'bull' ? entry - risk : entry + risk
  const tp1 = direction === 'bull' ? entry + risk * 1.5 : entry - risk * 1.5
  const tp2 = direction === 'bull' ? entry + risk * 2.0 : entry - risk * 2.0
  return {
    direction, scorePct, agreeCount, enabledCount: contributors.length,
    entry, stop, tp1, tp2, riskPips: meta?.pip ? Math.abs(entry - stop) / meta.pip : 0,
    contributors,
  }
}
