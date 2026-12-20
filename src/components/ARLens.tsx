import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import {
  ArrowLeftRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, ChevronsLeftRight, CircleMinus, CirclePlus,
  Columns2, Hand, Image, Info, Layers, LoaderCircle, LocateFixed, Pause, Play, RotateCcw, ScanEye,
  SwitchCamera, Target, Video, VideoOff, X,
} from 'lucide-react'
import { CameraFeed, type Tracking } from './Camera'
import { CameraDialog } from './Dialogs'
import { Model, type View } from './Model'
import { DepthSelect, SaveButton } from './Panels'
import type { Structure, System } from '../lib/atlas'
import { bodyAlpha, project, type Frame, type Meta, type Vec2 } from '../lib/geometry'
import type { Hit } from '../lib/picking'
import { useCamera, useCameraFrame, useSize, type Camera } from '../lib/media'
import './ar-lens.css'

type Props = {
  systems: System[]; initial: Structure; camera: Camera; simple: boolean; saved: string[]; notice: string
  save: (id: string) => void; open: (part: Structure, hit?: Hit) => void; close: () => void
}
type Half = 'left' | 'right'
type Tour = { step: number; playing: boolean; done?: boolean }
type Challenge = {
  deck: Structure[]
  checks: boolean[]
  answer?: { point: Vec2; hit?: Hit; source: Camera['mode'] | MediaStream }
}
const name = (s: System) => s.title.replace(/ Sistemi?$/, '')
const limit = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const standby: Frame = { x: 0, y: 0, sx: 1, sy: 1, pitch: 0, yaw: 0, roll: 0 }

// Only the mask moves when the lens is dragged. Both halves use the very same
// projection and the atlas vertex cache, including the CPU renderer.
const Layer = memo(function Layer({ width, height, frame, system, view, ready, frozen, only }: {
  width: number; height: number; frame: Frame | null; system: string; view: RefObject<View | null>
  ready: (meta: Meta) => void; frozen: boolean; only?: string
}) {
  // Retain the context through brief losses of tracking, without showing a stale overlay.
  return <Model shown={!!frame} view={view} ready={ready} state={{ width, height, frame: frame ?? standby,
    camera: true, selected: only ?? '', focused: !!only, visible: [system], frozen }} />
})

