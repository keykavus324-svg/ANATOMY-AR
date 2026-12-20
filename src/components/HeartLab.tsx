import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Activity, ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, CircleCheck, CircleX,
  Droplets, Pointer, GraduationCap, HeartPulse, Info, LoaderCircle, Pause, Play,
  RotateCcw, Tags, Volume2, VolumeX, X, Zap,
} from 'lucide-react'
import { shuffle, type AcademyData, type Lesson } from '../lib/academy'
import { useSize } from '../lib/media'
import { playBeat } from '../lib/heartbeat'
import './heart-lab.css'

// Registration on the existing 654 × 977 surgical cutaway. Keys are Academy
// term slots. The signed row keeps left and right leader lines apart.
type Pins = Record<number, [x: number, y: number, row: number]>
const flow: Pins = {
  1: [129, 148, -1], 0: [123, 402, -3], 2: [160, 482, -4], 3: [215, 666, -5], 4: [334, 429, -2],
  5: [407, 275, 2], 6: [467, 388, 3], 7: [451, 467, 4], 8: [479, 688, 5], 10: [349, 121, 1],
}
const conduction: Pins = {
  0: [94, 322, -1], 1: [154, 387, -2], 2: [343, 317, 1], 3: [232, 433, -3],
  4: [307, 512, 2], 5: [280, 620, -4], 6: [382, 619, 3], 7: [490, 815, 4],
}

function Stream({ d, phase }: { d: string; phase: string }) {
  return <g className={'hl-stream ' + phase}>
    <path d={d} stroke="#091628" opacity=".44" strokeWidth="26" />
    <path d={d} stroke="currentColor" opacity=".7" strokeWidth="17" />
    <path d={d} pathLength="100" strokeWidth="10" stroke="#fff" strokeDasharray="1 15.667" className="hl-cells" />
  </g>
}
function Blood() {
  return <g fill="none" strokeLinecap="round">
    <g color="#fd445a">
      <Stream phase="return" d="M591 324 Q489 321 467 388" />
      <Stream phase="filling" d="M467 388 C436 447 451 530 479 688" />
      <Stream phase="ejection" d="M479 688 C518 819 364 571 359 478 S212 237 304 143 Q359 95 427 167" />
    </g>
    <g color="#2699ff">
      <Stream phase="return" d="M130 77 C138 273 93 335 123 402" />
      <Stream phase="filling" d="M123 402 Q170 475 215 666" />
      <Stream phase="ejection" d="M215 666 C255 768 271 588 334 429 S426 230 532 232" />
    </g>
  </g>
}
function Nerve({ d, time }: { d: string; time: string }) {
  return <g><path d={d} stroke="#59311a" strokeWidth="16" opacity=".72" />
    <path d={d} stroke="#f5b352" strokeWidth="8" />
    <path d={d} stroke="#fffcba" strokeWidth="11" pathLength="100" strokeDasharray="100 100" data-wave={time} />
  </g>
}
function Impulse() {
  return <g fill="none" strokeLinecap="round">
    <Nerve d="M94 322 Q157 401 232 433 M94 322 Q68 451 232 433" time="0.02 0.155" />
    <Nerve d="M94 322 C224 283 330 322 390 319 Q488 320 507 401" time="0.025 0.16" />
    <Nerve d="M232 433 Q288 449 307 512" time="0.195 0.25" />
    <Nerve d="M307 512 Q311 558 280 620 L331 784 M307 512 Q359 533 382 619 L431 777" time="0.245 0.3" />
    <Nerve d="M331 784 Q129 735 98 547 M308 754 Q228 691 186 560 M431 777 Q550 911 562 563 M447 794 Q503 767 487 648 M431 777 L481 876" time="0.295 0.36" />
  </g>
}

