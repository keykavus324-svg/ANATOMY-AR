import * as T from 'three'
import { bodyAlpha, correctPosition, type Frame, type Meta, type RenderState } from './geometry'
import { probeModel, type Surface } from './picking'

// Quantised BodyParts3D geometry. Each independent block has a system and an
// anatomical structure ID, shared by picking, the labels and the atlas API.
type Block = { geometry: T.BufferGeometry; live?: T.BufferGeometry; halves?: T.BufferGeometry[]; system: string; part: string; family?: string }
let source: Promise<{ meta: Meta; blocks: Block[] }> | undefined
async function readModel() {
  const response = await fetch('/atlas/body.bin?parts=2', { signal: AbortSignal.timeout?.(30000) })
  if (!response.ok) throw new Error('3D atlas indirilemedi')
  const buffer = await response.arrayBuffer(),
    length = new DataView(buffer).getUint32(0, true)
  const meta: Meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, length)))
  let offset = 4 + length
  const blocks: Block[] = meta.blocks.map(({ system, part, n, m, split }) => {
    const geo = new T.BufferGeometry()
    const packed = new Int16Array(buffer, offset, n * 3)
    offset += n * 6
    const points = new Float32Array(n * 3)
    for (let i = 0; i < points.length; i++) points[i] = packed[i] / 30000
    geo.setAttribute('position', new T.BufferAttribute(points, 3))
    geo.setAttribute('normal', new T.BufferAttribute(new Int8Array(buffer, offset, n * 3), 3, true))
    offset += n * 3
    geo.setAttribute('pigment', new T.BufferAttribute(new Uint8Array(buffer, offset, n * 3), 3, true))
    offset += n * 3
    geo.setIndex(new T.BufferAttribute(new Uint16Array(buffer, offset, m), 1))
    offset += m * 2
    geo.computeBoundingSphere()
    // Viewing one small bone up close should not include the other hand or foot.
    const halves = split ? [0, split].map(start => {
      const half = new T.BufferGeometry()
      half.attributes = geo.attributes
      half.index = geo.index
      half.boundingSphere = geo.boundingSphere
      half.setDrawRange(start, start ? m - split : split)
      return half
    }) : undefined
    return { geometry: geo, halves, system, part, family: meta.families[part] }
  })
  return { meta, blocks }
}

// Only slower devices need a lighter triangle index for moving video. Vertices,
// landmarks and colors are shared with the full-resolution paused view.
let preparingLive = false
async function prepareLive(blocks: Block[]) {
  const { MeshoptSimplifier } = await import('meshoptimizer/simplifier')
  await MeshoptSimplifier.ready
  let start = performance.now()
  for (const block of blocks) {
    const geo = block.geometry
    if (!geo.index || geo.index.count < 3000 || block.system === 'skin') continue
    const [indices] = MeshoptSimplifier.simplify(
      new Uint32Array(geo.index.array),
      geo.getAttribute('position').array as Float32Array,
      3, Math.max(540, Math.floor(geo.index.count * 0.02) * 3), 0.0025, ['ErrorAbsolute'],
    )
    const live = new T.BufferGeometry()
    live.attributes = geo.attributes
    live.boundingSphere = geo.boundingSphere
    block.live = live.setIndex(new T.BufferAttribute(new Uint16Array(indices), 1))
    if (performance.now() - start > 36) {
      await new Promise((resolve) => setTimeout(resolve, 0))
      start = performance.now()
    }
  }
}
const vertex = `attribute vec3 pigment;
varying vec3 col; varying vec3 nor; varying vec3 loc;
uniform bool rigged;
uniform float laterality;
uniform float reveal;
uniform vec2 joints[12];
vec2 correct(vec3 v){
  float z=-v.y;
  int s=v.x>0.?0:1;
  if(z<0.)return joints[0]*clamp((v.y-.012)/.111,0.,1.15);
  if(abs(v.x)>.087+.058*z && z<.452){
    if(z<.16)return joints[2+s]*(z/.16);
    if(z<.303)return mix(joints[2+s],joints[4+s],(z-.16)/.143);
    return mix(joints[4+s],joints[6+s],min(1.14,(z-.303)/.082));
  }
  if(z<.296)return joints[1]*(z/.296);
  if(z<.551)return mix(joints[1],joints[8+s],(z-.296)/.255);
  return mix(joints[8+s],joints[10+s],min(1.1,(z-.551)/.209));
}
void main(){
  loc=position; col=pigment; nor=normalize(normalMatrix*normal);
  vec4 point=modelViewMatrix*vec4(position,1.0);
  if(rigged)point.xy+=correct(position)*vec2(1.,-1.);
  if(position.x*laterality>=0.)point.z+=reveal;
  gl_Position=projectionMatrix*point;
}`
const fragment = `varying vec3 col; varying vec3 nor; varying vec3 loc;
uniform float alpha; uniform float kind; uniform float selected;
uniform float laterality;
uniform sampler2D silhouette;
uniform vec4 maskUV;
void main(){
  float coverage=1.0;
  if(maskUV.w>0.0){
    vec2 uv=(gl_FragCoord.xy-maskUV.zw)*maskUV.xy+0.5;
    if(any(lessThan(uv,vec2(0.0))) || any(greaterThan(uv,vec2(1.0)))) discard;
    coverage=texture2D(silhouette,uv).r;
    if(coverage<0.01) discard;
  }
  vec3 N=normalize(nor); if(!gl_FrontFacing) N=-N;
  vec3 light=normalize(vec3(-.54,.72,.83));
  float lit=dot(N,light)*.5+.5;
  float rim=pow(1.0-abs(N.z),3.0);
  float sheen=pow(max(0.0,dot(N,normalize(light+vec3(0,0,1)))),36.0);
  float bounce=max(0.0,dot(N,normalize(vec3(.85,.32,-.45))));
  vec3 color=col*(vec3(.23,.22,.27)+vec3(.87,.86,.83)*lit)+vec3(.22,.26,.30)*bounce*bounce;
  color+=vec3(1.0,.92,.86)*sheen*(kind==2.0?.09:.19)+vec3(.16,.23,.26)*rim;
  if(selected>1. && loc.x*laterality>=0.){
    color=mix(color,vec3(.015,.68,.60)*(.51+.65*lit)+vec3(.03,.35,.30)*rim,.84);
  }else if(selected==1.) color+=col*.035+rim*vec3(.03,.13,.12);
  float detail=sin(loc.x*1100.+loc.y*242.+loc.z*93.)*sin(loc.z*1420.-loc.y*590.);
  if(kind==0.0) color+=detail*.018+sin(2537.*loc.y+loc.z*620.+sin(loc.x*210.)*9.)*.014;
  float opacity=alpha;
  if(kind==1.0){opacity=alpha*(.06+.94*rim); color=vec3(.39,.56,.66)+lit*.22;}
  if(kind==3.0 && alpha<1.0){opacity=mix(.81,alpha,smoothstep(.116,.142,loc.y));}
  if(kind==4.0 && alpha<1.0){opacity=mix(.055,alpha,smoothstep(.012,.08,abs(loc.x)));}
  if(alpha==1.0) color*=coverage;
  gl_FragColor=vec4(color,opacity*coverage);
}`

