// Local section renderer. The atlas meshes are already decoded by the viewer.
// Keeping the depth, part ID and cut faces together makes the slice, labels and
// picking agree, including on devices without WebGL stencil buffers.
import {
  add,
  basis,
  dot,
  limit,
  onScreen,
  range,
  type Bounds,
  type Marker,
  type Picture,
  type Plane,
  type Scene,
  type SectionMesh,
} from './sections'
import type { V3 } from './geometry'
import { embeddedIn, mm, readTissues, tissueOf, type SectionLayer } from './section-tissues'
import { cutPigment, distances, noise, prepareMaps, surfaceTexture } from './section-shade'

type Block = SectionLayer & Bounds & {
  code: number; owner: number; kind: number; order: number; band: number
  axis?: V3; material: string; lined: boolean; hollow: boolean; inset: boolean; exposed: boolean
}
type Edge = { p: V3; x: number; y: number; r: number; g: number; b: number; links: Edge[] }
type PlaneView = { plane: Plane; x: number; y: number; z: number; d: number; uv: ReturnType<typeof basis> }
type Crossing = { x: number; r: number; g: number; b: number }
let model: Block[] = []
let original: SectionMesh[] = []
let tissueNames: string[] = []
let pts = new Float32Array(),
  projected = new Float32Array()
const outside = new Uint16Array(65536)
function setup(source: SectionMesh[]) {
  original = source
}

// Materials load only when the lab opens. Both the interactive renderer and
// the three linked slices run this exact same code off the main thread.
export async function loadMaterials() {
  const { maps, meshes, directions } = await readTissues(original)
  prepareMaps(maps)
  original = []
  tissueNames = ['']
  const cavities = new Set(['chamber', 'lumen', 'collecting', 'ventricle', 'bronchus', 'vessel', 'subarachnoid'])
  const lined = new Set(meshes.filter(m => m.layer && (cavities.has(m.layer) || m.layer === 'spongiosa')).map(m => m.part))
  const heart = meshes.findIndex(m => m.part === 'heart') + 1
  let longest = 0
  model = meshes.map((b, i) => {
    const min: V3 = [1, 1, 1],
      max: V3 = [-1, -1, -1]
    for (let j = 0; j < b.points.length; j++) {
      const axis = j % 3,
        p = b.points[j]
      min[axis] = Math.min(min[axis], p)
      max[axis] = Math.max(max[axis], p)
    }
    longest = Math.max(longest, b.points.length)
    const kind =
      b.system === 'skin'
        ? 1
        : b.system === 'skeleton'
          ? 2
          : b.part === 'lungs' || b.family === 'lungs'
            ? 3
            : b.system === 'muscular' || b.part === 'heart'
              ? 4
              : b.system === 'circulatory' || b.system === 'detail'
                ? 5
                : 6
    // Nested structures such as bronchi and arteries lie on the same plane.
    let order =
      kind === 1
        ? 0
        : kind === 4 && b.part !== 'heart'
          ? 1
          : kind === 3
            ? 2
            : kind === 2
              ? 4
              : kind === 5
                ? 8
                : b.part === 'bronchi'
                  ? 7
                  : b.part === 'spinalcord'
                    ? 9
                    : 3
    if (b.part === 'heart') order = 3.5
    if (b.part === 'white_matter') order = 3.1
    if (b.part === 'callosum' || b.part === 'hypothalamus') order = 3.4
    // The chamber sits behind the myocardium. Solid valve leaflets and cords
    // cross it and must be tested after the cavity, not subtracted from it.
    const layer = b.layer ?? ''
    const bridge = layer === 'papillary' || layer === 'chords' || layer === 'valve'
    if (layer === 'chamber') order -= 0.1
    else if (layer === 'choroid' || layer === 'sinus' || layer === 'deep') order += 0.01
    else if (layer === 'vitreous' || layer === 'pyramids' || layer === 'aqueous') order += 0.02
    else if (layer === 'iris' || layer === 'calyx') order += 0.03
    else if (layer) order += 0.04
    const owner = b.part === 'heart_vessels' ? heart : b.owner ?? i + 1
    const hollow = cavities.has(layer)
    return { ...b, min, max, kind, order, code: i + 1, owner, axis: directions[b.part], material: tissueOf(b),
      hollow, lined: lined.has(b.part), inset: !!layer && !bridge && layer !== 'chamber',
      exposed: !layer || bridge || (hollow && layer !== 'chamber'),
      band: b.title ? tissueNames.push(b.title) - 1 : 0 }
  })
  pts = new Float32Array(longest / 3)
  projected = new Float32Array(longest)
}

