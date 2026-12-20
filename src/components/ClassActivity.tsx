import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Check, CheckCircle2, ChevronRight, Eye, FileText, HeartHandshake, HeartPulse, Image as ImageIcon, LoaderCircle, RotateCcw, Send, ShieldCheck, UsersRound, X } from 'lucide-react'
import type { Compare } from './ClassContrast'
import { shuffle, teachingPlate, type Lesson } from '../lib/academy'
import { api, normalize } from '../lib/atlas'
import { spaced, type Plan } from '../lib/classroom'
import { StudyPlate } from './StudyPlate'
import { ReadAloud } from './ReadAloud'
import { spokenOptions } from '../lib/narration'
import { EvidenceTurn } from './ClassEvidence'

export function Source({ lesson }: { lesson: Lesson }) {
  return <small className="cl-source"><a href={lesson.source} target="_blank" rel="noreferrer">OpenStax, Anatomy &amp; Physiology</a> · 2013 · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> · Türkçe uyarlama</small>
}

type Props = {
  plan: Plan; family: boolean; code?: string; enlarge: boolean; text: boolean
  journey?: () => void
  textMode: () => void; leave: () => void; replay: () => void; refresh: () => Promise<void>; comparePair: Compare
}
export default function ClassActivity({ plan, family, code, enlarge, text, textMode, leave, replay, refresh, comparePair, journey }: Props) {
  const { lesson, slots, check } = plan
  const proof = check.id === 'proof'
  const [order] = useState(() => slots.map(() => shuffle(slots)).concat([shuffle(check.options.map((_, i) => i))]))
  const [turn] = useState(() => crypto.randomUUID())
  const [index, setIndex] = useState(0)
  const [answers, setAnswers] = useState<number[]>([])
  const [first, setFirst] = useState<number>()
  const [includeFirst, consent] = useState(false)
  const [read, setRead] = useState(false)
  const [compare, setCompare] = useState(false)
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle')
  const stage = useRef<HTMLDivElement>(null)
  const count = family && !proof ? 3 : 4, done = index === count
  const digital = index === 3 && !done
  const slot = slots[index] ?? slots[0], term = lesson.terms[slot]
  const correct = digital ? check.correct : slot
  const answered = answers.length > index
  const match = answers[index] === correct
  const alternative = answered && !family && !digital && !match ? lesson.terms[answers[index]] : null
  const points = slots.filter((v, i) => answers[i] === (family ? 1 : v)).length
  function reviewPair() {
    const repeat = slots.filter((v, i) => answers[i] !== (family ? 1 : v))
    if (family || !repeat.length) comparePair(repeat[0] ?? slots[0], repeat[1])
    else comparePair(repeat[0], answers[slots.indexOf(repeat[0])])
  }
  const expand = (s: string) => s.replaceAll('{yapı}', lesson.terms[slots[0]][2])
  const sentence = term[4].split(/(?<=\.)\s+/).filter(s => !normalize(s).includes(normalize(term[2]))).join(' ') || term[4]
  const prompt = digital ? check.title : text ? 'Bu ipucu hangi yapıya ait?' : 'İşaretli yapı hangisi?'
  const familyPrompt = text ? 'Bu yapı hakkında bildiklerinizi sırayla, kendi sözlerinizle anlatın.' : 'İşaretli yapıya bakın. Nerede olduğunu ve ne işe yaradığını birbirinize anlatın.'
  const who = index === 0 ? 'Öğrenci anlatsın' : index === 1 ? 'Dinleyen kişi özetlesin' : 'Birlikte açıklayın'
  const choice = (v: number) => digital ? expand(check.options[v]) : lesson.terms[v][2]
  function narration() {
    if (family) return read ? `${term[2]}\n${term[4]}\nBir sonraki derste tekrar etmek ister misiniz?` : `${who}.\n${term[2]}\n${familyPrompt}`
    if (compare && alternative) return `Seçtiğin yapı: ${alternative[2]}.\n${alternative[4]}\nDoğru yanıt: ${term[2]}.`
    if (answered) return `${match ? 'Doğru!' : 'Doğru yanıt:'} ${choice(correct)}\n${digital ? expand(check.reason) : term[4]}`
    let question = `${prompt}\n${digital ? expand(check.prompt) : sentence}`
    if (digital && check.id === 'source') {
      if (!read) return `${question}\nÖnce kaynak kartını incele.`
      question += `\n${term[2]}\n${term[4]}\nKaynak: OpenStax, Türkçe uyarlama.`
    }
    return question + '\n' + spokenOptions(order[index], choice)
  }
  useEffect(() => {
    const main = stage.current?.closest('main')
    if (main) main.scrollTop = 0
  }, [index, text])
  function next() { setRead(false); setCompare(false); setIndex(i => i + 1) }
  async function send() {
    if (!code || state === 'sending' || state === 'sent') return
    setState('sending')
    try {
      await api('classroom', 'PUT', { code, id: turn, family, answers, initial: includeFirst ? first : undefined })
      setState('sent')
      await refresh()
    } catch { setState('failed') }
  }
  return <div className={'cl-session' + (enlarge ? ' cl-large' : '')} ref={stage}>
    <div className="cl-titlebar">
      <div><span className="cl-eyebrow">{code ? `Sınıf · ${spaced(code)}` : 'Ön izleme · Sonuç gönderilmez'}</span><h1>{lesson.title}</h1></div>
      <div className="cl-actions">
        {journey && !family && !index && !answered && <button className="sa-course" aria-haspopup="dialog" onClick={journey}><HeartPulse />Kalp rotası</button>}
        {!done && <button className="cl-outline" aria-pressed={text} onClick={textMode}>{text ? <ImageIcon /> : <FileText />}{text ? 'Görselli' : 'Metin modu'}</button>}
        <button className="cl-outline" onClick={leave}>{code ? 'Ayrıl' : 'Geri dön'}</button>
      </div>
    </div>
    {done ? <div className="cl-box cl-end">
      <span className="cl-stamp"><CheckCircle2 /></span>
      <h2>{family ? 'Ev çalışması tamamlandı' : 'Etkinlik tamamlandı'}</h2>
      <p>{family ? `${points} yapıyı birlikte anlattınız.` : `Üç yapıdan ${points} tanesini doğru buldun.`}</p>
      <div className="cl-breakdown">{answers.map((a, i) => {
        const t = lesson.terms[slots[i]], good = family ? a === 1 : a === (t ? slots[i] : check.correct)
        return <details key={i}><summary>{good ? <Check /> : <RotateCcw />}<b>{t?.[2] ?? check.title}</b><span>{good ? family ? 'Anlattık' : 'Doğru' : 'Tekrar'}</span><ChevronRight /></summary>
          <p>{t ? <><em>{t[3]}</em> · {t[4]}</> : <>{first !== undefined && <>İlk görüş: {check.options[first]}. Son yanıt: {check.options[a]}. </>}{expand(check.reason)}</>}</p></details>
      })}</div>
      <button className="cl-outline cc-repeat" aria-haspopup="dialog" onClick={reviewPair}><ArrowLeftRight />{!family && points < slots.length ? 'Karıştırdığım yapıları karşılaştır' : 'Yapıları karşılaştır'}</button>
      {code && state !== 'sent' && <><p className="cl-small">{family ? 'Yalnızca üç yapı için tekrar seçimleriniz' : 'Son yanıtların'} sınıfın toplu sonuçlarına eklenir. İsim istenmez. Paylaşmak isteğe bağlıdır.</p>
        {first !== undefined && <label className="ce-share"><input type="checkbox" checked={includeFirst} disabled={state !== 'idle'} onChange={e => consent(e.target.checked)} />İlk vaka yanıtımı da anonim önce/sonra karşılaştırmasına ekle.</label>}
        {state === 'failed' && <p role="alert">Gönderilemedi. Bağlantıyı kontrol edin veya öğretmeninizden geçerli kodu isteyin.</p>}
        <button className="cl-main" disabled={state === 'sending'} onClick={send}>{state === 'sending' ? <LoaderCircle className="animate-spin" /> : <Send />}{state === 'failed' ? 'Yeniden gönder' : 'Öğretmenle anonim paylaş'}</button></>}
      {state === 'sent' && <p className="cl-good" role="status"><Check /> Sınıf özetine eklendi.</p>}
      <div className="cl-actions"><button className="cl-outline" onClick={leave}>{code ? 'Sınıftan ayrıl' : 'Ön izlemeyi kapat'}</button>
        <button className="cl-outline" onClick={replay} disabled={state === 'sending'}>{code ? <UsersRound /> : <RotateCcw />}{code ? 'Cihazı devret' : 'Tekrar dene'}</button></div>
    </div> : <div className={'cl-pair cl-activity' + (text ? ' cl-text' : '')}>
      {!text && <section className="cl-box cl-plate">
        <div className="cl-caption">{digital && proof ? `Klinik kanıt turu · ${lesson.caption}` : answered && !family && !digital ? (compare && alternative ? `Seçtiğin yapı: ${alternative[2]}` : `Doğru yanıt: ${term[2]}`) : lesson.caption}</div>
        <StudyPlate key={`${index}-${compare}`} lesson={teachingPlate(lesson)} mode={proof && digital ? 'plain' : 'target'} selected={compare ? answers[index] : slot} latin={false} />
        <Source lesson={lesson} />
      </section>}
      {proof && digital ? <section className="cl-box cl-exercise" key="proof">
        <div className="cl-step"><span>{family ? <HeartHandshake /> : <ShieldCheck />}{family ? 'Birlikte vaka tartışması' : check.title}</span><b>{count} / {count}</b></div>
        <progress aria-label="Etkinlik ilerlemesi" max={count} value={count} />
        <EvidenceTurn plan={plan} family={family} finish={(answer, initial) => {
          if (!family) { setFirst(initial); setAnswers([...answers, answer]) }
          next()
        }}><Source lesson={lesson} /></EvidenceTurn>
      </section> : <section className="cl-box cl-exercise" key={index}>
        <div className="cl-step"><span>{family ? <HeartHandshake /> : digital ? <ShieldCheck /> : <Eye />}{family ? 'Birlikte anlatın' : digital ? 'Dijital okuryazarlık' : 'Yapıyı tanı'}</span>
          <ReadAloud label={family ? 'Etkinliği dinle' : answered ? 'Açıklamayı dinle' : 'Soruyu dinle'} text={narration()} />
          <b>{index + 1} / {count}</b></div>
        <progress aria-label="Etkinlik ilerlemesi" max={count} value={index + 1} />
        {family ? <>
          <div className="cl-cardtext"><span className="cl-eyebrow">{who}</span>
            <h2>{term[2]}</h2><p>{familyPrompt}</p></div>
          {!read ? <button className="cl-main" onClick={() => setRead(true)}>Bilgiyi karşılaştırın <ArrowRight /></button> : <>
            <div className="cl-feedback" aria-live="polite"><strong>{term[2]} · {term[3]}</strong><p>{term[4]}</p></div>
            <p>Bir sonraki derste tekrar etmek ister misiniz?</p>
            <div className="cl-actions"><button className="cl-outline" onClick={() => { setAnswers([...answers, 0]); next() }}><RotateCcw /> Tekrar edelim</button>
              <button className="cl-main" onClick={() => { setAnswers([...answers, 1]); next() }}><Check /> Anlattık</button></div>
          </>}
        </> : <>
          <h2>{compare && alternative ? alternative[2] : prompt}</h2>
          <p>{compare && alternative ? alternative[4] : digital ? expand(check.prompt) : sentence}</p>
          {digital && check.id === 'source' && (read ? <div className="cl-evidence"><b>{term[2]} · {term[3]}</b><p>{term[4]}</p><Source lesson={lesson} /></div>
            : <button className="cl-outline" onClick={() => setRead(true)}><FileText /> Önce kaynak kartını incele</button>)}
          {(!digital || check.id !== 'source' || read) && <div className="cl-choices">{order[index].map((v, j) => <button key={v} disabled={answered}
            className={answered && v === correct ? 'right' : answers[index] === v ? 'wrong' : ''}
            onClick={() => setAnswers([...answers, v])}><span>{String.fromCharCode(65 + j)}</span>
            {choice(v)}{answered && (v === correct ? <Check /> : v === answers[index] ? <X /> : null)}</button>)}</div>}
          {answered && <><div aria-live="polite" className={'cl-feedback' + (match ? '' : ' retry')}>
            {compare && alternative ? <><strong>Seçtiğin yapı: {alternative[2]} · {alternative[3]}</strong><p>Doğru yanıt: {term[2]}</p></> : <>
              <strong>{match ? 'Doğru!' : 'Doğru yanıt:'} {digital ? (!match && expand(check.options[correct])) : `${term[2]} · ${term[3]}`}</strong>
              {digital && <p>{expand(check.reason)}</p>}
            </>}
            {alternative && <button className="cl-link" aria-pressed={compare} onClick={() => {
              setCompare(!compare)
              stage.current?.querySelector('.cl-activity')?.scrollIntoView({ block: 'start' })
            }}>
              <Eye />{compare ? 'Doğru yanıta dön' : `Karşılaştır: ${alternative[2]}`}
            </button>}
          </div>
            <button className="cl-main" onClick={next}>{index + 1 === count ? 'Sonuçları gör' : 'Sonraki soru'} <ArrowRight /></button></>}
        </>}
        {text && <Source lesson={lesson} />}
      </section>}
    </div>}
  </div>
}
