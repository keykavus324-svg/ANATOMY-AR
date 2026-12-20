import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { Check, Info, LoaderCircle, ScanSearch } from 'lucide-react'
import type { Structure } from '../lib/atlas'
import { limit, type Picture, type Scene, type SectionMesh } from '../lib/sections'
import './section-lens.css'

type Entry = Pick<Structure, 'name' | 'latin' | 'summary'>

// Look up the exact layer recorded in the model, not the enclosing organ.
export function TissueNote({ name }: { name: string }) {
  const [notes, setNotes] = useState<Entry[] | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const res = await fetch('/api/section-tissues', { signal: controller.signal })
        if (!res.ok) throw new Error()
        const entries: Entry[] = await res.json()
        if (!controller.signal.aborted) setNotes(entries)
      } catch {
        if (!controller.signal.aborted) setNotes([])
      }
    }
    void load()
    return () => controller.abort()
  }, [retry])
  const entry = notes?.find(item => item.name === name)
  return <section className="lab-tissue-note" aria-live="polite">
    <strong>{name}</strong>
    {!notes ? <LoaderCircle className="animate-spin" size={16} aria-label="Doku bilgisi yükleniyor" />
      : entry ? <><em lang="la">{entry.latin}</em><p>{entry.summary}</p></>
      : <small>Doku bilgisi yüklenemedi. <button onClick={() => { setNotes(null); setRetry(n => n + 1) }}>Tekrar dene</button></small>}
  </section>
}

type Props = {
  display: { scene: Scene; image: Picture }
  base: RefObject<HTMLCanvasElement | null>
  worker: RefObject<Worker | null>
  width: number; height: number; busy: boolean; hidden: boolean
  target: string; meshes: SectionMesh[]; parts: Structure[]
  inspect: (id: string, tissue: string) => void
  close: () => void
}

type Aim = { x: number; y: number; left: boolean }

