import { lessonsFor, type Lesson } from './academy'
import { normalize, type Structure } from './atlas'
import { cosine, features, vectorizer } from './classroom'

export type Subject = { part: Structure; lessons: Lesson[]; slot?: number }
type Evidence = { text: string; heading: string; kind: 'atlas' | 'term' | 'overview' | 'case'; lesson?: Lesson; latin?: string; primary?: boolean }
export type TutorReply = { evidence?: Evidence; caution?: string; consulted?: Lesson; text: string }

// An extractive tutor: the index learns term weights from the loaded course.
// A response can quote a card or a paragraph, never generate medical facts.
const plain = (s: string) => normalize(s).replace(/[^a-z0-9]+/g, ' ').trim()
const cardiac = (s: string) => s.replace(/\b(ventrikul|karinci[kg])\w*/g, 'karincik').replace(/\b(atriyum|kulakci[kg])\w*/g, 'kulakcik')
  .replace(/\bkapa[kg]\w*/g, 'kapak').replace(/\byaprak\w*/g, 'yaprak').replace(/\bodaci[kg]\w*/g, 'odacik')
  .replace(/\bkal[bp]\w*/g, 'kalp').replace(/\b(regurjitasyon|yetmezli[kg])\w*/g, 'yetersizlik')
const stems = (s: string) => [...new Set(features(s).filter(k => k.startsWith('#')).map(k => k.slice(1)))]
const overlaps = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)))
const general = /^(bu|burada|bana|beni|yapi\w*|nasil|anlat\w*|yapar|hakkinda|organi?|acikla\w*|anlami|tanim\w*|bilgi\w*|ozellik\w*|kisaca|lutfen|detay\w*|ver\w*|nerede\w*|neresi\w*|konum\w*|bulun\w*|yer\w*|gorev\w*|islev\w*|fonksiyon\w*|ise|yar\w*|neden|nere\w*|nedi\w*|nelerdir|neler|nedir|nasil|neydi|adi\w*|ismi|kac\w*|sayisi|latin\w*|turkce\w*|soyle\w*|hangi|ara[s]?\w*|ilgili|goster\w*|yapiyor|calis\w*|nedeni|farki|fark|fazla|olur\w*|olursa|yok|oldug\w*|ned\w*|yapi\w*|icin|kadar|normal|gibi|bir|kullan\w*)$/
const clinical = /klinik|yetersiz|yetmezli|kapanma|kapanmi|kacak|ufurum|ters ak|bozukluk|bulgu|bozul|vaka|regurjit|geri (kac|aki)/
const partialMatch = 'Kısmi eşleşme · Metin sorunun tamamını yanıtlamayabilir.'

