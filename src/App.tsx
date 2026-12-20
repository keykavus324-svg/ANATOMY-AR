import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  Bookmark,
  Box,
  Check,
  CircleHelp,
  GraduationCap,
  HeartPulse,
  LoaderCircle,
  Menu,
  ScanLine,
  ShieldCheck,
  Stethoscope,
  UsersRound,
  Video,
  VideoOff,
  X,
} from 'lucide-react'
import { readPair, useAtlas, type PairView, type Structure, type System } from './lib/atlas'
import { Sidebar, Inspector } from './components/Panels'
import { Stage } from './components/Stage'
import { CameraDialog, Comparison, Details, Guide, Quiz } from './components/Dialogs'
import SectionLab from './components/SectionLab'
import { LandmarkPractice } from './components/SectionPractice'
import Surgery from './components/Surgery'
import Academy, { AcademyLaunch } from './components/Academy'
import ARLens from './components/ARLens'
import HeartLab from './components/HeartLab'
import Classroom from './components/Classroom'
import { SharedContrast } from './components/ClassContrast'
import ClinicalStation from './components/ClinicalStation'
import { readCode } from './lib/classroom'
import { lessonsFor, useAcademy, type Topic } from './lib/academy'
import { useCamera } from './lib/media'
import type { Hit } from './lib/picking'
import { AtlasAccess } from './lib/access'
import { Connection, StudyActions } from './components/StudyAccess'
import StudyTutor from './components/StudyTutor'
import HeartJourney from './components/HeartJourney'

function Brand() {
  return (
    <div className="brand" aria-label="Anatomi AR">
      <img src="/favicon.svg" alt="" width="39" height="40" />
      <span>
        Anatomi<b>AR</b>
      </span>
    </div>
  )
}

const cardHash = () => /^#aile-karti(?:\/|$)/.test(location.hash) ? location.hash : ''

export default function App() {
  const [card, setCard] = useState(cardHash)
  useEffect(() => {
    const follow = () => setCard(cardHash())
    window.addEventListener('hashchange', follow)
    return () => window.removeEventListener('hashchange', follow)
  }, [])
  // A family link only needs public lesson data, not a classroom or an atlas session.
  if (card) return <SharedContrast key={card} hash={card} close={() => {
    history.replaceState(history.state, '', location.pathname + location.search)
    setCard('')
  }} />
  return <Atlas />
}

