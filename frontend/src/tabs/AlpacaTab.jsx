import { RefreshCw, ShieldCheck } from 'lucide-react'
import { fmtMoney } from '../lib/api'

export default function AlpacaTab({ account, logs, onRefresh, onOpenQuickBracket, onFlatten, onCancel }) {
  const pos = account?.positions || []
  const ords = account?.open_orders || []

  return (
    <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
      <div className="space-y-4">
        <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <h2 className="text-lg font-bold text-white">Alpaca Paper Trading Desk</h2>
                <span className="rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">PAPER LOCKED</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-400">
                Connected directly to <code>https://paper-api.alpaca.markets</code> · Account <strong>{account?.account_number || 'Offline'}</strong>
              </p>
            </div>
            <button onClick={onRefresh} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700">
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </button>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4 tabular">
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[11px] text-slate-400">Equity</div><div className="text-lg font-bold text-white">{fmtMoney(account?.equity)}</div></div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[11px] text-slate-400">Cash</div><div className="text-lg font-bold text-white">{fmtMoney(account?.cash)}</div></div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[11px] text-slate-400">Buying Power</div><div className="text-lg font-bold text-sky-300">{fmtMoney(account?.buying_power)}</div></div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3"><div className="text-[11px] text-slate-400">Status</div><div className="text-lg font-bold text-emerald-400">{account?.status || 'OFFLINE'}</div></div>
          </div>

          <div className="mb-4">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Quick Alpaca Paper ETF / Stock Tickets (Auto Projected Stop-Loss)</h3>
            <div className="flex flex-wrap gap-2">
              {['GLD', 'SLV', 'FXE', 'UUP', 'SPY', 'NVDA', 'TSLA', 'NFLX'].map((sym) => (
                <button key={sym} onClick={() => onOpenQuickBracket(sym, 'bull')} className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20">
                  Project {sym} Bracket
                </button>
              ))}
            </div>
          </div>

          <h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Open Positions ({pos.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular">
              <thead><tr className="border-b border-slate-800 text-slate-400"><th className="py-2">Symbol</th><th>Qty</th><th>Avg Entry</th><th>Current</th><th>P/L</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {pos.map((p) => {
                  const upl = Number(p.unrealized_pl || 0)
                  return (
                    <tr key={p.symbol} className="border-b border-slate-800/60">
                      <td className="py-2 font-bold text-white">{p.symbol}</td>
                      <td>{p.qty}</td><td>{fmtMoney(p.avg_entry_price)}</td><td>{fmtMoney(p.current_price)}</td>
                      <td className={upl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{upl >= 0 ? '+' : ''}{fmtMoney(upl)}</td>
                      <td className="text-right"><button onClick={() => onFlatten(p.symbol)} className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300">Flatten</button></td>
                    </tr>
                  )
                })}
                {!pos.length && <tr><td colSpan="6" className="py-4 text-slate-500">No open positions.</td></tr>}
              </tbody>
            </table>
          </div>

          <h3 className="mt-5 mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">Open Orders ({ords.length})</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular">
              <thead><tr className="border-b border-slate-800 text-slate-400"><th className="py-2">Symbol</th><th>Side / Type</th><th>Qty</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {ords.map((o) => (
                  <tr key={o.id} className="border-b border-slate-800/60">
                    <td className="py-2 font-bold text-white">{o.symbol}</td>
                    <td>{o.side} / {o.type}</td><td>{o.qty}</td><td>{o.status}</td>
                    <td className="text-right"><button onClick={() => onCancel(o.id)} className="rounded-md border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-bold text-rose-300">Cancel</button></td>
                  </tr>
                ))}
                {!ords.length && <tr><td colSpan="5" className="py-4 text-slate-500">No open orders.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-700/50 bg-[#0d1320]/90 p-5">
        <h3 className="mb-3 text-sm font-bold text-white">Paper Execution Audit Log</h3>
        <div className="max-h-[540px] space-y-2 overflow-y-auto scrollbar-thin">
          {(logs || []).map((l, i) => (
            <div key={i} className={`rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs border-l-4 ${l.level === 'success' ? 'border-l-emerald-500' : l.level === 'error' ? 'border-l-rose-500' : 'border-l-sky-500'}`}>
              <div className="flex justify-between gap-2"><strong className="text-white">{l.event}</strong><span className="font-mono text-[10px] text-slate-500">{(l.ts || '').slice(11, 19)} UTC</span></div>
              {l.detail && <div className="mt-1 text-slate-400">{l.detail}</div>}
            </div>
          ))}
          {!logs?.length && <p className="text-xs text-slate-500">No execution logs yet.</p>}
        </div>
      </div>
    </div>
  )
}
