import { useEffect, useRef, useState, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowRight,
  BookOpen,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CircleX,
  Columns2,
  Copy,
  Download,
  FileDown,
  GraduationCap,
  Hand,
  HeartPulse,
  Image,
  Keyboard,
  Layers3,
  Lightbulb,
  Link2,
  LoaderCircle,
  Minus,
  MousePointer2,
  Plus,
  Rotate3D,
  RotateCcw,
  Ruler,
  ScanFace,
  ScanLine,
  Search,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Trophy,
  Unlink2,
  Video,
  X,
} from 'lucide-react'
import { pairLink, type PairView, type Structure, type System } from '../lib/atlas'
import { lookup, stepResult } from '../lib/lookup'
import { lessonsFor, shuffle, type Lesson } from '../lib/academy'
import type { Meta } from '../lib/geometry'
import type { Hit } from '../lib/picking'
import type { Camera } from './Camera'
import { Badge, CompareButton, DepthSelect, Facts, PulseButton, SaveButton } from './Panels'
import { ReadAloud, StructureAudio } from './ReadAloud'
import { Model, type View } from './Model'
import { useSize } from '../lib/media'
import { useAccess } from '../lib/access'

function Dialog({
  close,
  title,
  children,
  kind = '',
}: {
  close: () => void
  title: string
  children: ReactNode
  kind?: string
}) {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const root = panel.current
    root?.focus()
    function key(e: KeyboardEvent) {
      if (e.key !== 'Tab' || !root || !root.contains(e.target as Node)) return
      const focusable = Array.from(root.querySelectorAll<HTMLElement>(
        'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),summary',
      )).filter(el => !el.closest('[inert]') && el.getClientRects().length)
      if (!focusable.length) return
      if (e.shiftKey && (document.activeElement === focusable[0] || document.activeElement === root)) {
        e.preventDefault()
        focusable[focusable.length - 1].focus()
      } else if (!e.shiftKey && document.activeElement === focusable[focusable.length - 1]) {
        e.preventDefault()
        focusable[0].focus()
      }
    }
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('keydown', key)
      prev?.focus()
    }
  }, [])
  return (
    <div
      className="modal-bg"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div
        ref={panel}
        className={'modal scroll-area ' + kind}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.stopPropagation(); close() }
        }}
      >
        <button className="icon-btn x-dialog" aria-label="Pencereyi kapat" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </div>
  )
}
export function CameraDialog({
  close,
  camera,
  enter,
  atlas = close,
}: {
  close: () => void
  camera: Camera
  enter: () => void
  atlas?: () => void
}) {
  const [consent, setConsent] = useState(false)
  return (
    <Dialog close={close} title="Kamera ile keşfet" kind="camera-dialog">
      <span className="modal-icon">
        <ScanFace />
      </span>
      <h2>Kamera ile keşfet</h2>
      <p>
        Kişiyi önden, başı, omuzları ve kalçası kadraja girecek şekilde görüntüleyin. Model vücudu otomatik
        takip eder. Ekrana dokunmak modeli kaydırmaz.
      </p>
      <div className="privacy-box">
        <ShieldCheck />
        <div>
          <strong>Görüntü cihazınızda kalır</strong>
          <p>
            Video kaydedilmez veya sunucuya gönderilmez. Anatomik hizalama yaklaşık bir eğitim görselidir;
            tanı için kullanılmaz.
          </p>
        </div>
      </div>
      <label className="consent">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
        <span>Kamerada görünecek kişinin onayını aldım.</span>
      </label>
      {camera.message && (
        <div className="form-error" role="alert">
          {camera.message}
        </div>
      )}
      <button
        className="primary w-full"
        disabled={!consent || camera.loading}
        onClick={async () => {
          if (await camera.open()) enter()
        }}
      >
        {camera.loading ? <LoaderCircle className="animate-spin" /> : <Video />}
        {camera.loading ? 'Kamera bekleniyor…' : camera.message ? 'Yeniden Dene' : 'Kamerayı Başlat'}
      </button>
      <button
        className="sample-link"
        onClick={() => {
          camera.sample()
          enter()
        }}
      >
        <Image size={18} />
        Örnek görüntüyle dene
        <ArrowRight size={16} />
      </button>
      <button className="sample-link" onClick={atlas}><Box size={18} />Kamerasız atlasla devam et</button>
    </Dialog>
  )
}
export function Guide({
  close,
  isTSM,
  tsm,
  toggle,
}: {
  close: () => void
  isTSM: boolean
  tsm: boolean
  toggle: () => void
}) {
  return (
    <Dialog close={close} title={isTSM ? 'TSM modu' : 'Atlas rehberi'} kind="guide-dialog">
      <span className="modal-icon">{isTSM ? <ShieldCheck /> : <BookOpen />}</span>
      <h2>{isTSM ? 'TSM modu' : 'Atlas rehberi'}</h2>
      <p>
        Toplum Sağlığı Merkezi (TSM) eğitimleri için sade Türkçe açıklamalar ve organların görevlerini anlatan
        bilgi kartları.
      </p>
      <div className="tsm-control">
        <ShieldCheck size={20} />
        TSM eğitim modu
        <button
          className="toggle ml-auto"
          aria-label="TSM eğitim modu"
          role="switch"
          aria-checked={tsm}
          onClick={toggle}
        >
          <span />
        </button>
      </div>
      {isTSM ? (
        <div className="tsm-text">
          <h3>Mahremiyet ve kullanım</h3>
          <p>
            Kamera için önce izin alın. Vücut takibi tarayıcıda yapılır. Görüntüler, kişi bilgileri ve vücut
            noktaları saklanmaz. Görünüm tercihleriniz, kaydettiğiniz yapıların kodları ve çalışma ilerlemeniz anonim bir
            tarayıcı anahtarıyla tutulur.
          </p>
          <p>
            Bu eğitim modu resmî kurum onayı, tıbbi cihaz sertifikası veya sağlık bilgi sistemleriyle
            entegrasyon anlamına gelmez.
          </p>
        </div>
      ) : (
        <div className="tips">
          <div><HeartPulse /><p><b>Kalp rotası (K)</b> ile kalbin iç yapılarını inceleyin ve klinik vakayı çözün. Seçili yapının bilgi kartında <b>YZ’ye sor (Y)</b> ile kaynaklı ders açıklamalarına ulaşın.</p></div>
          <div><Keyboard /><p><b>Hafif atlas</b> kamera veya 3D model yüklemeden çalışır. <b>Aa</b> yazıyı büyütür. Tab ve Shift+Tab ile gezin, Enter ile seçin, Esc ile pencereyi kapatın. Bağlantı kesilirse yüklü metinler ve yerel asistan kullanılabilir. Yanıtlar eşitlenene kadar sekmeyi açık tutun.</p></div>
          <div>
            <Search />
            <p>
              Türkçe veya Latince arayın. <b>Atlas</b> ile yapıları, <b>Akademi</b> ile ders ve terimleri süzün.
              Sonuçlarda ↑ ve ↓ ile gezinin, <b>Enter</b> ile seçin. Yazım hatalarında yakın eşleşmeleri kontrol edin.
            </p>
          </div>
          <div>
            <Layers3 />
            <p>
              Sistem adına dokunarak tek katmanı inceleyin. Göz simgesiyle katmanları birleştirin. <b>Tümü</b>{' '}
              ana çizime döner.
            </p>
          </div>
          <div>
            <Rotate3D />
            <p>
              Ön kesitten 3D modele geçmek için sürükleyin. Parmağınızla kıstırarak veya fare tekerleğiyle
              yakınlaştırın.
            </p>
          </div>
          <div>
            <Hand />
            <p>
              El aracı yalnızca 3D atlasta çalışır. Kamerada model vücuda sabitlenir ve takip kaybolursa
              gizlenir. <b>Dondur</b> ile görüntüyü kaydetmeden inceleyin. Kamera açık kalır.
              Devam etmek için <b>Canlıya dön</b> seçeneğine dokunun.
            </p>
          </div>
          <div>
            <MousePointer2 />
            <p>
              Etiket dilini <b>TR</b> (Türkçe) ve <b>LAT</b> (Latince) düğmeleriyle veya <b>D</b> tuşuyla
              değiştirin. Etiket olmasa da modelin üzerine dokunun. Üst üste gelen yapılara bilgi kartındaki
              <b> Bu noktada</b> listesinden geçebilirsiniz. Sistem adının yanındaki sayı tüm yapıları listeler.
            </p>
          </div>
          <div>
            <Target />
            <p>
              <b>Odak</b> ile seçtiğiniz yapıyı tek başına görün. Aynı sistemdeki yapılar arasında geçmek için
              ekrandaki oklara dokunun veya klavyede ↑ ve ↓ tuşlarını kullanın. Katmanlara dönmek için
              <b> Odak</b> düğmesine tekrar dokunun.
            </p>
          </div>
          <div>
            <Columns2 />
            <p>Arama sonuçlarında veya Kaydedilenler’de <b>İki yapıyı karşılaştır</b> ile iki yapı seçin.
              İlk yapı seçiliyken diğerini arayabilirsiniz. Karşılaştırmada bir adı seçerek yapıyı değiştirin.
              <b> Ayır</b> ile her modeli ayrı döndürüp yakınlaştırın. <b>Bağla</b> ile iki modeli de son kullandığınız görünüme getirin.
              <b> Ortak ölçek</b> açıkken boyut oranını korumak için iki model birlikte yakınlaşır.
              <b> Paylaş</b> ile aynı görünümü başka bir cihazda açın, QR kodlu çalışma kartını veya cevap anahtarlı 7 soruluk testi indirin.
              <b> İkili test</b> ile bu iki yapıyı Türkçe ve Latince adlarından tanımayı deneyin.</p>
          </div>
          <div>
            <ScanLine />
            <p>
              <b>Kesit Laboratuvarı</b> ile vücutta veya tek bir yapıda düzlem seçin. <b>Serbest kes</b> ile
              modelin üzerinden çizgi çekin. Düzlemi karşıdan incelemek için <b>2D Kesit</b> seçeneğine dokunun.
            </p>
          </div>
          <div>
            <Target />
            <p><b>Yerini bul</b> ile üst gövdede veya bir organın iç görünümünde çalışın. Görseldeki noktaya
              dokunun veya numarasını tuşlayın. Görseli değiştirseniz bile bu turdaki yanıtlarınız korunur.</p>
          </div>
          <div>
            <GraduationCap />
            <p>
              <b>Kendini Sına</b> açık sistemlerle veya kaydedilen yapılarla başlar. <b>Test ayarları</b> ile
              konuyu, terim dilini ve soru sayısını seçin. Karışık testte Türkçe ve Latince sorular dönüşümlü gelir.
              <b> Dinle</b> ile soruyu, seçenekleri ve yanıtladıktan sonra açıklamayı dinleyin.
              Yanlış yanıttan sonra <b>Karşılaştır</b> ile seçtiğiniz yapıyı doğru yanıtın yanında inceleyin.
              Test sonunda tüm yanlışlarınızı sırayla gözden geçirebilirsiniz.
            </p>
          </div>
          <div className="keycaps">
            <kbd>/</kbd> Ara <kbd>O</kbd> Odak <kbd>R</kbd> Sıfırla <kbd>L</kbd> Etiketler <kbd>F</kbd> Tam ekran
          </div>
        </div>
      )}
      <div className="source-note">
        Bu atlas yalnızca eğitim amaçlıdır, kişiye özgü bir tıbbi görüntü değildir. Tanı ve tedavi için
        kullanılamaz.
      </div>
      <details>
        <summary>Model kaynakları ve lisans</summary>
        <p>
          <a
            href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html"
            target="_blank"
            rel="noreferrer"
          >
            BodyParts3D
          </a>
          , © The Database Center for Life Science licensed under{' '}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC Attribution 4.0 International
          </a>
          . Gruplama, renklendirme, ölçekleme ve sadeleştirme uygulanmış{' '}
          <a href="/atlas/body.bin" download>
            uyarlanmış model
          </a>{' '}
          aynı lisansla sunulur. Mitsuhashi ve ark.,{' '}
          <a href="https://doi.org/10.1093/nar/gkn613" target="_blank" rel="noreferrer">
            BodyParts3D: 3D structure database for anatomical concepts
          </a>
          .
        </p>
        <p>
          Ön kesit ve organ illüstrasyonları temsili eğitim görselleridir. Tiroid, omurilik, göz yüzeyi ve kulak kemikçikleri şematik olarak
          modellenmiştir. Kamera takibi: MediaPipe Pose Landmarker.
        </p>
      </details>
      <button className="primary w-full mt-6" onClick={close}>
        <Check size={18} />
        Anladım
      </button>
    </Dialog>
  )
}
function useModelControls(showImage = false, initial?: PairView['left']) {
  const { lite } = useAccess()
  const [yaw, turn] = useState(initial?.yaw ?? 0),
    [pitch, tilt] = useState(initial?.pitch ?? 0),
    [zoom, scale] = useState(initial?.zoom ?? 1)
  const [illustration, setIllustration] = useState(showImage || lite)
  function reset() { turn(0); tilt(0); scale(1) }
  return { yaw, turn, pitch, tilt, zoom, scale, illustration, setIllustration, reset }
}
type Controls = ReturnType<typeof useModelControls>
function ModelMode({ illustration, setIllustration }: Controls) {
  return <div className="mode-switch">
    <button className={!illustration ? 'on' : ''} aria-pressed={!illustration} onClick={() => setIllustration(false)}>3D Model</button>
    <button className={illustration ? 'on' : ''} aria-pressed={illustration} onClick={() => setIllustration(true)}>Görsel</button>
  </div>
}
function ModelTools({ turn, reset, scale, zoom }: Controls) {
  return <div className="isolate-ctrl">
    <button aria-label="Uzaklaştır" disabled={zoom <= 0.5} onClick={() => scale(s => Math.max(0.5, s / 1.17))}><Minus /></button>
    <button aria-label="Döndür" onClick={() => turn(n => n + Math.PI / 4)}><Rotate3D /></button>
    <button aria-label="Sıfırla" onClick={reset}><RotateCcw /></button>
    <button aria-label="Yakınlaştır" disabled={zoom >= 3} onClick={() => scale(s => Math.min(3, s * 1.17))}><Plus /></button>
  </div>
}
export function Isolated({ part, hideName, side, selected = part, inspect, shared, relativeTo, onTap }: {
  part: Structure; hideName?: boolean; side?: Hit['side']; selected?: Structure; inspect?: (hits: Hit[]) => void
  shared?: Controls; relativeTo?: { id: string; side?: Hit['side'] }; onTap?: () => void
}) {
  const { element, width, height } = useSize<HTMLDivElement>()
  const view = useRef<View | null>(null)
  const [meta, setMeta] = useState<Meta | null>(null)
  const [missing, setMissing] = useState('')
  const local = useModelControls()
  const { yaw, turn, pitch, tilt, zoom, scale, illustration } = shared ?? local
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const moved = useRef(0)
  useEffect(() => {
    const surface = element.current?.querySelector<HTMLElement>('.drag-surface')
    if (!surface || illustration) return
    function wheel(e: WheelEvent) {
      e.preventDefault()
      const factor = Math.exp(Math.max(-.28, Math.min(.28, -e.deltaY * .0016)))
      scale(n => Math.max(.5, Math.min(3, n * factor)))
    }
    surface.addEventListener('wheel', wheel, { passive: false })
    return () => surface.removeEventListener('wheel', wheel)
  }, [element, illustration, scale])
  const span = (id: string, half?: Hit['side']) => (meta?.details[id]?.[half === 'Sol' ? 1 : 0] ?? meta?.bounds[id])?.[3] || 0.1
  // Use the larger of the two atlas extents for both orthographic projections.
  const size = Math.max(span(part.id, side), relativeTo ? span(relativeTo.id, relativeTo.side) : 0)
  const factor = (shared ? Math.min(width * 0.86, height * 0.82) : Math.min(width * 0.77, height * 0.61)) * zoom / size
  const frame = {
    x: width / 2,
    y: height * 0.49,
    sx: factor,
    sy: factor,
    roll: 0,
    yaw: yaw + (shared ? 0 : part.id === 'heart' ? -0.32 : part.id === 'aorta' ? 0.88 : 0),
    pitch,
  }
  return (
    <div className="isolate" ref={element}>
      {!shared && <ModelMode {...local} />}
      <div
        className={'drag-surface' + (onTap ? ' can-pick' : '')}
        onPointerDown={(e) => {
          if (e.button !== 0 || (illustration && !onTap) || (e.target as Element).closest('button')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          // A pinch must never count as a tap in the two-model test.
          moved.current = touches.current.size ? Infinity : 0
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
        }}
        onPointerUp={(e) => {
          if (!touches.current.delete(e.pointerId) || touches.current.size) return
          const tap = moved.current < (e.pointerType === 'touch' ? 9 : 4)
          if (tap && onTap && (illustration || view.current)) return onTap()
          if (!tap || !inspect || !view.current) return
          const rect = e.currentTarget.getBoundingClientRect()
          const hits = view.current.pick(e.clientX - rect.left, e.clientY - rect.top, e.pointerType === 'touch' ? 8 : 3)
          if (hits.length && (hits.length > 1 || hits[0].id !== selected.id || hits[0].side !== side)) inspect(hits)
        }}
        onLostPointerCapture={e => { touches.current.delete(e.pointerId) }}
        onPointerMove={(e) => {
          const last = touches.current.get(e.pointerId)
          if (!last) return
          const dx = e.clientX - last.x, dy = e.clientY - last.y
          touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
          moved.current += Math.hypot(dx, dy)
          if (illustration || ((inspect || onTap) && moved.current < (e.pointerType === 'touch' ? 9 : 4))) return
          if (touches.current.size > 1) {
            const other = Array.from(touches.current.entries()).find(([id]) => id !== e.pointerId)![1]
            const ratio = Math.hypot(other.x - e.clientX, other.y - e.clientY) / Math.max(1, Math.hypot(other.x - last.x, other.y - last.y))
            scale(n => Math.max(.5, Math.min(3, n * ratio)))
            return
          }
          turn((n) => n + dx * 0.013)
          tilt((n) => n + dy * 0.013)
        }}
      >
        {!illustration && <Model
          ready={setMeta}
          shown
          fallback={() => (shared ?? local).setIllustration(true)}
          state={{ width, height, frame, single: part.id, selected: selected.id,
            marked: selected.id !== part.id || (!!side && !meta?.details[part.id]), visible: [part.system_id], side }}
          view={view}
        />}
        {illustration && (missing === selected.id ? <div className="model-status sa-warning" role="status">
          Görsel yüklenemedi.<button onClick={() => setMissing('')}>Görseli yeniden yükle</button>
        </div> : <img alt={hideName ? 'Sorudaki anatomik yapı' : selected.name} onError={() => setMissing(selected.id)} src={selected.art || '/parts/' + selected.id + '.webp'} />)}
      </div>
      {!shared && !illustration && <ModelTools {...local} />}
    </div>
  )
}

function PairPicker({ systems, saved, other, choose, back }: {
  systems: System[]; saved: string[]; other: Structure; choose: (item: Structure) => void; back: () => void
}) {
  const [q, search] = useState(''), [scope, filter] = useState('')
  const items = systems.flatMap(s => s.structures).filter(p => p !== other &&
    (!scope || (scope === 'saved' ? saved.includes(p.id) : scope === p.system_id)))
  const { structures: matches, suggested } = lookup(q, { parts: items, systems })
  return <div className="pair-picker" onKeyDown={e => {
    if (e.key === 'Escape') { e.stopPropagation(); back() }
    else stepResult(e)
  }}>
    <h2>Yapı seç</h2>
    <div className="search-field"><Search size={18} />
      <input autoFocus value={q} spellCheck={false} enterKeyHint="search" aria-label="Karşılaştırmak için yapı ara" placeholder="Türkçe veya Latince ara"
        onChange={e => search(e.target.value)} onKeyDown={e => {
          if (!e.nativeEvent.isComposing && e.key === 'Enter' && matches[0]) choose(matches[0])
        }} />
      {q && <button aria-label="Aramayı temizle" onClick={() => search('')}><X size={16} /></button>}
    </div>
    <div className="flex items-center justify-between gap-2">
      <select aria-label="Yapıları filtrele" value={scope} onChange={e => filter(e.target.value)}>
        <option value="">Tüm sistemler</option><option value="saved">Kaydedilenler</option>
        {systems.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
      </select>
      <span role="status">{suggested ? `${matches.length} yakın eşleşme` : `${matches.length} yapı`}</span>
    </div>
    <div className="pair-options scroll-area" key={scope + ':' + q}>
      {matches.map(p => <button className="ac-hit" key={p.id} onClick={() => choose(p)}>
        <img loading="lazy" src={p.art || `/parts/${p.id}.webp`} alt="" />
        <span><b>{p.name}</b><em lang="la">{p.latin}</em></span><ChevronRight size={15} />
      </button>)}
      {!matches.length && <p role="status">Bu seçimle eşleşen başka yapı yok.</p>}
    </div>
  </div>
}

type Review = {
  answer: Structure; latin: boolean; results: boolean; question: number
  step: number; count: number; move: (step: number) => void
}

function PairTools({ controls, relative, toggle, separate, children }: {
  controls: Controls; relative: boolean; toggle: () => void; separate?: boolean; children?: ReactNode
}) {
  return <div className={'pair-tools' + (controls.illustration ? ' flat-pair' : separate ? ' separate-tools' : '')}>
    {controls.illustration ? <span>Görseller ölçekli değildir.</span> : <>
      {separate ? <span role="status">{relative ? 'Açılar ayrı, yakınlaştırma ortak.' : 'Her modeli ayrı ayrı döndürüp yakınlaştırın.'}</span> : <>
        <span>{relative ? 'Boyutlar atlas modelindeki oranlara göredir.' : 'Birlikte döndürmek için sürükleyin.'}</span>
        <ModelTools {...controls} />
      </>}
      <button aria-pressed={relative} onClick={toggle} title="Modellerin göreli boyutlarını göster">
        <Ruler size={16} /> Ortak ölçek {relative && <Check size={14} />}
      </button>
    </>}
    {children}
  </div>
}

// This short drill has its own score and camera, even inside a quiz review.
function PairPractice({ pair, half, images, scaled, back }: {
  pair: Structure[]; half: (p: Structure) => Hit['side']; images: boolean; scaled: boolean; back: () => void
}) {
  function deal() {
    return shuffle(pair.flatMap(part => {
      const models = shuffle(pair)
      // Each structure is the correct choice on both sides, once in each language.
      return [{ part, models, latin: false }, { part, models: [...models].reverse(), latin: true }]
    }))
  }
  const [deck, setDeck] = useState(deal)
  const [picks, setPicks] = useState<Structure[]>([])
  const [index, setIndex] = useState(0)
  const [relative, setRelative] = useState(scaled)
  const controls = useModelControls(images)
  const body = useRef<HTMLDivElement>(null)
  const { part, models, latin } = deck[index]
  const answer = picks[index]
  const score = picks.filter((p, i) => p === deck[i].part).length
  const done = picks.length === deck.length
  function choose(item: Structure) {
    if (!answer) setPicks([...picks, item])
  }
  function next() {
    if (done) { setDeck(deal()); setPicks([]); setIndex(0) }
    else setIndex(index + 1)
    controls.reset()
    body.current?.scrollTo(0, 0)
    body.current?.focus({ preventScroll: true })
  }
  return <div className="contents" onKeyDown={e => {
    if (!answer && !e.repeat && !e.altKey && !e.metaKey && !e.ctrlKey && /^[ab]$/i.test(e.key)) {
      e.preventDefault()
      choose(models[e.key.toLowerCase() === 'a' ? 0 : 1])
    }
  }}>
    <Dialog title="İkili test" kind="compare-dialog pair-drill" close={back}>
      <div className="pair-head">
        <button className="review-back" onClick={back}><ChevronLeft size={17} />Geri dön</button>
        <h2 className="review-title">İkili test</h2><ModelMode {...controls} />
      </div>
      <div className="pair-body scroll-area" tabIndex={-1} ref={body}>
        <div className="drill-prompt" aria-live="polite" aria-atomic="true">
          <div className="drill-meter">
            Soru {index + 1} / {deck.length}
            {deck.map((q, i) => <i key={i} className={picks[i] ? picks[i] === q.part ? 'hit' : 'miss' : i === index ? 'current' : ''} />)}
            <CircleCheck size={16} />{score} doğru
          </div>
          <p>{latin ? 'Latince' : 'Türkçe'} adı{!answer && ' verilen modeli seç.'}</p>
          <h2 lang={latin ? 'la' : 'tr'}>{latin ? part.latin : part.name}</h2>
        </div>
        <div className="pair-grid">
          {models.map((m, i) => <Isolated key={i} shared={controls} part={m} side={half(m)} hideName={!answer}
            onTap={!answer ? () => choose(m) : undefined}
            relativeTo={relative ? { id: models[1-i].id, side: half(models[1-i]) } : undefined} />)}
          {models.map((m, i) => {
            const letter = i ? 'B' : 'A'
            const status = !answer ? '' : m === part ? 'hit' : m === answer ? 'miss' : ''
            return <button key={letter} className={'drill-choice ' + status} disabled={!!answer}
              aria-keyshortcuts={letter} onClick={() => choose(m)}>
              <b>{letter}</b>
              {answer ? <strong>{m.name}<em lang="la">{m.latin}</em></strong> : 'Bu modeli seç'}
              {status === 'hit' ? <CircleCheck aria-label="Doğru yanıt" /> : status === 'miss' && <CircleX aria-label="Yanıtın" />}
            </button>
          })}
        </div>
        <PairTools controls={controls} relative={relative} toggle={() => setRelative(!relative)} />
        <div className="drill-footer">
          {answer ? <>
            <div role="status">
              <strong className={answer === part ? 'text-teal-700' : 'text-rose-700'}>
                {answer === part ? 'Doğru!' : `Doğru yanıt: ${part === models[0] ? 'A' : 'B'}`}
              </strong>
              {done ? <p>İkili test tamamlandı: {score} doğru, {deck.length - score} yanlış.</p> : <p>{part.summary}</p>}
            </div>
            <button className="primary" autoFocus onClick={next}>
              {done ? <><RotateCcw />Yeniden dene</> : <>Sonraki soru<ArrowRight /></>}
            </button>
          </> : <>
            <span><Keyboard size={17} />A veya B tuşuyla da seçebilirsin.</span>
            <span className="drill-touch"><Hand size={17} />{controls.illustration
              ? 'Yanıtlamak için görsele dokun.' : 'Döndürmek için sürükle, seçmek için dokun.'}</span>
          </>}
        </div>
      </div>
    </Dialog>
  </div>
}

type PairFormat = 'png' | 'pdf'
async function downloadPairCard(pair: Structure[], systems: System[], qr: SVGSVGElement, format: PairFormat, url: string) {
  const art = await Promise.all([...pair.map(p => p.art || `/parts/${p.id}.webp`), '/favicon.svg'].map(async src => {
    const img = new window.Image()
    img.src = src
    await img.decode()
    return img
  }))
  await document.fonts.ready
  const page = document.createElement('canvas')
  page.width = 1600
  page.height = 1420
  const ctx = page.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  const ink = '#19283a', teal = '#007e74', muted = '#53687a'
  const sans = '"Inter Variable", sans-serif', display = '"Manrope Variable", sans-serif'
  function box(x: number, y: number, w: number, h: number, r: number, color = '#fff') {
    ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = color; ctx.fill()
  }
  function text(value: string, x: number, y: number, font: string, color = ink, align: CanvasTextAlign = 'left', max = 1500) {
    ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle'
    ctx.fillText(value, x, y, max)
  }
  const credit = 'Uyarlanmış 3D model: BodyParts3D © The Database Center for Life Science · CC BY 4.0 · creativecommons.org/licenses/by/4.0'
  const disclaimer = 'Görseller ölçekli değildir. Yalnızca eğitim amaçlıdır.'
  const systemName = (part: Structure) => systems.find(s => s.id === part.system_id)!.title
  function illustration(img: HTMLImageElement, x: number, y: number) {
    const scale = Math.min(604 / img.naturalWidth, 348 / img.naturalHeight)
    const w = img.naturalWidth * scale, h = img.naturalHeight * scale
    ctx.drawImage(img, x - w / 2, y - h / 2, w, h)
  }
  // Render the exact share code at an integer module size, including its white border.
  function drawCode(x: number, y: number) {
    box(x, y, 252, 252, 24)
    const cells = qr.viewBox.baseVal.width, unit = Math.floor(252 / cells)
    const inset = Math.round((252 - cells * unit) / 2)
    ctx.save(); ctx.translate(x + inset, y + inset); ctx.scale(unit, unit)
    for (const path of qr.querySelectorAll('path')) {
      ctx.fillStyle = path.getAttribute('fill')!
      ctx.fill(new Path2D(path.getAttribute('d')!))
    }
    ctx.restore()
  }
  function save(blob: Blob, suffix: string) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `AnatomiAR-${pair[0].id}-${pair[1].id}${suffix}`
    a.click()
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10000)
  }
  if (format === 'pdf') {
    const { PDFDocument, PageSizes, PDFName, PDFString } = await import('pdf-lib')
    const pdf = await PDFDocument.create()
    pdf.setTitle('AnatomiAR · İki yapıyı tanı')
    pdf.setAuthor('AnatomiAR')
    const [width, height] = PageSizes.A4
    page.height = Math.round(page.width * height / width)
    ctx.imageSmoothingQuality = 'high'
    const rule = (x: number, y: number, w: number) => box(x, y, w, 2, 1, '#b6c8d0')
    function prompt(n: number, x: number, y: number, label: string) {
      box(x, y - 25, 50, 50, 15, '#e1f7f3')
      text(String(n), x + 25, y, `750 28px ${sans}`, teal, 'center')
      text(label, x + 70, y, `650 33px ${sans}`)
    }
    // A teacher can print just page one. Only the key links back to the labelled atlas.
    for (const key of [false, true]) {
      box(0, 0, page.width, page.height, 0)
      ctx.drawImage(art[2], 84, 79, 66, 66)
      text('AnatomiAR', 168, 114, `800 46px ${display}`)
      text(key ? 'Cevap anahtarı   /   2' : 'Çalışma kâğıdı   /   1', 1516, 114, `650 31px ${sans}`, teal, 'right')
      rule(84, 173, 1432)
      text(key ? 'Cevaplarını kontrol et' : 'İki yapıyı tanı', 84, 258, `800 65px ${display}`)
      if (key) text('Her doğru cevap 1 puan. Son soruda hem A hem B doğru olmalı.', 84, 345, `450 32px ${sans}`, muted)
      else {
        text('Ad soyad', 84, 348, `550 30px ${sans}`, muted); rule(239, 369, 505)
        text('Tarih', 806, 348, `550 30px ${sans}`, muted); rule(898, 369, 300)
        text('Puan', 1260, 348, `550 30px ${sans}`, muted); rule(1350, 369, 94)
        text('/ 7', 1516, 348, `650 32px ${sans}`, ink, 'right')
      }
      rule(84, 1450, 1432)
      prompt(7, 84, 1520, 'Her yapının ait olduğu sistemi yaz.')
      pair.forEach((part, i) => {
        const x = 84 + i * 744, letter = i ? 'B' : 'A'
        box(x, 428, 688, 466, 32, '#f2f7f8')
        box(x + 22, 450, 64, 64, 20, teal)
        text(letter, x + 54, 483, `800 38px ${display}`, '#fff', 'center')
        const hint = key || (part.fact !== 'Diğer adı' && part.fact !== 'Sistem')
        illustration(art[i], x + 344, hint ? 632 : 661)
        if (hint) text(`${part.fact}: ${part.value}`, x + 344, 852, `550 29px ${sans}`, muted, 'center', 625)
        function question(n: number, label: string, answer: string) {
          const y = 974 + (n - 1) * 161
          prompt(i * 3 + n, x, y, label)
          if (key) text(answer, x + 4, y + 70, `550 34px ${sans}`, teal, 'left', 676)
          rule(x, y + 104, 688)
        }
        question(1, 'Türkçe adı nedir?', part.name)
        question(2, 'Latince adı nedir?', part.latin)
        question(3, 'Vücudun neresinde bulunur?', part.location)
        text(letter, x, 1624, `800 34px ${display}`)
        if (key) text(systemName(part), x + 65, 1624, `550 34px ${sans}`, teal)
        rule(x + 55, 1656, 633)
      })
      if (key) {
        box(84, 1740, 1432, 294, 30, '#edf7f6')
        drawCode(105, 1761)
        text('Atlasta karşılaştır', 409, 1840, `800 43px ${display}`, teal)
        text('Aynı görünümü açmak için buraya dokun veya QR kodunu tara.', 409, 1921, `500 31px ${sans}`)
      } else {
        text('Notlarım', 84, 1760, `700 34px ${display}`)
        for (let i = 0; i < 3; i++) rule(84, 1850 + i * 90, 1432)
      }
      text(disclaimer, 84, 2120, `500 25px ${sans}`, muted)
      text(credit, 84, 2166, `450 22px ${sans}`, muted, 'left', 1432)
      const paper = pdf.addPage(PageSizes.A4)
      paper.drawImage(await pdf.embedJpg(page.toDataURL('image/jpeg', .96)), { x: 0, y: 0, width, height })
      if (key) {
        const k = width / page.width
        const link = pdf.context.obj({ Type: 'Annot', Subtype: 'Link', Border: [0, 0, 0],
          Rect: [84 * k, height - 2034 * k, 1516 * k, height - 1740 * k], A: { S: 'URI', URI: PDFString.of(url) } })
        paper.node.set(PDFName.of('Annots'), pdf.context.obj([pdf.context.register(link)]))
      }
    }
    const bytes = await pdf.save()
    return save(new Blob([new Uint8Array(bytes)], { type: 'application/pdf' }), '-test.pdf')
  }
  box(0, 0, page.width, page.height, 0, '#edf5f6')
  ctx.drawImage(art[2], 60, 40, 70, 70)
  text('Anatomi', 148, 78, `800 50px ${display}`)
  text('AR', 148 + ctx.measureText('Anatomi').width, 78, ctx.font, teal)
  text('Karşılaştırma kartı', 1536, 78, `750 38px ${display}`, muted, 'right')
  ctx.font = `800 48px ${display}`
  const titleSize = 48 * 640 / Math.max(640, ...pair.map(p => ctx.measureText(p.name).width))
  pair.forEach((part, i) => {
    const x = 64 + 752 * i, center = x + 360, img = art[i]
    box(x, 146, 720, 962, 34)
    const system = systemName(part)
    ctx.font = `650 26px ${sans}`
    box(x + 36, 180, ctx.measureText(system).width + 46, 54, 27, '#e1f7f3')
    text(system, x + 59, 208, ctx.font, teal)
    illustration(img, center, 424)
    text(part.name, center, 656, `800 ${titleSize}px ${display}`, ink, 'center', 640)
    text(part.latin, center, 710, `italic 32px ${sans}`, teal, 'center', 640)
    box(x + 40, 756, 640, 2, 1, '#deeaed')
    ctx.font = `450 30px ${sans}`
    let line = '', y = 810
    for (const word of part.summary.split(/\s+/)) {
      if (line && ctx.measureText(`${line} ${word}`).width > 640) {
        text(line, x + 40, y, ctx.font, muted)
        y += 42; line = ''
      }
      line += (line ? ' ' : '') + word
    }
    text(line, x + 40, y, ctx.font, muted)
    box(x + 40, 976, 640, 2, 1, '#deeaed')
    function fact(label: string, value: string, top: number) {
      text(label, x + 40, top, `500 26px ${sans}`, muted)
      text(value, x + 680, top, `650 27px ${sans}`, ink, 'right', 620 - ctx.measureText(label).width)
    }
    fact('Konum', part.location, 1018)
    fact(part.fact, part.value, 1065)
  })
  drawCode(64, 1140)
  text('Atlasta karşılaştır', 360, 1194, `800 40px ${display}`, teal)
  text('Kaydedilen görünümü açmak için QR kodunu tara.', 360, 1250, `500 30px ${sans}`)
  text(disclaimer, 360, 1323, `450 24px ${sans}`, muted)
  text(credit, 360, 1362, `450 20px ${sans}`, muted, 'left', 1176)
  const png = await new Promise<Blob | null>(resolve => page.toBlob(resolve, 'image/png'))
  if (!png) throw new Error('PNG oluşturulamadı.')
  save(png, '.png')
}

