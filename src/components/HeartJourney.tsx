import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowLeftRight, ArrowRight, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, CircleCheck, HeartHandshake, HeartPulse, Keyboard, LoaderCircle, RotateCcw, Send, Sparkles, Stethoscope, UsersRound, X } from 'lucide-react'
import { api, normalize, type Structure } from '../lib/atlas'
import { refKey, shuffle, teachingPlate, type AcademyData, type Lesson } from '../lib/academy'
import { materialize, planFor, roomCode, spaced, type Library, type Plan, type Room } from '../lib/classroom'
import { useAccess, useOffline } from '../lib/access'
import { spokenOptions } from '../lib/narration'
import { ReadAloud } from './ReadAloud'
import { Source } from './ClassActivity'
import { Connection, FontButton } from './StudyAccess'
import ClassContrast from './ClassContrast'
import FamilyCard from './FamilyCard'
import HeartScene, { HeartFlow } from './HeartScene'
import StudyTutor from './StudyTutor'
import './heart-journey.css'

type Props = { data: AcademyData; part: Structure; close: () => void; assigned?: Plan; code?: string; refresh?: () => Promise<void> }
type Vignette = { lesson_id: number; title: string; history: string; contrast: string[] }
type Item = { slot: number; order: number[] }
type Answers = Record<number, number>

export default function HeartJourney(props: Props) {
  const { data, close } = props
  const ref = useRef<HTMLDialogElement>(null)
  const { large } = useAccess()
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal(); node.focus()
    return () => node.close()
  }, [])
  const lesson = data.lessons.find(l => l.id === 42)
  return <dialog ref={ref} className={'hj' + (large ? ' sa-big' : '')} onCancel={e => { e.stopPropagation(); if (e.target === e.currentTarget) close() }} aria-label="Kalp rotası">
    {lesson?.terms[8] ? <Journey {...props} lesson={lesson} /> : <div className="cl-wait" role="status">
      {data.failed || data.lessons.length ? <>Kalp dersi yüklenemedi.<button className="hj-button" onClick={data.load}>Yeniden dene</button></> : <><LoaderCircle className="animate-spin" />Ders hazırlanıyor…</>}
      <button onClick={close}>Atlasa dön</button></div>}
  </dialog>
}

