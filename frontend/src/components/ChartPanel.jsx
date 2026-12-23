import { useEffect, useRef, useState } from 'react'
import { createChart, CrosshairMode } from 'lightweight-charts'
import { ExternalLink, Layers, LineChart } from 'lucide-react'

const TV_INTERVAL = { '15m': '15', '1h': '60', '4h': '240', '1d': 'D' }

function TradingViewWidget({ tvSymbol, tf }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.innerHTML = ''
    const wrap = document.createElement('div')
    wrap.className = 'tradingview-widget-container__widget'
    wrap.style.width = '100%'
    wrap.style.height = '100%'
    el.appendChild(wrap)

    const s = document.createElement('script')
    s.src = 'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js'
    s.async = true
    s.innerHTML = JSON.stringify({
      autosize: true,
      symbol: tvSymbol,
      interval: TV_INTERVAL[tf] || '60',
      timezone: 'Etc/UTC',
      theme: 'light',
      style: '1',
      locale: 'en',
      backgroundColor: '#ffffff',
      gridColor: '#f1f5f9',
      hide_top_toolbar: false,
      allow_symbol_change: true,
      save_image: true,
      calendar: false,
      studies: ['STD;Supertrend', 'STD;Hull%1MA'],
      support_host: 'https://www.tradingview.com',
    })
    el.appendChild(s)
    return () => { el.innerHTML = '' }
  }, [tvSymbol, tf])

  return <div ref={ref} className="tradingview-widget-container h-full w-full" />
}

