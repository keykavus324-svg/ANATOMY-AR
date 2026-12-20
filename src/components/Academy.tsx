import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  ArrowRight, BookOpen, BookOpenText, Box, CalendarCheck2, ChartNoAxesCombined, Check, ChevronDown, ChevronLeft,
  ChevronRight, CircleCheck, Clock3, ExternalLink, GalleryVerticalEnd, GraduationCap, ListChecks, ListTree, LoaderCircle,
  PencilLine, RotateCcw, Route, Search, Stethoscope, Target, X,
} from 'lucide-react'
import type { Structure, System } from '../lib/atlas'
import {
  completed, countItems, lessonsFor, plateUrl, refKey, scoreFor, topics,
  type AcademyData, type Lesson, type Progress, type Topic,
} from '../lib/academy'
import { lookup, resultText, stepResult } from '../lib/lookup'
import { Isolated } from './Dialogs'
import { StudyPlate } from './StudyPlate'
import { ReadAloud } from './ReadAloud'
import { Practice, StudyQuiz, type Begin, type SetUp } from './StudyQuiz'
import './academy.css'
import { StudyRoute, type RouteChoice } from './StudyRoute'
import SectionLab from './SectionLab'
import Surgery from './Surgery'

type Page = 'study' | 'practice' | 'cases' | 'route' | 'progress'
export function AcademyLaunch({ data, open, route }: { data: AcademyData; open: () => void; route: () => void }) {
  return <div className="learn-entry">
    <button className="learn-launch" aria-label="Anatomi Akademisi" aria-haspopup="dialog" onClick={open}>
      <strong>Anatomi Akademisi <ChevronRight size={15} /></strong>
      <span>{data.lessons.length ? `${data.lessons.length} ders · ${countItems(data.lessons)} terim` : 'Dersler ve klinik vakalar'}</span>
      <img src="/academy/book.webp" alt="" />
    </button>
    <button className="learn-route" aria-haspopup="dialog" aria-label="Çalışma rotam" onClick={route}>
      <Route /><span>Çalışma rotam</span><b>Rotam</b><ArrowRight />
    </button>
  </div>
}

export function StudyHits({ hits, show, query }: { hits: Topic[]; show: (t: Topic) => void; query: string }) {
  const { mark, context } = resultText(query)
  return <>{hits.map(t => {
    const l = t.lesson, hit = l.terms[t.slot]
    const title = hit?.[2] ?? l.title, group = hit ? l.title : l.unit
    return <button className="ac-hit" key={refKey(l, t.slot)} onClick={() => show(t)}>
      <img loading="lazy" src={plateUrl(l, true)} alt="" />
      <span>
        <b>{mark(title)}</b>{hit && <em lang="la">{mark(hit[3])}</em>}
        <small>{mark(group)}</small>
        {context(`${title} ${hit?.[3] ?? ''} ${group}`, hit?.[4] ?? l.overview, hit ? '' : l.clinical[0])}
      </span>
      <ChevronRight size={15} />
    </button>
  })}</>
}