function Journey({ data, lesson, part, close, assigned, code, refresh }: Props & { lesson: Lesson }) {
  const plate = useMemo(() => teachingPlate(lesson), [lesson])
  const { terms, clinical } = plate
  const [assignment, assign] = useState(assigned), [classCode, setClass] = useState(code)
  const slots = assignment?.slots ?? terms.map((_, i) => i).slice(6, 9)
  const options = assignment?.check.options ?? clinical.slice(1, 5)
  const clinicalKey = assignment?.check.correct ?? 0
  const anchor = terms.findIndex(t => t[2] === clinical[1])
  const [vignette, setVignette] = useState<Vignette>()
  const [mode, setMode] = useState<'explore' | 'exercise' | 'summary'>('explore')
  const [selected, setSelected] = useState(slots.includes(anchor) ? anchor : slots[0])
  const [seen, setSeen] = useState(() => new Set([selected]))
  const [tutor, ask] = useState(false), [keyboard, help] = useState(false)
  const [join, showJoin] = useState(false), [key, setKey] = useState(''), [busy, setBusy] = useState(false), [notice, warn] = useState('')
  const [round, setRound] = useState<Item[]>([]), [index, at] = useState(0)
  const [answers, record] = useState<Answers>({})
  const [original, keep] = useState<Answers>()
  const [flow, setFlow] = useState(true)
  const [turn, setTurn] = useState(0)
  const [sent, state] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle')
  const [responseId] = useState(() => crypto.randomUUID())
  const offline = useOffline(), body = useRef<HTMLElement>(null), pane = useRef<HTMLElement>(null)
  const current = round[index], slot = current?.slot ?? -1
  const exercise = mode === 'exercise', summary = mode === 'summary', isCase = slot === -1
  const previous = answers[slot], answered = previous !== undefined
  const order = [...slots, -1]
  const keyFor = (id: number) => id < 0 ? clinicalKey : id
  const name = (id: number) => id < 0 ? 'Klinik yorum' : terms[id][2]
  const matches = (id: number) => answers[id] === keyFor(id)
  const missed = order.filter(id => !matches(id))
  const complete = order.every(id => answers[id] !== undefined)
  const score = order.length - missed.length
  const initialScore = order.filter(id => original?.[id] === keyFor(id)).length
  const correct = keyFor(slot), term = terms[selected]
  const textFor = (id: number, v: number) => id < 0 ? options[v] : terms[v][2]
  const option = (v: number) => textFor(slot, v)
  const reason = (id: number) => id < 0 ? clinical[5] : terms[id][4]
  const clue = isCase ? '' : terms[slot][4].split(/(?<=\.)\s+/).filter(s => !normalize(s).includes(normalize(terms[slot][2]))).join(' ') || `Latince adı: ${terms[slot][3]}`
  const prompt = isCase ? clinical[0] : 'İşaret ve açıklama hangi yapıya ait?'
  const detail = isCase ? vignette?.history : clue
  const contrast = isCase && answered && !matches(slot) ? vignette?.contrast[clinical.indexOf(option(previous)) - 2] : undefined
  const focus = exercise ? isCase ? answered ? anchor : -1 : slot : selected
  const prior = data.progress.get(refKey(lesson, -1))
  useEffect(() => {
    let active = true
    if (!offline) void api<Vignette[]>('stations').then(rows => {
      if (active) setVignette(rows.find(item => item.lesson_id === lesson.id))
    }).catch(() => { /* The complete echo question and rationale are part of the lesson itself. */ })
    return () => { active = false }
  }, [lesson, offline])
  useLayoutEffect(() => {
    pane.current?.scrollTo(0, 0); body.current?.scrollTo(0, 0)
    if (exercise || summary) pane.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }, [mode, index, exercise, summary])
  function select(i: number) {
    setSelected(i); setSeen(old => new Set(old).add(i))
    if (summary) setMode('explore')
  }
  const question = (id: number) => ({ slot: id, order: shuffle(id < 0 ? options.map((_, i) => i) : slots) })
  function begin(ids: number[]) {
    const next = ids.map(question)
    record(prev => { const values = { ...prev }; ids.forEach(id => delete values[id]); return values })
    setFlow(true); setTurn(n => n + 1)
    showJoin(false); setRound(next); at(0); setMode('exercise')
  }
  function proceed() {
    if (!round.length) begin([-1, ...slots])
    else setMode(complete ? 'summary' : 'exercise')
  }
  function revisit() {
    if (!complete) return proceed()
    // A targeted retry may not include the case. Restore all four answered
    // questions for review, without starting a new turn or grading again.
    setRound([-1, ...slots].map(id => round.find(item => item.slot === id) ?? question(id)))
    setFlow(true); at(0); setMode('exercise')
  }
  function changeView() {
    setFlow(v => !v)
    requestAnimationFrame(() => body.current?.querySelector<HTMLButtonElement>('.hj-switch')?.focus({ preventScroll: true }))
  }
  function answer(v: number) {
    if (answered) return
    const values = { ...answers, [slot]: v }
    record(values)
    if (!assignment) data.grade({ lesson, slot }, correct === v)
    if (index === round.length - 1 && !original) keep(values)
    requestAnimationFrame(() => pane.current?.querySelector<HTMLElement>('.hj-response')?.scrollIntoView({ block: 'nearest' }))
  }
  async function connect() {
    const value = roomCode(key)
    if (!/^[A-HJ-NP-Z2-9]{8}$/.test(value)) { warn('8 karakterli sınıf kodunu kontrol et.'); return }
    setBusy(true); warn('')
    try {
      const [room, library] = await Promise.all([api<Room>('classroom?code=' + value), api<Library>('classroom')])
      if (room.lesson_id !== lesson.id || room.challenge_id !== 'proof') { warn('Bu etkinlik Kalp rotasına ait değil. Akıllı Sınıf → Öğrenci bölümünden katıl.'); return }
      const next = materialize(planFor(room, data.lessons, library))
      assign(next); setClass(value); select(next.slots[0]); showJoin(false)
    } catch { warn('Sınıfa ulaşılamadı. Kodu ve internet bağlantını kontrol et.') }
    finally { setBusy(false) }
  }
  async function send() {
    if (!classCode || !original || sent === 'sending' || sent === 'sent') return
    state('sending')
    try {
      await api('classroom', 'PUT', { code: classCode, family: false, id: responseId, answers: order.map(i => original[i]) })
      state('sent')
      if (refresh) await refresh()
      else await api('classroom?code=' + classCode).catch(() => undefined)
    } catch { state('error') }
  }
  const status = assignment ? classCode ? `Sınıf · ${spaced(classCode)}` : 'Ön izleme · Kaydedilmez' : ''
  const next = () => {
    if (index + 1 < round.length) at(index + 1)
    else { setSelected(missed.find(id => id >= 0) ?? anchor); setMode('summary') }
  }
  const group = (repeat: boolean) => {
    const list = order.filter(id => matches(id) !== repeat)
    if (!list.length) return null
    return <div className={'hj-list' + (repeat ? ' again' : '')}><h2>{repeat ? 'Tekrar gerekenler' : 'Doğru yanıtladıkların'}</h2>
      {list.map(id => <details key={id}>
        <summary>{repeat ? <RotateCcw /> : <CircleCheck />}<b>{name(id)}</b>{!repeat && original && original[id] !== keyFor(id) && <small>Tekrarda doğru</small>}<ChevronDown /></summary>
        {repeat && <p>Seçimin: {textFor(id, answers[id])}. Doğru yanıt: {textFor(id, keyFor(id))}.</p>}
        {!repeat && original && original[id] !== keyFor(id) && <p>İlk yanıtın: {textFor(id, original[id])}. Şimdi doğru: {textFor(id, answers[id])}.</p>}
        <p>{reason(id)}</p><button className="hj-link" onClick={() => select(id < 0 ? anchor : id)}>Atlasta incele <ArrowRight /></button>
      </details>)}
    </div>
  }
  return <>
    <header className="hj-head"><strong><i><HeartPulse /></i>Kalp rotası</strong>
      <ol aria-label="Öğrenme adımları">
        <li aria-current={mode === 'explore' ? 'step' : undefined}><button disabled={mode === 'explore'} onClick={() => setMode('explore')}><b aria-hidden="true">{exercise || summary ? <Check /> : 1}</b>Keşfet</button></li>
        <li aria-current={exercise ? 'step' : undefined}><button disabled={exercise || busy} onClick={revisit}><b aria-hidden="true">{complete && !exercise ? <Check /> : 2}</b>Klinik vaka</button></li>
        <li aria-current={summary ? 'step' : undefined}><button disabled={summary || !complete} onClick={() => setMode('summary')}><b aria-hidden="true">3</b>Özet</button></li>
      </ol>
      <div>
        {status ? <span className="hj-code">{status}</span> : !round.length && <button aria-expanded={join} className="hj-class" onClick={() => { showJoin(!join); help(false) }} aria-label="Sınıf koduyla katıl"><UsersRound /><span>Sınıf kodu</span></button>}
        <button aria-label="Klavye kısayolları" title="Klavye kısayolları" aria-expanded={keyboard} onClick={() => { help(!keyboard); showJoin(false) }}><Keyboard /></button>
        <FontButton /><button aria-label="Kalp rotasını kapat" title="Kapat" onClick={close}><X /></button>
      </div>
    </header>
    <Connection journey />
    {keyboard && <div className="hj-banner" role="status">Tab ile gezin, Enter ile seç. Yön tuşlarıyla 3D modeli döndür, hafif atlasta ← / → ile yapı seç. + / − ile yakınlaştır veya uzaklaştır, Home ile sıfırla. Sorularda seçenek harfine bas. Esc ile kapat.</div>}
    {join && <form className="hj-join" onSubmit={e => { e.preventDefault(); void connect() }}><label>Sınıf kodu<input autoFocus autoComplete="off" placeholder="XXXX XXXX" maxLength={12} value={key} onChange={e => { setKey(e.target.value.toUpperCase()); warn('') }} /></label>
      <button className="hj-button" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : 'Katıl'}</button>
      <small role="status">{notice || 'Kalp dersi için klinik kanıt turuna katıl. Sonuç paylaşımı isteğe bağlıdır.'}</small></form>}
    <main className={'hj-body scroll-area' + (summary ? ' hj-finished' : '')} ref={body} onKeyDown={e => {
      if (!exercise || answered || e.repeat || e.ctrlKey || e.altKey || e.metaKey || !/^[a-d]$/i.test(e.key) || e.currentTarget.querySelector('.ac-expanded')) return
      const choice = current.order[e.key.toUpperCase().charCodeAt(0) - 65]
      if (choice !== undefined) { e.preventDefault(); answer(choice) }
    }}>
      {exercise && isCase && flow ? <HeartFlow plate={plate} selected={focus} inspect={changeView} /> :
        <HeartScene terms={terms} labels={!exercise} answer={answered} selected={focus} pick={exercise ? undefined : select} flow={exercise && isCase ? changeView : undefined} />}
      <section className="hj-pane scroll-area" ref={pane}>
        <div className="hj-content">
        {status && <div className="hj-mobile-code">{status}</div>}
        {!exercise && !summary ? <>
          <div className="hj-section-title"><BookOpen />{lesson.title}</div>
          <div className="hj-term" aria-live="polite">
            <div className="hj-line"><div><h1>{term[2]}</h1><em lang="la">{term[3]}</em></div><ReadAloud label="Yapının açıklamasını dinle" text={`${term[2]}\n${term[3]}\n${term[4]}`} /></div>
            <p>{term[4]}</p>
          </div>
          <div className="hj-line hj-navigation">
            <div><button aria-label="Önceki yapı" onClick={() => select((selected + terms.length - 1) % terms.length)}><ChevronLeft /></button>
              <label>{selected + 1} / {terms.length} yapı<ChevronDown /><select aria-label="Kalpteki yapıyı seç" value={selected} onChange={e => select(+e.target.value)}>{terms.map((t, i) => <option key={i} value={i}>{i + 1}. {t[2]}</option>)}</select></label>
              <button aria-label="Sonraki yapı" onClick={() => select((selected + 1) % terms.length)}><ChevronRight /></button></div>
            <button className="sa-ask" aria-haspopup="dialog" onClick={() => ask(true)}><Sparkles />YZ’ye sor</button>
          </div>
          <div className="hj-topics"><div className="hj-line"><h2>Vakanın odak yapıları</h2><small>{slots.filter(i => seen.has(i)).length} / {slots.length} incelendi</small></div>
            {slots.map(id => <button key={id} aria-pressed={selected === id} onClick={() => {
              select(id); body.current?.scrollTo(0, 0); pane.current?.scrollTo(0, 0)
            }}>
              <b aria-hidden="true">{seen.has(id) ? <Check /> : id + 1}</b><span>{terms[id][2]}</span><ChevronRight /></button>)}
          </div>
          <Source lesson={lesson} />
          <button className="hj-button" disabled={busy} onClick={proceed}>
            {complete ? 'Özete dön' : round.length ? 'Vakaya dön' : 'Klinik vakaya geç'}<ArrowRight /></button>
          <small className="hj-status">{prior && !assignment && !round.length ? `Önceki klinik yanıt: ${prior.streak ? 'doğru' : 'tekrar gerekli'}` : '1 vaka ve 3 yapı sorusu · Süre sınırı yok'}</small>
        </> : exercise ? <>
          <div className="hj-line"><div className="hj-section-title"><Stethoscope />{isCase ? 'Klinik vaka' : 'Yapıyı tanı'} · {index + 1} / {round.length}</div>
            <ReadAloud key={`${index}-${answered}`} label={answered ? 'Yanıtı dinle' : 'Soruyu dinle'} text={answered ? `${option(correct)}. ${contrast && terms[anchor] ? terms[anchor][4] : reason(slot)} ${contrast ?? ''}` : `${detail ?? ''}\n${prompt}\n${spokenOptions(current.order, option)}`} /></div>
          <progress aria-label="Soru ilerlemesi" value={index + 1} max={round.length} />
          <h1 tabIndex={-1}>{isCase ? vignette?.title ?? 'Ekokardiyografi' : 'Hangi yapı?'}</h1>
          {detail && <p>{detail}</p>}<p className="hj-prompt">{prompt}</p>
          <div className="hj-options">{current.order.map((v, i) => <button key={v} aria-keyshortcuts={String.fromCharCode(i + 65)} disabled={answered} onClick={() => answer(v)} className={answered && correct === v ? 'right' : previous === v ? 'wrong' : ''}>
            <b>{String.fromCharCode(i + 65)}</b>{option(v)}{answered && (correct === v ? <Check /> : previous === v ? <X /> : null)}</button>)}</div>
          {answered ? <div className="hj-response">
            <div className={matches(slot) ? 'right' : 'wrong'} role="status"><strong>{matches(slot) ? 'Doğru! ' : 'Doğru yanıt: '}{option(correct)}</strong>
              <p>{contrast && terms[anchor] ? terms[anchor][4] : reason(slot)}</p>{contrast && <p>{contrast}</p>}<Source lesson={lesson} /></div>
            <button autoFocus className="hj-button" onClick={next}>{index + 1 === round.length ? 'Öğrenme özetini gör' : 'Sonraki soru'}<ArrowRight /></button>
          </div> : <button className="hj-link" onClick={() => setMode('explore')}><ArrowLeft />Keşfe dön</button>}
        </> : <>
          <div className="hj-score">
            <span aria-hidden="true" style={{ background: `conic-gradient(var(--sea) ${score * 100 / order.length}%, #e4edf1 0)` }}><HeartPulse /></span>
            <div><div className="hj-section-title">Öğrenme özeti</div><h1 tabIndex={-1}>{score} / {order.length} doğru</h1></div>
            {turn > 1 && <small>İlk tur<b>{initialScore} / {order.length} doğru</b></small>}
          </div>
          {group(true)}{group(false)}
          {original && <ReviewPair lesson={lesson} slots={slots} current={answers} first={original} valve={anchor} options={options} />}
          {classCode ? <div className="hj-share">
            {sent === 'sent' ? <strong role="status"><Check />İlk tur sınıf özetine eklendi.</strong> : <>
              <p>İstersen ilk turdaki dört yanıtı isimsiz paylaş. Tekrarların ve YZ soruların paylaşılmaz.</p>
              {sent === 'error' && <p role="alert">Gönderilemedi. Kodu ve bağlantını kontrol edip yeniden dene.</p>}
              <button className="hj-link" disabled={offline || sent === 'sending'} onClick={send}>{sent === 'sending' ? <LoaderCircle className="animate-spin" /> : <Send />}{sent === 'error' ? 'Yeniden gönder' : 'Öğretmenle anonim paylaş'}</button></>}
          </div> : !assignment && <small className="hj-sync" role="status">{data.savingError ? <>Kayıt bu sekmede bekliyor. Bağlantı gelince yeniden denenecek. <button onClick={data.sync}>Şimdi dene</button></> : data.saving ? 'Çalışma rotan güncelleniyor…' : 'Sonuçlar çalışma rotana işlendi. Sınıfla paylaşılmadı.'}</small>}
          <button className="hj-button" onClick={() => begin(missed.length ? missed : [-1, ...slots])}><RotateCcw />{missed.length ? 'Zorlandıklarımı tekrar sına' : 'Tekrar dene'}</button>
          <button className="hj-link" onClick={close}><ArrowLeft />{assigned ? 'Akıllı Sınıfa dön' : 'Atlasa dön'}</button>
        </>}
        </div>
      </section>
    </main>
    {tutor && <StudyTutor subject={{ part, lessons: data.lessons, slot: selected }} close={() => ask(false)} />}
  </>
}

