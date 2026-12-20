import type { Lesson } from './academy'
import { normalize, type System } from './atlas'

export type Challenge = { id: string; title: string; prompt: string; options: string[]; correct: number; reason: string }
export type Plan = { lesson: Lesson; slots: number[]; check: Challenge; basis?: Record<number, string> }
export type Results = {
  students: number; families: number; verified: number
  paired?: { n: number; before: number; after: number; corrected: number }
  topics: { right: number; support: number; confused: Record<string, number> }[]
}
export type Room = { code: string; slots: number[]; lesson_id: number; challenge_id: string; created_at: string; stats?: Results }
export type Library = { rooms: Room[]; challenges: Challenge[] }
export const roomCode = (text: string) => text.toUpperCase().replace(/[\s-]/g, '')
export const readCode = () => /^#sinif\/([a-z2-9]{8})(?:\/(?:atolye|aile))?$/i.exec(location.hash)?.[1].toUpperCase() ?? ''
// Keep previously printed family invitations usable in the normal classroom.
export const familyInvite = () => !!readCode() && /\/(atolye|aile)$/i.test(location.hash)
export const invitation = (code: string, family = false) => location.origin + location.pathname + '#sinif/' + code + (family ? '/aile' : '')
export const spaced = (code: string) => code.slice(0, 4) + ' ' + code.slice(4)

// Resolve the database template once for the planner, projector, paper and
// participant views. Only the stable challenge ID and slot IDs are published.
export function materialize(plan: Plan): Plan {
  const { lesson, check } = plan
  if (check.id !== 'proof') return plan
  const bind = (text: string) => text.replace(/\{vaka:([0-5])\}/g, (_, n) => lesson.clinical[Number(n)])
  return { ...plan, check: { ...check, prompt: bind(check.prompt), options: check.options.map(bind), reason: bind(check.reason) } }
}

export function planFor(room: Room, lessons: Lesson[], catalog: Library): Plan {
  const lesson = lessons.find(l => l.id === room.lesson_id)
  const check = catalog.challenges.find(c => c.id === room.challenge_id)
  if (!lesson || !check || room.slots.some(i => !lesson.terms[i])) throw new Error('Etkinlik içeriği eksik.')
  return { lesson, slots: room.slots, check }
}

