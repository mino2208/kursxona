import { useEffect, useRef, useState } from 'react'
import { fmtMoneyShort } from '../lib/format.js'

function niceStep(range, count) {
  const raw = range / count
  const pow = 10 ** Math.floor(Math.log10(raw || 1))
  const n = raw / pow
  const step = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10
  return step * pow
}

function barPath(x, y0, w, y1, r) {
  // Ma'lumot uchi yumaloq (4px), asosi to'g'ri
  const h = Math.abs(y1 - y0)
  const rr = Math.min(r, h / 2, w / 2)
  if (h < 0.5) return ''
  if (y1 < y0) {
    return `M${x},${y0}V${y1 + rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 + rr}V${y0}Z`
  }
  return `M${x},${y0}V${y1 - rr}Q${x},${y1} ${x + rr},${y1}H${x + w - rr}Q${x + w},${y1} ${x + w},${y1 - rr}V${y0}Z`
}

/**
 * Guruhlangan ustunli diagramma.
 * labels: ['Iyun', ...]; series: [{ name, color: 'var(--series-1)', values: [] }]
 */
export function BarChart({ labels, series, height = 240, format = fmtMoneyShort, tipFormat, ariaLabel, renderTipExtra }) {
  const [active, setActive] = useState(null)
  const [width, setWidth] = useState(640)
  const wrapRef = useRef(null)
  useEffect(() => {
    const el = wrapRef.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    const ro = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width)
      if (w > 0) setWidth(Math.max(260, w))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const W = width
  const H = width < 480 ? Math.round(height * 0.85) : height
  const m = { l: W < 480 ? 48 : 58, r: 6, t: 12, b: 30 }
  const pw = W - m.l - m.r
  const ph = H - m.t - m.b
  const all = series.flatMap((s) => s.values)
  const maxV = Math.max(0, ...all)
  const minV = Math.min(0, ...all)
  const step = niceStep(maxV - minV || 1, 4)
  const top = Math.ceil(maxV / step) * step || step
  const bottom = Math.floor(minV / step) * step
  const y = (v) => m.t + ((top - v) / (top - bottom)) * ph
  const ticks = []
  for (let v = bottom; v <= top + step / 2; v += step) ticks.push(v)
  const n = labels.length
  const gw = pw / n
  const k = series.length
  const gap = 2
  const bw = Math.max(4, Math.min(26, (gw * 0.66 - gap * (k - 1)) / k))
  const groupW = bw * k + gap * (k - 1)
  const fmtTip = tipFormat || format

  return (
    <div className="chart" ref={wrapRef}>
      {k > 1 && (
        <div className="chart-legend">
          {series.map((s) => (
            <span key={s.name}>
              <i style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
      <div style={{ position: 'relative' }}>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} role="img" aria-label={ariaLabel} onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line className={v === 0 ? 'baseline' : 'gridline'} x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} />
            <text className="tick" x={m.l - 8} y={y(v) + 4} textAnchor="end">
              {format(v)}
            </text>
          </g>
        ))}
        {labels.map((lab, i) => {
          const gx = m.l + gw * i + (gw - groupW) / 2
          return (
            <g key={i}>
              <rect
                className={`hit${active === i ? ' active' : ''}`}
                x={m.l + gw * i}
                y={m.t}
                width={gw}
                height={ph}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse') setActive(i)
                }}
                onClick={() => setActive((a) => (a === i ? null : i))}
              />
              {series.map((s, j) => (
                <path key={s.name} d={barPath(gx + j * (bw + gap), y(0), bw, y(s.values[i] || 0), 4)} fill={s.color} pointerEvents="none" />
              ))}
              {(gw >= 30 || i % 2 === 0) && (
                <text className="tick" x={m.l + gw * i + gw / 2} y={H - 9} textAnchor="middle">
                  {lab}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      {active != null && (
        <div
          className="chart-tip"
          style={(() => {
            const cx = ((m.l + gw * active + gw / 2) / W) * 100
            const shift = cx > 66 ? 'calc(-100% - 10px)' : cx < 34 ? '10px' : '-50%'
            return { left: `${cx}%`, top: 4, transform: `translateX(${shift})` }
          })()}
        >
          <div className="strong" style={{ marginBottom: 4 }}>
            {labels[active]}
          </div>
          {series.map((s) => (
            <div key={s.name} className="chart-tip-row">
              <span>
                <i style={{ background: s.color }} />
                {s.name}
              </span>
              <b className="num">{fmtTip(s.values[active] || 0)}</b>
            </div>
          ))}
          {renderTipExtra && renderTipExtra(active)}
        </div>
      )}
      </div>
    </div>
  )
}

/** Gorizontal ustunlar (bitta qator — bitta rang) */
export function HBars({ items, format = fmtMoneyShort, color = 'var(--series-1)' }) {
  const max = Math.max(1, ...items.map((i) => i.value))
  return (
    <div className="hbars">
      {items.map((it) => (
        <div className="hbar" key={it.label}>
          <span title={it.label} style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {it.label}
          </span>
          <div className="hbar-track" aria-hidden>
            <div className="hbar-fill" style={{ width: `${(it.value / max) * 100}%`, background: it.color || color }} />
          </div>
          <span className="num strong">{format(it.value)}</span>
        </div>
      ))}
    </div>
  )
}
