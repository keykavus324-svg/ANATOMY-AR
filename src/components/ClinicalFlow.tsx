import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2, VolumeX } from 'lucide-react'

// One illustrative systole, not a patient recording. The turbulent component
// spans the interval between S1 and S2 only when the valve is insufficient.
function beat(ctx: AudioContext, leak: boolean) {
  const wave = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
  const pcm = wave.getChannelData(0)
  const tone = (t: number, freq: number) => t < 0 ? 0 : Math.sin(2 * Math.PI * t * freq) * Math.exp(-28 * t) * Math.min(1, t * 190)
  let slow = 0, fast = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / ctx.sampleRate, n = Math.random() * 2 - 1
    fast += .079 * (n - fast); slow += .017 * (n - slow)
    pcm[i] = .47 * tone(t, 91) + .15 * tone(t, 164) + .34 * tone(t - .38, 119)
    if (leak && t < .38) pcm[i] += (fast - slow) * .63 * Math.min(1, t * 50, (.38 - t) * 50)
  }
  const source = ctx.createBufferSource()
  source.buffer = wave; source.loop = true; source.connect(ctx.destination); source.start()
  return source
}

export function FlowDiagram({ leak }: { leak: boolean }) {
  return <>
    <svg className="cs-flow" viewBox="0 0 654 977" aria-hidden="true" fill="none" strokeLinecap="round">
      <defs>
        <marker id="cs-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="2.2" markerHeight="2.2" orient="auto-start-reverse"><path d="M0 0L10 5 0 10 2 5Z" fill="#62ffea" /></marker>
        <marker id="cs-jet" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="2.2" markerHeight="2.2" orient="auto-start-reverse"><path d="M0 0L10 5 0 10 2 5Z" fill="#ffcc70" /></marker>
      </defs>
      <g className="cs-current" stroke="#62ffea" strokeWidth="14">
        <path d="M440 695 C398 593 391 556 369 494 M263 299 C245 208 276 85 400 150" markerEnd="url(#cs-arrow)" />
        <path d="M369 494 C336 416 279 374 263 299" opacity=".38" />
        {leak && <path d="M481 623 Q420 493 468 366" stroke="#ffcc70" markerEnd="url(#cs-jet)" />}
      </g>
      <g stroke="#d8fafc" strokeWidth="2.4"><path d="M315 169H225L140 101H12 M506 382H575L634 320H700 M479 690H588L651 753H700" /></g>
      <g fill="#fff" stroke="#143744" strokeWidth="3"><circle cx="315" cy="169" r="8"/><circle cx="506" cy="382" r="8"/><circle cx="479" cy="690" r="8"/></g>
    </svg>
    <span aria-hidden="true" className="cs-call cs-arch">Aort</span><span aria-hidden="true" className="cs-call cs-atrium">Sol atriyum</span>
    <span aria-hidden="true" className="cs-call cs-ventricle">Sol ventrikül</span>
  </>
}

export function FlowControls({ leak, compare, paused, pause }: {
  leak: boolean; compare: (v: boolean) => void; paused: boolean; pause: (v: boolean) => void
}) {
  const sound = useRef<AudioContext | null>(null)
  const [audible, setAudible] = useState(false), [error, setError] = useState(false)
  useEffect(() => () => { void sound.current?.close() }, [])
  useEffect(() => {
    if (!audible || !sound.current || paused) return
    const source = beat(sound.current, leak)
    return () => source.stop()
  }, [audible, leak, paused])
  async function listen() {
    if (audible && !paused) { setAudible(false); return }
    try {
      const ctx = sound.current ??= new AudioContext()
      await ctx.resume(); setAudible(true); pause(false)
    } catch { setError(true) }
  }
  return <div className="cs-simulation">
    <div className="cs-sim-line"><b>Sistolde kan akımı</b><span aria-live="polite">{leak ? 'Aorta ve sol atriyuma' : 'Yalnızca aorta'}</span></div>
    <div className="cs-seg" role="group" aria-label="Kan akımını karşılaştır">
      <button aria-pressed={!leak} onClick={() => compare(false)}>Normal</button><button aria-pressed={leak} onClick={() => compare(true)}>Vaka</button>
    </div>
    <button className="cs-square" title={paused ? 'Akımı oynat' : 'Akımı duraklat'} aria-label={paused ? 'Akımı oynat' : 'Akımı duraklat'} onClick={() => pause(!paused)}>{paused ? <Play /> : <Pause />}</button>
    <button className="cs-sound" disabled={error} title="Simüle kalp sesini dinleyin" aria-label="Kalp sesi" aria-pressed={audible && !paused} onClick={listen}>
      {audible && !paused ? <Volume2 /> : <VolumeX />}<span>{error ? 'Ses yok' : 'Kalp sesi'}</span>
    </button>
  </div>
}
