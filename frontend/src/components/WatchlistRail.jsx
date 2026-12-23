import { useState } from 'react'
import { Search } from 'lucide-react'
import { fmtPrice } from '../lib/api'

function Sparkline({ points = [], positive = true }) {
  if (!points.length || points.length < 2) return <div className="h-5 w-12" />
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1
  const d = points.map((v, i) => `${((i / (points.length - 1)) * 48).toFixed(1)},${(19 - ((v - min) / span) * 16).toFixed(1)}`).join(' ')
  return (
    <svg width="48" height="22" className="shrink-0 overflow-visible">
      <polyline fill="none" stroke={positive ? '#059669' : '#e11d48'} strokeWidth="1.4" points={d} />
    </svg>
  )
}

export default function WatchlistRail({ symbols, activeSymbol, onSelect, scanRows }) {
  const [q, setQ] = useState('')
  const filtered = symbols.filter((s) => s.label.toLowerCase().includes(q.trim().toLowerCase()) || s.symbol.toLowerCase().includes(q.trim().toLowerCase()))

  return (
    <div className="flex h-full w-[228px] shrink-0 flex-col border-r border-zinc-200 bg-white">
      <div className="border-b border-zinc-200 p-2.5">
        <div className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 text-zinc-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter watchlist…" className="w-full bg-transparent text-xs text-zinc-800 outline-none placeholder:text-zinc-400" />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto scrollbar-thin">
        {filtered.map((s) => {
          const row = scanRows.find((r) => r.symbol === s.symbol)
          const active = activeSymbol === s.symbol
          const chg = Number(row?.changePct || 0)
          const pos = chg >= 0
          return (
            <button
              key={s.symbol}
              onClick={() => onSelect(s.symbol)}
              className={`flex w-full items-center justify-between gap-2 border-b border-zinc-100 px-3 py-2.5 text-left transition ${active ? 'bg-zinc-900/[0.045] shadow-[inset_2px_0_0_#09090b]' : 'hover:bg-zinc-50'}`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span className="truncate text-xs font-semibold text-zinc-900">{s.label.split(' ')[0]}</span>
                  {row && <span className={`rounded px-1 py-0.5 text-[9px] font-bold ${row.plan.direction === 'bull' ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{row.plan.scorePct}%</span>}
                </div>
                <div className="mt-0.5 font-mono text-[11px] tabular text-zinc-600">{row ? fmtPrice(row.last, row.meta.decimals) : '—'}</div>
              </div>
              <div className="flex flex-col items-end gap-0.5">
                <Sparkline points={row?.spark || []} positive={pos} />
                <span className={`font-mono text-[10px] font-semibold tabular ${pos ? 'text-emerald-600' : 'text-rose-600'}`}>{row ? `${pos ? '+' : ''}${chg.toFixed(2)}%` : ''}</span>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}
