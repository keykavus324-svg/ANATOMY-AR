import { useEffect, useRef, useState } from 'react'
import { Activity, Box, Feather, LoaderCircle, Minus, Plus, Rotate3D, RotateCcw } from 'lucide-react'
import { useAccess } from '../lib/access'
import { useSize } from '../lib/media'
import type { OperativeModel } from '../lib/operative-model'
import type { teachingPlate, Term } from '../lib/academy'
import { FlowControls, FlowDiagram } from './ClinicalFlow'
import { StudyPlate } from './StudyPlate'

type XY = { x: number; y: number }
type Props = { terms: Term[]; selected: number; pick?: (i: number) => void; labels: boolean; answer?: boolean; flow?: () => void }
const front = { yaw: 0, pitch: 0, zoom: 1 }
const cap = (n: number, limit: number) => Math.min(limit, Math.max(-limit, n))
const W = 654, H = 977

// Regions are registered to heart-inside.webp in texture space. Looking up the
// touched triangle's UV first also works after the cutaway has been rotated.
function region(x: number, y: number) {
  if (y < 253 && x < 175) return 1
  if (y < 212 && x >= 175) return 10
  if (y < 324 && x > 307) return 5
  if (y < 267 && x >= 170) return 10
  if (y < 437 && x < 263) return 0
  if (y < 445 && x > 400) return 6
  if (y < 465 && x > 259 && x <= 400) return y > 379 ? 4 : 5
  if (y < 541 && x < 267) return 2
  if (y < 541 && x > 378) return 7
  if (y > 518 && Math.abs(x - (286 + (y - 518) * .34)) < 33) return 9
  if (y >= 505) return x < 296 + (y - 518) * .34 ? 3 : 8
  return -1
}

// The arrows are registered to the frontal teaching plate, not to a rotated mesh.
export function HeartFlow({ plate, selected, inspect }: { plate: ReturnType<typeof teachingPlate>; selected: number; inspect: () => void }) {
  const { lite } = useAccess()
  const [leak, compare] = useState(true)
  const [paused, pause] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const target = plate.terms[selected]
  return <section className={'cs-visual cs-heart dark-plate hj-flow' + (paused ? ' cs-paused' : '')} aria-label="Sistolde kan akımı simülasyonu">
    <div className="cs-view-head">
      <div><b>Kan akımı</b><i>Simülasyon</i></div>
      <button className="cs-model-switch hj-switch" onClick={inspect}>{lite ? <><Feather />Hafif kesit</> : <><Box />3D kesit</>}</button>
    </div>
    <StudyPlate key={selected} lesson={plate} mode="plain" latin={false} selected={-1} overlay={<>
      <FlowDiagram leak={leak} />
      {target && <span className="hj-valve" aria-hidden="true" style={{ left: `${target[0]}%`, top: `${target[1]}%` }}><b>{target[2]}</b></span>}
    </>} tools={<span className="hj-key">İleri akım{leak && <span>Geri akım</span>}</span>} />
    <FlowControls leak={leak} compare={compare} paused={paused} pause={pause} />
  </section>
}

