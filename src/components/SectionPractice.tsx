import { useLayoutEffect, useMemo, useRef, useState, type ComponentType, type PointerEvent } from 'react'
import { ArrowLeft, ArrowRight, Check, ChevronDown, CircleCheck, CircleX, Crosshair, Layers, Lightbulb, LoaderCircle, RotateCcw, Target, X } from 'lucide-react'
import { normalize, usePlates, type Structure, type TheatrePlate } from '../lib/atlas'
import { lessonsFor, type Lesson, type Term } from '../lib/academy'
import { limit, type Picture, type Scene, type SectionMesh } from '../lib/sections'
import { TissueNote } from './SectionLens'
import { StudyPlate } from './StudyPlate'
import './section-practice.css'

type Frame = { scene: Scene; image: Picture }
type Point = { x: number; y: number }
type Pin = Point & { code: number; part: Structure; tissue: string }
type Spot = Pin & { size: number }
type Answer = { picked: Pin | null; ok: boolean }
type Props = {
  display: Frame; parts: Structure[]; meshes: SectionMesh[]; caption: string; close: () => void
  Highlight: ComponentType<{ display: Frame; code: number; tissue?: string; wrong?: boolean }>
}

// Find an interior point, not a bounding-box centre that could be in a cavity.
// The biggest square of matching pixels also tells us which targets can be tapped.
function targets({ image, scene }: Frame, meshes: SectionMesh[], parts: Structure[]) {
  const { ids, tissue, tissueNames, width: w, height: h } = image
  // The 3D view also shows surfaces below the cut. Only quiz structures
  // intersected by the active plane, unless the whole model is on display.
  const crossed = new Set(image.crossed)
  const owners = meshes.map(m => scene.planes.length && !crossed.has(m.part) ? undefined : parts.find(p => p.id === m.part))
  // Paired inserts can have different bands but the same name and answer.
  const bands = tissueNames.map(name => tissueNames.indexOf(name))
  const spots: Spot[] = []
  for (const detail of [false, true]) {
    const best = new Map<number, Spot>(), row = new Uint16Array(w + 1)
    const min = Math.max(3, Math.min(w, h) * (detail ? 0.012 : 0.03))
    for (let y = 0, i = 0; y < h; y++) {
      let diagonal = 0
      for (let x = 0; x < w; x++, i++) {
        const code = ids[i], band = detail ? tissue[i] : 0, above = row[x + 1]
        const part = owners[code - 1]
        let size = 0
        if (part && (!detail || band)) {
          const same = diagonal && row[x] && above && ids[i - 1] === code && ids[i - w] === code && ids[i - w - 1] === code &&
            (!detail || (tissue[i - 1] === band && tissue[i - w] === band && tissue[i - w - 1] === band))
          size = same ? 1 + Math.min(diagonal, row[x], above) : 1
          if (size >= min) {
            const key = code * 256 + bands[band]
            if ((best.get(key)?.size ?? 0) < size) {
              const half = Math.floor(size / 2)
              best.set(key, { code, part, tissue: tissueNames[band], size, x: x - half, y: y - half })
            }
          }
        }
        row[x + 1] = size
        diagonal = above
      }
    }
    spots.push(...best.values())
  }
  const choices = spots.filter(s => !scene.only || s.part.id !== scene.only || s.tissue)
  return choices.sort((a, b) => b.size - a.size)
}
function round<T>(pool: T[], previous: T[] = [], count = 5) {
  const items = pool.slice(0, 14)
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[items[i], items[j]] = [items[j], items[i]]
  }
  return items.sort((a, b) => Number(previous.includes(a)) - Number(previous.includes(b))).slice(0, count)
}

// Use the original plate coordinates, keeping the operating room's numbering.
// A small board keeps every answer reachable by one key even on the atlas.
type Board = { slots: number[]; questions: number[]; answers: number[]; index: number; review: number }
function newBoard(terms: Term[], previous?: Board): Board {
  const recent = previous?.questions.map(n => previous.slots[n])
  const order = round(terms.map((_, i) => i), recent, 8)
  const slots = [...order].sort((a, b) => a - b)
  return { slots, questions: order.slice(0, 5).map(i => slots.indexOf(i)), answers: [], index: 0, review: 0 }
}

