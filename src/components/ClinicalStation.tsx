import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  Activity, ArrowLeft, ArrowRight, Box, Check, ChevronDown, ChevronRight, CircleCheck, CircleX,
  Clock3, Crosshair, FolderOpen, Layers, LoaderCircle, MousePointerClick, RotateCcw, Search, Stethoscope, X,
} from 'lucide-react'
import { api, normalize, type Structure } from '../lib/atlas'
import { refKey, shuffle, teachingPlate, type AcademyData, type Lesson } from '../lib/academy'
import { spokenOptions } from '../lib/narration'
import { Isolated } from './Dialogs'
import { StudyPlate } from './StudyPlate'
import { ReadAloud } from './ReadAloud'
import { Source } from './ClassActivity'
import { FlowControls, FlowDiagram } from './ClinicalFlow'
import './clinical.css'

type Station = {
  id: number; lesson_id: number; model_id: string; title: string; history: string; locate: string; slot: number; contrast: string[]
}
type File = Station & { lesson: Lesson; part: Structure }
type Props = { data: AcademyData; parts: Structure[]; close: () => void; initial?: number; structure?: string }
const number = (value: number) => String(value).padStart(2, '0')
const letter = (i: number) => String.fromCharCode(65 + i)

function useModal() {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal(); dialog.focus()
    return () => dialog.close()
  }, [])
  return ref
}

export default function ClinicalStation({ data, parts, close, initial, structure }: Props) {
  const ref = useModal()
  const [stations, setStations] = useState<Station[]>([])
  const [error, setError] = useState(false)
  const [active, open] = useState(initial)
  const [attempt, retry] = useState(0)
  const load = useCallback(async () => {
    setError(false)
    try {
      const rows = await api<Station[]>('stations')
      if (!rows.length) throw new Error()
      setStations(rows)
    } catch { setError(true) }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(load, 0)
    return () => clearTimeout(timer)
  }, [load])
  const files = stations.flatMap(record => {
    const lesson = data.lessons.find(l => l.id === record.lesson_id), part = parts.find(p => p.id === record.model_id)
    return lesson?.terms[record.slot] && part ? [{ ...record, lesson, part }] : []
  })
  const selected = files.find(f => f.lesson_id === active) ?? files.find(f => f.model_id === structure) ?? files[0]
  const failed = error || data.failed || !!(data.lessons.length && stations.length && !selected)
  return createPortal(<dialog ref={ref} className="clinical" aria-label="Klinik Anatomi" onCancel={e => {
    e.stopPropagation(); if (e.target === e.currentTarget) close()
  }}>
    {selected ? <Examination key={`${selected.id}:${attempt}`} file={selected} files={files} data={data}
      open={file => open(file.lesson_id)} again={() => retry(n => n + 1)} close={close} /> : <div className="cs-wait" role="status">
      <button className="cs-close" onClick={close} aria-label="Klinik anatomiyi kapat"><X /></button>
      {failed ? <>Vaka dosyaları yüklenemedi. <button onClick={() => { void load(); if (data.failed || data.lessons.length) void data.load() }}>Yeniden dene</button></>
        : <><LoaderCircle className="animate-spin" /> Vaka hazırlanıyor…</>}
    </div>}
  </dialog>, document.body)
}

function Elapsed({ running }: { running: boolean }) {
  const [seconds, tick] = useState(0)
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => { if (!document.hidden) tick(n => n + 1) }, 1000)
    return () => clearInterval(id)
  }, [running])
  return <span className="cs-time" role="timer" aria-label="Vakada geçen süre"><Clock3 />{number(Math.floor(seconds / 60))}:{number(seconds % 60)}</span>
}

