import { clamp, modelAsset, Tissue, type Cut, type Point, type Side } from './tissue'

export type Contact = Point & { side: Side }
export type Angle = { yaw: number; pitch: number }
const tau = 2 * Math.PI
const dot = (v: number) => v * v

// Each specimen is a closed triangle mesh with a common rim. Positions and UVs
// are registered to the same units as the existing landmarks and instrument paths.
class Skin {
  readonly base: Float32Array
  readonly z: Float32Array
  readonly normals: Float32Array
  readonly projected: Float32Array
  readonly side: Side
  color!: ImageData
  cuts?: Cut[]
  quick = false
  constructor(count: number, side: Side) {
    this.side = side
    this.base = new Float32Array(count)
    this.z = new Float32Array(count)
    this.normals = new Float32Array(3 * count)
    this.projected = new Float32Array(5 * count)
  }
}

// The software depth buffer is also the tool's contact map. This keeps the
// procedure interactive on phones and in webviews without a WebGL context.
export class OperativeModel {
  readonly width: number
  readonly height: number
  readonly span: number
  readonly aperture: number
  readonly tissue: Tissue
  private readonly id: string
  private readonly u: Float32Array
  private readonly v: Float32Array
  private readonly registered: Float32Array
  private readonly tether: Float32Array
  private inSitu = false
  private readonly indices: Uint16Array
  private readonly front: Skin
  private readonly rear: Skin
  private readonly skin: Skin[]
  private context?: CanvasRenderingContext2D
  private image!: ImageData
  private depth!: Float32Array
  private contacts!: Int32Array
  private angle: Angle = { yaw: 0, pitch: 0 }
  private tip: Point | undefined
  private pressing = false
  private motion = 0
  private frame = 0
  private dirty = false
  private last = 0
  private phase = 0
  private elapsed = 0
  private onMotion?: (seconds: number) => void
  private renderSize = 0
  private motionLimit = 1280
  private slowFrames = 0

  static async load(id: string) {
    const [tissue, mesh] = await Promise.all([
      Tissue.load(id),
      modelAsset(`${id}-mesh.bin`, async src => {
        const response = await fetch(src)
        if (!response.ok) throw new Error('Cerrahi model yüklenemedi')
        const binary = await response.arrayBuffer()
        const [count, indices] = new Uint32Array(binary, 0, 2)
        if (!count || !indices || 8 + 12 * count + 2 * indices !== binary.byteLength) throw new Error('Geçersiz model')
        return binary
      }),
    ])
    return new OperativeModel(id, tissue, mesh)
  }
  private constructor(id: string, tissue: Tissue, binary: ArrayBuffer) {
    this.tissue = tissue
    this.width = tissue.width
    this.height = tissue.height
    this.id = id
    this.span = Math.ceil(1.32 * Math.max(this.width, this.height))
    this.aperture = this.height * 1.06
    const [count, indices] = new Uint32Array(binary, 0, 2)
    const positions = new Int16Array(binary, 8, 4 * count)
    this.indices = new Uint16Array(binary, 8 + 8 * count, indices)
    // A second projection, registered to the surgical field. Both views share
    // the same mesh, UVs, contact map, wound history and suture coordinates.
    const projection = new Int16Array(binary, 8 + 8 * count + 2 * indices)
    this.registered = Float32Array.from(projection, v => v * this.aperture / 16384)
    this.tether = new Float32Array(count)
    this.u = new Float32Array(count)
    this.v = new Float32Array(count)
    this.front = new Skin(count, 1)
    this.rear = new Skin(count, -1)
    this.skin = [this.front, this.rear]
    for (let i = 0; i < count; i++) {
      this.u[i] = positions[4 * i] / 24
      this.v[i] = positions[4 * i + 1] / 24
      this.front.base[i] = positions[4 * i + 2] / 32
      this.rear.base[i] = positions[4 * i + 3] / 32
      const t = clamp((this.front.base[i] - this.rear.base[i]) / 265)
      this.tether[i] = t * t * (3 - 2 * t)
    }
  }

