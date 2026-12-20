import type { SectionMesh } from './sections'
import type { V3 } from './geometry'

// Additional, registered teaching geometry for the section lab only. Each insert
// inherits its atlas owner, so hiding a structure also hides everything inside it.
export type SectionLayer = SectionMesh & { owner?: number; layer?: string; title?: string }
type Member = { part: string; layer: string; title?: string; side: number; n: number; m: number; rgb?: V3 }
export const mm = 1656

export async function readTissues(source: SectionMesh[]) {
  const response = await fetch('/atlas/section-detail.bin?v=2', { cache: 'force-cache' })
  if (!response.ok) throw new Error('İç yapı modeli indirilemedi.')
  const file = await response.blob()
  const packed = new Uint8Array(await file.slice(0, 2).arrayBuffer())
  const buffer = packed[0] === 31 && packed[1] === 139
    ? await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : await file.arrayBuffer()
  const length = new DataView(buffer).getUint32(0, true)
  const { members, directions }: { members: Member[]; directions: Record<string, V3> } =
    JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
  let offset = length + 4
  const maps = new Uint8Array(buffer, offset, 6 * 512 * 512)
  offset += maps.length
  const meshes: SectionLayer[] = [...source]
  const sides = source.map(b => {
    if (!b.isolated) return 0
    let x = 0
    for (const index of b.isolated) x += b.points[3 * index]
    return Math.sign(x)
  })
  for (const { part, n, m, layer, title, side, rgb } of members) {
    const owner = source.findIndex(b => b.part === part)
    if (owner < 0 || n > 65535 || m % 3 !== 0) throw new Error('Model sürümü uyuşmuyor.')
    const { system, family } = source[owner]
    // Delta-encoded coordinates in 1/24 mm and delta-encoded triangle indices.
    const xyz = new Int16Array(buffer, offset, n * 3)
    offset += 6 * n
    const points = new Float32Array(n * 3)
    for (let i = 0; i < points.length; i++) {
      if (i >= 3) xyz[i] += xyz[i - 3]
      points[i] = xyz[i] / (24 * mm)
    }
    const indices = new Uint16Array(buffer, offset, m)
    offset += 2 * m
    for (let i = 1; i < m; i++) indices[i] += indices[i - 1]
    const normals = new Int8Array(buffer, offset, n * 3)
    offset += n * 3
    const colors = rgb ? new Uint8Array(n * 3) : new Uint8Array(buffer, offset, n * 3)
    if (rgb) for (let i = 0; i < colors.length; i += 3) colors.set(rgb, i)
    else offset += n * 3
    offset += offset % 2
    const selected = sides[owner]
    let isolated: Uint16Array | undefined
    if (selected && side && side !== selected) isolated = new Uint16Array(0)
    if (selected && !side) {
      const keep: number[] = []
      for (let i = 0; i < m; i += 3) {
        const a = indices[i], b = indices[i + 1], c = indices[i + 2]
        if ((points[a * 3] + points[b * 3] + points[c * 3]) * selected > 0) keep.push(a, b, c)
      }
      isolated = new Uint16Array(keep)
    }
    const mesh = { system, part, family, points, colors, indices, normals, isolated }
    if (layer === 'shell') meshes[owner] = mesh
    else meshes.push({ ...mesh, layer, title, owner: owner + 1 })
  }
  if (offset !== buffer.byteLength) throw new Error('İç yapı modeli eksik.')
  return { meshes, directions, maps }
}

export function tissueOf({ part, system, family, layer }: SectionLayer) {
  if (layer) return layer
  if (system === 'skin') return 'fat'
  if (part.endsWith('cartilage') || part === 'auricle') return 'cartilage'
  if (part === 'disc' || part === 'heart' || part === 'trachea' || part === 'bronchi') return part
  if (system === 'skeleton') return /^(incisors|canines|premolars|molars)$/.test(part) ? 'tooth' : 'bone'
  if (system === 'muscular' || part === 'diaphragm') return 'muscle'
  if (system === 'circulatory' || system === 'detail') return 'blood'
  if (family === 'lungs') return 'lung'
  if (system === 'digestive' && part !== 'liver' && part !== 'pancreas' && part !== 'gallbladder') return 'gut'
  if (family === 'brain' && part !== 'white_matter' && part !== 'callosum') return 'cortex'
  if (system === 'nervous' && part !== 'eyeball' && part !== 'cerebellum') return 'white'
  return part
}

// Also intersect the vessels/airways that pass through an isolated organ. Pixels
// from these meshes are clipped to the organ's actual footprint on that plane.
export function embeddedIn(target: string, part: string) {
  if (target === 'lungs' || target.endsWith('_lung')) return part === 'bronchi' || part === 'pulmonary_a' || part === 'pulmonary_v'
  if (target === 'liver') return part === 'hepatic_v' || part === 'hepatic_a' || part === 'portal'
  if (target === 'kidneys') return part === 'renal_a' || part === 'renal_v'
  if (target === 'pancreas') return part === 'pancreatic'
  return false
}
