import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { ArrowLeft, ArrowLeftRight, ArrowRight, Check, ChevronLeft, ChevronRight, Eraser, Eye, EyeOff, Lightbulb, MonitorPlay, PenLine, QrCode, ScanSearch, ShieldCheck, Undo2, X } from 'lucide-react'
import type { Compare } from './ClassContrast'
import { QRCodeSVG } from 'qrcode.react'
import { shuffle, teachingPlate } from '../lib/academy'
import { invitation, spaced, type Plan, type Room } from '../lib/classroom'
import { Source } from './ClassActivity'
import { StudyPlate } from './StudyPlate'
import { ReadAloud } from './ReadAloud'
import { spokenOptions } from '../lib/narration'
import './class-board.css'

// Store strokes in the plate's own coordinate space, not viewport pixels.
function Ink({ enabled, lines, commit }: { enabled: boolean; lines: string[]; commit: (line: string) => void }) {
  const path = useRef<SVGPolylineElement>(null)
  function point(e: PointerEvent<SVGSVGElement>) {
    const r = e.currentTarget.getBoundingClientRect()
    return `${Math.round(1000 * (e.clientX - r.left) / r.width)},${Math.round(1000 * (e.clientY - r.top) / r.height)}`
  }
  return <svg className="cb-ink" viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true"
    style={{ pointerEvents: enabled ? 'auto' : 'none' }}
    onPointerDown={e => {
      e.stopPropagation()
      if (!e.isPrimary || e.button !== 0) return
      e.currentTarget.setPointerCapture(e.pointerId)
      path.current!.setAttribute('points', point(e))
    }}
    onPointerMove={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      path.current!.setAttribute('points', path.current!.getAttribute('points') + ' ' + point(e))
    }}
    onPointerUp={e => {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
      commit(path.current!.getAttribute('points') + ' ' + point(e))
    }}
    onLostPointerCapture={() => path.current?.removeAttribute('points')}>
    {lines.map((line, i) => <polyline key={i} points={line} />)}
    <polyline ref={path} />
  </svg>
}

type Slide = { order: number[]; lines: string[]; choice?: number; revealed?: boolean; hint?: boolean }
type Props = { plan: Plan; room?: Room; warning: string; compare: Compare; close: () => void }

