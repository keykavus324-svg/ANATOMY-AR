import { useEffect, useRef } from 'react'
import { flushSync } from 'react-dom'
import type { PoseLandmarker, PoseLandmarkerResult } from '@mediapipe/tasks-vision'
import type { Frame, Vec2 } from '../lib/geometry'
import type { Camera, Tracking } from '../lib/media'
export type { Camera, Tracking } from '../lib/media'

interface FeedProps {
  camera: Camera
  framing: Frame['mask']
  frozen: boolean
  track: (pose: Tracking | null) => void
  status: (s: string | null) => void
}

// Subpixel pose noise should not make a still body swim under the overlay.
function stablePose(pose: Tracking, last: Tracking) {
  const tolerance = Math.max(1, pose.span * 0.006)
  if (
    Math.hypot(pose.x - last.x, pose.y - last.y) > tolerance ||
    Math.abs(pose.span - last.span) > tolerance ||
    Math.abs(pose.length - last.length) > tolerance * 2 ||
    Math.abs(pose.roll - last.roll) > 0.01 ||
    Math.abs(pose.yaw - last.yaw) > 0.02
  ) return false
  return pose.landmarks.every((p, i) => {
    const q = last.landmarks[i]
    if (!p || !q) return p === q
    if (Math.abs(p.y) > pose.source.height / 2) return true
    return Math.hypot(p.x - q.x, p.y - q.y) < tolerance * 3
  })
}

