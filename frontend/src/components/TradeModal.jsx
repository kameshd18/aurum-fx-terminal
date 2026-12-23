import { useEffect, useState } from 'react'
import { ShieldAlert, X } from 'lucide-react'
import { fmtMoney } from '../lib/api'

const BROKER_LABELS = {
  alpaca: 'Alpaca Paper (PA3XI9M88)',
  mt5: 'MetaTrader 5 Demo',
  oanda: 'OANDA v20 Practice',
  capital: 'Capital.com Demo REST',
}

export default function TradeModal({ ticket, defaultBroker = 'mt5', onClose, onConfirm }) {
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [broker, setBroker] = useState(defaultBroker)
  const [qty, setQty] = useState(ticket?.qty ?? 0.01)
  const [stop, setStop] = useState(ticket?.stop ?? 0)
  const [target, setTarget] = useState(ticket?.target ?? 0)

  useEffect(() => {
    if (!ticket) return
    setBroker(defaultBroker)
    setQty(ticket.qty ?? 0.01)
    setStop(ticket.stop ?? 0)
    setTarget(ticket.target ?? 0)
    setAck(false)
  }, [ticket, defaultBroker])

  if (!ticket) return null
  const dec = ticket.decimals ?? (String(ticket.symbol).includes('JPY') ? 3 : String(ticket.symbol).includes('EUR') || String(ticket.symbol).includes('GBP') || String(ticket.symbol).includes('AUD') ? 5 : 2)
  const step = dec === 5 ? '0.00001' : dec === 3 ? '0.001' : '0.01'
  const sideLabel = String(ticket.side || 'buy').toUpperCase()
  const payload = { broker, demo_only: true, symbol: ticket.symbol, side: ticket.side || 'buy', qty: Number(qty), stop_loss: Number(stop).toFixed(dec), take_profit: Number(target).toFixed(dec) }

  const submit = async () => {
    setBusy(true)
    try {
      await onConfirm({
        broker,
        action: 'place_bracket',
        confirmation: 'EXECUTE PAPER BRACKET',
        symbol: ticket.symbol,
        side: ticket.side || 'buy',
        qty: Number(qty),
        entry: Number(ticket.entry),
        stop: Number(stop),
        target: Number(target),
        use_projected_stop: true,
        projected_stop_applied: !!ticket.projected_stop_applied,
      })
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div>
            <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-emerald-700 ring-1 ring-emerald-200">
              DEMO / PAPER ORDER
            </span>
            <h2 className="mt-1.5 text-xl font-bold text-zinc-900">{sideLabel} {qty} {ticket.symbol}</h2>
          </div>
          <button onClick={onClose} className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-900"><X className="h-4 w-4" /></button>
        </div>

        <label className="mb-3 flex flex-col gap-1 text-xs font-medium text-zinc-600">
          Broker Route
          <select value={broker} onChange={(e) => setBroker(e.target.value)} className="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-900">
            {Object.entries(BROKER_LABELS).map(([k, lbl]) => <option key={k} value={k}>{lbl}</option>)}
          </select>
        </label>

        {ticket.projected_stop_applied && (
          <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div><strong>Projected Stop Applied:</strong> {ticket.note}</div>
          </div>
        )}

        <div className="mb-3 grid grid-cols-3 gap-2 text-xs">
          <label className="flex flex-col gap-1 font-medium text-zinc-600">Lots / Qty
            <input type="number" min="0.01" step="any" value={qty} onChange={(e) => setQty(e.target.value)} className="rounded-xl border border-zinc-200 bg-white px-3 py-2 font-mono text-zinc-900" />
          </label>
          <label className="flex flex-col gap-1 font-medium text-zinc-600">Stop-Loss
            <input type="number" step={step} value={stop} onChange={(e) => setStop(e.target.value)} className="rounded-xl border border-rose-200 bg-rose-50/40 px-3 py-2 font-mono text-rose-700" />
          </label>
          <label className="flex flex-col gap-1 font-medium text-zinc-600">Take-Profit
            <input type="number" step={step} value={target} onChange={(e) => setTarget(e.target.value)} className="rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2 font-mono text-emerald-700" />
          </label>
        </div>

        <div className="mb-3 flex justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs tabular">
          <span className="text-zinc-500">Est. Entry: <strong className="font-mono text-zinc-900">{fmtMoney(ticket.entry)}</strong></span>
          <span className="text-zinc-500">Est. Risk: <strong className="font-mono text-rose-600">{fmtMoney(ticket.max_loss)}</strong></span>
        </div>

        <pre className="mb-4 max-h-32 overflow-auto rounded-xl bg-zinc-900 p-3 font-mono text-[11px] text-emerald-300">{JSON.stringify(payload, null, 2)}</pre>

        <label className="mb-4 flex cursor-pointer items-start gap-2.5 text-xs text-zinc-600">
          <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-0.5 accent-emerald-600" />
          <span>I confirm sending ONE demo/paper order with Stop-Loss and Take-Profit attached.</span>
        </label>

        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50">Cancel</button>
          <button disabled={!ack || busy} onClick={submit} className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40">
            {busy ? 'Submitting…' : `Execute on ${broker.toUpperCase()} Demo`}
          </button>
        </div>
      </div>
    </div>
  )
}