// A local TF-IDF nearest-neighbour index. Retain full words as well as
// inflection variants, so e.g. böbreğin and böbrek share a feature.
type Vector = Map<string, number>
export function features(text: string) {
  const words = normalize(text).split(/[^a-z0-9]+/).filter(w => (w.length > 2 || w === 'el') &&
    !/^(bir|ile|icin|olan|hangi|nasil|ders|istiyorum|anlat|gelir|giren|sistem(i|inin)?|ornek|anatomisi|yapisi|bolumleri|gorevleri|konusu|klinik|vaka|hasta|daha|ise|olarak|hemen|neden|ayni|sonra|buna|gore|nedir|dogru|sirasinda)$/.test(w))
  const stems = words.map(word => {
    const base = word.replace(/(?:l[ae]r(?:i|in|ini|inin|ina|d[ae]n?)?|n?[iu]n|[iu]n[ae]|[dt][ea]n?|[iu]|[ea])$/, '')
    if (base === 'beyn') return 'beyin'
    if (/^(filtrasyon|filt(re|rat)|suzul)/.test(word)) return 'filtre'
    return base.length < 3 ? word : base.replace(/g$/, 'k').replace(/b$/, 'p').replace(/d$/, 't')
  })
  return words.flatMap((word, i) => [word, '#' + stems[i], '#' + stems[i], ...(i ? [stems[i - 1] + ':' + stems[i]] : [])])
}
export function cosine(a: Vector, b: Vector) {
  let value = 0
  for (const [k, n] of a) value += n * (b.get(k) ?? 0)
  return value
}
export function vectorizer(docs: string[][]) {
  const df: Vector = new Map()
  for (const doc of docs) for (const k of new Set(doc)) df.set(k, (df.get(k) ?? 0) + 1)
  function encode(words: string[]) {
    const v: Vector = new Map()
    for (const k of words) v.set(k, (v.get(k) ?? 0) + 1)
    let norm = 0
    for (const [k, n] of v) {
      const weight = (1 + Math.log(n)) * (1 + Math.log((1 + docs.length) / (1 + (df.get(k) ?? 0))))
      v.set(k, weight); norm += weight * weight
    }
    for (const [k, x] of v) v.set(k, x / Math.sqrt(norm))
    return v
  }
  return { encode, df }
}
export function train(lessons: Lesson[], systems: System[]) {
  const docs = lessons.flatMap(l => l.terms.map(t => features(`${t[2]} ${t[2]} ${t[3]} ${t[4]}`)))
  const { encode, df } = vectorizer(docs)
  let idx = 0
  const index = lessons.map(lesson => {
    const id = lesson.structure_id ?? lesson.related?.[0]?.structure_id
    const system = systems.find(s => s.structures.some(t => t.id === id))
    const part = system?.structures.find(t => t.id === id)
    const [question, key, , , , reason] = lesson.clinical
    const context = `${question} ${key} ${key} ${reason}`
    // The clinical vignette and the plate sometimes use different anatomical registers.
    const clinical = encode(features(lesson.unit === 'Kalp ve damarlar' ? normalize(context)
      .replace(/\bventrikul[a-z]*/g, 'karincik').replace(/\batriyum[a-z]*/g, 'kulakcik') : context))
    const vocabulary = new Set(features(`${lesson.title} ${lesson.overview} ${part?.name ?? ''} ${lesson.terms.map(t => t.slice(2).join(' ')).join(' ')}`))
    return {
      lesson, clinical, vocabulary, title: encode(features(lesson.title)), unit: encode(features(lesson.unit)),
      caption: encode(features(lesson.caption)), organ: encode(features(part?.name ?? '')),
      system: normalize(system?.title ?? ''), main: !!part && system?.structures[0] === part,
      subject: encode(features(system?.title ?? '')), primary: normalize(part?.name ?? ''),
      terms: lesson.terms.map(() => encode(docs[idx++])), names: lesson.terms.map(t => encode(features(t[2]))),
    }
  })
  return (goal: string, restrict?: Lesson, useCase = false) => {
    const original = normalize(goal)
    const text = original.replace(/\bbosaltim\b/g, 'uriner').replace(/\brenal (?=filtrasyon|suzulme)/g, 'bobrek ')
      .replace(/\b(sag|sol) ventrikul\b/g, '$1 karincik').replace(/\b(sag|sol) atriyum\b/g, '$1 kulakcik')
    const query = encode(features(text))
    // Reward coverage across the whole lesson. A specialist concept and an
    // organ name need not both occur on the very same structure card.
    const stems = [...query.keys()].filter(k => k.startsWith('#'))
    const weight = (k: string) => 1 + Math.log((docs.length + 1) / (1 + (df.get(k) ?? 0)))
    const total = stems.reduce((sum, k) => sum + weight(k), 0)
    const candidates = (restrict ? index.filter(row => row.lesson.id === restrict.id) : index).map(row => {
      const weights = row.terms.map((term, i) => {
        const [, , tr, latin] = row.lesson.terms[i]
        const name = normalize(tr), la = normalize(latin)
        const boost = original === name || original === la ? 8 : text === name || text === la ? 4 : 0
        return cosine(query, term) + 0.66 * cosine(query, row.names[i]) + boost
      })
      const subject = row.system && row.system === text ? (row.main ? 5 : 3) :
        row.primary && row.primary === text ? 1.1 : (row.main ? 0.85 : 0.45) * cosine(query, row.subject)
      // For a broad request, prefer the introductory plate over a specialist
      // one that mentions a particular organ in just one of its terms.
      const overview = row.main && (row.system === text || row.primary === text) &&
        row.primary && normalize(row.lesson.title).includes(row.primary.replace(/l[ae]r$/, '')) ? 1.5 : 0
      const covered = stems.filter(k => row.vocabulary.has(k) || (useCase && row.clinical.has(k)))
      const coverage = covered.length < 2 ? 0 : covered.reduce((sum, k) => sum + weight(k), 0) / total
      const score = (text === normalize(row.lesson.title) ? 10 : subject) + Math.max(...weights) + 1.15 * coverage +
        (useCase ? 0.95 * cosine(query, row.clinical) : 0) +
        overview + 1.15 * cosine(query, row.title) + 0.55 * cosine(query, row.unit) + 0.58 * cosine(query, row.organ) +
        0.25 * cosine(query, row.caption) + weights.reduce((n, x) => n + x, 0) / row.terms.length
      return { ...row, weights, score }
    })
    const best = candidates.sort((a, b) => b.score - a.score)[0]
    if (!best || (!restrict && best.score < 0.08)) return null
    const { lesson, terms, weights, clinical } = best
    const basis: Record<number, string> = {}
    const titleOnly = text === normalize(lesson.title)
    const order = terms.map((v, i) => {
      const similarity = terms.reduce((total, w) => total + cosine(v, w), 0) / terms.length
      const [, , name, latin, note] = lesson.terms[i]
      const direct = normalize(lesson.clinical[1]) === normalize(name) || normalize(lesson.clinical[1]) === normalize(latin)
      const affinity = useCase ? cosine(v, clinical) + cosine(best.names[i], clinical) + (direct ? 1 : 0) : 0
      const topic = weights[i] * (titleOnly && useCase ? .35 : 1)
      const context = affinity > topic ? clinical : query
      const termsInContext = new Map<string, string>()
      for (const word of `${name} ${latin} ${note}`.split(/[^\p{L}]+/u)) {
        const stem = features(word).find(w => w.startsWith('#') && context.has(w))
        if (stem && !termsInContext.has(stem)) termsInContext.set(stem, word.toLocaleLowerCase('tr-TR'))
      }
      const words = [...termsInContext.values()]
      basis[i] = direct && useCase ? 'Vaka yanıtıyla doğrudan eşleşiyor.' : words.length
        ? `${context === clinical ? 'Vakayla' : titleOnly ? 'Ders başlığıyla' : 'Hedefle'} eşleşen sözcükler: ${words.slice(0, 3).join(', ')}`
        : 'Dersin diğer yapılarına benzer terimler içeriyor.'
      return { i, rank: topic + affinity + 0.35 * similarity }
    }).sort((a, b) => b.rank - a.rank)
    return { lesson, basis, slots: order.slice(0, 3).map(r => r.i) }
  }
}