type Mesh = T.Mesh<T.BufferGeometry, T.ShaderMaterial>
export function loadModel() {
  source ||= readModel().catch((e) => {
    source = undefined
    throw e
  })
  return source
}

export async function makeView(canvas: HTMLCanvasElement) {
  const data = await loadModel()
  const pairs = new Set(data.meta.pairs)
  let lastFrame: Frame | undefined
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true })
  const renderer = gl ? new T.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true }) : null
  const scene = new T.Scene(),
    body = new T.Group(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 1, 50000)
  camera.position.z = 22000
  scene.add(body)
  const silhouette = { value: null as T.DataTexture | null }
  const maskUV = new T.Vector4(0, 0, 0, 0)
  const meshes: Mesh[] = data.blocks.map((block) => {
    const { part, system, family } = block
    const kind =
      system === 'skin' ? 1 : family === 'skull' ? 3 : family === 'ribs' ? 4 : system === 'skeleton' ? 2 : 0
    const material = new T.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      side: T.DoubleSide,
      uniforms: {
        alpha: { value: 1 },
        kind: { value: kind },
        selected: { value: 0 },
        laterality: { value: 0 },
        reveal: { value: 0 },
        rigged: { value: false },
        joints: { value: new Float32Array(24) },
        silhouette,
        maskUV: { value: maskUV },
      },
    })
    const mesh = new T.Mesh(block.geometry, material)
    mesh.userData = { part, system }
    body.add(mesh)
    return mesh
  })
  let lastWidth = 0,
    lastHeight = 0,
    slowFrames = 0,
    arView = false
  function draw({ width, height, visible, selected, focused, single, frame: f, camera: ar, frozen, side, marked }: RenderState) {
    if (width < 2 || height < 2) return
    lastFrame = f
    if (lastWidth !== width || lastHeight !== height || !!ar !== arView) {
      lastWidth = width
      lastHeight = height
      arView = !!ar
      renderer?.setPixelRatio(Math.min(window.devicePixelRatio || 1, ar ? 1.4 : 2))
      renderer?.setSize(width, height, false)
      camera.left = -width / 2
      camera.right = width / 2
      camera.top = height / 2
      camera.bottom = -height / 2
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
    }
    // One shared confidence texture clips all systems to the current person, not the letterbox.
    if (gl && f.mask) {
      const mask = f.mask
      const texture = silhouette.value
      if (!texture || texture.image.width !== mask.width || texture.image.height !== mask.height) {
        texture?.dispose()
        const next = new T.DataTexture(mask.pixels, mask.width, mask.height, T.RedFormat)
        next.magFilter = next.minFilter = T.LinearFilter
        silhouette.value = next
      } else texture.image.data = mask.pixels
      silhouette.value!.needsUpdate = true
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight
      maskUV.set(width / (w * mask.screenW), -height / (h * mask.screenH), w * (0.5 + mask.offsetX / width), h / 2)
    } else if (silhouette.value) {
      silhouette.value.dispose()
      silhouette.value = null
      maskUV.set(0, 0, 0, 0)
    }
    body.position.set(f.x - width / 2, height / 2 - f.y, 0)
    body.rotation.set(f.pitch, f.yaw, -f.roll, 'ZXY')
    body.scale.set(f.sx, f.sy, f.sy)
    // Only the detail dialog recenters a part. Focus keeps its position on the body.
    const target = single || (focused && selected)
    const half = side === 'Sol' ? 1 : 0
    const center = single && (data.meta.details[single]?.[half] ?? data.meta.bounds[single])
    const live = f.mask && !frozen && !target
    for (const [i, mesh] of meshes.entries()) {
      const block = data.blocks[i]
      const { system, part, family } = block
      const group = family || part
      const match = part === selected || family === selected
      mesh.geometry = single === part && block.halves ? block.halves[half] : live && block.live ? block.live : block.geometry
      if (system === 'skin') mesh.visible = !ar && !single
      else if (target)
        mesh.visible = part === target || family === target || (target === 'heart' && (part === 'coronary' || part === 'heart_vessels'))
      else mesh.visible = visible.includes(system)
      if (!mesh.visible) continue
      if (center) mesh.position.set(-center[0], -center[1], -center[2])
      else mesh.position.set(0, 0, 0)
      let alpha = 1
      if (system === 'skin') alpha = focused || visible.length === 1 ? 0.43 : 0.34
      else if (!target && visible.length > 1 && !match) {
        if (system === 'muscular') alpha = visible.length > 2 ? 0.035 : 0.23
        if (system === 'skeleton' && (group === 'ribs' || group === 'skull' || group === 'pelvis'))
          alpha = group === 'skull' ? 0.32 : 0.46
        if (system === 'respiratory' && group === 'lungs' && visible.includes('circulatory')) alpha = 0.95
      }
      const mat = mesh.material
      // A shallow cutaway exposes the selected structure without shifting its
      // location in the orthographic projection or its attached label.
      const focus = match || (selected === 'heart' && part === 'coronary')
      const highlight = marked && match && (!target || !!single)
      mat.uniforms.laterality.value = highlight && side ? (side === 'Sol' ? 1 : -1) : 0
      mat.uniforms.reveal.value = highlight ? f.sy * 0.45 : !target && visible.length > 1 && focus ? f.sy * 0.045 : 0
      mat.uniforms.rigged.value = !!f.offsets
      if (f.offsets) mat.uniforms.joints.value = f.offsets
      mat.uniforms.alpha.value = alpha
      mat.uniforms.selected.value = highlight ? 2 : match ? 1 : 0
      mat.transparent = alpha < 1
      mat.depthWrite = alpha === 1
      mat.side = alpha < 1 ? T.FrontSide : T.DoubleSide
      mesh.renderOrder = system === 'skin' ? 4 : system === 'muscular' ? 3 : system === 'skeleton' ? 2 : 1
    }
    body.updateMatrixWorld()
    if (live && renderer && !preparingLive) {
      const start = performance.now()
      requestAnimationFrame(() => {
        slowFrames = performance.now() - start > 95 ? slowFrames + 1 : 0
        if (slowFrames >= 2 && !preparingLive) {
          preparingLive = true
          void prepareLive(data.blocks).catch(() => console.warn('Tam çözünürlüklü model kullanılıyor.'))
        }
      })
    }
    if (renderer) renderer.render(scene, camera)
    else rasterize(canvas, meshes, width, height, f.offsets, f.mask)
  }
  function pick(x: number, y: number, radius = 4) {
    if (!lastFrame) return []
    const surfaces: Surface[] = []
    const dx = x - lastWidth / 2, dy = y - lastHeight / 2
    const sphere = new T.Sphere()
    for (const mesh of meshes) {
      if (!mesh.visible || !mesh.userData.part) continue
      // On an orthographic view the projected bounds safely reject distant
      // meshes. Camera-tracked limbs can move outside their rest-pose bounds.
      if (!lastFrame.offsets && mesh.geometry.boundingSphere) {
        sphere.copy(mesh.geometry.boundingSphere).applyMatrix4(mesh.matrixWorld)
        if ((sphere.center.x - dx) ** 2 + (sphere.center.y + dy) ** 2 > (sphere.radius + radius) ** 2) continue
      }
      const part = mesh.userData.part === 'heart_vessels' ? 'heart' : mesh.userData.part
      const { start, count } = mesh.geometry.drawRange
      surfaces.push({ part, positions: mesh.geometry.getAttribute('position').array,
        indices: mesh.geometry.index!.array.subarray(start, start + count), matrix: mesh.matrixWorld.elements,
        alpha: mesh.material.uniforms.alpha.value })
    }
    return probeModel(surfaces, lastFrame, dx, dy, radius, pairs)
  }
  function dispose() {
    silhouette.value?.dispose()
    for (const mesh of meshes) mesh.material.dispose()
    renderer?.dispose()
    renderer?.forceContextLoss()
  }
  return { draw, pick, dispose, meta: data.meta }
}

