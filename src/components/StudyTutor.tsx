import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, BookOpen, CircleHelp, FileCheck2, LockKeyhole, Sparkles, X } from 'lucide-react'
import { buildTutor, type Subject } from '../lib/tutor'
import { useAccess, useOffline } from '../lib/access'
import { FontButton } from './StudyAccess'
import { ReadAloud } from './ReadAloud'

export default function StudyTutor({ subject, close }: { subject: Subject; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null)
  const { part, lessons, slot } = subject
  const model = useMemo(() => buildTutor({ part, lessons, slot }), [part, lessons, slot])
  const [draft, write] = useState(''), [question, ask] = useState('')
  const reply = useMemo(() => question ? model.answer(question) : undefined, [model, question])
  const { large } = useAccess(), offline = useOffline()
  const evidence = reply?.evidence, source = reply?.consulted
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  function send(text: string) {
    if (!text.trim()) { input.current?.focus(); return }
    ask(text.trim()); write('')
    requestAnimationFrame(() => {
      dialog.current?.querySelector<HTMLElement>('.sa-reply')?.focus({ preventScroll: true })
      dialog.current?.scrollTo(0, 0)
    })
  }
  const prompt = (text: string) => <button type="button" onClick={() => send(text)}>{text}</button>
  return <dialog className={'sa-tutor scroll-area' + (large ? ' sa-big' : '')} ref={dialog} aria-label="Anatomi asistanı" onCancel={e => { e.stopPropagation(); close() }}>
    <header><i><Sparkles /></i><div><h2>Anatomi asistanı</h2><span>Yerel YZ · {offline ? 'Çevrimdışı' : 'Kaynak taraması'}</span></div>
      <FontButton /><button className="icon-btn" title="Kapat" aria-label="Asistanı kapat" onClick={close}><X /></button></header>
    <section>
      <div className="sa-topic"><img src={part.art || `/parts/${part.id}.webp`} alt="" onError={e => { e.currentTarget.hidden = true }} /><div><strong>{model.name}</strong><em lang="la">{model.latin}</em></div></div>
      {reply ? <div key={question} className="sa-reply" aria-live="polite" tabIndex={-1}>
        <p className="sa-query">{question}</p>
        <div className="sa-claim"><strong className={reply.caution ? 'sa-caution' : ''}>{reply.caution ? <><CircleHelp />{reply.caution}</> : <><FileCheck2 />Kaynakta bulundu</>}</strong>
          <ReadAloud label="Yanıtı dinle" text={`${reply.caution ?? ''}\n${reply.text}`} /></div>
        <p>{reply.text}</p>
        <div className="sa-reference"><b><BookOpen />{evidence ? 'Kaynak' : 'Taranan kaynaklar'}</b>
          {!evidence?.lesson && <details><summary>AnatomiAR · {evidence?.heading ?? part.name}</summary>
            <p>{evidence?.text ?? part.summary}</p></details>}
          {source && <a href={source.source} rel="noreferrer" target="_blank">{evidence && !evidence.lesson ? 'İlgili okuma: ' : ''}OpenStax · Anatomy &amp; Physiology — {source.title} ↗</a>}
          {source && <small>{evidence?.lesson ? evidence.heading + ' · ' : ''}Türkçe uyarlama · CC BY 4.0{offline && ' · Dış bağlantı internet gerektirir.'}</small>}
        </div>
      </div> : <p>Bu yapı hakkında neyi merak ediyorsun? Atlas ve ilgili ders metinlerindeki en yakın açıklamayı kaynağıyla gösterebilirim.</p>}
      <div className="sa-prompts">{prompt('Ne işe yarar?')}{prompt('Latince adı nedir?')}{prompt(slot === 7 ? 'Tam kapanmazsa ne olur?' : 'Nerede bulunur?')}</div>
      <form onSubmit={e => { e.preventDefault(); send(draft) }}>
        <input ref={input} maxLength={300} required value={draft} onChange={e => write(e.target.value)} aria-label="Seçili yapı hakkında soru" placeholder="Sorunu yaz…" autoComplete="off" />
        <button type="submit" aria-label="Soruyu gönder" disabled={!draft.trim()}><ArrowUp /></button>
      </form>
      <small><LockKeyhole />Sorular cihazında kalır. Metin eşleştirmesi hata yapabilir. Tanı veya tedavi için kullanma.</small>
    </section>
  </dialog>
}
