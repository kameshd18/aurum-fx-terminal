export function SessionStrip({ now = new Date() }) {
  const utcH = now.getUTCHours() + now.getUTCMinutes() / 60
  const pct = (utcH / 24) * 100
  const sessions = [
    { name: 'Sydney', start: 21, end: 6, color: 'bg-sky-400/70' },
    { name: 'Tokyo', start: 0, end: 9, color: 'bg-violet-400/75' },
    { name: 'London', start: 7, end: 16, color: 'bg-emerald-500/75' },
    { name: 'New York', start: 12, end: 21, color: 'bg-amber-500/75' },
  ]
  const barSegs = (s) => (s.start < s.end ? [[s.start, s.end]] : [[s.start, 24], [0, s.end]])

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
      <div className="mb-2 flex items-center justify-between text-[11px]">
        <span className="font-semibold text-zinc-700 dark:text-zinc-200">24h FX Liquidity &amp; Session Overlap</span>
        <span className="font-mono text-zinc-500">{now.toISOString().slice(11, 16)} UTC</span>
      </div>
      <div className="relative space-y-1.5">
        {sessions.map((s) => (
          <div key={s.name} className="relative flex h-4 items-center">
            <span className="w-16 shrink-0 text-[10px] font-medium text-zinc-500">{s.name}</span>
            <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800">
              {barSegs(s).map(([a, b], i) => (
                <div key={i} className={`absolute top-0 bottom-0 rounded-full ${s.color}`} style={{ left: `${(a / 24) * 100}%`, width: `${((b - a) / 24) * 100}%` }} />
              ))}
              <div className="absolute top-0 bottom-0 w-0.5 bg-zinc-950 dark:bg-white" style={{ left: `${pct}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function StrengthMeter({ data }) {
  const ranked = data?.ranked || []
  if (!ranked.length) return <div className="text-xs text-zinc-400">Loading relative currency strength…</div>
  const top = ranked[0], bot = ranked[ranked.length - 1]
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-semibold text-zinc-700 dark:text-zinc-200">Currency Strength (24h)</span>
        <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
          Strongest: {top.currency} vs {bot.currency}
        </span>
      </div>
      <div className="space-y-1.5">
        {ranked.map((r) => (
          <div key={r.currency} className="flex items-center gap-2 text-xs tabular">
            <span className="w-9 font-mono text-[11px] font-bold text-zinc-800 dark:text-zinc-200">{r.currency}</span>
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-200/80 dark:bg-zinc-800">
              <div className={`h-full rounded-full ${r.score >= 60 ? 'bg-emerald-500' : r.score <= 35 ? 'bg-rose-500' : 'bg-amber-400'}`} style={{ width: `${Math.max(4, r.score)}%` }} />
            </div>
            <span className={`w-14 text-right font-mono text-[10px] font-semibold ${r.pct24h >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{r.pct24h >= 0 ? '+' : ''}{r.pct24h.toFixed(2)}%</span>
          </div>
        ))}
      </div>
    </div>
  )
}