function Archive({ files, active, data, choose, close }: {
  files: File[]; active: File; data: AcademyData; choose: (f: File) => void; close: () => void
}) {
  const ref = useModal()
  const [q, search] = useState(''), [unit, filter] = useState(''), [weak, setWeak] = useState(false)
  function status(f: File) {
    const clinical = data.progress.get(refKey(f.lesson, -1)), position = data.progress.get(refKey(f.lesson, f.slot))
    return clinical?.streak && position?.streak ? 'Tamamlandı' : clinical?.streak === 0 || position?.streak === 0 ? 'Tekrar' : ''
  }
  const query = normalize(q.trim())
  const rows = files.filter(f => {
    if ((unit && f.lesson.unit !== unit) || (weak && status(f) !== 'Tekrar')) return false
    const { lesson, part } = f, [, , name, latin] = lesson.terms[f.slot]
    return normalize(`${f.title} ${f.history} ${lesson.unit} ${lesson.title} ${part.name} ${part.latin} ${lesson.clinical[0]} ${lesson.clinical[1]} ${name} ${latin}`).includes(query)
  })
  return <dialog ref={ref} className="cs-archive" aria-label="Vaka listesi" onCancel={e => { e.stopPropagation(); close() }}>
    <div className="cs-archive-head"><h2><FolderOpen />Vaka listesi <span>{files.length}</span></h2><button className="cs-close" aria-label="Listeyi kapat" onClick={close}><X /></button></div>
    <div className="cs-filters"><label><Search /><input type="search" placeholder="Vaka, bulgu veya yapı ara" aria-label="Vakaları ara" value={q} onChange={e => search(e.target.value)} /></label>
      <select aria-label="Konuya göre filtrele" value={unit} onChange={e => filter(e.target.value)}><option value="">Tüm konular</option>
        {Array.from(new Set(files.map(f => f.lesson.unit))).map(u => <option key={u}>{u}</option>)}</select>
    </div>
    <label className="cs-weak"><input type="checkbox" checked={weak} onChange={e => setWeak(e.target.checked)} />Yalnızca tekrar gerekenler</label>
    <div className="cs-files scroll-area">{rows.map(f => <button key={f.id} aria-current={active.id === f.id} onClick={() => choose(f)}>
      <small>{number(f.id)}</small><img src={f.part.art ?? `/parts/${f.part.id}.webp`} alt="" loading="lazy" />
      <span>{f.title}<small>{f.lesson.unit}</small></span>{status(f) && <b data-weak={status(f) === 'Tekrar'}>{status(f)}</b>}<ChevronRight /></button>)}
      {!rows.length && <div role="status">Bu filtrelere uyan vaka yok.<button onClick={() => { filter(''); search(''); setWeak(false) }}>Filtreleri temizle</button></div>}
    </div>
  </dialog>
}

function Viewer({ file: { lesson, part, slot }, step, mark, pick, covered }: {
  file: File; step: number; mark: number; pick: (v: number) => void; covered: boolean
}) {
  const [model, showModel] = useState(false), [latin, language] = useState(false)
  const [leak, compare] = useState(true), [paused, pause] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [inspect, setInspect] = useState(slot)
  const cardiac = lesson.id === 42, locating = step === 1, result = step === 2
  const dark = !model && (!step || cardiac)
  const plate = cardiac ? teachingPlate(lesson) : step ? lesson : {
    title: part.name, caption: part.name, image: part.art || `/parts/${part.id}.webp`, terms: lesson.terms,
  }
  const term = lesson.terms[inspect]
  return <section className={'cs-visual' + (dark ? ' dark-plate' : '') + (cardiac && !step ? ' cs-heart' : '') + (paused ? ' cs-paused' : '')} aria-label="Anatomik inceleme">
    <div className="cs-view-head"><div>{step && !model ? <b>{lesson.caption}</b> : <><b>{part.name}</b><i lang="la">{part.latin}</i></>}</div>
      {result && !model && <div className="cs-seg" role="group" aria-label="Etiket dili"><button aria-pressed={!latin} onClick={() => language(false)}>TR</button><button aria-pressed={latin} onClick={() => language(true)}>LAT</button></div>}
      {!locating && <button className="cs-model-switch" aria-pressed={model} onClick={() => showModel(v => !v)}>{model ? <><Layers />{result ? 'Şemaya dön' : 'Vakaya dön'}</> : <><Box />3D Model</>}</button>}
    </div>
    {model ? <Isolated part={part} /> : <StudyPlate lesson={plate} mode={locating ? 'numbers' : result ? 'names' : 'plain'}
      selected={result ? inspect : mark} wrong={result && mark !== slot ? mark : -1} latin={latin}
      pick={locating ? pick : result ? setInspect : undefined} inspect={result}
      overlay={cardiac && !step ? <FlowDiagram leak={leak} /> : undefined}
      tools={<span className="cs-caption">{locating ? <><MousePointerClick />Noktayı seçin</> : result ? <><Crosshair />Yapıları inceleyin</> : cardiac ? <><Activity />Önden kesit · Simülasyon</> : <><Layers />Anatomik görünüm</>}</span>} />}
    {cardiac && !step && !model && <FlowControls leak={leak} compare={compare} paused={paused || covered} pause={pause} />}
    {result && !model && <div className="cs-note" aria-live="polite"><strong>{term[2]} <i lang="la">{term[3]}</i></strong><p>{term[4]}</p></div>}
  </section>
}

