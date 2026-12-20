import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import {
  ArrowLeft, Check, CircleHelp, FlipHorizontal, Focus, Hand, HeartPulse, Info, Layers, LoaderCircle, Minus, Pause, Play,
  Plus, Redo2, Rotate3D, RotateCcw, ScanSearch, Undo2, Volume2, VolumeX, X, ZoomIn,
} from 'lucide-react'
import { usePlates, type Structure, type TheatrePlate as Plate, type Landmark as Spot } from '../lib/atlas'
import type { Lesson } from '../lib/academy'
import { LandmarkPractice } from './SectionPractice'
import { useSize } from '../lib/media'
import { anchor, clamp, distance, incision, nearest, sealed, type Cut, type Point, type Side } from '../lib/tissue'
import { OperativeModel, type Angle } from '../lib/operative-model'
import './surgery.css'

type Tool = 'grip' | 'grasp' | 'aspirate' | 'sew' | 'lens' | 'pan' | 'rotate'
type History = { before: Cut[][]; cuts: Cut[]; after: Cut[][] }
type Transition = { duration: number; frame: (t: number) => Cut[] }
type View = Point & Angle & { scale: number }
type Gesture = { start: Point; last: Point; tool: Tool; path: Point[]; index: number; slot: number; t: number; side: Side; gap?: number; ended?: boolean }
type Props = { parts: Structure[]; selected: string; lessons: Lesson[]; initialLatin: boolean; close: () => void }
const home: View = { x: 0, y: 0, scale: 1, yaw: 0, pitch: 0 }
const pulsePeriod = 60 / 72, respiratoryPeriod = 4
const empty: History = { before: [], cuts: [], after: [] }
const asset = (name: string) => '/theatre/' + name + '.webp'
const swap = (cuts: Cut[], index: number, change: Partial<Cut>) => cuts.map((cut, i) => i === index ? { ...cut, ...change } : cut)
const curve = (t: number) => 1 - (1 - t) ** 3

// Space close labels on small screens without modifying the anatomical points.
function spaceLabels(points: Spot[], w: number, h: number, gap: number) {
  const pins = points.map(p => ({ p, x: p.x * w, y: p.y * h }))
  for (let pass = 0; pass < 4; pass++) {
    for (let i = 1; i < pins.length; i++) for (let j = 0; j < i; j++) {
      const a = pins[i], b = pins[j], d = distance(a, b)
      if (!d || d >= gap) continue
      const shift = (gap - d) / (2 * d), dx = (a.x - b.x) * shift, dy = (a.y - b.y) * shift
      a.x += dx; a.y += dy; b.x -= dx; b.y -= dy
    }
  }
  return pins
}

function Action({ title, icon, action, disabled, active, className = '' }: {
  title: string; icon: ReactNode; action: () => void; disabled?: boolean; active?: boolean; className?: string
}) {
  return <button type="button" className={'or-action ' + className} aria-label={title} title={title} disabled={disabled}
    aria-pressed={active} onClick={action}>{icon}</button>
}

function InstrumentIcon({ tool }: { tool: Tool }) {
  if (tool === 'lens') return <ZoomIn />
  return <svg viewBox="0 0 28 28" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
    {tool === 'grip' && <path d="m11 16 2-4 9-9a2.15 2.15 0 0 1 3 3l-9 9-4 2-4 5q-2 2-6 2l7-9 2 1Zm3-5 3 3m-1-5 3 3" />}
    {tool === 'grasp' && <path d="m2.5 21.5 6-6 12.3-12a2.55 2.55 0 0 1 3.8 3.4L15.2 20 11 22.5l-2 2.7m-4-2.4 6.8-5.4L22 6 14 18.8m2.5-11.2 1.7 1.6m-3.9.5 1.8 1.8" />}
    {tool === 'aspirate' && <path d="m22 3 3 3-7 8-4 1-2 2-2-2 2-2 1-4 9-6ZM11 16l-2.6 2.6-1 3.4-4.9 3M16 10l1.5 1.5m2-4 1.5 1.6" />}
    {tool === 'sew' && <path d="M24 8c.4 7-5.2 13-12.3 12C5 19.3 2.3 13 4.3 8.5A9 9 0 0 1 12 3C8 5 6.2 7.6 6.5 11M24 8l-1-3m1 3c-1.5-1.5-4.2-1-4.2 1.5C19.8 14 26 14 25 20c-.6 3-4.9 5-11 4" />}
  </svg>
}

function useSound() {
  const [enabled, setEnabled] = useState(false)
  const context = useRef<AudioContext | null>(null)
  useEffect(() => () => { void context.current?.close() }, [])
  const play = useCallback((freq: number, seconds: number, gain: number, offset = 0) => {
    const ac = context.current
    if (!ac || ac.state !== 'running' || document.hidden) return
    const osc = ac.createOscillator(), env = ac.createGain(), start = ac.currentTime + offset
    osc.frequency.setValueAtTime(freq, start)
    osc.frequency.exponentialRampToValueAtTime(freq * (freq > 500 ? 0.995 : 0.56), start + seconds)
    env.gain.setValueAtTime(0, start)
    env.gain.linearRampToValueAtTime(gain, start + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, start + seconds)
    osc.connect(env).connect(ac.destination)
    osc.start(start); osc.stop(start + seconds)
  }, [])
  async function toggle() {
    if (enabled) { await context.current?.suspend(); setEnabled(false); return }
    context.current ??= new AudioContext()
    await context.current.resume()
    setEnabled(true)
  }
  function suction() {
    const ac = context.current
    if (!ac || ac.state !== 'running' || document.hidden) return
    const samples = ac.createBuffer(1, ac.sampleRate, ac.sampleRate), values = samples.getChannelData(0)
    for (let i = 0; i < values.length; i++) values[i] = Math.random() * 2 - 1
    const source = ac.createBufferSource(), tone = ac.createBiquadFilter(), filter = ac.createGain(), t = ac.currentTime
    source.buffer = samples
    tone.type = 'bandpass'; tone.frequency.setValueAtTime(620, t); tone.frequency.linearRampToValueAtTime(1270, t + 0.83)
    filter.gain.setValueAtTime(0, t); filter.gain.linearRampToValueAtTime(0.08, t + 0.17); filter.gain.linearRampToValueAtTime(0, t + 0.98)
    source.connect(tone).connect(filter).connect(ac.destination); source.start(t)
  }
  return { enabled, toggle, play, suction }
}

