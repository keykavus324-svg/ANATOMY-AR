import { useRef, useState, type ReactNode, type RefObject } from 'react'
import {
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BookmarkX,
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Columns2,
  Eye,
  EyeOff,
  Info,
  Layers,
  MapPin,
  Play,
  RotateCcw,
  Search,
  SearchX,
  ShieldCheck,
  Tags,
  Weight,
  X,
  Blend,
} from 'lucide-react'
import { normalize, type Structure, type System, type Prefs } from '../lib/atlas'
import type { Lesson, Topic } from '../lib/academy'
import { lookup, resultText, stepResult } from '../lib/lookup'
import { StudyHits } from './Academy'
import { StructureAudio } from './ReadAloud'

interface SideProps {
  systems: System[]
  lessons: Lesson[]
  study: (t: Topic) => void
  compare?: (first: Structure, second: Structure) => void
  active: Structure
  prefs: Prefs
  visible: string[]
  opened: boolean
  dismiss: () => void
  select: (p: Structure) => void
  chooseSystem: (s: System) => void
  toggleSystem: (s: System) => void
  showAll: () => void
  update: (p: Partial<Prefs>) => void
  savedTab: boolean
  tab: (saved: boolean) => void
  bookmarks: string[]
  toggleBookmark: (id: string) => void
  search: string
  setSearch: (s: string) => void
  searchRef: RefObject<HTMLInputElement | null>
  guide: () => void
  toggleTSM: () => void
}
export function Sidebar(p: SideProps) {
  const { prefs, systems, active, searchRef } = p
  // A second search shouldn't replace the original results or move the atlas.
  const [pick, setPick] = useState<{ first?: Structure; search: string } | null>(null)
  const first = pick?.first
  const canPair = !!p.compare && (p.savedTab ? p.bookmarks.length > 1 : !!p.search.trim())
  // The parent can clear the search, or the inspector can remove a saved item.
  if (pick && (!canPair || (p.savedTab && first && !p.bookmarks.includes(first.id)))) setPick(null)
  const search = pick?.search ?? p.search
  const setSearch = (search: string) => pick ? setPick({ ...pick, search }) : p.setSearch(search)
  const [draft, setRange] = useState<number | null>(null)
  const range = draft ?? prefs.opacity
  const timer = useRef(0)
  const query = normalize(search)
  const [source, setSource] = useState<'all' | 'atlas' | 'academy'>('all')
  const listing = !p.savedTab && systems.find(s => normalize(s.title) === query)
  const parts = systems.flatMap((s) => s.structures)
  const pool = listing ? listing.structures : p.savedTab ? p.bookmarks.map(id => parts.find(t => t.id === id)!).filter(Boolean) : query || pick ? parts : []
  const results = lookup(listing ? '' : query, {
    parts: first ? pool.filter(item => item.id !== first.id) : pool,
    lessons: p.savedTab || listing || pick ? [] : p.lessons, systems,
  })
  const both = !!results.structures.length && !!results.study.length
  const shown = both && source === 'academy' ? [] : results.structures
  const studyHits = both && source === 'atlas' ? [] : results.study
  const highlight = results.suggested || listing ? '' : query
  const { mark, context } = resultText(highlight)
  function startPair() {
    if (shown.length === 2) return p.compare?.(shown[0], shown[1])
    setPick(shown.length === 1 ? { first: shown[0], search: '' } : { search })
    if (matchMedia('(pointer: fine)').matches) searchRef.current?.select()
  }
  function choose(item: Structure) {
    if (!pick) return p.select(item)
    if (pick.first) {
      p.compare?.(pick.first, item)
      setPick(null)
    } else {
      setPick({ first: item, search: shown.length === 1 ? '' : search })
      if (matchMedia('(pointer: fine)').matches) searchRef.current?.select()
    }
  }
  function cancelPair() {
    setPick(null)
    requestAnimationFrame(() => searchRef.current?.closest('aside')?.querySelector<HTMLButtonElement>('.list-compare')?.focus())
  }
  function adjustOpacity(v: number) {
    setRange(v)
    const model = document.querySelector<HTMLElement>('.model-wrap')
    model?.style.setProperty(
      '--preview-opacity',
      String((v / 100) * (model.closest('.camera-on') ? 0.84 : 1)),
    )
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      p.update({ opacity: v })
      setRange(null)
      model?.style.removeProperty('--preview-opacity')
    }, 230)
  }
  return (
    <aside className={'sidebar' + (p.opened ? ' opened' : '')} aria-label="Atlas yan paneli" onKeyDown={e => {
      if (pick && e.key === 'Escape') { e.stopPropagation(); cancelPair() }
      else stepResult(e)
    }}>
      <div className="mobile-nav">
        <button className={!p.savedTab ? 'teal' : ''} onClick={() => { setPick(null); p.tab(false) }}>
          <Box size={19} />
          Atlas
        </button>
        <button className={p.savedTab ? 'teal' : ''} onClick={() => { setPick(null); p.tab(true) }}>
          <Bookmark size={17} />
          Kaydedilenler
        </button>
        <button onClick={p.dismiss} className="icon-btn ml-auto" aria-label="Menüyü kapat">
          <X />
        </button>
      </div>
      <div className="search-field">
        <Search size={18} />
        <input
          ref={searchRef}
          aria-label="Anatomik yapı ara"
          aria-keyshortcuts="/"
          enterKeyHint="search"
          spellCheck={false}
          placeholder={p.savedTab ? 'Kayıtlarında ara...' : pick ? 'Yapı ara...' : 'Anatomide ara...'}
          value={search}
          onChange={(e) => {
            if (!query && !pick) setSource('all')
            setSearch(e.target.value)
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Enter' && shown[0] && (query || pick)) {
              e.currentTarget.blur()
              choose(shown[0])
            } else if (e.key === 'Enter' && studyHits.length) {
              e.currentTarget.blur()
              p.study(studyHits[0])
            }
          }}
          autoComplete="off"
        />
        {search ? (
          <button
            onClick={() => {
              setSearch('')
              searchRef.current?.focus()
            }}
            aria-label="Aramayı temizle"
          >
            <X size={17} />
          </button>
        ) : (
          <kbd>/</kbd>
        )}
      </div>
      <div className="list-heading" aria-live="polite" aria-atomic="true">
        <h2>{pick ? (pick.first ? 'İkinci yapıyı seç' : 'İlk yapıyı seç') : listing ? listing.title : results.suggested ? 'Yakın eşleşmeler' : query ? 'Arama sonuçları' : p.savedTab ? 'Kaydedilenler' : 'Sistemler'}</h2>
        {pick ? <button className="text-link cancel-pair" onClick={cancelPair}>Vazgeç</button> : query || p.savedTab ? (
          <span className="count">{shown.length + studyHits.length}</span>
        ) : (
          <button className="show-all" title="Tüm sistemleri göster" onClick={p.showAll}>
            {p.visible.length === systems.length ? <Layers size={15} /> : <RotateCcw size={15} />} Tümü
          </button>
        )}
      </div>
      {pick?.first && <button className="pinned-result" title={pick.first.name + ' · Seçimi kaldır'}
        aria-label={pick.first.name + ' seçimini kaldır'} onClick={() => setPick({ search })}>
        <img src={pick.first.art || `/parts/${pick.first.id}.webp`} alt="" />
        <span>{pick.first.name}</span><X size={16} />
      </button>}
      {both && <div className="result-sources" role="group" aria-label="Arama kapsamı">
        <button aria-pressed={source === 'all'} onClick={() => setSource('all')}>Tümü</button>
        <button aria-pressed={source === 'atlas'} onClick={() => setSource('atlas')}>Atlas <span>{results.structures.length}</span></button>
        <button aria-pressed={source === 'academy'} onClick={() => setSource('academy')}>Akademi <span>{results.study.length}</span></button>
      </div>}
      <div className="panel-list scroll-area" key={pick ? `pick-${pick.first?.id}-${query}` : query ? 'search-' + query + source : 'systems'}>
        {query || p.savedTab || pick ? (
          <div className="results-list">
            {canPair && !pick && shown.length > 0 && (
              <button className="list-compare" onClick={startPair} aria-haspopup={shown.length === 2 ? 'dialog' : undefined}>
                <Columns2 size={16} /> İki yapıyı karşılaştır <ChevronRight size={15} />
              </button>
            )}
            {pick && results.suggested && <div className="ac-hit-label" role="status">Yakın eşleşmeler</div>}
            {shown.map((item) => (
              <div className={'result' + (!pick && item.id === active.id ? ' picked' : '')} key={item.id}>
                <button className="result-main" onClick={() => choose(item)}>
                  <img loading="lazy" src={item.art || '/parts/' + item.id + '.webp'} alt="" />
                  <span>
                    {mark(item.name)}
                    <small lang="la">{mark(item.latin)}</small>
                    {context(`${item.name} ${item.latin}`, item.location, item.value, systems.find(s => s.id === item.system_id)?.title ?? '')}
                  </span>
                  {pick && <ChevronRight size={16} className="ml-auto text-teal-700" />}
                </button>
                {pick ? null : p.savedTab ? (
                  <button
                    className="icon-btn"
                    title="Kaydı kaldır"
                    aria-label={item.name + ' kaydını kaldır'}
                    onClick={() => p.toggleBookmark(item.id)}
                  >
                    <BookmarkX size={17} />
                  </button>
                ) : (
                  <SaveButton name={item.name} saved={p.bookmarks.includes(item.id)} save={() => p.toggleBookmark(item.id)} />
                )}
              </div>
            ))}
            {!!studyHits.length && <>
              {(!both || source === 'all') && <div className="ac-hit-label">Akademi · {studyHits.length} sonuç</div>}
              <StudyHits hits={studyHits} show={p.study} query={highlight} />
            </>}
            {!shown.length && !studyHits.length && (
              <div className="empty-list">
                {query ? <SearchX /> : <Bookmark />}
                <h3>{query ? 'Sonuç bulunamadı' : 'Henüz kayıt yok'}</h3>
                <p>
                  {query
                    ? 'Türkçe veya Latince başka bir ad deneyin.'
                    : 'Tekrar incelemek istediğiniz yapıları yer imi simgesiyle kaydedin.'}
                </p>
                <button className="text-link" onClick={() => { setSearch(''); if (!pick) p.tab(false) }}>
                  {pick ? 'Tümünü göster' : 'Sistemlere dön'} <ArrowRight size={15} />
                </button>
              </div>
            )}
          </div>
        ) : (
          systems.map((s) => {
            const enabled = p.visible.includes(s.id)
            return (
              <div key={s.id} className={'system-row' + (active.system_id === s.id ? ' picked' : '')}>
                <button
                  className="system-choose"
                  onClick={() => p.chooseSystem(s)}
                  title={
                    p.visible.length === 1 && enabled ? 'Tüm sistemlere dön' : s.title + ' katmanını incele'
                  }
                  aria-pressed={active.system_id === s.id}
                >
                  <img src={s.icon} alt="" draggable={false} />
                  <span>{s.title}</span>
                </button>
                <button className="system-total" title={s.structures.length + ' yapıyı listele'}
                  aria-label={s.title + ' · ' + s.structures.length + ' yapıyı listele'}
                  onClick={() => { setSearch(s.title); requestAnimationFrame(() => searchRef.current?.select()) }}>
                  {s.structures.length}
                </button>
                <button
                  className="icon-btn eye"
                  onClick={() => p.toggleSystem(s)}
                  aria-label={s.title + (enabled ? ' gizle' : ' göster')}
                  aria-pressed={enabled}
                  title={enabled ? 'Katmanı gizle' : 'Katmanı göster'}
                >
                  {enabled ? <Eye /> : <EyeOff />}
                </button>
              </div>
            )
          })
        )}
      </div>
      <div className="display-prefs">
        <div className="pref-row">
          <label htmlFor="opacity">
            <Blend />
            Opaklık
          </label>
          <output htmlFor="opacity">%{range}</output>
        </div>
        <input
          id="opacity"
          type="range"
          className="opacity-input"
          min="5"
          max="100"
          value={range}
          style={{
            background: `linear-gradient(to right, var(--teal) ${(range - 5) / 0.95}%,#e6ebed ${(range - 5) / 0.95}%)`,
          }}
          onChange={(e) => adjustOpacity(+e.target.value)}
        />
        <div className="pref-row">
          <button onClick={() => p.update({ labels: !prefs.labels })}>
            <Tags />
            Etiketler
          </button>
          <div className="label-language" role="group" aria-label="Etiket dili">
            <button
              title="Türkçe etiketler (D)"
              aria-label="Türkçe etiketler"
              aria-pressed={prefs.labelLang === 'tr'}
              onClick={() => p.update({ labelLang: 'tr', labels: true })}
            >
              TR
            </button>
            <button
              title="Latince etiketler (D)"
              aria-label="Latince etiketler"
              aria-pressed={prefs.labelLang === 'la'}
              onClick={() => p.update({ labelLang: 'la', labels: true })}
            >
              LAT
            </button>
          </div>
          <button
            role="switch"
            aria-label="Etiketleri göster"
            aria-checked={prefs.labels}
            className="toggle"
            onClick={() => p.update({ labels: !prefs.labels })}
          >
            <span />
          </button>
        </div>
        <div className="mobile-support">
          <button onClick={p.toggleTSM} className={prefs.tsm ? 'teal' : ''}>
            <ShieldCheck />
            TSM {prefs.tsm ? 'açık' : 'kapalı'}
          </button>
          <button onClick={p.guide}>
            <CircleHelp />
            Yardım
          </button>
        </div>
      </div>
    </aside>
  )
}

