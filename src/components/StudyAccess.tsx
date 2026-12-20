import { Box, Feather, HeartPulse, Sparkles, WifiOff } from 'lucide-react'
import { useAccess, useOffline } from '../lib/access'
import './study-access.css'

export function StudyActions({ journey, ask }: { journey?: () => void; ask: () => void }) {
  return <div className="sa-row">
    {journey && <button aria-haspopup="dialog" aria-keyshortcuts="K" aria-label="Kalp rotası" title="Kalp rotası · Keşfet, vaka çöz ve değerlendir (K)" onClick={journey}><HeartPulse /><span>Kalp rotası<small>3 yapı · 1 vaka</small></span></button>}
    <button aria-haspopup="dialog" aria-keyshortcuts="Y" aria-label="YZ’ye sor" title="Bu yapı hakkında yapay zekâya sor (Y)" onClick={ask}><Sparkles /><span>YZ’ye sor{journey && <small>Kaynaklı yanıt</small>}</span></button>
  </div>
}

export function FontButton() {
  const { large, update } = useAccess()
  return <button type="button" className="sa-font" title={large ? 'Standart yazı boyutu' : 'Büyük yazı'} aria-label="Büyük yazı" aria-pressed={large} onClick={() => update({ large: !large })}>Aa</button>
}

export function AtlasControls({ toggle }: { toggle: () => void }) {
  const { lite } = useAccess()
  return <div className="sa-controls floating" role="group" aria-label="Atlas erişilebilirliği">
    <button className="sa-mode" title={lite ? '3D atlasa geç' : 'Hafif atlas · 3D model indirmeden çalış'} aria-label="Hafif atlas" aria-pressed={lite} onClick={toggle}>
      {lite ? <Box /> : <Feather />}<span>{lite ? '3D’ye geç' : <>Hafif<b> atlas</b></>}</span>
    </button><FontButton />
  </div>
}

export function Connection({ classroom = false, journey = false }: { classroom?: boolean; journey?: boolean }) {
  const offline = useOffline()
  if (!offline) return null
  return <div role="status" className="sa-offline"><WifiOff /><span><b>Çevrimdışı.</b> {classroom
    ? 'Açık etkinliğe metin modunda devam edebilirsin. Katılım, paylaşım ve güncel sonuçlar için internet gerekir.'
    : journey ? 'Vaka, öğrenme özeti ve yerel YZ çalışır. Yeni görseller, sınıf paylaşımı ve eşitleme için yeniden bağlan. Sekmeyi açık tut.'
    : 'Yüklü yapılar, ders metinleri ve yerel YZ kullanılabilir. Yeni görseller, dış kaynaklar ve sınıf için internet gerekir.'}</span></div>
}
