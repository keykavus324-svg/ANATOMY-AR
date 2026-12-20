import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowLeftRight, ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, Copy, Eye, GraduationCap, HeartHandshake, History, Info, LoaderCircle, MonitorPlay, Presentation, Printer, QrCode, RefreshCw, Scale, ScanLine, ShieldCheck, Sparkles, Stethoscope, Trash2, UsersRound, WandSparkles, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { api, type Structure, type System } from '../lib/atlas'
import { countItems, lessonsFor, plateUrl, type AcademyData, type Lesson } from '../lib/academy'
import { familyInvite, invitation, materialize, planFor, readCode, reteach, roomCode, spaced, train, type Library, type Plan, type Room } from '../lib/classroom'
import ClassActivity, { Source } from './ClassActivity'
import './classroom.css'
import ClinicalStation from './ClinicalStation'
import ClassBoard from './ClassBoard'
import PaperReader, { Worksheet } from './PaperReader'
import { EvidenceSummary, PlanViewer } from './ClassEvidence'
import ClassContrast, { type Compare } from './ClassContrast'
import { useAccess } from '../lib/access'
import { Connection } from './StudyAccess'
import HeartJourney from './HeartJourney'

type Role = 'teacher' | 'student' | 'family'
type Props = { active: Structure; systems: System[]; data: AcademyData; close: () => void }
type Advice = ReturnType<typeof reteach>
const fetchRoom = (code: string) => api<Room>('classroom?code=' + encodeURIComponent(code))

export default function Classroom({ active, data, systems, close }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const [library, setLibrary] = useState<Library>()
  const [failed, setFailed] = useState(false)
  const load = useCallback(async () => {
    try {
      const list = await api<Library>('classroom')
      if (!list.challenges.length) throw new Error()
      setLibrary(list)
      setFailed(false)
    } catch { setFailed(true) }
  }, [])
  useEffect(() => {
    const timer = window.setTimeout(load, 0)
    return () => clearTimeout(timer)
  }, [load])
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return <dialog className="classroom" ref={ref} role="dialog" aria-label="Akıllı Sınıf" onCancel={e => { if (e.currentTarget === e.target) close() }}>
    <Connection classroom />
    {failed && library && <div className="cl-alert" role="alert">Etkinlikler güncellenemedi. <button className="cl-link" onClick={load}>Yeniden dene</button></div>}
    {library && data.lessons.length ? <Workspace library={library} systems={systems} reload={load} active={active} data={data} close={close} /> : <div className="cl-wait" role="status">
      <button className="icon-btn" aria-label="Sınıfı kapat" onClick={close}><X /></button>
      {failed || data.failed ? <>Dersler yüklenemedi. <button className="cl-outline" onClick={() => { setFailed(false); void load(); if (data.failed) void data.load() }}>Yeniden dene</button></> : <><LoaderCircle className="animate-spin" /> Sınıf hazırlanıyor…</>}
    </div>}
  </dialog>
}