export default function Surgery({ parts, selected, close, lessons, initialLatin }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const { plates, failed, retry } = usePlates(parts)
  const [testing, setTesting] = useState(false)
  const [choice, setChoice] = useState(selected)
  const [sessions, setSessions] = useState<Record<string, History>>({})
  const sound = useSound()
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const model = plates.find(p => p.structure_id === choice) ?? plates[0]
  const id = model?.structure_id
  return <><dialog className="theatre" role="dialog" aria-label="Cerrahi Simülasyon" ref={dialog} onCancel={close}>
    {model ? <Operation key={id} model={model} structure={parts.find(p => p.id === id)!} plates={plates}
      history={sessions[id] ?? empty} setHistory={h => setSessions(old => ({ ...old, [id]: h }))}
      choose={setChoice} sound={sound} close={close} testing={testing} practice={() => setTesting(true)} /> : <>
      <Action title="Cerrahi simülasyonu kapat" className="or-boot-close" icon={<X />} action={close} />
      <div className="or-wait" role="status">{failed ? <>Simülasyon yüklenemedi.<button onClick={retry}>Yeniden dene</button></> : <><LoaderCircle className="animate-spin" />Ameliyathane hazırlanıyor…</>}</div>
    </>}
  </dialog>
    {testing && <LandmarkPractice parts={parts} lessons={lessons} initialLatin={initialLatin}
      source={{ plates, selected: id }} close={() => setTesting(false)} />}
  </>
}