export function SaveButton({ saved, save, name }: { saved: boolean; save: () => void; name?: string }) {
  const action = saved ? 'Kaydedilenlerden kaldır' : 'Kaydet'
  return (
    <button
      className={'icon-btn save-btn' + (saved ? ' saved' : '')}
      aria-label={name ? name + (saved ? ' kaydını kaldır' : ' yapısını kaydet') : action}
      title={action}
      aria-pressed={saved}
      onClick={save}
    >
      {saved ? <BookmarkCheck /> : <Bookmark />}
    </button>
  )
}
export function CompareButton({ open, compact = false }: { open: () => void; compact?: boolean }) {
  return <button className={compact ? 'icon-btn pair-icon' : 'pair-launch'} title="Yapıları karşılaştır"
    aria-label="Karşılaştır" aria-haspopup="dialog" onClick={open}>
    <Columns2 size={17} />{!compact && 'Karşılaştır'}
  </button>
}
export function Facts({ part }: { part: Structure }) {
  return (
    <dl className="facts">
      <div>
        <dt>
          <MapPin />
          Konum
        </dt>
        <dd>{part.location}</dd>
      </div>
      <div>
        <dt>
          {part.fact === 'Ağırlık' ? <Weight /> : <Info />}
          {part.fact}
        </dt>
        <dd>{part.value}</dd>
      </div>
    </dl>
  )
}
export function Badge({ system }: { system: System }) {
  return (
    <span className="category-badge">
      <i />
      {system.title}
    </span>
  )
}

