import { useState } from 'react'
import { Play, Terminal } from 'lucide-react'
import { apiPost } from '../lib/api'

const SKILLS = [
  { id: 'scanner', name: 'Chart Scanner', desc: 'Pre-market / ORB scan across US stocks & FX ETFs.' },
  { id: 'news', name: 'News Monitor', desc: 'Yahoo Finance headlines & SEC 8-K filings.' },
  { id: 'entry', name: 'Entry Timer', desc: 'Opening-range breakout bar-by-bar trigger check.' },
  { id: 'exit', name: 'Exit Planner', desc: 'Computes OR-midpoint stop & R-multiple target.' },
  { id: 'timemachine', name: 'Time Machine', desc: '10,000 Monte Carlo session replays + real history.' },
  { id: 'budget', name: 'Budget Manager', desc: 'Sizes whole shares against max loss & cash buffer.' },
  { id: 'risk', name: 'Risk Manager', desc: 'Checks all limits and writes PASS / BLOCK verdicts.' },
  { id: 'broker', name: 'Order Executor', desc: 'Shows plain-English ticket JSON & approval state.' },
  { id: 'alerts', name: 'Price Alerts', desc: 'NYSE clock, holidays, quotes, and alert status.' },
  { id: 'analyst', name: 'Earnings Analyst', desc: 'SEC EDGAR 10-Q/10-K revenue, margins, EPS.' },
  { id: 'pelosi', name: 'Pelosi Tracker', desc: 'House Clerk Congressional PTR stock disclosures.' },
]

export default function SkillsLabTab({ onToast }) {
  const [symbol, setSymbol] = useState('NVDA')
  const [member, setMember] = useState('pelosi')
  const [target, setTarget] = useState('2R')
  const [mode, setMode] = useState('daily')
  const [running, setRunning] = useState(null)
  const [output, setOutput] = useState('Click Run on any of the 11 day-trader-skill tools to execute it live against your workspace.')
  const [lastSkill, setLastSkill] = useState('')

  const run = async (id) => {
    setRunning(id)
    setLastSkill(id)
    setOutput(`Running trader-${id}…`)
    try {
      const res = await apiPost('/api/skills/run', { skill: id, params: { symbol, member, target, mode, sub: 'clock' } })
      setOutput(res.output || (res.ok ? 'Done (no output).' : 'Failed.'))
      onToast(`trader-${id} finished (${res.ok ? 'OK' : 'Notice'})`)
    } catch (e) {
      setOutput('Error: ' + e.message)
      onToast(e.message)
    } finally {
      setRunning(null)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1.15fr_0.85fr]">
      <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5">
        <h2 className="text-lg font-bold text-white">All 11 GitHub Skills Hub (<code>day-trader-skill</code>)</h2>
        <p className="mt-1 mb-4 text-xs text-slate-400">Run any installed Python skill directly from the browser. Results save to your workspace <code>trader/</code> folder.</p>

        <div className="mb-4 flex flex-wrap gap-2">
          <label className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-400">
            Ticker <input value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} className="w-16 bg-transparent font-mono font-bold text-white outline-none" />
          </label>
          <select value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white">
            <option value="1R">1R Target</option><option value="1.5R">1.5R Target</option><option value="2R">2R Target</option>
          </select>
          <select value={mode} onChange={(e) => setMode(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white">
            <option value="daily">Daily Scan</option><option value="orb">ORB Scan</option>
          </select>
          <label className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-400">
            Member <input value={member} onChange={(e) => setMember(e.target.value)} className="w-24 bg-transparent text-white outline-none" />
          </label>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          {SKILLS.map((s) => (
            <div key={s.id} className="flex flex-col justify-between rounded-xl border border-slate-700/60 bg-slate-900/70 p-3.5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <strong className="text-sm text-white">{s.name}</strong>
                  <code className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-amber-300">/{s.id}</code>
                </div>
                <p className="mt-1 text-xs text-slate-400">{s.desc}</p>
              </div>
              <button disabled={running !== null} onClick={() => run(s.id)} className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-lg bg-amber-400/90 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300 disabled:opacity-40">
                <Play className="h-3 w-3" /> {running === s.id ? 'Running…' : 'Run Skill'}
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5">
        <div className="mb-2 flex items-center gap-2">
          <Terminal className="h-4 w-4 text-sky-400" />
          <h3 className="text-sm font-bold text-white">Live Output {lastSkill ? `— trader-${lastSkill}` : ''}</h3>
        </div>
        <pre className="h-[580px] overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap text-slate-200 scrollbar-thin">{output}</pre>
      </div>
    </div>
  )
}
