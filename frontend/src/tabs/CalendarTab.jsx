import { useMemo, useState } from 'react'
import { CalendarDays, RefreshCw, Search } from 'lucide-react'

const IMPACT_STYLE = {
  High: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  Medium: 'bg-amber-400/20 text-amber-300 border-amber-400/40',
  Low: 'bg-slate-700/60 text-slate-300 border-slate-600/60',
  Holiday: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
}

export default function CalendarTab({ calendar, onRefresh, busy }) {
  const [impact, setImpact] = useState('ALL')
  const [currency, setCurrency] = useState('ALL')
  const [query, setQuery] = useState('')

  const events = calendar?.events || []
  const currencies = useMemo(() => ['ALL', ...Array.from(new Set(events.map((e) => e.country).filter(Boolean))).sort()], [events])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return events.filter((e) => {
      if (impact !== 'ALL' && e.impact !== impact) return false
      if (currency !== 'ALL' && e.country !== currency) return false
      if (q && !String(e.title || '').toLowerCase().includes(q) && !String(e.country || '').toLowerCase().includes(q)) return false
      return true
    })
  }, [events, impact, currency, query])

  const highCount = events.filter((e) => e.impact === 'High').length

  return (
    <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5 backdrop-blur-xl">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-amber-400" />
            <h2 className="text-lg font-bold text-white">Forex Factory Live Economic Calendar</h2>
            <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[11px] font-bold text-rose-300">{highCount} High Impact</span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Live weekly schedule via <code>nfs.faireconomy.media</code> — avoid holding tight stops directly through red-folder USD/EUR/GBP/JPY releases.
          </p>
        </div>

        <button onClick={onRefresh} disabled={busy} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50">
          <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Refresh News
        </button>
      </div>

      {calendar?.error && (
        <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200">{calendar.error}</div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search CPI, NFP, FOMC, Rate…" className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2 pl-8 pr-3 text-xs text-white placeholder-slate-500" />
        </div>
        <select value={currency} onChange={(e) => setCurrency(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white">
          {currencies.map((c) => <option key={c} value={c}>{c === 'ALL' ? 'All Currencies' : c}</option>)}
        </select>
        <div className="flex gap-1">
          {['ALL', 'High', 'Medium', 'Low'].map((lv) => (
            <button key={lv} onClick={() => setImpact(lv)} className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${impact === lv ? 'border-amber-400 bg-amber-400/20 text-amber-300' : 'border-slate-700 bg-slate-900 text-slate-400'}`}>
              {lv}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto scrollbar-thin">
        <table className="w-full border-collapse text-left text-xs tabular">
          <thead>
            <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
              <th className="py-2.5 pr-3">Date / Time</th>
              <th className="py-2.5 px-3">CCY</th>
              <th className="py-2.5 px-3">Impact</th>
              <th className="py-2.5 px-3">Event</th>
              <th className="py-2.5 px-3 text-right">Forecast</th>
              <th className="py-2.5 pl-3 text-right">Previous</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((ev, i) => {
              const dt = ev.date ? new Date(ev.date) : null
              return (
                <tr key={i} className="border-b border-slate-800/60 hover:bg-slate-800/30">
                  <td className="py-2.5 pr-3 font-mono text-slate-300 whitespace-nowrap">{dt && !Number.isNaN(dt.getTime()) ? dt.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ev.date}</td>
                  <td className="py-2.5 px-3 font-bold text-white">{ev.country}</td>
                  <td className="py-2.5 px-3">
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase ${IMPACT_STYLE[ev.impact] || IMPACT_STYLE.Low}`}>{ev.impact}</span>
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-100">{ev.title}</td>
                  <td className="py-2.5 px-3 text-right font-mono text-sky-300">{ev.forecast || '—'}</td>
                  <td className="py-2.5 pl-3 text-right font-mono text-slate-400">{ev.previous || '—'}</td>
                </tr>
              )
            })}
            {!filtered.length && (
              <tr><td colSpan="6" className="py-8 text-center text-slate-500">No events match your filters.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