function Curriculum({ data, lesson, show, dismiss }: { data: AcademyData; lesson: Lesson; show: (t: Topic) => void; dismiss: () => void }) {
  const [q, setQ] = useState('')
  const [opened, setOpened] = useState(lesson.unit)
  const current = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const { study: hits, suggested } = lookup(q, { lessons: data.lessons })
  const search = !!q.trim()
  useLayoutEffect(() => {
    if (!current.current || !panel.current || search) return
    const pos = current.current.getBoundingClientRect(), list = panel.current.getBoundingClientRect()
    if (pos.bottom > list.bottom - 4 || pos.top < list.top + 40) panel.current.scrollTop += pos.top - list.top - list.height * 0.42
  }, [lesson.id, search, opened])
  function go(t: Topic) {
    setOpened(t.lesson.unit); setQ(''); show(t)
  }
  return <aside className="ac-curriculum" onKeyDown={e => stepResult(e)}>
    <div className="ac-between"><h2>Ders programı</h2><button aria-label="Ders listesini kapat" className="icon-btn ac-mobile" onClick={dismiss}><X /></button></div>
    <p>{data.units.length} bölüm · {data.lessons.length} ders · {countItems(data.lessons)} terim</p>
    <div className="search-field"><Search size={17} /><input value={q} spellCheck={false} enterKeyHint="search" onChange={e => setQ(e.target.value)} placeholder="Ders veya terim ara" aria-label="Ders veya terim ara" onKeyDown={e => { if (!e.nativeEvent.isComposing && e.key === 'Enter' && hits[0]) go(hits[0]) }} />
      {q && <button aria-label="Ders aramasını temizle" onClick={() => setQ('')}><X size={16} /></button>}
    </div>
    <div className="ac-tree scroll-area" ref={panel} key={q}>
      {search ? <><div className="ac-hit-label" role="status">{suggested ? `Yakın eşleşmeler · ${hits.length}` : hits.length ? hits.length + ' sonuç' : 'Sonuç yok. Türkçe veya Latince adla aramayı dene.'}</div><StudyHits hits={hits} show={go} query={suggested ? '' : q} /></> : data.units.map((u, n) => {
        const list = data.lessons.filter(l => l.unit === u)
        return <div className="ac-branch" key={u}>
          <button className={'ac-unit' + (lesson.unit === u ? ' chosen' : '')} aria-expanded={opened === u} onClick={() => setOpened(opened === u ? '' : u)}>
            <span>{String(n + 1).padStart(2, '0')}</span><b>{u}</b><small>{list.length}</small><ChevronDown size={15} />
          </button>
          {u === opened && <div className="ac-lessons">{list.map(l => {
            const active = lesson.id === l.id
            return <button key={l.id} ref={active ? current : null} aria-current={active ? 'page' : undefined}
              onClick={() => go({ lesson: l, slot: -1 })}>
              <img loading="lazy" src={plateUrl(l, true)} alt="" /><span>{l.title}</span>
              {scoreFor(data.progress, [l]) === l.terms.length + 1 ? <CircleCheck size={15} /> : active && <ChevronRight size={15} />}
            </button>
          })}</div>}
        </div>
      })}
    </div>
  </aside>
}