function Examination({ file, files, data, open, again, close }: {
  file: File; files: File[]; data: AcademyData; open: (file: File) => void; again: () => void; close: () => void
}) {
  const { lesson, title, history, locate, slot } = file
  const [step, go] = useState(0), [list, showList] = useState(false)
  const [answer, select] = useState(-1), [mark, pick] = useState(-1)
  const [order] = useState(() => shuffle(lesson.clinical.slice(1, 5).map((_, i) => i + 1)))
  const main = useRef<HTMLElement>(null), panel = useRef<HTMLElement>(null), submitted = useRef(false)
  const [full, right, , , , reason] = lesson.clinical
  const split = full.lastIndexOf('. ') + 1, finding = full.slice(0, split), question = full.slice(split).trim()
  const label = (choice: number) => lesson.clinical[choice]
  const clinical = answer === 1, position = slot === mark, scored = step === 2
  const term = lesson.terms[slot]
  const spoken = scored ? `Klinik yanıt: ${right}. ${reason}\nAnatomik konum: ${term[2]}. ${term[3]}. ${term[4]}`
    : step ? `${locate}\nŞekildeki numaralardan birini seçin.` : `${title}. ${history}\n${full}\n${spokenOptions(order, label)}`
  useLayoutEffect(() => { main.current?.scrollTo(0, 0); panel.current?.scrollTo(0, 0) }, [step])
  function submit() {
    if (submitted.current || answer < 1 || mark < 0) return
    submitted.current = true
    data.grade({ lesson, slot: -1 }, clinical)
    data.grade({ lesson, slot }, position)
    go(2)
  }
  function advance() {
    const next = files[files.indexOf(file) + 1]
    if (next) open(next); else showList(true)
  }
  return <>
    <header className="cs-head">
      <h1><span><Stethoscope /></span>Klinik Anatomi</h1>
      <ol className="cs-steps" aria-label="Vaka aşamaları">{['Klinik yorum', 'Lokalizasyon', 'Değerlendirme'].map((name, i) =>
        <li key={name} aria-current={step === i ? 'step' : undefined} className={i < step ? 'cs-past' : ''}><span>{i < step ? <Check /> : i + 1}</span>{name}</li>)}</ol>
      <div className="cs-head-tools"><Elapsed running={!scored && !list} />
        <button className="cs-list" aria-label="Vaka listesi" aria-haspopup="dialog" onClick={() => showList(true)}><FolderOpen /><span>Vaka listesi</span><ChevronDown /></button>
        <button className="cs-close" onClick={close} aria-label="Klinik anatomiyi kapat" title="Kapat"><X /></button>
      </div>
    </header>
    <main className="cs-work scroll-area" ref={main}>
      <Viewer key={step} file={file} step={step} mark={mark} pick={pick} covered={list} />
      <article className="cs-panel scroll-area" ref={panel}>
        <div className="cs-body" key={step}>
          <div className="cs-meta"><strong>Vaka {number(file.id)} <span>/ {number(files.length)}</span></strong><i />{lesson.unit}
            <ReadAloud text={spoken} label={scored ? 'Değerlendirmeyi dinle' : 'Vakayı dinle'} /></div>
          <h2 aria-live="polite">{scored ? 'Vaka değerlendirmesi' : title}</h2>
          {step === 0 ? <>
            <p className="cs-story">{history}</p>
            {finding && <div className="cs-finding"><Activity /><p>{finding}</p></div>}
            <h3 id="cs-question">{question}</h3>
            <div className="cs-choices" role="group" aria-labelledby="cs-question">{order.map((v, i) =>
              <button key={v} aria-pressed={answer === v} onClick={() => select(v)}><b>{letter(i)}</b>{label(v)}<span>{answer === v && <Check />}</span></button>)}</div>
            <button className="cs-submit" disabled={answer < 1} onClick={() => go(1)}>Lokalizasyona geç <ArrowRight /></button>
          </> : step === 1 ? <>
            <div className="cs-prev"><span>Klinik yanıtınız</span><b>{label(answer)}</b><button onClick={() => go(0)}><ArrowLeft /> Değiştir</button></div>
            <h3 id="cs-locate">{locate}</h3>
            <p className="cs-help">Şekil üzerinde bir nokta veya aşağıdan numarasını seçin.</p>
            <div className="cs-numbers" role="group" aria-labelledby="cs-locate">{lesson.terms.map((t, i) => <button key={t[3]} aria-pressed={mark === i} onClick={() => pick(i)}>{i + 1}</button>)}</div>
            <button className="cs-submit" disabled={mark < 0} onClick={submit}>Yanıtları değerlendir <ArrowRight /></button>
          </> : <>
            <div className="cs-results">
              <section data-correct={clinical}><h3>{clinical ? <CircleCheck /> : <CircleX />}Klinik yorum <span>{clinical ? 'Doğru' : 'Yanlış'}</span></h3>
                <b>{right}</b><p>{reason}</p>
                {!clinical && <p className="cs-error"><b>Seçiminiz: {label(answer)}</b> {file.contrast[answer - 2]}</p>}
                <details><summary>Diğer seçenekler neden uygun değil? <ChevronDown /></summary>
                  {order.filter(v => v !== 1 && v !== answer).map(v => <p key={v}><b>{label(v)}</b> {file.contrast[v - 2]}</p>)}</details>
              </section>
              <section data-correct={position}><h3>{position ? <CircleCheck /> : <CircleX />}Lokalizasyon <span>{position ? 'Doğru' : 'Yanlış'}</span></h3>
                <b>{slot + 1}. {term[2]}</b> <i lang="la">{term[3]}</i>
                {!position && <p>Seçiminiz: {mark + 1}. {lesson.terms[mark][2]}.</p>}
                <p>{term[4]}</p>
              </section>
            </div>
            <div className="cs-next"><button className="cs-retry" onClick={again} aria-label="Vakayı tekrar çöz" title="Vakayı tekrar çöz"><RotateCcw />Tekrarla</button>
              <button className="cs-submit" onClick={advance}>{file === files.at(-1) ? 'Vaka listesi' : 'Sonraki vaka'} <ArrowRight /></button></div>
            <div className="cs-status" role="status">{data.savingError ? <button onClick={data.sync}>İlerleme kaydedilemedi. Yeniden dene</button> : data.saving ? 'İlerleme kaydediliyor…' : <><Check />Çalışma rotasına kaydedildi.</>}</div>
            <Source lesson={lesson} />
          </>}
        </div>
      </article>
    </main>
    {list && <Archive files={files} active={file} data={data} close={() => showList(false)} choose={file => { showList(false); open(file) }} />}
  </>
}