export default function HeartScene({ terms, selected, pick, labels, answer, flow }: Props) {
  const { lite, update, large } = useAccess()
  const { element, width: w, height: h } = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null), drag = useRef<(XY & typeof front & { moved: boolean }) | null>(null)
  const [view, setView] = useState(front), [mesh, setMesh] = useState<OperativeModel>()
  const [points, setPoints] = useState<XY[]>([]), [failure, setFailure] = useState(false)
  const [error, setError] = useState(false), [attempt, retry] = useState(0)
  // Start each identification question with its whole target in frame, even
  // after zooming into a different structure. Reuse the already loaded mesh.
  const target = labels ? null : selected
  const [lastTarget, setTarget] = useState(target)
  if (target !== lastTarget) { setTarget(target); setView(front) }
  const flat = lite || failure, loading = !flat && !mesh
  const compact = w < 540, tight = w < 330 || h < 290 || (large && compact)
  const scale = Math.max(.01, Math.min((w - (tight ? 98 : compact ? 160 : 202)) / W, (h - 25) / H) * view.zoom)
  const center = { x: w / 2, y: h / 2 }
  useEffect(() => {
    if (flat) return
    let active = true
    const stop = window.setTimeout(() => { active = false; setFailure(true) }, 14500)
    void import('../lib/operative-model').then(m => m.OperativeModel.load('heart')).then(model => {
      if (!active) return
      model.section(); setMesh(model)
    }).catch(() => { if (active) setFailure(true) }).finally(() => clearTimeout(stop))
    return () => { active = false; clearTimeout(stop) }
  }, [flat, attempt])
  useEffect(() => {
    if (!mesh || !canvas.current || flat) return
    return mesh.attach(canvas.current, () => {})
  }, [mesh, flat])
  useEffect(() => {
    if (!mesh || flat || !w || !h) return
    mesh.camera(view, scale, 0, false)
    const frame = requestAnimationFrame(() => {
      if (!canvas.current?.width) { setFailure(true); return }
      setPoints(terms.map(([x, y]) => mesh.project({ x: W * x / 100, y: H * y / 100 }, 1)))
    })
    return () => cancelAnimationFrame(frame)
  }, [w, h, mesh, scale, flat, terms, view])
  function mode(light: boolean) {
    if (!light && failure) { setFailure(false); retry(n => n + 1) }
    if (lite !== light) update({ lite: light })
    setView(front); setError(false); setPoints([]); setMesh(undefined)
  }
  function zoom(by: number) { setView(v => ({ ...v, zoom: Math.max(.8, Math.min(1.6, v.zoom + by)) })) }
  function rotate(yaw: number, pitch: number) { setView(v => ({ ...v, yaw: cap(yaw, .95), pitch: cap(pitch, .57) })) }
  function touch(x: number, y: number) {
    if (!pick || !element.current) return
    const rect = element.current.getBoundingClientRect()
    const offset = { x: (x - rect.x - center.x) / scale, y: (y - rect.y - center.y) / scale }
    const local = !flat && mesh ? mesh.pick(offset) : { x: offset.x + W / 2, y: offset.y + H / 2, side: 1 }
    if (!local || local.side < 0 || local.x < 0 || local.x > W || local.y < 0 || local.y > H) return
    if (flat || !mesh) {
      const image = element.current.querySelector('img')
      if (!image?.naturalWidth) return
      // Ignore the transparent margin of the lightweight cutaway.
      const sample = document.createElement('canvas')
      sample.width = sample.height = 1
      const ctx = sample.getContext('2d')
      if (ctx) {
        ctx.drawImage(image, .5 - local.x, .5 - local.y, W, H)
        if (!ctx.getImageData(0, 0, 1, 1).data[3]) return
      }
    }
    const slot = region(local.x, local.y)
    if (terms[slot]) pick(slot)
  }
  const pins = terms.map(([u, v, name], slot) => {
    const projected = !flat && mesh && points[slot]
    const x = center.x + (projected ? projected.x : W * (u / 100 - .5)) * scale
    const y = center.y + (projected ? projected.y : H * (v / 100 - .5)) * scale
    return { name, slot, x, y, edge: u < 52 ? -1 : 1, row: y }
  }).filter(d => (labels || selected === d.slot) && d.y > 0 && d.y < h && d.x > 0 && d.x < w)
  const space = Math.min((h - 6) / 6, compact ? 44 : 68)
  for (const edge of [-1, 1]) {
    const stack = pins.filter(q => q.edge === edge).sort((a, b) => a.y - b.y)
    let last = -space / 2
    stack.forEach((p, i) => {
      last = p.row = Math.max(last + space, Math.min(p.y, h - (stack.length - i - .5) * space))
    })
  }
  const gutter = tight ? 42 : compact ? Math.min(100, w * .254) : Math.min(w * .235, 182)
  const picture = !flat && mesh
  return <section className="hj-visual" aria-label="Etkileşimli kalp atlası">
    <div className="hj-topline"><div className="hj-mode" role="group" aria-label="Kalp görünümü">
      <button aria-pressed={!flat} disabled={!flat} onClick={() => mode(false)}><Box />3D model</button>
      <button aria-pressed={flat} disabled={lite} onClick={() => mode(true)}><Feather />Hafif atlas</button>
    </div>{flow ? <button className="hj-switch" onClick={flow}><Activity />Kan akımı</button> : <span>{loading ? <><LoaderCircle className="animate-spin" /> Model yükleniyor</> : 'Önden kesit'}</span>}</div>
    {failure && !lite && <div className="hj-warning" role="status">3D yüklenemedi. Hafif görünüm açık. <button onClick={() => mode(false)}>Yeniden dene</button></div>}
    <div className={'hj-plane' + (tight ? ' hj-numbers' : '')} ref={element}>
      <div className="hj-grab" style={flat ? { touchAction: 'pan-y', cursor: 'default' } : undefined} tabIndex={0} role="group" aria-label={flat ? `Kalp kesiti. ${pick ? 'Sağ ve sol ok tuşlarıyla yapı seç. ' : ''}Artı ve eksi tuşlarıyla yakınlaştır veya uzaklaştır.` : '3D kalp kesiti. Yön tuşlarıyla döndür, artı ve eksi ile yakınlaştır veya uzaklaştır. Home ile sıfırla.'}
        onKeyDown={e => {
          if (e.altKey || e.metaKey || e.ctrlKey) return
          if (e.key === 'Home') setView(front)
          else if (e.key === '+' || e.key === '=') zoom(.2)
          else if (e.key === '-') zoom(-.2)
          else if (flat && pick && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) pick((selected + terms.length + (e.key === 'ArrowRight' ? 1 : -1)) % terms.length)
          else if (!flat && e.key.startsWith('Arrow')) rotate(view.yaw + .21 * (Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft')), view.pitch + .18 * (Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp')))
          else return
          e.preventDefault()
        }} onPointerDown={e => {
          if (!e.isPrimary || e.button) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { ...view, x: e.clientX, y: e.clientY, moved: false }
        }} onPointerMove={e => {
          const d = drag.current
          if (!d || !e.isPrimary) return
          const dx = e.clientX - d.x, dy = e.clientY - d.y
          if (Math.hypot(dx, dy) < 6 && !d.moved) return
          d.moved = true
          if (picture) rotate(d.yaw + dx * .008, d.pitch + dy * .006)
        }} onPointerUp={e => { if (e.isPrimary && drag.current && !drag.current.moved) touch(e.clientX, e.clientY) }}
        onLostPointerCapture={() => { drag.current = null }}>
        <div className="hj-heart" style={{ width: W * scale, height: H * scale }}>
          {picture ? <canvas ref={canvas} aria-hidden="true" width={0} height={0} /> : !error && <img src="/theatre/heart-inside.webp" draggable={false} alt="Kalbin önden açılmış kesiti" onError={() => setError(true)} />}
        </div>
      </div>
      {error && !picture ? <div className="hj-no-art" role="status">Kesit açılamadı. {pick ? 'Yapı listesinden' : 'Soru metninden'} devam edebilirsin.<button onClick={() => setError(false)}>Görseli yeniden yükle</button></div> : <>
        {labels && <svg className="hj-lines" width={w} height={h} aria-hidden="true">{pins.map(p => {
          const end = p.edge < 0 ? gutter : w - gutter
          const bend = p.x + Math.sign(end - p.x) * Math.min(Math.abs(end - p.x) * .52, Math.abs(p.row - p.y) * 1.3)
          return <path key={p.slot} className={selected === p.slot ? 'chosen' : ''} d={`M${p.x} ${p.y} L${bend} ${p.row} H${end}`} />
        })}</svg>}
        {pins.map(p => <div className="hj-marker" key={p.slot} data-selected={p.slot === selected}>
          {labels && <button className="hj-label" style={{ top: p.row, maxWidth: gutter, [p.edge < 0 ? 'right' : 'left']: w - gutter }}
            aria-label={p.name} aria-pressed={selected === p.slot} onClick={() => pick?.(p.slot)}>{tight ? p.slot + 1 : p.name}</button>}
          <span aria-hidden="true" style={{ top: p.y, left: p.x }} className={'hj-point' + (!labels ? ' hj-marked' : '')} onClick={() => pick?.(p.slot)}>{!labels && !answer ? '?' : ''}</span>
        </div>)}
      </>}
    </div>
    <div className="hj-dock"><div><button aria-label="Uzaklaştır" disabled={view.zoom <= .801} onClick={() => zoom(-.2)}><Minus /></button>
      <output>%{Math.round(view.zoom * 100)}</output><button aria-label="Yakınlaştır" disabled={view.zoom >= 1.599} onClick={() => zoom(.2)}><Plus /></button>
      <i /><button aria-label="Görünümü sıfırla" title="Sıfırla" onClick={() => setView(front)}><RotateCcw /></button></div>
      <span>{flat ? <><Feather />Kamera ve 3D gerekmez</> : <><Rotate3D />Sürükleyerek döndür</>}</span>
    </div>
  </section>
}