export function SectionLens({ display, base, worker, width, height, busy, hidden, target, meshes, parts, inspect, close }: Props) {
  const glass = useRef<HTMLCanvasElement>(null)
  const pad = useRef<HTMLDivElement>(null)
  const [power, setPower] = useState(4)
  const [aim, setAim] = useState<Aim | null>(null)
  const [detail, setDetail] = useState<{ scene: Scene; x: number; y: number; id: number; tissue: string }>()
  const { image, scene } = display
  const marker = image.markers.find(m => m.id === target) ?? image.markers.reduce<typeof image.markers[number] | undefined>(
    (big, m) => !big || m.area > big.area ? m : big, undefined)
  const point = aim ?? (marker ? { x: (marker.x + 0.5) / image.width, y: (marker.y + 0.5) / image.height, left: marker.x >= image.width / 2 }
    : { x: 0.5, y: 0.5, left: true })
  const x = point.x * image.width - 0.5, y = point.y * image.height - 0.5
  const pixel = Math.round(y) * image.width + Math.round(x)
  const focus = detail?.scene === scene && detail.x === x && detail.y === y ? detail : null
  const owner = meshes[(focus?.id ?? image.ids[pixel]) - 1]?.part
  const part = parts.find(p => p.id === owner)
  const tissue = focus?.tissue ?? image.tissueNames[image.tissue[pixel]]
  const small = width <= 550 || height < 380
  const top = width <= 550 ? 58 : width <= 700 ? 69 : 78
  const bottom = small ? 133 : 174
  const diameter = Math.floor(Math.min(252, width * 0.39, Math.max(66, height - top - bottom)))
  const radius = diameter / 2
  const offset = Math.max(radius + limit(width * 0.03, 10, 28), Math.min(width * 0.22, 128) + 8)
  const centerX = point.left ? offset : width - offset
  const centerY = limit(height * 0.43, top + radius, height - bottom - radius)
  const size = 2 * Math.ceil(radius * limit(window.devicePixelRatio, 1.6, 2.5)) + 1

  useLayoutEffect(() => { if (!hidden) pad.current?.focus({ preventScroll: true }) }, [hidden])
  useLayoutEffect(() => {
    const ctx = glass.current?.getContext('2d'), source = base.current, renderer = worker.current
    if (!ctx || !source || hidden || !width) return
    // Show an immediate, registered preview even while the finger is moving.
    const span = diameter * scene.w / (width * power)
    ctx.clearRect(0, 0, size, size)
    ctx.drawImage(source, x + 0.5 - span / 2, y + 0.5 - span / 2, span, span, 0, 0, size, size)
    if (busy || !renderer) return
    // Render just the lens at the finer scale, reusing the existing geometry,
    // clipping planes and renderer. A private reply port cannot replace the main view.
    const { port1, port2 } = new MessageChannel()
    const timer = window.setTimeout(() => {
      const scale = size / span
      const mid = (size - 1) / 2
      const crop: Scene = { ...scene, w: size, h: size, fine: true, scale: scene.scale * scale,
        cx: mid + (scene.cx - x) * scale, cy: mid + (scene.cy - y) * scale }
      port1.onmessage = ({ data }: MessageEvent<Picture & { error?: boolean }>) => {
        if (data.error) return
        ctx.putImageData(new ImageData(data.rgba as Uint8ClampedArray<ArrayBuffer>, size, size), 0, 0)
        // Fine strands can be thinner than one pixel of the main image.
        const center = mid * size + mid
        setDetail({ scene, x, y, id: data.ids[center], tissue: data.tissueNames[data.tissue[center]] })
      }
      renderer.postMessage({ scene: crop }, [port2])
    }, 135)
    return () => { window.clearTimeout(timer); port1.close(); port2.close() }
  }, [base, worker, scene, width, x, y, power, size, diameter, busy, hidden])

  function locate(u: number, v: number) {
    setAim({ x: limit(u, 0, 1 - 0.5 / image.width), y: limit(v, 0, 1 - 0.5 / image.height),
      left: u > 0.55 || (u >= 0.45 && point.left) })
  }
  function follow(e: PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    locate((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height)
  }
  if (hidden) return null
  const px = point.x * width, py = point.y * height
  return <div className={'section-lens' + (small ? ' lens-compact' : '')}>
    <div ref={pad} role="group" aria-label="Doku merceği. Dokunarak, sürükleyerek veya yön tuşlarıyla inceleyin." tabIndex={0}
      className="lens-pad" onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        follow(e)
      }} onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) follow(e) }}
      onKeyDown={e => {
        if (!e.key.startsWith('Arrow')) return
        e.preventDefault()
        const step = e.shiftKey ? 10 : 2 / power
        locate(point.x + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0) / image.width,
          point.y + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0) / image.height)
      }} />
    <svg width={width} height={height} fill="none" aria-hidden="true">
      <path d={`M${px} ${py} L${centerX} ${centerY}`} stroke="#a8f9ee" strokeDasharray="4 4" opacity=".8" />
      <circle cx={px} cy={py} r={radius / power} stroke="#0c2633" strokeWidth="3" />
      <circle cx={px} cy={py} r={radius / power} stroke="#83ffeb" strokeWidth="1.6" />
      <circle cx={px} cy={py} r="3" fill="#83ffeb" stroke="#092333" strokeWidth="1.5" />
    </svg>
    <div className="lens-window" style={{ top: centerY - radius, left: centerX - radius, width: diameter }}>
      <div className="lens-glass">
        <canvas ref={glass} width={size} height={size} role="img" aria-label={`${power} kat büyütülmüş kesit`} />
        <svg viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">
          <path d="M16 2v9m0 10v9M2 16h9m10 0h9" stroke="white" strokeWidth="1.6" />
          <circle cx="16" cy="16" r="2" stroke="#99ffeb" fill="none" />
        </svg>
        <b>{power}×</b>
      </div>
      <div className="lens-caption lab-glass" role="status" aria-live="polite">
        {part ? <><strong>{tissue || part.name}</strong><em lang={tissue ? 'tr' : 'la'}>{tissue ? part.name : part.latin}</em></>
          : <span>Bir yapıya dokunun veya sürükleyin.</span>}
      </div>
    </div>
    <div className="lab-dock lab-glass lens-tools" role="group" aria-label="Mercek araçları">
      <span><ScanSearch size={18} /> Doku merceği</span>
      {[2, 4, 8].map(n => <button className="lab-button" key={n} aria-pressed={power === n}
        aria-label={`${n} kat büyüt`} onClick={() => { setPower(n); pad.current?.focus({ preventScroll: true }) }}>{n}×</button>)}
      <i />
      <button className="lab-button lens-info" disabled={!part || busy} onClick={() => part && inspect(part.id, tissue)}>
        <Info />Bilgi
      </button>
      <button className="lab-button lab-cut" onClick={close}><Check />Bitti</button>
    </div>
  </div>
}
