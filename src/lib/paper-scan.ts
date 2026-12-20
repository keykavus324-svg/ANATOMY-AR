import type { Plan } from './classroom'

// Coordinates on the printed strip, shared by the SVG and optical reader.
export const stripWidth = 640, stripHeight = 208, inset = 18
export const hoops = Array.from({ length: 7 }, (_, r) => Array.from({ length: r < 4 ? 3 : 2 }, (_, c) => ({
  x: r < 4 ? 111 + c * 70 : 446 + c * 104, y: 70 + 30 * (r % 4),
})))
export const letter = (n: number) => String.fromCharCode(65 + n)
export function paperOrder({ slots, lesson }: Plan) {
  const order = [...slots].sort((a, b) => lesson.terms[a][2].localeCompare(lesson.terms[b][2], 'tr'))
  if (order.every((v, i) => v === slots[i])) order.push(order.shift()!)
  return order
}

// Registration stripe distinguishes plans and print orientations, not people.
export function stripe(plan: Plan, code = '') {
  const label = [plan.lesson.id, ...plan.slots, ...paperOrder(plan), plan.check.id, code].join(':')
  let value = 0
  for (const c of label) value = (Math.imul(value, 31) + c.charCodeAt(0)) >>> 0
  return '1110010' + value.toString(2).padStart(32, '0') + '01011'
}
export const barX = (i: number) => 105 + i * 10
export type Scan = { marks: number[]; strip: string; unbound: boolean }
type Point = { x: number; y: number }
type Marker = Point & { size: number }
type Mask = (x: number, y: number) => number

// Local contrast, rather than a global brightness cutoff, tolerates shadows.
function ink({ data, width: w, height: h }: ImageData) {
  const pitch = w + 1, sums = new Uint32Array(pitch * (h + 1)), map = new Uint8Array(w * h)
  const radius = Math.round(Math.max(w, h) / 36)
  for (let y = 0, i = 0; y < h; y++) {
    let sum = 0
    for (let x = 0; x < w; x++, i++) {
      map[i] = (data[4 * i] * 3 + data[4 * i + 1] * 6 + data[4 * i + 2]) / 10
      sum += map[i]
      sums[i + y + 1 + pitch] = sums[i + y + 1] + sum
    }
  }
  for (let y = 0; y < h; y++) {
    const top = Math.max(0, y - radius), bottom = Math.min(h, y + radius + 1)
    for (let x = 0; x < w; x++) {
      const left = Math.max(0, x - radius), right = Math.min(w, x + radius + 1)
      const sum = sums[bottom * pitch + right] - sums[bottom * pitch + left] - sums[top * pitch + right] + sums[top * pitch + left]
      const mean = sum / ((bottom - top) * (right - left))
      const i = y * w + x
      map[i] = x && y && x < w - 1 && y < h - 1 && map[i] < mean * 0.78 - 6 ? 1 : 0
    }
  }
  const dark: Mask = (x, y) => x < 0 || x >= w || y < 0 || y >= h ? 0 : Number(!!map[Math.floor(y) * w + Math.floor(x)])
  return { map, dark, queue: sums }
}

function markers(image: ImageData) {
  const { map, dark, queue } = ink(image), w = image.width
  const points: Marker[] = [], steps = [-1, 1, -w, w]
  for (let first = 0; first < map.length; first++) {
    if (map[first] !== 1) continue
    let n = 1, sx = 0, sy = 0
    map[first] = 2; queue[0] = first
    for (let k = 0; k < n; k++) {
      const i = queue[k]
      sx += i % w; sy += Math.floor(i / w)
      for (const step of steps) if (map[i + step] === 1) {
        map[i + step] = 2; queue[n++] = i + step
      }
    }
    if (n < 30 || n > map.length / 30) continue
    const size = Math.sqrt(n), x = sx / n + 0.5, y = sy / n + 0.5
    if (dark(x, y)) continue
    let ring = 0, clear = 0
    for (let i = 0; i < 16; i++) {
      const dx = Math.cos(i * Math.PI / 8) * size, dy = Math.sin(i * Math.PI / 8) * size
      ring += dark(x + dx * 0.43, y + dy * 0.43)
      clear += dark(x + dx * 0.13, y + dy * 0.13) + dark(x + dx * 0.94, y + dy * 0.94)
    }
    if (ring >= 10 && clear <= 5) points.push({ x, y, size })
  }
  return { dark, points: points.sort((a, b) => b.size - a.size).slice(0, 56) }
}