export function DepthSelect({ part, layers, choose }: {
  part: Structure; layers: Structure[]; choose: (part: Structure) => void
}) {
  const index = layers.indexOf(part)
  if (layers.length < 2 || index < 0) return null
  return <div className="depth-select" role="group" aria-label="Bu noktadaki yapılar">
    <button type="button" aria-label="Bir önceki katman" onClick={() => choose(layers[(index + layers.length - 1) % layers.length])}>
      <ChevronLeft size={17} />
    </button>
    <label><Layers size={15} /> Bu noktada <strong>{index + 1} / {layers.length}</strong><ChevronDown size={15} />
      <select aria-label="Bu noktadaki yapıyı seç" value={part.id} onChange={e => choose(layers[e.currentTarget.selectedIndex])}>
        {layers.map((item, i) => <option key={item.id} value={item.id}>{i + 1}. {item.name} · {item.latin}</option>)}
      </select>
    </label>
    <button type="button" aria-label="Bir sonraki katman" onClick={() => choose(layers[(index + 1) % layers.length])}>
      <ChevronRight size={17} />
    </button>
  </div>
}

export function PulseButton({ open }: { open: () => void }) {
  return <button className="pulse-launch" aria-label="Kalbi canlandır" aria-haspopup="dialog"
    title="Kalp Laboratuvarı · Kan akışı ve elektriksel ileti" onClick={open}>
    <Play /><span>Canlandır</span>
  </button>
}

