import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeftRight, ArrowRight, BookOpenCheck, Box, Check, FileSearch, Layers, RotateCcw, ShieldCheck, X } from 'lucide-react'
import type { Compare } from './ClassContrast'
import { shuffle, teachingPlate } from '../lib/academy'
import type { Plan, Results } from '../lib/classroom'
import type { Structure } from '../lib/atlas'
import { spokenOptions } from '../lib/narration'
import { Isolated } from './Dialogs'
import { ReadAloud } from './ReadAloud'
import { StudyPlate } from './StudyPlate'
import './class-evidence.css'

// The class and the planner use the same question, key and evidence. An initial
// answer stays local until the participant explicitly submits the completed round.
export function EvidenceTurn({ plan: { lesson, check, slots }, family, finish, children }: {
  plan: Plan; family?: boolean; finish?: (answer: number, first: number) => void; children: ReactNode
}) {
  const [order, setOrder] = useState(() => shuffle(check.options.map((_, i) => i)))
  const [first, guess] = useState(-1), [read, inspect] = useState(false), [answer, lock] = useState(-1)
  const panel = useRef<HTMLElement>(null)
  const proof = check.id === 'proof', done = answer >= 0, waiting = proof && !read
  const term = lesson.terms[slots[0]]
  const expand = (s: string) => s.replaceAll('{yapı}', term[2])
  const choice = (i: number) => expand(check.options[i])
  const title = done ? 'Değerlendirme' : waiting ? 'İlk görüş' : proof ? 'Kaynak kontrolü' : check.title
  const prompt = expand(check.prompt), reason = expand(check.reason)
  const instruction = waiting ? family ? 'Biriniz vakayı okusun. Diğeriniz ilk yanıtı ve gerekçesini anlatsın.' : 'Önce kendi yanıtını seç. Sonra ders kartıyla karşılaştır.'
    : proof ? family ? 'Hangi bulgu kararınızı destekliyor? Son yanıtı birlikte seçin.' : 'Kartın kaynağını ve yanıtını destekleyen bulguyu kontrol et. Son seçimini yap.' : ''
  const evidence = read && proof ? reason : check.id === 'source' ? `${term[2]} · ${term[3]}. ${term[4]}` : ''
  const speak = done ? `Doğru yanıt: ${choice(check.correct)}. ${reason}` : `${title}. ${prompt}\n${evidence}\n${instruction}\n${spokenOptions(order, choice)}`
  useLayoutEffect(() => {
    if (done) panel.current?.lastElementChild?.scrollIntoView({ block: 'nearest' })
    else if (read) panel.current?.querySelector('.ce-proof')?.scrollIntoView({ block: 'nearest' })
  }, [read, done])
  function reset() { lock(-1); guess(-1); inspect(false); setOrder(shuffle(order)) }
  return <section className="ce-turn" ref={panel} aria-label={check.title}>
    <div className="cl-step"><span>{done ? <BookOpenCheck /> : proof ? <FileSearch /> : <ShieldCheck />}{title}</span><ReadAloud label={done ? 'Açıklamayı dinle' : 'Soruyu dinle'} text={speak} /></div>
    <h3>{prompt}</h3>
    {evidence && <div className="ce-proof" aria-live="polite"><strong><BookOpenCheck />Ders kartı</strong><p>{evidence}</p>{children}</div>}
    {!done && instruction && <p>{instruction}</p>}
    <div className="cl-choices">{order.map((v, i) => <button key={v} disabled={done} aria-pressed={waiting ? first === v : done && answer === v}
      className={done ? v === check.correct ? 'right' : v === answer ? 'wrong' : '' : ''}
      onClick={() => waiting ? guess(v) : lock(v)}>
      <span>{String.fromCharCode(65 + i)}</span>{choice(v)}
      {done && v === check.correct ? <Check /> : done && v === answer ? <X /> : v === first && read && <small>İlk görüş</small>}
    </button>)}</div>
    {waiting && <button className="cl-main" disabled={first < 0} onClick={() => inspect(true)}><FileSearch />Ders kartını aç</button>}
    {done && <><div className={'cl-feedback' + (answer !== check.correct ? ' retry' : '')} role="status">
      <strong>{answer === check.correct ? <Check /> : <BookOpenCheck />}Doğru yanıt: {choice(check.correct)}</strong>
      <p>{proof ? `İlk görüş: ${choice(first)} · Son yanıt: ${choice(answer)}` : reason}</p>
    </div>{finish ? <button className="cl-main" onClick={() => finish(answer, first)}>Sonuçları gör <ArrowRight /></button> : <button className="cl-outline" onClick={reset}><RotateCcw />Tekrar dene</button>}</>}
    {family && !done && finish && <button className="cl-link" onClick={() => finish(-1, -1)}>Vaka tartışmasını atla</button>}
    {!finish && <small>Öğretmen ön izlemesi · Yanıtlar kaydedilmez.</small>}
    {family && <small>Bu tartışma size özel. Vaka yanıtları öğretmene gönderilmez.</small>}
  </section>
}

