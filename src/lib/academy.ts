import { useCallback, useEffect, useRef, useState } from 'react'
import { api, normalize, wordMatch, type Structure } from './atlas'

// Positions are percentages of the adapted teaching plate, not the original source image.
export type Term = [x: number, y: number, name: string, latin: string, note: string]
export type Lesson = {
  id: number
  unit: string
  title: string
  caption: string
  overview: string
  structure_id: string | null
  related: { structure_id: string }[]
  source: string
  terms: Term[]
  clinical: [prompt: string, key: string, b: string, c: string, d: string, rationale: string]
}
export type Topic = { lesson: Lesson; slot: number }
export type Format = 'mixed' | 'find' | 'identify' | 'write' | 'recall' | 'card' | 'case'
type Mark = { lesson_id: number; slot: number; ok: boolean; event: string }
type Stored = { lesson_id: number; slot: number; attempts: number; correct: number; streak: number; due_at: string; updated_at: string; event: string }
export type Progress = Map<string, Stored>
export type AcademyData = ReturnType<typeof useAcademy>
export function shuffle<T>(parts: T[]) {
  const copy = [...parts]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}
export const refKey = (lesson: Lesson, slot: number) => `${lesson.id}:${slot}`
export const plateUrl = (l: Lesson, thumb = false) => `/academy/${l.id}${thumb ? '-small' : ''}.webp`

// The clinical station and the classroom share the same frontal heart section.
// Map before selecting a subset: the coordinates are indexed by Academy slot.
export function teachingPlate(lesson: Lesson) {
  if (lesson.id !== 42) return lesson
  const positions: Record<number, [number, number]> = {
    0: [123, 402], 1: [129, 148], 2: [160, 482], 3: [215, 666], 4: [334, 429], 5: [407, 275],
    6: [467, 388], 7: [451, 467], 8: [479, 688], 9: [359, 726], 10: [349, 121],
  }
  const terms = lesson.terms.map(([x, y, name, latin, note], i): Term => {
    const p = positions[i]
    return [p ? p[0] * 100 / 654 : x, p ? p[1] * 100 / 977 : y, name, latin, note]
  })
  return { ...lesson, image: '/theatre/heart-inside.webp', terms }
}

export function topics(lessons: Lesson[], cases = true) {
  return lessons.flatMap(lesson => {
    const entries = lesson.terms.map((_, slot) => ({ lesson, slot }))
    if (cases) entries.push({ lesson, slot: -1 })
    return entries
  })
}
export const countItems = (lessons: Lesson[]) => lessons.reduce((s, l) => s + l.terms.length, 0)
export const completed = (progress: Progress, topic: Topic) => !!progress.get(refKey(topic.lesson, topic.slot))?.streak
export const scoreFor = (p: Progress, lessons: Lesson[]) => topics(lessons).filter(t => completed(p, t)).length

export function lessonsFor(lessons: Lesson[], part: Structure) {
  // A plate has one primary model but can cover many individual structures.
  const linked = lessons.filter(l => l.structure_id === part.id || l.related?.some(r => r.structure_id === part.id))
  if (linked.length < 2 || linked[0].structure_id === part.id) return linked
  const name = normalize(part.name).replace(/l[ae]r$/, '')
  const inTitle = (l: Lesson) => Number(normalize(l.title).includes(name))
  return linked.sort((a, b) => inTitle(b) - inTitle(a))
}

export function nextRound(pool: Topic[], progress: Progress, now: number) {
  const mark = (t: Topic) => progress.get(refKey(t.lesson, t.slot))
  const due = pool.filter(t => {
    const grade = mark(t)
    return grade && (!grade.streak || Date.parse(grade.due_at) <= now)
  }).sort((a, b) => Number(!!mark(a)!.streak) - Number(!!mark(b)!.streak) ||
    Date.parse(mark(a)!.due_at) - Date.parse(mark(b)!.due_at))
  const round = due.slice(0, 10), review = round.length
  const unseen = pool.filter(t => !mark(t))
  const cases = unseen.filter(t => t.slot === -1)
  const terms = unseen.filter(t => t.slot !== -1).sort((a, b) => a.slot - b.slot)
  // Introduce a case after four terms, but never displace a scheduled review.
  while (round.length < 10 && (terms.length || cases.length)) {
    const useCase = cases.length && (!terms.length || round.length % 5 === 4)
    round.push((useCase ? cases : terms).shift()!)
  }
  if (round.length) return { round, review, fresh: round.length - review }
  // Early practice is optional and the existing grader leaves due dates unchanged.
  const weakest = [...pool].sort((a, b) => {
    const x = mark(a)!, y = mark(b)!
    return x.correct / x.attempts - y.correct / y.attempts || x.updated_at.localeCompare(y.updated_at)
  })
  return { round: weakest.slice(0, 10), review: 0, fresh: 0 }
}