// Presentation choices are local discussion prompts, not student submissions.
export default function ClassBoard({ plan: { lesson, slots, check }, room, warning, compare, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const scroll = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const [join, setJoin] = useState(false)
  const [pen, setPen] = useState(false)
  const [slides, setSlides] = useState<Slide[]>(() => [...slots.map(() => slots), check.options.map((_, i) => i)]
    .map(options => ({ order: shuffle(options), lines: [] })))
  const slide = slides[index], digital = index === slots.length, { revealed, lines } = slide
  const proof = digital && check.id === 'proof'
  const slot = slots[index] ?? slots[0], term = lesson.terms[slot]
  const correct = digital ? check.correct : slot
  const expand = (s: string) => s.replaceAll('{yapı}', term[2])
  const question = digital ? expand(check.prompt) : 'İşaretli yapı hangisi?'
  const option = (value: number) => digital ? expand(check.options[value]) : lesson.terms[value][2]
  const speech = revealed ? `Doğru yanıt: ${option(correct)}\n${digital ? expand(check.reason) : term[4]}`
    : question + (proof && slide.hint ? `\nDers kartı: ${check.reason}` : digital && check.id === 'source' ? `\n${term[4]}\nKaynak: OpenStax, Türkçe uyarlama.` : '') +
      '\n' + spokenOptions(slide.order, option)
  // Only show an aggregate to the room, and never while the question is open.
  const stats = revealed && room?.stats && room.stats.students >= 3 ? room.stats : undefined
  const topic = stats?.topics[index]
  const update = (change: Partial<Slide>) => setSlides(all => all.map((s, i) => i === index ? { ...s, ...change } : s))
  const reveal = () => update({ revealed: !revealed, hint: false })
  const undo = () => update({ lines: lines.slice(0, -1) })
  useLayoutEffect(() => {
    const node = ref.current!
    node.showModal()
    node.focus()
    return () => node.close()
  }, [])
  useLayoutEffect(() => { scroll.current?.scrollTo(0, 0) }, [index, join])
  useLayoutEffect(() => {
    const pane = scroll.current
    if (!pane || join || (!revealed && !slide.hint)) return
    const bottom = pane.querySelector('.cb-question')?.getBoundingClientRect().bottom
    if (bottom) pane.scrollTop += Math.max(0, bottom + 12 - pane.getBoundingClientRect().bottom)
  }, [index, join, revealed, slide.hint])

  return <dialog ref={ref} className="cl-board" aria-label="Akıllı Tahta" tabIndex={-1}
    onCancel={e => { e.stopPropagation(); if (join) { e.preventDefault(); setJoin(false) } else close() }}
    onKeyDown={e => {
      if (join || e.altKey || e.currentTarget.querySelector('.ac-expanded')) return
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z' && lines.length) { e.preventDefault(); undo() }
        return
      }
      if (e.key === 'ArrowRight' && !digital) setIndex(index + 1)
      else if (e.key === 'ArrowLeft' && index) setIndex(index - 1)
      else if (e.key.toLowerCase() === 'y' && !e.repeat) reveal()
      else return
      e.preventDefault()
    }}>
    <header className="cb-head">
      <strong><MonitorPlay /> Akıllı Tahta</strong><span>{lesson.title}</span>
      {room && <button className="cb-code" aria-label="Sınıf kodunu göster" aria-pressed={join} onClick={() => setJoin(!join)}><QrCode />{spaced(room.code)}</button>}
      <button className="cb-close" aria-label="Sunumu kapat" onClick={close}><X /></button>
    </header>
    <div className="cb-scroll scroll-area" ref={scroll}>
      {join && room ? <section className="cb-join">
        <QRCodeSVG value={invitation(room.code)} size={384} marginSize={3} fgColor="#0b303e" title="Sınıfa katılma kodu" />
        <div><h2>{lesson.title}</h2><code>{spaced(room.code)}</code>
          <p>QR kodu okutun veya Akıllı Sınıf’ta Öğrenci sekmesine bu kodu girin.</p>
          <button onClick={() => setJoin(false)}><ArrowLeft /> Soruya dön</button></div>
      </section> : <div className="cb-slide">
        <section className="cb-paper">
          <div className="cb-caption">{lesson.caption}</div>
          <StudyPlate key={index} lesson={teachingPlate(lesson)} mode={proof ? 'plain' : 'target'} selected={slot} latin={false}
            overlay={<Ink enabled={pen} lines={lines} commit={line => update({ lines: [...lines, line] })} />}
            tools={<div className="ac-zoom cb-tools">
              <button aria-label="Kalem" aria-pressed={pen} title="Görselin üzerine çiz" onClick={() => setPen(!pen)}><PenLine /><span>Kalem</span></button>
              <button aria-label="Çizimi geri al" title="Çizimi geri al" disabled={!lines.length} onClick={undo}><Undo2 /></button>
              <button aria-label="Çizimleri temizle" title="Bu sorunun çizimlerini temizle" disabled={!lines.length} onClick={() => update({ lines: [] })}><Eraser /></button>
            </div>} />
          {proof ? <div className="cb-reference" aria-live="polite">{slide.hint ? <><b>Ders kartı</b>{check.reason}</> :
            revealed ? <><b>Vaka tartışması</b>Kararınızı hangi bulgu destekliyor?</> : <><b>İlk görüş</b>Önce sınıfın yanıtını alın. Ardından ders kartını açıp seçenekleri yeniden değerlendirin.</>}</div>
            : digital && <div className="cb-reference"><b>{term[2]} · <em lang="la">{term[3]}</em></b> {term[4]}</div>}
          <Source lesson={lesson} />
        </section>
        <section className={'cb-question' + (digital ? ' cb-digital' : '')}>
          <div className="cb-category">{digital ? <ShieldCheck /> : <ScanSearch />} {digital ? check.title : 'Yapıyı tanı'}
            <ReadAloud key={index} label={revealed ? 'Açıklamayı dinle' : 'Soruyu dinle'} text={speech} />
            <span>{index + 1} / {slides.length}</span></div>
          <h2 aria-live="polite">{question}</h2>
          <div className="cb-options">{slide.order.map((value, i) => {
            const selected = slide.choice === value, right = value === correct
            const count = topic && (right ? topic.right : topic.confused[value] ?? 0)
            return <button key={value} disabled={revealed} aria-pressed={selected}
              className={revealed ? right ? 'cb-right' : selected ? 'cb-wrong' : '' : ''}
              onClick={() => update({ choice: selected ? undefined : value })}>
              <b>{String.fromCharCode(65 + i)}</b>{option(value)}
              {count !== undefined && <small>{count} yanıt</small>}
              {revealed && (right ? <Check /> : selected ? <X /> : null)}
            </button>
          })}</div>
          <div className="cb-controls">
            <button className="cb-reveal" aria-keyshortcuts="Y" onClick={reveal} title="Yanıtı göster veya gizle (Y)">{revealed ? <EyeOff /> : <Eye />}{revealed ? 'Yanıtı gizle' : 'Yanıtı göster'}</button>
            {proof && !revealed && <button className="cb-hint" aria-pressed={!!slide.hint} onClick={() => update({ hint: !slide.hint })}><Lightbulb />{slide.hint ? 'Kartı gizle' : 'Ders kartını aç'}</button>}
            {!digital && !revealed && <button className="cb-hint" aria-pressed={!!slide.hint} onClick={() => update({ hint: !slide.hint })}><Lightbulb />{slide.hint ? 'İpucunu gizle' : 'İpucu'}</button>}
            {!digital && revealed && <button className="cb-hint" aria-haspopup="dialog" onClick={() => {
              const mixed = topic && Object.entries(topic.confused).sort((a, b) => b[1] - a[1])[0]
              compare(slot, slide.choice !== undefined && slide.choice !== slot ? slide.choice : mixed ? Number(mixed[0]) : undefined)
            }}><ArrowLeftRight />Karşılaştır</button>}
          </div>
          <div className="cb-explanation" aria-live="polite">
            {revealed ? <><span className="sr-only">Doğru yanıt: {digital && expand(check.options[correct])}</span>
              <strong>{digital ? 'Neden?' : <>{term[2]} · <em lang="la">{term[3]}</em></>}</strong>
              <p>{digital ? expand(check.reason) : term[4]}</p></> : slide.hint && !proof && <>Latince adı: <em lang="la">{term[3]}</em></>}
          </div>
          {proof && stats?.paired && stats.paired.n >= 3 && <small className="cb-status">Ders kartı öncesi {stats.paired.before} / {stats.paired.n}, sonrası {stats.paired.after} / {stats.paired.n} doğru · Eşleşen yanıtlar</small>}
          {room && <small className="cb-status">{warning || (stats ? `${digital ? stats.verified : topic?.right} / ${stats.students} öğrenci yanıtı doğru` : revealed ? 'Sınıf dağılımı en az 3 öğrenci yanıtıyla gösterilir.' : 'Tahtadaki seçimler sınıf sonuçlarını etkilemez.')}</small>}
        </section>
      </div>}
    </div>
    {!join && <footer className="cb-foot">
      <button disabled={!index} aria-label="Önceki soru" aria-keyshortcuts="ArrowLeft" onClick={() => setIndex(index - 1)}><ChevronLeft /><span>Önceki</span></button>
      <nav aria-label="Sunum soruları">{slides.map((s, i) => <button key={i} aria-label={`${i + 1}. soru`} aria-current={index === i ? 'step' : undefined} onClick={() => setIndex(i)}>{i + 1}</button>)}</nav>
      {digital ? <button onClick={close}>Bitir <ArrowRight /></button> : <button aria-label="Sonraki soru" aria-keyshortcuts="ArrowRight" onClick={() => setIndex(index + 1)}><span>Sonraki</span><ChevronRight /></button>}
    </footer>}
  </dialog>
}
