import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as Pointer,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  DraftingCompass,
  Eye,
  EyeOff,
  Focus,
  Hand,
  Info,
  Layers,
  LoaderCircle,
  Maximize,
  Minimize,
  Minus,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  Redo2,
  Rotate3D,
  RotateCcw,
  Ruler,
  ScanLine,
  ScanSearch,
  Scissors,
  Search,
  Tags,
  Target,
  Trash2,
  Undo2,
  X,
} from 'lucide-react'
import type { Structure, System } from '../lib/atlas'
import { lookup, stepResult } from '../lib/lookup'
import type { Meta, V3 } from '../lib/geometry'
import { useSize } from '../lib/media'
import {
  add,
  at,
  basis,
  dot,
  facing,
  flip,
  limit,
  onScreen,
  orbit,
  range,
  slice,
  times,
  unit,
  type Basis,
  type Bounds,
  type Picture,
  type Plane,
  type Scene,
  type SectionMesh,
} from '../lib/sections'
import './section-lab.css'
import { SectionLens, TissueNote } from './SectionLens'
import { SectionPractice } from './SectionPractice'

type Props = { systems: System[]; part: Structure; side?: 'Sağ' | 'Sol'; isolated: boolean; close: () => void }
type Source = { meta: Meta; meshes: SectionMesh[]; boxes: Record<string, Bounds>; singles: Record<string, Bounds>; side: 'Sağ' | 'Sol' }
type Metric = 'distance' | 'angle'
type Mark = { kind: Metric; points: V3[] }
type Mode = 'rotate' | 'hand' | 'cut' | 'lens' | 'scan' | Metric
type Axis = Plane['axis']
type Plan = { id: string; only: boolean; cuts: Plane[]; hidden: string[]; thick: number }
type View = { frame: Basis; x: number; y: number; zoom: number }
type Position = { x: number; y: number }
type Snapshot = { plan: Plan; view: View; flat: boolean; whole: boolean; marks: Mark[]; tool: Mode; scanBody: boolean; backward: boolean }
type Display = { scene: Scene; image: Picture }
const axisTitle = { axial: 'Aksiyel', coronal: 'Koronal', sagittal: 'Sagittal', free: 'Eğik' }
const axisNames = {
  axial: 'Transvers · üst ve alt',
  coronal: 'Frontal · ön ve arka',
  sagittal: 'Sagittal · sağ ve sol',
  free: 'Oblik · çizdiğiniz düzlem',
}
const sliderDirection = { axial: 'Alt → Üst', coronal: 'Arka → Ön', sagittal: 'Sağ → Sol', free: 'Eğik düzlem' }
function direction(p: Plane) {
  if (p.axis === 'axial') return p.n[1] > 0 ? 'Üstten' : 'Alttan'
  if (p.axis === 'coronal') return p.n[2] > 0 ? 'Önden' : 'Arkadan'
  if (p.axis === 'sagittal') return p.n[0] > 0 ? 'Soldan' : 'Sağdan'
  return 'Eğik'
}
const picture = (p: Structure) => p.art || '/parts/' + p.id + '.webp'
const dotXY = (a: Position, b: Position) => Math.hypot(b.x - a.x, b.y - a.y)
const camera = (n: V3): View => ({ frame: facing(n), zoom: 1, x: 0, y: 0 })

// Some paired meshes have interleaved faces rather than two draw ranges.
// Separate only disjoint pairs; never trim a vessel crossing the midline.
function pairedFaces(points: Float32Array, indices: Uint16Array, side: Source['side']) {
  for (let i = 0; i < indices.length; i += 3) {
    const x = points[indices[i] * 3]
    if (x * points[indices[i + 1] * 3] <= 0 || x * points[indices[i + 2] * 3] <= 0) return
  }
  const left = side === 'Sol'
  const faces = indices.filter(i => (points[i * 3] > 0) === left)
  return faces.length && faces.length < indices.length ? faces : undefined
}