// Beta(1,1) prior and Bernoulli observations per concept, never per child.
// A mistaken alternative is a useful contrast to include in the next lesson.
export function reteach(plan: Plan, stats: Results) {
  const ranked = plan.lesson.terms.map((term, slot) => {
    const i = plan.slots.indexOf(slot)
    const wrong = i === -1 ? 0 : stats.students - stats.topics[i].right
    const n = i === -1 ? 0 : stats.students
    const mixed = stats.topics.reduce((sum, t) => sum + (t.confused[slot] ?? 0), 0)
    return { slot, term, n, wrong, mixed, risk: (1 + wrong) / (2 + n) }
  }).sort((a, b) => b.risk - a.risk || b.mixed - a.mixed)
  const focus = ranked.filter(r => r.wrong > 0)[0]
  const pair = focus && Object.entries(stats.topics[plan.slots.indexOf(focus.slot)].confused).sort((a, b) => b[1] - a[1])[0]
  const clinicalMiss = plan.check.id === 'proof' ? stats.students - stats.verified : 0
  const anchor = plan.lesson.terms.findIndex(t => t[2] === plan.lesson.clinical[1])
  const priority = pair ? [focus.slot, Number(pair[0])] : []
  if (clinicalMiss && anchor >= 0) priority.push(anchor)
  const review = ranked.filter(t => t.wrong).map(t => t.slot)
  // Revisit the structures in the clinical finding before introducing unseen
  // ones. A case-only miss is not evidence of a separate identification error.
  const finding = normalize(plan.lesson.clinical[0]).replace(/\bventrikul\w*/g, 'karincik').replace(/\batriyum\w*/g, 'kulakcik')
  const relevant = clinicalMiss ? ranked.filter(t => finding.includes(normalize(t.term[2]))).map(t => t.slot) : []
  const slots = Array.from(new Set([...priority, ...review, ...relevant, ...ranked.map(t => t.slot)])).slice(0, 3)
  const why = pair ? `${focus.term[2]} yerine ${pair[1]} yanıtta “${plan.lesson.terms[Number(pair[0])][2]}” seçildi. İki yapıyı yan yana karşılaştırın.`
    : clinicalMiss ? 'Yapılar doğru tanındı. Vaka bulgularıyla anatomik yapı arasındaki ilişkiyi yeniden tartışın.'
    : 'Üç yapıda da tüm yanıtlar doğru. Aynı dersten henüz sorulmayan yapılarla devam edin.'
  return { slots, why, ranked, clinicalMiss }
}
