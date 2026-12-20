import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, ArrowRight, Check, ChevronDown, ChevronRight, Crosshair, FileText, HeartHandshake, Image, LoaderCircle, LockKeyhole, MessagesSquare, RotateCcw, X } from 'lucide-react'
import { shuffle, teachingPlate, type Lesson } from '../lib/academy'
import { api, normalize } from '../lib/atlas'
import { spokenOptions } from '../lib/narration'
import { Source } from './ClassActivity'
import { ReadAloud } from './ReadAloud'
import { StudyPlate } from './StudyPlate'
import FamilyCard from './FamilyCard'
import FamilyPlay from './FamilyPlay'
import './class-contrast.css'

export type Compare = (first: number, second?: number) => void
type Props = { lesson: Lesson; initial: number[]; text: boolean; large: boolean; close: () => void; shared?: boolean }
type Practice = { order: number[]; options: number[]; step: number; answers: number[] }

export function SharedContrast({ hash, close }: { hash: string; close: () => void }) {
  const [chapter, first, second] = /^#aile-karti\/(\d{1,6})\/(\d{1,4})\/(\d{1,4})$/.exec(hash)?.slice(1).map(Number) ?? []
  const [result, setResult] = useState<Lesson | 'missing' | 'failed' | undefined>(chapter && first !== second ? undefined : 'missing')
  useEffect(() => {
    if (result) return
    let active = true
    api<Lesson[]>('academy').then(lessons => {
      const lesson = lessons.find(l => l.id === chapter)
      if (active) setResult(lesson?.terms[first] && lesson.terms[second] ? lesson : 'missing')
    }).catch(() => { if (active) setResult('failed') })
    return () => { active = false }
  }, [chapter, first, second, result])
  return <main className="classroom cf-study">
    {typeof result === 'object' ? <ClassContrast lesson={result} initial={[first, second]} text={false} large={false} shared close={close} /> :
      <div className="cl-wait" role="status">
        {!result ? <><LoaderCircle className="animate-spin" />Aile kartı hazırlanıyor…</> : result === 'missing' ?
          <p>Bu aile kartı geçersiz. Bağlantıyı kontrol edin.</p> : <><p>Kart yüklenemedi. İnternet bağlantınızı kontrol edin.</p>
            <button className="cl-main" onClick={() => setResult(undefined)}>Yeniden dene</button></>}
        <button className="cl-link" onClick={close}>Atlası aç <ArrowRight /></button>
      </div>}
  </main>
}