async function geometry(side: Source['side'] = 'Sağ'): Promise<Source> {
  const { loadModel } = await import('../lib/renderer')
  const { meta, blocks } = await loadModel()
  const boxes: Record<string, Bounds> = {}
  const singles: Record<string, Bounds> = {}
  const meshes = blocks.map(({ part, family, system, geometry: g, halves }) => {
    if (!g.boundingBox) g.computeBoundingBox()
    const { min, max } = g.boundingBox!
    boxes[part || system] = { min: min.toArray(), max: max.toArray() }
    const points = g.getAttribute('position').array as Float32Array
    const indices = g.index!.array as Uint16Array
    const range = halves?.[side === 'Sol' ? 1 : 0].drawRange
    const isolated = range ? indices.subarray(range.start, range.start + range.count)
      : meta.focus[part] ? pairedFaces(points, indices, side) : undefined
    if (isolated) {
      // Don't fit both hands into a view intended for one wrist bone.
      const box: Bounds = { min: max.toArray(), max: min.toArray() }
      for (const vertex of isolated) for (let i = 0; i < 3; i++) {
        const v = points[vertex * 3 + i]
        box.min[i] = Math.min(box.min[i], v)
        box.max[i] = Math.max(box.max[i], v)
      }
      singles[part] = box
    }
    if (family) {
      const box = boxes[family] ??= { min: min.toArray(), max: max.toArray() }
      for (let i = 0; i < 3; i++) {
        box.min[i] = Math.min(box.min[i], min.getComponent(i))
        box.max[i] = Math.max(box.max[i], max.getComponent(i))
      }
    }
    return {
      part,
      family,
      system,
      points, indices, isolated,
      normals: g.getAttribute('normal').array as Int8Array,
      colors: g.getAttribute('pigment').array as Uint8Array,
    }
  })
  return { meta, meshes, boxes, singles, side }
}
function normal(axis: Axis): V3 {
  return axis === 'sagittal' ? [1, 0, 0] : axis === 'coronal' ? [0, 0, 1] : [0, 1, 0]
}
function through(data: Source, id: string, only: boolean, axis: Axis): Plane {
  const single = only && data.singles[id]
  const box = single || data.boxes[id]
  const pin = single ? data.meta.focus[id][data.side === 'Sol' ? 1 : 0] : data.meta.pins[id]
  const c = times(add(box.min, box.max), 0.5)
  const n = normal(axis)
  const pivot: V3 = only ? [...c] : [0, c[1], 0.009]
  const dim = axis === 'sagittal' ? 0 : axis === 'axial' ? 1 : 2
  pivot[dim] = axis === 'axial' && !only ? c[dim] * 0.3 + pin[dim] * 0.7 : c[dim]
  // Start within a hemisphere, not in the fissure between the two.
  if (id === 'brain' && axis === 'sagittal') pivot[0] += (box.max[0] - box.min[0]) * (data.side === 'Sol' ? 0.09 : -0.09)
  // The midpoint can be between two discs, branches or paired organs. Verify
  // the first section on every axis, without snapping manual slider changes.
  const pieces = data.meshes.filter(m => m.part === id || m.family === id)
  function crossings(value: number) {
    let count = 0
    for (const mesh of pieces) {
      const idx = single && mesh.isolated ? mesh.isolated : mesh.indices
      for (let j = 0; j < idx.length; j += 3) {
        const below = mesh.points[idx[j] * 3 + dim] < value
        if ((mesh.points[idx[j + 1] * 3 + dim] < value) !== below ||
            (mesh.points[idx[j + 2] * 3 + dim] < value) !== below) count++
      }
    }
    return count
  }
  let score = crossings(pivot[dim])
  function tryAt(value: number) {
    const hits = crossings(value)
    if (hits > score) { pivot[dim] = value; score = hits }
  }
  if (score < (axis === 'sagittal' ? 48 : 10)) tryAt(pin[dim])
  if (score < 10) {
    const step = (box.max[dim] - box.min[dim]) / 12
    for (let k = 1; k <= 5; k++) { tryAt(c[dim] - k * step); tryAt(c[dim] + k * step) }
    // Thin branches may lie entirely between samples, very close to the pin.
    if (score < 10) { tryAt(pin[dim] - step / 8); tryAt(pin[dim] + step / 8) }
  }
  return slice(axis, n, pivot)
}
function initial(data: Source, id: string, only: boolean): Plan {
  return { id, only, cuts: [through(data, id, only, 'axial')], hidden: [], thick: 0 }
}
function subjectBounds(data: Source, plan: Plan): Bounds {
  if (!plan.only) return data.boxes.skin
  const box = data.singles[plan.id] ?? data.boxes[plan.id]
  if (plan.id !== 'heart') return box
  // The isolated heart also contains its great vessels and coronary branches.
  const vessels = data.boxes.heart_vessels
  return {
    min: box.min.map((v, i) => Math.min(v, vessels.min[i])) as V3,
    max: box.max.map((v, i) => Math.max(v, vessels.max[i])) as V3,
  }
}
function scope(data: Source, plan: Plan) {
  const p = plan.cuts[0],
    extent = range(subjectBounds(data, plan), p.n)
  const reversed = p.axis !== 'free' && p.n.some((t) => t < 0)
  const pos = (100 * (p.d - extent.lo)) / extent.length
  return { ...extent, reversed, percent: limit(reversed ? 100 - pos : pos, 0, 100) }
}
function project(
  data: Source,
  plan: Plan,
  view: View,
  flat: boolean,
  whole: boolean,
  width: number,
  height: number,
): Scene {
  const cut = plan.cuts[0]
  const frame = flat ? basis(cut.n) : view.frame
  const axial = Math.abs(cut.n[1]) > 0.7
  const atHead = cut.pivot[1] > 0.066 && axial
  const rect = subjectBounds(data, plan)
  const span = Math.max(...add(rect.max, rect.min, -1))
  const top = width < 650 ? 56 : 78,
    bottom = width < 650 ? 62 : 92
  const avail = Math.max(80, height - top - bottom)
  const extent = scope(data, plan)
  const planes = whole ? [] : [...plan.cuts]
  if (!whole && !flat && plan.thick) planes.push(flip(at(cut, cut.d - (extent.length * plan.thick) / 100)))
  // Keep isolated specimens still while advancing the plane. In 2D the
  // origin must be on the cut itself, including for off-center oblique cuts.
  let center = cut.pivot
  if (plan.only) {
    center = times(add(rect.min, rect.max), 0.5)
    if (flat) center = add(center, cut.n, cut.d - dot(center, cut.n))
  }
  const flatFit = Math.min(
    (width * 0.73) / range(rect, frame.right).length,
    (avail * 0.9) / range(rect, frame.up).length,
  )
  const fit = plan.only
    ? flat
      ? flatFit
      : Math.min(width * 0.82, avail * 0.99) / span
    : atHead
      ? Math.min(width * 0.78, avail * 0.91) / 0.139
      : axial
        ? Math.min((width * 0.91) / 0.307, avail / (flat ? 0.195 : 0.26))
        : Math.min((width * 0.86) / 0.32, avail / 0.422)
  const offset = !plan.only && axial && !flat ? -0.095 * avail : 0
  return {
    w: width,
    h: height,
    cx: width * (0.5 + view.x),
    cy: top + avail / 2 + height * view.y + offset,
    scale: fit * view.zoom,
    ...frame,
    center,
    planes,
    only: plan.only ? plan.id : '',
    hidden: plan.only ? [] : plan.hidden,
    flat,
    fine: true,
  }
}
function Button({
  label,
  children,
  active,
  action,
  disabled,
  className = '',
}: {
  label: string
  children: ReactNode
  active?: boolean
  action: () => void
  disabled?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      className={'lab-button ' + className}
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={action}
    >
      {children}
    </button>
  )
}
function PlaneIcon({ axis }: { axis: Axis }) {
  return (
    <svg
      className="plane-icon"
      viewBox="0 0 50 42"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.55"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path opacity=".48" strokeDasharray="3 2" d="M9 30l16-8 16 8M25 22V4" />
      <path d="M9 12l16-8 16 8v18l-16 8-16-8zM9 12l16 8 16-8M25 20v18" opacity=".86" />
      <path
        className="slice-sheet"
        d={
          axis === 'axial'
            ? 'M3 21l22-11 22 11-22 11Z'
            : axis === 'coronal'
              ? 'M13 3l24 12v24L13 27Z'
              : 'M37 3L13 15v24l24-12Z'
        }
      />
      <path d="M9 12l16 8 16-8M25 20v18" opacity=".6" />
    </svg>
  )
}
function Compass({ scene: s }: { scene: Scene }) {
  const v = (x: number, y: number, z: number, name: string, color: string) => {
    const dir: V3 = [x, y, z]
    const dx = dot(dir, s.right) * 26,
      dy = -dot(dir, s.up) * 26
    return (
      Math.hypot(dx, dy) > 12 && (
        <g>
          <path
            d={`M${-dx * 0.76} ${-dy * 0.76} L${dx} ${dy}`}
            stroke={color}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <circle cx={dx} cy={dy} r="8" fill={color} />
          <text x={dx} y={dy + 3.5} fill="#0b1b2b" textAnchor="middle" fontWeight="750" fontSize="10">
            {name}
          </text>
        </g>
      )
    )
  }
  return (
    <svg className="lab-compass" viewBox="-36 -36 72 72" role="img" aria-label="Yönler: L sol, S üst, A ön">
      <title>L: Sol · S: Üst · A: Ön</title>
      {v(1, 0, 0, 'L', '#ffaca2')}
      {v(0, 1, 0, 'S', '#67e0c3')}
      {v(0, 0, 1, 'A', '#81baff')}
      <circle r="3" fill="white" />
    </svg>
  )
}
function Highlight({ display, code, tissue, wrong }: { display: Display; code: number; tissue?: string; wrong?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => {
    const { ids, width: w, height: h, tissue: bands, tissueNames } = display.image
    const matches = (i: number) => ids[i] === code && (!tissue || tissueNames[bands[i]] === tissue)
    const ctx = canvas.current!.getContext('2d')!
    const image = ctx.createImageData(w, h)
    for (let i = 0; i < ids.length; i++) {
      if (!matches(i)) continue
      const edge = !matches(i - 2) || !matches(i + 2) || !matches(i - w * 2) || !matches(i + w * 2)
      image.data[i * 4] = wrong ? 255 : 73
      image.data[i * 4 + 1] = wrong ? 114 : 253
      image.data[i * 4 + 2] = wrong ? 138 : 229
      image.data[i * 4 + 3] = edge ? 248 : 31
    }
    ctx.putImageData(image, 0, 0)
  }, [display, code, tissue, wrong])
  return (
    <canvas
      className="lab-highlight"
      width={display.image.width}
      height={display.image.height}
      ref={canvas}
      aria-hidden="true"
    />
  )
}
function Sheet({ display }: { display: Display }) {
  const { width, height, corners: c } = display.image
  if (c.length !== 4 || display.scene.flat) return null
  return (
    <svg className="lab-sheet" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <g
        transform={`matrix(${c[2][0] - c[0][0]} ${c[2][1] - c[0][1]} ${c[1][0] - c[0][0]} ${c[1][1] - c[0][1]} ${c[0][0]} ${c[0][1]})`}
      >
        <rect
          x="0"
          y="0"
          width="1"
          height="1"
          stroke="#57e4d4"
          strokeWidth="1.1"
          fill="#2bb9b3"
          fillOpacity=".135"
          vectorEffect="non-scaling-stroke"
        />
        {Array.from({ length: 11 }, (_, i) => (
          <path
            key={i}
            vectorEffect="non-scaling-stroke"
            d={`M${(i + 1) / 12} 0v1 M0 ${(i + 1) / 12}h1`}
            stroke="#75e8dc"
            strokeWidth=".6"
            opacity=".22"
          />
        ))}
      </g>
    </svg>
  )
}
function Labels({
  display,
  parts,
  width,
  height,
  scanning,
  focus,
  choose,
}: {
  display: Display
  parts: Structure[]
  width: number
  height: number
  scanning: boolean
  focus: string
  choose: (id: string) => void
}) {
  const { image } = display
  const small = width < 650
  const used: number[][] = [[], []]
  const labels: ReactNode[] = []
  const lines: ReactNode[] = []
  const ordered = [...image.markers].sort(
    (a, b) => Number(b.id === focus) - Number(a.id === focus) || b.area - a.area,
  )
  for (const marker of ordered) {
    const part = parts.find((p) => p.id === marker.id)
    if (!part) continue
    const x = (marker.x * width) / image.width,
      y = (marker.y * height) / image.height
    const isRight = x >= width / 2,
      column = used[isRight ? 1 : 0]
    if (column.length >= (small ? 1 : 2) || (small && marker.id !== focus && display.scene.only)) continue
    const edge = small ? 10 : 24,
      start = limit(
        y + (y > height * 0.5 ? 1 : -1) * height * 0.115,
        small ? 70 : 123,
        height - (small ? (scanning ? 130 : 81) : 140),
      )
    let endY = start
    if (column.length && Math.abs(column[0] - endY) < 72) endY = column[0] + (endY > height / 2 ? -78 : 78)
    if (endY < 58 || endY > height - 58) continue
    column.push(endY)
    const endX = isRight ? width - edge - 34 : edge + 34
    const color = marker.id === focus ? '#54eada' : '#e2f3ff'
    lines.push(
      <g key={part.id}>
        <path
          d={`M${x} ${y} L${x + (endX - x) * 0.45} ${endY} H${endX}`}
          stroke="rgba(8,24,43,.6)"
          strokeWidth="3"
        />
        <path d={`M${x} ${y} L${x + (endX - x) * 0.45} ${endY} H${endX}`} stroke={color} strokeWidth="1.2" />
        <circle cx={x} cy={y} r="8" fill="#10243277" stroke={color} strokeOpacity=".85" />
        <circle cx={x} cy={y} r="3.5" fill={color} />
      </g>,
    )
    labels.push(
      <button
        key={part.id}
        className={'lab-callout' + (marker.id === focus ? ' hot' : '')}
        style={{ top: endY, [isRight ? 'right' : 'left']: edge }}
        onClick={() => choose(part.id)}
      >
        {part.name}
        <em lang="la">{part.latin}</em>
      </button>,
    )
  }
  return (
    <>
      <svg className="lab-leaders" width={width} height={height} fill="none" aria-hidden="true">
        {lines}
      </svg>
      {labels}
    </>
  )
}
function cutHint(a: Position, b: Position, width: number, height: number) {
  const len = dotXY(a, b) || 1,
    dx = (b.x - a.x) / len,
    dy = (b.y - a.y) / len
  const span = 2 * Math.max(width, height),
    midX = (a.x + b.x) / 2,
    midY = (a.y + b.y) / 2
  return (
    <svg className="lab-leaders" width={width} height={height} aria-hidden="true">
      <g transform={`translate(${midX} ${midY}) rotate(${(Math.atan2(dy, dx) * 180) / Math.PI})`}>
        <rect x={-span} y={-span} width={span * 2} height={span} fill="#2be1c433" />
        <path d={`M${-span} 0H${span}`} stroke="#b1fff7" strokeWidth="1.6" strokeDasharray="6 5" />
        <path d={`M${-len / 2} 0h${len}M0 -7v-21m-7 7l7-7 7 7`} fill="none" stroke="white" strokeWidth="3" />
        <circle cx={-len / 2} r="5" fill="#44daca" />
        <circle cx={len / 2} r="5" fill="white" />
      </g>
    </svg>
  )
}
// Store points in the section plane, not in display pixels. The mesh has no
// patient calibration: lengths are relative to the full model unless scaled.
const complete = (mark: Mark) => mark.points.length === (mark.kind === 'distance' ? 2 : 3)
function reading(mark: Mark, modelHeight: number, cm: number) {
  if (!complete(mark)) return ''
  const [a, b, c] = mark.points
  const ab = add(a, b, -1)
  const format = (v: number, digits = 1) => v.toLocaleString('tr-TR', { maximumFractionDigits: digits })
  if (mark.kind === 'angle') {
    const cb = add(c, b, -1)
    const cosine = dot(unit(ab), unit(cb))
    return format(Math.acos(limit(cosine, -1, 1)) * 180 / Math.PI) + '°'
  }
  const ratio = Math.hypot(...ab) / modelHeight
  return cm ? `≈ ${format(ratio * cm * 10)} mm` : `%${format(ratio * 100, 2)}`
}
function drawMarks(ctx: CanvasRenderingContext2D, scene: Scene, marks: Mark[], modelHeight: number, cm: number, px: number) {
  ctx.save()
  ctx.scale(px, px)
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.font = 'bold 13px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  for (const mark of marks) {
    const points = mark.points.map(p => {
      const [x, y] = onScreen(scene, p)
      return { x: x / px, y: y / px }
    })
    const [a, b, c] = points
    const color = mark.kind === 'angle' ? '#ffc974' : '#59f6dc'
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    if (b) ctx.lineTo(b.x, b.y)
    if (c) ctx.lineTo(c.x, c.y)
    let x = b ? (a.x + b.x) / 2 : a.x, y = b ? (a.y + b.y) / 2 - 22 : a.y
    if (c) {
      const start = Math.atan2(a.y - b.y, a.x - b.x)
      const delta = Math.atan2(c.y - b.y, c.x - b.x) - start
      const angle = Math.atan2(Math.sin(delta), Math.cos(delta))
      const radius = Math.min(29, dotXY(a, b) * 0.55, dotXY(b, c) * 0.55)
      ctx.moveTo(b.x + radius * Math.cos(start), b.y + radius * Math.sin(start))
      ctx.arc(b.x, b.y, radius, start, start + angle, angle < 0)
      x = b.x + (radius + 34) * Math.cos(start + angle / 2)
      y = b.y + (radius + 34) * Math.sin(start + angle / 2)
    } else if (b && Math.abs(b.x - a.x) < Math.abs(b.y - a.y)) {
      x += 50
      y += 22
    }
    ctx.lineWidth = 5
    ctx.strokeStyle = '#081824a6'
    ctx.stroke()
    ctx.lineWidth = 2.2
    ctx.strokeStyle = color
    ctx.stroke()
    for (const p of points) {
      ctx.beginPath()
      ctx.arc(p.x, p.y, 5.5, 0, Math.PI * 2)
      ctx.fillStyle = '#0c2637'
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(p.x, p.y, 1.7, 0, Math.PI * 2)
      ctx.fillStyle = '#fff'
      ctx.fill()
    }
    if (!complete(mark) || x < 0 || y < 0 || x > scene.w / px || y > scene.h / px) continue
    const text = reading(mark, modelHeight, cm)
    const half = ctx.measureText(text).width / 2 + 10
    x = limit(x, half + 3, scene.w / px - half - 3)
    y = limit(y, 16, scene.h / px - 16)
    ctx.beginPath()
    ctx.roundRect(x - half, y - 13, half * 2, 26, 7)
    ctx.fillStyle = '#0b2133f5'
    ctx.fill()
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.fillStyle = color
    ctx.fillText(text, x, y + 0.5)
  }
  ctx.restore()
}
function download(display: Display, part: Structure, plan: Plan, position: string, marks: Mark[], modelHeight: number, cm: number) {
  const { image, scene } = display
  const page = document.createElement('canvas'),
    layer = document.createElement('canvas')
  layer.width = image.width
  layer.height = image.height
  layer
    .getContext('2d')!
    .putImageData(new ImageData(new Uint8ClampedArray(image.rgba), image.width, image.height), 0, 0)
  const measured = scene.flat ? marks.filter(complete) : []
  drawMarks(layer.getContext('2d')!, scene, measured, modelHeight, cm, limit(scene.w / 830, 1.3, 2.4))
  const w = (page.width = Math.max(image.width, 1060)),
    h = (page.height = image.height + 144)
  const ctx = page.getContext('2d')!
  ctx.fillStyle = '#112337'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(layer, (w - layer.width) / 2, 82)
  ctx.fillStyle = '#63e1cf'
  ctx.font = 'bold 24px sans-serif'
  ctx.fillText('AnatomiAR   /   Kesit Laboratuvarı', 28, 35)
  ctx.fillStyle = '#fff'
  ctx.font = '19px sans-serif'
  const mode = scene.flat ? '2D kesit' : scene.planes.length ? '3D kesit' : 'Tam model'
  const cut = plan.cuts[0]
  const name = plan.only ? `${part.name} · ${part.latin}` : 'Vücut'
  const section = scene.planes.length ? `   /   ${axisTitle[cut.axis]} · ${position}` : ''
  const side = scene.flat ? ` · ${direction(cut)} görünüm` : ''
  ctx.fillText(`${name}    /    ${mode}${section}${side}`, 28, 64, w - 56)
  ctx.fillStyle = '#b1c7d9'
  ctx.font = '15px sans-serif'
  const scaleNote = measured.some(m => m.kind === 'distance')
    ? cm ? `Sanal model boyu: ${cm.toLocaleString('tr-TR')} cm` : 'Mesafeler model boyunun yüzdesidir.'
    : ''
  ctx.fillText('Temsilî eğitim kesiti · Klinik değerlendirme için değildir.   ' + scaleNote, 28, h - 37)
  ctx.fillText(
    'BodyParts3D © The Database Center for Life Science · CC BY 4.0 · Uyarlanmış 3D model · creativecommons.org/licenses/by/4.0',
    28,
    h - 15,
  )
  page.toBlob((blob) => {
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `AnatomiAR-${part.id}-${plan.cuts[0].axis}.png`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  })
}