// Intersect each triangle with the analytic plane, keying shared points by
// mesh edge. Close only small seams from the quantized/simplified source;
// leave open paths unfilled rather than spanning gaps between organs.
function contours(block: Block, plane: Plane, s: Scene) {
  const { points: p, colors: c, indices: idx } = block
  const hits = new Map<number, Edge>()
  const n = plane.n
  for (let j = 0, i = 0; j < p.length; j += 3, i++) {
    pts[i] = n[0] * p[j] + n[1] * p[j + 1] + n[2] * p[j + 2] - plane.d - 0.00000003
  }
  function edge(i: number, j: number) {
    const key = i < j ? i * 65536 + j : j * 65536 + i
    const known = hits.get(key)
    if (known) return known
    const t = pts[i] / (pts[i] - pts[j]),
      a = 1 - t
    i *= 3
    j *= 3
    const q: V3 = [p[i] * a + p[j] * t, p[i + 1] * a + p[j + 1] * t, p[i + 2] * a + p[j + 2] * t]
    const [x, y] = onScreen(s, q)
    const item: Edge = {
      p: q,
      x,
      y,
      r: c[i] * a + c[j] * t,
      g: c[i + 1] * a + c[j + 1] * t,
      b: c[i + 2] * a + c[j + 2] * t,
      links: [],
    }
    hits.set(key, item)
    return item
  }
  function connect(a: Edge, b: Edge) {
    a.links.push(b)
    b.links.push(a)
  }
  for (let k = 0; k < idx.length; k += 3) {
    const i = idx[k],
      j = idx[k + 1],
      l = idx[k + 2]
    const a = pts[i] < 0,
      b = pts[j] < 0,
      d = pts[l] < 0
    if (a === b && a === d) continue
    if (a === b) connect(edge(l, i), edge(l, j))
    else if (b === d) connect(edge(i, j), edge(i, l))
    else connect(edge(j, i), edge(j, l))
  }
  const ends = Array.from(hits.values()).filter((v) => v.links.length % 2 === 1)
  while (ends.length > 1) {
    const a = ends.pop()!
    let best = 0.0032 ** 2,
      match = -1
    for (let j = 0; j < ends.length; j++) {
      if (a.b > a.r !== ends[j].b > ends[j].r) continue
      const b = ends[j].p
      const d = (b[0] - a.p[0]) ** 2 + (b[1] - a.p[1]) ** 2 + (b[2] - a.p[2]) ** 2
      if (d < best) {
        match = j
        best = d
      }
    }
    if (match >= 0) connect(a, ends.splice(match, 1)[0])
  }
  return hits
}

function rowsOf(nodes: Map<number, Edge>, height: number, outline?: (a: Edge, b: Edge) => void) {
  const rows: Crossing[][] = new Array(height)
  for (const start of nodes.values()) {
    while (start.links.length) {
      let p = start
      const ring = [start]
      while (p.links.length) {
        const next: Edge = p.links.pop()!
        next.links.splice(next.links.indexOf(p), 1)
        if (outline) outline(p, next)
        ring.push(next)
        p = next
        if (p === start) break
      }
      if (p !== start || ring.length < 4) continue
      for (let k = 1; k < ring.length; k++) {
        const a = ring[k - 1],
          b = ring[k]
        const min = Math.max(0, Math.ceil(Math.min(a.y, b.y)))
        const max = Math.min(height, Math.ceil(Math.max(a.y, b.y)))
        for (let y = min; y < max; y++) {
          const t = (y - a.y) / (b.y - a.y)
          ;(rows[y] ||= []).push({
            x: a.x + (b.x - a.x) * t,
            r: a.r + (b.r - a.r) * t,
            g: a.g + (b.g - a.g) * t,
            b: a.b + (b.b - a.b) * t,
          })
        }
      }
    }
  }
  return rows
}