export default function ARLens({ systems, initial, camera: existing, simple, saved, notice, save, open, close }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), info = useRef<HTMLElement>(null)
  const { element, width: w, height: h } = useSize<HTMLDivElement>()
  const local = useCamera(), shared = existing.mode === 'live'
  const camera: Camera = shared ? existing : { ...local, mode: local.mode ?? 'sample' }
  const live = camera.mode === 'live'
  const [permission, setPermission] = useState(false), [retry, setRetry] = useState(0)
  const [status, setStatus] = useState<string | null>(''), [frozen, freeze] = useState(false)
  const [hands, setHands] = useState(false), [tour, setTour] = useState<Tour | null>(null)
  const [game, setGame] = useState<Challenge | null>(null)
  const dwell = useRef<Vec2 | null>(null), [ticks, setTicks] = useState(0)
  const answer = game?.answer
  const question = game?.deck[game.checks.length - Number(!!answer)]
  const aim = useRef<HTMLDivElement>(null)
  const done = game && game.checks.length === game.deck.length
  const score = game?.checks.filter(Boolean).length ?? 0
  const source = camera.stream ?? camera.mode
  const paused = live && (frozen || answer?.source === source)
  const [pose, setPose] = useState<{ source: typeof source; data: Tracking | null }>()
  const track = useCallback((data: Tracking | null) => setPose({ source, data }), [source])
  const tracking = pose?.source === source ? pose?.data ?? null : null
  const [meta, setMeta] = useState<Meta | null>(null)
  const lens = useRef<View | null>(null), other = useRef<View | null>(null)
  const projection = useCameraFrame(camera, tracking, meta, w, h)
  const frame = projection?.frame ?? null
  const fit = projection?.fit ?? 1
  const imageX = w / 2 + (frame?.mask?.offsetX ?? 0)
  const parts = useMemo(() => new Map(systems.flatMap(s => s.structures.map(p => [p.id, p]))), [systems])
  const first = systems.find(s => s.id === initial.system_id)!
  const [left, setLeft] = useState(first), [right, setRight] = useState(() => systems.find(s => s !== first)!)
  const [split, setSplit] = useState(false), [side, setSide] = useState<Half>('left')
  const active = side === 'left' ? left : right
  const [part, setPart] = useState<Structure | null>(initial.lower ? first.structures[0] : initial)
  const [hits, setHits] = useState<Hit[]>([])
  const hit = hits.find(m => m.id === part?.id)
  const [position, move] = useState<Vec2 | null>(null), [divide, setDivide] = useState(50)
  const [size, setSize] = useState(100), [drag, setDrag] = useState(false)
  const pointer = useRef<(Vec2 & { id: number; moved: boolean; handle: boolean }) | null>(null)
  const radius = Math.round(Math.max(40, Math.min(w * .43, h * .214, Math.abs(frame?.sx ?? h * 2) * .115)) * size / 100)
  const anchor = question ? answer?.hit?.at ?? meta?.pins[question.id] : hit?.at ?? (part && meta?.pins[part.id])
  const target = anchor && frame ? project(anchor, frame) : { x: w / 2, y: h / 2 }
  // Pose landmarks are already mirrored in the camera coordinate space.
  // Follow the raised hand, preferring the index fingertip over the wrist.
  const finger = hands && live && tracking && frame && projection && !paused ?
    [tracking.landmarks[19] ?? tracking.landmarks[15], tracking.landmarks[20] ?? tracking.landmarks[16]]
      .filter((v): v is Vec2 => !!v && v.y < tracking.y + tracking.length * .78)
      .map(v => ({ x: frame.x + (v.x - tracking.x) * projection.fit, y: frame.y + (v.y - tracking.y) * projection.fit }))
      .filter(v => v.x >= 0 && v.x <= w && v.y >= 0 && v.y <= h).sort((a, b) => a.y - b.y)[0] : null
  const center = finger || (position ? { x: position.x * w, y: position.y * h } : game ? { x: w / 2, y: h / 2 } : target)
  const outside = center.x < 0 || center.x > w || center.y < 0 || center.y > h
  const cx = limit(center.x, 0, w), cy = limit(center.y, 0, h)
  const ready = !!meta && !!frame
  const inBody = (at: Vec2) => !frame?.mask || !!bodyAlpha(frame.mask, at.x - w / 2, at.y - h / 2)
  const inView = target.x >= 0 && target.x <= w && target.y >= 0 && target.y <= h && inBody(target)
  const onLeft = target.x < w * divide / 100
  const tagTop = cy + radius > h - (h < 330 ? 86 : 110) && cy - radius > 25
  const tagWidth = Math.min(225, 48 + (part?.name.length ?? 0) * 8.4, w - 16)

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  useLayoutEffect(() => { if (info.current) info.current.scrollTop = 0 }, [active, split, part, question, answer])
  useLayoutEffect(() => {
    if (question && !answer) aim.current?.focus({ preventScroll: true })
  }, [question, answer])
  function focus(p: Structure) {
    setPart(p); setHits([]); move(null); setHands(false); setDrag(false)
  }
  function changeLayer(s: System, half = side) {
    setTour(null); setSide(half)
    if (half === 'left') { if (s === right) setRight(left); setLeft(s) }
    else { if (s === left) setLeft(right); setRight(s) }
    focus(s.structures[0])
  }
  function mode(compare: boolean) {
    if (!game && compare === split) return
    setGame(null)
    setSplit(compare); setTour(null); setHands(false); setDivide(50)
    if (side === 'right') { setLeft(right); setRight(left); setSide('left') }
    if (!part) focus(active.structures[0])
    else move(null)
  }
  function visit(step: number, playing = true) {
    setGame(null); setSplit(false); setSize(100)
    changeLayer(systems[step], 'left'); setTour({ step, playing })
  }
  const advance = useEffectEvent(() => {
    if (!tour) return
    if (tour.step + 1 === systems.length) setTour({ ...tour, playing: false, done: true })
    else visit(tour.step + 1)
  })
  useEffect(() => {
    if (!tour?.playing || !ready || permission) return
    const job = window.setTimeout(() => advance(), 7200)
    return () => window.clearTimeout(job)
  }, [tour, ready, permission])
  useEffect(() => {
    const pause = () => { if (document.hidden) setTour(t => t?.playing ? { ...t, playing: false } : t) }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [])

  // Practice uses the same registered triangles as the lens. Render only the
  // target, hidden until submission: either member of a paired organ counts.
  function play(repeatMisses = false) {
    const pool = repeatMisses && game ? game.deck.filter((_, i) => !game.checks[i])
      : systems.map(s => s.structures[0]).filter(p => meta?.pins[p.id] && !p.lower)
    if (!pool.length) return
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[pool[i], pool[j]] = [pool[j], pool[i]]
    }
    mode(false); setTour(null); move(null); setHands(false)
    setGame({ deck: pool.slice(0, 5), checks: [] })
  }
  function clearHold() { dwell.current = null; setTicks(0) }
  function submit(at: Vec2) {
    if (!question || !game || answer || !ready || !inView || !lens.current) return
    const contact = inBody(at) ? lens.current.pick(at.x, at.y, limit(h * .013, 6, 16))[0] : undefined
    // Keep the user's mark registered to the picture when the screen rotates.
    const point = { x: (at.x - imageX) / fit, y: (at.y - h / 2) / fit }
    setGame({ ...game, checks: [...game.checks, !!contact], answer: { point, source,
      hit: contact && { ...contact, id: question.id } } })
    clearHold(); move(null)
  }
  function inspect(at: Vec2, follow = false) {
    const second = split && at.x > w * divide / 100
    const view = second ? other : lens
    if (!view.current || !frame) return
    const results = inBody(at) ? view.current.pick(at.x, at.y, 5).filter(v => parts.has(v.id)) : []
    for (const m of results.slice()) {
      const family = meta?.families[m.id]
      if (family && parts.has(family) && !results.some(t => t.id === family)) results.push({ ...m, id: family })
    }
    setSide(second ? 'right' : 'left'); setHits(results); setPart(parts.get(results[0]?.id) ?? null)
    if (!follow) move(results.length ? null : { x: at.x / w, y: at.y / h })
  }
  const followFinger = useEffectEvent(() => {
    if (!finger || !hands || !ready || permission || document.hidden || (game && !inView)) { clearHold(); return }
    if (!game) { inspect(finger, true); return }
    const prev = dwell.current
    if (!prev || Math.hypot(finger.x - prev.x, finger.y - prev.y) > Math.max(10, h * .022)) {
      dwell.current = finger; setTicks(0)
    } else if (ticks >= 14) submit(finger)
    else setTicks(ticks + 1)
  })
  useEffect(() => {
    if (!hands || !live || paused) return
    const id = window.setInterval(() => followFinger(), game ? 100 : 350)
    return () => window.clearInterval(id)
  }, [hands, live, paused, game])
  function point(e: PointerEvent<HTMLDivElement>) {
    const b = e.currentTarget.getBoundingClientRect()
    return { x: limit(e.clientX - b.left, 0, w), y: limit(e.clientY - b.top, 0, h) }
  }
  function place(p: Vec2) { move({ x: p.x / w, y: p.y / h }) }
  function slide(x: number) { setDivide(limit(100 * x / w, 4, 96)) }
  function start(e: PointerEvent<HTMLDivElement>) {
    if (!ready || answer || pointer.current || e.button !== 0 || (e.target as Element).closest('button, .model-status')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const p = point(e)
    pointer.current = { ...p, id: e.pointerId, moved: false, handle: split && Math.hypot(p.x - w * divide / 100, p.y - h / 2) < 22 }
    setTour(null); setHands(false); setDrag(true)
    if (!split) place(p)
  }
  function adjust(e: PointerEvent<HTMLDivElement>) {
    const down = pointer.current
    if (!down || down.id !== e.pointerId) return
    const p = point(e)
    if (Math.hypot(p.x - down.x, p.y - down.y) > 4) down.moved = true
    if (!split) place(p)
    else if (down.handle || down.moved) slide(p.x)
  }
  function end(e: PointerEvent<HTMLDivElement>) {
    const down = pointer.current
    if (!down || down.id !== e.pointerId) return
    pointer.current = null; setDrag(false)
    if (e.type !== 'pointerup') { if (!split) move(null); return }
    const p = point(e)
    if (game) submit(p)
    else if (split && (down.handle || down.moved)) slide(p.x)
    else inspect(p)
  }
  function nextTarget() {
    if (done) play()
    else if (game && answer) setGame({ ...game, answer: undefined })
  }
  function key(e: KeyboardEvent<HTMLDivElement>) {
    if (!ready || e.target !== e.currentTarget) return
    if (game && e.key === 'Enter') {
      e.preventDefault()
      if (!e.repeat) { if (answer) nextTarget(); else submit(center) }
      return
    }
    if (answer || !e.key.startsWith('Arrow')) return
    e.preventDefault(); setHands(false); setTour(null)
    const step = e.shiftKey ? 3 : 14
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
    const next = { x: limit(cx + dx, 0, w), y: limit(cy + dy, 0, h) }
    if (split) slide(w * divide / 100 + (dx || dy))
    else if (game) place(next)
    else inspect(next)
  }
  function cancelCamera() { local.cancel(); setPermission(false) }
  const modeButton = (second: boolean) => <button aria-pressed={!game && split === second} onClick={() => mode(second)}>
    {second ? <><Columns2 />Karşılaştır</> : <><ScanEye />Mercek</>}
  </button>
  const sideButton = (half: Half, system: System) => <button aria-pressed={side === half} onClick={() => changeLayer(system, half)}>
    {half === 'left' ? 'Sol' : 'Sağ'} · {name(system)}
  </button>
  return <dialog ref={dialog} className="ar-lens" aria-label="AR Mercek" onCancel={e => {
    e.preventDefault()
    if (permission) cancelCamera()
    else if (game) mode(false)
    else if (tour) setTour(null)
    else close()
  }} onKeyDownCapture={e => {
    if (e.key === 'Escape' && permission) { e.preventDefault(); e.stopPropagation(); cancelCamera() }
  }}>
    <div className="ar-work" inert={permission}>
      <header className="ar-head">
        <img src="/favicon.svg" alt="" /><h1>AR Mercek</h1>
        <button className="ar-tour-start" aria-label={tour ? 'Turu bitir' : 'Rehberli tur'} aria-pressed={!!tour} disabled={!ready} onClick={() => tour ? setTour(null) : visit(0)}>
          {tour ? <X /> : <Play fill="currentColor" />}<span>{tour ? 'Turu bitir' : 'Rehberli tur'}</span><b>{tour ? 'Bitir' : 'Tur'}</b>
        </button>
        {!shared && <button className="primary ar-video" aria-label={live ? 'Kamerayı kapat' : 'Canlı kamera'} onClick={() => {
          if (live) { local.close(); setHands(false); freeze(false) }
          else { setPermission(true); setStatus('') }
        }}>{live ? <VideoOff /> : <Video />}<span>{live ? 'Kamerayı kapat' : 'Canlı kamera'}</span><b>{live ? 'Örnek' : 'Kamera'}</b></button>}
        <button className="icon-btn ar-close" aria-label="AR merceği kapat" title="Kapat" onClick={close}><X /></button>
      </header>
      <div className="ar-screen" ref={element}>
        <CameraFeed key={retry} camera={camera} framing={frame?.mask} track={track} status={setStatus} frozen={paused} />
        <div ref={aim} className={'drag-surface ar-touch' + (split ? ' divided' : '')} onPointerDown={start} onPointerMove={adjust} onPointerUp={end}
          onPointerCancel={end} onLostPointerCapture={end} onKeyDown={key} tabIndex={0} role="group" aria-label={game ? 'Yön tuşlarıyla işaretle ve Enter ile kontrol et' : split ? 'Ayırıcıyı sürükle veya yön tuşlarını kullan' : 'Merceği sürükle veya yön tuşlarını kullan'}>
          <div className={'ar-slice' + (game ? answer ? ' ar-reveal' : ' ar-conceal' : '')}
            style={{ clipPath: game ? undefined : split ? `inset(0 ${100 - divide}% 0 0)` : `circle(${radius}px at ${cx}px ${cy}px)` }}>
            <Layer width={w} height={h} frame={frame} view={lens} system={question?.system_id ?? left.id} only={question?.id} ready={setMeta} frozen={paused} />
          </div>
          {split && <div className="ar-slice" style={{ clipPath: `inset(0 0 0 ${divide}%)` }}>
            <Layer width={w} height={h} frame={frame} view={other} system={right.id} ready={setMeta} frozen={paused} />
          </div>}
          {ready && game && !answer && (position || finger) && <div className="ar-aim" style={{ left: cx, top: cy }}>
            {finger && <svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="19" pathLength="15" strokeDasharray={`${ticks} 15`} /></svg>}
            <i className="ar-cross" />
          </div>}
          {ready && answer && !answer.hit && answer.source === source && <div className="ar-miss" style={{ left: imageX + answer.point.x * fit, top: h / 2 + answer.point.y * fit }}><X /></div>}
          {ready && inView && (answer || (split && hit && !drag && onLeft === (side === 'left'))) &&
            <i className="ar-pin" style={{ left: target.x, top: target.y }} />}
          {ready && !game && (split ? <div className="ar-seam" style={{ left: divide + '%' }}><i><ChevronsLeftRight /></i></div>
            : <div aria-hidden="true" className="ar-ring" style={{ left: cx, top: cy, width: radius * 2 }}>
              <div className="ar-beam" /><i className="ar-cross" />
              {!drag && part && !outside && (!hands || finger) && <span style={{
                top: limit(tagTop ? cy - radius : cy + radius, 28, h - (h < 330 ? 86 : 106)) - cy + radius - 2,
                left: limit(cx, tagWidth / 2 + 6, w - tagWidth / 2 - 6) - cx + radius - 2, maxWidth: tagWidth,
              }}>{part.name}</span>}
            </div>)}
        </div>
        <div className="ar-state">
          <span>{live ? <i /> : <Image />}{live ? paused ? 'Görüntü sabit' : status === null ? 'Takip durdu' : status || 'Kamera açık' : 'Örnek görüntü'}</span>
          {live && !answer && <div>
            {ready && !split && !frozen && <button aria-label="El takibi" title="El takibi" aria-pressed={hands} onClick={() => { setHands(!hands); setTour(null); clearHold() }}><Hand /><b>El takibi</b></button>}
            {ready && <button aria-label={frozen ? 'Canlıya dön' : 'Görüntüyü dondur'} title={frozen ? 'Canlıya dön' : 'Dondur'} onClick={() => { freeze(!frozen); setHands(false) }}>{frozen ? <Play /> : <Pause />}</button>}
            {camera.canFlip && !frozen && <button aria-label="Kamerayı değiştir" title="Kamerayı değiştir" disabled={camera.loading} onClick={() => void camera.open(!camera.front)}><SwitchCamera /></button>}
          </div>}
        </div>
        {!tracking && live && <div className="ar-wait" role="status">{status === null ? <>Vücut takibi başlatılamadı.<button onClick={() => { setStatus(''); setRetry(n => n + 1) }}>Yeniden dene</button><button onClick={() => open(part ?? initial)}>Atlasla devam et</button></> : <><LoaderCircle className="animate-spin" />Başını, omuzlarını ve kalçanı kadraja al.</>}</div>}
        {live && camera.message && <div className="ar-camera-warning" role="alert">{camera.message}</div>}
        {ready && game && question && <div className="ar-foot">
          <div className="ar-glass ar-task" aria-live="polite">
            <div>{answer ? answer.hit ? <Check /> : <X className="wrong" /> : <Target />}</div>
            <span><strong>{answer ? answer.hit ? 'Doğru!' : 'Hedef yeşil noktada' : question.name}</strong>
              <small>{answer ? done ? `${game.deck.length} soruda ${score} doğru` : question.name : !inView ? 'Tüm gövdeni kadraja al.'
                : hands && live ? finger ? 'Elini sabit tut.' : 'Elini göğüs hizasına kaldır.' : 'Vücuttaki yerini işaretle.'}</small>
            </span>
            {answer && <button onClick={nextTarget}>{done ? <><RotateCcw />Yeni tur</> : <>Sonraki <ChevronRight /></>}</button>}
          </div>
        </div>}
        {ready && !game && <div className="ar-foot">
          <p>{tour ? tour.done ? 'Tur tamamlandı' : name(left) + ' · ' + (part?.name ?? '')
            : split ? 'Çizgiyi kaydır veya bir yapıya dokun.' : hands ? finger ? 'Elinle merceği hareket ettir.' : 'Elini göğüs hizasına kaldır.'
            : outside ? 'Yapı kadrajın dışında. Merceği sürükle.' : 'İncelemek için merceği sürükle.'}</p>
          {tour ? <div className="ar-glass ar-play">
            <button aria-label="Önceki durak" disabled={!tour.step} onClick={() => visit(tour.step - 1, tour.playing)}><ChevronLeft /></button>
            <button className="ar-playback" aria-label={tour.done ? 'Turu tekrarla' : tour.playing ? 'Turu duraklat' : 'Tura devam et'} onClick={() => tour.done ? visit(0) : setTour({ ...tour, playing: !tour.playing })}>{tour.done ? <RotateCcw /> : tour.playing ? <Pause /> : <Play />}</button>
            <div>{systems.map((s, i) => <button key={s.id} title={s.title} aria-label={s.title + ' durağı'} aria-pressed={i === tour.step} onClick={() => visit(i, tour.playing)} />)}</div>
            <span>{tour.step + 1} / {systems.length}</span>
            {tour.done ? <button aria-label="Hedef testine geç" title="Hedefi bul" onClick={() => play()}><Target /></button> :
              <button aria-label="Sonraki durak" disabled={tour.step === systems.length - 1} onClick={() => visit(tour.step + 1, tour.playing)}><ChevronRight /></button>}
            {tour.playing && !permission && <i key={tour.step} className="ar-timer" />}
          </div> : split ? <div className="ar-glass ar-compare">
            {sideButton('left', left)}<button aria-label="Katmanları değiştir" title="Katmanları değiştir" onClick={() => { setLeft(right); setRight(left); setSide(side === 'left' ? 'right' : 'left'); setDivide(100 - divide) }}><ArrowLeftRight /></button>{sideButton('right', right)}
          </div> : <div className="ar-glass ar-radius">
            <button aria-label="Merceği küçült" disabled={size === 50} onClick={() => setSize(Math.max(50, size - 15))}><CircleMinus /></button>
            <input type="range" min={50} max={175} value={size} aria-label="Mercek boyutu" onChange={e => setSize(e.target.valueAsNumber)} />
            <button aria-label="Merceği büyüt" disabled={size === 175} onClick={() => setSize(Math.min(175, size + 15))}><CirclePlus /></button>
            <button aria-label="Katmana odaklan" title="Katmana odaklan" onClick={() => { focus(active.structures[0]); setSize(100) }}><LocateFixed /></button>
          </div>}
        </div>}
      </div>
      <aside className="ar-panel scroll-area" ref={info}>
        <div className="ar-picker" role="group" aria-label="Görüntü modu">
          {modeButton(false)}{modeButton(true)}
          <button aria-pressed={!!game} disabled={!ready && !game} onClick={() => { if (!game) play() }}><Target />Hedefi bul</button>
        </div>
        {game && question ? <section className="ar-quiz" aria-label="Hedefi bul">
          <div className="ar-count"><b>{done ? 'Tur tamamlandı' : `Soru ${game.checks.length + Number(!answer)} / ${game.deck.length}`}</b><span>{score} doğru</span></div>
          <div className="ar-progress" aria-hidden="true">{game.deck.map((s,i) => <i key={s.id} className={i < game.checks.length ? game.checks[i] ? 'hit' : 'miss' : question === s ? 'current' : ''} />)}</div>
          <div className="ar-name"><img src={question.art || `/parts/${question.id}.webp`} alt="" />
            <div><h3>{question.name}</h3><em lang="la">{question.latin}</em></div>
            {answer && <SaveButton saved={saved.includes(question.id)} save={() => save(question.id)} />}
          </div>
          <p>{answer ? simple ? question.summary : question.detail : hands && live ? 'İşaret parmağını hedefin üzerinde tut. Halka dolduğunda yanıtın alınır.' : 'Yapının bulunduğu yere dokun. Çift organlarda iki taraf da kabul edilir.'}</p>
          {!answer && <details key={question.id}><summary>İpucu</summary>{question.location}</details>}
          {done && score < game.deck.length && <button className="ar-open" onClick={() => play(true)}><RotateCcw />Yanlışları tekrarla ({game.deck.length - score})</button>}
          {answer && <button className="ar-open" onClick={() => open(question, answer.hit)}>3D Atlas’ta göster <ArrowUpRight /></button>}
        </section> : <>
        <h2><Layers />{!split ? 'Mercek katmanı' : side === 'left' ? 'Sol katman' : 'Sağ katman'}</h2>
        <div className="ar-layers" role="group" aria-label={split ? side === 'left' ? 'Sol katman' : 'Sağ katman' : 'Mercek katmanı'}>
          {systems.map(s => <button key={s.id} aria-label={s.title} title={s.title} aria-pressed={s === active} onClick={() => changeLayer(s)}>
            <img src={s.icon} draggable={false} alt="" />{name(s)}
          </button>)}
        </div>
        <div className="ar-result" aria-live="polite" aria-atomic="true">
          {part ? <>
            <div className="ar-name"><img src={part.art || `/parts/${part.id}.webp`} alt="" /><div><h3>{part.name}</h3><em lang="la">{part.latin}</em></div>
              <SaveButton saved={saved.includes(part.id)} save={() => save(part.id)} /></div>
            <DepthSelect part={part} layers={hits.flatMap(m => parts.get(m.id) ?? [])} choose={p => { setHands(false); setPart(p) }} />
            <p>{simple ? part.summary : part.detail}</p>
            {tour && <p className="ar-tip">{part.note}</p>}
            <button className="ar-open" onClick={() => open(part, hit)}>3D Atlas’ta göster <ArrowUpRight /></button>
          </> : <div className="ar-empty"><ScanEye /><p>Bu noktada seçili katmana ait bir yapı yok. Başka bir bölgeye dokun veya katmanı değiştir.</p>
            <button className="ar-open" onClick={() => focus(active.structures[0])}>{active.structures[0].name} konumuna dön</button></div>}
        </div>
        </>}
        <small><Info />Temsilî eğitim modelidir. Görüntü cihazında işlenir, kaydedilmez. Tanı amaçlı kullanılmaz.</small>
      </aside>
      {!!notice && <div className="notice" role="status">{notice}</div>}
    </div>
    {permission && <CameraDialog camera={{ ...local, open: () => local.open(true) }} enter={() => setPermission(false)} close={cancelCamera} atlas={() => open(part ?? initial)} />}
  </dialog>
}
