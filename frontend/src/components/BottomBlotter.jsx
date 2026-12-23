import { useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Download, Edit3, Plus, RefreshCw, Shield } from 'lucide-react'
import { fmtMoney, fmtPrice } from '../lib/api'
import { SessionStrip, StrengthMeter } from './AnalyticsStrip'

function EquityCurve({ trades }) {
  const closed = trades.filter((t) => t.r !== '' && !Number.isNaN(Number(t.r)))
  let acc = 0, peak = 0, maxDd = 0, wins = 0, gw = 0, gl = 0
  const pts = [0]
  for (const t of closed) {
    const r = Number(t.r)
    acc += r
    pts.push(acc)
    if (acc > peak) peak = acc
    if (peak - acc > maxDd) maxDd = peak - acc
    if (r > 0) { wins++; gw += r } else { gl += Math.abs(r) }
  }
  const min = Math.min(...pts, -1), max = Math.max(...pts, 1), span = max - min || 1
  const poly = pts.map((v, i) => `${((i / Math.max(1, pts.length - 1)) * 180).toFixed(1)},${(48 - ((v - min) / span) * 40).toFixed(1)}`).join(' ')
  const wr = closed.length ? Math.round((wins / closed.length) * 100) : 0
  const pf = gl > 0 ? (gw / gl).toFixed(2) : (gw > 0 ? '∞' : '0.00')
  const positive = acc >= 0

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs tabular">
      <svg width="180" height="52" className="shrink-0">
        <line x1="0" y1={(48 - ((0 - min) / span) * 40).toFixed(1)} x2="180" y2={(48 - ((0 - min) / span) * 40).toFixed(1)} stroke="#d4d4d8" strokeDasharray="3 3" />
        <polyline fill="none" stroke={positive ? '#059669' : '#e11d48'} strokeWidth="2" points={poly} />
      </svg>
      <div><div className="text-[10px] text-zinc-500">Cum. R</div><div className={`font-mono font-bold ${positive ? 'text-emerald-600' : 'text-rose-600'}`}>{positive ? '+' : ''}{acc.toFixed(2)}R</div></div>
      <div><div className="text-[10px] text-zinc-500">Win Rate</div><div className="font-mono font-bold text-zinc-900">{wr}%</div></div>
      <div><div className="text-[10px] text-zinc-500">Profit Factor</div><div className="font-mono font-bold text-zinc-900">{pf}</div></div>
      <div><div className="text-[10px] text-zinc-500">Max DD</div><div className="font-mono font-bold text-rose-600">-{maxDd.toFixed(2)}R</div></div>
    </div>
  )
}