// Linked views share one point in atlas space, not three unrelated screen positions.
const directions = {
  axial: { dim: 1, color: '#52dfca', left: 'Sağ', right: 'Sol', top: 'Arka', bottom: 'Ön' },
  coronal: { dim: 2, color: '#ffbd71', left: 'Sağ', right: 'Sol', top: 'Üst', bottom: 'Alt' },
  sagittal: { dim: 0, color: '#b4a6ff', left: 'Ön', right: 'Arka', top: 'Üst', bottom: 'Alt' },
} as const
type Standard = keyof typeof directions
type Job = { scene: Scene; paint: (image: Picture) => void }
type Queue = (axis: Standard, job: Job) => void

function pointOnSlice(scene: Scene, x: number, y: number) {
  const u = (x - scene.cx) / scene.scale
  const v = (scene.cy - y) / scene.scale
  return add(add(scene.center, scene.right, u), scene.up, v)
}

function LinkedPane({ axis, main, enlarge, bounds, plan, point, locate, middle, queue, structures, data }: {
  axis: Standard; main: boolean; enlarge: () => void; bounds: Bounds; plan: Plan; point: V3
  locate: (point: V3) => void; middle: number; queue: RefObject<Queue | null>; structures: Structure[]; data: Source
}) {
  const { element, width, height } = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [drawn, setDrawn] = useState<Display | null>(null)
  const dir = directions[axis], index = dir.dim
  const span = bounds.max[index] - bounds.min[index], depth = point[index]
  const percent = ((depth - bounds.min[index]) / span) * 100
  const centerY = axis === 'axial' ? depth : middle
  const scene = useMemo<Scene | null>(() => {
    if (!width || !height) return null
    const n = normal(axis), frame = basis(n)
    const center = times(add(bounds.min, bounds.max), 0.5)
    center[1] = centerY
    center[index] = depth
    const ratio = Math.min(2, Math.max(1.4, devicePixelRatio), Math.sqrt(1000000 / (width * height)))
    const w = Math.round(width * ratio), h = Math.round(height * ratio)
    const vertical = range(bounds, frame.up).length
    return {
      ...frame, w, h, cx: w / 2, cy: h / 2, center,
      scale: Math.min(w * 0.89 / range(bounds, frame.right).length, h * 0.89 / (plan.only ? vertical : Math.min(vertical, 0.3))),
      planes: [slice(axis, n, center)], only: plan.only ? plan.id : '', hidden: plan.only ? [] : plan.hidden,
      flat: true, fine: true,
    }
  }, [axis, bounds, centerY, depth, height, index, plan, width])
  useEffect(() => {
    if (!scene) return
    queue.current?.(axis, { scene, paint(image) {
      const node = canvas.current
      if (!node) return
      node.width = image.width
      node.height = image.height
      node.getContext('2d')!.putImageData(new ImageData(image.rgba as Uint8ClampedArray<ArrayBuffer>, image.width, image.height), 0, 0)
      setDrawn({ scene, image })
    } })
  }, [axis, scene, queue])
  const [x, y] = scene ? onScreen(scene, point) : [0, 0]
  const busy = !scene || drawn?.scene !== scene
  const pixel = scene ? Math.round(y) * scene.w + Math.round(x) : -1
  const code = !busy && drawn.image.ids[pixel]
  const hit = code && structures.find(t => t.id === data.meshes[code - 1]?.part)
  const tissue = !busy && drawn.image.tissueNames[drawn.image.tissue[pixel]]
  function pick(e: Pointer<HTMLDivElement>) {
    if (!scene || !e.isPrimary) return
    const r = e.currentTarget.getBoundingClientRect()
    locate(pointOnSlice(scene, ((e.clientX - r.left) / r.width) * scene.w, ((e.clientY - r.top) / r.height) * scene.h))
  }
  return (
    <section className={'mpr-pane' + (main ? ' mpr-main' : '')} aria-label={axisTitle[axis]} aria-busy={busy}>
      <header>
        <i style={{ background: dir.color }} />
        <h2>{axisTitle[axis]}</h2>
        {scene && <small>{direction(scene.planes[0])}</small>}
        {main ? <span>{hit ? <><Focus size={15} />{hit.name} <em lang={tissue ? 'tr' : 'la'}>{tissue || hit.latin}</em></> : null}</span> : (
          <Button className="ml-auto" label={axisTitle[axis] + ' kesiti büyüt'} action={enlarge}><Maximize /></Button>
        )}
      </header>
      <div ref={element} className="mpr-field" role="group" tabIndex={0} aria-label={axisTitle[axis] + ' kesitte nokta seç'}
        onPointerDown={e => { if (e.button === 0 && e.isPrimary) { e.currentTarget.setPointerCapture(e.pointerId); pick(e) } }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e) }}
        onKeyDown={e => {
          if (!scene || !e.key.startsWith('Arrow')) return
          e.preventDefault()
          const along = e.key === 'ArrowUp' || e.key === 'ArrowDown' ? scene.up : scene.right
          const step = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : -1
          locate(add(point, along, step * (e.shiftKey ? 10 : 2) / scene.scale))
        }}>
        <canvas ref={canvas} aria-hidden="true" />
        {scene && <svg aria-hidden="true" width="100%" height="100%">
          <g transform={`translate(${x * width / scene.w} ${y * height / scene.h})`}>
            <path d={`M0 ${-height}V-7M0 7V${height}`} stroke={axis === 'sagittal' ? directions.coronal.color : directions.sagittal.color} />
            <path d={`M${-width} 0H-7M7 0H${width}`} stroke={axis === 'axial' ? directions.coronal.color : directions.axial.color} />
            <circle r="6" fill="#0b1b2a55" stroke="white" strokeWidth="1.6" />
            <circle r="1.5" fill="white" />
          </g>
        </svg>}
        <span className="left-1.5 top-1/2 -translate-y-1/2">{dir.left}</span>
        <span className="right-1.5 top-1/2 -translate-y-1/2">{dir.right}</span>
        <span className="top-0 left-1/2 -translate-x-1/2">{dir.top}</span>
        <span className="bottom-0 left-1/2 -translate-x-1/2">{dir.bottom}</span>
        {busy && <div className="lab-updating" />}
        {!drawn && <LoaderCircle className="animate-spin" />}
        {!busy && drawn.image.empty && <div className="mpr-empty">Bu düzeyde yapı yok</div>}
      </div>
      <label>
        <input type="range" min="0.1" max="99.9" step="0.1" value={percent} aria-label={axisTitle[axis] + ' kesit konumu'}
          style={{ color: dir.color, background: `linear-gradient(90deg, currentColor ${percent}%, #40566a 0) center / 100% 4px no-repeat` }} onChange={e => {
            const next: V3 = [...point]
            next[index] = bounds.min[index] + span * e.target.valueAsNumber / 100
            locate(next)
          }} />
        <output style={{ color: dir.color }}>%{percent.toLocaleString('tr-TR', { maximumFractionDigits: 1 })}</output>
      </label>
    </section>
  )
}