function Atlas() {
  const atlas = useAtlas()
  const academy = useAcademy()
  const [entry, setEntry] = useState<Topic | 'route' | null>(null)
  const { systems, prefs, parts, update, bookmarks, toggleBookmark, notify } = atlas
  const [savedTab, setSavedTab] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [card, setCard] = useState(true)
  const [hits, setHits] = useState<Hit[]>([])
  const [zenInfo, setZenInfo] = useState(false)
  // Opening a tool from the pair must not replace the atlas selection or the pair's view.
  const [compareFocus, setCompareFocus] = useState<{
    first: Structure; second?: Structure; toolPart?: Structure; shared?: PairView & { hash: string }
  } | null>(null)
  const [invitation, setInvitation] = useState(() => readCode() ? location.hash : '')
  const [modal, setModal] = useState<'help' | 'camera' | 'details' | 'tsm' | 'quiz' | 'lab' | 'lab-part' | 'surgery' | 'academy' | 'find' | 'lens' | 'heart' | 'classroom' | 'clinical' | null>(() => readCode() ? 'classroom' : null)
  const [detailTool, setDetailTool] = useState<'academy' | 'lab-part' | 'surgery' | 'heart' | 'journey' | 'tutor' | null>(null)
  const [expanded, setExpanded] = useState(false)
  const [reframe, setReframe] = useState(0)
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const camera = useCamera()
  const active = parts.find((p) => p.id === prefs?.selected) ?? parts.find((p) => p.featured) ?? parts[0]
  const heart = parts.find(p => p.id === 'heart')
  const visible = prefs?.layers ?? systems.map((s) => s.id)
  const system = systems.find((s) => s.id === active?.system_id)
  const isSaved = !!active && bookmarks.includes(active.id)

  const followLink = useEffectEvent(() => {
    const code = readCode()
    if (code) { setCompareFocus(null); setDetailTool(null); setInvitation(location.hash); setModal('classroom'); return }
    if (!/^#karsilastir(?:\/|$)/.test(location.hash)) {
      if (compareFocus?.shared) { setCompareFocus(null); setModal(null) }
      return
    }
    const incoming = readPair(location.hash, parts)
    if (!incoming) {
      if (compareFocus?.shared) { setCompareFocus(null); setModal(null) }
      history.replaceState(history.state, '', location.pathname + location.search)
      notify('Karşılaştırma bağlantısı geçersiz.')
      return
    }
    setModal(null)
    setDetailTool(null)
    setInvitation('')
    setCompareFocus(incoming)
  })
  useEffect(() => {
    if (!parts.length || camera.mode) return
    const join = () => followLink()
    join()
    window.addEventListener('hashchange', join)
    return () => window.removeEventListener('hashchange', join)
  }, [parts, camera.mode])
  const sharedHash = compareFocus?.shared?.hash
  useEffect(() => () => {
    if (sharedHash && location.hash === sharedHash) history.replaceState(history.state, '', location.pathname + location.search)
  }, [sharedHash])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Native dialogs handle Escape in the top layer, including nested study tools.
      if (detailTool || modal === 'classroom' || modal === 'clinical' || modal === 'academy' || modal === 'find' || modal === 'surgery' || modal === 'lens' || modal === 'heart' || (compareFocus && modal)) return
      if (e.key === 'Escape') {
        if (modal) {
          camera.cancel()
          setModal(null)
        } else if (compareFocus) setCompareFocus(null)
        else if (drawer && window.innerWidth <= 1030) setDrawer(false)
        else if (expanded) setExpanded(false)
        else if (search) {
          setSearch('')
          searchRef.current?.blur()
        } else if (camera.mode) {
          camera.close()
          setCard(true)
        }
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || modal || compareFocus) return
      if (!camera.mode && !e.ctrlKey && !e.metaKey && !e.altKey && !e.repeat && prefs) {
        if (e.key.toLowerCase() === 'k' && heart) setDetailTool('journey')
        if (e.key.toLowerCase() === 'y') setDetailTool('tutor')
      }
      if (e.key === '/' && !expanded && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        setDrawer(window.innerWidth <= 1030)
        setSavedTab(false)
        requestAnimationFrame(() => searchRef.current?.focus({ preventScroll: true }))
      }
      if (e.key.toLowerCase() === 'l' && prefs && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) update({ labels: !prefs.labels })
      if (e.key.toLowerCase() === 'd' && prefs && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
        update({ labels: true, labelLang: prefs.labelLang === 'la' ? 'tr' : 'la' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [camera, modal, detailTool, compareFocus, drawer, expanded, search, prefs, update, heart])

  if (atlas.error || atlas.loading || !prefs || !active || !system)
    return (
      <main className="boot flex flex-col items-center justify-center gap-6">
        <Brand />
        {atlas.error ? (
          <div role="alert" className="text-center">
            <p>Atlas yüklenemedi. Bağlantınızı kontrol edin.</p>
            <button className="primary mx-auto mt-5" onClick={atlas.retry}>
              Tekrar dene
            </button>
          </div>
        ) : (
          <LoaderCircle className="animate-spin text-teal-600" aria-label="Atlas yükleniyor" />
        )}
      </main>
    )

  function select(p: Structure, fromList = false, contacts: Hit[] = []) {
    // Reopening a pin should keep the other structures under the original tap.
    setHits(previous => contacts.length === 1 && previous.includes(contacts[0]) ? previous : contacts)
    setZenInfo(expanded && !camera.mode)
    const needsSystem = !visible.includes(p.system_id) || (fromList && (!p.pin || p.pin.secondary))
    if (p.id !== active.id || needsSystem) update({ selected: p.id, ...(needsSystem ? { layers: [p.system_id] } : {}) })
    setCard(true)
    if (fromList) {
      setSearch('')
      setDrawer(false)
      setReframe((i) => i + 1)
    }
  }
  function showAll() {
    setHits([])
    const p = parts.find((item) => item.featured) ?? parts[0]
    update({ layers: null, selected: p.id })
    setReframe((i) => i + 1)
    setDrawer(false)
    setCard(true)
  }
  function chooseSystem(s: System) {
    if (visible.length === 1 && visible[0] === s.id) return showAll()
    setHits([])
    update({ layers: [s.id], selected: s.structures[0].id })
    setCard(true)
    setDrawer(false)
    setReframe((i) => i + 1)
  }
  function toggleSystem(s: System) {
    const next = visible.includes(s.id) ? visible.filter((id) => id !== s.id) : [...visible, s.id]
    if (!next.length) {
      notify('En az bir sistem görünür olmalı.')
      return
    }
    const selected = next.includes(active.system_id)
      ? active.id
      : systems.find((sys) => next.includes(sys.id))!.structures[0].id
    setHits([])
    update({ layers: next.length === systems.length ? null : next, selected })
  }
  function tab(value: boolean) {
    setSavedTab(value)
    setSearch('')
    setDrawer(window.innerWidth <= 1030)
  }
  function enterCamera() {
    setHits([])
    setModal(null)
    setCard(false)
    setDrawer(false)
    setReframe((i) => i + 1)
  }
  function leaveCamera() {
    setHits([])
    camera.close()
    setCard(true)
    setReframe((i) => i + 1)
  }
  function closeModal() {
    if (detailTool) { setDetailTool(null); return }
    if (modal === 'camera') camera.cancel()
    if (modal === 'classroom') {
      setInvitation('')
      if (readCode()) window.history.replaceState(null, '', location.pathname + location.search)
    }
    setModal(null)
  }
  const access = { lite: !!prefs.lite, large: !!prefs.large, update }
  // An invitation works on a shared phone without downloading the 3D scene.
  if (modal === 'classroom' && invitation) return (
    <AtlasAccess.Provider value={access}>
      <div className="application"><Classroom key={invitation} data={academy} systems={systems} active={active} close={closeModal} /></div>
    </AtlasAccess.Provider>
  )
  function study(topic: Topic | 'route' | null = null) {
    if (!compareFocus?.second) setDrawer(false)
    setEntry(topic)
    setModal('academy')
  }
  const lesson = lessonsFor(academy.lessons, active)[0]
  const withAcademy = !expanded && !camera.mode
  const showInfo = card && (!expanded || zenInfo)
  const contact = hits.find(hit => hit.id === active.id)
  const subject = compareFocus?.toolPart ?? active
  const top = detailTool ?? modal
  const compare = camera.mode ? undefined : () => { setModal(null); setCompareFocus({ first: active }) }
  const animateHeart = active.id === 'heart' && !camera.mode
    ? () => modal === 'details' ? setDetailTool('heart') : setModal('heart') : undefined
  const actions = <StudyActions journey={animateHeart && (() => setDetailTool('journey'))} ask={() => setDetailTool('tutor')} />
  function toggleTSM() {
    update({ tsm: !prefs!.tsm })
    notify(!prefs!.tsm ? 'TSM modu açık · Sade Türkçe anlatım' : 'Ayrıntılı anatomi anlatımı açık')
  }
  const save = () => toggleBookmark(active.id)
  return (
    <AtlasAccess.Provider value={access}>
    <div className={'application' + (expanded ? ' zen' : '') + (camera.mode ? ' camera-on' : '') + (prefs.large ? ' sa-big' : '')}>
      {!expanded && (
        <header className="header">
          <button className="icon-btn menu-btn" aria-label="Menüyü aç" onClick={() => setDrawer(true)}>
            <Menu />
          </button>
          <Brand />
          <nav className="tabs" aria-label="Ana menü">
            <button className={!savedTab ? 'current' : ''} onClick={() => tab(false)}>
              <Box />
              3D Atlas
            </button>
            <button title="Kaydedilenler" className={savedTab ? 'current' : ''} onClick={() => tab(true)}>
              <Bookmark />
              Kaydedilenler
            </button>
            {!camera.mode && (
              <button
                className="lab-launch"
                aria-label="Kesit Laboratuvarı"
                aria-haspopup="dialog"
                title="Kesit Laboratuvarı"
                onClick={() => setModal('lab')}
              >
                <ScanLine />
                <span>Kesit<span> Laboratuvarı</span></span>
              </button>
            )}
            {!camera.mode && (
              <button
                className="surgery-launch"
                aria-label="Cerrahi Simülasyon"
                aria-haspopup="dialog"
                title="Cerrahi Simülasyon"
                onClick={() => setModal('surgery')}
              >
                <HeartPulse />
                <span>Cerrahi</span>
              </button>
            )}
            <button
              className="quiz-launch"
              aria-label="Kendini Sına"
              aria-haspopup="dialog"
              title="Kendini Sına · Konu, terim dili ve soru sayısını seç"
              onClick={() => setModal('quiz')}
            >
              <GraduationCap />
              <span>Kendini Sına</span>
            </button>
            {!camera.mode && <div className="class-access">
              <button className="class-launch" aria-label="Akıllı Sınıf" aria-haspopup="dialog"
                title="Akıllı Sınıf · Öğretmen, öğrenci ve aile etkinlikleri" onClick={() => setModal('classroom')}>
                <UsersRound /><span><b>Akıllı </b>Sınıf</span>
              </button>
              <button className="class-shortcut" aria-label="Klinik Anatomi" aria-haspopup="dialog"
                title="Klinik Anatomi · Vakayı yorumlayın ve ilgili yapıyı gösterin" onClick={() => setModal('clinical')}>
                <Stethoscope /><span>Klinik<b> Anatomi</b></span>
              </button>
            </div>}
          </nav>
          <div className="header-actions ml-auto flex items-center">
            <div className="tsm-setting">
              <button onClick={() => setModal('tsm')} title="TSM modu hakkında">
                <ShieldCheck size={19} /> TSM Modu
              </button>
              <button
                aria-label="TSM modunu değiştir"
                role="switch"
                aria-checked={prefs.tsm}
                className="toggle"
                onClick={toggleTSM}
              >
                <span />
              </button>
            </div>
            <i className="head-line" />
            <button
              className="icon-btn help-btn"
              title="Yardım ve kısayollar"
              aria-label="Yardım ve kısayollar"
              onClick={() => setModal('help')}
            >
              <CircleHelp />
            </button>
            {camera.mode ? (
              <button className="primary exit-camera" onClick={leaveCamera}>
                <VideoOff />
                Kapat
              </button>
            ) : (
              <button className="primary open-camera" aria-label="Kamerayı Aç" onClick={() => setModal('camera')}>
                <Video />
                <span>Kamerayı Aç</span>
              </button>
            )}
          </div>
        </header>
      )}

      <Connection />
      <main className="workspace">
        {!expanded && (
          <>
            {drawer && (
              <button className="shade" onClick={() => setDrawer(false)} aria-label="Menüyü kapat" />
            )}
            <Sidebar
              key={camera.mode || (savedTab ? 'saved' : 'atlas')}
              systems={systems}
              lessons={camera.mode ? [] : academy.lessons}
              study={study}
              compare={camera.mode ? undefined : (first, second) => setCompareFocus({ first, second })}
              active={active}
              prefs={prefs}
              visible={visible}
              savedTab={savedTab}
              tab={tab}
              bookmarks={bookmarks}
              toggleBookmark={toggleBookmark}
              opened={drawer}
              dismiss={() => setDrawer(false)}
              select={(p) => select(p, true)}
              chooseSystem={chooseSystem}
              toggleSystem={toggleSystem}
              showAll={showAll}
              update={update}
              search={search}
              setSearch={setSearch}
              searchRef={searchRef}
              guide={() => {
                setDrawer(false)
                setModal('help')
              }}
              toggleTSM={toggleTSM}
            />
          </>
        )}
        <section
          className={'viewport' + (showInfo ? ' has-inspector' : '') + (withAcademy ? ' with-academy' : '')}
          aria-label="Anatomi çalışma alanı"
        >
          <Stage
            prefs={prefs}
            showAll={showAll}
            systems={systems}
            visible={visible}
            active={active}
            contact={contact}
            select={(part, contacts) => select(part, false, contacts)}
            openDrawer={() => {
              setSavedTab(false)
              setDrawer(true)
            }}
            reframe={reframe}
            practice={() => setModal('find')}
            openLens={() => setModal('lens')}
            lensOpen={modal === 'lens'}
            expanded={expanded}
            onExpand={() => { setZenInfo(false); setExpanded((v) => !v) }}
            camera={camera}
            leaveCamera={leaveCamera}
            notify={notify}
          />
          {showInfo && (
            <Inspector
              key={active.id}
              part={active}
              side={contact?.side}
              exploring={!!contact || !!prefs.layers || active.position > 7}
              layers={camera.mode ? [] : hits.flatMap(hit => parts.find(t => t.id === hit.id) ?? [])}
              choose={part => select(part, false, hits)}
              system={system}
              tsm={prefs.tsm}
              saved={isSaved}
              save={save}
              close={() => setCard(false)}
              details={() => setModal('details')}
              studyActions={!camera.mode && actions}
              compare={compare}
              animateHeart={animateHeart}
            />
          )}
          {withAcademy && <AcademyLaunch data={academy} open={() => study()} route={() => study('route')} />}
        </section>
      </main>
      {compareFocus && <Comparison key={sharedHash} initial={compareFocus.shared} first={compareFocus.first} second={compareFocus.second}
        side={compareFocus.first === active ? contact?.side : undefined} systems={systems} saved={bookmarks} save={toggleBookmark}
        tsm={prefs.tsm} lessons={academy.lessons} close={() => {
          setCompareFocus(null)
          if (compareFocus.second && !sharedHash) {
            setDrawer(window.innerWidth <= 1030)
            requestAnimationFrame(() => searchRef.current?.closest('aside')?.querySelector<HTMLButtonElement>('.list-compare, .result-main, .empty-list button')?.focus())
          }
        }} open={(part, tool) => {
          if (tool === 'atlas') { setCompareFocus(null); select(part, true, part === active ? hits : []); return }
          setCompareFocus({ ...compareFocus, toolPart: part })
          if (tool === 'academy') study()
          else setModal(tool)
        }} />}
      {modal === 'find' && <LandmarkPractice parts={parts} lessons={academy.lessons} initialLatin={prefs.labelLang === 'la'} close={closeModal} />}
      {modal === 'classroom' && <Classroom data={academy} systems={systems} active={active} close={closeModal} />}
      {modal === 'clinical' && <ClinicalStation parts={parts} data={academy} initial={lesson?.id} structure={active.id} close={closeModal} />}
      {top === 'academy' && <Academy data={academy} entry={entry} active={subject} systems={systems} parts={parts}
        saved={bookmarks} save={toggleBookmark} notice={atlas.toast} inspect={part => { setCompareFocus(null); setDetailTool(null); setModal(null); select(part, true) }}
        initialLatin={prefs.labelLang === 'la'} close={closeModal} />}
      {modal === 'camera' && <CameraDialog close={closeModal} camera={camera} enter={enterCamera} />}
      {modal === 'lens' && <ARLens systems={systems} initial={active} camera={camera} simple={prefs.tsm}
        saved={bookmarks} save={toggleBookmark} notice={atlas.toast} close={closeModal} open={(part, hit) => {
          if (camera.mode) camera.close()
          closeModal()
          select(part, true, hit ? [hit] : [])
          setZenInfo(expanded)
        }} />}
      {(top === 'lab' || top === 'lab-part') && (
        <SectionLab systems={systems} part={subject} side={subject === active ? contact?.side : undefined} isolated={top === 'lab-part'} close={closeModal} />
      )}
      {top === 'surgery' && <Surgery parts={parts} selected={subject.id} lessons={academy.lessons} initialLatin={prefs.labelLang === 'la'} close={closeModal} />}
      {top === 'heart' && <HeartLab data={academy} initialLatin={prefs.labelLang === 'la'} close={closeModal} />}
      {top === 'journey' && heart && <HeartJourney part={heart} data={academy} close={closeModal} />}
      {top === 'tutor' && <StudyTutor subject={{ part: active, lessons: academy.lessons }} close={closeModal} />}
      {modal === 'quiz' && (
        <Quiz
          close={closeModal}
          systems={systems}
          saved={bookmarks}
          save={toggleBookmark}
          visible={visible}
          savedTab={savedTab}
          latin={prefs.labelLang === 'la'}
          tsm={prefs.tsm}
          inspect={(part) => {
            closeModal()
            select(part, true)
          }}
        />
      )}
      {modal === 'details' && (
        <Details
          close={closeModal}
          studyActions={actions}
          compare={compare}
          animateHeart={animateHeart}
          lab={camera.mode ? undefined : () => setDetailTool('lab-part')}
          surgery={active.theatre && !camera.mode ? () => setDetailTool('surgery') : undefined}
          lesson={lesson && !camera.mode ? { title: lesson.title, open: () => { setEntry({ lesson, slot: -1 }); setDetailTool('academy') } } : undefined}
          part={active}
          side={contact?.side}
          system={system}
          saved={isSaved}
          save={save}
          tsm={prefs.tsm}
          select={(p, contacts) => select(p, true, contacts)}
        />
      )}
      {(modal === 'help' || modal === 'tsm') && (
        <Guide close={closeModal} isTSM={modal === 'tsm'} tsm={prefs.tsm} toggle={toggleTSM} />
      )}
      {atlas.toast && modal !== 'lens' && (
        <div className="notice" role="status">
          <Check size={17} />
          {atlas.toast}
          <button onClick={() => notify('')} aria-label="Bildirimi kapat">
            <X size={16} />
          </button>
        </div>
      )}
    </div>
    </AtlasAccess.Provider>
  )
}