export default function HeartLab({ data, initialLatin, close }: { data: AcademyData; initialLatin: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [electric, setElectric] = useState(false), [latin, setLatin] = useState(initialLatin)
  const [sound, setSound] = useState<AudioContext | null>(null), [noAudio, setNoAudio] = useState(false)
  const lesson = data.lessons.find(l => l.id === (electric ? 44 : 42))
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => () => { if (sound) void sound.close() }, [sound])
  function toggleSound() {
    if (sound) { setSound(null); return }
    try {
      const context = new AudioContext()
      setSound(context)
      void context.resume().catch(() => { setSound(null); setNoAudio(true) })
    } catch { setNoAudio(true) }
  }
  const audioText = noAudio ? 'Ses kullanılamıyor' : sound ? 'Sesi kapat' : 'Sesi aç'
  return <dialog ref={dialog} className="heart-lab" aria-label="Kalp Laboratuvarı" onCancel={close}>
    <header className="hl-head">
      <HeartPulse /><h1>Kalp Laboratuvarı</h1>
      <div className="hl-lang" role="group" aria-label="Etiket dili">
        <button aria-pressed={!latin} onClick={() => setLatin(false)}>TR</button>
        <button aria-pressed={latin} onClick={() => setLatin(true)}>LAT</button>
      </div>
      <button className="hl-audio" title={audioText} aria-label={audioText} disabled={noAudio} aria-pressed={!!sound} onClick={toggleSound}>
        {sound ? <Volume2 /> : <VolumeX />}<span>{audioText}</span>
      </button>
      <button className="hl-close" aria-label="Kalp laboratuvarını kapat" onClick={close}><X /></button>
    </header>
    {lesson && lesson.terms.length >= (electric ? 8 : 11)
      ? <Simulation lesson={lesson} data={data} latin={latin} sound={sound} electric={electric} switchMode={setElectric} />
      : <div className="hl-loading" role="status">{data.failed || data.lessons.length ? <>Kalp dersi yüklenemedi. <button onClick={data.load}>Tekrar dene</button></> : <><LoaderCircle className="animate-spin" /> Model hazırlanıyor…</>}</div>}
  </dialog>
}

