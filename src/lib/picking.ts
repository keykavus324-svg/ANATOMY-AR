import drawing from '../assets/front-pick.svg?raw'
import { correctPosition, type Frame, type V3, type Vec2 } from './geometry'

export type Hit = { id: string; at?: V3; front?: Vec2; side?: 'Sağ' | 'Sol' }

// The atlas starts with an illustrated cutaway, not a projection of the closed
// rib cage. Its hit contours use the same viewBox at every zoom and aspect ratio.
function loadContours() {
  const svg = new DOMParser().parseFromString(drawing, 'image/svg+xml')
  return Array.from(svg.querySelectorAll('path')).map(el => ({
    id: el.getAttribute('data-part')!, mirror: el.hasAttribute('data-pair'),
    path: new Path2D(el.getAttribute('d')!), stroke: Number(el.getAttribute('stroke-width')),
  }))
}
let contours: ReturnType<typeof loadContours> | undefined
export function probeDrawing(x: number, y: number, image: HTMLImageElement | null) {
  const hits: Hit[] = []
  if (x < 0 || y < 0 || x > 1 || y > 1) return hits
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const context = canvas.getContext('2d')
  if (!context) return hits
  // Keep the transparent gaps between the arms and the torso inactive.
  if (image?.naturalWidth) {
    context.drawImage(image, 0.5 - image.naturalWidth * x, 0.5 - image.naturalHeight * y)
    if (!context.getImageData(0, 0, 1, 1).data[3]) return hits
  }
  context.lineCap = 'round'
  context.lineJoin = 'round'
  contours ??= loadContours()
  // Bridge only fine gaps between neighbouring contours, never replace a hit.
  for (let margin = 0; !hits.length && margin <= 10; margin += 2) {
    for (const { id, mirror, path, stroke } of contours) {
      const px = (mirror ? Math.min(x, 1 - x) : x) * 683, py = y * 1024
      if (stroke || margin) context.lineWidth = stroke + margin * 2
      const match = stroke || margin ? context.isPointInStroke(path, px, py) : context.isPointInPath(path, px, py)
      if (match && !hits.some(h => h.id === id))
        hits.push({ id, front: { x, y }, side: mirror ? (x < 0.5 ? 'Sağ' : 'Sol') : undefined })
    }
  }
  return hits
}

type Sample = Hit & { depth: number; distance: number; faint: boolean }
export type Surface = {
  positions: ArrayLike<number>
  indices: ArrayLike<number>
  matrix: ArrayLike<number>
  part: string
  alpha: number
}

// Project only on tap. This tests the real triangles (including camera pose
// corrections) and retains the frontmost contact for *each* intersected part.
// A near miss can snap to a narrow edge, but never displaces a direct hit.
export function probeModel(surfaces: Surface[], frame: Frame, x: number, y: number, radius: number,
  pairs: Set<string>) {
  const found = new Map<string, Sample>()
  let buffer = new Float32Array()
  const at = { x: 0, y: 0 }
  for (const { positions: p, indices, matrix: m, part: id, alpha } of surfaces) {
    if (buffer.length < p.length) buffer = new Float32Array(p.length)
    const b = buffer
    for (let i = 0; i < p.length; i += 3) {
      const a = p[i], c = p[i + 1], d = p[i + 2]
      at.x = m[0] * a + m[4] * c + m[8] * d + m[12] - x
      at.y = -(m[1] * a + m[5] * c + m[9] * d + m[13]) - y
      if (frame.offsets) correctPosition(a, c, frame.offsets, at)
      b[i] = at.x
      b[i + 1] = at.y
      b[i + 2] = m[2] * a + m[6] * c + m[10] * d + m[14]
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i] * 3, c = indices[i + 1] * 3, d = indices[i + 2] * 3
      const ax = b[a], cx = b[c], dx = b[d]
      if (Math.min(ax, cx, dx) > radius || Math.max(ax, cx, dx) < -radius) continue
      const ay = b[a + 1], cy = b[c + 1], dy = b[d + 1]
      if (Math.min(ay, cy, dy) > radius || Math.max(ay, cy, dy) < -radius) continue
      const det = (cy - dy) * (ax - dx) + (dx - cx) * (ay - dy)
      if (!det) continue
      let u = (cx * dy - dx * cy) / det, v = (dx * ay - ax * dy) / det, w = 1 - u - v
      let distance = 0
      if (u < 0 || v < 0 || w < 0) {
        distance = Infinity
        for (let j = 0; j < 3; j++) {
          const from = indices[i + j] * 3, to = indices[i + (j + 1) % 3] * 3
          const px = b[from], py = b[from + 1], ex = b[to] - px, ey = b[to + 1] - py
          const t = Math.max(0, Math.min(1, -(px * ex + py * ey) / (ex * ex + ey * ey || 1)))
          const r = (px + ex * t) ** 2 + (py + ey * t) ** 2
          if (r >= distance) continue
          distance = r
          u = j === 0 ? 1 - t : j === 2 ? t : 0
          v = j === 1 ? 1 - t : j === 0 ? t : 0
          w = 1 - u - v
        }
        if (distance > radius * radius) continue
      }
      const depth = u * b[a + 2] + v * b[c + 2] + w * b[d + 2]
      const prev = found.get(id)
      if (prev && (distance > prev.distance || (distance === prev.distance && depth <= prev.depth))) continue
      const xyz: V3 = [u * p[a] + v * p[c] + w * p[d], u * p[a + 1] + v * p[c + 1] + w * p[d + 1],
        u * p[a + 2] + v * p[c + 2] + w * p[d + 2]]
      const side = pairs.has(id) ? (xyz[0] < 0 ? 'Sağ' : 'Sol') : undefined
      found.set(id, { id, at: xyz, side, depth, distance, faint: alpha < 0.3 })
    }
  }
  const hits = Array.from(found.values()).sort((a, b) =>
    a.distance - b.distance || Number(a.faint) - Number(b.faint) || b.depth - a.depth)
  return hits.filter(hit => hit.distance <= hits[0].distance + 0.6)
}
