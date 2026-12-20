// GitHub Pages hazırlık betiği.
//
// Uygulama, çalışma zamanında public/ klasöründeki varlıklara kök tabanlı
// yollarla erişiyor (örn. "/parts/heart.webp", "/images/atlas.webp").
// GitHub Pages proje siteleri ise "/<repo-adı>/" altında yayınlandığı için
// bu yolları derleme çıktısında taban yolu ile öneklemek gerekiyor.
//
// Kullanım: node scripts/prepare-pages.mjs /ANATOMY-AR/
import { readdirSync, readFileSync, writeFileSync, copyFileSync, statSync } from 'node:fs'
import { join, extname } from 'node:path'

const rawBase = process.argv[2] || '/'
const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
const dist = 'dist'

const prefixes = ['parts/', 'academy/', 'theatre/', 'atlas/', 'images/', 'voice/', 'pose/', 'assets/', 'favicon.svg']
const extensions = new Set(['.js', '.css', '.html', '.json'])

function walk(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    return statSync(full).isDirectory() ? walk(full) : [full]
  })
}

if (base !== '/') {
  let changed = 0
  for (const file of walk(dist)) {
    if (!extensions.has(extname(file))) continue
    const before = readFileSync(file, 'utf8')
    let after = before
    for (const prefix of prefixes) {
      const target = `${base}${prefix}`
      const sentinel = `\u0000${prefix}`
      // Zaten öneklenmiş yolları koru, sonra kök tabanlı yolları önekle.
      after = after.split(target).join(sentinel)
      after = after.split(`/${prefix}`).join(target)
      after = after.split(sentinel).join(target)
    }
    if (after !== before) {
      writeFileSync(file, after)
      changed++
    }
  }
  console.log(`[prepare-pages] ${changed} dosyada yol öneki "${base}" olarak güncellendi.`)
}

// Tek sayfa uygulaması (SPA) yönlendirmesi için 404 yedeği.
copyFileSync(join(dist, 'index.html'), join(dist, '404.html'))
writeFileSync(join(dist, '.nojekyll'), '')
console.log('[prepare-pages] 404.html ve .nojekyll oluşturuldu.')
