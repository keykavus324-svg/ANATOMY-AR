import { useEffect, useRef, useState, type PointerEvent as ReactPointer, type CSSProperties } from 'react'
import {
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Focus,
  Hand,
  Layers,
  LockKeyhole,
  MapPinCheckInside,
  Maximize,
  Minimize,
  Minus,
  Pause,
  Play,
  Plus,
  Rotate3D,
  RotateCcw,
  ScanEye,
  ScanLine,
  SwitchCamera,
  Target,
  VideoOff,
} from 'lucide-react'
import { bodyAlpha, project, type Frame, type Meta } from '../lib/geometry'
import { probeDrawing, type Hit } from '../lib/picking'
import type { Prefs, Structure, System } from '../lib/atlas'
import { Model, type View } from './Model'
import { useCameraFrame, useSize } from '../lib/media'
import { CameraFeed, type Camera, type Tracking } from './Camera'
import { useAccess } from '../lib/access'
import { AtlasControls } from './StudyAccess'

interface Props {
  prefs: Prefs
  systems: System[]
  visible: string[]
  active: Structure
  contact?: Hit
  showAll: () => void
  select: (p: Structure, contacts?: Hit[]) => void
  openDrawer: () => void
  practice: () => void
  openLens: () => void
  lensOpen: boolean
  reframe: number
  expanded: boolean
  onExpand: () => void
  camera: Camera
  leaveCamera: () => void
  notify: (m: string) => void
}
type Vec = { x: number; y: number }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const degree = Math.PI / 180
const base = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0, fit: false, center: '', anchor: undefined as Hit['at'] }
function openingView(part: Structure, meta?: Meta | null) {
  if (part.position <= 7) return { ...base, fit: part.lower }
  const extent = (meta?.details[part.id]?.[0] ?? meta?.bounds[part.id])?.[3] || 0.1
  return { ...base, center: part.id, zoom: clamp(0.06 / extent, 2, 6) }
}
const artMetrics = { width: 0.358, height: 0.55, cx: 0.5 }
export function Stage(p: Props) {
  const { element, width: w, height: h } = useSize<HTMLDivElement>()
  const { camera, visible, active, prefs, expanded } = p
  const { update } = useAccess()
  const lite = prefs.lite && !camera.mode
  const view = useRef<View | null>(null)
  const illustration = useRef<HTMLImageElement>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [box, setBox] = useState(() => camera.mode || lite ? base : openingView(active))
  const sourceKey = camera.stream ?? camera.mode ?? `${p.reframe}:${lite}`
  const [previousSource, setPreviousSource] = useState(sourceKey)
  const layerView = `${p.reframe}:${visible.join(',')}`
  const [focusView, setFocusView] = useState<string | null>(null)
  const focused = focusView === layerView
  if (focusView && !focused) setFocusView(null)
  const toggleFocus = () => {
    if (lite && !canDraw) { setArtError(false); p.showAll(); return }
    if (lite) setBox(base)
    setFocusView(focused ? null : layerView)
  }
  const [pan, setPan] = useState(false)
  const [menu, setMenu] = useState(false)
  const [retry, setRetry] = useState(0)
  const [frozen, setFrozen] = useState(false)
  const [tracking, setTracking] = useState<Tracking | null>(null)
  const [status, setStatus] = useState<string | null>('')
  const [dragging, setDragging] = useState(false)
  const points = useRef(new Map<number, Vec>())
  const moved = useRef(0)
  const [artError, setArtError] = useState(false)
  const [missing, setMissing] = useState('')
  const cam = !!camera.mode
  const waiting = cam && !tracking
  const system = p.systems.find((s) => s.id === active.system_id)!
  const siblings = system.structures
  const index = siblings.findIndex((part) => part.id === active.id)
  const canDraw = visible.length === p.systems.length && !artError && (!!active.pin || !!p.contact?.front)
  const browsing = (focused || (lite && !canDraw)) && !waiting && siblings.length > 1
  function switchMode() {
    if (cam) p.leaveCamera()
    update({ lite: !lite })
    p.notify(lite ? '3D atlas açık · Döndürmek için sürükle' : 'Hafif atlas açık · Kamerasız, 2D görünüm')
  }
  function reset(fit = false) {
    setBox({ ...base, fit })
    setPan(false)
    setMenu(false)
    setFocusView(null)
  }
  if (sourceKey !== previousSource) {
    setPreviousSource(sourceKey)
    setStatus('')
    setDragging(false)
    setFrozen(false)
    setTracking(null)
    reset(!cam && !lite && active.lower)
    if (!cam && !lite && active.position > 7) setBox({ ...openingView(active, meta), anchor: p.contact?.at })
  }
  useEffect(() => {
    points.current.clear()
  }, [sourceKey])
  const adjustZoom = (mul: number, x = 0, y = 0) =>
    setBox((b) => {
      const zoom = clamp(b.zoom * mul, 0.38, 9),
        k = zoom / b.zoom
      return { ...b, x: x + (b.x - x) * k, y: y + (b.y - y) * k, zoom }
    })
  useEffect(() => {
    const target = element.current
    if (!target) return
    function wheel(e: WheelEvent) {
      if (cam) return
      if ((e.target as Element).closest('button, .view-options')) return
      e.preventDefault()
      const rect = target!.getBoundingClientRect()
      adjustZoom(
        Math.exp(clamp(-e.deltaY * 0.0015, -0.25, 0.25)),
        e.clientX - rect.left - rect.width / 2,
        e.clientY - rect.top - rect.height / 2,
      )
    }
    target.addEventListener('wheel', wheel, { passive: false })
    return () => target.removeEventListener('wheel', wheel)
  }, [element, cam])
  const full = box.fit && !cam
  const parts = p.systems.flatMap((s) => s.structures)
  const unit = full ? Math.min(h - (w < 610 ? 114 : 140), w * 2.1) : Math.min(h * 2.08, w * 2.51)
  let crown = full ? (w < 610 ? 37 : 42) : Math.max(h * 0.037, w < 610 ? 54 : 0, (h - unit * 0.495) * 0.43)
  if (!cam && !full && meta && visible.length === 1) {
    const ys = parts
      .filter((t) => visible.includes(t.system_id))
      .map((t) => meta.pins[t.id]?.[1])
      .filter(Number.isFinite)
    if (ys.length && Math.max(...ys) < 0.055) {
      const midpoint = (Math.min(...ys) + Math.max(...ys)) / 2
      crown = Math.min(crown, h * 0.455 - (meta.top - midpoint) * unit)
    }
  }
  const scale = unit * box.zoom
  const yBase = h / 2 + (crown - h / 2) * box.zoom + box.y
  const atlasFrame: Frame = {
    x: w / 2 + box.x,
    y: yBase + scale * (meta?.top ?? 0.17),
    sx: scale,
    sy: scale,
    yaw: box.yaw * degree,
    pitch: box.pitch * degree,
    roll: 0,
  }
  if (!cam && box.center && meta?.pins[box.center]) {
    // A search result can be a tiny, deeply buried bone. Keep rotations about
    // that piece instead of the body's origin, without moving the model on taps.
    const origin = project(box.anchor ?? meta.pins[box.center], atlasFrame)
    atlasFrame.x += w / 2 + box.x - origin.x
    atlasFrame.y += h / 2 + box.y - origin.y
  }
  const frame = useCameraFrame(camera, tracking, meta, w, h)?.frame ?? atlasFrame
  const yaw = ((box.yaw % 360) + 360) % 360
  const angleName = box.pitch
    ? 'Serbest Görünüm'
    : yaw === 0
      ? 'Ön Görünüm'
      : yaw === 90
        ? 'Sağ Görünüm'
        : yaw === 180
          ? 'Arka Görünüm'
          : yaw === 270
            ? 'Sol Görünüm'
            : 'Serbest Görünüm'
  const atlasFront = canDraw && !focused && !cam &&
    (lite || (!full && yaw === 0 && box.pitch === 0 && !box.center && !p.contact?.at))
  const singleArt = lite && !atlasFront
  const aw = artMetrics.width * scale,
    ah = artMetrics.height * scale,
    artX = frame.x - aw * artMetrics.cx
  function point(part: Structure) {
    const hit = part.id === active.id ? p.contact : undefined
    const front = hit?.front ?? part.pin
    if (atlasFront) return front ? { x: artX + aw * front.x, y: yBase + ah * front.y } : null
    const half = hit?.side && meta?.focus[part.id]?.[hit.side === 'Sol' ? 1 : 0]
    const xyz = hit?.at ?? half ?? meta?.pins[part.id]
    if (!xyz) return null
    const pos = project(xyz, frame)
    if (frame.mask && !bodyAlpha(frame.mask, pos.x - w / 2, pos.y - h / 2)) return null
    return pos
  }
  function step(direction: -1 | 1) {
    const next = siblings[(index + direction + siblings.length) % siblings.length]
    if (lite) { setBox(base); p.select(next, [{ id: next.id }]); return }
    // Keep the camera registration intact. In the atlas, reveal off-screen targets only.
    if (!cam) {
      const at = point(next)
      if (next.position > 7 || box.center) {
        setBox({ ...openingView(next, meta), yaw: box.yaw, pitch: box.pitch })
      } else if (active.lower !== next.lower) {
        setBox({ ...base, fit: next.lower, yaw: box.yaw, pitch: box.pitch })
      } else if (at) {
        const x = clamp(at.x, w * 0.14, w * 0.86)
        const y = clamp(at.y, Math.min(85, h * 0.22), Math.max(h * 0.48, h - 168))
        setBox((b) => ({ ...b, x: b.x + x - at.x, y: b.y + y - at.y }))
      }
    }
    p.select(next)
  }
  useEffect(() => {
    function handle(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement ||
        document.querySelector('[role="dialog"],dialog[open]') ||
        e.metaKey ||
        e.ctrlKey
      )
        return
      if (e.key === 'Escape') setMenu(false)
      if (e.key.toLowerCase() === 'o' && !e.repeat && !e.altKey) toggleFocus()
      if (e.key.toLowerCase() === 'f' && !e.repeat && !e.altKey) p.onExpand()
      if ((browsing || lite) && !menu && !e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault()
        if (!e.repeat) step(e.key === 'ArrowUp' ? -1 : 1)
      }
      if (cam) return
      if (e.key === '+' || e.key === '=') adjustZoom(1.16)
      if (e.key === '-') adjustZoom(1 / 1.16)
      if (e.key.toLowerCase() === 'r') reset()
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        if (lite) { step(e.key === 'ArrowLeft' ? -1 : 1); return }
        setBox((b) => ({ ...b, yaw: b.yaw + (e.key === 'ArrowLeft' ? -15 : 15) }))
      }
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  })
  function chooseAt(x: number, y: number, touch: boolean) {
    if (waiting || (frame.mask && !bodyAlpha(frame.mask, x - w / 2, y - h / 2))) return
    if (singleArt) { p.select(active, [{ id: active.id }]); return }
    const local = { x: (x - artX) / aw, y: (y - yBase) / ah }
    const hits: Hit[] = atlasFront ? probeDrawing(local.x, local.y, illustration.current) : view.current?.pick(x, y, touch ? 9 : 4) ?? []
    // Include the enclosing group last, never instead of its individual bones,
    // muscles or lobes. The card lets the reader switch depth at the same point.
    const matches = hits.filter(hit => parts.some(t => t.id === hit.id))
    for (const hit of hits) {
      const id = meta?.families[hit.id]
      if (id && !matches.some(t => t.id === id)) matches.push({ id, at: hit.at, front: hit.front })
    }
    const first = parts.find(t => t.id === matches[0]?.id)
    if (first) p.select(first, matches)
  }
  function down(e: ReactPointer<HTMLDivElement>) {
    setMenu(false)
    if (waiting || (e.target as Element).closest('button')) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (!points.current.size) moved.current = 0
    else moved.current = Infinity
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (!cam) setDragging(true)
  }
  function move(e: ReactPointer<HTMLDivElement>) {
    const last = points.current.get(e.pointerId)
    if (!last) return
    const dx = e.clientX - last.x,
      dy = e.clientY - last.y
    if (cam) {
      // A tap can inspect a structure; no gesture can reposition it.
      moved.current = Math.max(moved.current, Math.hypot(dx, dy))
      return
    }
    moved.current += Math.hypot(dx, dy)
    if (points.current.size > 1) {
      const other = Array.from(points.current.entries()).find(([id]) => id !== e.pointerId)?.[1]
      if (other) {
        const rect = e.currentTarget.getBoundingClientRect()
        adjustZoom(
          Math.hypot(other.x - e.clientX, other.y - e.clientY) /
            Math.max(1, Math.hypot(other.x - last.x, other.y - last.y)),
          (other.x + last.x - rect.width) / 2 - rect.left,
          (other.y + last.y - rect.height) / 2 - rect.top,
        )
      }
    } else if (moved.current >= (e.pointerType === 'touch' ? 10 : 5)) {
      if (lite || pan || e.shiftKey || e.buttons === 2)
        setBox((b) => ({ ...b, x: clamp(b.x + dx, -scale, scale), y: clamp(b.y + dy, -scale, scale) }))
      else
        setBox((b) => ({ ...b, yaw: (b.yaw + dx * 0.44) % 360, pitch: clamp(b.pitch + dy * 0.22, -65, 65) }))
    }
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
  }
  function up(e: ReactPointer<HTMLDivElement>) {
    if (!points.current.has(e.pointerId)) return
    points.current.delete(e.pointerId)
    if (!points.current.size) {
      setDragging(false)
      const rect = e.currentTarget.getBoundingClientRect()
      const touch = e.pointerType === 'touch'
      if (moved.current < (touch ? 10 : 5) && e.type === 'pointerup') chooseAt(e.clientX - rect.left, e.clientY - rect.top, touch)
    }
  }
  function orient(deg: number) {
    setBox((b) => ({ ...b, yaw: deg, pitch: 0 }))
    setMenu(false)
  }
  const showPins = prefs.labels && !waiting && !singleArt && w > 100 && !dragging
  const term = prefs.labelLang === 'la' ? 'latin' : 'name'
  const translation = term === 'latin' ? 'name' : 'latin'
  const rear = Math.cos(frame.yaw) < -0.5
  const candidates = parts.filter(t => {
    if (!visible.includes(t.system_id)) return false
    if (t.id === active.id) return true
    if (visible.length > 1) return t.pin && !t.pin.secondary
    // Show landmarks on the visible surface instead of labelling the back as the chest.
    if (t.system_id === 'muscular' && rear)
      return /^(trapezius|deltoid|latissimus|triceps|gluteus_maximus|biceps_femoris|gastrocnemius)$/.test(t.id)
    if (t.system_id === 'skeleton' && rear && (t.id === 'clavicle' || t.id === 'scapula')) return t.id === 'scapula'
    if (full && t.system_id === 'skeleton' && (t.id === 'tibia' || t.id === 'patella' || t.id === 'calcaneus')) return true
    return t.position <= 7
  })
  const pins = showPins
    ? placePins(
        focused ? [active] : candidates,
        term,
        point,
        w,
        h,
        active.id,
        atlasFront || (visible.length > 1 && (cam || yaw === 0)),
        box.zoom,
        cam,
        frame.sx < 0,
        full,
        prefs.large,
      )
    : []
  const lensButton = <button className="ar-launch" aria-label="AR Mercek" aria-haspopup="dialog"
    title="AR Mercek · Vücut üzerinde katmanları incele" onClick={() => { setMenu(false); p.openLens() }}>
    <ScanEye /><span>AR Mercek</span>
  </button>
  return (
    <div className="stage" ref={element}>
      {cam && (
        <CameraFeed
          key={retry}
          camera={camera}
          framing={frame.mask}
          track={setTracking}
          status={setStatus}
          frozen={frozen || p.lensOpen}
        />
      )}
      <div
        className={'drag-surface' + (dragging ? ' dragging' : '') + (pan ? ' panning' : '')}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div
          className="model-wrap"
          style={{ '--alpha': (prefs.opacity / 100) * (cam ? 0.84 : 1) } as CSSProperties}
        >
          {atlasFront && (
            <img
              ref={illustration}
              className={'atlas-front' + (yBase + ah < h + 2 ? ' tapered' : '')}
              style={{ left: artX, top: yBase, width: aw, height: ah }}
              src="/images/atlas.webp"
              alt="İnsan vücudu, ön anatomik kesit"
              draggable={false}
              onError={() => { setArtError(true); p.notify(lite ? 'Ön kesit yüklenemedi. Yapı kartıyla devam edebilirsin.' : 'Ön kesit yüklenemedi. 3D görünüm deneniyor.') }}
            />
          )}
          {singleArt && (missing === active.id ? <div className="sa-nopic" role="status">Görsel açılamadı. Yapının açıklamasını bilgi kartından okuyabilirsin.
            <button onClick={() => setMissing('')}>Görseli yeniden yükle</button></div> :
            <img key={active.id} className="sa-art" style={{ width: w * .79 * box.zoom, height: Math.max(66, h - 240) * box.zoom, left: w / 2 + box.x, top: h * .45 + box.y }}
              src={active.art || `/parts/${active.id}.webp`} alt={active.name} onError={() => setMissing(active.id)} draggable={false} />)}
          {!lite && <Model
            view={view}
            ready={setMeta}
            fallback={switchMode}
            shown={!atlasFront && !waiting}
            state={{ width: w, height: h, visible, frame, selected: active.id, camera: cam, focused, frozen,
              side: p.contact?.side, marked: !!p.contact || active.position > 7 }}
          />}
        </div>
      </div>
      {pins.length > 0 && (
        <div className="callouts">
          <svg width={w} height={h} aria-hidden="true">
            {pins.map((a) => {
              const hot = a.part.id === active.id
              const bend =
                a.x +
                Math.sign(a.end - a.x) * Math.min(Math.abs(a.end - a.x) * 0.47, Math.abs(a.y - a.ty) * 1.08)
              return (
                <g key={a.part.id} className={hot ? 'active-leader' : ''}>
                  <path className="under-line" d={`M${a.x},${a.y} L${bend},${a.ty} H${a.end}`} />
                  <path d={`M${a.x},${a.y} L${bend},${a.ty} H${a.end}`} />
                  {hot && <circle className="halo" cx={a.x} cy={a.y} r="12" />}
                  <circle className="target" cx={a.x} cy={a.y} r={hot ? 6 : 4.25} />
                </g>
              )
            })}
          </svg>
          {pins.map((a) => (
            <button
              key={a.part.id}
              className={'pin' + (a.part.id === active.id ? ' active' : '')}
              lang={prefs.labelLang}
              title={a.part[translation]}
              onClick={() => p.select(a.part, [a.part.id === active.id && p.contact ? p.contact : { id: a.part.id }])}
              style={{ left: a.end, top: a.ty, transform: `translate(${a.side < 0 ? '-100%' : '0'},-50%)` }}
            >
              {a.part[term]}
            </button>
          ))}
        </div>
      )}
      {!expanded && (
        <button className="floating mobile-layers" title="Sistemler" aria-label="Sistemler" onClick={p.openDrawer}>
          <Layers size={17} />
          Sistemler
        </button>
      )}
      {!cam && !lite && lensButton}
      {!cam && <button className="floating locate-launch" aria-label="Yerini bul" aria-haspopup="dialog"
        title="Yerini bul · Vücut ve organlarda konum testi" onClick={() => { setMenu(false); p.practice() }}>
        <MapPinCheckInside size={18} /><span>Yerini bul</span>
      </button>}
      {!cam && <AtlasControls toggle={switchMode} />}
      {lite ? null : !cam ? (
        <div className="view-menu">
          <button className="floating view-btn" aria-label={angleName} title={angleName} aria-expanded={menu} onClick={() => setMenu(!menu)}>
            <Box />
            <span>{angleName}</span>
            <ChevronDown className={menu ? 'rotate-180' : ''} />
          </button>
          {menu && (
            <div className="view-options">
              <button onClick={() => orient(0)}>Ön görünüm{yaw === 0 && <Check />}</button>
              <button onClick={() => orient(90)}>Sağ görünüm{yaw === 90 && <Check />}</button>
              <button onClick={() => orient(180)}>Arka görünüm{yaw === 180 && <Check />}</button>
              <button onClick={() => orient(270)}>Sol görünüm{yaw === 270 && <Check />}</button>
              <button onClick={() => reset(!full)}>
                {full ? 'Üst gövde' : 'Tüm vücut'}
                <Focus />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="tracking-bar">
          <div className="tracking-label" role="status">
            <i className={waiting || frozen ? 'waiting' : ''} />
            {frozen ? 'Görüntü sabit' : status ?? 'Takip durdu'}
          </div>
          {camera.mode === 'live' && (!waiting || frozen) && (
            <button
              className="floating freeze-frame"
              aria-label={frozen ? 'Canlıya dön' : 'Görüntüyü dondur'}
              disabled={camera.loading}
              onClick={() => setFrozen((v) => !v)}
            >
              {frozen ? <Play size={16} /> : <Pause size={16} />}
              {frozen ? 'Canlıya dön' : 'Dondur'}
            </button>
          )}
          {camera.mode === 'live' && camera.canFlip && !frozen && (
            <button
              className="floating icon-btn"
              title="Kamerayı değiştir"
              aria-label="Kamerayı değiştir"
              disabled={camera.loading}
              onClick={async () => {
                const ok = await camera.open(!camera.front)
                if (!ok) p.notify('Kamera değiştirilemedi.')
              }}
            >
              <SwitchCamera />
            </button>
          )}
          {expanded && (
            <button
              className="floating icon-btn"
              title="Kamerayı kapat"
              aria-label="Kamerayı kapat"
              onClick={p.leaveCamera}
            >
              <VideoOff />
            </button>
          )}
        </div>
      )}
      {waiting && camera.mode === 'live' && (
        <div className="track-guide">
          <ScanLine size={48} />
          {status === null ? (
            <>
              <p>Vücut takibi başlatılamadı.</p>
              <button onClick={() => setRetry((n) => n + 1)}>Yeniden dene</button>
            </>
          ) : (
            <p>Kameraya dönün. Başınız, omuzlarınız ve kalçanız kadrajda olsun.</p>
          )}
          <button onClick={p.leaveCamera}>Atlasla devam et</button>
        </div>
      )}
      <div className="tool-dock" role="toolbar" aria-label="Model araçları">
        {cam ? (
          !waiting && (
            <span className="body-lock">
              <LockKeyhole size={16} /> Vücuda sabit
            </span>
          )
        ) : !lite && (
          <>
            <Tool text="Döndür" active={!pan} onClick={() => setPan(false)}>
              <Rotate3D />
            </Tool>
            <Tool text="Taşı" active={pan} onClick={() => setPan(true)}>
              <Hand />
            </Tool>
          </>
        )}
        {cam && !waiting && lensButton}
        <Tool
          text={lite && !canDraw ? 'Ön kesite dön (O)' : focused ? 'Odağı kapat (O)' : 'Seçili yapıya odaklan (O)'}
          caption={lite && !canDraw ? 'Ön kesit' : 'Odak'}
          active={focused}
          onClick={toggleFocus}
        >
          <Target />
        </Tool>
        <i />
        {!cam && (
          <>
            <Tool text="Uzaklaştır" onClick={() => adjustZoom(1 / 1.15)}>
              <Minus />
            </Tool>
            <button
              className="zoom-level"
              aria-label="Yakınlaştırmayı sıfırla"
              title="Yakınlaştırmayı sıfırla"
              onClick={() => setBox((b) => ({ ...b, zoom: 1, x: 0, y: 0 }))}
            >
              %{Math.round(box.zoom * 100)}
            </button>
            <Tool text="Yakınlaştır" onClick={() => adjustZoom(1.15)}>
              <Plus />
            </Tool>
            <i />
            {!lite && <Tool text={full ? 'Üst gövde' : 'Tüm vücut'} active={full} onClick={() => reset(!full)}>
              <Focus />
            </Tool>}
            <Tool text="Görünümü sıfırla" onClick={() => reset()}>
              <RotateCcw />
            </Tool>
          </>
        )}
        <Tool text={expanded ? 'Tam ekrandan çık' : 'Tam ekran'} onClick={p.onExpand}>
          {expanded ? <Minimize /> : <Maximize />}
        </Tool>
        {browsing && (
          <div className="focus-nav" role="group" aria-label={system.title + ' içinde gezin'}>
            <button className="icon-btn" aria-label="Önceki yapı" aria-keyshortcuts="ArrowUp"
              title="Önceki yapı (↑)" onClick={() => step(-1)}>
              <ChevronLeft size={19} />
            </button>
            <div className="flex min-w-0 items-center gap-2" aria-live="polite" aria-atomic="true">
              <span className="truncate" lang={prefs.labelLang} title={active[translation]}>{active[term]}</span>
              <span className="shrink-0 text-xs tabular-nums text-teal-700">{index + 1} / {siblings.length}</span>
            </div>
            <button className="icon-btn" aria-label="Sonraki yapı" aria-keyshortcuts="ArrowDown"
              title="Sonraki yapı (↓)" onClick={() => step(1)}>
              <ChevronRight size={19} />
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function Tool({
  text,
  caption,
  onClick,
  active,
  children,
}: {
  text: string
  caption?: string
  onClick: () => void
  active?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      className={'tool' + (caption ? ' with-caption' : '') + (active ? ' chosen' : '')}
      data-label={text}
      aria-label={text}
      aria-pressed={active}
      onClick={onClick}
    >
      {children}
      {caption && <span>{caption}</span>}
    </button>
  )
}
interface Label extends Vec {
  part: Structure
  side: number
  ty: number
  end: number
}
function placePins(
  parts: Structure[],
  term: 'name' | 'latin',
  point: (p: Structure) => Vec | null,
  w: number,
  h: number,
  current: string,
  front: boolean,
  zoom: number,
  cam: boolean,
  mirrored: boolean,
  full: boolean,
  large: boolean,
) {
  const labels: Label[] = [],
    small = w < 555
  const minY = small ? (cam ? 117 : 79) : 96,
    maxY = h - (small ? 77 : 104),
    gap = large ? (small ? 46 : 54) : small ? 35 : 48
  const capacity = 1 + Math.floor((maxY - minY) / gap)
  const sorted = [...parts].sort((a, b) => Number(b.id === current) - Number(a.id === current))
  for (const part of sorted) {
    const pos = point(part)
    if (!pos || pos.x < 0 || pos.x > w || pos.y < 2 || pos.y > h - 14) continue
    const { x, y } = pos
    const side =
      front && part.pin
        ? part.pin.side * (mirrored ? -1 : 1)
        : Math.abs(x - w * 0.5) > w * 0.035
          ? Math.sign(x - w * 0.5)
          : labels.filter((l) => l.side < 0).length <= labels.filter((l) => l.side > 0).length
            ? -1
            : 1
    const estimated = large ? 9 * part[term].length + 34 : (small ? 6.2 : 7.9) * part[term].length + (small ? 18 : 30)
    const high = y < h * 0.35
    const inset = high ? w * 0.218 : Math.min(w * 0.19, w * 0.49 - h * 0.33 * Math.min(zoom, 1.06))
    const edge = Math.min(w * 0.46, Math.max(estimated + (small ? 11 : Math.min(32, w * 0.038)), inset))
    const end = side < 0 ? edge : w - edge
    const ty = clamp(
      y + (full ? 0.36 : 1) * (front ? (part.pin?.dy ?? 0) * h : side * -0.035 * h),
      minY,
      maxY,
    )
    if (cam && part.id !== current && small && labels.length >= 4) continue
    if (labels.filter((l) => l.side === side).length >= capacity) continue
    labels.push({ part, x, y, side, ty, end })
  }
  // Preserve the vertical anatomical order, including in a narrow full-body
  // view where several projection points can be only a few pixels apart.
  for (const s of [-1, 1]) {
    const column = labels.filter((l) => l.side === s).sort((a, b) => a.y - b.y)
    let next = minY
    for (const l of column) {
      l.ty = Math.max(l.ty, next)
      next = l.ty + gap
    }
    next = maxY
    for (const l of column.reverse()) {
      l.ty = Math.min(l.ty, next)
      next = l.ty - gap
    }
  }
  return labels
}
