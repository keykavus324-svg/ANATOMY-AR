import type { V3 } from './geometry'
import { limit, type Basis, type Bounds } from './sections'
import { mm } from './section-tissues'

// Tissue maps: transverse and longitudinal fascicles, lobular fat, lung,
// trabeculae and parenchyma. Use physical scale, never viewport coordinates.
let maps: Uint8Array[] = []
export function prepareMaps(source: Uint8Array) {
  maps = [source]
  for (let size = 256; size >= 64; size >>= 1) {
    const small = new Uint8Array(6 * size * size)
    const big = maps[maps.length - 1], stride = size * 2
    for (let i = 0; i < small.length; i++) {
      const j = (i - i % size) * 4 + 2 * (i % size)
      small[i] = (big[j] + big[j + 1] + big[j + stride] + big[j + stride + 1] + 2) >> 2
    }
    maps.push(small)
  }
}
function sample(type: number, x: number, y: number, lod: number) {
  const pix = maps[lod]
  const stride = 512 >> lod, mask = stride - 1, scale = 1 / (1 << lod)
  x *= scale
  y *= scale
  const a = Math.floor(x), b = Math.floor(y)
  const p = a & mask, q = (a + 1) & mask
  const k = (type * stride + (b & mask)) * stride, l = (type * stride + ((b + 1) & mask)) * stride
  x -= a
  y -= b
  return ((pix[k + p] * (1 - x) + pix[k + q] * x) * (1 - y) + (pix[l + p] * (1 - x) + pix[l + q] * x) * y - 128) / 38
}

const tile = new Float32Array(256 * 256)
let seed = 971
for (let i = 0; i < tile.length; i++) {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  tile[i] = seed / 4294967296 - 0.5
}
export function noise(x: number, y: number) {
  const a = Math.floor(x), b = Math.floor(y)
  const u = a & 255, v = (a + 1) & 255, s = (b & 255) << 8, t = ((b + 1) & 255) << 8
  x -= a
  y -= b
  x *= x * (3 - 2 * x)
  y *= y * (3 - 2 * y)
  return (tile[s + u] * (1 - x) + tile[s + v] * x) * (1 - y) + (tile[t + u] * (1 - x) + tile[t + v] * x) * y
}

// Chamfer distance inside each cut material. Keep real section coordinates and
// IDs intact; use the field for the fascia, cortex, edge roll-off and shadows.
export function distances(field: Float32Array, ids: Uint16Array, caps: Uint8Array, w: number) {
  for (let i = 0; i < ids.length; i++) {
    const c = caps[i], b = ids[i]
    if (!c) { field[i] = 0; continue }
    if (ids[i + 1] !== b || ids[i - 1] !== b || ids[i + w] !== b || ids[i - w] !== b ||
        caps[i + 1] !== c || caps[i - 1] !== c || caps[i + w] !== c || caps[i - w] !== c || i % w === 0 || (i + 1) % w === 0) {
      field[i] = 0.5
    } else field[i] = Math.min(1 + Math.min(field[i - 1], field[i - w]), 1.414 + Math.min(field[i - w - 1], field[i - w + 1]))
  }
  for (let i = ids.length - w - 2; i > w; i--) if (field[i] > 0.5) {
    field[i] = Math.min(field[i], 1 + Math.min(field[i + 1], field[i + w]), 1.414 + Math.min(field[i + w - 1], field[i + w + 1]))
  }
}

type Material = Bounds & {
  part: string; material: string; axis?: V3; hollow: boolean; lined: boolean; code: number
}
const sat = (t: number) => limit(t, 0, 1)