export function buildTutor({ part, lessons, slot }: Subject) {
  const related = lessonsFor(lessons, part)
  const chapter = slot === undefined ? related[0] : lessons.find(l => l.id === 42)
  const selection = slot === undefined ? undefined : chapter?.terms[slot]
  const name = selection?.[2] ?? part.name, latin = selection?.[3] ?? part.latin
  const standard = (s: string) => part.id === 'heart' ? cardiac(plain(s)) : plain(s)
  const documents: Evidence[] = []
  const put = (e: Evidence) => { if (e.text?.trim()) documents.push(e) }
  if (!selection) {
    const atlas = (label: string, text: string) => put({ text, heading: `${part.name} · ${label}`, kind: 'atlas', primary: true, latin })
    atlas('Temel görev', part.summary); atlas('Yapı ve işleyiş', part.detail); atlas('Bilgi notu', part.note)
    if (part.location) atlas('Konum', `${part.name} · ${part.location}.`)
    if (part.fact && part.value) atlas(part.fact, `${part.fact}: ${part.value}.`)
  }
  for (const lesson of related) {
    for (const [, , heading, la, text] of lesson.terms) {
      put({ heading, text, lesson, kind: 'term', latin: la, primary: standard(heading) === standard(name) || plain(la) === plain(latin) })
    }
    for (const text of lesson.overview.split('\n')) put({ heading: lesson.title, text, lesson, kind: 'overview' })
    put({ heading: `Klinik yorum · ${lesson.clinical[1]}`, text: lesson.clinical[5], lesson, kind: 'case' })
  }
  const words = documents.map(d => features(standard(`${d.heading} ${d.latin ?? ''} ${d.text}`)))
  const { encode } = vectorizer(words)
  const index = documents.map((doc, i) => ({ doc, v: encode(words[i]), keys: stems(standard(`${doc.heading} ${doc.text} ${doc.latin ?? ''}`)) }))
  const focus = standard(name), identity = stems(`${focus} ${standard(latin)}`)
  const uncertain = (text = 'Bu soruya seçili yapı için güvenilir bir yanıt bulamadım. Yapının konumunu, işlevini veya Latince adını sorabilirsin.'): TutorReply =>
    ({ text, consulted: chapter, caution: 'Kaynaklar yetersiz' })
  function answer(question: string): TutorReply {
    const text = plain(question), q = standard(text.replace(/\byer al\w*/g, 'konum'))
    if (/\b(ilac\w*|doz\w*|tedavi\w*|teshis\w*|tani(si\w*|ya|yi)?|recete\w*|ameliyat\w*|agrim\w*|hastayim|yapmaliyim|riskim|semptom\w*|belirtilerim|normal mi|bende|olur muyum)\b/.test(text))
      return uncertain('Kişisel belirti, tanı veya tedavi değerlendiremem. Bu kaynaklar anatomi eğitimi içindir. Sağlıkla ilgili bir şikâyetin varsa sağlık uzmanına başvur.')
    const unknown = stems(q).filter(s => !general.test(s) && !identity.some(v => overlaps(s, v)))
    const named = (s: string) => s.length > 2 && (` ${q} `).includes(` ${standard(s)} `)
    const namedTerms = documents.filter(doc => doc.kind === 'term' && (named(doc.heading) || (doc.latin && named(doc.latin))))
      .sort((a, b) => b.heading.length - a.heading.length)
    const other = namedTerms.find(doc => !doc.primary)
    const local = documents.find(d => d.primary && d.kind === 'term') ?? documents[0]
    if (!local) return uncertain()
    const cite = (doc: Evidence, caution?: string, quote = doc.text): TutorReply => ({ text: quote, evidence: doc, caution, consulted: doc.lesson ?? chapter })
    const loc = /nerede|nerde|nereye|yerles|yerin|konum|neresi|arasinda/.test(q)
    const label = /latin|turkce|\b(adi|ismi)\b/.test(q)
    const generalQuestion = loc || /\bne\b|nedir|neydi|anlat|acikla|tanim|bilgi|yapi|ozellik|islev|gorev|calis|fonksiyon|neden|kac|hakkinda/.test(q)
    const special = clinical.test(text)
    const requested = unknown.filter(k => !/^(bun|bunu|bunun|var|tam|mis|misiniz|aras|gore|isle|tan|ne|bilg|bul|yap|konu|anla|ner|turkc|latinc|ozell|bura|org|ol|ismi|adi|isim|kisac|acikla?|soyl|hakkind|anatom|anatomik|ara|gel|sistemi)$/.test(k))
    const compare = /fark|karsilastir/.test(q)
    if (compare) {
      const a = selection ? local : namedTerms[0]
      const b = namedTerms.find(t => t !== a && t.lesson === a?.lesson)
      if (a && b) return cite({ ...a, heading: `${a.heading} / ${b.heading}`, text: `${a.heading}: ${a.text}\n\n${b.heading}: ${b.text}` }, partialMatch)
    }
    if (label && !special && (!requested.length || other)) {
      const source = other ?? (selection ? local : documents[0])
      const names = `${other?.heading ?? name} · ${other?.latin ?? latin}`
      return cite(source.kind === 'atlas' ? { ...source, heading: 'Yapı adı', text: names } : source, undefined, names)
    }
    // For a named structure prefer the registered term, not another structure
    // that happens to contain the same verb or an unrelated number.
    const subject = other ?? (selection ? local : undefined)
    if (!special && /onem/.test(text) && requested.every(k => k.startsWith('onem'))) return cite(local, partialMatch)
    if (subject && !special && !compare && (
      (/yaprak/.test(q) && /yaprak/.test(subject.text)) ||
      (/odacik|bosluk/.test(q) && /arasinda|ayir|bagla/.test(q) && /arasinda|ayirir/.test(plain(subject.text))) ||
      (other && generalQuestion && requested.every(k => stems(standard(other.heading)).some(v => overlaps(k, v))))
    )) return cite(subject)
    if (part.id === 'heart' && !special && !compare) {
      const findHeart = (pattern: RegExp) => documents.find(d => d.kind === 'overview' && pattern.test(plain(d.text)))
      const route = /kan\w* (\w+ )?(akis|akim|yol|dolas|yon|akar|gecer)|dolasim nasil|oksijenli kan/.test(q)
      const rhythm = /\b(ileti(m|si)?|ritm\w*|ritim|atis\w*|atimi|atar|atiyor)\b/.test(q)
      const count = /\bkac\b|sayisi/.test(q) && !subject
      const passage = route ? findHeart(/kanin yolu/) : rhythm ? findHeart(/sinus dugum/) :
        count && /odacik|bosluk|karincik|kulakcik/.test(q) ? documents.find(d => d.heading.endsWith('Yapı ve işleyiş')) :
        count && /kapak/.test(q) ? documents.find(d => d.heading.endsWith('Bilgi notu')) : undefined
      if (passage) return cite(passage, route || rhythm ? partialMatch : undefined)
    }
    if (special && !other && chapter && /klinik|vaka|yetersiz|kapanma|geri (kac|aki)/.test(q)) {
      const sample = documents.find(d => d.kind === 'case' && d.lesson === chapter && (!selection || standard(d.text).includes(focus)))
      if (sample) return cite(sample, /klinik|vaka|yetersiz|geri/.test(q) || requested.length > 1 ? partialMatch : undefined)
    }
    if (!requested.length && !special && !/kac|neden|ne kadar/.test(q)) {
      if (!generalQuestion && !named(name) && !named(latin)) return uncertain()
      if (selection) return cite(local)
      const field = loc ? 'Konum' : /yapisi|yapisini|calis|ayrinti/.test(q) ? 'Yapı ve işleyiş' : 'Temel görev'
      return cite(documents.find(d => d.kind === 'atlas' && d.heading.endsWith(field)) ?? local)
    }
    const query = encode(features(q))
    const ranked = index.map(({doc, v, keys}) => {
      const matched = requested.filter(k => keys.some(w => overlaps(k, w)))
      const coverage = matched.length / Math.max(1, requested.length)
      const connected = doc.primary || standard(doc.text + ' ' + doc.heading).includes(focus)
      const numerical = /kac|ne kadar/.test(q) && /\d|\b(iki|uc|dort|tek|bes|alti|sekiz)\b/.test(plain(doc.text))
      const score = cosine(query, v) + coverage + (doc.primary ? .3 : 0) + (connected ? .15 : 0) + (other === doc ? .42 : 0)
        + (special && doc.kind === 'case' && (connected || matched.length) ? .8 : 0) + (numerical ? .22 : 0)
        + (compare && doc.kind === 'overview' ? .26 : 0) + (loc && doc.kind === 'atlas' && doc.heading.endsWith('Konum') ? .32 : 0)
      return { doc, score, coverage, connected, numerical, matched }
    }).sort((a, b) => b.score - a.score)
    const best = ranked[0]
    if ((!best.matched.length && !(special && best.connected && best.doc.kind === 'case')) ||
        (requested.length && best.coverage < .34 && !special) || (!best.connected && !other && selection && best.coverage < .62)) return uncertain()
    const partial = !best.connected || best.coverage < .99 || compare || best.doc.kind === 'overview' || (/kac|ne kadar/.test(q) && !best.numerical) || /neden|nasil|niye|mi$/.test(q)
    return cite(best.doc, partial ? partialMatch : undefined)
  }
  return { answer, name, latin, chapter }
}
