import { CheckCircle2, ExternalLink, RefreshCw, ShieldCheck, XCircle } from 'lucide-react'
import { fmtMoney } from '../lib/api'

const DOC_LINKS = {
  alpaca: 'https://alpaca.markets',
  oanda: 'https://developer.oanda.com/rest-live-v20/introduction/',
  capital: 'https://open-api.capital.com/',
  mt5: 'https://www.mql5.com/en/docs/python_metatrader5',
}

export default function BrokersTab({ brokers, activeBroker, onSelectBroker, onRefresh, alpacaAccount, onFlatten, onCancel, onQuickProject }) {
  const list = brokers || []
  const pos = alpacaAccount?.positions || []
  const ords = alpacaAccount?.open_orders || []

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-white">Paper Brokers &amp; API Connections</h2>
          <p className="mt-1 text-sm text-zinc-400">
            Strictly locked to demo / practice / paper endpoints. Add keys locally in <code className="rounded bg-white/5 px-1.5 py-0.5 text-zinc-300">trading-terminal/.env</code> (never paste in chat).
          </p>
        </div>
        <button onClick={onRefresh} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10">
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Status
        </button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {list.map((b) => {
          const isActive = activeBroker === b.broker
          return (
            <div key={b.broker} className={`glass-panel rounded-2xl p-5 transition ${isActive ? 'ring-1 ring-emerald-500/60' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-white">{b.name}</h3>
                    {b.connected ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> Connected
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/70 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                        <XCircle className="h-3 w-3" /> Not Configured
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">{b.assets}</p>
                </div>
                <a href={DOC_LINKS[b.broker]} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-white/10 p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              <div className="mt-3 rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2 font-mono text-[11px] text-zinc-400">
                {b.endpoint}
              </div>

              {b.connected ? (
                <div className="mt-4 grid grid-cols-2 gap-3 tabular">
                  <div className="rounded-xl bg-white/[0.03] p-3">
                    <div className="text-[11px] text-zinc-500">Account</div>
                    <div className="mt-0.5 text-sm font-semibold text-white">{b.account_number}</div>
                  </div>
                  <div className="rounded-xl bg-white/[0.03] p-3">
                    <div className="text-[11px] text-zinc-500">Equity / Balance</div>
                    <div className="mt-0.5 text-sm font-semibold text-emerald-400">{fmtMoney(b.equity ?? b.cash)}</div>
                  </div>
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-violet-500/20 bg-violet-500/5 p-3 text-xs text-zinc-300">
                  <div className="font-medium text-violet-300">Required local setup:</div>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 font-mono text-[11px] text-zinc-400">
                    {(b.setup_env || []).map((k) => <li key={k}>{k}</li>)}
                  </ul>
                  {b.error && <div className="mt-1.5 text-[11px] text-zinc-500">{b.error}</div>}
                </div>
              )}

              <div className="mt-4 flex items-center justify-between">
                <button
                  onClick={() => onSelectBroker(b.broker)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${isActive ? 'bg-emerald-500 text-zinc-950' : 'border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10'}`}
                >
                  {isActive ? 'Active Execution Broker' : 'Use as Default Broker'}
                </button>
                <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /> Demo Locked</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Live Alpaca Positions & Quick Tickets */}
      <div className="glass-panel rounded-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-white">Alpaca Paper Positions &amp; Open Orders ({alpacaAccount?.account_number || 'PA'})</h3>
          <div className="flex flex-wrap gap-1.5">
            {['GLD', 'SLV', 'FXE', 'UUP', 'SPY', 'NVDA', 'TSLA'].map((s) => (
              <button key={s} onClick={() => onQuickProject(s, 'bull')} className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 transition hover:bg-emerald-500/20">
                + {s}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular">
              <thead><tr className="border-b border-white/[0.06] text-zinc-500"><th className="py-2">Symbol</th><th>Qty</th><th>Entry</th><th>P/L</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {pos.map((p) => {
                  const upl = Number(p.unrealized_pl || 0)
                  return (
                    <tr key={p.symbol} className="border-b border-white/[0.04]">
                      <td className="py-2.5 font-semibold text-white">{p.symbol}</td>
                      <td>{p.qty}</td>
                      <td>{fmtMoney(p.avg_entry_price)}</td>
                      <td className={upl >= 0 ? 'text-emerald-400' : 'text-rose-400'}>{upl >= 0 ? '+' : ''}{fmtMoney(upl)}</td>
                      <td className="text-right"><button onClick={() => onFlatten(p.symbol)} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20">Flatten</button></td>
                    </tr>
                  )
                })}
                {!pos.length && <tr><td colSpan="5" className="py-4 text-zinc-500">No open Alpaca positions.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs tabular">
              <thead><tr className="border-b border-white/[0.06] text-zinc-500"><th className="py-2">Order</th><th>Side</th><th>Qty</th><th>Status</th><th className="text-right">Action</th></tr></thead>
              <tbody>
                {ords.map((o) => (
                  <tr key={o.id} className="border-b border-white/[0.04]">
                    <td className="py-2.5 font-semibold text-white">{o.symbol}</td>
                    <td>{o.side}</td><td>{o.qty}</td><td className="text-zinc-400">{o.status}</td>
                    <td className="text-right"><button onClick={() => onCancel(o.id)} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-300 hover:bg-rose-500/20">Cancel</button></td>
                  </tr>
                ))}
                {!ords.length && <tr><td colSpan="5" className="py-4 text-zinc-500">No open Alpaca orders.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