function Reading({ lesson: l, part, initial, latin, changeLatin, progress, begin }: {
  lesson: Lesson; part?: Structure; initial: number; latin: boolean; changeLatin: (v: boolean) => void; progress: Progress; begin: Begin
}) {
  const [selected, setSelected] = useState(initial < 0 ? 0 : initial)
  const [numbers, setNumbers] = useState(false), [three, setThree] = useState(false)
  const [focus, setFocus] = useState(initial >= 0)
  const notes = useRef<HTMLDivElement>(null), summary = useRef<HTMLDivElement>(null)
  const term = l.terms[selected]
  function choose(i: number) { setSelected(i); setFocus(true) }
  useLayoutEffect(() => {
    const node = notes.current, card = summary.current
    if (!node || !card) return
    if (focus) node.scrollTo(0, card.offsetTop - 10)
    else node.scrollTop = 0
  }, [focus, selected])
  return <div className="ac-reader">
    <section className="ac-illustration">
      <div className="ac-picture-title"><span>{three ? '3D Atlas' : l.caption}</span>
        {part && <button aria-pressed={three} onClick={() => setThree(!three)} title="İlgili 3D model">
          {three ? <><BookOpen size={16} /> Şekle dön</> : <><Box size={16} /> {part.name}</>}
        </button>}
      </div>
      {part && three ? <Isolated part={part} /> : <StudyPlate inspect lesson={l} mode={numbers ? 'numbers' : 'names'}
        selected={selected} pick={choose} latin={latin} tools={<div className="ac-segment">
          <button aria-label="Türkçe adlar" aria-pressed={!latin && !numbers} onClick={() => { changeLatin(false); setNumbers(false) }}>TR</button>
          <button aria-label="Latince adlar" aria-pressed={latin && !numbers} onClick={() => { changeLatin(true); setNumbers(false) }}>LAT</button>
          <button aria-label="Numaraları göster" aria-pressed={numbers} onClick={() => setNumbers(true)}>123</button>
        </div>} />}
    </section>
    <aside className="ac-notes">
      <div className="ac-note-scroll scroll-area" ref={notes}>
        {!focus && <section className="ac-overview">
          <div className="ac-between"><h2><BookOpenText /> Konu özeti</h2>
            <ReadAloud label="Konu özetini dinle" text={l.overview} />
          </div>
          {l.overview.split('\n').map(p => <p key={p}>{p}</p>)}
          <div className="ac-topic-tools">
            <button className="ac-clinic" onClick={() => begin({ pool: [{ lesson: l, slot: -1 }], mode: 'case', latin })}>
              <Stethoscope /> Klinik vakayı çöz
            </button>
            <button className="ac-clinic" onClick={() => begin({ pool: topics([l], false), mode: 'find', latin })}>
              <Target /> Şekilde bul
            </button>
          </div>
        </section>}
        <div className="ac-term-card" ref={summary}>
          <div className="ac-between"><span>Yapı {selected + 1} / {l.terms.length}</span><div className="flex">
            <ReadAloud label="Terimi dinle" text={`${term[2]}\n${term[4]}`} />
            <button className="icon-btn" aria-label="Önceki terim" onClick={() => choose((selected + l.terms.length - 1) % l.terms.length)}><ChevronLeft /></button>
            <button className="icon-btn" aria-label="Sonraki terim" onClick={() => choose((selected + 1) % l.terms.length)}><ChevronRight /></button>
          </div></div>
          <div aria-live="polite"><h3>{term[2]}</h3><em lang="la">{term[3]}</em><p>{term[4]}</p></div>
        </div>
        {focus && <div className="ac-note-links">
          <button className="ac-link" onClick={() => setFocus(false)}><BookOpen /> Konu özeti</button>
          <button className="ac-link" onClick={() => begin({ pool: [{ lesson: l, slot: -1 }], mode: 'case', latin })}><Stethoscope /> Klinik vaka</button>
        </div>}
        <h3 className="ac-list-title">Şekildeki yapılar <span>{l.terms.length}</span></h3>
        {l.terms.map((t, i) => <button key={i} className="ac-term-link" aria-pressed={selected === i} onClick={() => choose(i)}>
          <span>{i + 1}</span><div>{t[2]}<em lang="la">{t[3]}</em></div>
          {completed(progress, { lesson: l, slot: i }) ? <CircleCheck size={15} className="text-teal-600" /> : <ChevronRight size={14} />}
        </button>)}
        <footer className="ac-credit">Şekil: OpenStax, <a href={l.source} target="_blank" rel="noreferrer">Anatomy & Physiology <ExternalLink size={11} /></a>, 2013 · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>. Seçili çizim kırpıldı ve yeniden etiketlendi. Şemalar ölçekli değildir. Eğitim içindir; klinik karar aracı değildir.</footer>
      </div>
      <div className="ac-note-actions">
        <button className="ac-secondary" onClick={() => begin({ pool: topics([l], false), mode: 'card', latin })}><GalleryVerticalEnd /> Kartlar</button>
        <button className="ac-secondary" onClick={() => begin({ pool: topics([l], false), mode: 'write', latin })}><PencilLine /> Adını yaz</button>
        <button className="primary" onClick={() => begin({ pool: topics([l]), mode: 'mixed', latin })}><GraduationCap /> Ders testi</button>
      </div>
    </aside>
  </div>
}

