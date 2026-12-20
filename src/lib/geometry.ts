export type BodyMask = { pixels: Uint8Array; width: number; height: number }
export type Frame = {
  x: number
  y: number
  sx: number
  sy: number
  roll: number
  yaw: number
  pitch: number
  offsets?: Float32Array
  mask?: BodyMask & { screenW: number; screenH: number; offsetX: number }
}
// Relative to the viewport center. A negative screenW mirrors the front camera.
export function bodyAlpha(mask: NonNullable<Frame['mask']>, x: number, y: number) {
  const u = Math.floor((0.5 + (x - mask.offsetX) / mask.screenW) * mask.width)
  const v = Math.floor((0.5 + y / mask.screenH) * mask.height)
  if (u < 0 || v < 0 || u >= mask.width || v >= mask.height) return 0
  return mask.pixels[v * mask.width + u]
}
export type Vec2 = { x: number; y: number }
export type V3 = [number, number, number]
type Extent = [number, number, number, number]
export type Meta = {
  license: string
  top: number
  shoulders: number
  hips: number
  pins: Record<string, V3>
  bounds: Record<string, Extent>
  pairs: string[]
  focus: Record<string, [V3, V3]>
  details: Record<string, [Extent, Extent]>
  families: Record<string, string>
  blocks: { system: string; part: string; n: number; m: number; split?: number }[]
}
export type RenderState = {
  width: number
  height: number
  frame: Frame
  visible: string[]
  selected: string
  focused?: boolean
  single?: string
  side?: 'Sağ' | 'Sol'
  marked?: boolean
  camera?: boolean
  frozen?: boolean
}
export function project(point: V3, f: Frame) {
  const x = point[0] * f.sx,
    y = point[1] * f.sy,
    z = point[2] * f.sy
  const rx = x * Math.cos(f.yaw) + z * Math.sin(f.yaw),
    rz = z * Math.cos(f.yaw) - x * Math.sin(f.yaw)
  const ry = y * Math.cos(f.pitch) - rz * Math.sin(f.pitch)
  const anchor = {
    x: f.x + rx * Math.cos(f.roll) + ry * Math.sin(f.roll),
    y: f.y + rx * Math.sin(f.roll) - ry * Math.cos(f.roll),
  }
  if (f.offsets) correctPosition(point[0], point[1], f.offsets, anchor)
  return anchor
}

// Local corrections relative to the shoulder frame. All coordinates are
// screen-space deltas; no landmark or frame is retained outside the viewer.
export function bindPose(f: Frame, landmarks: (Vec2 | null)[], zoom: number) {
  const offsets = new Float32Array(24)
  function bind(i: number, rest: V3, measured: Vec2 | null, limit: number) {
    if (!measured) return
    const original = project(rest, f)
    const dx = measured.x - original.x,
      dy = measured.y - original.y
    const s = Math.min(1, (limit * f.sy) / Math.max(1, Math.hypot(dx, dy)))
    offsets[2 * i] = dx * s * zoom
    offsets[2 * i + 1] = dy * s * zoom
  }
  function midpoint(a: number, b: number) {
    const left = landmarks[a],
      right = landmarks[b]
    return left && right ? { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 } : null
  }
  bind(0, [0, 0.123, 0.051], midpoint(2, 5), 0.045)
  bind(1, [0, -0.296, 0], midpoint(23, 24), 0.12)
  for (let i = 0; i < 2; i++) {
    const s = i === 0 ? 1 : -1
    bind(2 + i, [0.128 * s, -0.16, -0.008], landmarks[13 + i], 0.32)
    bind(4 + i, [0.152 * s, -0.303, 0.015], landmarks[15 + i], 0.55)
    bind(6 + i, [0.176 * s, -0.385, 0.027], landmarks[19 + i], 0.64)
    bind(8 + i, [0.043 * s, -0.551, 0.004], landmarks[25 + i], 0.4)
    bind(10 + i, [0.044 * s, -0.76, -0.014], landmarks[27 + i], 0.56)
    if (!landmarks[19 + i]) offsets.set(offsets.subarray(2 * (4 + i), 2 * (5 + i)), 2 * (6 + i))
    if (!landmarks[25 + i]) offsets.set(offsets.subarray(2, 4), 2 * (8 + i))
    if (!landmarks[27 + i]) offsets.set(offsets.subarray(2 * (8 + i), 2 * (9 + i)), 2 * (10 + i))
  }
  return offsets
}

// Match the deformation in the vertex shader for callouts and CPU drawing.
export function correctPosition(x: number, y: number, d: Float32Array, out: Vec2) {
  const z = -y,
    side = x > 0 ? 0 : 1
  let a = 0,
    b = 0,
    weight = 0,
    amount = 1
  if (z < 0) {
    amount = Math.min(1.15, Math.max(0, (y - 0.012) / 0.111))
  } else if (Math.abs(x) > 0.087 + 0.058 * z && z < 0.452) {
    if (z < 0.16) {
      a = b = 2 + side
      amount = z / 0.16
    } else if (z < 0.303) {
      a = 2 + side
      b = 4 + side
      weight = (z - 0.16) / 0.143
    } else {
      a = 4 + side
      b = 6 + side
      weight = Math.min(1.14, (z - 0.303) / 0.082)
    }
  } else if (z < 0.296) {
    a = b = 1
    amount = z / 0.296
  } else if (z < 0.551) {
    a = 1
    b = 8 + side
    weight = (z - 0.296) / 0.255
  } else {
    a = 8 + side
    b = 10 + side
    weight = Math.min(1.1, (z - 0.551) / 0.209)
  }
  out.x += (d[2 * a] * (1 - weight) + d[2 * b] * weight) * amount
  out.y += (d[2 * a + 1] * (1 - weight) + d[2 * b + 1] * weight) * amount
}
