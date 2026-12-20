// Edits live in the local coordinates of each skin of the specimen, independent
// of the viewing angle, zoom, animation and display resolution.
export type Point = { x: number; y: number }
export type Side = 1 | -1
export type Cut = { path: Point[]; side: Side; length: number; gap: number; depth: number; fluid: number; stitches: number[] }
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
export const sealed = (cut: Cut) => cut.stitches.length > 0 && cut.stitches.every(v => v === 1)
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => t * t * (3 - 2 * t)
const widthOf = (cut: Cut) => Math.min(cut.length * 0.35, 205) * cut.gap / 100

// Resample freehand paths at even arc-length intervals. This keeps the
// deformation continuous and spaces thread anchors independent of draw speed.
export function incision(points: Point[], gap = 58, side: Side = 1): Cut {
  const path = points.map((p, i) => {
    if (!i || i === points.length - 1) return p
    const a = points[i - 1], b = points[i + 1]
    return { x: (a.x + 2 * p.x + b.x) / 4, y: (a.y + 2 * p.y + b.y) / 4 }
  })
  const lengths = [0]
  for (let i = 1; i < path.length; i++) lengths.push(lengths[i - 1] + distance(path[i], path[i - 1]))
  const length = lengths[lengths.length - 1]
  const count = clamp(Math.ceil(length / 17), 4, 88)
  let j = 1
  const sampled = Array.from({ length: count + 1 }, (_, i) => {
    const target = length * i / count
    while (j < lengths.length - 1 && lengths[j] < target) j++
    const v = (target - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1)
    const a = path[j - 1], b = path[j] ?? a
    return { x: mix(a.x, b.x, v), y: mix(a.y, b.y, v) }
  })
  return { path: sampled, side, length, gap, depth: 68, fluid: 1, stitches: Array(clamp(Math.round(length / 78), 2, 10)).fill(0) }
}

export function anchor(cut: Cut, u: number) {
  const t = clamp(u) * (cut.path.length - 1)
  const i = Math.min(cut.path.length - 2, Math.floor(t))
  const a = cut.path[i], b = cut.path[i + 1]
  const len = distance(a, b) || 1
  return { x: mix(a.x, b.x, t - i), y: mix(a.y, b.y, t - i), nx: (a.y - b.y) / len, ny: (b.x - a.x) / len }
}

export function nearest(cuts: Cut[], point: Point & { side: Side }, thread = false) {
  let best = Infinity, hit: { index: number; t: number; slot: number } | undefined
  cuts.forEach((cut, index) => {
    if (point.side !== cut.side || sealed(cut)) return
    let near = Infinity, u = 0
    cut.path.forEach((p, i) => {
      const d = distance(p, point)
      if (d < near) { near = d; u = i / (cut.path.length - 1) }
    })
    if (near > widthOf(cut) + 90) return
    if (thread) {
      cut.stitches.forEach((v, slot) => {
        if (v) return
        const t = (slot + 0.5) / cut.stitches.length
        const d = distance(point, anchor(cut, t))
        if (d < best) { best = d; hit = { index, t, slot } }
      })
    } else if (near < best) { best = near; hit = { index, t: u, slot: -1 } }
  })
  return hit
}

// The field projection changed the mesh layout. Keep cached plates and meshes
// on the same revision; load a hashed, bundled copy only if a file fails.
const backups = import.meta.glob<string>('../../public/theatre/*.{bin,webp}', { query: '?url&inline', import: 'default' })
export async function modelAsset<T>(file: string, read: (src: string) => Promise<T>): Promise<T> {
  const path = `/theatre/${file}`
  try {
    return await read(`${path}?v=2`)
  } catch (error) {
    const backup = backups[`../../public${path}`]
    if (!backup) throw error
    return read(await backup())
  }
}

function texture(path: string) {
  return modelAsset(path + '.webp', src => new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error(`Doku yüklenemedi: ${path}`))
    image.src = src
  }))
}

