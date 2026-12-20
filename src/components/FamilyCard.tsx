import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, Copy, HeartHandshake, LockKeyhole, Printer, Share2, X } from 'lucide-react'
import { createPortal } from 'react-dom'
import { QRCodeSVG } from 'qrcode.react'
import { plateUrl, teachingPlate, type Lesson } from '../lib/academy'
import './family-card.css'

export default function FamilyCard({ lesson, pair, close }: { lesson: Lesson; pair: number[]; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const [copy, setCopy] = useState<'idle' | 'copied' | 'manual'>('idle')
  const [image, setImage] = useState<'pending' | 'ready' | 'missing'>('pending')
  const plate = teachingPlate(lesson), terms = pair.map(slot => plate.terms[slot])
  // Use only public lesson coordinates. Never forward a classroom invitation or query string.
  const url = `${location.origin}${location.pathname}#aile-karti/${lesson.id}/${pair.join('/')}`
  const payload = { url, title: `${lesson.title} · AnatomiAR Aile Kartı` }
  const left = terms[0][0] <= terms[1][0] ? 0 : 1
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  async function share() {
    try { await navigator.share(payload) }
    catch (err) { if (!(err instanceof DOMException && err.name === 'AbortError')) setCopy('manual') }
  }
  const qr = <QRCodeSVG value={url} size={176} level="M" marginSize={4} fgColor="#10343f" title="Aile kartının QR kodu" />
  return <dialog ref={ref} className="cf-share scroll-area" aria-label="Aile kartı" onCancel={e => { e.stopPropagation(); close() }}>
    <header><span><HeartHandshake /></span><div><h2>Aile kartı</h2><p>{lesson.title}</p></div>
      <button className="icon-btn" aria-label="Aile kartını kapat" onClick={close}><X /></button>
    </header>
    <div className="cf-body">
      <a className="cf-qr" href={url} target="_blank" rel="noreferrer" aria-label="Aile kartını yeni sekmede aç">{qr}<b>Kartı aç <ArrowUpRight /></b></a>
      <div className="cf-details">
        <p>QR kodu veya bağlantıyla kartı açın. İki yapıyı sesli inceleyin, sonra “Anlat ve bul” oyununda sırayla birbirinize tarif edin.</p>
        {terms.map((t, i) => <strong key={i}><b>{i + 1}</b>{t[2]}</strong>)}
        <div className="cf-actions">
          <button className="cl-main" aria-live="polite" onClick={async () => {
            try { await navigator.clipboard.writeText(url); setCopy('copied') } catch { setCopy('manual') }
          }}>{copy === 'copied' ? <><Check />Bağlantı kopyalandı</> : <><Copy />Bağlantıyı kopyala</>}</button>
          {typeof navigator.share === 'function' && (navigator.canShare?.(payload) ?? true) && <button className="cl-outline" aria-label="Cihazla paylaş" title="Cihazla paylaş" onClick={share}><Share2 /></button>}
          <button className="cl-outline" disabled={image === 'pending'} onClick={() => window.print()}><Printer />{image === 'pending' ? 'Kart hazırlanıyor…' : 'Yazdır / PDF olarak kaydet'}</button>
        </div>
        {copy === 'manual' && <label>Bağlantıyı seçip kopyalayın<input value={url} readOnly autoFocus onFocus={e => e.target.select()} /></label>}
        {image === 'missing' && <p role="alert">Görsel yüklenemedi. Kartı metin olarak yazdırabilirsiniz.</p>}
      </div>
    </div>
    <small><LockKeyhole />Sınıf kodu ve kişisel yanıtlar paylaşılmaz.</small>
    {/* Keep the take-home sheet separate from the teacher's scannable worksheet. */}
    {createPortal(<article className="cf-print">
      <header><div><b>AnatomiAR · Aile kartı</b><h1>{lesson.title}</h1></div>
        <a href={url}>{qr}Sesli alıştırmayı aç</a></header>
      <h2>Birlikte keşfedin</h2>
      {image !== 'missing' ? <>
        <p>Kartın alt kısmını arkaya katlayın. Biriniz bir numara seçsin, diğeriniz yapının adını yazıp görevini anlatsın. İkinci numarada rolleri değiştirin.</p>
        <figure><div>
          <img src={'image' in plate ? plate.image : plateUrl(lesson)} alt={lesson.caption} onLoad={() => setImage('ready')} onError={() => setImage('missing')} />
          {terms.map(([x, y], i) => <div key={i} className="cf-pin" data-right={i !== left}
            style={{ top: `${y}%`, width: `calc(${i === left ? x : 100 - x}% + 8mm)` }}><b>{i + 1}</b><i /></div>)}
        </div><figcaption>{lesson.caption}</figcaption></figure>
        <div className="cf-blanks"><span>1.</span><span>2.</span></div>
      </> : <p>Biriniz aşağıdaki açıklamalardan birini adı söylemeden okusun. Diğeriniz yapıyı tahmin etsin. Sonra rolleri değiştirin.</p>}
      <div className="cf-fold">Buradan katlayın</div>
      <h2>Yanıtları kontrol edin</h2>
      {terms.map((t, i) => <section key={i}><strong>{i + 1}. {t[2]}</strong> · <em lang="la">{t[3]}</em><p>{t[4]}</p></section>)}
      <p>Bu iki yapıyı nasıl ayırt edersiniz? Bir farkı kendi sözlerinizle anlatın.</p>
      <footer><a href={lesson.source}>OpenStax, Anatomy &amp; Physiology (2013)</a> · Türkçe uyarlama · <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></footer>
    </article>, document.body)}
  </dialog>
}
