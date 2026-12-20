import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, Check, CheckCircle2, FileScan, GraduationCap, HeartHandshake, ImagePlus, LoaderCircle, PenLine, Printer, RefreshCw, ScanLine, ShieldCheck, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { api, normalize } from '../lib/atlas'
import { plateUrl } from '../lib/academy'
import { invitation, spaced, type Plan } from '../lib/classroom'
import { useCamera } from '../lib/media'
import { barX, hoops, inset, letter, paperOrder, readSheet, stripe, stripHeight, stripWidth, type Scan } from '../lib/paper-scan'
import { Source } from './ClassActivity'
import './paper-reader.css'

type SheetProps = { plan: Plan; code?: string }
const expand = ({ lesson, slots }: Plan, s: string) => s.replaceAll('{yapı}', lesson.terms[slots[0]][2])

function Strip({ plan, code, marks }: SheetProps & { marks?: number[] }) {
  return <svg className="ps-strip" viewBox={`0 0 ${stripWidth} ${stripHeight}`} role="img" aria-label="Öğrenci ve aile yanıt şeridi" fill="#101820" fontSize="15" textAnchor="middle">
    <rect width="100%" height="100%" fill="white" />
    {[inset, stripWidth - inset].map(x => [inset, stripHeight - inset].map(y => <g key={`${x}:${y}`}>
      <rect x={x - 11} y={y - 11} width="22" height="22" fill="black" /><rect x={x - 5} y={y - 5} width="10" height="10" fill="white" />
    </g>))}
    {stripe(plan, code).split('').map((bit, i) => bit === '1' && <rect key={i} x={barX(i) - 5} y={stripHeight - inset - 5} width="10" height="10" fill="black" />)}
    <path d="M310 14V169" stroke="#b5bec5" />
    <g fontWeight="700" fontSize="16"><text x="161" y="23">Öğrenci</text><text x="465" y="23">Aile · isteğe bağlı</text></g>
    {hoops.map((row, r) => <g key={r}>
      <text x={r < 4 ? 54 : 357} y={row[0].y + 5} fontWeight="650">{r % 4 + 1}</text>
      {row.map(({ x, y }, c) => <g key={c}>
        {r % 4 === 0 && <text x={x} y="48">{r === 0 ? letter(c) : c ? 'Anlattık' : 'Tekrar'}</text>}
        <circle cx={x} cy={y} r="10.5" stroke="#353e47" strokeWidth="1.25" fill={marks?.[r] === c ? '#111' : 'white'} />
      </g>)}
    </g>)}
    <text x="468" y="163" fontSize="12.5">Her satırda tek daireyi doldurun.</text>
  </svg>
}

// The preview and the printable page use the same numbered points and answer key.
export function Worksheet({ plan, code }: SheetProps) {
  const { slots, lesson, check } = plan
  const pins = slots.map(s => lesson.terms[s])
  const positions = pins.map(([x, y], i) => {
    const peers = pins.filter(t => (t[0] < 50) === (x < 50)).sort((a, b) => a[1] - b[1])
    return { x, y, side: x < 50 ? 0 : 100, level: Math.round(100 * (peers.indexOf(pins[i]) + 0.5) / peers.length) }
  })
  return <article className={'ps-sheet' + (check.id === 'proof' ? ' ps-proof' : '')}><div>
    <header><div><b>AnatomiAR · Akıllı Sınıf{code && ` · ${spaced(code)}`}</b><strong>{lesson.title}</strong></div>
      {code && <QRCodeSVG value={invitation(code)} size={90} marginSize={2} />}</header>
    <h3>1–3. Yapıları tanı</h3>
    <div>Şekildeki her numarayı bir yapıyla eşleştir. Seçtiğin harfi aşağıdaki yanıt şeridinde işaretle.</div>
    <div className="ps-hints">
      <div className="ps-map"><div><img src={plateUrl(lesson)} alt={lesson.caption} />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{positions.map((p, i) =>
          <line key={i} x1={p.x} y1={p.y} x2={p.side} y2={p.level} stroke="#0d222c" strokeWidth="1.1" vectorEffect="non-scaling-stroke" />)}</svg>
        {positions.map((p, i) => <div key={i}><i style={{ left:`${p.x}%`, top:`${p.y}%` }} /><b style={{ left:`${p.side}%`, top:`${p.level}%` }}>{i + 1}</b></div>)}
      </div></div>
      <div>{pins.map((t, i) => <div className="ps-hint" key={i}><b>{i + 1}</b><span>{t[4].split(/(?<=\.)\s+/).filter(s => !normalize(s).includes(normalize(t[2]))).join(' ') || t[4]}</span></div>)}</div>
    </div>
    <div className="ps-key">{paperOrder(plan).map((s, i) => <span key={s}><b>{letter(i)})</b> {lesson.terms[s][2]}</span>)}</div>
    <h3>4. {check.title}</h3>
    <div>{expand(plan, check.prompt)}</div>
    {check.id === 'proof' && <div>İlk görüşünü düşün. Sonra aşağıdaki ders kartını oku ve şeride yalnızca son yanıtını işle.</div>}
    {check.id === 'source' && <div className="ps-reference"><b>Kaynak kartı:</b> {pins[0][2]} · {pins[0][3]} — {pins[0][4]}</div>}
    <Source lesson={lesson} />
    {check.options.map((o, i) => <div className="ps-opt" key={i}><b>{letter(i)})</b> {expand(plan, o)}</div>)}
    {check.id === 'proof' && <div className="ps-reference"><b>Ders kartı:</b> {check.reason}</div>}
    <h3>Ailece anlatın</h3><div>Üç yapının yerini ve görevini sırayla birbirinize anlatın. Her yapı için “Anlattık” ya da yeniden çalışmak isterseniz “Tekrar” dairesini doldurun.</div>
    <div className="ps-instruction"><b>Yanıt şeridi</b> · İsim yazmayın. Koyu kalem kullanın. Sınıf özetine katılmak istemediğiniz bölümü boş bırakın.</div>
    <div className="ps-frame"><Strip plan={plan} code={code} /></div>
  </div></article>
}

