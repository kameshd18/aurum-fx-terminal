import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, BarChart3, Bell, BellOff, CalendarDays, Command, Compass,
  Cpu, GraduationCap, Landmark, Moon, RefreshCw, Send, Sliders, Sparkles, Sun, Zap,
} from 'lucide-react'
import ChartPanel from './components/ChartPanel'
import TradeModal from './components/TradeModal'
import WatchlistRail from './components/WatchlistRail'
import BottomBlotter from './components/BottomBlotter'
import CommandPalette from './components/CommandPalette'
import CalendarTab from './tabs/CalendarTab'
import SkillsLabTab from './tabs/SkillsLabTab'
import BrokersTab from './tabs/BrokersTab'
import AcademyTab from './tabs/AcademyTab'
import StrategiesTab from './tabs/StrategiesTab'
import { apiGet, apiPost, fmtMoney, fmtPrice } from './lib/api'
import { runIndicators } from './lib/indicators'
import { analyzeSMC, buildPlan, detectKillZone } from './lib/smc'
import { loadRegistry, saveRegistry } from './lib/strategies'
import { runBacktestScorecard } from './lib/backtest'
import { playChime } from './lib/sound'

const FEATURED_SYMBOLS = [
  { symbol: 'XAUUSD', label: 'XAU/USD (Gold)' },
  { symbol: 'EURUSD', label: 'EUR/USD' },
  { symbol: 'GBPUSD', label: 'GBP/USD' },
  { symbol: 'USDJPY', label: 'USD/JPY' },
  { symbol: 'XAGUSD', label: 'XAG/USD (Silver)' },
  { symbol: 'AUDUSD', label: 'AUD/USD' },
  { symbol: 'USDCAD', label: 'USD/CAD' },
  { symbol: 'GLD', label: 'GLD (Gold ETF)' },
  { symbol: 'FXE', label: 'FXE (Euro ETF)' },
  { symbol: 'NVDA', label: 'NVDA' },
  { symbol: 'TSLA', label: 'TSLA' },
  { symbol: 'NFLX', label: 'NFLX' },
]

const NAV_ITEMS = [
  { id: 'terminal', label: 'Terminal', icon: BarChart3 },
  { id: 'scanner', label: 'Breakout Scanner', icon: Activity },
  { id: 'calendar', label: 'FX Calendar', icon: CalendarDays },
  { id: 'academy', label: 'Academy', icon: GraduationCap },
  { id: 'concepts', label: 'Indicators & ICT', icon: Compass },
  { id: 'skills', label: '11-Skill Hub', icon: Cpu },
  { id: 'brokers', label: 'Paper Brokers', icon: Landmark },
  { id: 'strategies', label: 'Strategies', icon: Sliders },
]

const JOURNAL_KEY = 'aurum_trade_journal_v1'