export function Inspector({
  part,
  side,
  exploring,
  layers,
  choose,
  system,
  tsm,
  saved,
  save,
  close,
  details,
  studyActions,
  compare,
  animateHeart,
}: {
  part: Structure
  side?: 'Sağ' | 'Sol'
  exploring: boolean
  layers: Structure[]
  choose: (part: Structure) => void
  system: System
  tsm: boolean
  saved: boolean
  save: () => void
  close: () => void
  details: () => void
  studyActions?: ReactNode
  compare?: () => void
  animateHeart?: () => void
}) {
  return (
    <article className={'inspector scroll-area' + (exploring ? ' exploring' : '')} aria-label="Yapı bilgileri" aria-live="polite">
      <div className="card-top">
        <Badge system={system} />
        <StructureAudio part={part} simple={tsm} />
        <button aria-label="Bilgileri kapat" title="Kapat" className="icon-btn" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <div className="card-inner" key={part.id}>
        <button
          className="card-art"
          type="button"
          aria-label={part.name + ' modelini incele'}
          onClick={details}
        >
          {animateHeart && <svg className="pulse-trace" viewBox="0 0 292 80" fill="none" aria-hidden="true">
            <path d="M0 43H17Q22 33 27 43H37L42 52L49 11L56 65L61 43H75Q84 23 93 43H201Q207 34 213 43H224L229 52L236 11L243 65L248 43H259Q268 23 277 43H292" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>}
          <img src={part.art || '/parts/' + part.id + '.webp'} alt={part.name} draggable={false}
            onError={e => { e.currentTarget.hidden = true; e.currentTarget.parentElement?.classList.add('sa-image-missing') }} />
        </button>
        <div className="name-line">
          <button className="text-left" onClick={details}>
            <h1>{part.name}</h1>
            <em lang="la">{side && <b lang="tr" className="part-side">{side}</b>}{part.latin}</em>
          </button>
          <StructureAudio part={part} simple={tsm} />
          {animateHeart && <PulseButton open={animateHeart} />}
          {compare && <CompareButton compact open={compare} />}
          <SaveButton saved={saved} save={save} />
          <button aria-label="Detayları aç" className="mobile-more icon-btn" onClick={details}>
            <ChevronRight />
          </button>
        </div>
        <p>{tsm ? part.summary : part.detail}</p>
        <DepthSelect part={part} layers={layers} choose={choose} />
        <Facts part={part} />
        {studyActions}
        <div className="inspect-actions">
          <button className="examine" onClick={details}><Box size={17} /> Detaylı İncele</button>
          {compare && <CompareButton open={compare} />}
        </div>
      </div>
    </article>
  )
}