function CanvasSMCChart({ market, indData, smcData, planData, layers }) {
  const containerRef = useRef(null)
  const canvasRef = useRef(null)
  const chartRef = useRef(null)
  const candleRef = useRef(null)
  const stRef = useRef(null)
  const hullRef = useRef(null)
  const linesRef = useRef([])
  const rafRef = useRef(null)

  const scheduleDraw = () => {
    if (rafRef.current) return
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null
      drawCanvas()
    })
  }

  const drawCanvas = () => {
    const canvas = canvasRef.current
    const chart = chartRef.current
    const series = candleRef.current
    if (!canvas || !chart || !series || !smcData) return
    const rect = canvas.getBoundingClientRect()
    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr)
      canvas.height = Math.round(rect.height * dpr)
    }
    const ctx = canvas.getContext('2d')
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, rect.width, rect.height)

    const ts = chart.timeScale()
    const rightX = Math.max(0, rect.width - 70)
    ctx.font = '600 10px "JetBrains Mono", monospace'

    if (layers.fvg) {
      for (const g of smcData.fvgs || []) {
        const y1 = series.priceToCoordinate(g.top)
        const y2 = series.priceToCoordinate(g.bottom)
        if (y1 == null || y2 == null) continue
        const x1 = ts.timeToCoordinate(g.startTime)
        const sx = x1 == null ? 0 : Math.max(0, x1)
        const top = Math.min(y1, y2)
        const bh = Math.max(4, Math.abs(y2 - y1))
        ctx.fillStyle = g.type === 'bull' ? 'rgba(5,150,105,0.11)' : 'rgba(225,29,72,0.10)'
        ctx.strokeStyle = g.type === 'bull' ? 'rgba(5,150,105,0.55)' : 'rgba(225,29,72,0.5)'
        ctx.lineWidth = 0.9
        ctx.fillRect(sx, top, Math.max(12, rightX - sx), bh)
        ctx.strokeRect(sx, top, Math.max(12, rightX - sx), bh)
        ctx.fillStyle = g.type === 'bull' ? '#047857' : '#be123c'
        ctx.fillText(g.type === 'bull' ? 'Bull FVG' : 'Bear FVG', sx + 5, top + 11)
      }
    }

    if (layers.ob) {
      for (const o of smcData.obs || []) {
        const y1 = series.priceToCoordinate(o.top)
        const y2 = series.priceToCoordinate(o.bottom)
        if (y1 == null || y2 == null) continue
        const x1 = ts.timeToCoordinate(o.startTime)
        const sx = x1 == null ? 0 : Math.max(0, x1)
        const top = Math.min(y1, y2)
        const bh = Math.max(6, Math.abs(y2 - y1))
        ctx.fillStyle = 'rgba(217,119,6,0.10)'
        ctx.strokeStyle = 'rgba(180,83,9,0.65)'
        ctx.setLineDash([4, 3])
        ctx.fillRect(sx, top, Math.max(18, rightX - sx), bh)
        ctx.strokeRect(sx, top, Math.max(18, rightX - sx), bh)
        ctx.setLineDash([])
        ctx.fillStyle = '#92400e'
        ctx.fillText(o.type === 'bull' ? 'Demand OB' : 'Supply OB', sx + 5, top + bh - 4)
      }
    }

    if (layers.structure) {
      for (const ev of smcData.structure?.events || []) {
        const x1 = ts.timeToCoordinate(ev.fromTime)
        const x2 = ts.timeToCoordinate(ev.toTime)
        const y = series.priceToCoordinate(ev.price)
        if (x1 == null || x2 == null || y == null) continue
        ctx.strokeStyle = ev.dir === 'bull' ? '#059669' : '#e11d48'
        ctx.lineWidth = 1.4
        ctx.setLineDash([5, 3])
        ctx.beginPath()
        ctx.moveTo(x1, y)
        ctx.lineTo(x2, y)
        ctx.stroke()
        ctx.setLineDash([])
        ctx.fillStyle = ev.dir === 'bull' ? '#047857' : '#be123c'
        ctx.fillText(ev.kind, (x1 + x2) / 2 - 12, y - 5)
      }
    }
  }

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const chart = createChart(el, {
      width: el.clientWidth || 800,
      height: el.clientHeight || 420,
      layout: { background: { color: '#ffffff' }, textColor: '#52525b', fontFamily: 'Inter, sans-serif' },
      grid: { vertLines: { color: '#f4f4f5' }, horzLines: { color: '#f4f4f5' } },
      crosshair: { mode: CrosshairMode.Normal },
      rightPriceScale: { borderColor: '#e4e4e7' },
      timeScale: { borderColor: '#e4e4e7', timeVisible: true },
    })
    chartRef.current = chart
    candleRef.current = chart.addCandlestickSeries({
      upColor: '#059669', downColor: '#e11d48',
      wickUpColor: '#059669', wickDownColor: '#e11d48', borderVisible: false,
    })
    stRef.current = chart.addLineSeries({ lineWidth: 2, priceLineVisible: false, lastValueVisible: false })
    hullRef.current = chart.addLineSeries({ color: '#4f46e5', lineWidth: 2, priceLineVisible: false, lastValueVisible: false })

    chart.timeScale().subscribeVisibleLogicalRangeChange(scheduleDraw)
    const ro = new ResizeObserver(() => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        chart.applyOptions({ width: el.clientWidth, height: el.clientHeight })
        scheduleDraw()
      }
    })
    ro.observe(el)
    return () => {
      ro.disconnect()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      chart.remove()
    }
  }, [])

  useEffect(() => {
    if (!market?.bars?.length || !candleRef.current) return
    candleRef.current.applyOptions({ priceFormat: { type: 'price', precision: market.meta.decimals, minMove: market.meta.pip / 10 } })
    candleRef.current.setData(market.bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close })))
    chartRef.current?.timeScale().fitContent()
  }, [market])

  useEffect(() => {
    if (!candleRef.current || !indData || !smcData) return
    linesRef.current.forEach((l) => candleRef.current.removePriceLine(l))
    linesRef.current = []

    stRef.current?.setData(layers.supertrend && indData.supertrend?.series ? indData.supertrend.series.map((p) => ({ time: p.time, value: p.value, color: p.color === '#10b981' ? '#059669' : '#e11d48' })) : [])
    hullRef.current?.setData(layers.hull && indData.hull?.series ? indData.hull.series : [])

    if (layers.plan && planData) {
      linesRef.current.push(candleRef.current.createPriceLine({ price: planData.entry, color: '#18181b', lineWidth: 1, lineStyle: 2, title: 'ENTRY' }))
      linesRef.current.push(candleRef.current.createPriceLine({ price: planData.stop, color: '#e11d48', lineWidth: 1, lineStyle: 2, title: 'SL' }))
      linesRef.current.push(candleRef.current.createPriceLine({ price: planData.tp1, color: '#059669', lineWidth: 1, lineStyle: 2, title: 'TP1' }))
      linesRef.current.push(candleRef.current.createPriceLine({ price: planData.tp2, color: '#047857', lineWidth: 1, lineStyle: 3, title: 'TP2' }))
    }
    if (layers.asian && smcData.asian) {
      linesRef.current.push(candleRef.current.createPriceLine({ price: smcData.asian.high, color: '#0284c7', lineWidth: 1, lineStyle: 1, title: 'ASIA H' }))
      linesRef.current.push(candleRef.current.createPriceLine({ price: smcData.asian.low, color: '#0284c7', lineWidth: 1, lineStyle: 1, title: 'ASIA L' }))
    }
    candleRef.current.setMarkers(
      layers.sweeps && smcData.sweeps?.length
        ? smcData.sweeps.map((s) => ({ time: s.time, position: s.type === 'bear' ? 'aboveBar' : 'belowBar', color: s.type === 'bear' ? '#e11d48' : '#059669', shape: s.type === 'bear' ? 'arrowDown' : 'arrowUp', text: s.label })).sort((a, b) => a.time - b.time)
        : []
    )
    scheduleDraw()
  }, [indData, smcData, planData, layers])

  return (
    <div className="relative h-full w-full">
      <div ref={containerRef} className="h-full w-full" />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full" />
    </div>
  )
}