// Store the signed distance to the opening on a small grid. A segment's
// local radius tapers at either end, and pinches down at each tied stitch.
// Taking the union here allows intersecting, curved cuts without masks stacking.
class Field {
  readonly step = 4
  readonly w: number
  readonly h: number
  readonly edge: Float32Array
  readonly spread: Float32Array
  readonly depth: Float32Array
  readonly fluid: Float32Array
  private readonly d2: Float32Array
  private readonly along: Float32Array
  constructor(w: number, h: number) {
    this.w = Math.ceil(w / this.step) + 2
    this.h = Math.ceil(h / this.step) + 2
    const size = this.w * this.h
    this.edge = new Float32Array(size)
    this.spread = new Float32Array(size)
    this.depth = new Float32Array(size)
    this.fluid = new Float32Array(size)
    this.d2 = new Float32Array(size)
    this.along = new Float32Array(size)
  }
  build(cuts: Cut[]) {
    this.edge.fill(-100)
    this.spread.fill(0)
    this.depth.fill(0)
    this.fluid.fill(0)
    for (const cut of cuts) this.apply(cut)
  }
  private apply(cut: Cut) {
    const { d2, along, step, w, h, edge, spread } = this
    const { path, stitches } = cut
    const r = sealed(cut) ? 0 : widthOf(cut)
    const bound = (r + 90) / step
    d2.fill(Infinity)
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1], b = path[j]
      const ax = a.x / step, ay = a.y / step, bx = b.x / step, by = b.y / step
      const dx = bx - ax, dy = by - ay, inv = 1 / (dx * dx + dy * dy || 1)
      const left = Math.max(0, Math.floor(Math.min(ax, bx) - bound))
      const right = Math.min(w, Math.ceil(Math.max(ax, bx) + bound))
      const top = Math.max(0, Math.floor(Math.min(ay, by) - bound))
      const bottom = Math.min(h, Math.ceil(Math.max(ay, by) + bound))
      for (let y = top; y < bottom; y++) {
        const v = y - ay
        for (let x = left, k = y * w + left; x < right; x++, k++) {
          const u = x - ax
          const t = clamp((u * dx + v * dy) * inv)
          const dist = (u - t * dx) ** 2 + (v - t * dy) ** 2
          if (dist < d2[k]) { d2[k] = dist; along[k] = (j - 1 + t) / (path.length - 1) }
        }
      }
    }
    for (let k = 0; k < d2.length; k++) {
      if (d2[k] === Infinity) continue
      const t = along[k]
      let openness = 1
      for (let i = 0; i < stitches.length; i++) {
        if (!stitches[i]) continue
        const dist = Math.abs(t * stitches.length - i - 0.5)
        openness = Math.min(openness, 1 - stitches[i] * (1 - ease(clamp((dist - 0.48) / 0.77))))
      }
      const tension = 1 + 0.021 * Math.sin(t * 29) + 0.013 * Math.sin(t * 57)
      const radius = 2.3 + r * Math.pow(4 * t * (1 - t), 0.87) * openness * tension
      const f = radius - Math.sqrt(d2[k]) * step
      if (f > edge[k]) {
        edge[k] = f; spread[k] = radius
        this.depth[k] = cut.depth / 100
        // Clear the fluid progressively along the aspirator's path.
        this.fluid[k] = ease(clamp((cut.fluid - 0.8 * (1 - t)) * 5)) * openness
      }
    }
  }

  // Outer lips lift under traction; the exposed layer sinks below the surface.
  // As each knot tightens, the local radius falls and both edges return together.
  relief(x: number, y: number, thickness: number) {
    const a = x / this.step, b = y / this.step, k = (a | 0) + (b | 0) * this.w
    if (this.edge[k] < -75 || !thickness) return 0
    const u = a - (a | 0), v = b - (b | 0)
    const d = mix(mix(this.edge[k], this.edge[k + 1], u), mix(this.edge[k + this.w], this.edge[k + this.w + 1], u), v)
    const r = this.spread[k], lip = Math.min(thickness * 0.08, 14, r * 0.25) * clamp(1 + d / 65) ** 2
    const wall = Math.min(27, r * 0.34 + 5)
    const recess = this.depth[k] * Math.min(thickness * 0.46, 145, 6 + r * 2.1)
    return mix(lip, -recess, ease(clamp((d + 3) / (wall + 7))))
  }
}

function pixels(source: HTMLImageElement, w: number, h: number, rim?: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  // Extend the common rim behind transparent texels. A grazing view then
  // interpolates between the two skins, rather than sampling black pixels.
  if (rim) ctx.drawImage(rim, 0, 0, w, h)
  ctx.drawImage(source, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h)
  canvas.width = 0 // Release the temporary surface before decoding the next layer.
  return data
}

