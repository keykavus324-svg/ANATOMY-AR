import type { V3 } from './geometry'

// Model coordinates: +X left, +Y superior, +Z anterior. Each cut keeps n·p ≤ d.
export type Plane = { axis: 'axial' | 'coronal' | 'sagittal' | 'free'; n: V3; d: number; pivot: V3 }
export type Bounds = { min: V3; max: V3 }
export type Basis = { right: V3; up: V3; front: V3 }
export type SectionMesh = {
  system: string
  part: string
  family?: string
  points: Float32Array
  colors: Uint8Array
  normals: Int8Array
  indices: Uint16Array
  isolated?: Uint16Array
}
export type Scene = Basis & {
  center: V3
  cx: number
  cy: number
  scale: number
  w: number
  h: number
  planes: Plane[]
  flat: boolean
  only: string
  hidden: string[]
  fine: boolean
}
export type Marker = { id: string; x: number; y: number; area: number }
export type Picture = {
  width: number
  height: number
  rgba: Uint8ClampedArray
  ids: Uint16Array
  tissue: Uint8Array
  tissueNames: string[]
  markers: Marker[]
  crossed: string[]
  corners: number[][]
  empty: boolean
}
export const limit = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(x, hi))
export function dot(a: V3, b: V3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}
export function add(a: V3, b: V3, factor = 1): V3 {
  return [a[0] + b[0] * factor, a[1] + b[1] * factor, a[2] + b[2] * factor]
}
export function times(v: V3, k: number): V3 {
  return [v[0] * k, v[1] * k, v[2] * k]
}
export function unit(v: V3) {
  return times(v, 1 / (Math.hypot(...v) || 1))
}
export function basis(normal: V3, vertical: V3 = [0, 1, 0]): Basis {
  const front = unit(normal)
  const right = unit(
    cross(Math.abs(dot(front, vertical)) > 0.999 ? [0, 0, front[1] > 0 ? -1 : 1] : vertical, front),
  )
  return { right, up: cross(front, right), front }
}
export function facing(n: V3): Basis {
  if (Math.abs(n[1]) > 0.98) return basis([0.23, n[1] * 0.76, 0.61])
  const forward = basis(n)
  return basis(add(add(n, forward.right, 0.39), forward.up, 0.18))
}
export function orbit(view: Basis, x: number, y: number): Basis {
  const right = add(times(view.right, Math.cos(x)), view.front, Math.sin(x))
  const temp = add(times(view.front, Math.cos(x)), view.right, -Math.sin(x))
  const front = unit(add(times(temp, Math.cos(y)), view.up, Math.sin(y)))
  return { front, right: unit(right), up: unit(cross(front, right)) }
}
export function range(box: Bounds, normal: V3) {
  let lo = 0,
    hi = 0
  for (let i = 0; i < 3; i++) {
    const a = box.min[i] * normal[i],
      b = box.max[i] * normal[i]
    lo += Math.min(a, b)
    hi += Math.max(a, b)
  }
  return { lo, hi, length: hi - lo }
}
export function slice(axis: Plane['axis'], n: V3, pivot: V3): Plane {
  return { axis, n, pivot, d: dot(n, pivot) }
}
export function flip(p: Plane): Plane {
  return { ...p, n: times(p.n, -1), d: -p.d }
}
export function at(p: Plane, d: number): Plane {
  return { ...p, d, pivot: add(p.pivot, p.n, d - p.d) }
}
export function onScreen(s: Scene, p: V3) {
  const q = add(p, s.center, -1)
  return [s.cx + dot(q, s.right) * s.scale, s.cy - dot(q, s.up) * s.scale, dot(q, s.front) * s.scale]
}
