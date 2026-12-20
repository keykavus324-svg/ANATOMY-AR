import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Expand, Minimize2, Minus, Plus, RotateCcw } from 'lucide-react'
import { plateUrl, type Lesson } from '../lib/academy'
import { useSize } from '../lib/media'

export type PlateMode = 'names' | 'numbers' | 'target' | 'plain'
type Illustration = Pick<Lesson, 'title' | 'caption' | 'terms'> & { image: string }
const cap = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
const initial = { x: 0, y: 0, k: 1 }
export function StudyPlate({ lesson, mode, latin, selected, wrong = -1, preview = -1, pick, tools, overlay, inspect = false, compactLabels = false }: {
  lesson: Lesson | Illustration; mode: PlateMode; latin: boolean; selected: number; wrong?: number; preview?: number
  pick?: (slot: number) => void; tools?: ReactNode; overlay?: ReactNode; inspect?: boolean; compactLabels?: boolean
}) {
  const { element, width: w, height: h } = useSize<HTMLDivElement>()
  const [size, setSize] = useState(0)
  const [expanded, setExpanded] = useState(false)
  const [view, move] = useState(initial)
  const [error, setError] = useState(false)
  const [attempt, retry] = useState(0)
  const [hover, setHover] = useState(-1)
  const pointed = hover < 0 ? preview : hover
  const [drag, setDrag] = useState<{ x: number; y: number; a: number; b: number } | null>(null)
  const sparse = compactLabels && lesson.terms.length <= 3 && h >= 160 && (w >= 380 || (w >= 300 && size > 0 && size < .82))
  const names = mode === 'names' && (sparse || (w >= 548 && h >= 320))
  const leaders = mode === 'numbers' || mode === 'names'
  const paired = sparse && lesson.terms.length === 2
  const nameWidth = sparse && latin && (paired || w >= 530)
    ? cap(Math.floor(w * .299), 100, 189) : Math.min(160, Math.floor(w * (sparse && w < 380 ? .25 : .222)))
  const room = !leaders ? 6 : names ? nameWidth : w < 380 ? 33 : 41
  const iw = Math.max(1, Math.min(w - 2 * room - 20, (h - 22) * (size || 1))) * view.k
  const ih = iw / (size || 1)
  const x = (w - iw) / 2 + view.x * iw, y = (h - ih) / 2 + view.y * ih
  const points = lesson.terms.map((a, i) => ({ i, x: x + iw * a[0] / 100, y: y + ih * a[1] / 100, end: 0, side: 1 }))
    .filter(p => (leaders || (mode === 'target' && p.i === selected)) && p.x > 1 && p.x < w - 1 && p.y > 1 && p.y < h - 1)
    .sort((a, b) => a.x - b.x)
  // Divide a crowded plate into two balanced callout rails. Preserve the vertical
  // order on each side so the hit points stay at their real image coordinates.
  const split = cap(points.filter(p => p.x < w / 2).length, Math.floor(points.length / 2), Math.ceil(points.length / 2))
  function stack(group: typeof points, side: number) {
    group.sort((a, b) => a.y - b.y)
    // With one comparison label per side, allow a long Latin name to wrap.
    const labelHeight = paired ? 98 : 46
    const step = Math.min(names ? labelHeight : 34, (h - 8) / Math.max(1, group.length))
    let prev = 3 - step / 2
    group.forEach((p, i) => {
      p.side = side
      p.end = cap(p.y, prev + step, h - 3 - step * (group.length - i - 0.5))
      prev = p.end
    })
  }
  stack(points.slice(0, split), -1)
  stack(points.slice(split), 1)
  function zoom(factor: number) {
    const k = cap(view.k * factor, 1, 3.4)
    move(k === 1 ? initial : { ...view, k })
  }
  function select(i: number) {
    if (!pick) return
    if (!inspect) setExpanded(false)
    move(initial)
    setHover(-1)
    pick(i)
  }
  useEffect(() => {
    if (!expanded) return
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); move(initial); setExpanded(false) }
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [expanded])
  const active = lesson.terms[selected]
  return <div className={'academy-plate' + (expanded ? ' ac-expanded' : '')}>
    {expanded && <h2>{lesson.title}</h2>}
    <div ref={element} className={'ac-figure' + (view.k > 1 ? ' zoomed' : '')}
      onPointerDown={e => {
        if (view.k <= 1 || (e.target as HTMLElement).closest('button, .ac-dot')) return
        e.currentTarget.setPointerCapture(e.pointerId)
        setDrag({ x: e.clientX, y: e.clientY, a: view.x, b: view.y })
      }}
      onPointerMove={e => {
        if (!drag) return
        move({ k: view.k, x: cap(drag.a + (e.clientX - drag.x) / iw, -0.46, 0.46), y: cap(drag.b + (e.clientY - drag.y) / ih, -0.46, 0.46) })
      }} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)} onLostPointerCapture={() => setDrag(null)}>
      <img key={attempt} src={'image' in lesson ? lesson.image : plateUrl(lesson)} alt={lesson.caption} draggable={false}
        onLoad={e => setSize(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)} onError={() => setError(true)}
        style={{ width: iw, height: ih, left: x, top: y, opacity: size ? 1 : 0 }} />
      {!size && <div className="ac-loading">{error ? <button onClick={() => { retry(n => n + 1); setError(false) }}>Görseli yeniden yükle</button> : 'Şekil yükleniyor…'}</div>}
      {!!size && <>
        <svg className="ac-leaders" aria-hidden="true" width={w} height={h}>
          {leaders && points.map(p => {
            const start = p.side < 0 ? room : w - room
            const bend = start - p.side * Math.max(2, Math.min(32, Math.abs(start - p.x) * 0.36))
            const d = `M${start} ${p.end} L${bend} ${p.end} L${p.x} ${p.y}`
            return <g key={p.i} data-slot={p.i} className={p.i === selected || p.i === pointed ? 'on' : p.i === wrong ? 'bad' : ''}>
              <path d={d} stroke="white" strokeWidth="3.3" /><path d={d} stroke="currentColor" strokeWidth="1.35" />
            </g>
          })}
        </svg>
        {points.map(p => {
          const term = lesson.terms[p.i], hot = p.i === selected || p.i === pointed
          // Keep the tap area from covering another marker on a small display.
          const reach = Math.min(15, ...points.filter(q => q !== p).map(q => Math.hypot(q.x - p.x, q.y - p.y) / 2))
          const text = mode === 'numbers' ? String(p.i + 1) : term[latin ? 3 : 2]
          const ask = mode === 'target'
          const style = hot ? ' active' : p.i === wrong ? ' incorrect' : ''
          return <div className={'ac-marker' + style} key={p.i} data-slot={p.i} onMouseEnter={() => { if (pick) setHover(p.i) }} onMouseLeave={() => setHover(-1)}>
            <span className={'ac-dot' + (ask ? ' target-dot' : '')} aria-hidden="true"
              style={{ left: p.x, top: p.y, '--reach': `${reach}px` } as CSSProperties}
              onClick={pick ? () => select(p.i) : undefined} />
            {leaders && <button type="button" className={'ac-pointer' + (names ? '' : ' short')}
              aria-label={mode === 'numbers' ? `Nokta ${p.i + 1}` : text} title={text} aria-pressed={p.i === selected}
              onFocus={() => setHover(p.i)} onBlur={() => setHover(-1)}
              disabled={!pick} onClick={() => select(p.i)}
              style={{ [p.side < 0 ? 'left' : 'right']: 3, top: p.end, width: room - 3 }}>
              {names ? <span lang={latin ? 'la' : 'tr'}>{text}</span> : p.i + 1}
            </button>}
          </div>
        })}
        {overlay && <div style={{ position: 'absolute', pointerEvents: 'none', left: x, top: y, width: iw, height: ih }}>{overlay}</div>}
      </>}
    </div>
    {active && inspect && (expanded || !names) && <div className="ac-legend"><strong>{selected + 1}. {active[2]}</strong><em lang="la">{active[3]}</em>{expanded && <p>{active[4]}</p>}</div>}
    <div className="ac-plate-actions">
      {tools}
      <div className="ac-zoom">
        <button aria-label="Şekli uzaklaştır" onClick={() => zoom(1 / 1.32)} disabled={view.k <= 1}><Minus /></button>
        <button aria-label="Şekli ortala" title="Şekli ortala" onClick={() => move(initial)}><RotateCcw /></button>
        <button aria-label="Şekli yakınlaştır" onClick={() => zoom(1.32)} disabled={view.k >= 3.4}><Plus /></button>
        <button aria-label={expanded ? 'Şekli küçült' : 'Şekli büyüt'} title={expanded ? 'Küçült' : 'Tam ekran'}
          onClick={() => { setExpanded(!expanded); move(initial) }}>{expanded ? <Minimize2 /> : <Expand />}</button>
      </div>
    </div>
  </div>
}