export function LandmarkPractice({ parts, lessons, source, initialLatin, close }: {
  parts: Structure[]; lessons: Lesson[]; source?: { plates: TheatrePlate[]; selected: string }; initialLatin: boolean; close: () => void
}) {
  const modal = useRef<HTMLDialogElement>(null), panel = useRef<HTMLElement>(null)
  const { plates, failed, retry } = usePlates(parts, source?.plates)
  const [id, setId] = useState(source?.selected ?? '')
  const [latin, setLatin] = useState(initialLatin), [hint, setHint] = useState(false)
  const [preview, setPreview] = useState(-1)
  const charts = useMemo(() => {
    const atlas = parts.flatMap((p): Term[] => p.pin ? [[p.pin.x * 100, p.pin.y * 100, p.name, p.latin, p.summary]] : [])
      .sort((a, b) => a[1] - b[1])
    const all = new Map([['', { title: 'Üst gövde', image: '/images/atlas.webp', terms: atlas }]])
    const glossary = new Map(parts.map(p => [normalize(p.latin), p.summary]))
    for (const t of lessons.flatMap(l => l.terms).reverse()) glossary.set(normalize(t[3]), t[4])
    for (const plate of plates) {
      const key = plate.structure_id, organ = parts.find(p => p.id === key)!
      const related = lessonsFor(lessons, organ).flatMap(l => l.terms)
      const terms = plate.landmarks.map(({ x, y, name, latin, note }): Term => {
        const la = normalize(latin), term = related.find(t => normalize(t[3]) === la)
        return [100 * x, 100 * y, name, latin, note ?? term?.[4] ?? glossary.get(la) ?? '']
      })
      all.set(key, { title: plate.title, image: `/theatre/${key}-inside.webp`, terms })
    }
    return all
  }, [parts, plates, lessons])
  const model = charts.get(id)!
  // Changing plates, language, or orientation must not lose an answer.
  const [boards, setBoards] = useState<Record<string, Board>>(() => ({ [id]: newBoard(model.terms) }))
  const board = boards[id], { slots, questions, answers, index, review } = board
  const terms = slots.map(i => model.terms[i]), done = index === questions.length
  const current = done ? review : index, slot = questions[current], target = terms[slot]
  const picked = answers[current], answered = picked !== undefined, correct = picked === slot
  const missed = questions.filter((q, i) => answers[i] !== undefined && answers[i] !== q)
  const question = target[latin ? 3 : 2], translation = target[latin ? 2 : 3]
  function update(change: Partial<Board>) {
    setBoards({ ...boards, [id]: { ...board, ...change } })
    setPreview(-1)
    setHint(false)
  }
  function select(key: string) {
    if (!boards[key]) setBoards({ ...boards, [key]: newBoard(charts.get(key)!.terms) })
    setPreview(-1)
    setHint(false); setId(key)
  }
  function choose(n: number) {
    if (!answered && n < terms.length) update({ answers: [...answers, n] })
  }
  useLayoutEffect(() => {
    const node = modal.current!
    node.showModal()
    return () => node.close()
  }, [])
  useLayoutEffect(() => {
    const section = panel.current!
    section.scrollTop = 0
    const next = section.querySelector<HTMLButtonElement>('.cp-next')
    ;(next ?? section).focus({ preventScroll: true })
  }, [id, index, answered])
  return <dialog className="section-lab finder" role="dialog" aria-label="Yerini bul" ref={modal} onCancel={close} onKeyDown={e => {
    if (e.target instanceof HTMLSelectElement || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
    if (/^[1-8]$/.test(e.key) && !modal.current?.querySelector('.ac-expanded')) choose(+e.key - 1)
  }}>
    <div className="lab-workspace cut-practice">
      <header className="lab-top">
        <button className="lab-button lab-close" aria-label={source ? 'Simülasyona dön' : 'Atlasa dön'} onClick={close}><ArrowLeft /></button>
        <h1>Yerini bul</h1>
        <label className="finder-select">
          {model.title}{plates.length ? <ChevronDown /> : !failed && <LoaderCircle className="animate-spin" />}
          <select aria-label="Çalışma görseli" value={id} onChange={e => select(e.target.value)}>
            <option value="">Üst gövde</option>
            {plates.map(p => <option key={p.structure_id} value={p.structure_id}>{p.title}</option>)}
          </select>
        </label>
        <div className="ac-segment flex ml-auto" role="group" aria-label="Terim dili">
          <button aria-pressed={!latin} aria-label="Türkçe" onClick={() => setLatin(false)}>TR</button>
          <button aria-pressed={latin} aria-label="Latince" onClick={() => setLatin(true)}>LAT</button>
        </div>
      </header>
      <div className="finder-chart">
        <StudyPlate key={`${id}:${index}:${slot}:${Number(answered)}`} lesson={{ ...model, terms, caption: model.title,
          title: answered ? `${slot + 1}. ${question}` : `Yerini bul: ${question}` }}
          mode="numbers" latin={latin} preview={preview} selected={answered ? slot : -1} wrong={picked ?? -1} pick={answered ? undefined : choose} />
      </div>
      <section className="lab-controls cp-panel scroll-area" tabIndex={-1} ref={panel}>
        {failed && <button className="text-sm text-rose-700" onClick={retry}>İç yapılar yüklenemedi. Yeniden dene</button>}
        <div className="cp-counter"><Target size={18} />{done ? 'Tur sonucu' : `Soru ${index + 1} / ${questions.length}`}
          <span>{answers.length - missed.length} doğru</span></div>
        <div className="cp-steps" aria-hidden="true">{questions.map((q, i) => <i key={q} className={i < answers.length ? answers[i] === q ? 'pass' : 'miss' : index === i ? 'active' : ''} />)}</div>
        {done ? <>
          <h2 aria-live="polite">{questions.length - missed.length} / {questions.length} doğru</h2>
          <p>Konumunu görmek için bir yapı seç.</p>
          <div className="cp-results">{questions.map((q, i) => <button key={q} aria-pressed={review === i} onClick={() => update({ review: i })}>
            {answers[i] === q ? <CircleCheck /> : <CircleX />}<span>{q + 1}. {terms[q][latin ? 3 : 2]}<small>{terms[q][latin ? 2 : 3]}</small></span>
          </button>)}</div>
          {!!missed.length && <button className="primary" onClick={() => update({ questions: missed, answers: [], index: 0, review: 0 })}><RotateCcw />Yanlışları tekrarla ({missed.length})</button>}
          <button className={missed.length ? 'cp-link' : 'primary'} onClick={() => update(newBoard(model.terms, board))}>Yeni tur</button>
          <button className="cp-link" onClick={close}>Bitir</button>
        </> : answered ? <>
          <div className={'cp-feedback' + (correct ? '' : ' missed')} role="status">
            <strong>{correct ? <><CircleCheck />Doğru!</> : picked < 0 ? <><Target />Doğru konum</> : <><CircleX />Yanıtın: {picked + 1}. {terms[picked][latin ? 3 : 2]}</>}</strong>
            <h2 lang={latin ? 'la' : 'tr'}>{slot + 1}. {question}</h2>
            <em lang={latin ? 'tr' : 'la'}>{translation}</em>
            {target[4] && <p>{target[4]}</p>}
          </div>
          <button className="primary cp-next" onClick={() => update({ index: index + 1 })}>{index + 1 === questions.length ? 'Sonuçları gör' : 'Sonraki soru'}<ArrowRight /></button>
        </> : <>
          <div className="cp-question" aria-live="polite"><h2 lang={latin ? 'la' : 'tr'}>{question}</h2>
            {hint && <em lang={latin ? 'tr' : 'la'}>{translation} · Görselin {target[1] < 33 ? 'üst' : target[1] < 67 ? 'orta' : 'alt'} bölümünde</em>}
          </div>
          <p>Bu yapıyı gösteren noktaya veya numaraya dokun.</p>
          <div className="ac-numbers" role="group" aria-label="Yanıtlar">{terms.map((_, i) => <button key={i}
            onMouseEnter={() => setPreview(i)} onMouseLeave={() => setPreview(-1)} onFocus={() => setPreview(i)} onBlur={() => setPreview(-1)}
            aria-keyshortcuts={String(i + 1)} onClick={() => choose(i)}>{i + 1}</button>)}</div>
          <div className="cp-actions"><button className="cp-link" aria-pressed={hint} onClick={() => setHint(!hint)}><Lightbulb size={16} />{hint ? 'İpucunu gizle' : 'İpucu'}</button>
            <button className="cp-link" onClick={() => choose(-1)}>Bilmiyorum</button></div>
        </>}
      </section>
    </div>
  </dialog>
}

export function SectionPractice({ display, meshes, parts, caption, close, Highlight }: Props) {
  // Keep the exact view that started the test, even across a phone rotation.
  const [frame] = useState(display)
  const [pool] = useState(() => targets(frame, meshes, parts))
  const [questions, setQuestions] = useState(() => round(pool))
  const [answers, setAnswers] = useState<Answer[]>([])
  const [index, setIndex] = useState(0), [review, setReview] = useState(0)
  const [point, setPoint] = useState<Point | null>(null), [hint, setHint] = useState(false)
  const [compare, setCompare] = useState(false)
  const pad = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null)
  const panel = useRef<HTMLElement>(null), loupe = useRef<HTMLCanvasElement>(null)
  const { width: w, height: h, ids, tissue, tissueNames, rgba } = frame.image
  const total = questions.length, done = index === total
  const current = done ? review : index, q = questions[current], answer = answers[current]
  const answered = !!answer, wrong = answer?.ok ? null : answer?.picked
  const shown = compare && wrong ? wrong : q
  const focus = !answer ? point : answer.ok && answer.picked ? answer.picked : shown
  const missed = questions.filter((_, i) => answers[i] && !answers[i].ok)
  const label = (t: Spot) => t.tissue || t.part.name
  const position = (p: Point) => ({ left: `${(p.x + 0.5) / w * 100}%`, top: `${(p.y + 0.5) / h * 100}%` })
  const pixel = point ? point.x + point.y * w : -1
  const hit = point && parts.find(p => p.id === meshes[ids[pixel] - 1]?.part)
  const selected = tissueNames[tissue[pixel]]

  useLayoutEffect(() => {
    base.current?.getContext('2d')?.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0)
  }, [rgba, w, h])
  useLayoutEffect(() => {
    if (panel.current) panel.current.scrollTop = 0
    if (done || answered) panel.current?.focus({ preventScroll: true })
    else pad.current?.focus({ preventScroll: true })
  }, [index, answered, done])
  useLayoutEffect(() => {
    const ctx = loupe.current?.getContext('2d')
    if (!ctx || !focus || !base.current) return
    const span = Math.max(16, Math.min(w, h) / 10)
    ctx.clearRect(0, 0, 216, 216)
    ctx.drawImage(base.current, focus.x + 0.5 - span / 2, focus.y + 0.5 - span / 2, span, span, 0, 0, 216, 216)
  }, [focus, w, h])

  function pick(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    setPoint({ x: limit(Math.floor((e.clientX - rect.left) * w / rect.width), 0, w - 1),
      y: limit(Math.floor((e.clientY - rect.top) * h / rect.height), 0, h - 1) })
  }
  function grade(skip = false) {
    if (answer || done || (!skip && !hit)) return
    const picked = !skip && hit && point ? { ...point, code: ids[pixel], part: hit, tissue: q.tissue ? selected : '' } : null
    const ok = !!picked && picked.code === q.code && (!q.tissue || q.tissue === picked.tissue)
    setAnswers([...answers, { ok, picked }])
    setHint(false)
  }
  function advance() { setPoint(null); setCompare(false); setIndex(index + 1) }
  function start(items: Spot[]) {
    setQuestions(round(items, questions)); setAnswers([]); setIndex(0); setReview(0); setPoint(null)
  }
  return <div className="lab-workspace cut-practice" role="dialog" aria-modal="true" aria-label="Kesitte bul">
    <header className="lab-top">
      <button className="lab-button lab-close" onClick={close} aria-label="Kesite dön" title="Kesite dön"><ArrowLeft /></button>
      <h1>Kesitte bul</h1>
      <span className="cp-plane"><Layers size={16} />{caption}</span>
    </header>
    <div className="lab-screen cp-view">
      <div className="cp-picture" style={{ aspectRatio: `${w} / ${h}`, width: `min(100%, ${100 * w / h}cqh)` }}>
        <canvas ref={base} className="lab-canvas" width={w} height={h} role="img" aria-label="Test için seçtiğiniz anatomi kesiti" />
        {q && !answer && <>
          <div className="cp-pad" ref={pad} tabIndex={0} role="group" aria-label="Yapıyı işaretleyin. Yön tuşlarıyla hareket edin, Enter ile kontrol edin."
            onPointerDown={e => { if (e.button === 0 && e.isPrimary) { e.currentTarget.setPointerCapture(e.pointerId); pick(e) } }}
            onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e) }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); grade(); return }
              if (!e.key.startsWith('Arrow')) return
              e.preventDefault()
              const step = e.shiftKey ? 1 : Math.ceil(Math.min(w, h) / 50)
              setPoint({ x: limit((point?.x ?? Math.floor(w / 2)) + (e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0), 0, w - 1),
                y: limit((point?.y ?? Math.floor(h / 2)) + (e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0), 0, h - 1) })
            }} />
          {hint && <div className="cp-hint" style={position(q)} />}
          {point && <div className="cp-mark" style={position(point)}><Crosshair size={31} /></div>}
        </>}
        {q && answer && <>
          <Highlight display={frame} code={shown.code} tissue={shown.tissue} wrong={compare} />
          {wrong && <div className="cp-mark wrong" style={position(wrong)}><X size={17} /></div>}
          {!compare && focus && <div className="cp-mark right" style={position(focus)}><Check size={18} /></div>}
        </>}
        {focus && <div className={'cp-loupe lens-glass' + (compare ? ' missed' : '')} style={focus.x > w / 2 ? { left: '4%' } : { right: '4%' }}>
          <canvas ref={loupe} width="216" height="216" aria-label="İşaretin büyütülmüş görünümü" /><Crosshair />
        </div>}
      </div>
    </div>
    <section className="lab-controls cp-panel scroll-area" tabIndex={-1} ref={panel}
      onKeyDown={e => { if (e.target === panel.current && e.key === 'Enter' && !e.repeat && answer && !done) advance() }}>
      {!q ? <>
        <Target className="cp-icon" />
        <h2>Başka bir kesit seçin</h2>
        <p>Bu görünümde işaretlenebilecek ayrı bir yapı yok. Kesit konumunu değiştirin, yakınlaşın veya Vücut görünümüne geçin.</p>
        <button autoFocus className="primary" onClick={close}><ArrowLeft />Laboratuvara dön</button>
      </> : <>
        <div className="cp-counter"><Target size={19} />{done ? 'Test sonucu' : `Soru ${index + 1} / ${total}`}
          <span>{answers.length - missed.length} doğru</span></div>
        <div className="cp-steps" aria-hidden="true">{questions.map((_, i) => <i key={i} className={answers[i] ? answers[i].ok ? 'pass' : 'miss' : index === i ? 'active' : ''} />)}</div>
        {done ? <>
          <h2 aria-live="polite">{total - missed.length} / {total} doğru</h2>
          <p>Konumunu tekrar görmek için bir yapı seçin.</p>
          <div className="cp-results">{questions.map((item, i) => <button key={i} aria-pressed={review === i} onClick={() => setReview(i)}>
            {answers[i].ok ? <CircleCheck /> : <CircleX />}<span>{label(item)}<small>{item.tissue ? item.part.name : item.part.latin}</small></span>
          </button>)}</div>
          {!!missed.length && <button className="primary" onClick={() => start(missed)}><RotateCcw />Yanlışları tekrarla ({missed.length})</button>}
          <button className={missed.length ? 'cp-link' : 'primary'} onClick={() => start(pool)}>Yeni test</button>
          <button className="cp-link" onClick={close}>Kesite geri dön</button>
        </> : !answer ? <>
          <div className="cp-question" aria-live="polite"><h2>{label(q)}</h2><em lang={q.tissue ? 'tr' : 'la'}>{q.tissue ? q.part.name : q.part.latin}</em></div>
          <p>{point ? hit ? 'İşareti sürükleyerek düzeltebilirsiniz.' : 'İşareti bir yapının üzerine taşıyın.' : 'Kesitte bu yapının üzerine dokunun.'}</p>
          <div className="cp-actions">
            <button className="cp-link" aria-pressed={hint} onClick={() => { setHint(!hint); pad.current?.focus({ preventScroll: true }) }}><Lightbulb size={16} />{hint ? 'İpucunu gizle' : 'İpucu'}</button>
            <button className="cp-link" onClick={() => grade(true)}>Bilmiyorum</button>
          </div>
          <button className="primary" disabled={!hit} onClick={() => grade()}><Check />Yanıtı kontrol et</button>
        </> : <>
          <div className={'cp-feedback' + (answer.ok ? '' : ' missed')} aria-live="polite">
            {wrong ? <div className="cp-compare" role="group" aria-label="Yanıtları karşılaştır">
              <button aria-pressed={!compare} onClick={() => setCompare(false)}><CircleCheck />Doğru yanıt</button>
              <button aria-pressed={compare} onClick={() => setCompare(true)}><CircleX />İşaretiniz</button>
            </div> : <strong>{answer.ok ? <><CircleCheck />Doğru!</> : <><Target />Doğru konum</>}</strong>}
            {shown.tissue ? <>{wrong && <small>{shown.part.name}</small>}<TissueNote name={shown.tissue} /></>
              : <><h2>{shown.part.name}</h2><em lang="la">{shown.part.latin}</em><p>{shown.part.summary}</p></>}
          </div>
          <button className="primary cp-next" onClick={advance}>{index + 1 === total ? 'Sonuçları gör' : 'Sonraki soru'}<ArrowRight /></button>
        </>}
      </>}
    </section>
  </div>
}