export default function App() {
  const [tab, setTab] = useState('terminal')
  const [symbol, setSymbol] = useState('XAUUSD')
  const [tf, setTf] = useState('1h')
  const [chartMode, setChartMode] = useState('tv')
  const [activeBroker, setActiveBroker] = useState('mt5')
  const [cmdOpen, setCmdOpen] = useState(false)
  const [alertsOn, setAlertsOn] = useState(false)
  const [darkTheme, setDarkTheme] = useState(() => localStorage.getItem('aurum_theme') === 'dark')
  const [riskPct, setRiskPct] = useState(1.0)
  const [discordUrl, setDiscordUrl] = useState(() => localStorage.getItem('aurum_discord_url') || '')
  const [tgToken, setTgToken] = useState('')
  const [tgChat, setTgChat] = useState(() => localStorage.getItem('aurum_tg_chat') || '')
  const [strengthData, setStrengthData] = useState(null)
  const [registry, setRegistry] = useState(() => loadRegistry())
  const [journal, setJournal] = useState(() => {
    try { return JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]') } catch { return [] }
  })

  const [market, setMarket] = useState(null)
  const [mtfData, setMtfData] = useState(null)
  const [brokers, setBrokers] = useState([])
  const [posData, setPosData] = useState({ positions: [], orders: [], alpaca: null, mt5: null })
  const [calendar, setCalendar] = useState(null)
  const [calBusy, setCalBusy] = useState(false)
  const [scanRows, setScanRows] = useState([])
  const [scanBusy, setScanBusy] = useState(false)
  const [pipeline, setPipeline] = useState(null)
  const [pipeBusy, setPipeBusy] = useState(false)
  const [ticket, setTicket] = useState(null)
  const [toastMsg, setToastMsg] = useState('')
  const [now, setNow] = useState(new Date())
  const lastAlertRef = useRef('')

  const toast = (m) => {
    setToastMsg(m)
    clearTimeout(window.__t)
    window.__t = setTimeout(() => setToastMsg(''), 4000)
  }

  const updateRegistry = (next) => { setRegistry(next); saveRegistry(next) }
  const addJournal = (entry) => {
    const next = [entry, ...journal].slice(0, 100)
    setJournal(next)
    localStorage.setItem(JOURNAL_KEY, JSON.stringify(next))
  }

  const indData = useMemo(() => (market?.bars ? runIndicators(market.bars) : null), [market])
  const smcData = useMemo(() => (market?.bars && indData ? analyzeSMC(market.bars, indData.atrLast) : null), [market, indData])
  const planData = useMemo(() => (market?.bars && indData && smcData ? buildPlan(market.bars, market.meta, indData, smcData, registry.strategies) : null), [market, indData, smcData, registry])
  const backtestRows = useMemo(() => (market?.bars ? runBacktestScorecard(market.bars) : []), [market])
  const kz = detectKillZone(now)

  // Next upcoming High-Impact Forex Factory event countdown
  const nextHigh = useMemo(() => {
    const evs = (calendar?.events || []).filter((e) => e.impact === 'High' && e.date)
    const future = evs.map((e) => ({ ...e, ts: new Date(e.date).getTime() })).filter((e) => e.ts > now.getTime()).sort((a, b) => a.ts - b.ts)
    if (!future.length) return null
    const nxt = future[0]
    const mins = Math.max(0, Math.round((nxt.ts - now.getTime()) / 60000))
    const hrs = Math.floor(mins / 60)
    return { ...nxt, mins, label: hrs > 0 ? `${hrs}h ${mins % 60}m` : `${mins}m` }
  }, [calendar, now])

  // Browser alert 15m before red-folder news
  useEffect(() => {
    if (!alertsOn || !nextHigh || nextHigh.mins > 15) return
    const key = `${nextHigh.country}-${nextHigh.title}`
    if (lastAlertRef.current === key) return
    lastAlertRef.current = key
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`Red-Folder News in ${nextHigh.mins}m`, { body: `${nextHigh.country}: ${nextHigh.title}` })
    }
    playChime('alert')
    toast(`Alert: ${nextHigh.country} ${nextHigh.title} in ${nextHigh.mins}m`)
  }, [alertsOn, nextHigh])

  const loadBrokers = async () => { try { setBrokers((await apiGet('/api/brokers')).brokers || []) } catch {} }
  const loadPositions = async () => { try { setPosData(await apiGet('/api/positions/all')) } catch {} }
  const loadStrength = async () => { try { setStrengthData(await apiGet('/api/strength')) } catch {} }
  const loadMarket = async (s = symbol, t = tf) => { try { setMarket(await apiGet(`/api/market?symbol=${s}&tf=${t}`)) } catch (e) { toast(e.message) } }
  const loadMTF = async (s = symbol) => { try { setMtfData(await apiGet(`/api/mtf?symbol=${s}`)) } catch {} }
  const loadCalendar = async (force = false) => {
    setCalBusy(true)
    try { setCalendar(await apiGet(`/api/calendar?force=${force ? '1' : '0'}`)) } catch {}
    finally { setCalBusy(false) }
  }

  const scanAll = async () => {
    setScanBusy(true)
    try {
      const res = await Promise.all(FEATURED_SYMBOLS.map(async (item) => {
        try {
          const d = await apiGet(`/api/market?symbol=${item.symbol}&tf=${tf}`)
          const ind = runIndicators(d.bars)
          const smc = analyzeSMC(d.bars, ind.atrLast)
          const plan = buildPlan(d.bars, d.meta, ind, smc, registry.strategies)
          const spark = d.bars.slice(-24).map((b) => b.close)
          return { symbol: item.symbol, meta: d.meta, last: d.last, changePct: d.changePct, plan, smc, spark }
        } catch { return null }
      }))
      setScanRows(res.filter(Boolean).sort((a, b) => b.plan.scorePct - a.plan.scorePct))
    } finally { setScanBusy(false) }
  }

  const runPipeline = async (targetSym) => {
    const execSym = targetSym || market?.meta?.etf || 'GLD'
    setPipeBusy(true)
    toast(`Running all 11 skills on ${execSym}…`)
    try {
      const res = await apiPost('/api/pipeline/run', { symbol: execSym, target: '2R' })
      setPipeline(res)
      toast(`11-Skill Report ready (${res.risk_status})`)
    } catch (e) { toast('Pipeline error: ' + e.message) }
    finally { setPipeBusy(false) }
  }

  const openProjectedTicket = async (sym, dir = 'bull', brk = activeBroker) => {
    try {
      const res = await apiGet(`/api/alpaca/project?symbol=${sym}&dir=${dir}&broker=${brk}`)
      setTicket(res.ticket)
    } catch (e) { toast('Could not project ticket: ' + e.message) }
  }

  const executeOrder = async (payload) => {
    const res = await apiPost('/api/brokers/execute', payload)
    playChime('fill')
    toast(`Demo order filled/submitted on ${payload.broker.toUpperCase()} (${payload.side.toUpperCase()} ${payload.qty} ${payload.symbol})`)
    addJournal({ date: new Date().toISOString().slice(0, 16).replace('T', ' '), symbol: payload.symbol, tag: 'Setup', r: '', note: `${payload.broker.toUpperCase()} ${payload.side.toUpperCase()} ${payload.qty} @ SL ${payload.stop}` })
    await Promise.all([loadPositions(), loadBrokers()])
    return res
  }

  const modifyMT5 = async (tkt, sl, tp) => {
    try {
      await apiPost('/api/brokers/execute', { broker: 'mt5', action: 'mt5_modify', confirmation: 'EXECUTE PAPER BRACKET', ticket: tkt, sl, tp })
      playChime('info')
      toast(`Updated SL/TP on MT5 #${tkt}`)
      await loadPositions()
    } catch (e) { toast(e.message) }
  }

  const sendWebhookTest = async () => {
    localStorage.setItem('aurum_discord_url', discordUrl)
    localStorage.setItem('aurum_tg_chat', tgChat)
    try {
      const res = await apiPost('/api/alerts/webhook', {
        message: `AURUM Alert: ${market?.meta?.label || symbol} — ${planData?.direction?.toUpperCase()} ${planData?.scorePct ?? 0}%`,
        discord_url: discordUrl,
        telegram_token: tgToken,
        telegram_chat_id: tgChat,
      })
      playChime('info')
      toast(`Sent via ${(res.sent || []).join(', ')}`)
    } catch (e) { toast(e.message) }
  }

  const toggleTheme = () => {
    const next = !darkTheme
    setDarkTheme(next)
    localStorage.setItem('aurum_theme', next ? 'dark' : 'light')
  }

  const closeMT5 = async (tkt) => {
    try {
      await apiPost('/api/brokers/execute', { broker: 'mt5', action: 'mt5_close', confirmation: 'EXECUTE PAPER BRACKET', ticket: tkt })
      toast(`Closed MT5 demo position #${tkt}`)
      await Promise.all([loadPositions(), loadBrokers()])
    } catch (e) { toast(e.message) }
  }

  const flattenAlpaca = async (sym) => {
    try {
      await apiPost('/api/brokers/execute', { broker: 'alpaca', action: 'flatten', confirmation: 'EXECUTE PAPER BRACKET', symbol: sym })
      toast(`Flattened Alpaca paper ${sym}`)
      await Promise.all([loadPositions(), loadBrokers()])
    } catch (e) { toast(e.message) }
  }

  const cancelOrder = async (oid) => {
    try {
      await apiPost('/api/brokers/execute', { broker: 'alpaca', action: 'cancel', confirmation: 'EXECUTE PAPER BRACKET', order_id: oid })
      toast('Canceled paper order.')
      await loadPositions()
    } catch (e) { toast(e.message) }
  }

  const toggleAlerts = async () => {
    if (!alertsOn && 'Notification' in window && Notification.permission === 'default') {
      await Notification.requestPermission()
    }
    setAlertsOn((v) => !v)
    toast(!alertsOn ? 'Red-folder alerts enabled (15m warning).' : 'Alerts muted.')
  }

  // Global Ctrl+K / Cmd+K
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setCmdOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    loadBrokers(); loadPositions(); loadStrength(); loadCalendar(false)
    const clockId = setInterval(() => setNow(new Date()), 15000)
    const posId = setInterval(loadPositions, 12000)
    const strId = setInterval(loadStrength, 120000)
    return () => { clearInterval(clockId); clearInterval(posId); clearInterval(strId) }
  }, [])

  useEffect(() => { loadMarket(symbol, tf); loadMTF(symbol) }, [symbol, tf])
  useEffect(() => { scanAll() }, [tf])

  const dec = market?.meta?.decimals ?? 2
  const etfProxy = market?.meta?.etf || 'GLD'
  const activeBr = brokers.find((b) => b.broker === activeBroker) || brokers[0]
  const execSym = activeBroker === 'alpaca' ? etfProxy : symbol

  // Auto lot/share calculator from active account equity + chosen risk%
  const acctEq = Number(activeBr?.equity ?? activeBr?.cash ?? 100000)
  const riskUsd = acctEq * (riskPct / 100)
  const stopDist = planData ? Math.abs(planData.entry - planData.stop) : 0
  const autoSizeLabel = (() => {
    if (!stopDist) return '—'
    if (activeBroker === 'mt5') {
      const unitVal = symbol.includes('XAU') ? 100 : symbol.includes('XAG') ? 5000 : symbol.includes('JPY') ? 1000 : 100000
      const lots = Math.max(0.01, Math.min(50, riskUsd / (stopDist * unitVal)))
      return `${lots.toFixed(2)} lots`
    }
    return `${Math.max(1, Math.floor(riskUsd / stopDist))} sh`
  })()

  return (
    <div className={`flex h-screen w-screen flex-col overflow-hidden bg-[#f4f5f7] text-zinc-900 ${darkTheme ? 'theme-dark' : ''}`}>
      {/* SLIM 46px TOP INSTITUTIONAL BAR */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-zinc-200 bg-white px-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="flex h-6 w-6 items-center justify-center rounded-md bg-zinc-950 text-[11px] font-black text-white">A</div>
            <span className="text-xs font-extrabold tracking-tight text-zinc-950">AURUM</span>
          </div>
          <div className="h-4 w-px bg-zinc-200" />
          <div className="flex items-baseline gap-2 truncate tabular">
            <span className="text-xs font-bold text-zinc-900">{market?.meta?.label || symbol}</span>
            <span className="font-mono text-xs font-bold text-zinc-950">{market ? fmtPrice(market.last, dec) : '—'}</span>
            <span className={`font-mono text-[11px] font-semibold ${(market?.changePct || 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
              {(market?.changePct || 0) >= 0 ? '+' : ''}{(market?.changePct || 0).toFixed(2)}%
            </span>
          </div>
          {nextHigh && (
            <button onClick={() => setTab('calendar')} className="hidden items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 hover:bg-rose-100 xl:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              {nextHigh.country} {nextHigh.title.slice(0, 26)} · in {nextHigh.label}
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button onClick={() => setCmdOpen(true)} className="hidden items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-500 hover:border-zinc-300 hover:text-zinc-900 md:inline-flex">
            <Command className="h-3 w-3" /> Search <kbd className="rounded bg-white px-1 text-[9px] font-bold text-zinc-400 ring-1 ring-zinc-200">Ctrl+K</kbd>
          </button>
          <span className={`hidden rounded-full px-2 py-0.5 text-[10px] font-semibold sm:inline-block ${kz.active ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-zinc-100 text-zinc-500'}`}>{kz.name}</span>
          <button onClick={toggleAlerts} title="Red-folder news browser alerts" className={`rounded-lg border p-1.5 ${alertsOn ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900'}`}>
            {alertsOn ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          </button>
          <button onClick={toggleTheme} title="Toggle Light / Dark theme" className="rounded-lg border border-zinc-200 bg-white p-1.5 text-zinc-500 hover:text-zinc-900">
            {darkTheme ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <select value={activeBroker} onChange={(e) => setActiveBroker(e.target.value)} className="rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-[11px] font-semibold text-zinc-900 outline-none">
            <option value="mt5">MT5 Demo</option>
            <option value="alpaca">Alpaca Paper</option>
            <option value="oanda">OANDA Demo</option>
            <option value="capital">Capital Demo</option>
          </select>
          <div className="hidden items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1 text-[11px] font-mono font-bold tabular text-emerald-800 sm:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            {activeBr?.connected ? fmtMoney(activeBr.equity ?? activeBr.cash) : 'DEMO'}
          </div>
        </div>
      </header>

      {/* BODY: SLIM ICON RAIL + ACTIVE WORKSPACE */}
      <div className="flex min-h-0 flex-1">
        {/* 52px ICON RAIL */}
        <aside className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r border-zinc-200 bg-white py-2.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon
            const active = tab === item.id
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                title={item.label}
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${active ? 'bg-zinc-950 text-white shadow-xs' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'}`}
              >
                <Icon className="h-4 w-4" />
              </button>
            )
          })}
        </aside>

        {/* WORKSPACE AREA */}
        {tab === 'terminal' ? (
          <div className="flex min-w-0 flex-1 overflow-hidden">
            {/* DOCKED WATCHLIST */}
            <div className="hidden md:block">
              <WatchlistRail symbols={FEATURED_SYMBOLS} activeSymbol={symbol} onSelect={setSymbol} scanRows={scanRows} />
            </div>

            {/* FULL-BLEED CHART + BOTTOM BLOTTER */}
            <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
              <div className="min-h-0 flex-1">
                <ChartPanel market={market} tf={tf} onTfChange={setTf} indData={indData} smcData={smcData} planData={planData} mode={chartMode} onModeChange={setChartMode} />
              </div>
              <BottomBlotter
                positionsData={posData}
                mtfData={mtfData}
                strengthData={strengthData}
                backtestRows={backtestRows}
                journal={journal}
                now={now}
                onAddJournal={addJournal}
                onRefreshPositions={() => { loadPositions(); loadBrokers(); loadStrength() }}
                onCloseMT5={closeMT5}
                onModifyMT5={modifyMT5}
                onFlattenAlpaca={flattenAlpaca}
                onCancelOrder={cancelOrder}
              />
            </div>

            {/* RIGHT 270px TICKET & 11-SKILL RAIL */}
            <aside className="hidden w-[272px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-zinc-200 bg-white p-3 scrollbar-thin xl:flex">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Confluence Plan</div>
                  <div className="text-sm font-bold text-zinc-950">{market?.meta?.label || symbol}</div>
                </div>
                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${planData?.direction === 'bull' ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'}`}>
                  {planData?.direction || '—'} {planData?.scorePct ?? 0}%
                </span>
              </div>

              {planData && (
                <div className="space-y-1.5 text-xs tabular">
                  <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
                    <div className={`h-full rounded-full ${planData.direction === 'bull' ? 'bg-emerald-500' : 'bg-rose-500'}`} style={{ width: `${planData.scorePct}%` }} />
                  </div>
                  <div className="flex justify-between rounded-lg bg-zinc-50 px-2.5 py-1.5"><span className="text-zinc-500">Entry</span><strong className="font-mono text-zinc-900">{fmtPrice(planData.entry, dec)}</strong></div>
                  <div className="flex justify-between rounded-lg bg-rose-50/70 px-2.5 py-1.5"><span className="text-rose-700">Stop-Loss</span><strong className="font-mono text-rose-700">{fmtPrice(planData.stop, dec)}</strong></div>
                  <div className="flex justify-between rounded-lg bg-emerald-50/70 px-2.5 py-1.5"><span className="text-emerald-700">TP1 (1.5R)</span><strong className="font-mono text-emerald-700">{fmtPrice(planData.tp1, dec)}</strong></div>
                  <div className="flex justify-between rounded-lg bg-emerald-50 px-2.5 py-1.5"><span className="text-emerald-800">TP2 (2.0R)</span><strong className="font-mono text-emerald-800">{fmtPrice(planData.tp2, dec)}</strong></div>
                </div>
              )}

              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-[11px] tabular">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-semibold text-zinc-700">Auto Risk Sizer</span>
                  <div className="flex gap-1">
                    {[0.5, 1, 2].map((p) => (
                      <button key={p} onClick={() => setRiskPct(p)} className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${riskPct === p ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-600 ring-1 ring-zinc-200'}`}>{p}%</button>
                    ))}
                  </div>
                </div>
                <div className="flex justify-between text-zinc-500"><span>Risk $: <strong className="font-mono text-zinc-900">{fmtMoney(riskUsd)}</strong></span><span>Size: <strong className="font-mono text-emerald-700">{autoSizeLabel}</strong></span></div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button onClick={() => openProjectedTicket(execSym, 'bull', activeBroker)} className="rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700">
                  BUY {execSym}
                </button>
                <button onClick={() => openProjectedTicket(execSym, 'bear', activeBroker)} className="rounded-xl bg-rose-600 py-2.5 text-xs font-bold text-white shadow-xs transition hover:bg-rose-700">
                  SELL {execSym}
                </button>
              </div>

              <button disabled={pipeBusy} onClick={() => runPipeline(etfProxy)} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-950 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-50">
                <Zap className="h-3.5 w-3.5 text-amber-400" /> {pipeBusy ? 'Running 11 Skills…' : `Run 11 Skills (${etfProxy})`}
              </button>

              {pipeline && (
                <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-2.5 text-[11px]">
                  <div className="mb-1.5 flex items-center justify-between font-semibold text-zinc-900">
                    <span>11-Skill Result ({pipeline.symbol})</span>
                    <span className="rounded bg-white px-1.5 py-0.5 text-[9px] font-bold text-zinc-700 ring-1 ring-zinc-200">{pipeline.risk_status}</span>
                  </div>
                  <div className="max-h-36 space-y-1 overflow-y-auto scrollbar-thin">
                    {pipeline.steps.map((st) => (
                      <div key={st.id} className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="truncate text-zinc-600">{st.label}</span>
                        <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${st.ok ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                      </div>
                    ))}
                  </div>
                  <button onClick={() => setTicket(pipeline.ticket)} className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-lg border border-zinc-900 bg-white py-1.5 text-[11px] font-bold text-zinc-900 hover:bg-zinc-100">
                    <Sparkles className="h-3 w-3" /> Review Ticket
                  </button>
                </div>
              )}

              <div className="border-t border-zinc-100 pt-2">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">Active Signals</div>
                <div className="space-y-1">
                  {(planData?.contributors || []).slice(0, 8).map((c) => (
                    <div key={c.id} className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate text-zinc-600">{c.name.replace(/\s*\(.*?\)/, '')}</span>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${c.bias === 'bull' ? 'bg-emerald-50 text-emerald-700' : c.bias === 'bear' ? 'bg-rose-50 text-rose-700' : 'bg-zinc-100 text-zinc-500'}`}>{c.bias}</span>
                    </div>
                  ))}
                </div>
              </div>
            </aside>
          </div>
        ) : (
          <main className="light-shell min-w-0 flex-1 overflow-y-auto p-6 scrollbar-thin">
            <div className="mx-auto max-w-[1380px]">
              {tab === 'scanner' && (
                <div className="panel rounded-2xl p-6">
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-zinc-900">Live Breakout Scanner</h2>
                      <p className="text-xs text-zinc-500">Ranked by weighted confluence across your enabled indicators &amp; ICT concepts.</p>
                    </div>
                    <button onClick={scanAll} disabled={scanBusy} className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white">
                      <RefreshCw className={`h-3.5 w-3.5 ${scanBusy ? 'animate-spin' : ''}`} /> Rescan All
                    </button>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {scanRows.map((r) => (
                      <div key={r.symbol} className={`rounded-2xl border p-4 ${r.plan.scorePct >= registry.minConfluenceScore ? 'border-emerald-300 bg-emerald-50/30' : 'border-zinc-200 bg-white'}`}>
                        <div className="flex items-center justify-between">
                          <strong className="text-sm text-zinc-900">{r.meta.label}</strong>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${r.plan.direction === 'bull' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{r.plan.direction} {r.plan.scorePct}%</span>
                        </div>
                        <div className="my-3 grid grid-cols-3 gap-1 font-mono text-[11px] tabular">
                          <div><span className="text-zinc-400">Entry</span><div className="text-zinc-900">{fmtPrice(r.plan.entry, r.meta.decimals)}</div></div>
                          <div><span className="text-zinc-400">SL</span><div className="text-rose-600">{fmtPrice(r.plan.stop, r.meta.decimals)}</div></div>
                          <div><span className="text-zinc-400">TP1</span><div className="text-emerald-600">{fmtPrice(r.plan.tp1, r.meta.decimals)}</div></div>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => { setSymbol(r.symbol); setTab('terminal') }} className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50 py-1.5 text-xs font-semibold text-zinc-800 hover:bg-zinc-100">Chart</button>
                          <button onClick={() => openProjectedTicket(activeBroker === 'alpaca' ? r.meta.etf : r.symbol, r.plan.direction, activeBroker)} className="flex-1 rounded-xl bg-emerald-600 py-1.5 text-xs font-bold text-white hover:bg-emerald-700">Trade</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'calendar' && <CalendarTab calendar={calendar} onRefresh={() => loadCalendar(true)} busy={calBusy} />}
              {tab === 'academy' && <AcademyTab onToast={toast} />}

              {tab === 'concepts' && (
                <div className="space-y-5">
                  <div className="panel rounded-2xl p-6">
                    <h2 className="mb-1 text-lg font-bold text-zinc-900">GitHub Open-Source Indicators ({market?.meta?.label})</h2>
                    <p className="mb-4 text-xs text-zinc-500">Popular user-developed indicators computed live on {tf}. No indicator guarantees accuracy.</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {(indData?.list || []).map((it) => (
                        <div key={it.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                          <div className="flex justify-between gap-2"><strong className="text-sm text-zinc-900">{it.name}</strong><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${it.bias === 'bull' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{it.bias}</span></div>
                          <div className="mt-1.5 text-xs font-medium text-zinc-700">{it.signal}</div>
                          <div className="mt-1 font-mono text-[10px] text-indigo-600">{it.source}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="panel rounded-2xl p-6">
                    <h2 className="mb-1 text-lg font-bold text-zinc-900">ICT, Smart Money &amp; Wyckoff Concepts</h2>
                    <p className="mb-4 text-xs text-zinc-500">Switch the chart to <strong>SMC Auto-Draw</strong> to view shaded FVGs, Order Blocks, BOS/CHoCH, and Sweeps.</p>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {(smcData?.concepts || []).map((c) => (
                        <div key={c.id} className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-600">{c.category}</div>
                          <div className="mt-0.5 flex justify-between gap-2"><strong className="text-sm text-zinc-900">{c.name}</strong><span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${c.bias === 'bull' ? 'bg-emerald-100 text-emerald-800' : c.bias === 'bear' ? 'bg-rose-100 text-rose-800' : 'bg-zinc-200 text-zinc-600'}`}>{c.bias}</span></div>
                          <div className="mt-1 text-xs font-medium text-zinc-800">{c.signal}</div>
                          <p className="mt-1 text-xs text-zinc-500">{c.desc}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {tab === 'skills' && <SkillsLabTab onToast={toast} />}
              {tab === 'brokers' && (
                <BrokersTab
                  brokers={brokers}
                  activeBroker={activeBroker}
                  onSelectBroker={(b) => { setActiveBroker(b); toast(`Default broker: ${b.toUpperCase()}`) }}
                  onRefresh={() => { loadBrokers(); loadPositions() }}
                  alpacaAccount={posData.alpaca}
                  onFlatten={flattenAlpaca}
                  onCancel={cancelOrder}
                  onQuickProject={(s, d) => openProjectedTicket(s, d, 'alpaca')}
                />
              )}
              {tab === 'strategies' && (
                <div className="space-y-5">
                  <StrategiesTab registry={registry} onChange={updateRegistry} onToast={toast} />
                  <div className="panel rounded-2xl p-5">
                    <div className="mb-3 flex items-center gap-2"><Send className="h-4 w-4 text-emerald-600" /><h3 className="text-sm font-bold text-zinc-900">Discord &amp; Telegram Alert Webhook</h3></div>
                    <p className="mb-3 text-xs text-zinc-500">Send instant setup alerts to your phone (keys stay only in your browser or local <code>.env</code>).</p>
                    <div className="grid gap-2 md:grid-cols-3">
                      <input value={discordUrl} onChange={(e) => setDiscordUrl(e.target.value)} placeholder="Discord Webhook URL (https://discord.com/api/webhooks/…)" className="rounded-xl border border-zinc-200 px-3 py-2 text-xs" />
                      <input value={tgToken} onChange={(e) => setTgToken(e.target.value)} type="password" placeholder="Telegram Bot Token (optional)" className="rounded-xl border border-zinc-200 px-3 py-2 text-xs" />
                      <input value={tgChat} onChange={(e) => setTgChat(e.target.value)} placeholder="Telegram Chat ID (optional)" className="rounded-xl border border-zinc-200 px-3 py-2 text-xs" />
                    </div>
                    <button onClick={sendWebhookTest} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-zinc-950 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"><Send className="h-3.5 w-3.5" /> Send Test Signal Alert</button>
                  </div>
                </div>
              )}
            </div>
          </main>
        )}
      </div>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        symbols={FEATURED_SYMBOLS}
        navItems={NAV_ITEMS}
        onPickSymbol={(s) => { setSymbol(s); setTab('terminal') }}
        onPickTab={setTab}
        onRunPipeline={() => { setTab('terminal'); runPipeline(etfProxy) }}
      />
      <TradeModal ticket={ticket} defaultBroker={activeBroker} onClose={() => setTicket(null)} onConfirm={executeOrder} />
      {toastMsg && <div className="fixed right-5 bottom-12 z-50 rounded-xl border border-zinc-200 bg-zinc-950 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">{toastMsg}</div>}
    </div>
  )
}