function PairShare({ url, pair, systems, close }: { url: string; pair: Structure[]; systems: System[]; close: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null)
  const qr = useRef<SVGSVGElement>(null)
  const [busy, setBusy] = useState<PairFormat>()
  const [failed, setFailed] = useState<PairFormat>()
  const [status, setStatus] = useState<'ready' | 'copied' | 'manual'>('ready')
  useEffect(() => { sheet.current?.showModal() }, [])
  async function download(format: PairFormat) {
    if (!qr.current || busy) return
    setBusy(format); setFailed(undefined)
    try { await downloadPairCard(pair, systems, qr.current, format, url) }
    catch { setFailed(format) }
    finally { setBusy(undefined) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(url); setStatus('copied') }
    catch { setStatus('manual') }
  }
  const payload = { url, title: `${pair[0].name} ve ${pair[1].name} · AnatomiAR` }
  return <dialog ref={sheet} className="pair-share scroll-area" aria-label="Karşılaştırmayı paylaş"
    onKeyDown={e => e.stopPropagation()} onClose={close}
    onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}>
    <div>
      <button className="icon-btn x-dialog" aria-label="Paylaşımı kapat" onClick={() => sheet.current?.close()}><X /></button>
      <h2>Karşılaştırmayı paylaş</h2>
      <div className="share-models">{pair.map(p => <div key={p.id}>
        <img src={p.art || `/parts/${p.id}.webp`} alt="" /><strong>{p.name}</strong>
      </div>)}</div>
      <QRCodeSVG ref={qr} value={url} size={200} marginSize={4} level="M" fgColor="#10343f" title="Karşılaştırma bağlantısının QR kodu" />
      <p>Bu görünümü başka bir cihazda açmak için QR kodunu tara veya bağlantıyı paylaş.</p>
      <div className="flex flex-wrap gap-2">
        <button className="primary flex-1" onClick={copy} aria-live="polite">
          {status === 'copied' ? <><Check /> Bağlantı kopyalandı</> : <><Copy /> Bağlantıyı kopyala</>}
        </button>
        {typeof navigator.share === 'function' && (navigator.canShare?.(payload) ?? true) && <button className="icon-btn" aria-label="Cihazla paylaş" title="Cihazla paylaş" onClick={async () => {
          try { await navigator.share(payload) }
          catch (err) { if (!(err instanceof DOMException && err.name === 'AbortError')) setStatus('manual') }
        }}><Share2 size={19} /></button>}
        <button className="pair-card-download" onClick={() => download('png')} aria-disabled={!!busy} aria-live="polite"
          title="Görselleri, Türkçe ve Latince adları, kısa bilgileri ve QR kodunu tek kartta indir">
          {busy === 'png' ? <><LoaderCircle className="animate-spin" size={17} /> Kart hazırlanıyor…</>
            : failed === 'png' ? <><RotateCcw size={17} /> Kart hazırlanamadı. Tekrar dene</>
            : <><Download size={17} /> Çalışma kartını indir <span>PNG</span></>}
        </button>
        <button className="pair-test-download" onClick={() => download('pdf')} aria-disabled={!!busy} aria-live="polite"
          title="Yazdırılabilir 7 soruluk test ve ayrı cevap anahtarını indir · 2 sayfa, A4">
          {busy === 'pdf' ? <><LoaderCircle className="animate-spin" size={17} /> Test hazırlanıyor…</>
            : failed === 'pdf' ? <><RotateCcw size={17} /> Test hazırlanamadı. Tekrar dene</>
            : <><FileDown size={17} /> 7 soru ve cevap anahtarı <span>PDF</span></>}
        </button>
      </div>
      {status === 'manual' && <label>Bağlantıyı seçip kopyala:
        <input value={url} readOnly autoFocus onFocus={e => e.target.select()} />
      </label>}
    </div>
  </dialog>
}