function LinkedSlices({ data, plan, structures, close, open }: {
  data: Source; plan: Plan; structures: Structure[]; close: () => void; open: (plane: Plane) => void
}) {
  const cut = plan.cuts[0]
  const first = cut.axis === 'free' ? 'axial' : cut.axis
  const bounds = useMemo(() => subjectBounds(data, plan), [data, plan])
  const [origin, setOrigin] = useState(() => {
    const box = plan.only ? bounds : data.boxes[plan.id]
    const center = times(add(box.min, box.max), 0.5)
    center[0] = through(data, plan.id, plan.only, 'sagittal').d
    return clampPoint(add(center, cut.n, cut.d - dot(center, cut.n)))
  })
  const [point, setPoint] = useState(origin)
  const [primary, setPrimary] = useState<Standard>(first)
  const [failed, setFailed] = useState(false)
  const queue = useRef<Queue | null>(null)
  const initializing = useRef(true)
  function clampPoint(p: V3) {
    return p.map((v, i) => {
      const inset = (bounds.max[i] - bounds.min[i]) * 0.001
      return limit(v, bounds.min[i] + inset, bounds.max[i] - inset)
    }) as V3
  }
  // Share a single copy of the model across all three panes. Pending drags
  // replace older requests for the same plane instead of queuing stale frames.
  useLayoutEffect(() => {
    const renderer = new Worker(new URL('../lib/section.worker.ts', import.meta.url), { type: 'module' })
    const pending = new Map<Standard, Job>()
    let current: Job | undefined
    function flush() {
      const next = pending.keys().next().value
      if (!next || current) return
      current = pending.get(next)!
      pending.delete(next)
      renderer.postMessage({ scene: current.scene })
    }
    queue.current = (axis, job) => { pending.set(axis, job); flush() }
    renderer.onmessage = (e: MessageEvent<Picture & { error?: boolean }>) => {
      if (e.data.error) return setFailed(true)
      // A bounding box can be centered in a cavity or between paired organs.
      // Start on a verified pixel of this structure without changing the chosen depth.
      if (initializing.current && current?.scene.planes[0].axis === first) {
        initializing.current = false
        const marker = e.data.markers.find(m => m.id === plan.id)
        if (marker) {
          const reference = pointOnSlice(current.scene, marker.x, marker.y)
          setOrigin(reference)
          setPoint(reference)
        }
      }
      current?.paint(e.data)
      current = undefined
      flush()
    }
    renderer.onerror = () => setFailed(true)
    renderer.postMessage({ source: data.meshes })
    return () => { queue.current = null; renderer.terminate() }
  }, [data, first, plan.id])
  const middle = plan.only ? (bounds.min[1] + bounds.max[1]) / 2 :
    limit(limit(origin[1], point[1] - 0.135, point[1] + 0.135), bounds.min[1] + 0.15, bounds.max[1] - 0.15)
  return (
    <div className="mpr" role="dialog" aria-modal="true" aria-label="Üçlü Kesit">
      <header className="lab-top">
        <button autoFocus className="lab-button lab-close" aria-label="Laboratuvara dön" title="Laboratuvara dön" onClick={close}><ArrowLeft /></button>
        <h1>Üçlü Kesit</h1>
        <Button label="İşareti sıfırla" className="ml-auto" action={() => {setPoint(origin); setPrimary(first)}}><RotateCcw /><span>Sıfırla</span></Button>
        <Button label="Kesiti aç" className="lab-download" disabled={failed} action={() => open(slice(primary, normal(primary), point))}>
          Kesiti aç <ArrowUpRight />
        </Button>
      </header>
      {failed ? <div className="lab-wait">Kesitler yüklenemedi.<button onClick={close}>Geri dön</button></div> : (
        <div className="mpr-grid">
          {(Object.keys(directions) as Standard[]).map(axis => (
            <LinkedPane key={axis} axis={axis} main={axis === primary} enlarge={() => setPrimary(axis)}
              bounds={bounds} plan={plan} point={point} locate={p => { initializing.current = false; setPoint(clampPoint(p)) }} middle={middle}
              queue={queue} structures={structures} data={data} />
          ))}
        </div>
      )}
      <footer><Focus size={16} /> Aynı noktayı üç düzlemde görmek için kesite dokunun veya işareti sürükleyin.<span>Eğitim modeli · Klinik kullanım için değildir.</span></footer>
    </div>
  )
}