function ProgressView({ data, show, begin, latin }: { data: AcademyData; show: (t: Topic) => void; begin: Begin; latin: boolean }) {
  const entries = topics(data.lessons), grades = Array.from(data.progress.values())
  const ok = entries.filter(t => completed(data.progress, t)).length
  const missed = data.due.filter(t => !completed(data.progress, t))
  const last = grades.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0]
  const recent = data.lessons.find(l => l.id === last?.lesson_id)
  const dueLater = grades.filter(g => new Date(g.due_at).getTime() > data.now).sort((a,b) => a.due_at.localeCompare(b.due_at))[0]
  return <div className="ac-scroll scroll-area"><div className="ac-page">
    <div className="ac-super"><ChartNoAxesCombined /> Kişisel takip</div><h1>İlerlemem</h1>
    {recent && <button className="ac-link mt-2" onClick={() => show({ lesson: recent, slot: last.slot })}>Son çalıştığın ders: {recent.title} <ChevronRight /></button>}
    <div className="ac-metrics">
      <div><CircleCheck /><b>{ok} <small>/ {entries.length}</small></b><span>Son yanıtı doğru</span></div>
      <div><ListChecks /><b>{grades.reduce((sum, g) => sum + g.attempts, 0)}</b><span>Yanıt sayısı</span></div>
      <div><RotateCcw /><b>{missed.length}</b><span>Hatalı veya zor</span></div>
      <div><CalendarCheck2 /><b>{data.due.length}</b><span>Bugün tekrarla</span></div>
    </div>
    <section className="ac-review">
      <div><h2><Clock3 /> Aralıklı tekrar</h2><p>Yanlışlar hemen, doğrular sırasıyla 1, 3, 7, 14 ve 30 gün sonra tekrara girer. Erken çözümler süreyi uzatmaz.</p>
        {!data.due.length && dueLater && <small>Sıradaki tekrar: {new Date(dueLater.due_at).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</small>}
      </div>
      <div>
        {data.due.length ? <button className="primary" onClick={() => begin({ pool: data.due, mode: 'mixed', latin, limit: 20 })}>Tekrarı başlat ({Math.min(20, data.due.length)}) <ArrowRight /></button>
          : <button className="primary" onClick={() => begin({ pool: entries, mode: 'mixed', latin, limit: 10 })}>Karma test çöz <ArrowRight /></button>}
        {!!missed.length && <button className="ac-link" onClick={() => begin({ pool: missed, mode: 'mixed', latin })}>Yalnızca yanlışları çalış</button>}
      </div>
    </section>
    <h2>Bölümlere göre</h2>
    <p className="ac-sub">Her terim ve her vaka bir kez sayılır. Çalışmaya devam etmek için bir bölüm seç.</p>
    <div className="ac-tracks">{data.units.map(u => {
      const list = data.lessons.filter(l => l.unit === u)
      const unitItems = topics(list), done = scoreFor(data.progress, list)
      const next = unitItems.find(t => !completed(data.progress, t)) ?? unitItems[0]
      return <button key={u} onClick={() => show(next)}><b>{u}</b><progress value={done} max={unitItems.length} /><span>{done} / {unitItems.length}</span><ChevronRight size={16} /></button>
    })}</div>
    {!!data.due.length && <><h2>Tekrar listesi</h2><div className="ac-tracks">{data.due.map(t => <button key={refKey(t.lesson,t.slot)} onClick={() => show(t)}>
      <b>{t.lesson.terms[t.slot]?.[2] || 'Klinik vaka'}</b><span>{t.lesson.title}</span><ChevronRight size={16} />
    </button>)}</div></>}
    <p className="ac-sub mt-6">Çalışma kayıtları bu tarayıcının anonim anahtarına bağlıdır. Başarı sayıları öz değerlendirme içindir.</p>
  </div></div>
}