function Review({ plan, code, scan, reset, close, refresh }: SheetProps & {
  scan: Scan; reset: () => void; close: () => void; refresh: () => Promise<void>
}) {
  const { slots, lesson, check } = plan
  const order = paperOrder(plan)
  const [marks, setMarks] = useState(scan.marks)
  const [student, setStudent] = useState(() => scan.marks.slice(0, 4).some(v => v !== -1) || scan.marks.every(v => v === -1))
  const [family, setFamily] = useState(() => scan.marks.slice(4).some(v => v !== -1))
  const [status, setStatus] = useState<'ready' | 'saving' | 'saved' | 'error'>('ready')
  const [id] = useState(crypto.randomUUID.bind(crypto)), [home] = useState(crypto.randomUUID.bind(crypto))
  const submitted = status === 'saved', saving = status === 'saving'
  const included = (r: number) => r < 4 ? student : family
  const missing = marks.some((v, r) => included(r) && v < 0)
  const answers = marks.slice(0, 4).map((v, i) => i < 3 ? order[v] : v)
  const correct = [...slots, check.correct]
  const problems = scan.marks.some((v, i) => included(i) && v === -2 && marks[i] < 0)
  async function confirm() {
    if (missing || !(student || family) || saving || submitted) return
    if (!code) { setStatus('saved'); return }
    setStatus('saving')
    try {
      const familyInput = { id: home, answers: marks.slice(4) }
      await api('classroom', 'PUT', student ? { id, code, family: false, answers, home: family ? familyInput : undefined }
        : { ...familyInput, code, family: true })
      await refresh()
      setStatus('saved')
    } catch { setStatus('error') }
  }
  const group = (first: number, enabled: boolean, toggle: (v: boolean) => void) => <section className="ps-group">
    <button className="ps-include" role="checkbox" aria-checked={enabled} disabled={status !== 'ready'} onClick={() => toggle(!enabled)}>
      {first ? <HeartHandshake /> : <GraduationCap />}{first ? 'Aile yanıtı' : 'Öğrenci yanıtı'}<i>{enabled && <Check />}</i>
    </button>
    {enabled && hoops.slice(first, first ? 7 : 4).map((row, j) => {
      const r = j + first
      return <div className={'ps-row' + (marks[r] < 0 && scan.strip ? ' ps-unread' : '')} role="group" aria-label={`${first ? 'Aile' : 'Öğrenci'} ${j + 1}`} key={r}>
        <b>{j + 1}</b>{row.map((_, c) => <button key={c} aria-pressed={marks[r] === c} disabled={status !== 'ready'}
          onClick={() => setMarks(marks.map((m, k) => k !== r ? m : m === c ? -1 : c))}>{first ? c ? 'Anlattık' : 'Tekrar' : letter(c)}</button>)}
      </div>
    })}
  </section>
  return <>
    <section className="ps-window ps-review"><div>
      <div className="ps-crop">{scan.strip ? <img src={scan.strip} alt="Fotoğraftan okunan yanıt şeridi" /> : <Strip plan={plan} code={code} marks={marks} />}</div>
      <div className="ps-legend"><h3>1–3. Yapıları tanı</h3>
        {order.map((s, i) => <div key={s}><b>{letter(i)}</b>{lesson.terms[s][2]}</div>)}
        <h3>4. {check.title}</h3>{check.options.map((v, i) => <div key={v}><b>{letter(i)}</b>{expand(plan, v)}</div>)}
      </div>
    </div></section>
    <section className="ps-panel">
      {submitted ? <div className="ps-result" role="status">
        <CheckCircle2 /><h2>{code ? 'Sınıf özetine eklendi' : 'Deneme tamamlandı'}</h2>
        <p>{code ? 'Yalnızca onayladığınız seçimler kaydedildi.' : 'Bu deneme sınıf sonuçlarına eklenmedi.'}</p>
        {student && <div><h3>Öğrenci · {answers.filter((v, i) => v === correct[i]).length} / 4 doğru</h3>
          {correct.map((v, i) => <p key={i}>{i + 1}. {letter(marks[i])} · {v === answers[i] ? 'Doğru' : 'Doğru seçenek: ' + letter(i === 3 ? v : order.indexOf(v))}</p>)}</div>}
        {family && <div><h3>Aile çalışması</h3><p>{marks.slice(4).includes(0) ? `Tekrar isteği: ${slots.filter((_, i) => !marks[i + 4]).map(s => lesson.terms[s][2]).join(', ')}` : 'Üç yapıyı da anlattılar.'}</p></div>}
        <button className="cl-main" onClick={reset}><FileScan /> Başka kâğıt oku</button>
        <button className="cl-link" onClick={close}>{code ? 'Sınıf özetine dön' : 'Planlayıcıya dön'}</button>
      </div> : <>
        <div className="ps-line"><h2>{scan.strip ? 'İşaretleri kontrol edin' : 'Yanıtları girin'}</h2>
          <button className="cl-link" disabled={saving} onClick={reset}><ArrowLeft /> Geri</button></div>
        <p>{code ? 'Yalnızca seçili bölümler sınıf özetine eklenir.' : 'Deneme yanıtları kaydedilmez.'}</p>
        {scan.unbound && <p className="ps-alert">Kodsuz kâğıt. Bu sınıfa ait olduğunu kontrol edin.</p>}
        {group(0, student, setStudent)}{group(4, family, setFamily)}
        {status === 'error' ? <p role="alert" className="ps-alert">Kayıt doğrulanamadı. Bağlantınızı kontrol edip tekrar deneyin.</p> :
          <small role="status">{!student && !family ? 'En az bir bölüm seçin.' : problems ? 'Silik veya çift işaret var. Emin olmadığınız satırı öğrenciyle kontrol edin.' : missing ? 'Her satırda bir seçim yapın veya boş bölümü kapatın.' : 'Onaylamadan önce kâğıtla karşılaştırın.'}</small>}
        <button className="cl-main" disabled={missing || !(student || family) || saving} onClick={confirm}>
          {saving ? <LoaderCircle className="animate-spin" /> : <Check />}{status === 'error' ? 'Yeniden dene' : code ? 'Sınıf özetine ekle' : 'Sonucu gör'}
        </button>
      </>}
    </section>
  </>
}