function Studio({ data, systems, part, isolated, close }: { data: Source } & Props) {
  const { element, width, height } = useSize<HTMLDivElement>()
  const canvas = useRef<HTMLCanvasElement>(null)
  const worker = useRef<Worker | null>(null)
  const activeScene = useRef<Scene | null>(null),
    requested = useRef<Scene | null>(null)
  const [display, setDisplay] = useState<Display | null>(null)
  const [error, setError] = useState(false),
    [retry, setRetry] = useState(0)
  const [plan, setPlan] = useState(() => initial(data, part.id, isolated))
  const [view, setView] = useState(() => camera(plan.cuts[0].n))
  const [flat, setFlat] = useState(false),
    [whole, setWhole] = useState(false)
  const [tool, setTool] = useState<Mode>('rotate')
  const metric = flat && (tool === 'distance' || tool === 'angle') ? tool : null
  const magnifying = tool === 'lens'
  const scanning = tool === 'scan'
  const [playing, setPlaying] = useState(false)
  const [scanBody, setScanBody] = useState(false)
  const [backward, setBackward] = useState(false)
  const [speed, setSpeed] = useState(1)
  const lastFrame = useRef(0)
  const overlay = useRef<HTMLCanvasElement>(null)
  const [marks, setMarks] = useState<Mark[]>([])
  const [preview, setPreview] = useState<Mark[] | null>(null)
  const grip = useRef<{ mark: number; point: number } | null>(null)
  const [heightText, setHeightText] = useState('')
  const modelHeight = data.boxes.skin.max[1] - data.boxes.skin.min[1]
  const inputHeight = Number(heightText.replace(',', '.'))
  const cm = inputHeight >= 1 && inputHeight <= 300 ? inputHeight : 0
  const invalidHeight = !!heightText && !cm
  const annotations = preview ?? marks
  const recent = annotations[annotations.length - 1]
  const [guide, setGuide] = useState(true),
    [labels, setLabels] = useState(true)
  const [panel, setPanel] = useState<'layers' | 'parts'>('parts')
  const [filter, setFilter] = useState<string | null>(null)
  const [menu, showMenu] = useState<'choose' | 'help' | 'linked' | 'practice' | null>(null)
  const [find, setFind] = useState(''),
    [{ id: info, tissue }, inspect] = useState({ id: '', tissue: '' })
  function setMenu(next: typeof menu) {
    if (next) setPlaying(false)
    showMenu(next)
  }
  function setInfo(id: string, tissue = '') {
    if (id) setPlaying(false)
    inspect({ id, tissue })
  }
  const [expanded, setExpanded] = useState(false)
  const [hover, setHover] = useState<(Position & { name: string; id?: string; tissue?: string }) | null>(null)
  const [highlight, setHighlight] = useState('')
  const [line, setLine] = useState<{ a: Position; b: Position } | null>(null)
  const [notice, setNotice] = useState(''),
    timer = useRef(0)
  const [fast, setFast] = useState(false)
  const speedTimer = useRef(0)
  const [past, setPast] = useState<Snapshot[]>([]),
    [future, setFuture] = useState<Snapshot[]>([])
  const lastEdit = useRef('')
  const fingers = useRef(new Map<number, Position>())
  const start = useRef<Position | null>(null)
  const parts = systems.flatMap((t) => t.structures)
  const target = parts.find((t) => t.id === plan.id)!
  const picked = parts.find((t) => t.id === info)
  const cut = plan.cuts[0],
    extent = scope(data, plan)
  // Express the selected structure's extent on the same scale as the depth slider,
  // including when the section is viewed from the opposite side.
  const region = range(data.boxes[plan.id], cut.n)
  const offset = extent.reversed ? extent.hi - region.hi : region.lo - extent.lo
  const from = limit(100 * offset / extent.length, 0.1, 99.9)
  const to = limit(100 * (offset + region.length) / extent.length, 0.1, 99.9)
  const all = plan.only || scanBody || to <= from
  const low = all ? 0.1 : from, high = all ? 99.9 : to
  const position = '%' + extent.percent.toLocaleString('tr-TR', { maximumFractionDigits: 1 })
  const crossed = parts.filter((t) => display?.image.crossed.includes(t.id))
  const highlightId = info || highlight || hover?.id
  const highlighted = highlightId ? data.meshes.findIndex((b) => b.part === highlightId) + 1 : 0
  const model = view.frame
  function notify(msg: string) {
    setNotice(msg)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNotice(''), 3000)
  }
  const moveFast = useCallback(() => {
    setFast(true)
    window.clearTimeout(speedTimer.current)
    speedTimer.current = window.setTimeout(() => setFast(false), 145)
  }, [])
  function snapshot() {
    return { plan, view, flat, whole, marks, tool, scanBody, backward }
  }
  function restore(s: Snapshot) {
    setPlaying(false)
    setScanBody(s.scanBody)
    setBackward(s.backward)
    setPlan(s.plan)
    setView(s.view)
    setFlat(s.flat)
    setWhole(s.whole)
    setLine(null)
    setMarks(s.marks)
    setPreview(null)
    grip.current = null
    setTool(s.flat || s.tool === 'scan' ? s.tool : 'rotate')
    setInfo('')
    setNotice('')
    setMenu(null)
    setHover(null)
    setPanel('parts')
    setHighlight('')
  }
  function commit(next: Plan, key = '') {
    setPlaying(false)
    if (!key || lastEdit.current !== key) setPast([...past.slice(-39), snapshot()])
    lastEdit.current = key
    setFuture([])
    if (next.cuts !== plan.cuts) setMarks([])
    setPreview(null)
    grip.current = null
    setPlan(next)
    setWhole(false)
    setNotice('')
    setInfo('')
    setHover(null)
    setHighlight('')
  }
  function endDrag() {
    lastEdit.current = ''
  }
  function undo() {
    if (!past.length) return
    endDrag()
    setFuture([snapshot(), ...future])
    setPast(past.slice(0, -1))
    restore(past[past.length - 1])
  }
  function redo() {
    if (!future.length) return
    endDrag()
    setPast([...past, snapshot()])
    setFuture(future.slice(1))
    restore(future[0])
  }
  function changeTarget(id: string, only: boolean, reset = false) {
    setFilter(null)
    const next = initial(data, id, only)
    const system = parts.find((p) => p.id === id)?.system_id
    if (!reset) next.hidden = plan.hidden.filter((x) => x !== id && x !== system)
    // Isolate the section the learner is actually looking at, not a new
    // mid-organ slice. The list and the 2D contact map use the same plane.
    const nextRange = range(subjectBounds(data, next), cut.n)
    const keep = !reset && !whole && only !== plan.only && display?.image.crossed.includes(id) &&
      cut.d > nextRange.lo && cut.d < nextRange.hi
    if (keep) {
      const center: V3 = [0, data.meta.bounds[id][1], 0.009]
      const pivot = add(center, cut.n, cut.d - dot(center, cut.n))
      next.cuts = [{ ...cut, pivot }, ...plan.cuts.slice(1)]
      if (plan.thick) next.thick = limit((plan.thick * extent.length) / scope(data, next).length, 0.1, 15)
    } else if (!reset && cut.axis !== 'free') next.cuts = [through(data, id, only, cut.axis)]
    commit(next)
    setView(camera(next.cuts[0].n))
    setFlat(!reset && flat)
    setTool('rotate')
    setMenu(null)
    setFind('')
    setPanel('parts')
    setGuide(true)
    if (reset) {
      setLabels(true)
      setExpanded(false)
    }
  }
  function axis(name: Axis) {
    const plane = through(data, plan.id, plan.only, name)
    commit({ ...plan, cuts: [plane] })
    setTool('rotate')
    setView(camera(plane.n))
  }
  function reverse() {
    const p = flip(cut)
    commit({ ...plan, cuts: [p, ...plan.cuts.slice(1)] })
    setView(camera(p.n))
    setTool('rotate')
  }
  function atLevel(pos: number) {
    const a = limit(pos, 0.1, 99.9) / 100
    const d = extent.lo + (extent.reversed ? 1 - a : a) * extent.length
    return { ...plan, cuts: [at(cut, d), ...plan.cuts.slice(1)] }
  }
  function depth(pos: number, drag = false) {
    if (scanning && (pos < low || pos > high)) setScanBody(true)
    commit(atLevel(pos), drag ? 'depth' : '')
    moveFast()
  }
  function toggle(id: string, system?: string) {
    const hide = plan.hidden
    const next =
      hide.includes(id) || (system && hide.includes(system))
        ? hide.filter((x) => x !== id && x !== system)
        : [...hide, id]
    if (!systems.some((t) => !next.includes(t.id))) {
      notify('En az bir sistemi açık bırakın.')
      return
    }
    commit({ ...plan, hidden: next })
  }
  function chooseTool(m: Mode) {
    setPlaying(false)
    setTool(m)
    setPreview(null)
    grip.current = null
    setMarks(items => items.filter(complete))
    setLine(null)
    setHover(null)
    setInfo('')
    setMenu(null)
    setNotice('')
    if (m === 'distance' || m === 'angle') {
      if (!flat) setView(camera(cut.n))
      setWhole(false)
      setFlat(true)
    } else if (m !== 'hand' && m !== 'lens' && m !== 'scan') setFlat(false)
    if (m === 'cut' && plan.cuts.length + Number(!!plan.thick) >= 6 && !whole) {
      setTool('rotate')
      notify('En fazla 6 düzlem kullanabilirsiniz. Bir kesiti geri alın.')
    }
  }
  function toggleScan() {
    if (playing) { setPlaying(false); return }
    if (!display || error) return
    if (!scanning) {
      setScanBody(extent.percent < from || extent.percent > to || plan.hidden.includes(plan.id) || plan.hidden.includes(target.system_id))
      setBackward(false)
    }
    // One continuous sweep is one undo step, including any prior measurements.
    chooseTool('scan')
    commit(atLevel(extent.percent))
    setPlaying(true)
  }
  const zoom = useCallback(
    (by: number) => {
      setPlaying(false)
      moveFast()
      setView((v) => ({ ...v, zoom: limit(v.zoom * by, 0.16, 10) }))
    },
    [moveFast],
  )
  // Coalesce interaction frames: never queue a backlog of expensive slice jobs.
  useEffect(() => {
    const render = new Worker(new URL('../lib/section.worker.ts', import.meta.url), { type: 'module' })
    worker.current = render
    activeScene.current = null
    requested.current = null
    render.onmessage = (e: MessageEvent<Picture & { error?: boolean }>) => {
      const scene = activeScene.current,
        node = canvas.current
      if (!node || !scene) return
      if (e.data.error) {
        setPlaying(false)
        setError(true)
        return
      }
      const image = e.data
      node.width = image.width
      node.height = image.height
      node
        .getContext('2d')!
        .putImageData(new ImageData(image.rgba as Uint8ClampedArray<ArrayBuffer>, image.width, image.height), 0, 0)
      setDisplay({ scene, image })
      activeScene.current = requested.current
      requested.current = null
      if (activeScene.current) render.postMessage({ scene: activeScene.current })
    }
    render.onerror = () => { setPlaying(false); setError(true) }
    render.postMessage({ source: data.meshes })
    return () => {
      render.terminate()
      worker.current = null
      window.clearTimeout(speedTimer.current)
      window.clearTimeout(timer.current)
    }
  }, [data, retry])
  const scene = useMemo(() => {
    if (!width || !height) return null
    const px = playing ? Math.min(1.65, 760 / Math.max(width, height)) : fast
      ? Math.min(1, 550 / Math.max(width, height))
      : Math.min(2.35, Math.max(1.55, devicePixelRatio), Math.sqrt(2250000 / (width * height)))
    const next = project(data, plan, view, flat, whole, width, height)
    next.scale *= px
    next.cx *= px
    next.cy *= px
    next.w = Math.round(width * px)
    next.h = Math.round(height * px)
    next.fine = !fast && !playing
    return next
  }, [data, plan, view, flat, whole, width, height, fast, playing])
  const drawing = fast || playing || scene !== display?.scene
  useEffect(() => {
    if (!playing) return
    lastFrame.current = performance.now()
    function pause() { if (document.hidden) setPlaying(false) }
    document.addEventListener('visibilitychange', pause)
    return () => document.removeEventListener('visibilitychange', pause)
  }, [playing])
  // Wait for the worker to present each slice before requesting another. Slower
  // devices never accumulate a queue, and pausing restores the full-detail frame.
  useEffect(() => {
    if (!playing || !scene || scene !== display?.scene || error) return
    const tick = window.setTimeout(() => {
      const now = performance.now(), elapsed = Math.min(200, now - lastFrame.current)
      lastFrame.current = now
      const span = high - low, duration = Math.max(9500, span * extent.length * 450)
      const step = speed * elapsed * span / duration
      const next = limit(extent.percent + (backward ? -step : step), low, high)
      if (next === high || next === low) setBackward(next === high)
      setPlan(atLevel(next))
    }, Math.max(0, lastFrame.current + 65 - performance.now()))
    return () => window.clearTimeout(tick)
  })
  useLayoutEffect(() => {
    const node = overlay.current
    if (!node || !display) return
    const ctx = node.getContext('2d')!
    ctx.clearRect(0, 0, node.width, node.height)
    drawMarks(ctx, display.scene, annotations, modelHeight, cm, node.width / width)
  }, [display, annotations, width, modelHeight, cm, flat])
  useEffect(() => {
    if (!scene || !worker.current || error) return
    if (activeScene.current) {
      requested.current = scene
      return
    }
    activeScene.current = scene
    worker.current.postMessage({ scene })
  }, [scene, retry, error])
  useEffect(() => {
    const el = element.current
    function wheel(e: WheelEvent) {
      if (e.target === canvas.current) {
        e.preventDefault()
        zoom(Math.exp(limit(-e.deltaY * 0.00165, -0.26, 0.26)))
      }
    }
    el?.addEventListener('wheel', wheel, { passive: false })
    return () => el?.removeEventListener('wheel', wheel)
  }, [element, zoom])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !menu && !info && filter !== null && !whole && !expanded) {
        e.stopImmediatePropagation(); e.preventDefault(); setFilter(null); return
      }
      if (e.key === 'Escape' && (info || menu || line || tool === 'cut' || metric || magnifying || scanning || expanded)) {
        e.stopImmediatePropagation()
        e.preventDefault()
        if (menu) setMenu(null)
        else if (info) setInfo('')
        else if (metric || magnifying || scanning) chooseTool(flat ? 'hand' : 'rotate')
        else if (line || tool === 'cut') chooseTool('rotate')
        else setExpanded(false)
        return
      }
      if (menu || e.target instanceof HTMLInputElement && e.target.type === 'text') return
      if (e.key.toLowerCase() === 'p' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        if (!e.repeat) toggleScan()
        return
      }
      if (e.target instanceof HTMLSelectElement) return
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault()
          if (e.shiftKey) redo()
          else undo()
        }
        if (e.key.toLowerCase() === 'y') {
          e.preventDefault()
          redo()
        }
        return
      }
      if (!magnifying && !(e.target instanceof HTMLInputElement) && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        depth(extent.percent + (e.key === 'ArrowLeft' ? -0.1 : 0.1))
      }
      if (e.key.toLowerCase() === 'k') chooseTool(tool === 'cut' ? 'rotate' : 'cut')
      if (e.key.toLowerCase() === 'm' && !e.repeat) chooseTool(metric ? 'hand' : 'distance')
      if (e.key.toLowerCase() === 'b' && !e.repeat && display && !error) chooseTool(magnifying ? (flat ? 'hand' : 'rotate') : 'lens')
      if (e.key.toLowerCase() === 't' && !e.repeat && display && !drawing && !error && !display.image.empty) setMenu('practice')
      if (e.key === '+' || e.key === '=') zoom(1.16)
      if (e.key === '-') zoom(1 / 1.16)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  function local(e: Pointer<HTMLCanvasElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  function pick(p: Position) {
    if (!display) return
    const { image } = display
    const x = Math.floor((p.x / width) * image.width),
      y = Math.floor((p.y / height) * image.height)
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return
    const pixel = x + y * image.width
    const mesh = data.meshes[image.ids[pixel] - 1]
    if (!mesh || mesh.system === 'skin') return
    const t = parts.find((v) => v.id === mesh.part)
    const tissue = image.tissueNames[image.tissue[pixel]]
    return { id: t?.id, tissue, name: t ? t.name + '  ·  ' + (tissue || t.latin) : systems.find((s) => s.id === mesh.system)?.title }
  }
  function editMarks(next: Mark[]) {
    setPast([...past.slice(-39), snapshot()])
    setFuture([])
    setMarks(next)
  }
  function updatePoint(p: Position) {
    if (!metric || !display || !grip.current) return marks
    const { scene: s } = display
    const { mark, point } = grip.current
    const next = marks.slice()
    const points = next[mark]?.points.slice() ?? []
    const convert = (pos: Position) => pointOnSlice(s, limit(pos.x / width, 0, 1) * s.w, limit(pos.y / height, 0, 1) * s.h)
    if (mark === marks.length && start.current && dotXY(start.current, p) > 6) {
      points.push(convert(start.current), convert(p))
    } else points[point] = convert(p)
    next[mark] = { kind: next[mark]?.kind ?? metric, points }
    return next
  }
  function down(e: Pointer<HTMLCanvasElement>) {
    if (!display || (e.button !== 0 && e.button !== 2)) return
    setPlaying(false)
    e.currentTarget.setPointerCapture(e.pointerId)
    setHover(null)
    setInfo('')
    setMenu(null)
    setNotice('')
    const point = local(e)
    fingers.current.set(e.pointerId, point)
    start.current = fingers.current.size === 1 ? point : null
    grip.current = null
    setPreview(null)
    if (metric && start.current && !drawing && e.button === 0 && !e.shiftKey) {
      const last = marks[marks.length - 1]
      grip.current = last && !complete(last)
        ? { mark: marks.length - 1, point: last.points.length }
        : { mark: marks.length, point: 0 }
      let radius = e.pointerType === 'touch' ? 16 : 10
      marks.forEach((item, i) => item.points.forEach((q, j) => {
        // An angle can share an endpoint with a distance without moving it.
        if (item.kind !== metric) return
        const [x, y] = onScreen(display.scene, q)
        const d = Math.hypot(point.x - x * width / display.image.width, point.y - y * height / display.image.height)
        if (d < radius) {
          grip.current = { mark: i, point: j }
          radius = d
        }
      }))
      setPreview(updatePoint(point))
    }
    if (tool === 'cut') setLine(start.current ? { a: point, b: point } : null)
  }
  function move(e: Pointer<HTMLCanvasElement>) {
    const p = local(e),
      last = fingers.current.get(e.pointerId)
    if (!last) {
      if (!playing && e.pointerType === 'mouse' && tool !== 'cut' && !metric) {
        const hit = pick(p)
        setHover(hit?.name ? { ...p, name: hit.name, id: hit.id, tissue: hit.tissue } : null)
      }
      return
    }
    fingers.current.set(e.pointerId, p)
    if (fingers.current.size > 1) {
      const other = Array.from(fingers.current.entries()).find(([id]) => id !== e.pointerId)?.[1]
      if (other) zoom(dotXY(p, other) / Math.max(dotXY(last, other), 1))
      return
    }
    if (grip.current) {
      setPreview(updatePoint(p))
      return
    }
    if (tool === 'cut') {
      if (start.current) setLine({ a: start.current, b: p })
      return
    }
    if (start.current && dotXY(p, start.current) < 3) return
    start.current = null
    const x = p.x - last.x,
      y = p.y - last.y
    moveFast()
    const pan = flat || tool === 'hand' || e.shiftKey || e.buttons === 2
    setView((v) =>
      pan
        ? { ...v, x: v.x + x / width, y: v.y + y / height }
        : { ...v, frame: orbit(v.frame, x * 0.009, y * 0.009) },
    )
  }
  function up(e: Pointer<HTMLCanvasElement>) {
    if (!fingers.current.delete(e.pointerId) || fingers.current.size) return
    const a = start.current,
      b = local(e)
    if (grip.current && a && e.type !== 'pointercancel') {
      const next = updatePoint(b)
      const { points } = next[grip.current.mark]
      if (points.every((v, i) => !i || Math.hypot(...add(v, points[i - 1], -1)) > 1e-8)) editMarks(next)
    }
    grip.current = null
    setPreview(null)
    start.current = null
    setLine(null)
    if (metric || !a || e.type === 'pointercancel') return
    if (tool !== 'cut') {
      const hit = pick(b)
      if (hit?.id) setInfo(hit.id, hit.tissue)
      else if (hit?.name) notify(hit.name)
      return
    }
    if (dotXY(a, b) < 18) {
      notify('Kesmek için modelin üzerinden bir çizgi çekin.')
      return
    }
    const scene = project(data, plan, view, false, whole, width, height)
    const dx = (b.x - a.x) / dotXY(a, b),
      dy = (b.y - a.y) / dotXY(a, b)
    const n = unit(add(times(model.right, dy), model.up, dx))
    const p = add(
      add(scene.center, model.right, ((a.x + b.x) * 0.5 - scene.cx) / scene.scale),
      model.up,
      (scene.cy - (a.y + b.y) * 0.5) / scene.scale,
    )
    const plane = slice('free', n, p),
      { lo, hi } = range(subjectBounds(data, plan), n)
    if (plane.d <= lo || plane.d >= hi) {
      notify('Çizgi modelin dışından geçiyor. Yapının üzerinden tekrar çizin.')
      return
    }
    commit({ ...plan, cuts: [plane, ...scene.planes], thick: 0 })
    setTool('rotate')
    const front = unit(add(model.front, n, 0.72))
    setView({ ...view, frame: basis(front, model.up), x: 0, y: 0 })
  }
  const axisButton = (name: Axis) => (
    <button aria-pressed={cut.axis === name} title={axisNames[name]} onClick={() => axis(name)}>
      <PlaneIcon axis={name} />
      {axisTitle[name]}
    </button>
  )
  const eye = (id: string, name: string, system?: string) => {
    const hidden = plan.hidden.includes(id) || !!(system && plan.hidden.includes(system))
    return (
      <Button
        className="lab-eye"
        label={name + (hidden ? ' göster' : ' gizle')}
        active={!hidden}
        action={() => toggle(id, system)}
      >
        {hidden ? <EyeOff /> : <Eye />}
      </Button>
    )
  }
  const rows = (list: Structure[], chooser = false) =>
    list.map((t) => (
      <div
        key={t.id}
        className={'lab-item' + (t.id === (info || plan.id) ? ' selected' : '')}
        onMouseEnter={() => {
          if (!chooser) setHighlight(t.id)
        }}
        onMouseLeave={() => setHighlight('')}
      >
        <button onClick={() => (chooser ? changeTarget(t.id, plan.only) : setInfo(t.id))}>
          <img src={picture(t)} alt="" />
          <span>
            {t.name}
            <em lang="la">{t.latin}</em>
          </span>
          {chooser && (t.id === plan.id ? <Check /> : <ChevronRight />)}
        </button>
        {!chooser && !plan.only && eye(t.id, t.name, t.system_id)}
      </div>
    ))
  const choices = menu === 'choose' ? lookup(find, { parts, systems }) : null
  const results = choices?.structures ?? []
  const section = filter && !plan.only ? lookup(filter, { parts: crossed, systems }) : null
  const shown = section?.structures ?? crossed.sort((a, b) => Number(b.id === target.id) - Number(a.id === target.id))
  const mode = metric ?? (flat ? 'hand' : tool)
  const prompt = metric === 'angle'
    ? 'Üç nokta seçin. İkinci nokta açının köşesidir.'
    : 'İki nokta seçin veya çizgi çizin.'
  return (
    <div className={'lab-workspace' + (expanded ? ' lab-wide' : '')}>
      <header className="lab-top" inert={!!menu}>
        <img src="/favicon.svg" alt="" />
        <h1>Kesit Laboratuvarı</h1>
        <div className="lab-history">
          <Button label="Geri al" action={undo} disabled={!past.length}>
            <Undo2 />
          </Button>
          <Button label="Yinele" action={redo} disabled={!future.length}>
            <Redo2 />
          </Button>
          <Button label="Sıfırla" action={() => changeTarget(part.id, isolated, true)}>
            <RotateCcw />
            <span>Sıfırla</span>
          </Button>
        </div>
        <Button
          label="Laboratuvar rehberi"
          className="lab-help"
          action={() => setMenu(menu === 'help' ? null : 'help')}
        >
          <CircleHelp />
        </Button>
        <Button label="Kesitte bul" className="cp-start" action={() => setMenu('practice')}
          disabled={drawing || !display || error || display.image.empty}>
          <Target /><span>Kesitte bul</span>
        </Button>
        <Button
          label="PNG indir"
          className="lab-download"
          disabled={drawing || !display || error || display.image.empty}
          action={() => {
            if (display) download(display, target, plan, position, marks, modelHeight, cm)
          }}
        >
          <Download />
          <span>PNG indir</span>
        </Button>
        <Button label="Laboratuvarı kapat" className="lab-close" action={close}>
          <X />
        </Button>
      </header>
      <div className="lab-screen" ref={element} inert={!!menu} aria-busy={drawing && !error}>
        {guide && display && !whole && <Sheet display={display} />}
        <canvas
          className={'lab-canvas ' + mode}
          ref={canvas}
          role="img"
          aria-label={`${target.name} · ${axisTitle[cut.axis]} ${flat ? '2D' : '3D'} kesit görünümü`}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onPointerLeave={() => setHover(null)}
          onContextMenu={(e) => e.preventDefault()}
        />
        {display && !!highlighted && !drawing && !line && (
          <Highlight display={display} code={highlighted} tissue={info ? tissue : !highlight ? hover?.tissue : undefined} />
        )}
        {display && labels && !line && !metric && !magnifying && tool !== 'cut' && !info && !drawing && !display.image.empty && (
          <Labels width={width} height={height} display={display} parts={parts} scanning={scanning} focus={plan.id} choose={setInfo} />
        )}
        {display?.scene.flat && flat && !!annotations.length && (
          <canvas className="lab-marks" aria-hidden="true" ref={overlay} width={display.image.width} height={display.image.height} />
        )}
        {display && drawing && !playing && !error && (
          <div className="lab-updating" role="status" aria-label="Kesit güncelleniyor" />
        )}
        {line && cutHint(line.a, line.b, width, height)}
        {display && <Compass scene={display.scene} />}
        {!display && !error && (
          <div className="lab-wait">
            <LoaderCircle className="animate-spin" />
            Kesit oluşturuluyor…
          </div>
        )}
        {error && (
          <div className="lab-wait">
            Kesit oluşturulamadı.
            <button
              onClick={() => {
                setError(false)
                setRetry((n) => n + 1)
              }}
            >
              Yeniden dene
            </button>
          </div>
        )}
        {magnifying && display && !error && (
          <SectionLens display={display} base={canvas} worker={worker} width={width} height={height}
            target={plan.id} meshes={data.meshes} parts={parts} busy={drawing || !!menu} hidden={!!picked}
            inspect={setInfo} close={() => chooseTool(flat ? 'hand' : 'rotate')} />
        )}
        <div className="lab-screen-top">
          <div className="lab-glass lab-modes">
            <Button
              label="3D Model"
              active={!flat}
              action={() => {
                if (scanning) setFlat(false)
                else chooseTool(magnifying ? 'lens' : 'rotate')
                setWhole(false)
              }}
            >
              <Box />
              3D Model
            </Button>
            <Button
              label="2D Kesit"
              active={flat}
              action={() => {
                setFlat(true)
                setWhole(false)
                if (!scanning) chooseTool(magnifying ? 'lens' : 'hand')
                setView(camera(cut.n))
              }}
            >
              <Layers />
              2D Kesit
            </Button>
            <Button label="Üçlü Kesit" action={() => setMenu('linked')}>
              <PanelsTopLeft />
              Üçlü Kesit
            </Button>
          </div>
          <div className="lab-glass lab-modes">
            <Button
              label={whole ? 'Kesiti göster' : 'Tam modeli göster'}
              active={whole}
              action={() => {
                chooseTool('rotate')
                setWhole(!whole)
              }}
            >
              {whole ? <EyeOff /> : <Eye />}
              <span>{whole ? 'Tam model' : 'Karşılaştır'}</span>
            </Button>
            <Button label="Etiketler" disabled={!!metric} active={labels && !metric} action={() => setLabels(!labels)}>
              <Tags />
            </Button>
            <Button label={expanded ? 'Araçları göster' : 'Tam ekran'} action={() => setExpanded(!expanded)}>
              {expanded ? <Minimize /> : <Maximize />}
            </Button>
          </div>
        </div>
        {hover && !info && !menu && (
          <div
            className="lab-tip"
            style={{ left: limit(hover.x + 16, 8, Math.max(8, width - 230)), top: Math.max(62, hover.y - 53) }}
          >
            {hover.name}
          </div>
        )}
        {metric && !notice && !display?.image.empty && (
          <div className="lab-measure-readout lab-glass">
            <output aria-live="polite">
              {metric === 'distance' && invalidHeight ? '1–300 cm girin.' : !recent || recent.kind !== metric ? prompt :
                complete(recent) ? <>{metric === 'angle' ? 'Açı' : cm ? 'Mesafe' : 'Model boyuna oran'} <b>{reading(recent, modelHeight, cm)}</b></> :
                metric === 'angle' && recent.points.length === 1 ? 'Köşeyi seçin.' : 'Son noktayı seçin.'}
            </output>
            {metric === 'distance' && (
              <label title="İsteğe bağlı: Sanal model boyu girerek mesafeleri milimetreye dönüştürün.">
                Sanal boy
                <input type="text" inputMode="decimal" maxLength={6} value={heightText} aria-label="Sanal model boyu (cm)"
                  aria-invalid={invalidHeight} onChange={e => setHeightText(e.target.value)}
                  onBlur={() => { if (invalidHeight) setHeightText('') }}
                  onKeyDown={e => { if (e.key === 'Enter' && !invalidHeight) e.currentTarget.blur() }} />
                cm
              </label>
            )}
          </div>
        )}
        {scanning && <div className="lab-dock lab-glass lab-player" role="group" aria-label="Kesit taraması">
          <div className="lab-row">
            <Button label={playing ? 'Duraklat' : 'Oynat'} className="lab-cut" action={toggleScan}>
              {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
            </Button>
            {plan.only ? <strong title={target.name}>{target.name}</strong> :
              <select aria-label="Tarama aralığı" value={all ? 'body' : 'target'} onChange={e => {
                const body = e.target.value === 'body'
                if (!body && (extent.percent < from || extent.percent > to)) {
                  const pos = limit(extent.percent, from, to)
                  if (playing) setPlan(atLevel(pos))
                  else commit(atLevel(pos))
                  setBackward(pos === to)
                }
                setScanBody(body)
              }}>
                <option value="target" disabled={to <= from}>{target.name}</option>
                <option value="body">Tüm vücut</option>
              </select>}
            <Button label="Tarama yönünü değiştir" active={backward} action={() => setBackward(!backward)}>
              {backward ? <ArrowLeft /> : <ArrowRight />}
            </Button>
            <select aria-label="Tarama hızı" value={speed} onChange={e => setSpeed(Number(e.target.value))}>
              <option value="0.5">0,5×</option><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option>
            </select>
            <i />
            <Button label="Taramayı bitir" action={() => chooseTool(flat ? 'hand' : 'rotate')}><Check />Bitti</Button>
          </div>
          <div className="lab-row">
            <input type="range" aria-label="Tarama konumu" min={low} max={high} step={(high - low) / 1000}
              value={extent.percent} aria-valuetext={position} onChange={e => depth(e.target.valueAsNumber, true)}
              onPointerDown={() => setPlaying(false)} onPointerUp={endDrag} onKeyUp={endDrag} onBlur={endDrag} />
            <span>{position}</span>
          </div>
        </div>}
        {!magnifying && !scanning && <div className="lab-dock lab-glass">
          {metric ? (
            <>
              <Button label="Mesafe" className="lab-measure" active={metric === 'distance'} action={() => chooseTool('distance')}>
                <Ruler />Mesafe
              </Button>
              <Button label="Açı" className="lab-measure lab-angle" active={metric === 'angle'} action={() => chooseTool('angle')}>
                <DraftingCompass />Açı
              </Button>
              <Button label="Ölçümleri temizle" disabled={!marks.length} action={() => editMarks([])}><Trash2 /></Button>
            </>
          ) : (
            <>
              <Button label="Döndür" active={mode === 'rotate'} action={() => chooseTool('rotate')}>
                <Rotate3D />
              </Button>
              <Button label="Taşı" active={mode === 'hand'} action={() => chooseTool('hand')}>
                <Hand />
              </Button>
              <Button
                label="Serbest kes"
                className="lab-cut"
                active={mode === 'cut'}
                action={() => chooseTool(mode === 'cut' ? 'rotate' : 'cut')}
              >
                <Scissors />
                <span className="lab-cut-label"><span>Serbest </span>kes</span>
              </Button>
              <Button label="Ölç" className="lab-measure" action={() => chooseTool('distance')}>
                <Ruler />Ölç
              </Button>
              <Button label="Doku merceği" className="lens-launch" disabled={!display || error} action={() => chooseTool('lens')}>
                <ScanSearch /><span>Mercek</span>
              </Button>
            </>
          )}
          <i />
          <Button label="Uzaklaştır" action={() => zoom(1 / 1.2)}>
            <Minus />
          </Button>
          <button
            className="lab-zoom"
            title="Yakınlaştırmayı sıfırla"
            onClick={() => setView({ ...view, x: 0, y: 0, zoom: 1 })}
          >
            %{Math.round(view.zoom * 100)}
          </button>
          <Button label="Yakınlaştır" action={() => zoom(1.2)}>
            <Plus />
          </Button>
          {metric ? (
            <Button label="Ölçümü bitir" className="lab-cut lab-done" action={() => chooseTool('hand')}>
              <Check /><span>Bitti</span>
            </Button>
          ) : (
            <Button label="Görünümü ortala" action={() => setView(camera(cut.n))}>
              <Focus />
            </Button>
          )}
        </div>}
        {(notice || mode === 'cut' || (display?.image.empty && !drawing)) && (
          <div className="lab-action-tip" role="status">
            {notice ||
              (mode === 'cut'
                ? 'Modelin üzerinden çizgi çekin. Ok tarafı kaldırılır.'
                : 'Bu konumda yapı görünmüyor. Konumu değiştirin veya görünümü ortalayın.')}
          </div>
        )}
        {picked && (
          <div className="lab-info lab-glass scroll-area">
            <Button label="Bilgiyi kapat" action={() => setInfo('')}>
              <X />
            </Button>
            <div className="lab-info-head">
              <img alt="" src={picture(picked)} />
              <h2>
                {picked.name}
                <em lang="la">{picked.latin}</em>
              </h2>
            </div>
            {tissue && <TissueNote name={tissue} />}
            <p>{picked.detail}</p>
            <small>
              {picked.location} · {picked.fact}: {picked.value}
            </small>
            <button className="lab-focus-action" onClick={() => changeTarget(picked.id, !plan.only)}>
              <Focus size={16} />
              {plan.only ? 'Vücutta göster' : 'Yapıyı izole et'}
            </button>
          </div>
        )}
      </div>
      {!expanded && (
        <aside className="lab-controls scroll-area" aria-label="Kesit araçları" inert={!!menu}>
          <div className="lab-section lab-source">
            <div className="lab-row lab-tabs scope-tabs">
              <button
                aria-pressed={!plan.only}
                onClick={() => {
                  if (plan.only) changeTarget(plan.id, false)
                }}
              >
                Vücut
              </button>
              <button
                aria-pressed={plan.only}
                onClick={() => {
                  if (!plan.only) changeTarget(plan.id, true)
                }}
              >
                Tek yapı
              </button>
            </div>
            <div className="lab-model-select">
              <button
                aria-haspopup="dialog"
                aria-label={'Yapı seç: ' + target.name}
                onClick={() => {
                  setFind('')
                  setMenu('choose')
                }}
              >
                <img alt="" src={picture(target)} />
                <span>
                  {target.name}
                  <em lang="la">{plan.only && data.singles[target.id] && <span lang="tr">{data.side} · </span>}{target.latin}</em>
                </span>
                <ChevronDown />
              </button>
              <Button
                label="Yapı bilgisi"
                active={info === plan.id}
                action={() => setInfo(info === plan.id ? '' : plan.id)}
              >
                <Info />
              </Button>
            </div>
          </div>
          <section className="lab-section lab-plane">
            <div className="lab-row">
              <h2>{cut.axis === 'free' ? 'Eğik kesit · ' + plan.cuts.length : 'Kesit düzlemi'}</h2>
              <Button label="Ters çevir" action={reverse} className="lab-invert">
                <ArrowLeftRight />
                Ters çevir
              </Button>
            </div>
            <div className="axis-choices">
              {axisButton('axial')}
              {axisButton('coronal')}
              {axisButton('sagittal')}
            </div>
            <div className="lab-row lab-depth">
              <label htmlFor="lab-level">Kesit konumu</label>
              <small>{flat ? direction(cut) + ' görünüm' : sliderDirection[cut.axis]}</small>
              <output htmlFor="lab-level">{position}</output>
            </div>
            <div className="lab-row lab-adjust">
              <Button label="Önceki kesit" action={() => depth(extent.percent - 0.1)}>
                <Minus />
              </Button>
              <input
                id="lab-level"
                type="range"
                min="0.1"
                max="99.9"
                step="0.1"
                value={extent.percent}
                style={{ background: `linear-gradient(90deg,#00aa99 ${extent.percent}%,#e2eaee 0)` }}
                onPointerDown={() => setPlaying(false)}
                onChange={(e) => depth(e.target.valueAsNumber, true)}
                onPointerUp={endDrag}
                onBlur={endDrag}
                onKeyUp={endDrag}
              />
              <Button label="Sonraki kesit" action={() => depth(extent.percent + 0.1)}>
                <Plus />
              </Button>
            </div>
            <div className="lab-switches">
              <button className="lab-play" onClick={toggleScan} disabled={!display || error} aria-keyshortcuts="P"
                aria-label={playing ? 'Kesitleri duraklat' : 'Kesitleri oynat'} title="Otomatik kesit taraması · P">
                {playing ? <><Pause fill="currentColor" />Duraklat</> : <><Play fill="currentColor" />Oynat</>}
              </button>
              <button
                aria-pressed={guide && !flat && !whole}
                disabled={flat || whole}
                onClick={() => setGuide(!guide)}
              >
                <ScanLine />
                Kılavuz
                <Check />
              </button>
              <button
                aria-pressed={!!plan.thick && !flat && !whole}
                onClick={() => {
                  setFlat(false)
                  commit({ ...plan, thick: plan.thick && !flat && !whole ? 0 : 2 })
                }}
              >
                <Layers />
                İnce dilim
                <Check />
              </button>
            </div>
            {!!plan.thick && !flat && !whole && (
              <div className="lab-thickness lab-row">
                <label htmlFor="lab-thickness">Kalınlık</label>
                <input
                  id="lab-thickness"
                  type="range"
                  value={plan.thick}
                  min="0.1"
                  max="15"
                  step="0.1"
                  onChange={(e) => {
                    commit({ ...plan, thick: e.target.valueAsNumber }, 'thickness')
                    moveFast()
                  }}
                  onPointerUp={endDrag}
                  onBlur={endDrag}
                  onKeyUp={endDrag}
                />
                <output htmlFor="lab-thickness">%{plan.thick.toLocaleString('tr-TR')}</output>
              </div>
            )}
          </section>
          <section className="lab-inside lab-section" onKeyDown={e => stepResult(e, '.lab-filter input, .lab-item > button:first-child')}>
            {filter !== null && !whole && !plan.only && panel === 'parts' ? (
              <div className="lab-filter lab-row">
                <Search size={16} />
                <input type="text" autoFocus spellCheck={false} enterKeyHint="search" value={filter} onChange={e => setFilter(e.target.value)}
                  aria-label="Kesitteki yapılarda ara" placeholder="Türkçe veya Latince ara" onKeyDown={e => {
                    if (!e.nativeEvent.isComposing && e.key === 'Enter' && shown.length) { e.currentTarget.blur(); setInfo(shown[0].id) }
                  }} />
                <span aria-live="polite">{shown.length}</span>
                <Button label="Kesit aramasını kapat" action={() => setFilter(null)}><X /></Button>
              </div>
            ) : <div className="lab-tabs lab-row">
              <button aria-pressed={panel === 'parts'} onClick={() => setPanel('parts')}>
                {whole ? 'Yapı' : 'Kesitteki yapılar'}
                {!whole && <span>{shown.length}</span>}
              </button>
              {!plan.only && (
                <button aria-pressed={panel === 'layers'} onClick={() => setPanel('layers')}>
                  Katmanlar
                </button>
              )}
              {!whole && !plan.only && panel === 'parts' && <button className="lab-find" aria-label="Kesitteki yapılarda ara"
                title="Kesitteki yapılarda ara" onClick={() => setFilter('')}><Search size={16} /></button>}
            </div>}
            <div className="lab-list scroll-area" key={filter}>
              {panel === 'parts' ? (
                <>
                  {!whole && section?.suggested && <div role="status" className="ac-hit-label">Yakın eşleşmeler</div>}
                  {rows(whole ? [target] : shown)}
                  {!whole && !shown.length && (
                    <p>
                      {filter && !plan.only ? 'Bu kesitte eşleşme yok. Başka bir ad veya konum deneyin.' : display
                        ? 'Bu düzlemde etiketli yapı yok. Kesit konumunu değiştirin.'
                        : 'Kesit hazırlanıyor…'}
                    </p>
                  )}
                  {plan.only && <p>{target.detail}</p>}
                </>
              ) : (
                <>
                  {systems.map((t) => (
                    <div className="lab-item" key={t.id}>
                      <button onClick={() => toggle(t.id)}>
                        <img src={t.icon} alt="" />
                        <span>{t.title}</span>
                      </button>
                      {eye(t.id, t.title)}
                    </div>
                  ))}
                </>
              )}
            </div>
            {!!plan.hidden.length && !plan.only && (
              <button className="lab-unhide" onClick={() => commit({ ...plan, hidden: [] })}>
                <Eye size={15} />
                Tümünü göster
              </button>
            )}
          </section>
          <button className="lab-note" onClick={() => setMenu('help')}>
            <Info size={14} />
            Eğitim modeli · Klinik kullanım için değildir.
          </button>
        </aside>
      )}
      {menu === 'practice' && display ? (
        <SectionPractice display={display} meshes={data.meshes} parts={parts} Highlight={Highlight}
          caption={whole ? 'Tam model' : `${flat ? '2D' : '3D'} · ${axisTitle[cut.axis]} · ${position}`}
          close={() => setMenu(null)} />
      ) : menu === 'linked' ? (
        <LinkedSlices data={data} plan={plan} structures={parts} close={() => setMenu(null)} open={(plane) => {
          commit({ ...plan, cuts: [plane], thick: 0 })
          setView(camera(plane.n))
          setFlat(true)
          setTool('hand')
          setMenu(null)
        }} />
      ) : menu && (
        <div
          className="lab-mask"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMenu(null)
          }}
        >
          <div
            className="lab-pop scroll-area"
            role="dialog"
            onKeyDown={e => stepResult(e, 'input, .lab-item > button:first-child')}
            aria-label={menu === 'help' ? 'Laboratuvar rehberi' : 'Yapı seç'}
          >
            <Button label="Kapat" action={() => setMenu(null)}>
              <X />
            </Button>
            {menu === 'choose' ? (
              <>
                <h2>Yapı seç</h2>
                <label>
                  <Search size={17} />
                  <input
                    autoFocus
                    value={find}
                    onChange={(e) => setFind(e.target.value)}
                    spellCheck={false}
                    enterKeyHint="search"
                    placeholder="Türkçe veya Latince ara"
                    aria-label="Yapı ara"
                    onKeyDown={(e) => {
                      if (!e.nativeEvent.isComposing && e.key === 'Enter' && results[0]) changeTarget(results[0].id, plan.only)
                    }}
                  />
                </label>
                <div className="lab-list scroll-area" key={find}>
                  {choices?.suggested && <div role="status" className="ac-hit-label">Yakın eşleşmeler</div>}
                  {rows(results, true)}
                  {!results.length && <p>Eşleşen yapı bulunamadı.</p>}
                </div>
              </>
            ) : (
              <>
                <h2>Kesit Laboratuvarı</h2>
                <h3>Bir düzey seçin</h3>
                <p>
                  Vücut görünümünde seçtiğiniz yapının düzeyine gidin veya Tek yapı ile yalnızca o yapıyı
                  inceleyin. Bir düzlem düğmesine dokunmak önceki kesitlerin yerine yeni bir kesit açar.
                </p>
                <h3>Kesiti ilerletin</h3>
                <p>
                  Aksiyel düzlem üst ve altı, koronal ön ve arkayı, sagittal sağ ve solu ayırır. Sürgüyle veya ← →
                  tuşlarıyla konumu değiştirin. Yüzdeler modelin o eksendeki boyutuna göredir. L: sol, S: üst, A:
                  ön.
                </p>
                <h3>Otomatik tarama · P</h3>
                <p>
                  <b>Oynat</b> ile kesitleri sırayla izleyin. Seçili yapının sınırlarında tarama yön değiştirir.
                  Vücut görünümünde <b>Tüm vücut</b> seçeneğiyle aralığı genişletebilirsiniz. Okla yönü,
                  hız menüsüyle tempoyu değiştirin. Duraklatmak için P tuşuna basın veya sürgüyü tutun.
                  <b> Bitti</b> son kesiti açık bırakır. <b>Geri al</b> taramanın başlangıcına döner.
                </p>
                <h3>Üçlü Kesit</h3>
                <p>
                  Aksiyel, koronal ve sagittal kesitlerde aynı noktayı izlemek için işareti sürükleyin.
                  Küçük bir kesiti büyütüp <b>Kesiti aç</b> ile o düzeyde çalışın. Geri oku, önceki kesimlerinizi
                  değiştirmeden laboratuvara döner.
                </p>
                <h3>Serbest kesim · K</h3>
                <p>
                  Modeli döndürün, Serbest kes aracını açın ve çizgi çekin. Okun gösterdiği bölüm kaldırılır. Altı
                  düzleme kadar kesim ekleyebilir, son kesiti ters çevirebilir veya geri alabilirsiniz. İnce dilim
                  ikinci bir paralel sınır ekler.
                </p>
                <h3>Kesitte ölçüm · M</h3>
                <p>
                  <b>Ölç</b> ile 2D kesitte iki nokta arasındaki mesafeyi veya üç noktanın oluşturduğu açıyı
                  ölçün. Noktaları sürükleyerek düzeltebilirsiniz. Mesafe, tam model boyunun yüzdesidir.
                  <b> Sanal boy</b> girerseniz bu orandan yaklaşık milimetre hesaplanır. Bu, hasta ölçümü değildir.
                </p>
                <p>
                  <b>Bitti</b> işaretleri korur. Kesit değişince ölçümler temizlenir. Çizimleri saklamak için
                  kesiti değiştirmeden önce <b>PNG indir</b> seçeneğini kullanın.
                </p>
                <h3>Dokuları inceleyin</h3>
                <p>
                  3D Model’de kesiti döndürerek boşlukların içine bakın. Kalpte kapakları ve kordonları,
                  midede iç duvar kıvrımlarını, böbrekte piramitleri inceleyin. Adını görmek için yapıya dokunun.
                  2D Kesit’te yalnızca düzlemin kestiği dokular görünür, boşluklar koyu renkle gösterilir.
                </p>
                <h3>Doku merceği · B</h3>
                <p>
                  <b>Mercek</b> ile kesite dokunun veya işareti sürükleyin. Yakın görünümü 2, 4 ya da 8 kat
                  büyütün. İnce ayar için yön tuşlarını kullanın. <b>Bilgi</b> seçtiğiniz yapıyı ve varsa iç
                  katmanını açıklar. Kartı kapatınca aynı noktadan devam edebilirsiniz.
                </p>
                <h3>Kesitte bul · T</h3>
                <p>
                  Seçtiğiniz düzlemin kestiği yapılara dokunarak kendinizi sınayın. İşareti sürükleyin veya
                  yön tuşlarını kullanın. İnce ayar için Shift tuşunu basılı tutun. Yanlış yanıtta
                  <b> İşaretiniz</b> ve <b>Doğru yanıt</b> arasında geçiş yaparak iki yapıyı karşılaştırın.
                  Test sonunda yanlışlarınızı aynı kesitte tekrar deneyebilirsiniz.
                </p>
                <p>
                  İç yapılar ve doku desenleri eğitim için modellenmiştir. Bunlar gerçek hasta görüntüleri
                  değildir ve tüm anatomik ayrıntıları göstermez.
                </p>
                <small>{data.meta.license} · Uyarlanmış eğitim modeli.</small>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
export default function SectionLab(props: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [data, setData] = useState<Source | null>(null)
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    let ignore = false
    geometry(props.side)
      .then((value) => {
        if (!ignore) setData(value)
      })
      .catch(() => {
        if (!ignore) setFailed(true)
      })
    return () => {
      ignore = true
    }
  }, [retry, props.side])
  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-label="Kesit Laboratuvarı"
      className="section-lab"
      onCancel={props.close}
    >
      {data ? (
        <Studio data={data} {...props} />
      ) : (
        <>
          <Button className="lab-boot-close" label="Laboratuvarı kapat" action={props.close}>
            <X />
          </Button>
          <div className="lab-wait">
            {failed ? (
              <>
                <span>Model yüklenemedi.</span>
                <button
                  onClick={() => {
                    setFailed(false)
                    setRetry((n) => n + 1)
                  }}
                >
                  Yeniden dene
                </button>
              </>
            ) : (
              <>
                <LoaderCircle className="animate-spin" />
                3D model hazırlanıyor…
              </>
            )}
          </div>
        </>
      )}
    </dialog>
  )
}