// Z-buffer fallback for browsers where WebGL is disabled. This uses the same
// 3D vertex buffers and projection as the accelerated viewer.
function rasterize(
  canvas: HTMLCanvasElement,
  meshes: Mesh[],
  width: number,
  height: number,
  offsets?: Float32Array,
  mask?: Frame['mask'],
) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const scale = Math.min(1, 990 / Math.max(height, width))
  const w = (canvas.width = Math.round(width * scale)),
    h = (canvas.height = Math.round(height * scale))
  const img = ctx.createImageData(w, h),
    zbuf = new Float32Array(w * h).fill(-Infinity)
  for (const mesh of meshes) {
    if (!mesh.visible || mesh.material.uniforms.alpha.value < 0.5) continue
    const geometry = mesh.geometry,
      p = geometry.getAttribute('position'),
      n = geometry.getAttribute('normal'),
      c = geometry.getAttribute('pigment')
    const idx = geometry.index!.array,
      normalMatrix = new T.Matrix3().getNormalMatrix(mesh.matrixWorld)
    const point = new T.Vector3(),
      norm = new T.Vector3(),
      v = new Float32Array(p.count * 6)
    for (let i = 0; i < p.count; i++) {
      const j = i * 6
      point.fromBufferAttribute(p, i).applyMatrix4(mesh.matrixWorld)
      norm.fromBufferAttribute(n, i).applyMatrix3(normalMatrix).normalize()
      const value = (0.7 + (-norm.x * 0.15 + norm.y * 0.21 + norm.z * 0.25)) * 255
      const screen = { x: point.x, y: -point.y }
      if (offsets) correctPosition(p.getX(i), p.getY(i), offsets, screen)
      v[j] = w / 2 + screen.x * scale
      v[j + 1] = h / 2 + screen.y * scale
      const side = p.getX(i) * mesh.material.uniforms.laterality.value >= 0
      const highlight = side && mesh.material.uniforms.selected.value > 1
      v[j + 2] = point.z + (side ? mesh.material.uniforms.reveal.value : 0)
      v[j + 3] = (highlight ? 0.06 : c.getX(i)) * value
      v[j + 4] = (highlight ? 0.74 : c.getY(i)) * value
      v[j + 5] = (highlight ? 0.66 : c.getZ(i)) * value
    }
    const { start, count } = geometry.drawRange
    for (let j = start; j < Math.min(idx.length, start + count); j += 3) {
      const a = idx[j] * 6,
        b = idx[j + 1] * 6,
        d = idx[j + 2] * 6
      const ax = v[a],
        ay = v[a + 1],
        bx = v[b],
        by = v[b + 1],
        cx = v[d],
        cy = v[d + 1]
      const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if (!det) continue
      const xmin = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        xmax = Math.min(w - 1, Math.max(ax, bx, cx))
      const ymax = Math.min(h - 1, Math.max(ay, by, cy))
      for (let y = Math.max(0, Math.ceil(Math.min(ay, by, cy))); y <= ymax; y++)
        for (let x = xmin; x <= xmax; x++) {
          const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det,
            r = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det,
            q = 1 - u - r
          if (u < 0 || r < 0 || q < 0) continue
          const z = u * v[a + 2] + r * v[b + 2] + q * v[d + 2],
            k = y * w + x
          if (z < zbuf[k]) continue
          zbuf[k] = z
          for (let channel = 0; channel < 3; channel++)
            img.data[k * 4 + channel] =
              u * v[a + 3 + channel] + r * v[b + 3 + channel] + q * v[d + 3 + channel]
          img.data[k * 4 + 3] = 255
        }
    }
  }
  if (mask) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4 + 3
        if (img.data[i]) img.data[i] = bodyAlpha(mask, (x - w / 2) / scale, (y - h / 2) / scale)
      }
    }
  }
  ctx.putImageData(img, 0, 0)
}
