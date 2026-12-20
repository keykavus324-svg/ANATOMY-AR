import { ArrowRight, Bookmark, ChevronDown, ChevronRight, CircleCheck, Focus, GalleryVerticalEnd, HeartPulse, PencilLine, Route, ScanLine, Stethoscope } from 'lucide-react'
import type { Structure, System } from '../lib/atlas'
import { lessonsFor, nextRound, plateUrl, scoreFor, topics, type AcademyData, type Topic } from '../lib/academy'
import { Isolated } from './Dialogs'
import { SaveButton } from './Panels'
import type { Begin } from './StudyQuiz'
import './study-route.css'

export type RouteChoice = { id: string; scope: 'part' | 'system' | 'saved' | 'all' }
type Props = {
  data: AcademyData; systems: System[]; part: Structure; scope: RouteChoice['scope']; change: (choice: RouteChoice) => void
  saved: string[]; save: () => void; notice: string; latin: boolean; setLatin: (value: boolean) => void
  open: (tool: 'atlas' | 'lab' | 'surgery') => void; begin: Begin; study: (topic: Topic) => void
}

export function StudyRoute({ data, systems, part, scope, change, saved, save, notice, latin, setLatin, open, begin, study }: Props) {
  const system = systems.find(s => s.id === part.system_id)!
  const parts = scope === 'system' ? system.structures : scope === 'saved'
    ? systems.flatMap(s => s.structures).filter(p => saved.includes(p.id)) : [part]
  const lessons = scope === 'all' ? data.lessons : [...new Set(parts.flatMap(p => lessonsFor(data.lessons, p)))]
  const pool = topics(lessons), terms = pool.filter(t => t.slot !== -1), cases = pool.filter(t => t.slot === -1)
  const done = scoreFor(data.progress, lessons)
  const { round, fresh, review } = nextRound(pool, data.progress, data.now)
  const scopeName = scope === 'all' ? 'Tüm dersler' : scope === 'saved' ? 'Kaydedilenler' : scope === 'system' ? system.title : part.name
  function filter(value: RouteChoice['scope'], label: string) {
    return <button aria-pressed={scope === value} onClick={() => change({ id: part.id, scope: value })}>{label}</button>
  }
  return <div className="ac-scroll scroll-area">
    <div className="ac-page route-page">
      <header className="ac-between">
        <h1><Route /> Çalışma rotam</h1>
        <div className="ac-segment" role="group" aria-label="Terim dili">
          <button aria-pressed={!latin} onClick={() => setLatin(false)}>Türkçe</button>
          <button aria-pressed={latin} onClick={() => setLatin(true)}>Latince</button>
        </div>
      </header>
      <div className="route-layout">
        <section className="route-model" aria-label="Yapıyı incele">
          <div className="ac-between">
            <div><small>{system.title}</small>
              <label><strong>{part.name}</strong><ChevronDown size={19} />
                <select aria-label="Yapı seç" value={part.id} onChange={e => change({ id: e.target.value, scope: scope === 'system' ? 'system' : 'part' })}>
                  {systems.map(s => <optgroup key={s.id} label={s.title}>{s.structures.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>)}
                </select>
              </label>
              <em lang="la">{part.latin}</em>
            </div>
            <SaveButton saved={saved.includes(part.id)} save={save} />
          </div>
          {notice && <div role="status" className="route-notice">{notice}</div>}
          <Isolated key={part.id} part={part} />
          <div className="route-tools">
            <button onClick={() => open('atlas')}><Focus /> Atlasta gör</button>
            <button onClick={() => open('lab')} aria-haspopup="dialog" title="Kesit Laboratuvarı"><ScanLine /> Kesit</button>
            {part.theatre && <button onClick={() => open('surgery')} aria-haspopup="dialog" title="Cerrahi Simülasyon"><HeartPulse /> Cerrahi</button>}
          </div>
        </section>
        <section className="route-plan" aria-label="Çalışma planı">
          <div className="ac-segment" role="group" aria-label="Çalışma kapsamı">
            {filter('part', 'Bu yapı')}{filter('system', 'Sistem')}{filter('saved', 'Kayıtlılar')}{filter('all', 'Tümü')}
          </div>
          {pool.length ? <>
            <div className="route-tour">
              <div>
                <small>{scopeName}</small>
                <h2>{review || fresh ? 'Akıllı tur' : 'Pekiştirme turu'}</h2>
                <p>{!data.synced ? 'İlerleme bilgilerini bekliyoruz.' : review || fresh
                  ? [review ? `${review} tekrar` : '', fresh ? `${fresh} yeni soru` : ''].filter(Boolean).join(' · ')
                  : 'Tekrar zamanı gelmemiş sorularla pratik yap.'}</p>
                <button className="primary" disabled={!data.synced} onClick={() => begin({ pool: round, mode: 'mixed', latin, guided: true })}>
                  Turu başlat ({round.length}) <ArrowRight />
                </button>
              </div>
              <div className="route-score">
                <div style={{ background: `conic-gradient(#81f2ce ${100 * done / pool.length}%, #ffffff24 0)` }}><b>{data.synced ? `${done} / ${pool.length}` : '—'}</b></div>
                Son yanıtı doğru
              </div>
            </div>
            <div className="route-tools">
              <button onClick={() => begin({ pool: terms, mode: 'card', latin })}><GalleryVerticalEnd /> Kartlar</button>
              <button onClick={() => begin({ pool: terms, mode: 'write', latin })}><PencilLine /> Adını yaz</button>
              <button onClick={() => begin({ pool: cases, mode: 'case', latin })}><Stethoscope /> Vakalar</button>
            </div>
            <p className="route-hint">Turda önce yanlışların ve zamanı gelen tekrarların, ardından yeni sorular yer alır.</p>
            <div className="ac-between route-list-title"><h2>İlgili dersler</h2><span>{lessons.length} ders · {terms.length} terim · {cases.length} vaka</span></div>
            {lessons.map(lesson => {
              const count = scoreFor(data.progress, [lesson]), total = lesson.terms.length + 1
              return <button key={lesson.id} className="ac-result" onClick={() => study({ lesson, slot: -1 })}>
                <img alt="" src={plateUrl(lesson, true)} loading="lazy" />
                <div><strong>{lesson.title}</strong><small>{lesson.unit}</small></div>
                <span>{count} / {total}</span>{count === total ? <CircleCheck size={18} className="text-teal-600" /> : <ChevronRight size={17} />}
              </button>
            })}
          </> : !parts.length ? <div className="route-empty"><Bookmark /><h2>İlk yapını kaydet</h2><p>Yapı adının yanındaki yer imine dokun. Kaydettiğin yapıların dersleriyle kendi turunu oluşturabilirsin.</p>
            <button className="primary" onClick={save}><Bookmark /> Bu yapıyı kaydet</button></div>
            : <div className="route-empty"><Route /><h2>Bu seçimle eşleşen ders yok</h2><p>Çalışma turu için tüm derslerden seçim yapabilirsin.</p>
              <button className="primary" onClick={() => change({ id: part.id, scope: 'all' })}>Tüm dersleri göster <ArrowRight /></button></div>}
        </section>
      </div>
    </div>
  </div>
}