// Cull by half-space and viewport before visiting pixels. Only store the
// winning triangle and barycentric weights; resolve the visible surface once.
function surface(
  s: Scene,
  b: Block,
  near: Float32Array,
  far: Float32Array,
  ids: Uint16Array,
  depth: Float32Array,
  face: Uint32Array,
  weightA: Float32Array,
  weightB: Float32Array,
  aperture?: { stencil: Uint16Array; caps: Uint8Array },
) {
  const { w, h, cx, cy, scale, right, up, front, center } = s
  const rx = range(b, right),
    ry = range(b, up)
  const ox = cx - dot(center, right) * scale,
    oy = cy + dot(center, up) * scale,
    oz = -dot(center, front) * scale
  if (rx.lo * scale + ox > w || rx.hi * scale + ox < 0 || oy - ry.hi * scale > h || oy - ry.lo * scale < 0) return
  const p = b.points,
    idx = b.indices,
    v = projected
  const cuts = s.planes.filter((plane) => range(b, plane.n).hi > plane.d)
  for (let j = 0, i = 0; j < p.length; j += 3, i++) {
    const x = p[j],
      y = p[j + 1],
      z = p[j + 2]
    const a = ox + scale * (x * right[0] + y * right[1] + z * right[2])
    const d = oy - scale * (x * up[0] + y * up[1] + z * up[2])
    v[j] = a
    v[j + 1] = d
    v[j + 2] = oz + scale * (x * front[0] + y * front[1] + z * front[2])
    let code = (a < 0 ? 1 : a >= w ? 2 : 0) | (d < 0 ? 4 : d >= h ? 8 : 0)
    for (let k = 0; k < cuts.length; k++) {
      const { n, d } = cuts[k]
      if (x * n[0] + y * n[1] + z * n[2] > d) code |= 16 << k
    }
    outside[i] = code
  }
  for (let i = 0; i < idx.length; i += 3) {
    if (outside[idx[i]] & outside[idx[i + 1]] & outside[idx[i + 2]]) continue
    const a = idx[i] * 3,
      d = idx[i + 1] * 3,
      f = idx[i + 2] * 3
    const ax = v[a],
      ay = v[a + 1],
      bx = v[d],
      by = v[d + 1],
      fx = v[f],
      fy = v[f + 1]
    const xl = Math.max(0, Math.ceil(Math.min(ax, bx, fx))),
      xr = Math.min(w - 1, Math.max(ax, bx, fx))
    if (xl > xr) continue
    const yl = Math.max(0, Math.ceil(Math.min(ay, by, fy))),
      yr = Math.min(h - 1, Math.max(ay, by, fy))
    if (yl > yr) continue
    const det = (by - fy) * (ax - fx) + (fx - bx) * (ay - fy)
    if (Math.abs(det) < 1e-8) continue
    const ux = (by - fy) / det,
      uy = (fx - bx) / det,
      vx = (fy - ay) / det,
      vy = (ax - fx) / det
    const az = v[a + 2],
      bz = v[d + 2],
      cz = v[f + 2]
    for (let y = yl; y <= yr; y++) {
      let l = (xl - fx) * ux + (y - fy) * uy,
        m = (xl - fx) * vx + (y - fy) * vy
      for (let x = xl, k = y * w + xl; x <= xr; x++, k++, l += ux, m += vx) {
        if (l < 0 || m < 0 || l + m > 1) continue
        if (aperture && aperture.stencil[k] !== b.code) continue
        const z = l * az + m * bz + (1 - l - m) * cz
        if (z < depth[k] || z > near[k] || z < far[k]) continue
        if (aperture) aperture.caps[k] = 0
        depth[k] = z
        ids[k] = b.code
        face[k] = i
        weightA[k] = l
        weightB[k] = m
      }
    }
  }
}