type Props = SheetProps & { close: () => void; publish: () => void; refresh: () => Promise<void> }
export default function PaperReader({ plan, code, close, publish, refresh }: Props) {
  const ref = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), file = useRef<HTMLInputElement>(null)
  const camera = useCamera(), { stream } = camera
  const [scan, setScan] = useState<Scan>()
  const [working, setWorking] = useState(false), [error, setError] = useState('')
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useLayoutEffect(() => {
    if (stream && video.current) video.current.srcObject = stream
    ref.current?.querySelector('.ps-body')?.scrollTo(0, 0)
  }, [stream, scan])
  function capture(source: HTMLVideoElement | HTMLImageElement) {
    try {
      const result = readSheet(source, plan, code)
      if (result.marks.every(v => v === -1)) throw new Error('Şerit boş görünüyor. Daireleri koyu kalemle doldurup yeniden deneyin.')
      setScan(result); setError(''); camera.close()
    } catch (e) { setError(e instanceof Error ? e.message : 'Şerit okunamadı.') }
  }
  async function photo(image: File) {
    const url = URL.createObjectURL(image)
    setError(''); setWorking(true)
    try {
      const img = new Image()
      img.src = url; await img.decode()
      if (ref.current) capture(img)
    } catch { setError('Fotoğraf açılamadı. JPG veya PNG biçiminde bir fotoğraf seçin.') }
    finally { URL.revokeObjectURL(url); setWorking(false) }
  }
  return <dialog className="ps-dialog" aria-label="Kâğıttan katılım" ref={ref} onCancel={e => { e.stopPropagation(); close() }}>
    <header><div className="ps-icon"><FileScan /></div><div><h2>Kâğıttan katılım</h2><small>{plan.lesson.title}</small></div>
      <button className="cl-outline" aria-label="Formu yazdır" title="Yazdır veya PDF olarak kaydet" onClick={() => window.print()}><Printer /><b>Yazdır</b></button>
      <button className="icon-btn" aria-label="Kâğıt okuyucuyu kapat" onClick={close}><X /></button>
    </header>
    <div className="ps-body scroll-area">
      {scan ? <Review plan={plan} code={code} scan={scan} close={close} reset={() => setScan(undefined)} refresh={refresh} /> : <>
        {stream ? <div className="ps-view"><video ref={video} muted playsInline autoPlay aria-label="Kâğıt kamerası" /></div> :
          <section className="ps-window ps-preview"><div><Worksheet plan={plan} code={code} /></div></section>}
        <section className="ps-panel">
          <span className="ps-label">{code ? `Sınıf · ${spaced(code)}` : 'Kodsuz deneme'}</span>
          {stream ? <><h2>Yanıt şeridini kadraja alın</h2><p>Dört köşe karesi ve alttaki çizgiler görünsün. Kâğıdı düz tutun, gölge ve yansımadan kaçının.</p></> : <>
            <h2>Tek cihazla tüm sınıf</h2>
            <ol><li>Çalışma kâğıdını yazdırın. Öğrencilerin telefona veya internete ihtiyacı yok.</li>
              <li>Öğrenciler her satırda bir daire doldursun. Aile bölümü isteğe bağlı.</li>
              <li>Yanıt şeridini okutun. İşaretleri kontrol edin ve onaylayın.</li></ol>
          </>}
          {(error || camera.message) && <p role="alert" className="ps-alert">{error || camera.message}</p>}
          {stream ? <div className="ps-buttons"><button className="cl-main" onClick={() => capture(video.current!)}><ScanLine /> Şeridi oku</button>
            <button className="cl-outline" onClick={() => { camera.close(); setError('') }}>Kamerayı kapat</button>
            {camera.canFlip && <button className="cl-outline" aria-label="Kamerayı değiştir" disabled={camera.loading} onClick={() => { setError(''); void camera.open(!camera.front) }}><RefreshCw /></button>}</div> : <>
            <input hidden type="file" accept="image/*" aria-label="Yanıt şeridi fotoğrafı" ref={file} onChange={e => {
              const image = e.target.files?.[0]; e.target.value = ''; if (image) void photo(image)
            }} />
            <div className="ps-buttons"><button className="cl-main" disabled={working || camera.loading} onClick={() => { setError(''); void camera.open() }}>
              {camera.loading ? <LoaderCircle className="animate-spin" /> : <Camera />} Kamerayla tara</button>
              <button className="cl-outline" disabled={working || camera.loading} onClick={() => file.current?.click()}>{working ? <LoaderCircle className="animate-spin" /> : <ImagePlus />} Fotoğraf seç</button>
            </div>
            <button className="cl-link" disabled={working} onClick={() => {
              camera.close(); setError(''); setScan({ strip:'', unbound:false, marks:hoops.map(() => -1) })
            }}><PenLine /> Yanıtları elle gir</button>
            {!code && <div className="ps-draft">Denemeler kaydedilmez. Yanıtları toplamak için önce <button className="cl-link" onClick={publish}>sınıf kodu oluşturun</button>.</div>}
          </>}
          <small className="ps-privacy"><ShieldCheck /> Görüntü bu cihazda işlenir. Fotoğraf kaydedilmez veya sunucuya gönderilmez.</small>
        </section>
      </>}
    </div>
  </dialog>
}