function Operation({ model, structure, plates, history, setHistory, choose, sound, close, testing, practice }: {
  model: Plate; structure: Structure; plates: Plate[]; history: History; setHistory: (history: History) => void
  choose: (id: string) => void; sound: ReturnType<typeof useSound>; close: () => void
  testing: boolean; practice: () => void
}) {
  const { cuts, before, after } = history
  const { element, width, height } = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null), hand = useRef<HTMLDivElement>(null)
  const ecg = useRef<SVGSVGElement>(null), respiration = useRef<SVGSVGElement>(null)
  const lens = useRef<HTMLCanvasElement>(null), timer = useRef(0), paintId = useRef(0)
  const silk = useRef<SVGPathElement>(null), turnId = useRef(0)
  const transition = useRef<Transition | null>(null)
  const pointers = useRef(new Map<number, Point>()), gesture = useRef<Gesture | null>(null)
  const rangeActive = useRef<Partial<Cut> | null>(null)
  const [modelArt, setModelArt] = useState<OperativeModel | null>(null)
  const [failed, setFailed] = useState(false), [retry, setRetry] = useState(0)
  const [tool, setTool] = useState<Tool>('grip')
  const [inside, setInside] = useState(false), [spot, setSpot] = useState<Spot | null>(null)
  const [selectedCut, setSelectedCut] = useState(-1), [opening, setOpening] = useState<number | null>(null)
  const [layer, setLayer] = useState<number | null>(null)
  const [panel, setPanel] = useState<'help' | 'organ' | null>(null)
  const [view, setView] = useState<View>(home)
  const surface = useRef<{ view: View; tool: Tool }>({ view: home, tool: 'grip' })
  const [paused, setPaused] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [message, setMessage] = useState('')
  const id = model.structure_id
  const cycle = id === 'heart' ? pulsePeriod : respiratoryPeriod
  const animated = !paused && !inside && tool !== 'lens' && !panel && !testing
  const inSitu = !inside && tool !== 'rotate' && Math.cos(view.yaw) > 0.999999 && Math.abs(view.pitch) < 0.001
  const side: Side = Math.cos(view.yaw) >= 0 ? 1 : -1
  const index = cuts[selectedCut] && !sealed(cuts[selectedCut]) && cuts[selectedCut].side === side ? selectedCut :
    cuts.reduce((last, c, i) => sealed(c) || c.side !== side ? last : i, -1)
  const current = cuts[index]
  const hasCuts = cuts.length > 0
  const otherOpen = cuts.some(c => c.side !== side && !sealed(c))
  const isClosed = hasCuts && !current && !otherOpen
  const small = width < 665, short = height <= 475
  const top = short ? 3 : small ? 46 : 8
  const bottom = short ? 97 : small ? 130 : 143
  const usable = Math.max(110, height - top - bottom)
  const fit = modelArt ? Math.min(usable / modelArt.height, Math.max(140, width - (small ? 74 : 182)) / modelArt.width) : 1
  const w = (modelArt?.width ?? 0) * fit, h = (modelArt?.height ?? 0) * fit
  const cx = width / 2 - (small ? 15 : 0), cy = top + usable / 2
  const handTool = !inside && tool !== 'pan' && tool !== 'lens' && tool !== 'rotate'
  const totalStitches = cuts.reduce((n, c) => n + c.stitches.reduce((sum, x) => sum + x, 0), 0)
  const ready = !!modelArt && !!width
  const zoom = fit * view.scale
  const centerX = cx + view.x * w, centerY = cy + view.y * h
  const fieldWidth = (modelArt?.aperture ?? 0) * 2.5
  const badge = clamp(h * view.scale / 12, 22, width < 665 ? 27 : 32)
  const labels = inside && tool !== 'lens' ? spaceLabels(model.landmarks, w, h, (badge + 3) / view.scale) : []

  function notify(text: string) {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(''), 2450)
  }
  useEffect(() => {
    let live = true
    OperativeModel.load(id).then(t => { if (live) setModelArt(t) }).catch(() => { if (live) setFailed(true) })
    return () => { live = false; window.clearTimeout(timer.current); cancelAnimationFrame(paintId.current); cancelAnimationFrame(turnId.current) }
  }, [id, retry])
  const pulse = useEffectEvent(() => {
    if (!sound.enabled || !animated) return
    sound.play(804, 0.106, 0.016)
    if (id === 'heart') { sound.play(78, 0.22, 0.14); sound.play(93, 0.18, 0.11, 0.22) }
  })
  useLayoutEffect(() => {
    if (!ready || !canvas.current) return
    let lastBeat = -1
    return modelArt.attach(canvas.current, seconds => {
      // Align the sweep with the R wave just before ventricular contraction.
      const beat = seconds / pulsePeriod - 0.11
      if (ecg.current) ecg.current.style.maskPosition = `${100 - (beat + 0.42) % 1 * 100}% 0`
      if (respiration.current) respiration.current.style.maskPosition = `${100 - (seconds / respiratoryPeriod + 0.91) % 1 * 100}% 0`
      if (Math.floor(beat) > lastBeat) { lastBeat = Math.floor(beat); pulse() }
    })
  }, [ready, modelArt])
  useLayoutEffect(() => {
    if (ready) modelArt.camera(view, zoom, animated ? cycle : 0, inSitu)
  }, [ready, view, zoom, modelArt, animated, cycle, inSitu])

  function relative(p: Point) { return { x: (p.x - centerX) / zoom, y: (p.y - centerY) / zoom } }
  function project(p: Point, face: Side) {
    const q = modelArt!.project(p, face)
    return { x: centerX + q.x * zoom, y: centerY + q.y * zoom }
  }
  function moveHand(p?: Point, down = false) {
    const node = hand.current
    modelArt?.light(p ? relative(p) : undefined, down)
    if (!node) return
    node.classList.toggle('contact', down)
    node.classList.toggle('rest', !p)
    const tilt = p ? clamp((0.53 - p.y / height) * 30 + (p.x / width - 0.45) * 17, -12, 22) : 0
    node.style.transform = p ? `translate3d(${p.x}px,${p.y}px,0) rotate(${tilt}deg)` : ''
  }
  function cancel() {
    cancelAnimationFrame(paintId.current)
    cancelAnimationFrame(turnId.current)
    transition.current = null
    gesture.current = null
    silk.current?.removeAttribute('d')
    rangeActive.current = null
    pointers.current.clear()
    setOpening(null); setLayer(null)
    setMessage('')
    moveHand()
    if (paintId.current) modelArt?.draw(cuts)
    paintId.current = 0
  }
  const restHand = useEffectEvent(() => moveHand())
  useLayoutEffect(() => {
    if (!modelArt || !canvas.current) return
    const animation = transition.current
    transition.current = null
    cancelAnimationFrame(paintId.current)
    const finish = () => {
      modelArt.draw(cuts)
      paintId.current = 0
      restHand()
    }
    if (animation && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let start: number | undefined
      const tick = (now: number) => {
        start ??= now
        const t = (now - start) / animation.duration
        if (t >= 1) return finish()
        modelArt.draw(animation.frame(t), true)
        paintId.current = requestAnimationFrame(tick)
      }
      paintId.current = requestAnimationFrame(tick)
    } else finish()
    return () => cancelAnimationFrame(paintId.current)
  }, [cuts, modelArt, ready, inSitu])

  function preview(items: Cut[]) {
    cancelAnimationFrame(paintId.current)
    paintId.current = requestAnimationFrame(() => modelArt?.draw(items, true))
  }
  function record(next: Cut[], animation?: Transition) {
    transition.current = animation ?? null
    setHistory({ before: [...before.slice(-29), cuts], cuts: next, after: [] })
  }
  function travel(forward: boolean) {
    const stack = forward ? after : before
    if (!stack.length) return
    cancel(); setSelectedCut(-1); setInside(false); setSpot(null)
    setHistory(forward ? { before: [...before, cuts], cuts: after[0], after: after.slice(1) }
      : { before: before.slice(0, -1), cuts: before[before.length - 1], after: [cuts, ...after] })
  }
  function reset() {
    cancel(); setView(home); setInside(false); setSpot(null); setTool('grip'); setSelectedCut(-1)
    if (hasCuts) record([])
  }
  function select(m: Tool) {
    cancel()
    if (m !== 'lens' && m !== 'pan') { setInside(false); setSpot(null) }
    setTool(m)
  }
  function reveal() {
    cancel()
    if (!inside) surface.current = { view, tool }
    setInside(!inside); setSpot(null)
    setTool(inside ? surface.current.tool : 'grip')
    setView(inside ? surface.current.view : home)
  }
  function rotate(dx: number, dy: number) {
    const rate = 3.5 / Math.max(175, Math.max(w, h) * Math.sqrt(view.scale))
    setView(v => ({ ...v, yaw: (v.yaw + dx * rate) % (2 * Math.PI), pitch: clamp(v.pitch + dy * rate, -1.48, 1.48) }))
  }
  function turn() {
    cancel()
    const target = side === 1 ? Math.PI : 0
    const arc = Math.atan2(Math.sin(target - view.yaw), Math.cos(target - view.yaw))
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setView({ ...home, yaw: target }); return }
    let start: number | undefined
    function frame(time: number) {
      start ??= time
      const t = easeInOut(clamp((time - start) / 550))
      setView({ yaw: view.yaw + t * arc, pitch: view.pitch * (1 - t), x: view.x * (1 - t), y: view.y * (1 - t), scale: 1 + (view.scale - 1) * (1 - t) })
      if (t < 1) turnId.current = requestAnimationFrame(frame)
    }
    turnId.current = requestAnimationFrame(frame)
  }
  function center() {
    cancel(); setView(home)
    if (tool === 'rotate') setTool('grip')
  }
  function adjust(factor: number, at: Point = { x: cx, y: cy }, delta: Point = { x: 0, y: 0 }) {
    cancelAnimationFrame(turnId.current)
    setView(v => {
      const scale = clamp(v.scale * factor, 0.7, 3.4), ratio = scale / v.scale
      return {
        ...v, scale,
        x: clamp((v.x * w - (at.x - cx)) * ratio / w + (at.x - cx + delta.x) / w, -0.48 * scale, 0.48 * scale),
        y: clamp((v.y * h - (at.y - cy)) * ratio / h + (at.y - cy + delta.y) / h, -0.48 * scale, 0.48 * scale),
      }
    })
  }
  function toModel(p: Point) { return modelArt!.pick(relative(p)) }
  function scope(p: Point, touch = false) {
    const node = lens.current
    if (!node || !modelArt || !canvas.current) return
    const ctx = node.getContext('2d')!, q = relative(p)
    const factor = inside ? 1 : canvas.current.width / modelArt.span
    const size = node.offsetWidth / (zoom * 2.25) * factor
    const radius = node.offsetWidth / 2
    node.style.left = clamp(p.x, radius, width - radius) + 'px'
    node.style.top = clamp(p.y - (touch ? radius * 0.65 : 0), radius, height - radius) + 'px'
    ctx.clearRect(0, 0, node.width, node.height)
    if (inSitu) {
      const { bed } = modelArt.tissue, k = bed.naturalWidth / fieldWidth
      const sample = size * k / factor
      ctx.drawImage(bed, bed.naturalWidth / 2 + q.x * k - sample / 2, bed.naturalHeight / 2 + q.y * k - sample / 2, sample, sample, 0, 0, node.width, node.height)
    }
    const source = inside ? modelArt.tissue.inside : canvas.current
    ctx.drawImage(source, source.width / 2 + q.x * factor - size / 2, source.height / 2 + q.y * factor - size / 2, size, size, 0, 0, node.width, node.height)
  }
  useLayoutEffect(() => {
    if (tool !== 'lens' || !ready) return
    const raf = requestAnimationFrame(() => scope({ x: cx, y: cy }))
    return () => cancelAnimationFrame(raf)
  })

  function cut(path: Point[], face: Side, example = false) {
    if (!modelArt || path.length < 2) return
    if (cuts.length >= 8) { cancel(); notify('Sekiz kesi sınırına ulaştınız. Geri alın veya sıfırlayın.'); return }
    const fresh = incision(path, 36, face)
    setSelectedCut(cuts.length)
    setMessage('')
    if (example) { setTool('grip'); setView(home) }
    record([...cuts, fresh], {
      duration: example ? 1520 : 430,
      frame(t) {
        if (example && t < 0.67) {
          const progress = easeInOut(t / 0.67), tip = anchor(fresh, progress)
          const q = modelArt.project(tip, face)
          moveHand({ x: cx + q.x * fit, y: cy + q.y * fit }, true)
          const n = Math.max(1, Math.ceil(progress * (fresh.path.length - 1)))
          return [...cuts, incision([...fresh.path.slice(0, n), tip], 12)]
        }
        return [...cuts, { ...fresh, gap: 12 + (fresh.gap - 12) * curve(example ? (t - 0.67) / 0.33 : t) }]
      },
    })
  }
  function demo() {
    if (!modelArt) return
    cancel()
    cut(model.guide.map(([x, y]) => ({ x: x * modelArt.width, y: y * modelArt.height })), 1, true)
  }
  function spread(i: number, gap: number, animate = false) {
    const previous = cuts[i].gap
    setOpening(null)
    record(swap(cuts, i, { gap }), animate ? { duration: 350, frame: t => swap(cuts, i, { gap: previous + (gap - previous) * curve(t) }) } : undefined)
  }
  function aspirate(i: number) {
    const c = cuts[i]
    if (!c.fluid) { notify('Bu keside sıvı kalmadı.'); return }
    setSelectedCut(i)
    sound.suction()
    record(swap(cuts, i, { fluid: 0 }), {
      duration: 960,
      frame(t) {
        moveHand(project(anchor(c, 0.08 + 0.84 * easeInOut(t)), c.side), true)
        return swap(cuts, i, { fluid: 1 - t })
      },
    })
  }
  function stitch(i?: number, slot?: number) {
    if (!modelArt) return
    const all = i === undefined
    const face = all ? side : cuts[i].side
    const sites = cuts.flatMap((c, j) => c.stitches.flatMap((s, k) =>
      c.side === face && !s && (all || (i === j && k === slot)) ? [anchor(c, (k + 0.5) / c.stitches.length)] : []))
    const affected = sites.length
    if (!affected) return
    const frame = (t: number) => {
      let step = 0
      return cuts.map((c, j) => c.side !== face ? c : ({ ...c, stitches: c.stitches.map((s, k) => {
        if (s || (!all && (i !== j || slot !== k))) return s
        return all ? curve(clamp(t * affected - step++)) : curve(t)
      }) }))
    }
    setSelectedCut(i ?? -1)
    record(frame(1), {
      duration: all ? clamp(affected * 295, 600, 3000) : 460,
      frame(t) {
        const phase = t * affected, k = Math.min(Math.floor(phase), affected - 1)
        const site = sites[k], prev = sites[Math.max(0, k - 1)]
        const step = easeInOut(clamp((phase - k) * 3))
        const arc = Math.sin((phase - k) * Math.PI)
        const x = prev.x + (site.x - prev.x) * step + site.nx * arc * 19
        const y = prev.y + (site.y - prev.y) * step + site.ny * arc * 19
        moveHand(project({ x, y }, face), true)
        return frame(t)
      },
    })
  }
  function append(g: Gesture, point: Point) {
    // Walk the screen segment, not a straight line in texture space. A stroke
    // that runs off an edge must never continue across the hidden surface.
    const steps = clamp(Math.ceil(distance(point, g.last) / Math.max(1, zoom * 4)), 1, 320)
    for (let i = 1; i <= steps && !g.ended; i++) {
      const p = toModel({ x: g.last.x + (point.x - g.last.x) * i / steps, y: g.last.y + (point.y - g.last.y) * i / steps })
      if (!p || p.side !== g.side || !modelArt!.hit(p)) { if (g.path.length > 1) g.ended = true; continue }
      const delta = g.path.length ? distance(g.path[g.path.length - 1], p) : 5
      if (delta > 76) g.ended = true
      else if (delta > 4) g.path.push(p)
      if (g.path.length >= 320) g.ended = true
    }
    if (g.path.length > 1) preview([...cuts, incision(g.path, 12, g.side)])
  }
  function local(e: PointerEvent<HTMLDivElement> | WheelEvent) {
    const r = element.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function down(e: PointerEvent<HTMLDivElement>) {
    if (!ready || (e.button !== 0 && e.button !== 2) || (e.target as HTMLElement).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = local(e)
    if (pointers.current.size) {
      pointers.current.set(e.pointerId, p); gesture.current = null
      silk.current?.removeAttribute('d')
      cancelAnimationFrame(paintId.current); modelArt.draw(cuts); setOpening(null); moveHand(); return
    }
    cancel()
    pointers.current.set(e.pointerId, p)
    const target = toModel(p)
    const mode = e.shiftKey || (inside && tool !== 'lens') ? 'pan' : !inside && (e.button === 2 || (!inSitu && !target && handTool)) ? 'rotate' : tool
    const hit = target && nearest(cuts, target, mode === 'sew')
    const g: Gesture = { start: p, last: p, path: [], tool: mode, side: target?.side ?? side, index: hit?.index ?? -1, t: hit?.t ?? 0, slot: hit?.slot ?? -1 }
    gesture.current = g
    if (mode === 'lens') scope(p, e.pointerType === 'touch')
    if (mode === 'pan' || mode === 'lens' || mode === 'rotate') return
    moveHand(p, true)
    if (mode === 'grip') append(g, p)
    else if (hit) setSelectedCut(hit.index)
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    if (!ready) return
    const p = local(e), prev = pointers.current.get(e.pointerId)
    if (!prev) {
      if (e.pointerType !== 'mouse' || (e.target as HTMLElement).closest('button')) return
      if (tool === 'lens') scope(p)
      else if (handTool) moveHand(p)
      return
    }
    pointers.current.set(e.pointerId, p)
    if (pointers.current.size > 1) {
      const other = Array.from(pointers.current.entries()).find(([key]) => key !== e.pointerId)?.[1]
      if (other) adjust(distance(p, other) / Math.max(1, distance(prev, other)), other)
      return
    }
    const g = gesture.current
    if (!g) return
    if (g.tool === 'lens') scope(p, e.pointerType === 'touch')
    else if (g.tool === 'rotate') rotate(p.x - g.last.x, p.y - g.last.y)
    else if (g.tool === 'pan') adjust(1, p, { x: p.x - g.last.x, y: p.y - g.last.y })
    else {
      moveHand(p, true)
      if (g.tool === 'grip') append(g, p)
      if (g.tool === 'sew' && g.index !== -1 && silk.current) {
        const at = project(anchor(cuts[g.index], g.t), g.side)
        silk.current.setAttribute('d', `M${at.x} ${at.y} Q${(p.x + at.x) / 2} ${(p.y + at.y) / 2 - 38} ${p.x} ${p.y}`)
      }
      if (g.tool === 'grasp' && g.index !== -1) {
        const cut = cuts[g.index], n = anchor(cut, g.t)
        const start = project(n, g.side), end = project({ x: n.x + n.nx * 14, y: n.y + n.ny * 14 }, g.side)
        const offset = (q: Point) => Math.abs((q.x - start.x) * (end.x - start.x) + (q.y - start.y) * (end.y - start.y))
        const delta = (offset(p) - offset(g.start)) / (Math.max(1, distance(end, start)) * zoom)
        g.gap = Math.round(clamp(cut.gap + delta / Math.max(1, cut.length * 0.0035), 0, 100))
        setOpening(g.gap); preview(swap(cuts, g.index, { gap: g.gap }))
      }
    }
    g.last = p
  }
  function up(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId) || pointers.current.size) return
    const p = local(e), g = gesture.current
    gesture.current = null
    silk.current?.removeAttribute('d')
    if (!g || e.type === 'pointercancel') { cancel(); return }
    moveHand()
    if (g.tool === 'pan' || g.tool === 'lens' || g.tool === 'rotate') return
    if (g.tool === 'grip') {
      append(g, p)
      if (!g.path.length) { notify('Bir kesi açmak için organın üzerinden geçin.'); return }
      if (g.path.length <= 3) {
        const center = g.path[0], short: Point[] = []
        for (let y = -102; y <= 102; y += 6) {
          const q = { x: center.x + y * 0.12, y: center.y + y }
          if (modelArt!.hit(q)) short.push(q)
        }
        if (short.length < 3) { cancel(); notify('Organın daha iç kısmından tekrar deneyin.'); return }
        cut(short, g.side)
      } else cut(g.path, g.side)
      return
    }
    const end = toModel(p), hit = end && nearest(cuts, end, g.tool === 'sew')
    if (g.tool === 'sew' && g.index !== -1) stitch(g.index, g.slot)
    else if (g.tool === 'sew' && hit) stitch(hit.index, hit.slot)
    else if (g.tool === 'aspirate' && (g.index !== -1 || hit)) aspirate(g.index !== -1 ? g.index : hit!.index)
    else if (g.tool === 'grasp' && g.index !== -1) {
      const tap = distance(g.start, p) < 5
      spread(g.index, tap ? Math.min(100, cuts[g.index].gap + 18) : g.gap ?? cuts[g.index].gap, tap)
    } else notify(current ? 'Açık kesinin üzerine dokunun.' : 'Önce bistüriyle bir kesi açın.')
  }
  useEffect(() => {
    const el = element.current
    function wheel(e: WheelEvent) {
      e.preventDefault()
      if (ready && !gesture.current) adjust(Math.exp(clamp(-e.deltaY * 0.0016, -0.3, 0.3)), local(e))
    }
    el?.addEventListener('wheel', wheel, { passive: false })
    return () => el?.removeEventListener('wheel', wheel)
  })
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (testing) return
      const key = e.key.toLowerCase()
      if (key === 'escape' && (panel || inside || gesture.current)) {
        e.preventDefault(); e.stopImmediatePropagation()
        if (panel) setPanel(null)
        else if (gesture.current) cancel()
        else if (spot) setSpot(null)
        else reveal()
        return
      }
      if (panel || !ready || e.altKey) return
      if (!inside && !(e.target instanceof HTMLInputElement) && key.startsWith('arrow')) {
        e.preventDefault()
        cancelAnimationFrame(turnId.current)
        const step = (e.repeat ? 0.085 : 0.26) * Math.max(175, Math.max(w, h) * Math.sqrt(view.scale)) / 3.5
        rotate(key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0, key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0)
        return
      }
      if (e.repeat) return
      if (e.metaKey || e.ctrlKey) {
        if (key === 'z' || key === 'y') { e.preventDefault(); travel(key === 'y' || e.shiftKey) }
        return
      }
      if (key === '1') select('grip')
      if (key === '2') select('grasp')
      if (key === '3') select('sew')
      if (key === '4') select('lens')
      if (key === '5') reveal()
      if (key === '6') select('aspirate')
      if (key === 'r') select(tool === 'rotate' ? 'grip' : 'rotate')
      if (key === '+' || key === '=') adjust(1.18)
      if (key === '-') adjust(1 / 1.18)
      if (key === '0') center()
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  })

  function instrument(m: Tool, title: string, shortcut: string) {
    return <button type="button" className={'or-tool ' + m} aria-label={title} title={`${title} · ${shortcut}`}
      aria-pressed={tool === m && (!inside || m === 'lens')} aria-keyshortcuts={shortcut} disabled={!ready}
      onClick={() => select(m)}><InstrumentIcon tool={m} />{title}</button>
  }
  function finishRange() {
    const next = rangeActive.current
    if (!next) return
    rangeActive.current = null
    setOpening(null); setLayer(null)
    if (current) record(swap(cuts, index, next))
  }
  function control(param: 'gap' | 'depth', label: string, value: number) {
    const key = param === 'gap' ? 'or-spread' : 'or-depth'
    return <label className="or-adjust" htmlFor={key}>
      {label} <output htmlFor={key}>%{value}</output>
      <input id={key} type="range" min={param === 'gap' ? 0 : 5} max="100" step="1" value={value}
        aria-label={param === 'gap' ? 'Kesi açıklığı' : 'Kesi derinliği'}
        onChange={e => {
          const n = e.target.valueAsNumber
          const patch = { [param]: n }
          rangeActive.current = patch
          if (param === 'gap') setOpening(n)
          else setLayer(n)
          preview(swap(cuts, index, patch))
        }} onPointerUp={finishRange} onPointerCancel={finishRange} onKeyUp={finishRange} onBlur={finishRange} />
    </label>
  }
  const wet = cuts.findIndex(c => c.side === side && !sealed(c) && c.fluid > 0)
  const title = model.title
  return <>
    <header className="or-head" inert={!!panel}>
      <img src="/favicon.svg" alt="" />
      <h1>Cerrahi<span> Simülasyon</span></h1>
      <nav className="or-organs" aria-label="Cerrahi modeller">
        {plates.map(p => <button key={p.structure_id} aria-pressed={p === model} onClick={() => choose(p.structure_id)}>{p.title}</button>)}
      </nav>
      <div className="or-changes">
        <Action title="Geri al" action={() => travel(false)} icon={<Undo2 />} disabled={!before.length} />
        <Action title="Yinele" action={() => travel(true)} icon={<Redo2 />} disabled={!after.length} />
        <Action title="Sıfırla" action={reset} icon={<><RotateCcw /><span>Sıfırla</span></>} />
      </div>
      <Action title={sound.enabled ? 'Sesi kapat' : 'Sesi aç'} active={sound.enabled} action={() => void sound.toggle().catch(() => notify('Ses bu tarayıcıda kullanılamıyor.'))}
        icon={sound.enabled ? <Volume2 /> : <VolumeX />} />
      <Action title="Simülasyon rehberi" action={() => setPanel('help')} icon={<CircleHelp />} />
      <Action title="Cerrahi simülasyonu kapat" className="or-close" action={close} icon={<X />} />
    </header>
    <div className={'or-field' + (inSitu ? ' in-situ' : '')} inert={!!panel}>
      <div ref={element} className={'or-surface ' + (handTool || tool === 'lens' ? 'has-instrument' : 'can-pan')}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onPointerLeave={() => { if (!gesture.current) moveHand() }} onContextMenu={e => e.preventDefault()}>
        {ready && <div className="or-position" style={{ width: w, height: h, left: cx - w / 2, top: cy - h / 2,
          transform: `translate(${view.x * w}px,${view.y * h}px) scale(${view.scale})` }}>
          {inSitu && <img className="or-drape" draggable={false} alt="" src={modelArt.tissue.bed.src} style={{ width: fieldWidth * fit }} />}
          <div className={'or-specimen ' + id + (inside ? ' revealed' : '')}>
            <canvas ref={canvas} role="img" aria-label={`${title} · ${inside ? 'İç yapı' : '3B cerrahi model'}`} />
            <img className="or-interior" src={modelArt.tissue.inside.src} alt="" draggable={false} />
          </div>
          {labels.map(({ p, x, y }, i) => <button key={p.name} aria-label={p.name} title={p.name}
            style={{ left: x, top: y, width: badge, height: badge, transform: `translate(-50%, -50%) scale(${1 / view.scale})` }}
            className="or-spot" aria-pressed={p === spot} onClick={() => setSpot(p === spot ? null : p)}>{i + 1}</button>)}
        </div>}
        {tool === 'sew' && <svg className="or-silk" aria-hidden="true"><path ref={silk} fill="none" stroke="#182f49" strokeWidth="1.5" /></svg>}
        {ready && handTool && <div ref={hand} className={'or-hand rest ' + tool} aria-hidden="true"
          style={{ left: 0, top: 0, transformOrigin: '0 0' }}>
          <img draggable={false} alt="" src={asset(tool)} style={{ width: Math.min(width * 1.74, height * 2.12),
            transformOrigin: tool === 'grip' ? '2.254% 1.18%' : tool === 'sew' ? '4.43% .642%' : tool === 'aspirate' ? '2.23% 1.45%' : '2.64% 2.43%' }} />
        </div>}
        {ready && tool === 'lens' && <canvas className="or-lens" width="490" height="490" ref={lens} aria-label="Büyütülmüş görünüm" />}
      </div>
      {!ready && <div className="or-wait" role="status">{failed ? <>Model yüklenemedi.<button onClick={() => { setFailed(false); setRetry(n => n + 1) }}>Yeniden dene</button></> : <><LoaderCircle className="animate-spin" />Model hazırlanıyor…</>}</div>}
      <div className="or-title">
        <button type="button" onClick={() => setPanel('organ')} aria-label="Organ bilgisi" title="Organ bilgisi"><h2>{title}</h2><Info size={17} /></button>
        <em lang="la">{model.latin}</em>
        {!inSitu && !inside && <button className="or-return" onClick={center}><ArrowLeft size={15} /> Sahaya dön</button>}
      </div>
      {!inside && tool !== 'lens' && <button className={'or-monitor or-pane' + (!animated ? ' still' : '')}
        title={animated ? 'Hareketi duraklat' : 'Hareketi sürdür'} aria-label={animated ? 'Hareketi duraklat' : 'Hareketi sürdür'} onClick={() => setPaused(!paused)}>
        <span className="or-signals">
          <span title="Simüle nabız"><small>EKG</small>
            <svg ref={ecg} viewBox="0 0 112 38" className="or-wave" aria-hidden="true">
              <path d="M0 23h9l5-.5 3 .5c4 0 4-4 8-4s4 4 8 4h7l3 4L46 3l3 31 3-12h6c10 0 10-8 17-8s7 9 18 9h7l3-.5L107 23h5" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" />
            </svg><b>{Math.round(60 / pulsePeriod)}<small> /dk</small></b>
          </span>
          <span title="Simüle solunum"><small>SOL</small>
            <svg ref={respiration} viewBox="0 0 112 28" className="or-wave" aria-hidden="true">
              <path d="M0 23C12 23 21 23 30 10S45 0 58 13 88 23 112 23" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg><b>{Math.round(60 / respiratoryPeriod)}<small> /dk</small></b>
          </span>
        </span>{paused ? <Play /> : <Pause />}
      </button>}
      {ready && tool !== 'lens' && <button className={'or-find or-pane' + (inside ? ' interior' : '')}
        aria-haspopup="dialog" title="İç yapıların yerini bul" onClick={() => { cancel(); practice() }}>
        <ScanSearch size={17} />Yerini bul
      </button>}
      <aside className="or-zoom or-pane" aria-label="Görünüm araçları">
        <Action className="or-rotate" icon={<><Rotate3D /><span>Döndür</span></>} title="3B döndür" active={tool === 'rotate'} disabled={!ready}
          action={() => select(tool === 'rotate' ? 'grip' : 'rotate')} />
        <i />
        <Action icon={<Plus />} title="Yakınlaştır" disabled={!ready || view.scale >= 3.4} action={() => adjust(1.18)} />
        <button className="or-scale" onClick={() => setView(v => ({ ...v, scale: 1, x: 0, y: 0 }))} aria-label="Yakınlaştırmayı sıfırla">%{Math.round(view.scale * 100)}</button>
        <Action icon={<Minus />} title="Uzaklaştır" disabled={!ready || view.scale <= 0.7} action={() => adjust(1 / 1.18)} />
        <i />
        <Action icon={<Hand />} title="Taşı" active={tool === 'pan'} action={() => select(tool === 'pan' ? 'grip' : 'pan')} />
        <Action icon={<Focus />} title="Görünümü ortala" action={center} />
      </aside>
      <div className="or-bottom">
        {ready && <div className="or-status or-pane" role="status">
          {message ? <span>{message}</span> : inside && tool !== 'lens' ? <>
            {spot ? <span><strong>{spot.name}</strong> <em lang="la">{spot.latin}</em></span> : <span>İç yapıları tanımak için bir numara seçin.</span>}
            <button onClick={reveal}><ArrowLeft /> Geri dön</button>
          </> : tool === 'lens' ? <><span>2,25× büyüteci organ üzerinde gezdirin.</span>
            <button onClick={() => inside ? setTool('grip') : select('grip')}>Bitti <Check /></button></>
          : tool === 'rotate' ? <><span>Modeli sürükleyin. <strong className="or-angle">{(Math.round(view.yaw * 180 / Math.PI) + 360) % 360}°</strong></span>
            <button onClick={turn}><FlipHorizontal />{side > 0 ? 'Arka yüz' : 'Ön yüz'}</button><button onClick={() => select('grip')}>Bitti <Check /></button></>
          : tool === 'pan' ? <><span>Organı taşımak için sürükleyin.</span><button onClick={() => select('grip')}>Bitti <Check /></button></>
          : !hasCuts ? <>
            <span>{tool === 'grip' ? 'Bistüriyi doku üzerinde sürükleyin.' : 'Önce bistüriyle bir kesi açın.'}</span>
            <button onClick={demo}><Play /> Örnek kesi</button>
          </> : isClosed ? <><span><strong>{totalStitches} dikiş</strong> · Kesiler kapatıldı.</span><button onClick={reset}>Yeniden başla</button></>
          : !current ? <><span>Açık kesi diğer yüzde.</span><button onClick={turn}><FlipHorizontal /> Kesiye dön</button></>
          : tool === 'sew' ? <><span>Dikiş için kesiye dokunun. {totalStitches > 0 && <strong>({totalStitches})</strong>}</span><button onClick={() => stitch()}>{otherOpen ? 'Bu yüzü dik' : 'Tümünü dik'}</button></>
          : tool === 'aspirate' ? wet >= 0 ? <><span>Sıvıyı almak için kesiye dokunun.</span><button onClick={() => aspirate(current.fluid ? index : wet)}>Sıvıyı al</button></>
            : <><span>Sıvı temizlendi.</span><button onClick={() => select('sew')}>Dikişe geç</button></>
          : <>
            {control('gap', 'Açıklık', opening ?? current.gap)}
            {control('depth', 'Derinlik', layer ?? current.depth)}
            <span className="or-extra">{tool === 'grasp' ? 'Kenarı tutup sürükleyin.' : `${cuts.length} kesi`}</span>
          </>}
        </div>}
        <div className="or-tray" role="toolbar" aria-label="Cerrahi araçları">
          {instrument('grip', 'Bistüri', '1')}
          {instrument('grasp', 'Ayırıcı', '2')}
          {instrument('aspirate', 'Aspiratör', '6')}
          {instrument('sew', 'Dikiş', '3')}
          <i />
          {instrument('lens', 'Büyüteç', '4')}
          <button className="or-tool or-peek" aria-pressed={inside} disabled={!ready} onClick={reveal} aria-keyshortcuts="5" title="İç yapı · 5">
            <Layers />{inside ? 'Yüzey' : 'İç yapı'}
          </button>
        </div>
      </div>
      <p className="or-disclaimer">Temsilî eğitim modeli<br />Klinik kullanım için değildir.</p>
    </div>
    {panel && <div className="or-cover" onMouseDown={e => { if (e.target === e.currentTarget) setPanel(null) }}>
      <section role="dialog" className="or-panel or-pane scroll-area" aria-label={panel === 'help' ? 'Simülasyon rehberi' : 'Organ bilgisi'}>
        <button autoFocus aria-label="Bilgiyi kapat" className="or-action or-close" onClick={() => setPanel(null)}><X /></button>
        {panel === 'help' ? <>
          <h2>Simülasyon rehberi</h2>
          <p><strong>R · 3B döndür</strong> Döndür aracı organı sahadan ayırır. Sürükleyerek iki yüzünü inceleyin. Sağ fare tuşunu veya ok tuşlarını da kullanabilirsiniz. Sahaya dönmek için 0’a basın. Kesileriniz ve dikişleriniz korunur.</p>
          <p><strong>1 · Bistüri</strong> Model üzerinde bir çizgi çizin. Alttaki ayarlarla kesinin açıklığını ve derinliğini değiştirebilirsiniz. Örnek kesi, hareketi ön yüzde gösterir.</p>
          <p><strong>2 · Ayırıcı</strong> Kesi kenarını sürükleyerek açıklığı değiştirin. Farklı bir kesiyi seçmek için üzerine dokunun.</p>
          <p><strong>6 · Aspiratör</strong> Modelde biriken sıvıyı temizlemek için açık kesiye dokunun.</p>
          <p><strong>3 · Dikiş</strong> İpliği kesinin üzerinden çekin veya bir noktaya dokunun. Otomatik dikiş, baktığınız yüzdeki açık kesileri kapatır.</p>
          <p><strong>4 · Büyüteç</strong> Ayrıntıları inceleyin. İki parmakla veya fare tekerleğiyle yakınlaştırın.</p>
          <p><strong>5 · İç yapı</strong> Numaralara dokunarak yapıların adlarını görün. Yerini bul ile bu yapıları çalışın. Yüzeye dönünce kesileriniz ve bakış açınız korunur.</p>
          <p>Her organın değişiklikleri bu bölüm kapanana kadar korunur. Geri al: Ctrl/⌘ + Z.</p>
        </> : <>
          <img src={asset(id + '-small')} alt="" />
          <h2>{title} <em lang="la">{model.latin}</em></h2><p>{structure.detail}</p><p>{structure.note}</p>
        </>}
        <small><HeartPulse /> Görüntüler ve yaşamsal bulgular simülasyondur. Gerçek hasta verisi içermez. Klinik değerlendirme veya cerrahi eğitim için değildir.</small>
      </section>
    </div>}
  </>
}
function easeInOut(t: number) { return t * t * (3 - 2 * t) }