// Interactive pass at half resolution while a tool is moving. Once at rest,
// resolve the same surface at full plate resolution, including cut-wall shading.
class Surface {
  private readonly outer: ImageData
  private readonly registered: ImageData
  private readonly rear: ImageData
  private readonly inner: Uint8ClampedArray
  private readonly depth: Uint8ClampedArray
  private readonly frame: ImageData
  private rearFrame?: ImageData
  private readonly canvas: HTMLCanvasElement
  private readonly ratio: number
  constructor(front: HTMLImageElement, rear: HTMLImageElement, inside: HTMLImageElement, depth: HTMLImageElement, registered: HTMLImageElement, ratio: number) {
    this.ratio = ratio
    this.canvas = document.createElement('canvas')
    const w = this.canvas.width = Math.ceil(front.width * ratio)
    const h = this.canvas.height = Math.ceil(front.height * ratio)
    this.outer = pixels(front, w, h, rear)
    this.registered = pixels(registered, w, h)
    this.rear = pixels(rear, w, h)
    this.inner = pixels(inside, w, h).data
    this.depth = pixels(depth, w, h).data
    this.frame = new ImageData(w, h)
  }
  contains(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.frame.width && y < this.frame.height &&
      this.depth[(Math.floor(x) + Math.floor(y) * this.frame.width) * 4] > 4
  }
  draw(side: Side, field: Field, cuts: Cut[], inSitu: boolean) {
    const sheet = side < 0 ? this.rear : inSitu ? this.registered : this.outer
    if (!cuts.length) return sheet
    const outer = sheet.data
    const { inner, depth, ratio } = this
    const frame = side > 0 ? this.frame : this.rearFrame ??= new ImageData(sheet.width, sheet.height)
    const { data: out, width: w, height: h } = frame
    const { edge: f, spread, step, w: stride } = field
    const grid = step * ratio
    out.set(outer)
    for (let y = 0, i = 0; y < h; y++) {
      const row = Math.floor(y / grid) * stride, v = y / grid - Math.floor(y / grid)
      for (let x = 0; x < w; x++, i += 4) {
        if (!outer[i + 3]) continue
        const k = row + Math.floor(x / grid)
        if (f[k] < -78) continue
        const u = x / grid - Math.floor(x / grid)
        const a = f[k], b = f[k + 1], c = f[k + stride], d = f[k + stride + 1]
        const dist = mix(mix(a, b, u), mix(c, d, u), v)
        const radius = mix(mix(spread[k], spread[k + 1], u), mix(spread[k + stride], spread[k + stride + 1], u), v)
        const wall = Math.min(18, radius * 0.29 + 1.25)
        const layer = field.depth[k]
        const dx = mix(b - a, d - c, v), dy = mix(c - a, d - b, u)
        const length = Math.sqrt(dx * dx + dy * dy) || 1
        const nx = dx / length, ny = dy / length
        const lit = (nx * 0.56 + ny * 0.83) * 0.5 + 0.5
        const texture = ((outer[i + 1] * 7 + inner[i + 2] * 3 + i) & 31) / 32 - 0.5
        const grain = clamp((outer[i + 1] - outer[Math.max(0, i - 7)]) / 52, -1, 1)
        const z = dist / Math.max(1, length / step) + texture * 0.74 + grain * 0.82
        if (z < 0) {
          // Stretch the membrane around the curved lip, preserving the silhouette.
          const fold = Math.max(0, 1 + z / 74) ** 2
          const shift = Math.min(40, radius * 0.82, depth[i] * 0.76) * fold * ratio
          const xx = clamp(x + nx * shift, 0, w - 2), yy = clamp(y + ny * shift, 0, h - 2)
          const ix = Math.floor(xx), iy = Math.floor(yy), tx = xx - ix, ty = yy - iy
          const j = (iy * w + ix) * 4
          const rim = Math.max(0, 1 + z / 8)
          const light = 1 + fold * (0.33 * lit - 0.15) - 0.27 * rim ** 3
          const shine = (0.28 + lit) * (1 + texture + grain * 0.66) * Math.max(0, 1 - Math.abs(z + 3) / 3) ** 2 * 64
          for (let m = 0; m < 3; m++) {
            const t = j + m
            const color = mix(mix(outer[t], outer[t + 4], tx), mix(outer[t + w * 4], outer[t + w * 4 + 4], tx), ty)
            out[i + m] = color * light + shine
          }
        } else if (z < wall) {
          // A fibrous wall and a glistening rim above the darker contact shadow.
          const t = z / wall
          const fibre = Math.sin(z * 1.23 + 0.08 * x + 0.11 * y + 2 * texture)
          const light = (1.12 - t * 0.6) * (0.78 + lit * 0.45 + texture * 0.43 + fibre * 0.09 + grain * 0.22)
          const shine = Math.max(0, 1 - t * 6) * (19 + lit * 47)
          out[i] = (93 + outer[i] * 0.47) * light + shine
          out[i + 1] = (27 + outer[i + 1] * 0.47) * light + shine * 0.82
          out[i + 2] = (28 + outer[i + 2] * 0.41) * light + shine * 0.76
        } else {
          const light = 0.43 + 0.49 * ease(clamp((z - wall) / (13 + lit * 28)))
          const reveal = ease(clamp((layer - 0.16) / 0.56))
          const fibre = texture * 26 + Math.sin(z * 1.6 + x * 0.2) * 6 + grain * 14
          // A thin, glossy meniscus tracks the moving cut, not the camera.
          const fluid = field.fluid[k]
          const edge = 23 * fluid - (z - wall) + 4 * Math.sin(0.053 * (x + y) / ratio) + grain
          const film = fluid * ease(clamp((edge + 7) / 16))
          const glint = film * (23 + 145 * lit) * clamp(1 - Math.abs(edge - 4) / 2.5) ** 2 * (1 + 1.6 * texture)
          out[i] = mix(mix(156 + fibre, inner[i], reveal), 123 + fibre, film) * light + glint
          out[i + 1] = mix(mix(57 + fibre, inner[i + 1] * 0.89, reveal), 22 + fibre * 0.5, film) * light + glint
          out[i + 2] = mix(mix(48 + fibre, inner[i + 2] * 0.87, reveal), 27 + fibre * 0.48, film) * light + glint
        }
      }
    }
    if (!cuts.some(c => c.stitches.some(Boolean))) return frame
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })!
    ctx.putImageData(frame, 0, 0)
    ctx.save()
    ctx.scale(ratio, ratio)
    for (const cut of cuts) thread(ctx, cut)
    ctx.restore()
    return ctx.getImageData(0, 0, w, h)
  }
}