// Compare exact names, not fuzzy spellings: a single letter can change the structure.
const spelling = (s: string) => normalize(s).replace(/[\s.·–-]+/g, '')
export function checkTerm(lessons: Lesson[], { lesson, slot }: Topic, latin: boolean, text: string) {
  const input = spelling(text)
  if (!/\p{L}/u.test(input)) return { error: 'Kontrol etmek için bir terim yaz.' }
  // The same Latin structure may have several Turkish names across the plates.
  const aliases = new Set<string>()
  for (const l of lessons) for (const [, , name, la] of l.terms) {
    if (spelling(name) === input || (name.includes(' · ') && spelling(name.split(' · ')[1]) === input)) aliases.add(la)
  }
  const matches = (la: string, inLatin: boolean) => inLatin ? spelling(la) === input : aliases.has(la)
  const target = lesson.terms[slot][3]
  if (matches(target, latin)) return { marker: slot }
  if (matches(target, !latin)) return { error: `Doğru yapıyı buldun. Şimdi ${latin ? 'Latince' : 'Türkçe'} adını yaz.` }
  return { marker: lesson.terms.findIndex(t => matches(t[3], latin) || matches(t[3], !latin)) }
}

export function findTopics(lessons: Lesson[], query: string) {
  const q = normalize(query)
  if (!q) return []
  const matches = wordMatch(q)
  const hits: (Topic & { priority: number })[] = []
  for (const l of lessons) {
    const title = normalize(`${l.title} ${l.unit}`)
    const found = title.includes(q) || matches(title)
    if (found) hits.push({ lesson: l, slot: -1, priority: normalize(l.title).startsWith(q) ? 0 : 2 })
    l.terms.forEach((term, slot) => {
      const name = normalize(term[2]), latin = normalize(term[3])
      if (name.includes(q) || latin.includes(q) || matches(`${name} ${latin}`)) {
        hits.push({ lesson: l, slot, priority: name === q || latin === q ? -1 : name.startsWith(q) || latin.startsWith(q) ? 0 : 1 })
      } else if (q.length > 3 && normalize(term[4]).includes(q)) hits.push({ lesson: l, slot, priority: 4 })
    })
    if (!found && q.length > 3 && normalize(l.overview + ' ' + l.clinical[0]).includes(q))
      hits.push({ lesson: l, slot: -1, priority: 3 })
  }
  return hits.sort((a, b) => a.priority - b.priority)
}

export function useAcademy() {
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [failed, setFailed] = useState(false)
  const [reviews, setReviews] = useState<Stored[]>([])
  const [pending, setPending] = useState<Mark[]>([])
  const [savingError, setSavingError] = useState(false)
  const [synced, setSynced] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const queue = useRef<Mark[]>([])
  const busy = useRef(false)
  const load = useCallback(async () => {
    setFailed(false)
    try {
      const content = await api<Lesson[]>('academy')
      if (!content.length) throw new Error()
      for (const lesson of content) for (const term of lesson.terms) {
        if (!term[4]?.trim()) {
          const passage = lesson.overview?.split('\n').find(p => normalize(p).includes(normalize(term[2])))
          term[4] = passage || `${term[2]} · ${term[3]}. Bu yapının ayrıntılı açıklaması henüz mevcut değil.`
        }
      }
      setLessons(content)
    } catch { setFailed(true) }
  }, [])
  // Serialize grades, keep the next question responsive and reconcile after every write.
  const sync = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setSavingError(false)
    try {
      do {
        const first = queue.current[0]
        if (first) await api('reviews', 'PUT', first)
        const data = await api<Stored[]>('reviews')
        if (first) queue.current.shift()
        setReviews(data)
        setPending([...queue.current])
        setNow(Date.now())
        setSynced(true)
      } while (queue.current.length)
    } catch { setSavingError(true) }
    finally { busy.current = false }
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => { void load(); void sync() }, 0)
    const minute = setInterval(() => setNow(Date.now()), 60000)
    function refresh() { if (document.visibilityState === 'visible') void sync() }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('online', sync)
    return () => {
      clearTimeout(timer); clearInterval(minute)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('online', sync)
    }
  }, [load, sync])
  const grade = ({ lesson, slot }: Topic, ok: boolean) => {
    const event = crypto.randomUUID()
    queue.current.push({ lesson_id: lesson.id, slot, ok, event })
    setPending([...queue.current])
    void sync()
  }
  const progress: Progress = new Map(reviews.map(t => [`${t.lesson_id}:${t.slot}`, t]))
  for (const m of pending) {
    const key = `${m.lesson_id}:${m.slot}`, old = progress.get(key)
    progress.set(key, { ...m, attempts: (old?.attempts || 0) + 1, correct: (old?.correct || 0) + Number(m.ok),
      streak: m.ok ? old?.streak || 1 : 0, due_at: new Date(now + (m.ok ? 86400000 : 0)).toISOString(), updated_at: new Date(now).toISOString() })
  }
  const units = Array.from(new Set(lessons.map(l => l.unit)))
  const due = topics(lessons).filter(({lesson, slot}) => {
    const grade = progress.get(refKey(lesson, slot))
    return grade && (!grade.streak || new Date(grade.due_at).getTime() <= now)
  })
  return { lessons, failed, load, units, progress, grade, savingError, sync, synced, saving: !!pending.length, due, now }
}