function ReviewPair({ lesson, slots, current, first, valve, options }: {
  lesson: Lesson; slots: number[]; current: Answers; first: Answers; valve: number; options: string[]
}) {
  const { large } = useAccess()
  const [action, open] = useState<'study' | 'family'>()
  // Prefer an actual mix-up. Never substitute the aortic arch for the aortic valve.
  function confusion(values: Answers) {
    const missed = slots.find(id => values[id] !== id)
    if (missed !== undefined) return [missed, values[missed]]
    const other = lesson.terms.findIndex(t => t[2] === options[values[-1]])
    if (other !== -1 && other !== valve) return [valve, other]
  }
  const pair = confusion(current) ?? confusion(first) ?? [valve, slots.find(id => id !== valve)!]
  const close = () => open(undefined)
  return <section className="hj-pair" aria-label="Birlikte tekrar">
    <p>{lesson.terms[pair[0]][2]} <ArrowLeftRight /> {lesson.terms[pair[1]][2]}</p>
    <div>
      <button aria-haspopup="dialog" onClick={() => open('study')}><BookOpen />Karşılaştır</button>
      <button aria-haspopup="dialog" onClick={() => open('family')}><HeartHandshake />Aile kartı</button>
    </div>
    {action && createPortal(<div className="classroom" style={{ display: 'contents' }}>
      {action === 'study' ? <ClassContrast lesson={lesson} initial={pair} text={false} large={large} close={close} />
        : <FamilyCard lesson={lesson} pair={pair} close={close} />}
    </div>, document.body)}
  </section>
}