function thread(ctx: CanvasRenderingContext2D, cut: Cut) {
  cut.stitches.forEach((tight, i) => {
    if (!tight) return
    const t = (i + 0.5) / cut.stitches.length
    const p = anchor(cut, t), reach = 21 + Math.sin(7.8 * i) * 2.5 + widthOf(cut) * (1 - tight) * Math.sin(t * Math.PI)
    ctx.save()
    ctx.translate(p.x, p.y)
    ctx.rotate(Math.atan2(p.ny, p.nx) + 0.12 * Math.sin(i * 15))
    ctx.fillStyle = '#501d1f'
    for (const x of [-reach, reach]) {
      ctx.beginPath(); ctx.ellipse(x, 0, 5, 3.5, 0.35, 0, Math.PI * 2); ctx.fill()
    }
    ctx.beginPath()
    ctx.moveTo(-reach, 0)
    ctx.quadraticCurveTo(0, -6 - (1 - tight) * 34, reach, 0)
    ctx.bezierCurveTo(reach - 3, 8, reach - 15, -9, reach - 6, -5)
    ctx.quadraticCurveTo(reach, -6, reach + 8, -15 + 5 * Math.sin(i * 3.6))
    ctx.moveTo(reach - 5, -2); ctx.quadraticCurveTo(reach + 4, 4, reach + 12, 6 + 5 * Math.cos(i * 4.9))
    ctx.lineWidth = 3.15; ctx.lineCap = 'round'; ctx.strokeStyle = '#081627'
    ctx.shadowColor = '#180b0cd9'; ctx.shadowBlur = 2; ctx.shadowOffsetY = 2.4; ctx.stroke()
    ctx.shadowColor = 'transparent'; ctx.translate(0, -0.8); ctx.strokeStyle = '#6b94b5'; ctx.lineWidth = 0.95; ctx.stroke()
    ctx.restore()
  })
}

export class Tissue {
  readonly width: number
  readonly height: number
  private readonly field: Field
  private readonly quick: Surface
  private readonly full: Surface
  readonly inside: HTMLImageElement
  readonly bed: HTMLImageElement
  private constructor(front: HTMLImageElement, rear: HTMLImageElement, inside: HTMLImageElement, depth: HTMLImageElement, registered: HTMLImageElement, bed: HTMLImageElement) {
    this.inside = inside
    this.bed = bed
    this.width = front.width
    this.height = front.height
    this.field = new Field(this.width, this.height)
    this.full = new Surface(front, rear, inside, depth, registered, 1)
    this.quick = new Surface(front, rear, inside, depth, registered, 0.5)
  }
  static async load(id: string) {
    const [outer, rear, inner, depth, registered, bed] = await Promise.all([texture(id), texture(id + '-back'), texture(id + '-inside'), texture(id + '-depth'), texture(id + '-surface'), texture(id + '-field')])
    return new Tissue(outer, rear, inner, depth, registered, bed)
  }
  hit(p: Point) { return this.full.contains(p.x, p.y) }
  section() { return pixels(this.inside, this.width, this.height) }
  relief(x: number, y: number, thickness: number) { return this.field.relief(x, y, thickness) }
  paint(side: Side, cuts: Cut[], fast: boolean, inSitu: boolean) {
    this.field.build(cuts)
    const surface = fast && cuts.length ? this.quick : this.full
    return surface.draw(side, this.field, cuts, inSitu)
  }
}
