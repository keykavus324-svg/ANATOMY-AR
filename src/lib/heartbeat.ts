// A single, adjustable clock drives the teaching model. Nothing here reads a
// sensor: the trace, contraction, flow and valve sounds are all illustrative.
const ramp = (p: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (p - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const wave = Float32Array.from({ length: 1024 }, (_, i) => {
  const peak = (center: number, width: number) => Math.exp(-0.5 * ((i / 1024 - center) / width) ** 2)
  return 0.15 * peak(0.105, 0.023) - 0.14 * peak(0.261, 0.009) + peak(0.286, 0.008) - 0.29 * peak(0.31, 0.011) + 0.31 * peak(0.55, 0.053)
})

function valveSound(ac: AudioContext, second: boolean) {
  if (ac.state !== 'running') return
  const now = ac.currentTime, tone = ac.createOscillator(), gain = ac.createGain()
  tone.frequency.setValueAtTime(second ? 119 : 94, now)
  tone.frequency.exponentialRampToValueAtTime(second ? 72 : 49, now + 0.1)
  gain.gain.setValueAtTime(0, now)
  gain.gain.linearRampToValueAtTime(second ? 0.13 : 0.2, now + 0.014)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + (second ? 0.11 : 0.16))
  tone.connect(gain).connect(ac.destination)
  tone.start(now)
  tone.stop(now + 0.17)
}

export function playBeat(organ: SVGGElement, trace: HTMLCanvasElement, clock: { current: number },
  rate: number, speed: number, sound: AudioContext | null) {
  const ctx = trace.getContext('2d')!
  const w = trace.clientWidth, h = trace.clientHeight, pixel = Math.min(2, devicePixelRatio)
  trace.width = Math.ceil(w * pixel)
  trace.height = Math.ceil(h * pixel)
  ctx.scale(pixel, pixel)
  ctx.strokeStyle = '#60f4ce'
  ctx.lineWidth = 1.9
  ctx.lineJoin = 'round'
  ctx.shadowColor = '#26d6b490'
  ctx.shadowBlur = 6
  const beats = rate / 60 * Math.max(2.2, Math.min(5, w / 165))
  const field = organ.ownerSVGElement!.parentElement!
  const stops = Array.from(organ.querySelectorAll<SVGPathElement>('[data-wave]'), path => {
    const [from, to] = path.dataset.wave!.split(' ').map(Number)
    return { path, from, to }
  })
  let previous: number | undefined, frame = 0
  function draw(now: number) {
    const start = clock.current
    const elapsed = previous === undefined || document.hidden ? 0 : Math.max(0, Math.min(100, now - previous))
    previous = now
    const cycle = clock.current = start + elapsed * speed * rate / 60000
    const p = cycle % 1, whole = Math.floor(cycle)
    if (sound) {
      if (Math.floor(start - 0.31) !== Math.floor(cycle - 0.31)) valveSound(sound, false)
      if (Math.floor(start - 0.65) !== Math.floor(cycle - 0.65)) valveSound(sound, true)
    }
    const beat = ramp(p, 0.30, 0.49) - ramp(p, 0.62, 0.88)
    const atria = ramp(p, 0.1, 0.16) - ramp(p, 0.17, 0.29)
    const scale = `scale(${1 - 0.047 * beat - 0.014 * atria}, ${1 - 0.038 * beat})`
    organ.setAttribute('transform', `translate(330 350) ${scale} translate(-330 -350)`)
    field.style.setProperty('--hl-contraction', scale)
    // Ventricular filling spans the end of one beat and the start of the next.
    const fill = whole + ramp(p, 0, 0.27) * 0.42 + ramp(p, 0.69, 1) * 0.58
    const eject = whole + ramp(p, 0.335, 0.636)
    organ.style.setProperty('--return', String(-cycle * 55))
    organ.style.setProperty('--filling', String(-fill * 79))
    organ.style.setProperty('--ejection', String(-eject * 68))
    organ.style.setProperty('--inlet', String(1 - beat * 0.69))
    organ.style.setProperty('--outlet', String(0.64 + 0.36 * beat))
    for (const { path, from, to } of stops) {
      path.style.strokeDashoffset = String(100 - 100 * ramp(p, from, to))
      path.style.opacity = String(ramp(p, Math.max(0, from - 0.03), from) - ramp(p, to, to + 0.33))
    }
    ctx.clearRect(0, 0, w, h)
    ctx.beginPath()
    const end = Math.max(1, w - 10)
    const pad = speed ? 0 : 13
    const heightAt = (phase: number) => pad + (h - pad) * (0.7 - 0.57 * wave[Math.floor(phase * 1024) & 1023])
    for (let x = 0; x <= end; x++) {
      const phase = speed ? cycle + (x / end - 1) * beats : x / end
      ctx.lineTo(x + 5, heightAt(phase))
    }
    ctx.stroke()
    const cursor = 5 + end * (speed ? 1 : p)
    if (!speed) {
      // On pause, expand one cycle into a timeline for inspecting the same
      // instant in the muscle, conduction system, blood and electrical trace.
      ctx.fillStyle = '#bcf8ee'
      ctx.font = w < 165 ? '600 9px system-ui' : '600 11px system-ui'
      ctx.textAlign = 'center'
      ctx.fillText('P', 5 + end * 0.105, 12)
      ctx.fillText('QRS', 5 + end * 0.286, 12)
      ctx.fillText('T', 5 + end * 0.55, 12)
      ctx.fillRect(cursor - 0.7, pad + 1, 1.4, h - pad - 1)
    }
    ctx.beginPath(); ctx.arc(cursor, heightAt(p), 3.3, 0, Math.PI * 2); ctx.fillStyle = '#baffee'; ctx.fill()
    if (speed) frame = requestAnimationFrame(draw)
  }
  draw(performance.now())
  return () => cancelAnimationFrame(frame)
}