export function Comparison({ first, second, side, systems, tsm, saved, save, lessons, open, close, review, initial }: {
  first: Structure; second?: Structure; side?: Hit['side']; systems: System[]; tsm: boolean; saved: string[]; save: (id: string) => void
  initial?: PairView
  close: () => void
} & ({ review: Review; open?: never; lessons?: never } | {
  review?: never; lessons: Lesson[]; open: (part: Structure, tool: 'atlas' | 'lab-part' | 'academy' | 'surgery') => void
})) {
  const [selection, setPair] = useState(() => {
    if (second && second.id !== first.id) return [first, second]
    const peers = systems.find(s => s.id === first.system_id)!.structures
    const nearby = systems.flatMap(s => s.structures).find(p => p.id !== first.id &&
      p.location === first.location && (p.system_id === first.system_id || p.pin))
    return [first, nearby ?? peers[(peers.indexOf(first) + 1) % peers.length]]
  })
  const pair = review ? [first, review.answer] : selection
  const body = useRef<HTMLDivElement>(null)
  const [practice, setPractice] = useState(false)
  const practiceButton = useRef<HTMLButtonElement>(null)
  const [editing, edit] = useState<number | null>(null)
  const [link, setLink] = useState('')
  const [relative, setRelative] = useState(!!initial?.relative)
  const controls = useModelControls(initial?.illustration, initial?.left)
  const right = useModelControls(false, initial?.right)
  const [separate, setSeparate] = useState(!!initial?.right)
  const lastView = useRef(initial?.last ?? 0)
  // A common scale locks magnification, not the viewing angles.
  const rightView = relative ? { ...right, zoom: controls.zoom, scale: controls.scale,
    reset: () => { right.reset(); controls.scale(1) } } : right
  function toggleLink() {
    const useRight = separate && lastView.current === 1
    const from = useRight ? rightView : controls, to = useRight ? controls : right
    to.turn(from.yaw)
    to.tilt(from.pitch)
    to.scale(from.zoom)
    setSeparate(!separate)
  }
  function toggleScale() {
    if (separate) {
      const zoom = lastView.current === 1 ? rightView.zoom : controls.zoom
      controls.scale(zoom)
      right.scale(zoom)
    }
    setRelative(!relative)
  }
  const triggers = useRef<(HTMLButtonElement | null)[]>([])
  const sided = initial ? initial.side : side ? { id: first.id, side } : undefined
  const half = (p: Structure) => p.id === sided?.id ? sided.side : undefined
  function share() {
    setLink(pairLink(pair, { left: controls, right: separate ? rightView : undefined, last: lastView.current,
      relative, illustration: controls.illustration, side: sided }))
  }
  function finish(item?: Structure) {
    if (editing === null) return
    if (item && item !== pair[editing]) {
      setPair(pair.map((p, i) => i === editing ? item : p))
      if (separate) (editing === 1 ? rightView : controls).reset()
      else controls.scale(1)
    }
    edit(null)
    requestAnimationFrame(() => triggers.current[editing]?.focus({ preventScroll: true }))
  }
  function stepBy(delta: number) {
    if (!review) return
    review.move((review.step + delta + review.count) % review.count)
    controls.reset()
    right.reset()
    body.current?.scrollTo(0, 0)
  }
  if (practice) return <PairPractice pair={pair} half={half} images={controls.illustration} scaled={relative}
    back={() => { setPractice(false); requestAnimationFrame(() => practiceButton.current?.focus()) }} />
  return <Dialog title={review ? 'Yanıtları karşılaştır' : 'Yapıları karşılaştır'} kind="compare-dialog" close={editing === null ? close : () => finish()}>
    <div className="pair-head" inert={editing !== null}>
      {review ? <>
        <button className="review-back" onClick={close}><ChevronLeft size={17} />{review.results ? 'Sonuçlara dön' : 'Teste dön'}</button>
        <h2 className="review-title">Soru {review.question}</h2>
      </> : <><Columns2 size={21} /><h2><span>Yapıları </span>karşılaştır</h2></>}
      {!review && <button className="share-pair" onClick={share} aria-haspopup="dialog" aria-label="Karşılaştırmayı paylaş"
        title="Bağlantı veya QR koduyla paylaş"><Share2 size={17} /><span>Paylaş</span></button>}
      {!controls.illustration && <button className="pair-link" onClick={toggleLink}
        title={separate ? 'Son ayarladığın görünümü iki modele de uygula' : 'Modelleri ayrı ayrı kontrol et'}>
        {separate ? <Link2 size={17} /> : <Unlink2 size={16} />}{separate ? 'Bağla' : 'Ayır'}
      </button>}
      <ModelMode {...controls} />
    </div>
    <div className="pair-body scroll-area" ref={body} inert={editing !== null}>
      <div className="pair-grid">
        {pair.map((p, i) => review ? <div className="pair-name review-name" key={i}>
          <span>
            {i === 0 ? <small><CircleCheck size={15} />Doğru yanıt</small> : <small className="miss"><CircleX size={15} />Yanıtın</small>}
            <strong lang={review.latin ? 'la' : 'tr'}>{review.latin ? p.latin : p.name}</strong>
            <em lang={review.latin ? 'tr' : 'la'}>{review.latin ? p.name : p.latin}</em>
          </span>
        </div> : <button className="pair-name" key={i} ref={node => { triggers.current[i] = node }}
          onClick={() => edit(i)} aria-label={`${i + 1}. yapıyı değiştir: ${p.name}`}>
          <span><strong>{p.name}</strong><em lang="la">{half(p) && <b className="part-side" lang="tr">{half(p)}</b>}{p.latin}</em></span>
          <ChevronDown size={18} />
        </button>)}
        {pair.map((p, i) => {
          const independent = separate && !controls.illustration
          const view = independent && i === 1 ? rightView : controls
          const activate = () => { if (independent) lastView.current = i }
          return <div key={'view' + i} onPointerDownCapture={activate} onWheelCapture={activate} onClickCapture={activate}>
            <Isolated part={p} side={half(p)} shared={view}
              relativeTo={relative ? { id: pair[1-i].id, side: half(pair[1-i]) } : undefined} />
            {independent && <div className="pair-motion" role="group" aria-label={`${p.name} görünüm araçları`}>
              <ModelTools {...view} />
            </div>}
          </div>
        })}
      </div>
      <PairTools controls={controls} relative={relative} toggle={toggleScale} separate={separate}>
        <button ref={practiceButton} className="pair-start" onClick={() => setPractice(true)}
          aria-haspopup="dialog" title="Bu iki yapıyı Türkçe ve Latince adlarıyla tanı">
          <GraduationCap size={17} /> İkili test
        </button>
      </PairTools>
      <div className="pair-grid pair-info">
        {pair.map(p => <section key={p.id} aria-label={p.name}>
          <div className="flex items-center justify-between gap-1"><Badge system={systems.find(s => s.id === p.system_id)!} />
            <SaveButton saved={saved.includes(p.id)} save={() => save(p.id)} />
          </div>
          <Facts part={p} />
          <p>{tsm ? p.summary : p.detail}</p>
          {open && <div className="route-tools">
            <button onClick={() => open(p, 'atlas')}><Box /> Atlas</button>
            <button onClick={() => open(p, 'lab-part')}><ScanLine /> Kesit</button>
            {!!lessonsFor(lessons, p).length && <button onClick={() => open(p, 'academy')}><BookOpen /> Ders</button>}
            {p.theatre && <button onClick={() => open(p, 'surgery')}><HeartPulse /> Cerrahi</button>}
          </div>}
        </section>)}
      </div>
    </div>
    {review?.results && review.count > 1 && <nav className="review-nav" aria-label="Yanlış yanıtlar">
      <button onClick={() => stepBy(-1)}><ChevronLeft size={17} />Önceki</button>
      <span aria-live="polite" aria-atomic="true">{review.step + 1} / {review.count}<span className="sr-only"> · Soru {review.question}: {first.name}, yanıtın {review.answer.name}</span></span>
      <button onClick={() => stepBy(1)}>Sonraki<ChevronRight size={17} /></button>
    </nav>}
    {editing !== null && <PairPicker systems={systems} saved={saved} other={pair[1-editing]} choose={finish} back={() => finish()} />}
    {link && <PairShare url={link} pair={pair} systems={systems} close={() => setLink('')} />}
  </Dialog>
}