function render(s: Scene): Picture {
  const { w, h, cx, cy, scale, right, up, front, center } = s
  // Keep IDs stable for picking. Only a single specimen uses its isolated side;
  // a whole family, e.g. the rib cage, still needs every triangle on both sides.
  const blocks = s.only ? model.map(b => b.part === s.only && b.isolated ? { ...b, indices: b.isolated } : b) : model
  const count = w * h
  const rgba = new Uint8ClampedArray(4 * count),
    ids = new Uint16Array(count),
    tissue = new Uint8Array(count),
    caps = new Uint8Array(count)
  const depth = new Float32Array(count).fill(-Infinity)
  const triangles = new Uint32Array(rgba.buffer)
  const weightA = new Float32Array(s.flat ? 0 : count),
    weightB = new Float32Array(s.flat ? 0 : count)
  const near = new Float32Array(count).fill(Infinity),
    far = new Float32Array(count).fill(-Infinity)
  const planes: PlaneView[] = s.planes.map((plane) => ({
    plane,
    // A reversed cut exposes the same tissue pattern from the other side.
    uv: basis(plane.n.reduce((a, v) => Math.abs(v) > Math.abs(a) ? v : a) < 0
      ? [-plane.n[0], -plane.n[1], -plane.n[2]] : plane.n),
    x: dot(plane.n, right),
    y: -dot(plane.n, up),
    z: dot(plane.n, front),
    d: (plane.d - dot(plane.n, center)) * scale,
  }))
  // Intersect the viewing rays with all half spaces once, not per triangle.
  for (const a of planes) {
    const z = Math.abs(a.z) < 1e-8 ? 1e-8 : a.z,
      dx = -a.x / z
    for (let y = 0, k = 0; y < h; y++) {
      let val = (a.d + cx * a.x - (y - cy) * a.y) / z
      if (z > 0) for (let x = 0; x < w; x++, k++, val += dx) near[k] = Math.min(near[k], val)
      else for (let x = 0; x < w; x++, k++, val += dx) far[k] = Math.max(far[k], val)
    }
  }
  const embedded = new Set<number>()
  const available = blocks.filter((b) => {
    if (!s.only) return b.system !== 'detail'
    if (!b.indices.length) return false
    if (b.part === s.only || b.family === s.only || (s.only === 'heart' && (b.part === 'heart_vessels' || b.part === 'coronary'))) return true
    if (!embeddedIn(s.only, b.part)) return false
    embedded.add(b.code)
    return true
  })
  const visible = (b: Block) =>
    !s.hidden.includes(b.part) && !(b.family && s.hidden.includes(b.family)) && !s.hidden.includes(b.system) && (b.kind !== 1 || !s.hidden.includes('muscular'))
  if (!s.flat)
    for (const b of available) {
      if (!visible(b) || b.kind === 1 || !b.exposed || embedded.has(b.code)) continue
      if (planes.some((a) => range(b, a.plane.n).lo > a.plane.d)) continue
      surface(s, b, near, far, ids, depth, triangles, weightA, weightB)
    }
  const touched = new Set<string>()
  let lowX = 2,
    highX = -2,
    lowY = 2,
    highY = -2
  const active = planes[0]?.plane,
    uv = active && basis(active.n)
  const sorted = [...available].sort((a, b) => a.order - b.order)
  // Build the section as a stencil before resolving it against the 3D depth
  // buffer. Holes then expose the opposite inner wall, not a dark painted disc.
  const stencil = new Uint16Array(count), pigment = new Uint8Array(count)
  for (let k = planes.length - 1; k >= 0; k--) {
    const a = planes[k]
    if (k > 0 && (a.z <= 0.0001 || s.flat)) continue
    stencil.fill(0)
    for (const b of sorted) {
      const r = range(b, a.plane.n)
      if (a.plane.d < r.lo || a.plane.d > r.hi) continue
      const show = visible(b)
      if (!show && (k !== 0 || !b.part)) continue
      const nodes = contours(b, a.plane, s)
      const contained = embedded.has(b.code)
      if (k === 0 && !contained && !b.layer) {
        for (const node of nodes.values()) {
          if (
            planes.length > 1 &&
            planes.some((p, ix) => ix !== 0 && dot(p.plane.n, node.p) > p.plane.d + 0.000001)
          )
            continue
          if (b.part) touched.add(blocks[b.owner - 1].part)
          if (!show) continue
          const x = dot(node.p, uv.right),
            y = dot(node.p, uv.up)
          lowX = Math.min(lowX, x)
          highX = Math.max(highX, x)
          lowY = Math.min(lowY, y)
          highY = Math.max(highY, y)
        }
      }
      if (!show || a.z <= 0.0001 || !nodes.size) continue
      // Some surfaces in the source (e.g. long tubes) are open at the ends.
      // Show actual intersection lines even if a contour cannot be filled.
      const rows = rowsOf(
        nodes,
        h,
        s.flat && !b.layer && !contained
          ? (u, v) => {
              const len = Math.max(1, Math.ceil(Math.max(Math.abs(v.x - u.x), Math.abs(v.y - u.y))))
              for (let t = 0; t <= len; t++) {
                const x = Math.round(u.x + ((v.x - u.x) * t) / len),
                  y = Math.round(u.y + ((v.y - u.y) * t) / len)
                if (x < 0 || y < 0 || x >= w || y >= h) continue
                const j = y * w + x
                if (far[j] > 0.01 || near[j] < -0.01) continue
                stencil[j] = b.code
                pigment[j] = b.kind === 5 ? u.b : u.g
              }
            }
          : undefined,
      )
      for (let y = 0; y < h; y++) {
        const row = rows[y]
        if (!row) continue
        // The model groups vessels of different pigments in the same block.
        // Preserve independent closed contours where their projections overlap.
        if (b.system === 'circulatory' || b.system === 'detail') {
          row.sort((a, b) => Number(a.b > a.r) - Number(b.b > b.r) || a.x - b.x)
        } else row.sort((a, b) => a.x - b.x)
        // Even-odd fill preserves already hollow parts of the outer shell.
        for (let j = 1; j < row.length; j += 2) {
          const l = row[j - 1],
            r = row[j],
            begin = Math.max(0, Math.ceil(l.x)),
            end = Math.min(w, Math.ceil(r.x))
          for (let x = begin, i = y * w + begin; x < end; x++, i++) {
            if (contained || b.inset) {
              const below = blocks[stencil[i] - 1]
              if (!below) continue
              if (b.inset ? below.owner !== b.owner : below.part !== s.only && below.family !== s.only && !embedded.has(below.code)) continue
            }
            const t = (x - l.x) / (r.x - l.x)
            stencil[i] = b.code
            pigment[i] = b.kind === 5 ? l.b * (1 - t) + r.b * t : l.g * (1 - t) + r.g * t
          }
        }
      }
    }
    if (a.z <= 0.0001) continue
    // In an isolated lung, kidney or liver, only look down the vessels and
    // bronchi where the cut has actually opened them inside the specimen.
    if (!s.flat) for (const code of embedded) {
      const b = blocks[code - 1]
      if (!b.hollow) continue
      const r = range(b, a.plane.n)
      if (a.plane.d >= r.lo && a.plane.d <= r.hi)
        surface(s, b, near, far, ids, depth, triangles, weightA, weightB, { stencil, caps })
    }
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!stencil[i]) continue
      const z = (a.d - (x - cx) * a.x - (y - cy) * a.y) / a.z
      if (z < far[i] - 0.01 || z < depth[i] - 0.01 || z > near[i] + 0.01) continue
      const b = blocks[stencil[i] - 1]
      const contained = embedded.has(b.code)
      if (contained && k === 0) touched.add(b.part)
      if (!s.flat && b.hollow && (!contained || ids[i] === b.code)) {
        // Store how far below the cut this surface is for cavity shading.
        if (ids[i]) tissue[i] = limit((z - depth[i]) * mm / scale * 5, 0, 255)
        continue
      }
      if (b.kind === 1 && s.hidden.length && !s.flat && ids[i]) continue
      ids[i] = b.code
      depth[i] = z
      caps[i] = k + 1
      rgba[4 * i + 1] = pigment[i]
    }
  }
  const corners: number[][] = []
  if (active && highX > lowX && highY > lowY) {
    const pad = Math.max(highX - lowX, highY - lowY) * 0.065
    const origin: V3 = [active.d * active.n[0], active.d * active.n[1], active.d * active.n[2]]
    for (const u of [lowX - pad, highX + pad])
      for (const v of [lowY - pad, highY + pad]) {
        corners.push(onScreen(s, add(add(origin, uv.right, u), uv.up, v)).slice(0, 2))
      }
  }
  const stats = blocks.map(() => ({ x: 0, y: 0, area: 0, weight: 0, d: Infinity, bestX: 0, bestY: 0 }))
  // Clipping is finished. Reuse the two ray buffers rather than allocating two
  // more full-resolution float images on mobile.
  const edgeField = near, relief = far
  const unit = mm / scale, lod = unit < 0.12 ? 0 : unit < 0.27 ? 1 : unit < 0.6 ? 2 : 3
  if (active) {
    distances(edgeField, ids, caps, w)
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
      if (!caps[i]) continue
      const plane = planes[caps[i] - 1], u = (x - cx) * unit, v = (cy - y) * unit, d = depth[i] * unit
      const px = center[0] * mm + right[0] * u + up[0] * v + front[0] * d
      const py = center[1] * mm + right[1] * u + up[1] * v + front[1] * d
      const pz = center[2] * mm + right[2] * u + up[2] * v + front[2] * d
      const dist = edgeField[i] * unit / Math.max(0.36, Math.sqrt(plane.z))
      relief[i] = cutPigment(rgba, i * 4, blocks[ids[i] - 1], plane.uv, px, py, pz, dist, lod, s.fine)
    }
  }
  // A small deferred studio-lighting pass, with contact shading in screen space
  // and a finer, matte finish for exposed sections. Noise is tied to the model.
  const radius = limit(scale * 0.004, 4, 24)
  const taps: { x: number; y: number; r: number }[] = []
  if (s.fine && !s.flat)
    for (let j = 0; j < 10; j++) {
      const rad = 1.5 + radius * (j / 9) ** 1.6 * 1.7,
        x = Math.round(Math.sin(j * 2.4) * rad),
        y = Math.round(Math.cos(j * 2.4) * rad)
      taps.push({ x, y, r: Math.hypot(x, y) })
    }
  let total = 0
  for (let y = 0, i = 0; y < h; y++)
    for (let x = 0; x < w; x++, i++) {
      if (!ids[i]) continue
      const b = blocks[ids[i] - 1],
        k = 4 * i,
        face = caps[i],
        z = depth[i]
      const rec = stats[b.owner - 1],
        weight = face === 1 && !b.hollow ? 7 : 1
      rec.x += x * weight
      rec.y += y * weight
      rec.weight += weight
      rec.area++
      if (b.kind !== 1) total++
      let nx, ny, nz, red, green, blue
      if (face) {
        const q = planes[face - 1]
        nx = q.x
        ny = -q.y
        nz = q.z
        // Light the fine relief and rounded, moist margins of the cut. Never
        // sample across an organ boundary or change the measurement plane.
        if (s.fine) {
          const edge = 0.49 / (1 + (edgeField[i] - 0.5) * unit * 2.3)
          const here = relief[i]
          const bump = Math.min(4, 0.43 / unit)
          const left = ids[i - 1] === b.code && caps[i - 1] === face ? (relief[i - 1] - here) * bump : -edge
          const right = ids[i + 1] === b.code && caps[i + 1] === face ? (relief[i + 1] - here) * bump : -edge
          const top = ids[i - w] === b.code && caps[i - w] === face ? (relief[i - w] - here) * bump : -edge
          const bottom = ids[i + w] === b.code && caps[i + w] === face ? (relief[i + w] - here) * bump : -edge
          const dx = limit(left - right, -0.6, 0.6), dy = limit(bottom - top, -0.6, 0.6)
          const tangent = dx * nx + dy * ny
          nx += dx - tangent * nx
          ny += dy - tangent * ny
          nz = Math.max(0, nz - tangent * nz)
          const inv = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
          nx *= inv; ny *= inv; nz *= inv
        }
        red = rgba[k]
        green = rgba[k + 1]
        blue = rgba[k + 2]
      } else {
        const j = triangles[i],
          idx = b.indices,
          ns = b.normals,
          col = b.colors
        const A = 3 * idx[j],
          B = 3 * idx[j + 1],
          C = 3 * idx[j + 2],
          u = weightA[i],
          v = weightB[i],
          w = 1 - u - v
        const a = ns[A] * u + ns[B] * v + ns[C] * w
        const c = ns[A + 1] * u + ns[B + 1] * v + ns[C + 1] * w
        const d = ns[A + 2] * u + ns[B + 2] * v + ns[C + 2] * w
        red = col[A] * u + col[B] * v + col[C] * w
        green = col[A + 1] * u + col[B + 1] * v + col[C + 1] * w
        blue = col[A + 2] * u + col[B + 2] * v + col[C + 2] * w
        const scaleN = 1 / Math.sqrt(a * a + c * c + d * d + 0.01)
        nx = (a * right[0] + c * right[1] + d * right[2]) * scaleN
        ny = (a * up[0] + c * up[1] + d * up[2]) * scaleN
        nz = (a * front[0] + c * front[1] + d * front[2]) * scaleN
        if (nz < 0) {
          nx = -nx
          ny = -ny
          nz = -nz
        }
      }
      const key = Math.max(0, 0.38 + 0.62 * (-nx * 0.5 + ny * 0.59 + nz * 0.636))
      const rim = (1 - nz) ** 3
      let occ = 0
      for (let j = 0; j < taps.length; j++) {
        const v = taps[j],
          q = i + v.y * w + v.x
        if (!ids[q] || (face === caps[q] && face)) continue
        const gap = depth[q] - z
        if (gap <= 0.1 || gap > radius * 5) continue
        const shade = Math.max(0, (gap * nz + v.x * nx - v.y * ny) / Math.sqrt(gap * gap + v.r * v.r) - 0.045)
        occ += shade * (1 - gap / (radius * 5))
      }
      const ambient = (1 - Math.min(0.62, occ * 0.15)) * (face ? 1 : 1 / (1 + 0.0046 * tissue[i]))
      const glint = Math.max(0, -0.277 * nx + 0.327 * ny + 0.902 * nz)
      const g2 = glint * glint, g4 = g2 * g2, g8 = g4 * g4, g24 = g8 * g8 * g8, g48 = g24 * g24
      let light, shine
      if (face) {
        const border = 1 / (1 + edgeField[i] * unit * 2.1)
        const wet = b.hollow ? 0.26 : b.kind === 2 ? 0.4 : 1
        light = (0.47 + 0.69 * key) * (1 - 0.17 * border)
        shine = (g24 * 22 + g48 * g48 * 52) * wet + rim * 14
      } else {
        const u = (x - cx) * unit, v = (cy - y) * unit, d = z * unit
        const px = center[0] * mm + right[0] * u + up[0] * v + front[0] * d
        const py = center[1] * mm + right[1] * u + up[1] * v + front[1] * d
        const pz = center[2] * mm + right[2] * u + up[2] * v + front[2] * d
        const texture = surfaceTexture(b, px, py, pz, lod)
        const micro = s.fine ? noise(px * 4 + pz * 2.3, py * 4 - pz * 3.8) : 0
        const wet = b.kind === 2 ? 0.46 : b.hollow || b.part === 'heart' ? 1.38 : 1
        if (b.layer === 'chords' || b.layer === 'valve' || b.layer === 'collecting') {
          red = 233; green = 195; blue = 153
        } else if (b.layer === 'papillary') {
          red = 154; green = 58; blue = 51
        } else if (b.layer === 'ventricle') {
          red = 171; green = 133; blue = 112
        } else if (b.hollow) {
          if (b.layer === 'vessel') { red = 139; green = 51; blue = 49 }
          else if (b.part === 'gallbladder') { red = 144; green = 104; blue = 46 }
          else { red = 203; green = 104; blue = 87 }
        } else if (b.kind === 5) {
          const vein = blue > red
          red = vein ? 112 : 189; green = vein ? 77 : 67; blue = vein ? 107 : 58
        } else if (b.kind === 4 && green < 149) {
          red *= 0.95; green *= 0.8; blue *= 0.85
        }
        green += (b.axis ? 14 : 3.4) * texture
        blue += (b.axis ? 12 : 3.1) * texture
        light = (0.32 + 0.84 * key) * (1 + 0.076 * texture + 0.095 * micro)
        const back = Math.max(0, nx * 0.95 + ny * 0.3)
        shine = (g24 * 25 + g48 * g48 * g24 * 48) * wet * (1 + micro * 1.3 + texture * 0.24) + rim * 29 + back * back * back * back * 19
      }
      tissue[i] = b.band
      rgba[k] = (red * light + shine) * ambient + rim * 5
      rgba[k + 1] = (green * light + shine * 0.95) * ambient + rim * 9
      rgba[k + 2] = (blue * light + shine * 1.02) * ambient + rim * 14
      rgba[k + 3] = 255
    }
  // Choose a real visible pixel near each centroid, never the gap between
  // two paired structures. Use that same buffer for click identification.
  for (let i = 0; i < count; i++) if (ids[i]) ids[i] = blocks[ids[i] - 1].owner
  for (const rec of stats)
    if (rec.weight) {
      rec.x /= rec.weight
      rec.y /= rec.weight
    }
  for (let y = 0, i = 0; y < h; y += 2, i = y * w)
    for (let x = 0; x < w; x += 2, i += 2) {
      if (!ids[i]) continue
      const q = stats[ids[i] - 1]
      const distance = (q.x - x) ** 2 + (q.y - y) ** 2 + (caps[i] === 1 ? 0 : q.area)
      if (distance < q.d) {
        q.d = distance
        q.bestX = x
        q.bestY = y
      }
    }
  const markers: Marker[] = []
  for (const [i, q] of stats.entries()) {
    if (q.d < Infinity && blocks[i].part && q.area > count * 0.0004)
      markers.push({ id: blocks[i].part, x: q.bestX, y: q.bestY, area: q.weight })
  }
  return { width: w, height: h, rgba, ids, tissue, tissueNames, markers, crossed: Array.from(touched), corners, empty: total === 0 }
}

let ready: Promise<void>
self.onmessage = async (e: MessageEvent<{ source?: SectionMesh[]; scene?: Scene }>) => {
  // Detail tiles reply directly to the lens, independently of the scene queue.
  const reply = e.ports[0] ?? self
  try {
    if (e.data.source) {
      setup(e.data.source)
      ready = loadMaterials()
    }
    await ready
    if (e.data.scene) {
      const result = render(e.data.scene)
      reply.postMessage(result, { transfer: [result.rgba.buffer, result.ids.buffer, result.tissue.buffer] })
    }
  } catch (error) {
    console.error('Kesit:', error)
    if (e.data.scene) reply.postMessage({ error: true })
  }
}