export function CameraFeed({ camera, framing, frozen, track, status }: FeedProps) {
  const video = useRef<HTMLVideoElement>(null)
  const image = useRef<HTMLCanvasElement>(null)
  const { stream, mode, front } = camera
  useEffect(() => {
    if (!stream || !video.current) return
    const el = video.current
    el.srcObject = stream
    return () => {
      el.srcObject = null
    }
  }, [stream])
  useEffect(() => {
    const el = video.current
    if (!stream || !el) return
    if (frozen) el.pause()
    else el.play().catch((error) => {
      if (error.name !== 'AbortError' && el.srcObject === stream) {
        track(null)
        status(null)
      }
    })
  }, [stream, frozen, status, track])
  useEffect(() => {
    if (mode === 'sample') {
      // Pixel registration on the local example photograph.
      const point = (x: number, y: number) => ({ x: x - 768, y: y - 512 })
      const joints: (Vec2 | null)[] = Array(33).fill(null)
      joints[2] = point(789, 124)
      joints[5] = point(730, 124)
      joints[13] = point(978, 593)
      joints[14] = point(544, 588)
      joints[15] = point(1001, 805)
      joints[16] = point(506, 799)
      joints[19] = point(993, 931)
      joints[20] = point(511, 923)
      joints[23] = point(860, 842)
      joints[24] = point(651, 842)
      track({
        ...point(762, 349),
        source: { width: 1536, height: 1024 },
        span: 334,
        length: 497,
        roll: 0,
        yaw: 0,
        landmarks: joints,
      })
      status('Örnek görüntü')
    }
  }, [mode, track, status])
  useEffect(() => {
    const el = video.current
    const canvas = image.current
    if (!el || !canvas || !stream || mode !== 'live') return
    const ctx = canvas.getContext('2d', { alpha: false })
    const probe = document.createElement('canvas')
    const preview = probe.getContext('2d', { alpha: false })
    if (!ctx || !preview) {
      status(null)
      return
    }
    let disposed = false,
      frame = 0,
      detector: PoseLandmarker | undefined
    let nextFrame = 0,
      lastVideoTime = -1,
      source = { width: 0, height: 0 },
      displayed: Tracking | null = null,
      previous: Tracking | null = null
    track(null)
    status('Vücut takibi hazırlanıyor…')
    function lost(message: string | null) {
      displayed = previous = null
      flushSync(() => {
        track(null)
        status(message)
      })
    }
    function register(result: PoseLandmarkerResult) {
      const pose = result.landmarks[0]
      const silhouette = result.segmentationMasks?.[0]
      if (
        !pose ||
        !silhouette ||
        pose[11].x <= pose[12].x ||
        [pose[11], pose[12]].some((p) =>
          p.visibility < 0.55 || !(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1))
      ) return lost('Omuzlarınızı kameraya gösterin')

      // Use centered image coordinates, independent of the viewport and of all input gestures.
      const project = (k: number) => ({
        x: (pose[k].x - 0.5) * source.width * (front ? -1 : 1),
        y: (pose[k].y - 0.5) * source.height,
      })
      const a = project(11), b = project(12), c = project(23), d = project(24)
      const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2
      const span = Math.hypot(a.x - b.x, a.y - b.y)
      if (span < Math.min(source.width, source.height) * 0.07) return lost('Kameraya biraz yaklaşın')
      const measured = Math.hypot((c.x + d.x) / 2 - x, (c.y + d.y) / 2 - y)
      const hips = Math.min(pose[23].visibility, pose[24].visibility) > 0.45 && measured > span * 0.8
      const length = hips ? Math.min(span * 2.15, Math.max(span * 1.2, measured)) : span * 1.55
      const roll = Math.atan2((a.y - b.y) * Math.sign(a.x - b.x), Math.abs(a.x - b.x))
      const world = result.worldLandmarks[0]
      const turn = world ? Math.atan2(world[11].z - world[12].z, Math.abs(world[11].x - world[12].x)) : 0
      const yaw = Math.max(-0.7, Math.min(0.7, turn)) * (front ? -1 : 1)

      // Suppress landmark noise at rest, but follow deliberate movement without a long tail.
      const smooth = (before: number, now: number, unit = span) => {
        const delta = now - before
        const amount = Math.abs(delta) / unit
        return amount < 0.002 ? before : before + delta * Math.min(1, 0.18 + amount * 14)
      }
      const landmarks = pose.map((landmark, i) => {
        if (landmark.visibility < 0.42 || (!hips && (i === 23 || i === 24))) return null
        const prior = previous?.landmarks[i], next = project(i)
        if (prior) {
          next.x = smooth(prior.x, next.x)
          next.y = smooth(prior.y, next.y)
        }
        return next
      })
      const { width, height } = silhouette
      const confidence = silhouette.getAsFloat32Array()
      const pixels = new Uint8Array(confidence.length)
      const priorMask = displayed?.mask?.pixels
      let changed = 0
      let left = width, right = 0
      for (let i = 0; i < pixels.length; i++) {
        pixels[i] = Math.min(255, Math.max(0, (confidence[i] - 0.48) * 640))
        if (priorMask && Math.abs(pixels[i] - priorMask[i]) > 165) changed++
        if (pixels[i] > 192) {
          const column = i % width
          left = Math.min(left, column)
          right = Math.max(right, column + 1)
        }
      }
      if (right <= left) return lost('Omuzlarınızı kameraya gösterin')

      // Keep a little room around the silhouette. Small changes at its edges
      // should not cause the camera to keep zooming or panning at rest.
      const bodyWidth = (right - left) * source.width / width
      const center = ((left + right) / width - 1) * source.width * (front ? -0.5 : 0.5)
      const target = Math.min(source.width, Math.max(source.height * 0.6, bodyWidth * 1.13))
      const prior = previous?.mask
      const cropWidth = prior && Math.abs(target - prior.cropWidth) < prior.cropWidth * 0.04
        ? prior.cropWidth : target
      const slack = Math.max(0, (cropWidth - bodyWidth * 1.04) / 2)
      const cropX = Math.max(center - slack, Math.min(center + slack, prior?.cropX ?? center))
      const mask = { pixels, width, height, cropWidth, cropX }
      const value: Tracking = { x, y, span, length, roll, yaw, landmarks, source, mask }
      if (previous) {
        value.x = smooth(previous.x, x)
        value.y = smooth(previous.y, y)
        value.span = smooth(previous.span, span)
        value.length = smooth(previous.length, length)
        value.roll = smooth(previous.roll, roll, 1)
        value.yaw = smooth(previous.yaw, yaw, 1)
      }
      previous = value
      const maskTolerance = (span * width / source.width) ** 2 * 0.06
      if (displayed && changed < maskTolerance && stablePose(value, displayed)) return
      displayed = value
      // Present the measured image, its mask, joints and labels in the same paint.
      flushSync(() => {
        track(value)
        status('Vücut algılandı')
      })
    }
    const step = (time: number) => {
      if (disposed || !detector) return
      frame = requestAnimationFrame(step)
      if (el.paused || document.hidden || time < nextFrame) return
      if (el.readyState < 2 || !el.videoWidth || !el.videoHeight || stream.getVideoTracks()[0]?.muted) {
        if (previous) lost('Kamera bekleniyor…')
        return
      }
      // A slow device can paint the same frame twice. Its registration is still valid.
      if (lastVideoTime === el.currentTime) return
      lastVideoTime = el.currentTime
      try {
        if (source.width !== el.videoWidth || source.height !== el.videoHeight) {
          displayed = previous = null
          source = { width: el.videoWidth, height: el.videoHeight }
          canvas.width = source.width
          canvas.height = source.height
          const k = Math.min(1, 512 / Math.max(canvas.width, canvas.height))
          probe.width = Math.round(canvas.width * k)
          probe.height = Math.round(canvas.height * k)
        }
        ctx.drawImage(el, 0, 0)
        preview.drawImage(canvas, 0, 0, probe.width, probe.height)
        detector.detectForVideo(probe, time, register)
        nextFrame = Math.max(time + 40, performance.now() + 8)
      } catch {
        cancelAnimationFrame(frame)
        lost(null)
      }
    }
    async function run() {
      try {
        const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision')
        const files = await FilesetResolver.forVisionTasks('/pose/wasm')
        if (disposed) return
        detector = await PoseLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: '/pose/pose_landmarker_lite.task', delegate: 'CPU' },
          runningMode: 'VIDEO',
          numPoses: 1,
          outputSegmentationMasks: true,
          minPoseDetectionConfidence: 0.5,
          minTrackingConfidence: 0.5,
        })
        if (disposed) {
          detector.close()
          return
        }
        frame = requestAnimationFrame(step)
      } catch {
        if (!disposed) lost(null)
      }
    }
    void run()
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      detector?.close()
    }
  }, [mode, stream, front, status, track])
  if (mode === 'sample')
    return (
      <div className="camera-sample">
        <img src="/images/demo.webp" alt="Giyinik bir yetişkin üzerinde örnek hizalama" />
      </div>
    )
  const mirror = { transform: front ? 'scaleX(-1)' : undefined }
  return (
    <>
      <video className="camera-stream" ref={video} muted playsInline style={mirror} />
      <canvas
        className="camera-stream"
        ref={image}
        aria-hidden="true"
        hidden={!framing}
        style={framing && {
          ...mirror,
          width: Math.abs(framing.screenW),
          height: framing.screenH,
          left: `calc(50% + ${framing.offsetX}px)`,
          top: '50%',
          translate: '-50% -50%',
        }}
      />
    </>
  )
}
