# AnatomiAR — 3D Anatomi Atlası

Türkçe, tarayıcıda çalışan 3D anatomi atlası. İnsan vücudunu sistemlere ayırarak
inceleyebilir, kesitler üzerinde çalışabilir, cerrahi akışları deneyebilir ve
kamerayı kullanarak kendi vücudunuzun üzerinde anatomiyi keşfedebilirsiniz.

> ### 🔴 Canlı site: <https://anatomi-ar-ruwp.arcada.app>
> Bu depo yalnızca kaynak kodu barındırır; **GitHub Pages üzerinde yayın yapılmaz**.
> Uygulama verisini `/api/*` sunucusuz uç noktalarından (Supabase) alır, statik hosting
> bu veri katmanını çalıştıramaz. Yayın Arcada üzerinde yapılır.

## Özellikler

- **3D atlas** — `three.js` tabanlı sahne, sistem ve yapı bazlı gezinme, katman/derinlik seçimi,
  yapıya tıklayarak seçim ve inceleme, iki yapıyı yan yana karşılaştırma.
- **AR lens** — kamera görüntüsü üzerinde vücut landmark'ları (MediaPipe Tasks Vision + WASM)
  ile anatomiyi hizalama; kamerayı açmadan da önizleme.
- **Kesit laboratuvarı** — kesit/doku görüntülerinin ayrıştırılması, Web Worker + `meshoptimizer`
  ile mesh tabanlı kesit incelemesi, kesit üzerinden yapı seçimi.
- **Cerrahi simülasyon** — aspirayon, kavrama, dikiş ve kesi akışlarıyla adım adım cerrahi alıştırma.
- **Akademi** — ders/conu başlıkları, öğrenme rotası, kendini sınama (quiz), çalışma kartları.
- **Akıllı sınıf** — sınıf kodu ile derse katılma, paylaşılan karşılaştırma sahnesi, ders tahtası ve kanıt görünümü.
- **Klinik anatomi** — klinik istasyon akışı ve yapı bazlı klinik akış şeması.
- **Kalp laboratuvarı** — kalp modeli üzerinde bölüm seçimi, kalp yolculuğu ve akış animasyonları.
- **Sesli okuma** — tarayıcı içi `espeak-ng` ile yapı açıklamalarının seslendirilmesi.
- **Çalışma araçları** — kaydetme (bookmark), tercihler, okuma listesi, PDF/makale okuyucu
  (`pdf-lib`), QR ile paylaşım (`qrcode.react`).
- **Erişilebilirlik** — klavye kısayolları, ekran okuyucu etiketleri, yazı tipi büyütme, kontrast modu.

## Teknolojiler

| Katman | Kullanılan |
| --- | --- |
| Arayüz | React 19, TypeScript 5.9, Vite 7 |
| 3D / görüntü | three.js, meshoptimizer, MediaPipe Tasks Vision |
| Stil | Tailwind CSS 4, hand-written CSS modülleri (`src/components/*.css`) |
| Animasyon | framer-motion |
| İkonlar | lucide-react |
| Veri / kimlik | Supabase (`@supabase/supabase-js`) |
| Belge | pdf-lib, qrcode.react |
| Yazı tipleri | Inter, Manrope (`@fontsource-variable`) |
| Ses | espeak-ng (WASM, `public/voice/`) |

## Proje yapısı

```
├── api/                 # Sunucusuz uç noktalar (Vercel Functions)
├── server/              # Veri ortamı yardımcıları
├── public/
│   ├── academy/         # Akademi görselleri
│   ├── atlas/           # Kesit verisi (section-detail.bin)
│   ├── images/          # Ana görseller (atlas, organ önizlemeleri)
│   ├── parts/           # Anatomik yapı görselleri (447 dosya)
│   ├── pose/            # Poz tahmini modeli ve WASM çalışma zamanı
│   ├── theatre/         # Ameliyathane / organ katman görselleri
│   └── voice/           # espeak-ng çalışma zamanı ve lisans dosyaları
├── src/
│   ├── components/      # Atlas, akademi, sınıf, cerrahi, kalp, AR arayüzleri (.tsx/.css)
│   ├── lib/             # Atlas, kesit, doku, ders, kamera, seçim ve yardımcı mantık
│   ├── App.tsx          # Uygulama kabuğu ve mod yönlendirmesi
│   └── main.tsx
├── index.html
└── vite.config.ts
```

## Yerel geliştirme

Gereksinim: Node.js 20+

```bash
npm ci        # bağımlılıkları kur
npm run dev   # geliştirme sunucusu (http://localhost:5173)
npm run build # üretim derlemesi (dist/)
npm run preview
npm run lint
```

> `vite.config.ts`, derleme sırasında `@mediapipe/tasks-vision` paketindeki WASM
> çalışma zamanını `public/pose/wasm` klasörüne kopyalar; bu klasörü elle eklemeniz gerekmez.

### Ortam değişkenleri

Supabase ve veri katmanı bağlantısı isteğe bağlıdır; tanımlanmadığında uygulama
yerel/çevrimdışı modda çalışır.

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=     # yalnızca sunucu tarafı
FULLSTACK_PROJECT_REF=
FULLSTACK_RESTORE_API_URL=
```

## Yayınlama

### Arcada (ana canlı site)

Yayın **Arcada** üzerinde yapılır: <https://anatomi-ar-ruwp.arcada.app>

```bash
npm run build   # dist/ üretilir, ardından Arcada'da yayınla
```

### Vercel

Depo kökündeki `vercel.json` (`npm install --ignore-scripts`) Vercel dağıtımını da destekler;
`api/` altındaki sunucusuz fonksiyonlar orada çalışır. Ortam değişkenleri (Supabase anahtarları)
Vercel panosundan tanımlanmalıdır.

### GitHub Pages (kullanılmıyor)

GitHub Pages yalnızca statik dosya sunabildiği için `/api/atlas`, `/api/theatre`,
`/api/section-tissues` gibi uç noktalar orada çalışmaz ve arayüz "Atlas yüklenemedi"
durumunda kalır. Bu nedenle depoda Pages dağıtım iş akışı bulunmaz.

## Notlar

- `public/parts`, `public/academy`, `public/theatre` gibi klasörler yüzlerce WebP görsel içerir;
  ilk yüklemede atlas görselinin ön yüklenmesi (`index.html` içindeki `preload`) sayfa açılışını hızlandırır.
- `public/atlas/body.bin` (3D atlas mesh dosyası, `src/lib/renderer.ts` içinde `/atlas/body.bin?parts=2`
  olarak istenir) kaynak Drive klasöründe bulunmuyordu; 3D atlas görünümü bu dosya eklenene kadar
  yüklenemez. `public/atlas/section-detail.bin` mevcuttur.
- `public/voice/` altındaki `espeak-ng` dosyaları kendi lisanslarına tabidir;
  ayrıntılar için `public/voice/NOTICE.txt` ve `public/voice/COPYING.txt` dosyalarına bakın.

## Lisans

Uygulama kodu bu depoda yer alır. Üçüncü taraf varlıklar (espeak-ng, MediaPipe modelleri,
yazı tipleri) kendi lisanslarıyla dağıtılır.