export default function BottomBlotter({
  positionsData, mtfData, strengthData, backtestRows, journal, now,
  onAddJournal, onRefreshPositions, onCloseMT5, onModifyMT5, onFlattenAlpaca, onCancelOrder,
}) {
  const [open, setOpen] = useState(true)
  const [tab, setTab] = useState('positions')
  const [editTicket, setEditTicket] = useState(null)
  const [editSL, setEditSL] = useState('')
  const [editTP, setEditTP] = useState('')
  const [jSym, setJSym] = useState('XAUUSD')
  const [jTag, setJTag] = useState('FVG')
  const [jR, setJR] = useState('')
  const [jNote, setJNote] = useState('')

  const positions = positionsData?.positions || []
  const orders = positionsData?.orders || []
  const totalPnl = useMemo(() => positions.reduce((s, p) => s + Number(p.unrealized_pl || 0), 0), [positions])

  const submitJournal = (e) => {
    e.preventDefault()
    if (!jSym.trim()) return
    onAddJournal({ date: new Date().toISOString().slice(0, 16).replace('T', ' '), symbol: jSym.toUpperCase(), tag: jTag, r: jR === '' ? '' : Number(jR), note: jNote.trim() || 'Demo trade' })
    setJR(''); setJNote('')
  }

  const exportCsv = () => {
    const header = 'date,symbol,tag,r,note\n'
    const rows = journal.map((j) => `${JSON.stringify(j.date || '')},${JSON.stringify(j.symbol || '')},${JSON.stringify(j.tag || '')},${JSON.stringify(j.r ?? '')},${JSON.stringify(j.note || '')}`).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([header + rows], { type: 'text/csv' }))
    a.download = 'aurum-journal.csv'
    a.click()
  }

  return (
    <div className="shrink-0 border-t border-zinc-200 bg-white">
      <div className="flex h-9 items-center justify-between border-b border-zinc-100 px-3 overflow-x-auto scrollbar-thin">
        <div className="flex items-center gap-1 shrink-0">
          {[
            { id: 'positions', label: `Positions (${positions.length})` },
            { id: 'orders', label: `Orders (${orders.length})` },
            { id: 'mtf', label: 'MTF & Strength' },
            { id: 'backtest', label: 'Scorecard' },
            { id: 'journal', label: `Journal (${journal.length})` },
          ].map((t) => (
            <button key={t.id} onClick={() => { setTab(t.id); setOpen(true) }} className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${tab === t.id && open ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'}`}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 text-[11px] tabular shrink-0 ml-2">
          <span className="text-zinc-500">P/L: <strong className={`font-mono ${totalPnl >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{totalPnl >= 0 ? '+' : ''}{fmtMoney(totalPnl)}</strong></span>
          <button onClick={onRefreshPositions} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900" title="Refresh positions"><RefreshCw className="h-3.5 w-3.5" /></button>
          <button onClick={() => setOpen((o) => !o)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}</button>
        </div>
      </div>

      {open && (
        <div className="h-[210px] overflow-auto px-3 py-2 scrollbar-thin">
          {tab === 'positions' && (
            <table className="w-full text-left text-xs tabular">
              <thead><tr className="border-b border-zinc-200 text-[10px] uppercase tracking-wider text-zinc-500"><th className="py-1.5">Broker</th><th>Symbol</th><th>Side</th><th>Size</th><th>Entry</th><th>Current</th><th>SL / TP</th><th>P/L</th><th className="text-right">Controls</th></tr></thead>
              <tbody>
                {positions.map((p, idx) => {
                  const upl = Number(p.unrealized_pl || 0)
                  const dec = String(p.symbol).includes('JPY') ? 3 : String(p.symbol).includes('EUR') || String(p.symbol).includes('GBP') ? 5 : 2
                  const isEditing = editTicket === p.ticket && p.broker === 'mt5'
                  return (
                    <tr key={idx} className="border-b border-zinc-100 hover:bg-zinc-50">
                      <td className="py-1.5"><span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-700">{p.broker}</span></td>
                      <td className="font-semibold text-zinc-900">{p.symbol}</td>
                      <td className={`font-semibold uppercase ${String(p.side).includes('buy') || String(p.side).includes('long') ? 'text-emerald-600' : 'text-rose-600'}`}>{p.side}</td>
                      <td className="font-mono">{p.qty}</td>
                      <td className="font-mono">{fmtPrice(p.avg_entry_price, dec)}</td>
                      <td className="font-mono">{fmtPrice(p.current_price, dec)}</td>
                      <td className="font-mono text-[11px]">
                        {isEditing ? (
                          <div className="flex gap-1">
                            <input value={editSL} onChange={(e) => setEditSL(e.target.value)} className="w-20 rounded border border-rose-300 px-1 py-0.5 text-[11px]" placeholder="SL" />
                            <input value={editTP} onChange={(e) => setEditTP(e.target.value)} className="w-20 rounded border border-emerald-300 px-1 py-0.5 text-[11px]" placeholder="TP" />
                          </div>
                        ) : (
                          <span className="text-zinc-500">{p.sl ? fmtPrice(p.sl, dec) : '—'} / {p.tp ? fmtPrice(p.tp, dec) : '—'}</span>
                        )}
                      </td>
                      <td className={`font-mono font-semibold ${upl >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{upl >= 0 ? '+' : ''}{fmtMoney(upl)}</td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          {p.broker === 'mt5' && !isEditing && (
                            <>
                              <button onClick={() => onModifyMT5(p.ticket, p.avg_entry_price, p.tp)} title="Move SL to Break-Even" className="inline-flex items-center gap-0.5 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-100">
                                <Shield className="h-2.5 w-2.5" /> BE
                              </button>
                              <button onClick={() => { setEditTicket(p.ticket); setEditSL(p.sl || ''); setEditTP(p.tp || '') }} title="Edit SL/TP" className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-zinc-700 hover:bg-zinc-100">
                                <Edit3 className="h-2.5 w-2.5" />
                              </button>
                            </>
                          )}
                          {isEditing && (
                            <button onClick={() => { onModifyMT5(p.ticket, Number(editSL), Number(editTP)); setEditTicket(null) }} className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white">Save</button>
                          )}
                          <button onClick={() => (p.broker === 'mt5' ? onCloseMT5(p.ticket) : onFlattenAlpaca(p.symbol))} className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 hover:bg-rose-100">
                            Close
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!positions.length && <tr><td colSpan="9" className="py-8 text-center text-zinc-400">No open MT5 or Alpaca demo positions.</td></tr>}
              </tbody>
            </table>
          )}

          {tab === 'orders' && (
            <table className="w-full text-left text-xs tabular">
              <thead><tr className="border-b border-zinc-200 text-[10px] uppercase tracking-wider text-zinc-500"><th className="py-1.5">Broker</th><th>Symbol</th><th>Side</th><th>Qty</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-b border-zinc-100">
                    <td className="py-1.5"><span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-700">{o.broker}</span></td>
                    <td className="font-semibold text-zinc-900">{o.symbol}</td>
                    <td>{o.side}</td><td className="font-mono">{o.qty}</td><td className="text-zinc-500">{o.status}</td>
                    <td className="text-right">{o.broker === 'alpaca' && <button onClick={() => onCancelOrder(o.id)} className="rounded border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700">Cancel</button>}</td>
                  </tr>
                ))}
                {!orders.length && <tr><td colSpan="6" className="py-8 text-center text-zinc-400">No pending demo orders.</td></tr>}
              </tbody>
            </table>
          )}

          {tab === 'mtf' && (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <div className="mb-2 text-[11px] font-semibold text-zinc-700">MTF Alignment ({mtfData?.symbol || '—'})</div>
                <div className="grid grid-cols-2 gap-2">
                  {['15m', '1h', '4h', '1d'].map((tfk) => {
                    const cell = mtfData?.matrix?.[tfk]
                    const bias = cell?.bias || 'neutral'
                    return (
                      <div key={tfk} className={`rounded-xl border px-3 py-2 text-center ${bias === 'bull' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : bias === 'bear' ? 'border-rose-200 bg-rose-50 text-rose-800' : 'border-zinc-200 bg-zinc-50 text-zinc-600'}`}>
                        <div className="text-[10px] font-bold uppercase">{tfk}</div>
                        <div className="text-xs font-extrabold uppercase">{bias}</div>
                      </div>
                    )
                  })}
                </div>
              </div>
              <StrengthMeter data={strengthData} />
              <SessionStrip now={now} />
            </div>
          )}

          {tab === 'backtest' && (
            <div>
              <div className="mb-2 text-[11px] text-zinc-500">Bar-by-bar simulation on currently loaded chart candles (1.5× ATR stop, 2.0R target, max 24 bars hold — not a future guarantee).</div>
              <table className="w-full text-left text-xs tabular">
                <thead><tr className="border-b border-zinc-200 text-[10px] uppercase tracking-wider text-zinc-500"><th className="py-1.5">Strategy</th><th>Group</th><th>Trades</th><th>Win Rate</th><th>Profit Factor</th><th>Avg R</th></tr></thead>
                <tbody>
                  {(backtestRows || []).map((r) => (
                    <tr key={r.name} className="border-b border-zinc-100">
                      <td className="py-1.5 font-semibold text-zinc-900">{r.name}</td>
                      <td><span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-600">{r.group}</span></td>
                      <td className="font-mono">{r.trades}</td>
                      <td className="font-mono">{r.winRate}%</td>
                      <td className="font-mono">{r.profitFactor}</td>
                      <td className={`font-mono font-bold ${r.avgR >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{r.avgR >= 0 ? '+' : ''}{r.avgR}R</td>
                    </tr>
                  ))}
                  {!(backtestRows || []).length && <tr><td colSpan="6" className="py-6 text-center text-zinc-400">Load at least 60 candles to compute scorecard.</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'journal' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <EquityCurve trades={journal} />
                <div className="flex flex-wrap items-center gap-1.5">
                  <form onSubmit={submitJournal} className="flex flex-wrap items-center gap-1.5">
                    <input value={jSym} onChange={(e) => setJSym(e.target.value)} placeholder="Symbol" className="w-18 rounded-lg border border-zinc-200 px-2 py-1 text-xs" />
                    <select value={jTag} onChange={(e) => setJTag(e.target.value)} className="rounded-lg border border-zinc-200 px-2 py-1 text-xs">
                      <option>FVG</option><option>OB</option><option>Sweep</option><option>Breakout</option><option>BOS</option>
                    </select>
                    <input value={jR} onChange={(e) => setJR(e.target.value)} type="number" step="0.1" placeholder="R" className="w-14 rounded-lg border border-zinc-200 px-2 py-1 text-xs" />
                    <input value={jNote} onChange={(e) => setJNote(e.target.value)} placeholder="Note…" className="w-28 rounded-lg border border-zinc-200 px-2 py-1 text-xs" />
                    <button type="submit" className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white"><Plus className="h-3 w-3" /> Log</button>
                  </form>
                  <button onClick={exportCsv} className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"><Download className="h-3 w-3" /> CSV</button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {journal.slice(0, 10).map((j, i) => (
                  <div key={i} className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px]">
                    <strong>{j.symbol}</strong> {j.tag && <span className="rounded bg-white px-1 text-[9px] text-zinc-500 ring-1 ring-zinc-200">{j.tag}</span>} <span className={`font-mono font-bold ${Number(j.r) > 0 ? 'text-emerald-600' : Number(j.r) < 0 ? 'text-rose-600' : 'text-zinc-500'}`}>{j.r !== '' ? `${Number(j.r) >= 0 ? '+' : ''}${j.r}R` : 'OPEN'}</span> · <span className="text-zinc-500">{j.note}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