// Write the albedo and return a micro-relief height in mm. The depth buffer
// itself describes the real walls, cavities and structures exposed by the cut.
export function cutPigment(rgb: Uint8ClampedArray, i: number, b: Material, frame: Basis,
  x: number, y: number, z: number, dist: number, lod: number, fine: boolean) {
  const { right: r, up } = frame
  const a = x * r[0] + y * r[1] + z * r[2], c = x * up[0] + y * up[1] + z * up[2]
  const sx = x + 0.58 * z + 0.18 * y, sy = y - 0.84 * z + 0.13 * x
  const warp = noise(sx * 0.09, sy * 0.1), mid = noise(sx * 0.39, sy * 0.35)
  const grain = fine ? noise(sx * 3.4, sy * 3.6) + 0.48 * noise(sx * 10.4, sy * 9.1) : 0
  const u = a + 2.3 * warp + 0.7 * mid + b.code * 1.7
  const v = c + 2.1 * noise(sy * 0.12, sx * 0.08) - 0.52 * mid
  const t = sample(5, u * 13.1, v * 14.7, lod)
  const g = 7 * mid + 9 * grain + 9 * warp
  let red = 181, green = 103, blue = 85, rise = 0.07 * t
  if (b.hollow) {
    // In an exact 2D section no tissue crosses the lumen. In 3D this area is
    // left open instead and the renderer shows the inner wall at its own depth.
    const lip = 1 / (1 + dist * 1.13)
    const wall = b.material === 'bronchus' || b.part === 'trachea'
    const pale = b.material === 'ventricle' || b.material === 'collecting' || b.material === 'subarachnoid'
    red = (wall ? 24 : pale ? 54 : 40) + lip * 76 + g * 0.48
    green = (wall ? 19 : pale ? 34 : 11) + lip * 36 + g * 0.32
    blue = (wall ? 25 : pale ? 34 : 19) + lip * 24 + g * 0.24
    rise = -1.2 + lip + 0.02 * grain
  } else switch (b.material) {
    case 'muscle': case 'heart': case 'papillary': {
      // Resolve the local fibre axis in the cutting plane. A muscle cut
      // transversely has fascicles; the same muscle cut lengthwise has strands.
      const heart = b.material !== 'muscle'
      let dirX = 0.6, dirY = -0.45, dirZ = 0.66
      if (b.axis) { dirX = x < 0 ? -b.axis[0] : b.axis[0]; dirY = b.axis[1]; dirZ = b.axis[2] }
      if (heart) { dirX = 0.56 + y * 0.004; dirZ = 0.57 + x * 0.004 }
      const p = dirX * r[0] + dirY * r[1] + dirZ * r[2]
      const q = dirX * up[0] + dirY * up[1] + dirZ * up[2]
      const length = Math.sqrt(p * p + q * q)
      const across = (length > 0.01 ? (a * q - c * p) / length : a) + warp * 1.25 + mid * 0.21
      const along = (length > 0.01 ? (a * p + c * q) / length : c) + mid * 0.54
      const mix = sat((length - 0.31) * 1.55)
      const fiber = sample(1, across * 12.6, along * 6.4, lod)
      const bundle = sample(0, across * 14.4, along * 14.4 * (1 - length * 0.47), lod)
      const detail = fiber * mix + bundle * (1 - mix)
      const m = detail * (heart ? 0.57 : 0.82) + t * 0.23 + grain * 0.4
      const sheath = sat((0.51 + mid * 0.31 - dist) * 2.25)
      const tendon = heart ? 0 : sat((rgb[i + 1] - 116) / 71)
      const fascia = Math.max(sheath * (heart ? 0.32 : 0.87), tendon)
      red = (heart ? 156 : 150) + g + m * 27 + fascia * 68
      green = (heart ? 52 : 49) + g + m * 32 + fascia * 129
      blue = (heart ? 48 : 44) + g + m * 31 + fascia * 114
      rise = 0.11 * m + 0.12 * warp + fascia * 0.19
      break
    }
    case 'fat': case 'sinus': case 'pancreas': case 'adrenals': {
      const loose = b.material === 'fat' || b.material === 'sinus'
      const l = sample(2, u * (loose ? 12 : 24), v * (loose ? 13 : 23), lod)
      const lobule = l * 0.88 + sample(2, sy * 5.3, sx * 5.3, lod) * 0.36 + t * 0.12
      const seam = b.material === 'fat' ? sat(1.2 - dist * 1.6) : 0
      red = (loose ? 230 : 214) + 12 * lobule + g
      green = (loose ? 175 : 138) + 22 * lobule + g - 19 * seam
      blue = (loose ? 76 : 82) + 31 * lobule + g + 44 * seam
      rise = 0.19 * lobule - 0.16 * seam
      break
    }
    case 'bone': case 'spongiosa': {
      const marrow = b.material === 'spongiosa'
      const thick = marrow ? 0 : b.lined ? 1 : sat(1.66 - dist / (1.16 + mid * 0.41))
      const bony = sample(4, u * 25.1, v * 25.2, lod) * 0.89 + t * 0.2
      const fraction = (y / mm - b.min[1]) / (b.max[1] - b.min[1])
      const shaft = marrow && b.part !== 'clavicle' ? sat((Math.min(fraction, 1 - fraction) - 0.17) * 6.5) : 0
      const fat = shaft * sat(dist * 0.74) * (1 - sat((bony - 0.4) * 0.45))
      const t2 = sample(2, u * 18.6, v * 16.3, lod)
      const mineral = sat(bony * 0.44 + 0.48)
      red = 123 + mineral * 111 + fat * (94 - mineral * 96 + t2 * 12)
      green = 46 + mineral * 158 + fat * (109 - mineral * 123 + t2 * 20)
      blue = 33 + mineral * 128 + fat * (38 - mineral * 68 + t2 * 17)
      red += (233 - red) * thick + g
      green += (210 - green) * thick + g
      blue += (177 - blue) * thick + g
      rise = (1 - thick) * ((mineral - 0.84) * 0.36 * (1 - fat) + 0.08 * fat * t2) + 0.019 * t
      break
    }
    case 'lung': {
      const alveoli = sample(3, u * 15.6, v * 15.8, lod)
      const finePores = sample(3, v * 32, u * 32, lod)
      const d = alveoli * 0.83 + finePores * 0.39 + t * 0.18 + warp * 0.43
      red = 179 + d * 40 + g; green = 104 + d * 34 + g; blue = 102 + d * 31 + g
      rise = d * 0.115 + mid * 0.12
      break
    }
    case 'liver': case 'kidneys': case 'pyramids': case 'medulla': case 'thyroid': case 'pituitary': {
      const pyramid = b.material === 'pyramids'
      const renal = b.material === 'kidneys'
      let line = 0
      if (renal || pyramid) {
        const dy = y + (x > 0 ? 254 : 269), dx = Math.abs(x) - (x > 0 ? 46 : 54)
        const theta = Math.atan2(dy, dx) * 192 + 0.29 * mid
        line = sample(1, theta, (dx + z) * 3.1, lod) * (pyramid ? 12 : 6)
      }
      const m = 0.84 * t + 0.28 * sample(5, 5.5 * sx, 5 * sy, lod)
      const cortex = sat(0.86 - dist * 0.58)
      red = (renal ? 176 : pyramid ? 129 : 130) + g + 23 * m + line + cortex * 30
      green = (renal ? 82 : pyramid ? 42 : 51) + g + 18 * m + line + cortex * 21
      blue = (renal ? 59 : 42) + g + 16 * m + line + cortex * 18
      rise = 0.055 * t + mid * 0.1 + line * 0.003
      break
    }
    case 'cortex': case 'white': case 'deep': case 'gray': case 'arbor': case 'cerebellum': {
      const white = b.material === 'white' || b.material === 'arbor'
      const nuclei = b.material === 'deep' || b.material === 'gray'
      const fissure = white || nuclei ? 0 : sat(1 - dist * 1.54)
      const d = g * 0.79 + t * 4 - fissure * 54
      red = (white ? 232 : nuclei ? 148 : 183) + d
      green = (white ? 206 : nuclei ? 99 : 134) + d
      blue = (white ? 178 : nuclei ? 83 : 117) + d
      rise = d * 0.005 - fissure * 0.29
      break
    }
    case 'blood': case 'bronchi': case 'trachea': case 'gut': case 'bladder': case 'ureters': case 'gallbladder': {
      const blood = b.material === 'blood'
      const airway = b.material === 'trachea' || b.material === 'bronchi'
      const lining = sat(1.3 - dist * (blood ? 1.95 : 1.25))
      const vein = blood && rgb[i + 1] > 120
      const thick = airway ? 1 : blood ? 0.53 : 1.8
      const core = b.lined ? 0 : sat((dist - thick) * 3.2 + 0.22)
      const fascia = b.material === 'gut' ? sat(1 - Math.abs(dist - 0.8 - mid * 0.19) * 3.3) : 0
      const d = g + t * 7 + lining * 39 + fascia * 22
      red = (airway ? 194 : vein ? 139 : 181) + d
      green = (airway ? 155 : blood ? 90 : 107) + d
      blue = (airway ? 128 : vein ? 111 : 81) + d
      if (b.material === 'gallbladder') { red -= 27; green += 19; blue -= 18 }
      red += (53 - red) * core; green += (17 - green) * core; blue += (25 - blue) * core
      rise = t * 0.054 + lining * 0.13 - core * 0.8
      break
    }
    case 'choroid': case 'iris': case 'vitreous': case 'aqueous': case 'lens': {
      const iris = b.material === 'iris', dark = iris || b.material === 'choroid'
      const gloss = 1 / (1 + dist * 0.46)
      const d = gloss * 57 + g * 0.34
      red = (dark ? 42 : b.material === 'lens' ? 184 : 79) + d
      green = (dark ? iris ? 85 : 32 : b.material === 'lens' ? 206 : 119) + d
      blue = (dark ? iris ? 83 : 34 : b.material === 'lens' ? 204 : 130) + d
      rise = dark ? t * 0.02 : 0.6 - gloss * 1.2
      break
    }
    default: {
      const gel = b.material === 'nucleus', ring = b.material === 'disc'
      const q = g * 0.62 + (ring ? 11 * Math.sin(dist * 5.8 + mid) : 0) + 4 * t
      red = (gel ? 154 : ring ? 208 : 229) + q
      green = (gel ? 177 : ring ? 185 : 205) + q
      blue = (gel ? 171 : ring ? 159 : 174) + q
      rise = q * 0.004
    }
  }
  rgb[i] = red; rgb[i + 1] = green; rgb[i + 2] = blue
  return rise
}

// Add reflected light to a *real* recessed mesh, not to a filled cut face.
export function surfaceTexture(b: Material, x: number, y: number, z: number, lod: number) {
  if (b.axis) {
    const ax = b.axis[0], ay = b.axis[1], az = b.axis[2]
    const u = (Math.abs(x) * ay - y * ax) + (az * y - ay * z) * 0.56 + noise(x * 0.06, y * 0.1)
    const v = Math.abs(x) * ax + y * ay + z * az
    return sample(1, u * 9.2, v * 4.2, lod)
  }
  const u = x + z * 0.58 + y * 0.24, v = y - z * 0.84 - x * 0.29
  return sample(b.material === 'lung' ? 3 : 5, u * 10, v * 11, lod)
}
