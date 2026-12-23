import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Search, Zap } from 'lucide-react'

export default function CommandPalette({ open, onClose, symbols, navItems, onPickSymbol, onPickTab, onRunPipeline }) {
  const [q, setQ] = useState('')

  useEffect(() => {
    if (open) setQ('')
  }, [open])

  const items = useMemo(() => {
    const out = []
    for (const s of symbols) {
      out.push({ id: 'sym-' + s.symbol, group: 'Markets', label: `${s.label}`, sub: `Open ${s.symbol} chart`, run: () => onPickSymbol(s.symbol) })
    }
    for (const n of navItems) {
      out.push({ id: 'nav-' + n.id, group: 'Navigate', label: n.label, sub: 'Switch workspace view', run: () => onPickTab(n.id) })
    }
    out.push({ id: 'act-pipe', group: 'Actions', label: 'Run All 11 Skills Pipeline', sub: 'Execute scanner → risk → broker check', icon: Zap, run: onRunPipeline })
    const term = q.trim().toLowerCase()
    if (!term) return out.slice(0, 14)
    return out.filter((i) => i.label.toLowerCase().includes(term) || i.sub.toLowerCase().includes(term) || i.group.toLowerCase().includes(term)).slice(0, 14)
  }, [q, symbols, navItems, onPickSymbol, onPickTab, onRunPipeline])

  if (!open) return null
  return (
    <div onClick={onClose} className="fixed inset-0 z-50 flex items-start justify-center bg-zinc-900/35 px-4 pt-[14vh] backdrop-blur-xs">
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3">
          <Search className="h-4 w-4 text-zinc-400" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              if (e.key === 'Enter' && items[0]) { items[0].run(); onClose() }
            }}
            placeholder="Jump to XAU/USD, EUR/USD, Academy, 11 Skills…"
            className="w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-400"
          />
          <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-500">ESC</kbd>
        </div>
        <div className="max-h-80 overflow-y-auto p-1.5 scrollbar-thin">
          {items.map((it) => (
            <button
              key={it.id}
              onClick={() => { it.run(); onClose() }}
              className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left transition hover:bg-zinc-100"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-500">{it.group}</span>
                  <span className="text-sm font-medium text-zinc-900">{it.label}</span>
                </div>
                <div className="text-[11px] text-zinc-500">{it.sub}</div>
              </div>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
            </button>
          ))}
          {!items.length && <div className="px-4 py-8 text-center text-xs text-zinc-400">No matching commands.</div>}
        </div>
      </div>
    </div>
  )
}