type Test = { order: number[]; missed: number[]; index: number; choice?: number }
function Simulation({ lesson, data, sound, electric, switchMode, latin }: {
  lesson: Lesson; data: AcademyData; sound: AudioContext | null; electric: boolean; switchMode: (mode: boolean) => void; latin: boolean
}) {
  const { element, width: w, height: h } = useSize<HTMLDivElement>()
  const organ = useRef<SVGGElement>(null), trace = useRef<HTMLCanvasElement>(null), clock = useRef(0.43)
  const panel = useRef<HTMLElement>(null), taps = useRef<number[]>([]), timer = useRef(0)
  const [rate, setRate] = useState(72), [tap, setTap] = useState('')
  const [cursor, setCursor] = useState<number | null>(() => matchMedia('(prefers-reduced-motion: reduce)').matches ? 430 : null)
  const running = cursor === null
  const [slow, setSlow] = useState(false), [labels, setLabels] = useState(true)
  const [index, setIndex] = useState(0), [tour, setTour] = useState(false)
  const [test, setTest] = useState<Test | null>(null), [failed, setFailed] = useState(false)
  const map = electric ? conduction : flow
  const pins = lesson.terms.flatMap((term, slot) => map[slot] ? [{ term, slot, pin: map[slot] }] : [])
  if (!electric) [pins[0], pins[1]] = [pins[1], pins[0]]
  const answered = test?.choice !== undefined, target = test ? test.order[test.index] : index
  const term = pins[target].term, language = latin ? 3 : 2
  const compact = w < 360 || (latin && w < 620) || h < 266
  const numbered = compact || !!test
  const gap = Math.max(8, Math.min(48, w * 0.035)), room = !labels ? 0 : numbered ? 36 : Math.min(latin ? 189 : 152, w * 0.23)
  const scale = Math.max(0, Math.min((w - 2 * (room + gap + 5)) / 654, (h - 12) / 977))
  const left = (w - 654 * scale) / 2, top = (h - 977 * scale) / 2
  const speed = running ? (slow ? 0.25 : 1) : 0
  useLayoutEffect(() => {
    if (!organ.current || !trace.current) return
    if (cursor !== null) clock.current = Math.floor(clock.current) + cursor / 1000
    return playBeat(organ.current, trace.current, clock, rate, speed, sound)
  }, [rate, speed, sound, electric, w, h, failed, cursor])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  useEffect(() => {
    if (!tour) return
    const id = setTimeout(() => {
      if (index === pins.length - 1) setTour(false)
      else setIndex(i => i + 1)
    }, 6000)
    return () => clearTimeout(id)
  }, [tour, index, pins.length])
  function changeRate(v: number) {
    taps.current = []; setTap(''); setRate(v)
  }
  function tapTempo() {
    const now = performance.now(), last = taps.current.at(-1)
    if (last && now - last > 1700) taps.current = []
    const times = taps.current = [...taps.current.slice(-4), now]
    if (times.length < 3) setTap(`${3 - times.length} kez daha`)
    else {
      const bpm = Math.round(60000 * (times.length - 1) / (now - times[0]))
      if (bpm < 40 || bpm > 160) setTap(bpm > 160 ? 'Daha yavaş' : 'Daha hızlı')
      else { setRate(bpm); setTap('Ritim alındı'); setCursor(null) }
    }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => { setTap(''); taps.current = [] }, 2100)
  }
  function mode(next: boolean) {
    if (next === electric || test) return
    setIndex(0); setTour(false); setLabels(true); switchMode(next); panel.current?.scrollTo(0, 0)
  }
  function pick(i: number) {
    if (test) {
      if (answered) return
      const ok = target === i
      data.grade({ lesson, slot: pins[target].slot }, ok)
      setTest({ ...test, choice: i, missed: ok ? test.missed : [...test.missed, target] })
    } else { setTour(false); setIndex(i); setLabels(true) }
  }
  function practice(repeat?: number[]) {
    const order = shuffle(repeat ?? pins.map((_, i) => i)).slice(0, 5)
    setTest({ order, index: 0, missed: [] })
    setTour(false); setLabels(true); panel.current?.scrollTo(0, 0)
  }
  const end = !!test && answered && test.index === test.order.length - 1
  const ready = !test || answered
  const button = running ? 'Duraklat' : 'Oynat'
  const tagsText = labels ? 'Etiketleri gizle' : 'Etiketleri göster'
  return <div className={'hl-work' + (electric ? ' electrical' : '')}>
    <section className="hl-stage" aria-label="Hareketli kalp kesiti">
      <div className="hl-bar">
        <div className="hl-modes">
          <button aria-pressed={!electric} disabled={!!test && electric} onClick={() => mode(false)}><Droplets />Kan akışı</button>
          <button aria-pressed={electric} disabled={!!test && !electric} onClick={() => mode(true)}><Zap />Elektriksel ileti</button>
        </div>
        <button title={tagsText} aria-label={tagsText} aria-pressed={labels} disabled={!!test} onClick={() => { setTour(false); setLabels(!labels) }}><Tags /></button>
      </div>
      <div className="hl-field" ref={element}>
        {failed ? <div className="hl-loading" role="alert">Kesit yüklenemedi. <button onClick={() => setFailed(false)}>Tekrar dene</button></div> : <>
          <svg className="hl-art" width={w} height={h} aria-hidden="true">
            <g transform={`translate(${left} ${top}) scale(${scale})`}>
              <g ref={organ}>
                <image href="/theatre/heart-inside.webp" width="654" height="977" onError={() => setFailed(true)} />
                {electric ? <Impulse /> : <Blood />}
              </g>
            </g>
          </svg>
          {labels && pins.map(({ pin: [x, y, row], term }, i) => {
            const side = Math.sign(row), active = ready && i === target, miss = i === test?.choice && !active
            const a = left + x * scale, b = top + y * scale
            const sx = w / 2 + side * (327 * scale + gap)
            const dy = (Math.abs(row) - (electric ? 2.5 : 3)) * Math.min((h - 34) / (electric ? 3 : 4), Math.max(44, scale * 186))
            const sy = h / 2 + dy
            const caption = numbered ? String(i + 1) : term[language]
            return <div className={'hl-pin' + (active ? ' hot' : miss ? ' miss' : '') + (answered ? ' locked' : '')} key={i}>
              <svg width={w} height={h} style={{ transformOrigin: `${left + 330 * scale}px ${top + 350 * scale}px` }} aria-hidden="true">
                <path d={`M${sx + side * (scale * 17 + gap * 0.05)} ${sy} H${sx - side * Math.min(Math.abs(sx - a) * 0.5, gap + 24)} L${a} ${b}`} />
                <circle className="hl-point" cx={a} cy={b} r={active || miss ? 6.4 : 4} />
                <circle className="hl-hit" cx={a} cy={b} r={Math.min(14, scale * 34)} onClick={() => pick(i)} />
              </svg>
              <button style={{ top: sy, [side < 0 ? 'right' : 'left']: side < 0 ? w - sx : sx, maxWidth: room }}
                className={numbered ? 'number' : ''} aria-pressed={active} aria-disabled={!!test && answered}
                aria-label={test && !answered ? `Nokta ${i + 1}` : term[language]} onClick={() => pick(i)}>{caption}</button>
            </div>
          })}
        </>}
      </div>
      <div className="hl-legend">{electric ? <span><i />Elektriksel uyarı</span> : <><span><i />Oksijeni az kan</span><span><i />Oksijeni bol kan</span></>}</div>
      <div className="hl-ecg">
        <div><b>EKG</b><span>{running ? 'Temsili' : 'Sürükle'}</span></div>
        <div className="hl-trace">
          <canvas ref={trace} role="img" aria-label={`Temsili EKG, dakikada ${rate} atım`} />
          {cursor !== null && <input type="range" min="0" max="999" value={cursor} aria-label="Kalp döngüsü"
            aria-valuetext={'%' + Math.round(cursor / 10)} onChange={e => setCursor(e.currentTarget.valueAsNumber)} />}
        </div>
        <button aria-label="Yavaş çekim" title="Yavaş çekim · Çeyrek hız" aria-pressed={slow} onClick={() => setSlow(!slow)}>¼×</button>
        <button title={running ? 'Duraklat ve EKG üzerinde bir atımı incele' : button} aria-label={button}
          onClick={() => setCursor(running ? Math.floor(clock.current % 1 * 1000) : null)}>{running ? <Pause /> : <Play />}</button>
      </div>
    </section>
    <aside className="hl-panel scroll-area" ref={panel}>
      {test ? <div className="hl-test">
        <div className="hl-row"><h2><GraduationCap /> Kısa test</h2><button aria-label="Testi kapat" onClick={() => setTest(null)}><X /></button></div>
        <div className="hl-row hl-progress"><span>Soru {test.index + 1} / {test.order.length}</span><span>{test.index + Number(answered) - test.missed.length} doğru</span></div>
        <div role="status" key={test.index}>
          {!answered ? <><h3>{term[language]}</h3><p>Kalp üzerinde bu yapıyı gösteren numarayı seç.</p></> : <>
            <strong className={test.choice === target ? 'right' : 'wrong'}>{test.choice === target ? <><CircleCheck /> Doğru!</> : <><CircleX /> Doğru nokta: {target + 1}</>}</strong>
            <h3>{term[language]}</h3><p>{term[4]}</p>
          </>}
        </div>
        {end ? <><h3>{test.order.length} soruda {test.order.length - test.missed.length} doğru</h3>
          <button className="primary" onClick={() => practice(test.missed.length ? test.missed : undefined)}><RotateCcw /> {test.missed.length ? 'Yanlışları tekrarla' : 'Yeni test'}</button>
          <button className="hl-back" onClick={() => setTest(null)}><ArrowLeft /> İncelemeye dön</button></>
          : answered && <button className="primary" onClick={() => { setTest({ ...test, index: test.index + 1, choice: undefined }); panel.current?.scrollTo(0, 0) }}>Sonraki soru <ArrowRight /></button>}
        {data.savingError ? <button className="hl-sync" onClick={data.sync}>İlerleme kaydedilemedi. Yeniden dene</button> : <p className="hl-caption">{data.saving ? <><LoaderCircle className="animate-spin" /> Kaydediliyor…</> : <><Check /> Yanıtların Akademi ilerlemene işlenir.</>}</p>}
      </div> : <>
        <section className="hl-rate">
          <div className="hl-row"><h2><Activity /> Kalp hızı</h2><button title="72 atım/dk değerine dön" aria-label="Kalp hızını sıfırla" onClick={() => changeRate(72)}><RotateCcw /></button></div>
          <div className="hl-row">
            <output htmlFor="hl-rate">{rate}<small>atım/dk</small></output>
            <button className="hl-tap" onClick={tapTempo} aria-label="Ritim tut" title="Hızı ayarlamak için en az üç kez ritmik dokun"><Pointer /> {tap || 'Ritim tut'}</button>
          </div>
          <input type="range" id="hl-rate" min={40} max={160} value={rate} aria-label="Kalp hızı" aria-valuetext={`${rate} atım/dk`} onChange={e => changeRate(e.currentTarget.valueAsNumber)}
            style={{ background: `linear-gradient(90deg,#009c90 ${(rate - 40) / 1.2}%, #e1eaef 0)` }} />
          <div className="hl-row hl-limits"><span>40</span><span>160</span></div>
        </section>
        <section className="hl-guide">
          <div className="hl-row"><h2>{electric ? <><Zap /> Uyarının yolu</> : <><Droplets /> Kanın yolu</>}</h2><b>{index + 1} / {pins.length}</b></div>
          <div className="hl-track" aria-hidden="true">{pins.map((p, i) => <i key={p.slot} className={i <= index ? 'seen' : ''} />)}</div>
          <div aria-live="polite" className="hl-fact">
            <h3>{numbered && `${index + 1}. `}{term[language]}</h3><em lang={latin ? 'tr' : 'la'}>{term[latin ? 2 : 3]}</em>
            <p>{term[4]}</p>
          </div>
        </section>
        <div className="hl-actions">
          <div className="hl-steps">
            <button aria-label="Önceki yapı" onClick={() => pick((index + pins.length - 1) % pins.length)}><ChevronLeft /></button>
            <button aria-pressed={tour} onClick={() => { if (!tour && index === pins.length - 1) setIndex(0); setTour(!tour); setLabels(true) }}>
              {tour ? <><Pause /> Turu duraklat</> : <><Play /> Otomatik tur</>}
            </button>
            <button aria-label="Sonraki yapı" onClick={() => pick((index + 1) % pins.length)}><ChevronRight /></button>
          </div>
          <button className="primary hl-quiz" aria-label="Kısa test 5 soru" onClick={() => practice()} disabled={failed}><GraduationCap /> Kısa test <span>5 soru</span><ArrowRight /></button>
        </div>
      </>}
      <small className="hl-caption"><Info /> Eğitim amaçlı simülasyon. Ölçüm yapmaz.</small>
    </aside>
  </div>
}