// Map a flat strip to a photographed quadrilateral. The four corner centres
// also give the scale; finding the stripe disambiguates rotations and reflections.
function projector(a: Point, b: Point, c: Point, d: Point) {
  const u = b.x - c.x, v = d.x - c.x, m = b.y - c.y, n = d.y - c.y
  const rx = a.x - b.x + c.x - d.x, ry = a.y - b.y + c.y - d.y
  const det = u * n - v * m
  const g = (rx * n - ry * v) / det, h = (u * ry - m * rx) / det
  return (x: number, y: number) => {
    const s = (x - inset) / (stripWidth - inset * 2), t = (y - inset) / (stripHeight - inset * 2)
    const k = 1 + g * s + h * t, p = s * (1 + g) / k, q = t * (1 + h) / k
    return { x: a.x + (b.x - a.x) * p + (d.x - a.x) * q, y: a.y + (b.y - a.y) * p + (d.y - a.y) * q }
  }
}
function locate(image: ImageData, plan: Plan, code?: string) {
  const { dark, points } = markers(image)
  const expected = stripe(plan, code), draft = stripe(plan)
  const length = (a: Marker, b: Marker) => Math.hypot(b.x - a.x, b.y - a.y) / Math.sqrt(a.size * b.size)
  const across = (a: Marker, b: Marker) => Math.abs(length(a, b) - 31) < 11
  const down = (a: Marker, b: Marker) => Math.abs(length(a, b) - 9) < 4
  let other = false
  for (const a of points) {
    const near = points.filter(p => p.size / a.size > 0.48 && p.size / a.size < 2.1)
    for (const b of near.filter(p => across(a, p))) for (const d of near.filter(p => down(a, p))) {
      const dot = (b.x - a.x) * (d.x - a.x) + (b.y - a.y) * (d.y - a.y)
      if (Math.abs(dot) > 0.54 * Math.hypot(b.x - a.x, b.y - a.y) * Math.hypot(d.x - a.x, d.y - a.y)) continue
      for (const c of near) {
        if (!down(b, c) || !across(d, c) || (c.x - b.x) * (d.x - a.x) + (c.y - b.y) * (d.y - a.y) <= 0) continue
        const project = projector(a, b, c, d)
        const sample = (x: number, y: number) => { const p = project(x, y); return dark(p.x, p.y) }
        for (const dy of [0, -2, 2]) {
          let bits = ''
          for (let i = 0; i < expected.length; i++) {
            const x = barX(i), y = stripHeight - inset + dy
            bits += sample(x - 1, y) + sample(x + 1, y) + sample(x, y + 1) >= 2 ? '1' : '0'
          }
          if (bits === expected || bits === draft) return { project, sample, unbound: bits !== expected }
          if (bits.startsWith('1110010') && bits.endsWith('01011')) other = true
        }
      }
    }
  }
  throw new Error(other ? 'Bu kâğıt başka bir etkinliğe ait. Sınıf kodunu ve etkinlik planını kontrol edin.' : 'Şerit okunamadı. Dört köşe karesini ve alttaki çizgileri kadraja alıp daha yakından deneyin.')
}

export function readSheet(source: HTMLImageElement | HTMLVideoElement, plan: Plan, code?: string): Scan {
  const w = source instanceof HTMLImageElement ? source.naturalWidth : source.videoWidth
  const h = source instanceof HTMLImageElement ? source.naturalHeight : source.videoHeight
  if (Math.max(w, h) < 220) throw new Error('Görüntü çok küçük. Daha net bir fotoğraf seçin.')
  const canvas = document.createElement('canvas'), ratio = Math.min(1, 2000 / Math.max(w, h))
  canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio)
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const { project, sample, unbound } = locate(image, plan, code)
  const marks = hoops.map(row => {
    const ink = row.map(({ x, y }) => {
      let total = 0, black = 0
      for (let i = -7; i <= 7; i++) for (let j = -7; j <= 7; j++) if (i * i + j * j <= 45) {
        total++; black += sample(x + i, y + j)
      }
      return black / total
    })
    // Never guess at a faint or double mark. A teacher must resolve it.
    if (ink.every(v => v < 0.13)) return -1
    return ink.filter(v => v > 0.16).length === 1 && Math.max(...ink) > 0.48 ? ink.indexOf(Math.max(...ink)) : -2
  })
  // Keep only the answer area in memory for review. No photo is uploaded.
  canvas.width = stripWidth; canvas.height = stripHeight
  const cut = ctx.createImageData(stripWidth, stripHeight)
  for (let y = 0, i = 0; y < stripHeight; y++) for (let x = 0; x < stripWidth; x++, i += 4) {
    const p = project(x + 0.5, y + 0.5)
    const k = 4 * (Math.floor(p.x) + image.width * Math.floor(p.y))
    for (let j = 0; j < 3; j++) cut.data[i + j] = image.data[k + j] ?? 255
    cut.data[i + 3] = 255
  }
  ctx.putImageData(cut, 0, 0)
  return { strip: canvas.toDataURL('image/png'), marks, unbound }
}