export default function Academy({ data, entry, active, systems, parts, saved, save, notice, inspect, initialLatin, close }: {
  data: AcademyData; entry: Topic | 'route' | null; active: Structure; parts: Structure[]; initialLatin: boolean; close: () => void
  systems: System[]; saved: string[]; save: (id: string) => void; notice: string; inspect: (part: Structure) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [page, setPage] = useState<Page>(entry === 'route' ? 'route' : 'study')
  const [reading, setReading] = useState(entry === 'route' ? null : entry)
  const [choice, setChoice] = useState<RouteChoice>(() => ({
    id: reading?.lesson.related?.some(r => r.structure_id === active.id) ? active.id : reading?.lesson.structure_id || active.id,
    scope: 'part',
  }))
  const [tool, setTool] = useState<'surgery' | 'lab' | null>(null)
  const target = parts.find(p => p.id === choice.id) ?? active
  const [serial, setSerial] = useState(0)
  const [session, setSession] = useState<SetUp | null>(null)
  const [mobile, setMobile] = useState(false)
  const [latin, setLatin] = useState(initialLatin)
  const lessons = data.lessons
  const current = reading?.lesson ?? lessonsFor(lessons, target)[0] ?? lessons[0]
  const index = lessons.indexOf(current)
  const part = current?.related?.some(r => r.structure_id === target.id) ? target : parts.find(p => p.id === current?.structure_id)
  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  useEffect(() => {
    if (tool || (!mobile && !session && page === 'study')) return
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape' || document.querySelector('.ac-expanded')) return
      e.preventDefault(); e.stopImmediatePropagation()
      if (mobile) setMobile(false)
      else if (session) setSession(null)
      else setPage('study')
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [mobile, session, page, tool])
  function go(p: Page) { setMobile(false); setSession(null); setPage(p) }
  function changeRoute(next: RouteChoice) {
    if (next.id !== choice.id) setReading(null)
    setChoice(next)
  }
  function show(topic: Topic) {
    if (page !== 'route' && topic.lesson.structure_id) setChoice({ id: topic.lesson.structure_id, scope: 'part' })
    go('study'); setReading(topic); setSerial(v => v + 1)
  }
  function tab(p: Page, label: string, Icon: typeof BookOpen) {
    return <button onClick={() => go(p)} aria-current={!session && page === p ? 'page' : undefined}><Icon />{label}
      {p === 'progress' && !!data.due.length && <small>{data.due.length}</small>}
    </button>
  }
  return <><dialog className="academy" role="dialog" aria-label="Anatomi Akademisi" ref={dialog} onCancel={close}>
    <header className="ac-head">
      <button className="ac-brand" onClick={() => go('study')}><span><BookOpenText /></span>Anatomi Akademisi</button>
      <nav aria-label="Akademi araçları">
        {tab('study', 'Dersler', BookOpen)}{tab('practice', 'Soru bankası', ListChecks)}{tab('cases', 'Klinik vakalar', Stethoscope)}{tab('route', 'Rotam', Route)}{tab('progress', 'İlerlemem', ChartNoAxesCombined)}
      </nav>
      <div className="ac-head-end">
        {data.saving && !data.savingError && <LoaderCircle aria-label="Kaydediliyor" size={16} className="animate-spin" />}
        <button className="ac-back" onClick={close} aria-label="Akademiyi kapat"><span>3D Atlas</span><X /></button>
      </div>
    </header>
    {data.savingError && <div className="ac-warning" role="alert">İlerleme eşitlenemedi. <button onClick={() => void data.sync()}>Yeniden dene</button></div>}
    {!current || data.failed ? <div className="ac-loading" role="status">{data.failed ? <>Dersler yüklenemedi. <button onClick={() => void data.load()}>Tekrar dene</button></> : <><LoaderCircle className="animate-spin" /> Dersler hazırlanıyor…</>}</div>
      : session ? <StudyQuiz setup={session} lessons={lessons} back={() => setSession(null)} study={show} grade={data.grade} />
      : page === 'route' ? <StudyRoute data={data} systems={systems} part={target} scope={choice.scope} change={changeRoute}
        saved={saved} save={() => save(target.id)} notice={notice} latin={latin} setLatin={setLatin} begin={setSession}
        study={show} open={view => view === 'atlas' ? inspect(target) : setTool(view)} />
      : page === 'study' ? <div className={'ac-layout' + (mobile ? ' show-tree' : '')}>
        {mobile && <button className="ac-shade" aria-label="Listeyi gizle" onClick={() => setMobile(false)} />}
        <Curriculum key={current.unit} data={data} lesson={current} show={show} dismiss={() => setMobile(false)} />
        <main className="ac-lesson" key={serial}>
          <div className="ac-chapter">
            <div>
              <button className="ac-mobile ac-list-btn" aria-label="Ders listesini aç" onClick={() => setMobile(true)}><ListTree />{lessons.length} ders<ChevronDown /></button>
              <span>{current.unit} <i /> Ders {index + 1} / {lessons.length}</span>
              <h1>{current.title}</h1>
            </div>
            <div className="ac-arrows">
              {scoreFor(data.progress, [current]) === current.terms.length + 1 && <span><Check size={16} /> Tamamlandı</span>}
              <button className="icon-btn" title={lessons[index - 1]?.title} disabled={!index} aria-label="Önceki ders" onClick={() => show({ lesson: lessons[index - 1], slot: -1 })}><ChevronLeft /></button>
              <button className="icon-btn" title={lessons[index + 1]?.title} disabled={index + 1 === lessons.length} aria-label="Sonraki ders" onClick={() => show({ lesson: lessons[index + 1], slot: -1 })}><ChevronRight /></button>
            </div>
          </div>
          <Reading lesson={current} initial={reading?.slot ?? -1} part={part} latin={latin} changeLatin={setLatin} progress={data.progress} begin={setSession} />
        </main>
      </div>
      : page === 'progress' ? !data.synced && !data.savingError ? <div className="ac-loading"><LoaderCircle className="animate-spin" /> İlerleme okunuyor…</div> : <ProgressView data={data} begin={setSession} show={show} latin={latin} />
      : <Practice key={page} data={data} begin={setSession} initialLatin={latin} active={current} clinical={page === 'cases'} />}
  </dialog>
    {tool === 'lab' && <SectionLab part={target} systems={systems} isolated close={() => setTool(null)} />}
    {tool === 'surgery' && <Surgery parts={parts} selected={target.id} lessons={lessons} initialLatin={latin} close={() => setTool(null)} />}
  </>
}