function Workspace({ library, reload, active, systems, data, close }: Props & { library: Library; reload: () => Promise<void> }) {
  const { lessons, units } = data
  const advise = useMemo(() => train(lessons, systems), [lessons, systems])
  const [caseFocus, setCaseFocus] = useState(true)
  const [view, setView] = useState<'plate' | 'model' | 'review'>('plate')
  const [target, setTarget] = useState('')
  const [draft, setDraft] = useState<Plan>(() => {
    const lesson = lessonsFor(lessons, active)[0] ?? lessons[0]
    return { ...advise(lesson.title, lesson, caseFocus)!, check: library.challenges[0] }
  })
  const [role, setRole] = useState<Role>(() => familyInvite() ? 'family' : readCode() ? 'student' : 'teacher')
  const [clinical, setClinical] = useState(false)
  const [room, setRoom] = useState<Room>()
  const [history, setHistory] = useState(false)
  const [preview, setPreview] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [paper, setPaper] = useState(false)
  const { large: enlarge, update: access } = useAccess()
  const [journey, setJourney] = useState(false)
  const [text, setText] = useState(false)
  const [turn, setTurn] = useState(0)
  const [code, setCode] = useState(readCode)
  const [message, setMessage] = useState('')
  const [goal, setGoal] = useState('')
  const [goalStatus, setGoalStatus] = useState('')
  const [advice, setAdvice] = useState<Advice>()
  const [focus, setFocus] = useState(0)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState(false)
  const area = useRef<HTMLElement>(null)
  const requestId = useRef(0)
  const plan = materialize(room ? planFor(room, lessons, library) : draft)
  const { lesson, slots, check } = plan
  const [pair, setPair] = useState<[number, number]>()
  const compare: Compare = (first, second) => setPair([first, second ?? slots.find(s => s !== first)!])
  const model = systems.find(s => s.structures.some(p => p.id === lesson.structure_id))?.structures.find(p => p.id === lesson.structure_id)
  const heartPlan = lesson.id === 42 && check.id === 'proof' && model?.id === 'heart'
  const showingResult = role === 'teacher' && !!room?.stats
  const refresh = useCallback(async () => {
    if (!room) return
    const id = ++requestId.current
    try {
      const next = await fetchRoom(room.code)
      if (id === requestId.current) { setRoom(prev => prev?.code === next.code ? next : prev); setMessage('') }
    } catch { if (id === requestId.current) setMessage('Sonuçlar güncellenemedi. Bağlantınızı kontrol edin.') }
  }, [room])
  useEffect(() => {
    if (!showingResult) return
    const update = () => { if (!document.hidden) void refresh() }
    const timer = window.setInterval(update, 9000)
    document.addEventListener('visibilitychange', update)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', update) }
  }, [refresh, showingResult])
  const enter = useCallback(async (value: string, manage = false) => {
    const key = roomCode(value)
    if (!/^[A-HJ-NP-Z2-9]{8}$/.test(key)) { setMessage('Öğretmeninizin verdiği 8 karakterli sınıf kodunu girin.'); return }
    const id = ++requestId.current
    setMessage(''); setBusy(true)
    try {
      const next = await fetchRoom(key)
      if (id !== requestId.current) return
      planFor(next, lessons, library)
      if (manage && !next.stats) throw new Error()
      setRoom(next); setHistory(false); setPreview(false); setCode('')
    } catch (e) {
      if (id === requestId.current) setMessage(String(e).includes('404') ? 'Bu kodla açık bir etkinlik bulunamadı.' : 'Etkinliğe erişilemedi. Kodu ve bağlantınızı kontrol edin.')
    } finally { if (id === requestId.current) setBusy(false) }
  }, [lessons, library])
  const invitationCode = useRef(readCode())
  useEffect(() => {
    if (!invitationCode.current) return
    const key = invitationCode.current
    invitationCode.current = ''
    void enter(key)
  }, [enter])
  useLayoutEffect(() => { if (area.current) area.current.scrollTop = 0 }, [role, preview, history, room?.code, turn])
  function leave() {
    requestId.current++
    setRoom(undefined); setPreview(false); setBusy(false); setMessage(''); setHistory(false)
    if (readCode()) window.history.replaceState(null, '', location.pathname + location.search)
  }
  function changeRole(next: Role) {
    if (next === role) return
    if (next === 'teacher' && !room?.stats) leave()
    setRole(next); setMessage(''); setHistory(false)
  }
  function suggest(chapter?: Lesson, toggle?: boolean) {
    const source = toggle !== undefined ? target : chapter ? '' : goal.trim()
    const match = advise(source || chapter?.title || '', chapter, toggle ?? caseFocus)
    if (!match) { setGoalStatus('Eşleşme yok. Bir yapı veya konu adı yazın.'); return }
    setDraft({ ...match, check: draft.check }); setFocus(0); setAdvice(undefined)
    setTarget(source); setView('plate'); setGoal(source)
    if (toggle !== undefined) setCaseFocus(toggle)
    setGoalStatus(source ? `Hedefle eşleşen ders: ${match.lesson.title}` : '')
  }
  function inspect(i: number) {
    setFocus(i); setView('plate')
    if (window.innerWidth <= 860) area.current?.querySelector('.cl-plate')?.scrollIntoView({ block: 'start' })
  }
  function inspectSkill() {
    setView('review')
    if (window.innerWidth <= 860) area.current?.querySelector('.cl-plate')?.scrollIntoView({ block: 'start' })
  }
  async function publish() {
    setMessage(''); setBusy(true)
    try {
      const created = await api<Room>('classroom', 'POST', { lesson_id: lesson.id, slots, challenge_id: check.id })
      await Promise.all([reload(), enter(created.code, true)])
    } catch { setMessage('Kod oluşturulamadı. Bağlantınızı kontrol edip yeniden deneyin.') }
    finally { setBusy(false) }
  }
  async function remove() {
    if (!room?.stats) return
    setBusy(true); setMessage('')
    try { await api('classroom', 'DELETE', { code: room.code }); leave(); await reload() }
    catch { setMessage('Etkinlik silinemedi. Lütfen yeniden deneyin.') }
    finally { setBusy(false) }
  }
  function followUp(next: Advice) {
    setDraft({ lesson, slots: next.slots, check: library.challenges.find(c => c.id === check.id)! })
    setView('plate'); setTarget(''); setCaseFocus(false)
    setAdvice(next); setGoal(''); setGoalStatus(''); setFocus(0); leave()
  }
  const previewAs = (value: Role) => { setPreview(true); changeRole(value) }
  const print = <>
    <button className="cl-outline cl-print" aria-label="Çalışma kâğıdını yazdır" title="Çalışma kâğıdı · Yazdır veya PDF olarak kaydet" onClick={() => window.print()}><Printer /><span>Yazdır</span></button>
    <button className="cl-outline ps-open whitespace-nowrap" aria-label="Kâğıt tara" aria-haspopup="dialog" title="Kâğıttan katılım · Yanıt şeridini oku" onClick={() => setPaper(true)} disabled={busy}><ScanLine /><div><b>Kâğıt </b>Tara</div></button>
  </>
  const present = <button className="cl-main cl-board-start whitespace-nowrap" aria-label="Tahtada sun" aria-haspopup="dialog" disabled={busy} onClick={() => setPresenting(true)}>
    <MonitorPlay /><span>Tahtada sun</span><b>Sun</b>
  </button>
  return <>
    <header className="cl-head">
      <strong><span><UsersRound /></span>Akıllı Sınıf</strong>
      <nav aria-label="Sınıf rolleri">
        <button aria-pressed={role === 'teacher'} disabled={busy} onClick={() => changeRole('teacher')}><Presentation /> Öğretmen</button>
        <button aria-pressed={role === 'student'} disabled={busy} onClick={() => changeRole('student')}><GraduationCap /> Öğrenci</button>
        <button aria-pressed={role === 'family'} disabled={busy} onClick={() => changeRole('family')}><HeartHandshake /> Aile</button>
        <button className="cl-clinical" aria-label="Klinik Anatomi" title="Klinik Anatomi" aria-haspopup="dialog" disabled={busy} onClick={() => setClinical(true)}><Stethoscope /> Klinik</button>
      </nav>
      <div className="cl-actions">
        <button aria-label="Büyük yazı" aria-pressed={enlarge} onClick={() => access({ large: !enlarge })} className="cl-size">Aa</button>
        <button className="cl-fair" onClick={() => setInfo(true)}><Scale /> Adil YZ</button>
        <button className="icon-btn" aria-label="Sınıfı kapat" onClick={close}><X /></button>
      </div>
    </header>
    <main className="cl-scroll scroll-area" ref={area}>
      <div className={'cl-page' + (enlarge && role === 'teacher' ? ' sa-teacher-large' : '')}>
        {message && <div className="cl-alert" role="alert">{message}</div>}
        {role !== 'teacher' ? (room || preview ? <ClassActivity key={role + turn + (room?.code ?? 'preview')} plan={plan} code={room?.code} family={role === 'family'} text={text} enlarge={enlarge} comparePair={compare}
          journey={heartPlan ? () => setJourney(true) : undefined}
          replay={() => setTurn(t => t + 1)} leave={() => { leave(); if (preview) setRole('teacher') }} textMode={() => setText(v => !v)} refresh={refresh} /> :
          <form className={'cl-box cl-join' + (enlarge ? ' cl-large' : '')} onSubmit={e => { e.preventDefault(); void enter(code) }}>
            <span className="cl-stamp">{role === 'family' ? <HeartHandshake /> : <GraduationCap />}</span>
            <h1>{role === 'family' ? 'Ailece öğrenin' : 'Etkinliğe katıl'}</h1>
            <p>{role === 'family' ? 'Üç yapıyı sırayla birbirinize anlatın. Tekrar etmek istediklerinizi öğretmene bildirebilirsiniz.' : 'Üç yapıyı tanı ve bir dijital beceri sorusu çöz. Süre sınırı veya sıralama yok.'}</p>
            <label htmlFor="cl-code">Sınıf kodu</label>
            <input id="cl-code" placeholder="XXXX XXXX" autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} maxLength={12} onChange={e => { setMessage(''); setCode(e.target.value.toUpperCase()) }} />
            <button className="cl-main" disabled={busy}>{busy ? <LoaderCircle className="animate-spin" /> : <>Katıl <ArrowRight /></>}</button>
            <button type="button" className="cl-link" disabled={busy} onClick={() => previewAs(role)}>Kodsuz dene · {draft.lesson.title} <ChevronRight /></button>
          </form>) : history ? <>
          <div className="cl-titlebar"><h1>Etkinliklerim</h1><button className="cl-outline" onClick={() => setHistory(false)}><ArrowLeft /> Planlayıcı</button></div>
          <div className="cl-box cl-rooms"><p>Bu tarayıcıdan paylaştığınız etkinlikler. Sınıf sonuçlarını görmek için birini seçin.</p>
            {!library.rooms.length && <button onClick={() => setHistory(false)}><Sparkles /> İlk etkinliği oluştur <ChevronRight /></button>}
            {library.rooms.map(item => {
              const chapter = lessons.find(l => l.id === item.lesson_id)
              return <button key={item.code} disabled={busy} onClick={() => void enter(item.code, true)}>
                {chapter && <img src={plateUrl(chapter, true)} alt="" />}<span><b>{chapter?.title}</b><small>{new Date(item.created_at).toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' })}</small></span>
                <code>{spaced(item.code)}</code><ChevronRight />
              </button>
            })}
          </div></> : showingResult && room ? <>
            <div className="cl-titlebar"><div><button className="cl-link" onClick={leave}><ArrowLeft /> Planlayıcıya dön</button><h1>{lesson.title}</h1></div><div className="cl-actions">{print}{present}</div></div>
            <Report room={room} plan={plan} refresh={refresh} remove={remove} followUp={followUp} busy={busy} switchRole={changeRole} compare={compare} />
          </> : <>
          <div className="cl-titlebar"><h1>Ders planlayıcı</h1>
            <div className="cl-actions"><button className="cl-outline cl-history" aria-label="Etkinliklerim" title="Etkinliklerim" onClick={() => { setMessage(''); setHistory(true); void reload() }}><History /><b className="font-semibold max-[601px]:hidden">Etkinliklerim</b>{library.rooms.length > 0 && <span>{library.rooms.length}</span>}</button>{print}{present}</div>
          </div>
          <div className="cl-pair cl-draft">
            <section className="cl-box cl-plate">
              <label className="cl-chapter"><BookOpen /><span><small>{lesson.unit}</small><b>{lesson.title}</b></span><ChevronDown />
                <select aria-label="Ders seç" value={lesson.id} onChange={e => suggest(lessons.find(l => l.id === +e.target.value))}>
                  {units.map(u => <optgroup key={u} label={u}>{lessons.filter(l => l.unit === u).map(l => <option key={l.id} value={l.id}>{l.title}</option>)}</optgroup>)}
                </select>
              </label>
              <PlanViewer key={lesson.id} plan={plan} view={view} change={setView} part={model} focus={focus} pick={setFocus} compare={compare}>
                <Source lesson={lesson} />
              </PlanViewer>
            </section>
            <section className="cl-box cl-editor">
              <div className="cl-assist">
                <div><Sparkles /><h2>Öğretmen asistanı</h2><button onClick={() => setInfo(true)} title="Öneriler nasıl seçiliyor?" aria-label="Öneriler nasıl seçiliyor?"><Info />Neden?</button></div>
                <p>Hedefinizi yazın. YZ, {lessons.length} ders arasından bir konu ve üç yapı önersin.</p>
                <form onSubmit={e => { e.preventDefault(); suggest() }}>
                  <input aria-label="Öğrenme hedefi" autoComplete="off" spellCheck={false} value={goal} placeholder="Örn. Beyin lobları" maxLength={160} onChange={e => { setGoal(e.target.value); setGoalStatus('') }} />
                  <button><WandSparkles /> Öner</button>
                </form>
                {goalStatus && <small role="status">{goalStatus}</small>}
              </div>
              <div className="cl-selects">
                <div className="cl-select-title"><h2>Etkinlik planı</h2>
                  <button aria-pressed={caseFocus} title={caseFocus ? 'Yapıları yalnızca ders hedefine göre yeniden seç' : 'Yapıları klinik vakaya göre yeniden seç'} onClick={() => suggest(lesson, !caseFocus)}><Stethoscope />Vaka odağı{caseFocus && <Check />}</button></div>
                <p>{advice ? advice.why : heartPlan ? 'Öğrenciler bu etkinliği Kalp rotasında da çözebilir.' : caseFocus ? 'Seçimlerde klinik bulgular da dikkate alındı.' : 'Üç anatomi sorusu, bir dijital beceri ve aile çalışması.'}</p>
                {slots.map((slot, i) => <div className={'cl-row' + (view === 'plate' && focus === i ? ' is-current' : '')} key={i}>
                  <button onClick={() => inspect(i)} aria-pressed={view === 'plate' && focus === i}><i>{i + 1}</i><span><b>{lesson.terms[slot][2]}</b><em>{lesson.terms[slot][3]}</em></span></button>
                  <label title="Yapıyı değiştir"><ChevronDown />
                    <select aria-label={`${i + 1}. yapıyı değiştir`} value={slot} onChange={e => {
                      const next = slots.slice(); next[i] = Number(e.target.value)
                      setDraft({ ...draft, slots: next, basis: { ...draft.basis, [next[i]]: 'Öğretmen tarafından seçildi.' } }); inspect(i); setAdvice(undefined)
                    }}>{lesson.terms.map((t, j) => <option key={j} value={j} disabled={slot !== j && slots.includes(j)}>{t[2]}</option>)}</select>
                  </label>
                </div>)}
                <div className={'cl-row cl-skill' + (view === 'review' ? ' is-current' : '')}>
                  <button onClick={inspectSkill} aria-pressed={view === 'review'}><i><ShieldCheck /></i><span><b>{check.title}</b><small>Dijital okuryazarlık</small></span></button>
                  <label title="Dijital beceriyi değiştir"><ChevronDown />
                  <select aria-label="Dijital beceriyi seç" value={check.id} onChange={e => { setDraft({ ...draft, check: library.challenges.find(c => c.id === e.target.value)! }); inspectSkill() }}>
                    {library.challenges.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
                  </select></label>
                </div>
              </div>
              <div className="cl-actions cl-build"><button className="cl-outline" onClick={() => previewAs('student')} disabled={busy}><Eye /> Ön izle</button>
                <button className="cl-main" disabled={busy} onClick={publish}>{busy ? <LoaderCircle className="animate-spin" /> : <QrCode />} Sınıf kodu oluştur</button></div>
            </section>
          </div>
        </>}
      </div>
    </main>
    {presenting && <ClassBoard plan={plan} room={room} warning={message} compare={compare} close={() => setPresenting(false)} />}
    {pair && <ClassContrast lesson={lesson} initial={pair} text={role !== 'teacher' && text} large={role !== 'teacher' && enlarge} close={() => setPair(undefined)} />}
    {paper && <PaperReader plan={plan} code={room?.code} refresh={refresh} close={() => setPaper(false)} publish={() => { setPaper(false); void publish() }} />}
    {info && <Transparency data={data} draft={role === 'teacher' && !history && !room ? draft : undefined} advice={role === 'teacher' && !history ? (room?.stats?.students ? reteach(plan, room.stats) : !room ? advice : undefined) : undefined} close={() => setInfo(false)} />}
    {clinical && <ClinicalStation parts={systems.flatMap(s => s.structures)} data={data} initial={lesson.id} close={() => setClinical(false)} />}
    {journey && heartPlan && <HeartJourney data={data} part={model} assigned={plan} code={room?.code} refresh={refresh} close={() => setJourney(false)} />}
    {role === 'teacher' && !history && <div className="cl-paper"><Worksheet plan={plan} code={room?.code} /></div>}
  </>
}

function Report({ room, plan, refresh, followUp, remove, busy, switchRole, compare }: { room: Room; plan: Plan; refresh: () => Promise<void>; followUp: (a: Advice) => void; remove: () => void; busy: boolean; switchRole: (r: Role) => void; compare: Compare }) {
  const { code } = room, { lesson, slots, check } = plan
  const totals = room.stats!
  const { students, families } = totals
  const suggestion = students ? reteach(plan, totals) : null
  const difficult = suggestion?.ranked.filter(r => r.wrong) ?? []
  const clinicalMiss = suggestion?.clinicalMiss ?? 0
  const needsReview = !!(difficult.length || clinicalMiss)
  const [copy, setCopy] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [home, setHome] = useState(false)
  const link = invitation(code, home)
  return <div className="cl-pair cl-report">
    <section className="cl-box cl-share">
      <h2>Sınıf kodu</h2>
      <div className="cl-invite" role="group" aria-label="Davet türü">
        <button aria-pressed={!home} onClick={() => { setHome(false); setCopy('') }}><GraduationCap />Öğrenciye</button>
        <button aria-pressed={home} onClick={() => { setHome(true); setCopy('') }}><HeartHandshake />Aileye</button>
      </div>
      <code>{spaced(code)}</code>
      <QRCodeSVG value={link} size={154} fgColor="#10343f" title={home ? 'Aile katılım kodu' : 'Etkinliğe katılma kodu'} />
      <p aria-live="polite">{home ? 'Aile bağlantısı birlikte anlatım turunu açar. Tek telefon yeterli.' : lesson.id === 42 && check.id === 'proof' ? 'Öğrenciler kodla katılıp Kalp rotasını veya metin modunu seçebilir.' : 'Öğrenciler QR kodla veya bağlantıyla doğrudan etkinliğe katılır.'}</p>
      <button className="cl-main" onClick={async () => { try { await navigator.clipboard.writeText(link); setCopy('ok') } catch { setCopy('select') } }}>
        {copy === 'ok' ? <><Check /> Bağlantı kopyalandı</> : <><Copy /> {home ? 'Aile bağlantısını kopyala' : 'Bağlantıyı kopyala'}</>}
      </button>
      {copy === 'select' && <input aria-label="Etkinlik bağlantısını seçip kopyalayın" value={link} readOnly autoFocus onFocus={e => e.target.select()} />}
      <div className="cl-actions"><button className="cl-outline" onClick={() => switchRole('student')}><GraduationCap /> Öğrenci</button><button className="cl-outline" onClick={() => switchRole('family')}><HeartHandshake /> Aile</button></div>
    </section>
    <section className="cl-box cl-totals">
      <div className="cl-titlebar"><h2>Sınıf özeti</h2><button className="cl-link" disabled={updating} onClick={async () => { setUpdating(true); await refresh(); setUpdating(false) }}><RefreshCw className={updating ? 'animate-spin' : ''} /> Yenile</button></div>
      <div className="cl-counts"><span><GraduationCap /><b>{students}</b> öğrenci yanıtı</span><span><HeartHandshake /><b>{families}</b> aile yanıtı</span></div>
      {totals.topics.map((t, i) => <div className="cl-row-stat" key={i}>
        <div><b>{lesson.terms[slots[i]][2]}</b><span>{students ? `${t.right} / ${students} doğru` : 'Yanıt bekleniyor'}</span></div>
        <progress value={t.right} max={students || 1} />
        {t.support > 0 && <small>{t.support} aile yanıtında tekrar istendi.</small>}
      </div>)}
      <div className="cl-row-stat"><div><b><ShieldCheck /> {check.title}</b><span>{students ? `${totals.verified} / ${students} doğru` : 'Yanıt bekleniyor'}</span></div><progress max={students || 1} value={totals.verified} /></div>
      <EvidenceSummary paired={totals.paired} />
      {needsReview && <div className="sa-priority">
        <h3><BookOpen size={17} />Sınıfın zorlandığı konular</h3>
        {difficult.map(r => <p key={r.slot}><b>{r.term[2]}</b> · {r.n} yanıtta {r.wrong} yanlış</p>)}
        {!!clinicalMiss && <p><b>Klinik yorum</b> · {students} yanıtta {clinicalMiss} yanlış</p>}
        {students < 3 && <p>Yanıt sayısı az. Bu sonuçlar sınıfın tamamını temsil etmeyebilir.</p>}
      </div>}
      <div className="cl-feedback"><strong><Sparkles /> Öğretmen asistanı</strong><p>{suggestion?.why ?? 'İlk öğrenci yanıtı geldiğinde karışan yapıları belirleyip yeni bir tur önereceğim.'}</p>
        {suggestion && <div className="cc-links">
          {suggestion.ranked.some(r => r.wrong) && <button className="cl-link" aria-haspopup="dialog" onClick={() => compare(suggestion.slots[0], suggestion.slots[1])}><ArrowLeftRight />Karışan yapıları karşılaştır</button>}
          <button className="cl-link" onClick={() => followUp(suggestion)}>{needsReview ? 'Tekrar etkinliği hazırla' : 'Yeni tur öner'} <ArrowRight /></button>
        </div>}
      </div>
      <p className="cl-small">Özet otomatik güncellenir. Ortak cihazdan birden fazla yanıt gelebilir. Kişi sayısı veya öğrenci notu değildir.</p>
      {confirm ? <div className="cl-confirm"><p>Bu kod ve tüm yanıtları kalıcı olarak silinsin mi?</p><div className="cl-actions"><button className="cl-outline" onClick={() => setConfirm(false)}>Vazgeç</button><button className="cl-danger" disabled={busy} onClick={remove}>Kalıcı olarak sil</button></div></div> : <button className="cl-danger" onClick={() => setConfirm(true)}><Trash2 /> Etkinliği sil</button>}
    </section>
  </div>
}

function Transparency({ data, draft, advice, close }: { data: AcademyData; draft?: Plan; advice?: Advice; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { const node = ref.current!; node.showModal(); return () => node.close() }, [])
  return <dialog className="cl-trust scroll-area" aria-label="Adil yapay zekâ" onCancel={e => { e.stopPropagation(); close() }} ref={ref}>
    <div className="cl-titlebar"><h2><Scale /> Adil yapay zekâ</h2><button className="icon-btn" onClick={close} aria-label="Açıklamayı kapat"><X /></button></div>
    {draft?.basis && <div className="ce-basis"><h3>Bu üç yapı neden seçildi?</h3>
      {draft.slots.map(slot => <p key={slot}><b>{draft.lesson.terms[slot][2]}</b> · {draft.basis?.[slot]}</p>)}
    </div>}
    <h3>Önerir, karar vermez</h3><p>Yerel model, hedefinizdeki kelimeleri {data.lessons.length} ders ve {countItems(data.lessons)} terimle karşılaştırır. Nadir ve ayırt edici kelimelere daha fazla ağırlık verir (TF-IDF). Hedefiniz cihazdan çıkmaz. Soruları öğretmen değiştirir ve onaylar.</p>
    <p>Vaka odağı açıksa dersin klinik sorusu ve gerekçesiyle ortak terimler de seçimi etkiler. Vaka yanıtları ders içeriğinden gelir, YZ tarafından üretilmez.</p>
    <h3>Yanlışı değil, karışan kavramı bulur</h3><p>Yeni turda her kavram için tahmini hata olasılığı (yanlış + 1) / (yanıt + 2) ile güncellenir. Bu Bayesçi düzeltme az veriyle kesin sonuç çıkarmayı önler. En çok zorlanılan yapı ve en sık karıştırıldığı seçenek birlikte ele alınır.</p>
    {advice && <div className="cl-why">{advice.ranked.filter(r => r.n).map(r => <p key={r.slot}><b>{r.term[2]}</b> · {r.n} yanıtta {r.wrong} yanlış · tahmin %{Math.round(100 * r.risk)}</p>)}</div>}
    <h3>Herkese aynı öğrenme fırsatı</h3><p>Hız, cihaz, kimlik, ilk vaka görüşü ve aile katılımı öneriye girmez. Sıralama yoktur. Öğretmen, kâğıt yanıtlarını tarayıp kontrol ederek veya elle girerek aynı özete ekleyebilir. Fotoğraf cihazdan çıkmaz.</p>
    <h3>Siz paylaşana kadar sınıfa yanıt gitmez</h3><p>Öğretmen yalnızca toplu sonuçları görür. İsim veya kamera görüntüsü istenmez. Öğretmen etkinliği sildiğinde kod ve yanıtlar da silinir.</p>
  </dialog>
}