export default function ChartPanel({ market, tf, onTfChange, indData, smcData, planData, mode, onModeChange }) {
  const [layers, setLayers] = useState({ fvg: true, ob: true, structure: true, sweeps: true, asian: true, supertrend: true, hull: false, plan: true })
  const toggleLayer = (k) => setLayers((prev) => ({ ...prev, [k]: !prev[k] }))
  const tvSym = market?.meta?.tv || 'OANDA:XAUUSD'

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-3 py-1.5">
        <div className="flex items-center gap-1.5">
          <div className="flex rounded-lg bg-zinc-100 p-0.5">
            <button onClick={() => onModeChange('tv')} className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${mode === 'tv' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'}`}>
              <LineChart className="h-3 w-3" /> TradingView
            </button>
            <button onClick={() => onModeChange('smc')} className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${mode === 'smc' ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-800'}`}>
              <Layers className="h-3 w-3" /> SMC Auto-Draw
            </button>
          </div>
          <div className="h-4 w-px bg-zinc-200" />
          <div className="flex items-center gap-0.5">
            {['15m', '1h', '4h', '1d'].map((t) => (
              <button key={t} onClick={() => onTfChange(t)} className={`rounded-md px-2 py-1 text-[11px] font-semibold uppercase transition ${tf === t ? 'bg-zinc-900 text-white' : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'}`}>
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {mode === 'smc' && Object.entries({ fvg: 'FVG', ob: 'OB', structure: 'BOS', sweeps: 'Sweeps', asian: 'Asia', supertrend: 'ST', hull: 'HMA', plan: 'SL/TP' }).map(([k, lbl]) => (
            <button key={k} onClick={() => toggleLayer(k)} className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${layers[k] ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300'}`}>
              {lbl}
            </button>
          ))}
          <a href={`https://www.tradingview.com/chart/?symbol=${encodeURIComponent(tvSym)}`} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 hover:border-zinc-300 hover:text-zinc-900">
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 bg-white">
        {mode === 'tv' ? (
          <TradingViewWidget tvSymbol={tvSym} tf={tf} />
        ) : (
          <CanvasSMCChart market={market} indData={indData} smcData={smcData} planData={planData} layers={layers} />
        )}
      </div>
    </div>
  )
}