type QuizPlan = { scope: string; basic: boolean; language: 'tr' | 'la' | 'mixed'; count: number }

export function Quiz({
  systems, visible, savedTab, latin, tsm, close, inspect, saved, save,
}: {
  systems: System[]
  visible: string[]
  savedTab: boolean
  saved: string[]
  save: (id: string) => void
  latin: boolean
  tsm: boolean
  close: () => void
  inspect: (part: Structure) => void
}) {
  const initialScope = visible.length === systems.length ? 'all' : visible.length === 1 ? visible[0] : 'visible'
  const [plan, setPlan] = useState<QuizPlan>({ scope: savedTab && saved.length ? 'saved' : initialScope,
    basic: false, language: latin ? 'la' : 'tr', count: 5 })
  const [draft, edit] = useState<QuizPlan | null>(null)
  const settingsButton = useRef<HTMLButtonElement>(null)
  function poolFor(scope: string) {
    return systems.flatMap(s => scope === 'saved' ? s.structures.filter(p => saved.includes(p.id))
      : scope === 'all' || scope === s.id || (scope === 'visible' && visible.includes(s.id)) ? s.structures : [])
  }
  function round(config: QuizPlan) {
    const eligible = (p: Structure) => !config.basic || p.position <= 7
    const pool = poolFor(config.scope).filter(eligible)
    // Give each system a turn before drawing a second structure from a larger system.
    const deck = systems.flatMap(system => shuffle(pool.filter(p => p.system_id === system.id))
      .map((part, rank) => ({ part, system, rank })))
    return shuffle(deck).sort((a, b) => a.rank - b.rank).slice(0, config.count).map(({ part, system }, i) => {
      const others = system.structures.filter(p => p.id !== part.id && eligible(p))
      const options = shuffle([part, ...shuffle(others).slice(0, 2)])
      const latin = config.language === 'la' || (config.language === 'mixed' && i % 2 === 1)
      return { part, system, options, latin }
    })
  }
  const [questions, setQuestions] = useState(() => round(plan))
  const [answers, setAnswers] = useState<Structure[]>([])
  const [index, setIndex] = useState(0)
  const [hint, setHint] = useState(false)
  const [review, setReview] = useState<number | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const total = questions.length
  const missed = answers.flatMap((answer, i) => answer.id !== questions[i].part.id ? [i] : [])
  const page = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const panel = page.current?.closest<HTMLElement>('[role="dialog"]')
    if (!panel || answers[index] || draft) return
    panel.focus({ preventScroll: true })
    panel.scrollTop = 0
    if (!questions[index]) return
    function shortcut(e: KeyboardEvent) {
      if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.target instanceof HTMLSelectElement || !/^[abc]$/i.test(e.key)) return
      const choice = questions[index].options[e.key.toUpperCase().charCodeAt(0) - 65]
      if (choice) setAnswers([...answers, choice])
    }
    panel.addEventListener('keydown', shortcut)
    return () => panel.removeEventListener('keydown', shortcut)
  }, [questions, index, answers, draft])

  function restart(repeat: boolean, config = plan) {
    // Keep the confusing alternatives in the retry, but never rely on their letters.
    const next = repeat ? shuffle(missed).map(i => ({ ...questions[i], options: shuffle(questions[i].options) })) : round(config)
    if (!next.length) { edit(config); return }
    edit(null)
    setPlan(config)
    setQuestions(next)
    setAnswers([])
    setHint(false)
    setIndex(0)
  }
  const settings = <button ref={settingsButton} className="quiz-tune" aria-haspopup="dialog" onClick={() => edit(plan)}>
    <SlidersHorizontal size={15} /> Test ayarları
  </button>
  function setup(next: QuizPlan) {
    const pool = poolFor(next.scope)
    const basic = pool.filter(p => p.position <= 7).length
    const available = next.basic ? basic : pool.length
    const max = Math.min(20, available), count = Math.min(next.count, max)
    function cancel() {
      edit(null)
      requestAnimationFrame(() => settingsButton.current?.focus({ preventScroll: true }))
    }
    function scope(id: string, name: string, icon?: string) {
      const empty = id === 'saved' && !saved.length
      return <button key={id} aria-pressed={next.scope === id} aria-label={name} disabled={empty}
        title={empty ? 'Henüz kaydedilmiş yapı yok.' : name} onClick={() => edit({ ...next, scope: id,
          basic: next.basic && poolFor(id).some(p => p.position <= 7) })}>
        {icon && <img src={icon} alt="" />}{name.replace(/ Sistemi?$/, '')}
      </button>
    }
    function language(id: QuizPlan['language'], label: string) {
      return <button aria-pressed={next.language === id} onClick={() => edit({ ...next, language: id })}>{label}</button>
    }
    return <Dialog title="Test ayarları" kind="quiz-setup" close={cancel}>
      <div className="quiz-heading"><span className="modal-icon"><SlidersHorizontal /></span><h2>Test ayarları</h2></div>
      <div role="group" aria-labelledby="quiz-topic">
        <div className="quiz-label" id="quiz-topic">Konu <span aria-live="polite">{available} yapı</span></div>
        <div className="quiz-segments">
          {scope('all', 'Tüm atlas')}{initialScope === 'visible' && scope('visible', 'Açık sistemler')}{scope('saved', 'Kaydedilenler')}
        </div>
        <div className="quiz-topics">{systems.map(s => scope(s.id, s.title, s.icon))}</div>
        <label className="quiz-basics"><input type="checkbox" disabled={!basic && !next.basic} checked={next.basic}
          onChange={e => edit({ ...next, basic: e.target.checked })} />Yalnızca temel yapılar ({basic})</label>
      </div>
      <div>
        <div className="quiz-label" id="quiz-language">Terim dili</div>
        <div className="quiz-segments" role="group" aria-labelledby="quiz-language">
          {language('tr', 'Türkçe')}{language('la', 'Latince')}{language('mixed', 'Karışık')}
        </div>
        <div className="quiz-label"><label htmlFor="quiz-count">Soru sayısı</label><output htmlFor="quiz-count">{count}</output></div>
        <div className="quiz-quantity">
          <button className="icon-btn" aria-label="Soru sayısını azalt" disabled={count <= 1} onClick={() => edit({ ...next, count: count - 1 })}><Minus size={17} /></button>
          <input id="quiz-count" className="opacity-input" type="range" min={1} max={max || 1} value={count || 1} disabled={max <= 1}
            style={{ background: `linear-gradient(to right, var(--teal) ${max > 1 ? (count - 1) / (max - 1) * 100 : 0}%, #e6ebed 0) center / 100% 5px no-repeat` }}
            onChange={e => edit({ ...next, count: +e.target.value })} />
          <button className="icon-btn" aria-label="Soru sayısını artır" disabled={count >= max} onClick={() => edit({ ...next, count: count + 1 })}><Plus size={17} /></button>
        </div>
        {!count ? <p role="alert">Bu seçimde yapı kalmadı. Farklı bir konu seç.</p>
          : answers.length > 0 && index < total && <p>Yeni test başlatırsan bu turdaki yanıtların silinir.</p>}
        <div className="quiz-next"><button className="quiz-compare" onClick={cancel}>Vazgeç</button>
          <button className="primary" disabled={!count} onClick={() => restart(false, { ...next, count })}>Testi başlat <ArrowRight /></button></div>
      </div>
    </Dialog>
  }
  const compare = <button ref={trigger} className="quiz-compare" aria-haspopup="dialog"
    onClick={() => setReview(index === total ? missed[0] : index)}>
    <Columns2 size={17} />{index === total ? 'Yanıtları karşılaştır' : 'Karşılaştır'}
  </button>
  // Keep the question, its camera angle and the score intact during review.
  function withReview(dialog: ReactNode) {
    return <>
      <div className={review === null && !draft ? 'contents' : 'hidden'}>{dialog}</div>
      {draft && setup(draft)}
      {review !== null && <Comparison first={questions[review].part} systems={systems} tsm={tsm} saved={saved} save={save}
        review={{ answer: answers[review], latin: questions[review].latin, results: index === total, question: review + 1,
          step: missed.indexOf(review), count: missed.length, move: step => setReview(missed[step]) }}
        close={() => { setReview(null); requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true })) }} />}
    </>
  }
  if (index === total) {
    return withReview(
      <Dialog title="Test sonucu" kind="quiz-results" close={close}>
        <div className="quiz-heading mb-4"><span className="modal-icon"><Trophy /></span>{settings}</div>
        <h2 aria-live="polite">{total - missed.length} / {total} doğru</h2>
        <p>{missed.length ? 'Tekrar incelemek için bir yapıya dokun.' : 'Harika! Tüm yapıları tanıdın.'}</p>
        <div className="quiz-list scroll-area my-4" ref={page}>
          {questions.map(({ part, latin }, i) => {
            const term = latin ? 'latin' : 'name'
            const right = answers[i].id === part.id
            return (
              <button className="related gap-3" key={part.id} onClick={() => inspect(part)}>
                <img className="size-9 object-contain" alt="" src={part.art || '/parts/' + part.id + '.webp'} />
                <span className="flex-1">
                  <b lang={latin ? 'la' : 'tr'}>{part[term]}</b>
                  <small className="block text-xs text-slate-500">
                    {right ? part[latin ? 'name' : 'latin'] : `Yanıtın: ${answers[i][term]}`}
                  </small>
                </span>
                {right ? (
                  <CircleCheck className="text-teal-600" size={18} aria-label="Doğru" />
                ) : (
                  <CircleX className="text-rose-600" size={18} aria-label="Yanlış" />
                )}
                <ChevronRight size={16} />
              </button>
            )
          })}
        </div>
        {!!missed.length && compare}
        <button className="primary w-full" onClick={() => restart(!!missed.length)}>
          <RotateCcw />{missed.length ? `Yanlışları tekrarla (${missed.length})` : 'Yeni test'}
        </button>
        <button className="sample-link" onClick={missed.length ? () => restart(false) : close}>
          {missed.length ? 'Yeni test' : 'Bitir'}
        </button>
      </Dialog>
    )
  }
  const { part, system, options, latin: inLatin } = questions[index]
  const term = inLatin ? 'latin' : 'name'
  const answer = answers[index]
  const correct = answer?.id === part.id
  const prompt = inLatin ? 'Bu yapının Latince adı nedir?' : plan.language === 'mixed' ? 'Bu yapının Türkçe adı nedir?' : 'Bu yapı hangisi?'
  const clue = `Konum: ${part.location} · ${part.fact}: ${part.value}`
  const explanation = tsm ? part.summary : part.detail
  const speech = answer ? `${correct ? 'Doğru!' : `Yanıtın: ${answer[term]}\nDoğru yanıt:`} ${part[term]}\n${explanation}`
    : `${prompt}\n${system.title}\n${hint ? clue + '\n' : ''}` + options.map((item, i) => `${String.fromCharCode(65 + i)} seçeneği: ${item[term]}`).join('\n')
  return withReview(
    <Dialog title="Kendini Sına" kind="detail-dialog quiz-dialog" close={close}>
      <Isolated key={part.id} part={part} hideName={!answer} />
      <div className="detail-content scroll-area" ref={page} key={index}>
        <div className="quiz-heading text-sm font-semibold text-teal-700">
          <GraduationCap size={21} /> Kendini Sına {settings}
        </div>
        <div className="quiz-progress mt-3 mb-4 flex items-center gap-3">
          <span className="text-xs font-semibold tabular-nums text-slate-500" aria-live="polite">Soru {index + 1} / {total}</span>
          <div className={'flex flex-1 ' + (total > 10 ? 'gap-0.5' : 'gap-1.5')} aria-hidden="true">{questions.map((q, i) => {
            const color = answers[i]
              ? answers[i].id === q.part.id ? 'bg-teal-500' : 'bg-rose-400'
              : i === index ? 'bg-teal-300' : 'bg-slate-100'
            return <span key={q.part.id} className={'h-1.5 flex-1 rounded-full ' + color} />
          })}</div>
          <ReadAloud key={answer ? 'result' : 'prompt'} label={answer ? 'Açıklamayı dinle' : 'Soruyu dinle'} text={speech} />
        </div>
        {!answer ? (
          <>
            <h2>{prompt}</h2>
            <div className="mb-4 flex items-center justify-between gap-2">
              <Badge system={system} />
              <button className="flex items-center gap-1 py-1 text-slate-600 hover:text-teal-700"
                aria-expanded={hint} onClick={() => setHint(!hint)}>
                <Lightbulb size={16} /> <span className="text-[13px] font-semibold">{hint ? 'Gizle' : 'İpucu'}</span>
              </button>
            </div>
            {hint && <p className="mb-3" role="status">{clue}</p>}
            <div className="grid gap-2.5">
              {options.map((item, i) => (
                <button key={item.id} className="quiz-choice" aria-keyshortcuts={String.fromCharCode(65 + i)}
                  onClick={() => setAnswers([...answers, item])}>
                  <span>{String.fromCharCode(65 + i)}</span>
                  <b lang={inLatin ? 'la' : 'tr'}>{item[term]}</b>
                </button>
              ))}
            </div>
            <div className="mt-6 hidden items-center gap-2 text-xs text-slate-500 min-[791px]:flex">
              <Keyboard size={17} /> A, B veya C tuşuyla da yanıtlayabilirsin.
            </div>
          </>
        ) : (
          <>
            <div role="status">
              <div className={'mb-3 flex items-center gap-2 text-sm font-semibold ' + (correct ? 'text-teal-700' : 'text-rose-700')}>
                {correct ? <><CircleCheck size={20} /> Doğru!</> : <><CircleX size={20} /> Yanıtın: {answer[term]}</>}
              </div>
              <h2>{!correct && 'Doğru yanıt: '}{part[term]}</h2>
              <em className="block text-sm text-slate-500" lang={inLatin ? 'tr' : 'la'}>{part[inLatin ? 'name' : 'latin']}</em>
              <p className="mt-3">{explanation}</p>
            </div>
            <div className="quiz-next">
              {!correct && compare}
              <button className="primary" autoFocus onClick={() => { setHint(false); setIndex(index + 1) }}>
                {index + 1 === total ? 'Sonuçları gör' : 'Sonraki soru'} <ArrowRight />
              </button>
            </div>
          </>
        )}
      </div>
    </Dialog>
  )
}

