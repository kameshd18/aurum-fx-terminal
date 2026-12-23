import { useState } from 'react'
import { Download, RotateCcw, Upload } from 'lucide-react'
import { DEFAULT_REGISTRY } from '../lib/strategies'

export default function StrategiesTab({ registry, onChange, onToast }) {
  const [name, setName] = useState('')
  const [pairs, setPairs] = useState('')
  const [notes, setNotes] = useState('')

  const toggle = (idx) => {
    const next = { ...registry, strategies: registry.strategies.map((s, i) => (i === idx ? { ...s, enabled: !s.enabled } : s)) }
    onChange(next)
  }
  const setWeight = (idx, w) => {
    const next = { ...registry, strategies: registry.strategies.map((s, i) => (i === idx ? { ...s, weight: Math.max(0.1, Number(w || 1)) } : s)) }
    onChange(next)
  }
  const addCustom = (e) => {
    e.preventDefault()
    if (!name.trim() || !notes.trim()) return
    const next = { ...registry, customRules: [{ name: name.trim(), pairs: pairs.trim(), notes: notes.trim(), addedAt: new Date().toISOString().slice(0, 10) }, ...(registry.customRules || [])] }
    onChange(next)
    setName(''); setPairs(''); setNotes('')
    onToast('Custom strategy added.')
  }
  const exportJson = () => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(registry, null, 2)], { type: 'application/json' }))
    a.download = 'strategies.json'
    a.click()
  }
  const importJson = async (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    try {
      const p = JSON.parse(await f.text())
      if (!Array.isArray(p.strategies)) throw new Error('Invalid strategies.json')
      onChange(p)
      onToast('Imported strategies.json.')
    } catch (err) {
      onToast(err.message)
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-white">Strategy Manager</h2>
            <p className="mt-0.5 text-xs text-slate-400">Toggle indicators &amp; ICT concepts ON/OFF, adjust weights, and update strategies anytime.</p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button onClick={exportJson} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white"><Download className="h-3 w-3" /> Export</button>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white"><Upload className="h-3 w-3" /> Import<input type="file" accept=".json" hidden onChange={importJson} /></label>
            <button onClick={() => { onChange(JSON.parse(JSON.stringify(DEFAULT_REGISTRY))); onToast('Reset to defaults.') }} className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white"><RotateCcw className="h-3 w-3" /> Reset</button>
          </div>
        </div>

        <div className="mb-4 flex flex-wrap gap-3">
          <label className="flex flex-col gap-1 text-xs text-slate-400">Min Confluence Score (%)
            <input type="number" min="30" max="100" step="5" value={registry.minConfluenceScore} onChange={(e) => onChange({ ...registry, minConfluenceScore: Number(e.target.value || 65) })} className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white" />
          </label>
          <label className="flex flex-col gap-1 text-xs text-slate-400">Risk % / Trade
            <input type="number" min="0.1" max="5" step="0.1" value={registry.riskPercent} onChange={(e) => onChange({ ...registry, riskPercent: Number(e.target.value || 1) })} className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-white" />
          </label>
        </div>

        <div className="space-y-2">
          {registry.strategies.map((s, i) => (
            <div key={s.id} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2.5">
              <input type="checkbox" checked={s.enabled} onChange={() => toggle(i)} className="accent-amber-400" />
              <div>
                <div className="text-sm font-semibold text-white">{s.name}</div>
                <div className="font-mono text-[10px] text-slate-400">{s.source}</div>
              </div>
              <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${s.group === 'concept' ? 'bg-amber-400/15 text-amber-300' : 'bg-slate-800 text-slate-300'}`}>{s.group}</span>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-400">Wt <input type="number" step="0.1" min="0.1" max="5" value={s.weight} onChange={(e) => setWeight(i, e.target.value)} className="w-14 rounded border border-slate-700 bg-slate-950 px-1.5 py-1 font-mono text-white" /></label>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5">
        <h3 className="text-base font-bold text-white">Add Future Custom Strategy</h3>
        <form onSubmit={addCustom} className="mt-3 space-y-3">
          <label className="flex flex-col gap-1 text-xs text-slate-400">Name<input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Gold NY Silver Bullet" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></label>
          <label className="flex flex-col gap-1 text-xs text-slate-400">Pairs<input value={pairs} onChange={(e) => setPairs(e.target.value)} placeholder="XAU/USD, EUR/USD" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></label>
          <label className="flex flex-col gap-1 text-xs text-slate-400">Rule Notes<textarea required rows="4" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Entry trigger, projected stop, TP, kill zone…" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-white" /></label>
          <button type="submit" className="w-full rounded-lg bg-amber-400 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300">Save Custom Strategy</button>
        </form>
        <div className="mt-4 space-y-2">
          {(registry.customRules || []).map((r, i) => (
            <div key={i} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs">
              <div className="flex justify-between"><strong className="text-white">{r.name}</strong><button onClick={() => onChange({ ...registry, customRules: registry.customRules.filter((_, j) => j !== i) })} className="text-slate-500 hover:text-rose-400">Remove</button></div>
              {r.pairs && <div className="text-amber-300">{r.pairs}</div>}
              <p className="mt-1 text-slate-400">{r.notes}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