  attach(canvas: HTMLCanvasElement, onMotion: (seconds: number) => void) {
    const ctx = canvas.getContext('2d')!
    this.context = ctx
    this.onMotion = onMotion
    canvas.style.width = `${100 * this.span / this.width}%`
    canvas.style.height = `${100 * this.span / this.height}%`
    this.last = 0
    return () => {
      cancelAnimationFrame(this.frame)
      this.frame = 0
      this.context = undefined
      this.onMotion = undefined
    }
  }
  camera(angle: Angle, scale: number, cycle: number, inSitu: boolean) {
    this.angle = angle
    if (this.inSitu !== inSitu) {
      this.inSitu = inSitu
      this.front.cuts = undefined
    }
    if (cycle !== this.motion) this.last = 0
    this.motion = cycle
    if (!this.context) return
    const dpr = clamp(devicePixelRatio, 1.48, 2.25)
    // Quantized frame sizes avoid reallocating a buffer for each pinch event.
    this.renderSize = clamp(Math.ceil(this.span * scale * dpr / 160) * 160, 640, 1600)
    this.invalidate()
  }
  light(point?: Point, pressed = false) {
    if (!this.tip && !point) return
    this.tip = point
    this.pressing = pressed
    this.invalidate()
  }
  hit(point: Point) { return this.tissue.hit(point) }
  pick(p: Point): Contact | undefined {
    if (!this.image) return
    const size = this.image.width, k = size / this.span
    const x = Math.floor(size * 0.5 + p.x * k), y = Math.floor(size * 0.5 + p.y * k)
    if (x < 0 || y < 0 || x >= size || y >= size) return
    const encoded = this.contacts[x + size * y]
    if (!encoded) return
    const at = Math.abs(encoded) - 1
    return { x: at % this.width, y: Math.floor(at / this.width), side: encoded > 0 ? 1 : -1 }
  }
  // Used for the animated instrument tip. Interpolate the exact projected
  // triangle under a stored path point, even as the organ moves underneath it.
  project(p: Point, side: Side): Point {
    if (!this.image) return { x: (p.x - this.width / 2) * side, y: p.y - this.height / 2 }
    const { indices, u, v } = this, out = (side > 0 ? this.front : this.rear).projected
    const scale = this.span / this.image.width
    let nearest = Infinity, at = 0
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2]
      const dx = p.x - u[a], dy = p.y - v[a], d = dx * dx + dy * dy
      if (d < nearest) { nearest = d; at = a }
      if (d > 160) continue
      const x = u[b] - u[a], y = v[b] - v[a], j = u[c] - u[a], k = v[c] - v[a]
      const r = 1 / (x * k - y * j), s = (dx * k - dy * j) * r, t = (x * dy - y * dx) * r
      if (s < 0 || t < 0 || s + t > 1) continue
      const interp = (n: number) => (out[5 * a + n] * (1 - s - t) + out[5 * b + n] * s + out[5 * c + n] * t) * scale - this.span / 2
      return { x: interp(0), y: interp(1) }
    }
    return { x: out[at * 5] * scale - this.span / 2, y: out[at * 5 + 1] * scale - this.span / 2 }
  }
  // The educational cutaway uses the same UVs and depth-tested picking as the
  // operative surface, without opening or modifying a surgical session.
  section() {
    this.draw([])
    this.front.color = this.tissue.section()
  }
  draw(cuts: Cut[], quick = false) {
    let changed = false
    for (const skin of this.skin) {
      const active = cuts.filter(c => c.side === skin.side)
      if (skin.cuts?.length === active.length && skin.cuts.every((c, i) => c === active[i]) && (!skin.quick || quick)) continue
      changed = true
      skin.cuts = active
      skin.quick = quick
      skin.color = this.tissue.paint(skin.side, active, quick, this.inSitu)
      skin.z.set(skin.base)
      // Deform geometry, not just its texture. Neither cut can break through
      // the shared rim or invert the opposite face when both sides are open.
      if (active.length) for (let i = 0; i < skin.z.length; i++) {
        const thickness = this.front.base[i] - this.rear.base[i]
        skin.z[i] += skin.side * this.tissue.relief(this.u[i], this.v[i], thickness)
      }
    }
    if (changed) this.normals()
    this.invalidate()
  }
  private normals() {
    const { indices, u, v, front, rear } = this
    for (const { z, normals: n, side } of this.skin) {
      n.fill(0)
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2]
        const ax = u[b] - u[a], ay = v[b] - v[a], az = z[b] - z[a]
        const bx = u[c] - u[a], by = v[c] - v[a], bz = z[c] - z[a]
        const x = (ay * bz - az * by) * side, y = (az * bx - ax * bz) * side, h = (ax * by - ay * bx) * side
        for (let j = i; j < i + 3; j++) {
          const o = 3 * indices[j]
          n[o] += x; n[o + 1] += y; n[o + 2] += h
        }
      }
    }
    for (let i = 0; i < u.length; i++) {
      const a = i * 3
      if (front.base[i] === rear.base[i]) {
        for (let j = a; j < a + 3; j++) front.normals[j] = rear.normals[j] = front.normals[j] + rear.normals[j]
      }
      for (const { normals: n } of this.skin) {
        const size = Math.sqrt(dot(n[a]) + dot(n[a + 1]) + dot(n[a + 2])) || 1
        n[a] /= size; n[a + 1] /= size; n[a + 2] /= size
      }
    }
  }

  private invalidate() {
    this.dirty = true
    if (this.context && !this.frame) this.frame = requestAnimationFrame(this.tick)
  }
  private tick = (now: number) => {
    this.frame = 0
    if (!this.context || !this.renderSize || !this.front.color) return
    if (this.dirty || now - this.last > 31) {
      // Use one clock for tissue motion, monitor sweeps and sound, including
      // after pausing, inspecting an internal layer or using the magnifier.
      if (this.motion) {
        if (this.last) this.elapsed += (now - this.last) / 1000
        this.phase = (this.elapsed / this.motion) % 1
        this.onMotion?.(this.elapsed)
      }
      this.last = now
      // Resize only when the next frame is ready to draw. Until then the
      // contact map matches the last visible frame, even during pinch zoom.
      const size = this.motion ? Math.min(this.renderSize, this.motionLimit) : this.renderSize
      if (size !== this.image?.width) {
        this.context.canvas.width = this.context.canvas.height = size
        this.image = this.context.createImageData(size, size)
        this.depth = new Float32Array(size * size)
        this.contacts = new Int32Array(size * size)
      }
      const start = performance.now()
      this.render()
      // On slower devices prioritize tool response while the organ is moving.
      // Pausing or switching to the magnifier restores full detail.
      if (this.motion && size > 800) {
        this.slowFrames = performance.now() - start > 30 ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1)
        if (this.slowFrames >= 6) {
          this.motionLimit = size - 160
          this.slowFrames = 0
        }
      }
      this.dirty = false
    }
    if (this.motion) this.frame = requestAnimationFrame(this.tick)
  }
  private render() {
    const { u, v, width, height, angle, image, tip, inSitu, registered, tether, phase: t } = this
    const sy = Math.sin(angle.yaw), cy = Math.cos(angle.yaw), sp = Math.sin(angle.pitch), cp = Math.cos(angle.pitch)
    const mid = image.width / 2, scale = image.width / this.span
    const heart = this.id === 'heart'
    const beat = heart ? 0.027 * Math.exp(-dot((t - 0.115) * 15)) - 0.048 * Math.exp(-dot((t - 0.245) * 12)) + 0.012 * Math.exp(-dot((t - 0.4) * 10)) : -0.035 * Math.cos(tau * t)
    const pulse = beat * (heart || this.id === 'lungs' ? 1 : 0.16)
    const lightX = -0.28 + (tip ? clamp(tip.x / 1850, -0.25, 0.28) : 0)
    const lightY = -0.36 + (tip ? clamp(tip.y / 2300, -0.2, 0.28) : 0)
    const lightZ = Math.sqrt(1 - lightX * lightX - lightY * lightY)
    const half = 1 / Math.sqrt(2 + 2 * lightZ)
    image.data.fill(0); this.depth.fill(-Infinity); this.contacts.fill(0)
    for (const skin of this.skin) {
      if (inSitu && skin.side < 0) continue
      const { z, normals: n, projected: out } = skin
      for (let i = 0, j = 0, m = 0; i < u.length; i++, j += 5, m += 3) {
        const wave = pulse * clamp((v[i] / height - 0.09) * 1.34) * (inSitu ? tether[i] : 1)
        const rx = inSitu ? registered[2 * i] : u[i] - width * 0.5
        const ry = inSitu ? registered[2 * i + 1] : v[i] - height * 0.5
        const x = rx * (1 + wave) + (heart ? (ry + height * 0.08) * wave * 0.67 : 0)
        const y = ry + (ry + height * 0.32) * wave * (heart ? 0.55 : 1.05)
        const zz = z[i] * (1 + wave * 1.3)
        const h = zz * cy - x * sy, a = x * cy + zz * sy, b = y * cp + h * sp
        let c = h * cp - y * sp
        const power = inSitu ? scale : scale / (1 - c / 4200)
        const dx = tip ? a * power / scale - tip.x : 0, dy = tip ? b * power / scale - tip.y : 0
        const d2 = dx * dx + dy * dy
        // Local displacement and occlusion beneath the active instrument.
        const press = tip && this.pressing && d2 < 4100 ? dot(1 - d2 / 4100) * tether[i] : 0
        c -= 11 * press
        out[j] = mid + power * a - dx * scale * press * 0.145
        out[j + 1] = mid + power * b - dy * scale * press * 0.145
        out[j + 2] = c
        const nz = n[m + 2] * cy - n[m] * sy
        const nx = n[m] * cy + n[m + 2] * sy, ny = n[m + 1] * cp + nz * sp, facing = nz * cp - n[m + 1] * sp
        const key = nx * lightX + ny * lightY + facing * lightZ
        const sheen = Math.max(0, (key + facing) * half)
        const s4 = dot(dot(sheen)), s32 = dot(dot(dot(s4)))
        const fill = Math.max(0, nx * 0.83 - ny * 0.34 + facing * 0.31)
        const roll = dot(1 - clamp(facing))
        const lamp = tip ? 1 / (1 + d2 / 27000) : 0
        if (inSitu) {
          // The field already carries surgical lighting. Only add moving specular
          // highlights and the shadows of displaced tissue, not a second key light.
          const relief = clamp(Math.abs(z[i] - skin.base[i]) / 12)
          out[j + 3] = 0.97 + 0.034 * key + 0.035 * lamp - press * 0.21 + relief * (key * 0.2 - 0.14)
          out[j + 4] = s32 * s32 * (5 + 8 * lamp + 14 * relief + wave * 80)
        } else {
          out[j + 3] = 0.55 + 0.48 * Math.max(0, key) + 0.21 * fill - 0.14 * roll + 0.065 * lamp - press * 0.19
          out[j + 4] = s32 * (8 + dot(dot(s32)) * 26) + (roll * 7 + 12 * dot(dot(fill))) * (0.7 + lamp)
        }
      }
      this.raster(skin)
    }
    this.context!.putImageData(image, 0, 0)
  }
  private raster(skin: Skin) {
    const { image, contacts, indices, u, v, width, depth, inSitu, tether } = this
    const { projected: q, side, color } = skin
    const size = image.width, data = image.data, tex = color.data, stride = color.width, ratio = skin.quick && skin.cuts?.length ? 0.5 : 1
    // Barycentric interpolation of the registered UV coordinates, normals'
    // lighting and depth. Back-facing triangles cannot intercept the scalpel.
    for (let i = 0; i < indices.length; i += 3) {
      const A = indices[i], B = indices[i + 1], C = indices[i + 2]
      const a = A * 5, b = B * 5, c = C * 5
      const x0 = q[a], y0 = q[a + 1], x1 = q[b], y1 = q[b + 1], x2 = q[c], y2 = q[c + 1]
      const ax = x1 - x0, ay = y1 - y0, bx = x2 - x0, by = y2 - y0
      const area = ax * by - ay * bx
      if (area * side <= 0.00001) continue
      const xMin = Math.max(0, Math.ceil(Math.min(x0, x1, x2))), yMin = Math.max(0, Math.ceil(Math.min(y0, y1, y2)))
      const xMax = Math.min(size - 1, Math.max(x0, x1, x2)), yMax = Math.min(size - 1, Math.max(y0, y1, y2))
      const z0 = q[a + 2], za = q[b + 2] - z0, zb = q[c + 2] - z0
      const u0 = u[A], ua = u[B] - u0, ub = u[C] - u0, v0 = v[A], va = v[B] - v0, vb = v[C] - v0
      const incA = by / area, incB = -ay / area
      for (let y = yMin; y <= yMax; y++) {
        let l = ((xMin - x0) * by - (y - y0) * bx) / area
        let m = ((y - y0) * ax - (xMin - x0) * ay) / area
        for (let x = xMin, k = y * size + xMin; x <= xMax; x++, k++, l += incA, m += incB) {
          if (l < -1e-6 || m < -1e-6 || l + m > 1.000001) continue
          const z = z0 + za * l + zb * m
          if (z <= depth[k]) continue
          depth[k] = z
          const tx = u0 + ua * l + ub * m, ty = v0 + va * l + vb * m
          contacts[k] = side * (1 + (tx | 0) + width * (ty | 0))
          const xx = tx * ratio, yy = ty * ratio, dx = xx - (xx | 0), dy = yy - (yy | 0)
          const j = ((xx | 0) + (yy | 0) * stride) * 4, h = j + stride * 4
          const s = (1 - l - m) * q[a + 3] + l * q[b + 3] + m * q[c + 3]
          const glint = ((1 - l - m) * q[a + 4] + l * q[b + 4] + m * q[c + 4]) * (0.69 + tex[j + 1] / 310)
          const tl = (1 - dx) * (1 - dy) * s, tr = dx * (1 - dy) * s, bl = (1 - dx) * dy * s, br = dx * dy * s
          const o = k * 4
          data[o] = tex[j] * tl + tex[j + 4] * tr + tex[h] * bl + tex[h + 4] * br + glint
          data[o + 1] = tex[j + 1] * tl + tex[j + 5] * tr + tex[h + 1] * bl + tex[h + 5] * br + glint * 0.97
          data[o + 2] = tex[j + 2] * tl + tex[j + 6] * tr + tex[h + 2] * bl + tex[h + 6] * br + glint * 0.99
          data[o + 3] = inSitu ? 980 * ((1 - l - m) * tether[A] + l * tether[B] + m * tether[C]) : 255
        }
      }
    }
  }
}