export function Details({
  part,
  side,
  system,
  close,
  compare,
  animateHeart,
  studyActions,
  lab,
  surgery,
  lesson,
  saved,
  save,
  select,
  tsm,
}: {
  part: Structure
  side?: 'Sağ' | 'Sol'
  system: System
  close: () => void
  compare?: () => void
  animateHeart?: () => void
  studyActions: ReactNode
  lab?: () => void
  surgery?: () => void
  lesson?: { title: string; open: () => void }
  saved: boolean
  save: () => void
  select: (p: Structure, hits?: Hit[]) => void
  tsm: boolean
}) {
  const scroll = useRef<HTMLDivElement>(null)
  // Keep the group and its angle in place while inspecting its individual pieces.
  const [specimen, setSpecimen] = useState(part)
  const [contacts, setContacts] = useState<Hit[]>([])
  const [query, setQuery] = useState('')
  const { structures: related, suggested } = lookup(query, { parts: system.structures.filter(s => s.id !== part.id) })
  function show(next: Structure, hits: Hit[] = []) {
    setContacts(hits)
    setQuery('')
    select(next, hits)
    // The whole dialog scrolls on phones, only the text pane on wider screens.
    scroll.current?.scrollTo(0, 0)
    scroll.current?.closest('.detail-dialog')?.scrollTo(0, 0)
  }
  function change(next: Structure) {
    setSpecimen(next)
    show(next)
  }
  return (
    <Dialog close={close} title={part.name + ' · Detaylı inceleme'} kind="detail-dialog">
      <Isolated key={specimen.id} part={specimen} side={side} selected={part} inspect={hits => {
        const next = system.structures.find(t => t.id === hits[0].id)
        if (next) show(next, hits)
      }} />
      <div className="detail-content scroll-area" ref={scroll} onKeyDown={e => stepResult(e, '.search-field input, .related')}>
        <div className="flex items-center gap-3">
          {part.id === specimen.id ? <Badge system={system} /> : (
            <button className="category-badge" onClick={() => show(specimen)}>
              <RotateCcw size={14} /> {specimen.name} · Tümü
            </button>
          )}
          <StructureAudio part={part} simple={tsm} full />
        </div>
        <div className="name-line">
          <div>
            <h2>{part.name}</h2>
            <em lang="la">{side && <b className="part-side" lang="tr">{side}</b>}{part.latin}</em>
          </div>
          <div className="flex gap-1.5">
            {animateHeart && <PulseButton open={animateHeart} />}
            {compare && <CompareButton compact open={compare} />}
            <SaveButton saved={saved} save={save} />
          </div>
        </div>
        <p>{tsm ? part.summary : part.detail}</p>
        <DepthSelect part={part} layers={contacts.flatMap(hit => system.structures.find(s => s.id === hit.id) ?? [])}
          choose={next => show(next, contacts)} />
        {studyActions}
        {lesson && <button className="ac-detail-link" onClick={lesson.open} aria-haspopup="dialog">
          <BookOpen size={19} /><span className="flex-1">Anatomi Akademisi<small>{lesson.title}</small></span><ChevronRight size={16} />
        </button>}
        {lab && <div className="detail-tools">
          <button className="examine" onClick={lab} aria-haspopup="dialog" aria-label="Kesit Laboratuvarı">
            <ScanLine size={18} /> {surgery ? 'Kesit' : 'Kesit Laboratuvarı'}
          </button>
          {surgery && <button className="examine" onClick={surgery} aria-haspopup="dialog" aria-label="Cerrahi Simülasyon">
            <HeartPulse size={18} /> Cerrahi
          </button>}
        </div>}
        <Facts part={part} />
        <h3>{tsm ? 'Yapısı ve işleyişi' : 'Temel görevi'}</h3>
        <p>{tsm ? part.detail : part.summary}</p>
        <div className="privacy-box">
          <BookOpen size={19} />
          <p>{part.note}</p>
        </div>
        <h3>Aynı sistemde</h3>
        {system.structures.length > 15 && <div className="search-field my-3">
          <Search size={17} />
          <input value={query} onChange={e => setQuery(e.target.value)} aria-label="Bu sistemde ara"
            placeholder="Bu sistemde ara" autoComplete="off" spellCheck={false} enterKeyHint="search"
            onKeyDown={e => { if (!e.nativeEvent.isComposing && e.key === 'Enter' && query.trim() && related[0]) { e.currentTarget.blur(); change(related[0]) } }} />
          {query && <button aria-label="Sistem aramasını temizle" onClick={() => setQuery('')}><X size={16} /></button>}
        </div>}
        {suggested && <div role="status" className="ac-hit-label">Yakın eşleşmeler</div>}
        {!related.length && <p role="status">Bu sistemde eşleşen başka yapı yok.</p>}
        {related.map((t) => (
            <button
              key={t.id}
              className="related"
              onClick={() => change(t)}
            >
              {t.name}
              <ChevronRight size={16} />
            </button>
          ))}
      </div>
    </Dialog>
  )
}