type View = 'plate' | 'model' | 'review'
export function PlanViewer({ plan, view, change, part, focus, pick, compare, children }: {
  plan: Plan; view: View; change: (v: View) => void; part?: Structure; focus: number; pick: (i: number) => void; compare: Compare; children: ReactNode
}) {
  const [latin, setLatin] = useState(false)
  const { lesson, slots, check } = plan
  const base = teachingPlate(lesson), term = lesson.terms[slots[focus]]
  const model = view === 'model' && part, review = view === 'review'
  const name = model ? part.name : term[2], la = model ? part.latin : term[3], note = model ? part.summary : term[4]
  return <>
    <div className="ce-views" role="group" aria-label="Ders görünümü">
      <button aria-pressed={!model && !review} onClick={() => change('plate')}><Layers />Yapılar</button>
      {part && <button aria-pressed={!!model} onClick={() => change('model')}><Box />3B model</button>}
      <button aria-pressed={review} onClick={() => change('review')}><BookOpenCheck />{check.id === 'proof' ? 'Kanıt turu' : 'Dijital soru'}</button>
      <button className="cc-open" aria-haspopup="dialog" onClick={() => compare(slots[focus])}><ArrowLeftRight />Karşılaştır</button>
    </div>
    {review ? <EvidenceTurn key={check.id + slots.join('-')} plan={plan}>{children}</EvidenceTurn> : <>
      {model ? <Isolated part={part} /> : <StudyPlate lesson={{ ...base, terms: slots.map(i => base.terms[i]) }} mode="names" selected={focus} latin={latin} pick={pick} compactLabels
        tools={<><div className="ce-lang" role="group" aria-label="Etiket dili"><button title="Türkçe" aria-pressed={!latin} onClick={() => setLatin(false)}>TR</button><button title="Latince" aria-pressed={latin} onClick={() => setLatin(true)}>LAT</button></div><span className="cl-view-note">{lesson.caption}</span></>} />}
      <div className="cl-explain" aria-live="polite"><div><b>{latin && !model ? <><span lang="la">{la}</span> <em>{name}</em></> : <>{name} <em lang="la">{la}</em></>}</b><ReadAloud label="Yapıyı dinle" text={`${name}. ${la}. ${note}`} /></div><p>{note}</p></div>
      {children}
    </>}
  </>
}

export function EvidenceSummary({ paired }: { paired: Results['paired'] }) {
  if (!paired?.n) return null
  return <section className="ce-comparison" aria-label="Kanıt turu karşılaştırması">
    <h3><BookOpenCheck /> Ders kartından önce ve sonra</h3>
    <div><label>İlk yanıt<progress value={paired.before} max={paired.n} /></label><b>{paired.before} / {paired.n} doğru</b></div>
    <div><label>Son yanıt<progress value={paired.after} max={paired.n} /></label><b>{paired.after} / {paired.n} doğru</b></div>
    <p>{paired.corrected} yanıtta yanlıştan doğruya, {paired.corrected + paired.before - paired.after} yanıtta doğrudan yanlışa geçildi. Yalnızca iki yanıtını da paylaşan turlar karşılaştırılır.</p>
  </section>
}
