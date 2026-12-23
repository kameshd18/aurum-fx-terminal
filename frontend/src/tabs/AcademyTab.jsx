import { useState } from 'react'
import { BookOpen, CheckCircle2, GraduationCap, Play, Sparkles } from 'lucide-react'
import { apiPost } from '../lib/api'

const LESSONS = [
  {
    id: 'scanner',
    track: 'Step 1 · Discovery',
    skill: 'scanner',
    title: 'Finding Clean Setups Without Guessing',
    concept: 'Breakout Scanning & Liquidity Filtering',
    summary: 'Never pick tickers off social media. Professionals filter for liquid markets first, then match objective rules (20-day breakouts, opening-range breakouts, bull flags) before looking at news or entries.',
    takeaway: 'A scan only tells you which charts matched a rule — never what to buy blindly.',
  },
  {
    id: 'news',
    track: 'Step 2 · Catalyst',
    skill: 'news',
    title: 'Why Red-Folder News Breaks Perfect Charts',
    concept: 'Macro Catalysts, SEC 8-Ks & Forex Factory',
    summary: 'A technical breakout means nothing 5 minutes before CPI, FOMC, NFP, or an earnings 8-K. Liquidity vanishes and spreads spike right past stop-losses.',
    takeaway: 'Always check Forex Factory (FX/Gold) or trader-news (stocks) before entering.',
  },
  {
    id: 'entry',
    track: 'Step 3 · Timing',
    skill: 'entry',
    title: 'Waiting for the Candle Close (No FOMO)',
    concept: 'Opening-Range Breakout & Confirmation',
    summary: 'Price often wicks above resistance and snaps back (a liquidity sweep). Waiting for a completed candle CLOSE above the level cuts down fakeouts dramatically.',
    takeaway: 'Wick = hunt. Close = confirmation.',
  },
  {
    id: 'exit',
    track: 'Step 4 · Planning',
    skill: 'exit',
    title: 'Set Your Stop & Target BEFORE Entering',
    concept: 'Invalidation Stops & R-Multiples (1R / 2R)',
    summary: 'Your stop-loss marks where your idea is objectively wrong — never an arbitrary dollar amount. Your target is expressed as a multiple of that risk (1R, 1.5R, 2R).',
    takeaway: 'Never move a stop further away after entering a trade.',
  },
  {
    id: 'timemachine',
    track: 'Step 5 · Reality Check',
    skill: 'timemachine',
    title: 'Thinking in Probabilities, Not Predictions',
    concept: 'Monte Carlo Replays & Historical Edge',
    summary: 'Before risking money, replay the setup thousands of times against the asset’s own recent bars. Even strong-looking charts often behave close to a coin flip intraday.',
    takeaway: 'Respect the odds: a high target needs fewer wins, a wide stop needs tighter sizing.',
  },
  {
    id: 'budget',
    track: 'Step 6 · Sizing',
    skill: 'budget',
    title: 'Position Sizing Protects Your Account',
    concept: 'The 1% Rule & Max Loss Per Trade',
    summary: 'Two traders can take the exact same chart and have opposite results based on lot/share size. Divide your max allowed dollar loss by the stop distance to get the exact size.',
    takeaway: 'Wide stop = smaller position. Never shrink the stop just to buy more.',
  },
  {
    id: 'risk',
    track: 'Step 7 · Gatekeeper',
    skill: 'risk',
    title: 'Hard Daily Limits Prevent Tilt',
    concept: 'Max Daily Loss, Trades/Day & Projected Stop',
    summary: 'Revenge trading destroys more accounts than bad strategies. Enforce a hard daily loss cap, max trades/day, and stop-loss requirement on every single order.',
    takeaway: 'When a limit hits, either stand down or use a strictly protected projected stop.',
  },
  {
    id: 'broker',
    track: 'Step 8 · Execution',
    skill: 'broker',
    title: 'Paper Trading First, Live Only With Proof',
    concept: 'Bracket Orders & Explicit Confirmation',
    summary: 'Always submit entry + stop-loss + take-profit together as a bracket order so your downside is defined immediately upon fill.',
    takeaway: 'Stay on paper/demo until you have consistent logged execution across dozens of trades.',
  },
  {
    id: 'alerts',
    track: 'Step 9 · Discipline',
    skill: 'alerts',
    title: 'Session Clocks, Kill Zones & Flat-By Rules',
    concept: 'ICT Kill Zones & NYSE Market Hours',
    summary: 'Volume clusters around London Open, NY Open, and NYSE Open. Avoiding dead off-hours protects you from chop and wide spreads.',
    takeaway: 'Trade high-liquidity windows, not all 24 hours.',
  },
  {
    id: 'analyst',
    track: 'Step 10 · Fundamentals',
    skill: 'analyst',
    title: 'Reading Earnings & Revenue Trends',
    concept: 'SEC EDGAR XBRL Facts (10-Q / 10-K)',
    summary: 'For stocks, revenue growth, gross margin shifts, and EPS surprises explain *why* big funds accumulate or dump shares.',
    takeaway: 'Check if a stock reports earnings this week before swinging it.',
  },
  {
    id: 'pelosi',
    track: 'Step 11 · Disclosures',
    skill: 'pelosi',
    title: 'Tracking Public Filing Flows',
    concept: 'Congressional STOCK Act PTR Filings',
    summary: 'Public disclosures are delayed (up to 45 days), so never blindly copy them — use them strictly as long-term research ideas and context.',
    takeaway: 'Public filings are research leads, never real-time signals.',
  },
]