// Take a snapshot on opening: live class totals must not change a comparison
// mid-discussion. Neither the selected pair nor practice answers are submitted.
export default function ClassContrast({ lesson, initial, text, large, close, shared }: Props) {
  const dialog = useRef<HTMLDialogElement>(null), content = useRef<HTMLDivElement>(null)
  const [sharing, setSharing] = useState(false)
  const [playing, setPlaying] = useState(false)
  const launch = useRef<HTMLButtonElement>(null)
  const [pair, setPair] = useState(initial), [focus, setFocus] = useState(0)
  const [frame, center] = useState(0)
  const [plain, setPlain] = useState(text), [big, setBig] = useState(large), [latin, setLatin] = useState(false)
  const [test, run] = useState<Practice>()
  const plate = teachingPlate(lesson), terms = pair.map(slot => plate.terms[slot])
  const step = test?.step ?? 0, target = test ? test.order[step] : focus
  const term = terms[target], marked = test?.answers[step], answered = marked !== undefined
  const ask = test && !answered
  const clue = term[4].split(/(?<=\.)\s+/).filter(s => !normalize(s).includes(normalize(term[2]))).join(' ')
  const prompt = step ? `“${term[2]}” yapısının Latince adı nedir?` : clue ? 'Bu açıklama hangi yapıya ait?' : `“${term[3]}” hangi yapının Latince adıdır?`
  const choice = (i: number) => terms[i][step ? 3 : 2]
  const feedback = `${marked === target ? 'Doğru!' : 'Doğru yanıt:'} ${choice(target)}`
  const score = test?.answers.filter((v, i) => v === test.order[i]).length
  function start() {
    const indices = pair.map((_, i) => i)
    run({ order: shuffle(indices), options: shuffle(indices), step: 0, answers: [] })
  }
  function choose(i: number, slot: number) {
    setPair(pair.map((value, j) => j === i ? slot : value)); setFocus(i)
  }
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  const testing = !!test
  useLayoutEffect(() => {
    const pane = content.current!
    if (answered) pane.querySelector('.cc-result')?.scrollIntoView({ block: 'nearest' })
    else pane.scrollTop = 0
    if (testing) pane.querySelector<HTMLElement>(answered ? '.cc-result button' : '.cc-study h3')?.focus({ preventScroll: true })
  }, [testing, step, answered])

  function back() {
    setPlaying(false)
    requestAnimationFrame(() => launch.current?.focus({ preventScroll: true }))
  }
  const title = playing ? 'Anlat ve bul' : shared ? 'AnatomiAR · Aile kartı' : 'Yapıları karşılaştır'
  return <dialog className={'cc-dialog' + (big ? ' cl-large' : '')} ref={dialog} aria-label={title} onCancel={e => {
    e.stopPropagation()
    if (playing) { e.preventDefault(); back() } else close()
  }}>
    <header className="cc-head">
      <span>{playing ? <MessagesSquare /> : shared ? <HeartHandshake /> : <ArrowLeftRight />}</span><div><h2>{title}</h2><p>{lesson.title}</p></div>
      <button className="cl-size" aria-label="Büyük yazı" aria-pressed={big} onClick={() => setBig(!big)}>Aa</button>
      <button className="cl-outline" aria-pressed={plain} aria-label={plain ? 'Görselli' : 'Metin modu'} onClick={() => setPlain(!plain)}>
        {plain ? <Image /> : <FileText />}<b>{plain ? 'Görselli' : 'Metin modu'}</b>
      </button>
      <button className="icon-btn" aria-label={playing ? 'Oyunu kapat' : 'Karşılaştırmayı kapat'} onClick={playing ? back : close}><X /></button>
    </header>
    <div ref={content} className="cc-scroll scroll-area">
      {playing ? <FamilyPlay lesson={lesson} pair={pair} plain={plain} back={back} /> : <div className={'cc-grid' + (plain ? ' cc-plain' : '')}>
        {!plain && <section className={'cc-view' + (ask ? '' : ' cc-pair')} aria-label="Karşılaştırma şekli">
          <div className="cl-caption">{lesson.caption}</div>
          <StudyPlate key={`${pair.join('-')}:${test ? step + ':' + answered : 'read' + frame}`} lesson={{ ...plate, terms }} mode={ask ? 'target' : 'names'} compactLabels
            selected={target} latin={latin} pick={test ? undefined : setFocus} inspect={!test}
            tools={!ask && <div className="ce-lang" role="group" aria-label="Etiket dili"><button aria-pressed={!latin} onClick={() => setLatin(false)}>TR</button><button aria-pressed={latin} onClick={() => setLatin(true)}>LAT</button></div>} />
          <Source lesson={lesson} />
        </section>}
        <section className="cc-study">
          {!test ? <>
            <button ref={launch} className="fp-open" aria-label="Anlat ve bul" onClick={() => setPlaying(true)}>
              <MessagesSquare />Anlat ve bul <small>2 kişi · Tek ekran</small><ChevronRight />
            </button>
            {terms.map((t, i) => <article key={i} className="cc-card" data-selected={focus === i}>
              <div>
                <button className="cc-locate" aria-pressed={focus === i} aria-label={`${t[2]} konumuna odaklan`} disabled={plain} onClick={() => { setFocus(i); center(n => n + 1); content.current?.scrollTo(0, 0) }}>{i + 1}</button>
                <label><span><strong lang={latin ? 'la' : 'tr'}>{t[latin ? 3 : 2]}</strong><i lang={latin ? 'tr' : 'la'}>{t[latin ? 2 : 3]}</i></span><ChevronDown />
                  <select aria-label={`${i + 1}. karşılaştırma yapısı`} value={pair[i]} onChange={e => choose(i, +e.target.value)}>
                    {lesson.terms.map((item, j) => <option key={j} value={j} disabled={pair[1 - i] === j}>{item[latin ? 3 : 2]}</option>)}
                  </select>
                </label>
                <ReadAloud label={`${t[2]} açıklamasını dinle`} text={`${t[2]}. ${t[3]}.\n${t[4]}`} />
              </div>
              <p>{t[4]}</p>
            </article>)}
            <div className="cc-actions">
              <button className="cl-main cc-start" onClick={start}><Crosshair />İki soruyla pekiştir <ArrowRight /></button>
              <button className="cl-outline" aria-haspopup="dialog" onClick={() => setSharing(true)}><HeartHandshake />{shared ? 'Paylaş' : 'Aile kartı'}</button>
            </div>
          </> : <>
            <div className="cl-step"><span><Crosshair />{step ? 'Latince karşılığı' : 'Yapıyı tanı'}</span>
              <ReadAloud label={answered ? 'Açıklamayı dinle' : 'Soruyu dinle'} text={answered ? `${feedback}. ${term[4]}` : `${prompt}\n${step ? '' : clue}\n${spokenOptions(test.options, choice)}`} />
              <b>{step + 1} / {terms.length}</b>
            </div>
            <h3 tabIndex={-1}>{prompt}</h3>
            {!step && clue && <p>{clue}</p>}
            <div className="cl-choices">{test.options.map((v, i) => <button key={v} disabled={answered}
              className={answered && v === target ? 'right' : v === marked ? 'wrong' : ''}
              onClick={() => run({ ...test, answers: [...test.answers, v] })}>
              <span>{String.fromCharCode(65 + i)}</span><b lang={step ? 'la' : 'tr'}>{choice(v)}</b>
              {answered && (v === target ? <Check /> : <X />)}
            </button>)}</div>
            {answered && <div className="cc-result">
              <div className={'cl-feedback' + (marked === target ? '' : ' retry')} role="status">
                <strong>{feedback}</strong><p>{step ? term[4] : term[3]}</p>
                {step > 0 && <b>İki soruda {score} doğru</b>}
              </div>
              {step === 0 ? <button className="cl-main" onClick={() => run({ ...test, step: 1, options: shuffle(test.options) })}>İkinci soru <ArrowRight /></button>
                : <button className="cl-main" onClick={start}><RotateCcw />Tekrar dene</button>}
            </div>}
            <button className="cl-link" onClick={() => run(undefined)}><ArrowLeft />Karşılaştırmaya dön</button>
          </>}
          <small className="cc-private"><LockKeyhole />{shared ? 'Yanıtlar bu cihazda kalır.' : 'Bu alıştırma sınıf sonuçlarına eklenmez.'}</small>
          {plain && <Source lesson={lesson} />}
        </section>
      </div>}
    </div>
    {sharing && <FamilyCard lesson={lesson} pair={pair} close={() => setSharing(false)} />}
  </dialog>
}
