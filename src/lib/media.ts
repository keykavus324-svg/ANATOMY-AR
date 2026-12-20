import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { bindPose, type BodyMask, type Frame, type Meta, type Vec2 } from './geometry'

export function useSize<E extends HTMLElement>() {
  const element = useRef<E>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const node = element.current
    if (!node) return
    const observer = new ResizeObserver(() => setSize({ width: node.clientWidth, height: node.clientHeight }))
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return { element, ...size }
}

export type Tracking = {
  x: number
  y: number
  span: number
  length: number
  roll: number
  yaw: number
  landmarks: (Vec2 | null)[]
  source: { width: number; height: number }
  mask?: BodyMask & { cropWidth: number; cropX: number }
}

// The atlas, lens, silhouette and fingertips must share one crop and projection.
export function useCameraFrame({ mode, front }: Camera, pose: Tracking | null, meta: Meta | null, w: number, h: number) {
  return useMemo(() => {
    if (!mode || !pose || !w || !h) return null
    const { x, y, roll, yaw, source, mask } = pose
    const frame: Frame = {
      x, y, roll, yaw, pitch: 0,
      sx: pose.span / (meta?.shoulders ?? 0.197) / Math.cos(yaw) * (mode === 'live' && front ? -1 : 1),
      sy: pose.length / (meta?.hips ?? 0.296),
    }
    const cropWidth = mask && h > w ? mask.cropWidth : source.width
    const fit = mode === 'sample' ? h / source.height : Math.min(w / cropWidth, h / source.height)
    const excess = Math.max(0, (source.width * fit - w) / 2)
    const offsetX = mask ? Math.max(-excess, Math.min(excess, -mask.cropX * fit)) : 0
    frame.offsets = bindPose(frame, pose.landmarks, fit)
    frame.sx *= fit
    frame.sy *= fit
    frame.x = x * fit + w / 2 + offsetX
    frame.y = y * fit + h / 2
    if (mask) frame.mask = { ...mask, offsetX, screenW: source.width * fit * Math.sign(frame.sx), screenH: source.height * fit }
    return { frame, fit }
  }, [mode, front, pose, meta, w, h])
}

export type Camera = ReturnType<typeof useCamera>
export function useCamera() {
  const [stream, setStream] = useState<MediaStream | null>(null)
  const [mode, setMode] = useState<'live' | 'sample' | null>(null)
  const [front, setFront] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const [canFlip, setCanFlip] = useState(false)
  const inFlight = useRef(0)
  const running = useRef<MediaStream | null>(null)
  const stop = useCallback(() => {
    running.current?.getTracks().forEach((t) => t.stop())
    running.current = null
  }, [])
  const cancel = useCallback(() => {
    inFlight.current++
    setLoading(false)
    setMessage('')
  }, [])
  const close = useCallback(() => {
    cancel()
    stop()
    setStream(null)
    setMode(null)
  }, [cancel, stop])
  useEffect(() => {
    window.addEventListener('pagehide', close)
    return () => {
      window.removeEventListener('pagehide', close)
      cancel()
      stop()
    }
  }, [close, cancel, stop])
  async function open(selfie = false) {
    const request = ++inFlight.current
    setMessage('')
    setLoading(true)
    try {
      if (!navigator.mediaDevices?.getUserMedia)
        throw new DOMException('Kamera desteklenmiyor', 'NotSupportedError')
      const constraints = {
        audio: false,
        video: {
          facingMode: { ideal: selfie ? 'user' : 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
      }
      let live: MediaStream
      try {
        live = await navigator.mediaDevices.getUserMedia(constraints)
      } catch (err) {
        // Some mobile browsers need the old camera released before switching.
        if (
          !running.current ||
          request !== inFlight.current ||
          !(err instanceof DOMException) ||
          err.name !== 'NotReadableError'
        )
          throw err
        stop()
        live = await navigator.mediaDevices.getUserMedia(constraints)
      }
      if (request !== inFlight.current) {
        live.getTracks().forEach((t) => t.stop())
        return false
      }
      stop()
      running.current = live
      setStream(live)
      setMode('live')
      const faced = live.getVideoTracks()[0].getSettings().facingMode
      setFront(faced ? faced === 'user' : selfie)
      navigator.mediaDevices
        .enumerateDevices?.()
        .then((devices) => setCanFlip(devices.filter((d) => d.kind === 'videoinput').length > 1))
        .catch(() => setCanFlip(true))
      live.getVideoTracks()[0].onended = () => {
        if (running.current === live) close()
      }
      return true
    } catch (e) {
      if (request !== inFlight.current) return false
      if (!running.current && mode === 'live') {
        setStream(null)
        setMode(null)
      }
      const reason = e instanceof Error ? e.name : ''
      setMessage(
        reason === 'NotAllowedError'
          ? 'Kamera izni verilmedi. Tarayıcıda siteye kamera izni verin veya uygulamayı ayrı bir sekmede açın.'
          : reason === 'NotFoundError'
            ? 'Kamera bulunamadı. Bir kamera bağlayın veya örnek görüntüyü deneyin.'
            : reason === 'NotReadableError'
              ? 'Kamera başka bir uygulamada kullanılıyor olabilir. Diğer uygulamayı kapatıp yeniden deneyin.'
              : 'Kameraya erişilemiyor. Güvenli bir bağlantı ve kamera desteği gerekiyor.',
      )
      return false
    } finally {
      if (request === inFlight.current) setLoading(false)
    }
  }
  function sample() {
    close()
    setMode('sample')
  }
  return { mode, stream, front, canFlip, loading, message, close, cancel, open, sample }
}