const CONCEPT_GUIDES = [
  { tag: 'ICT / SMC', title: 'Fair Value Gap (FVG)', rule: '3-candle gap where Candle 1 high < Candle 3 low (bullish) or Candle 1 low > Candle 3 high (bearish). Price often retraces to fill imbalances.' },
  { tag: 'ICT / SMC', title: 'Order Block (OB)', rule: 'The last opposite-colored candle before an explosive >1.15× ATR move. Acts as an institutional supply or demand zone when revisited.' },
  { tag: 'ICT / SMC', title: 'BOS vs CHoCH', rule: 'Break of Structure (BOS) continues the trend. Change of Character (CHoCH) breaks the first counter-swing and hints at a reversal.' },
  { tag: 'ICT / SMC', title: 'Liquidity Sweep', rule: 'Price wicks above equal highs (BSL) or below equal lows (SSL) to trigger stop-losses, then snaps back inside.' },
  { tag: 'Session', title: 'Asian Range Sweep', rule: 'Track 00:00–05:00 UTC highs/lows. London often sweeps one side before reversing for the real intraday move.' },
  { tag: 'Indicator', title: 'Squeeze Momentum', rule: 'Bollinger Bands shrink inside Keltner Channels (low-volatility coil). A release with expanding momentum signals breakout energy.' },
]

export default function AcademyTab({ onToast }) {
  const [active, setActive] = useState(LESSONS[0])
  const [symbol, setSymbol] = useState('GLD')
  const [output, setOutput] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(() => {
    try { return JSON.parse(localStorage.getItem('aurum_academy_done') || '[]') } catch { return [] }
  })

  const markDone = (id) => {
    if (done.includes(id)) return
    const next = [...done, id]
    setDone(next)
    localStorage.setItem('aurum_academy_done', JSON.stringify(next))
  }

  const trySkill = async () => {
    setBusy(true)
    setOutput(`Running live lab: trader-${active.skill} on ${symbol}…`)
    try {
      const res = await apiPost('/api/skills/run', { skill: active.skill, params: { symbol, mode: 'daily', target: '2R', sub: 'clock', member: 'pelosi' } })
      setOutput(res.output || 'Completed.')
      markDone(active.id)
      onToast(`Lab completed: ${active.title}`)
    } catch (e) {
      setOutput('Error: ' + e.message)
    } finally {
      setBusy(false)
    }
  }

  const pct = Math.round((done.length / LESSONS.length) * 100)

  return (
    <div className="space-y-6">
      <div className="glass-panel flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
        <div>
          <div className="flex items-center gap-2">
            <GraduationCap className="h-5 w-5 text-violet-400" />
            <h2 className="text-xl font-semibold tracking-tight text-white">Trading Academy &amp; 11-Skill Guided Labs</h2>
          </div>
          <p className="mt-1 text-sm text-zinc-400">Learn ICT, market structure, and risk discipline by running the actual 11 skills on live data.</p>
        </div>
        <div className="min-w-[180px]">
          <div className="mb-1 flex justify-between text-xs"><span className="text-zinc-400">Progress</span><span className="font-semibold text-emerald-400">{done.length}/{LESSONS.length} ({pct}%)</span></div>
          <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-gradient-to-r from-violet-500 to-emerald-400 transition-all" style={{ width: `${pct}%` }} /></div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
        <div className="glass-panel max-h-[620px] space-y-1.5 overflow-y-auto rounded-2xl p-3 scrollbar-thin">
          {LESSONS.map((l) => {
            const selected = active.id === l.id
            const completed = done.includes(l.id)
            return (
              <button
                key={l.id}
                onClick={() => { setActive(l); setOutput('') }}
                className={`w-full rounded-xl p-3 text-left transition ${selected ? 'border border-violet-500/40 bg-violet-500/10' : 'border border-transparent hover:bg-white/[0.04]'}`}
              >
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  <span>{l.track}</span>
                  {completed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                </div>
                <div className="mt-0.5 text-sm font-medium text-white">{l.title}</div>
              </button>
            )
          })}
        </div>

        <div className="glass-panel flex flex-col gap-4 rounded-2xl p-6">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/30 bg-violet-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-violet-300">
              <Sparkles className="h-3 w-3" /> {active.concept}
            </span>
            <h3 className="mt-2 text-2xl font-semibold tracking-tight text-white">{active.title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-zinc-300">{active.summary}</p>
            <div className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-200">
              <strong>Key Takeaway:</strong> {active.takeaway}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-4">
            <label className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-zinc-400">
              Practice Ticker
              <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className="w-16 bg-transparent font-mono font-bold text-white outline-none" />
            </label>
            <button onClick={trySkill} disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:brightness-110 disabled:opacity-50">
              <Play className="h-3.5 w-3.5" /> {busy ? 'Running Live Lab…' : `Run Live Lab: trader-${active.skill}`}
            </button>
          </div>

          <pre className="min-h-[220px] max-h-[300px] overflow-auto rounded-xl border border-white/[0.07] bg-black/60 p-4 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-zinc-300 scrollbar-thin">
            {output || 'Click "Run Live Lab" above to test this skill on real market data and mark this lesson complete.'}
          </pre>
        </div>
      </div>

      <div>
        <div className="mb-3 flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-white">Quick Concept Cheat Sheet (ICT, Sessions &amp; Indicators)</h3>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CONCEPT_GUIDES.map((g) => (
            <div key={g.title} className="glass-card rounded-2xl p-4">
              <span className="text-[10px] font-bold uppercase tracking-wider text-violet-300">{g.tag}</span>
              <h4 className="mt-1 text-sm font-semibold text-white">{g.title}</h4>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{g.rule}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
