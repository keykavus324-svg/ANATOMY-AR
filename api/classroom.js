import '../server/data-env.js'
import supabase from './db-client.js'
import { randomInt } from 'node:crypto'
import { viewer } from '../server/viewer.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const columns = 'code,lesson_id,slots,challenge_id,created_at'
const newCode = () => Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('')
const validId = id => typeof id === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)
const familyAnswers = a => Array.isArray(a) && a.length === 3 && a.every(v => v === 0 || v === 1)

// Only the publishing browser receives totals. No participant identifiers,
// response times, demographics or free-form messages are collected.
async function aggregate(room) {
  const topics = room.slots.map(() => ({ right: 0, confused: {}, support: 0 }))
  const totals = { students: 0, families: 0, verified: 0, topics }
  if (room.challenge_id === 'proof') totals.paired = { n: 0, before: 0, after: 0, corrected: 0 }
  const { data: check, error: checkError } = await supabase.from('classroom_challenges')
    .select('correct').eq('id', room.challenge_id).single()
  if (checkError) throw checkError
  for (let start = 0; ; start += 500) {
    const { data, error } = await supabase.from('classroom_responses').select('family,answers')
      .eq('code', room.code).order('id').range(start, start + 499)
    if (error) throw error
    for (const { family, answers } of data) {
      if (family) totals.families++
      else {
        totals.students++
        if (answers[3] === check.correct) totals.verified++
        // Compare only paired observations. A missing first answer (e.g. a
        // paper response) is never treated as a mistake or used for reteaching.
        if (totals.paired && Number.isInteger(answers[4])) {
          const before = answers[4] === check.correct, after = answers[3] === check.correct
          totals.paired.n++
          totals.paired.before += Number(before)
          totals.paired.after += Number(after)
          totals.paired.corrected += Number(!before && after)
        }
      }
      topics.forEach((item, i) => {
        const answer = answers[i]
        if (family) item.support += Number(answer === 0)
        else if (answer === room.slots[i]) item.right++
        else item.confused[answer] = (item.confused[answer] || 0) + 1
      })
    }
    if (data.length < 500) return totals
  }
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  res.setHeader('Cache-Control', 'private, no-store')
  try {
    const host = viewer(req)
    if (!host) return res.status(401).json({ error: 'Tarayıcı oturumu bulunamadı.' })
    const body = req.body ?? {}
    if (req.method === 'GET' && !req.query?.code) {
      const [cards, rounds] = await Promise.all([
        supabase.from('classroom_challenges').select('*').order('position'),
        supabase.from('classroom_rounds').select(columns).eq('host', host).order('created_at', { ascending: false }),
      ])
      if (cards.error || rounds.error) throw cards.error || rounds.error
      return res.status(200).json({ challenges: cards.data, rooms: rounds.data })
    }
    if (req.method === 'POST') {
      const { lesson_id, slots, challenge_id } = body
      if (!Number.isInteger(lesson_id) || typeof challenge_id !== 'string' || !Array.isArray(slots) ||
        slots.length !== 3 || new Set(slots).size !== 3) return res.status(400).json({ error: 'Etkinlik geçersiz.' })
      const [lesson, check] = await Promise.all([
        supabase.from('academy_lessons').select('terms').eq('id', lesson_id).maybeSingle(),
        supabase.from('classroom_challenges').select('id').eq('id', challenge_id).maybeSingle(),
      ])
      if (lesson.error || check.error) throw lesson.error || check.error
      if (!check.data || !lesson.data || !slots.every(i => Number.isInteger(i) && lesson.data.terms[i]))
        return res.status(400).json({ error: 'Ders veya yapı bulunamadı.' })
      const row = { host, lesson_id, slots, challenge_id, created_at: new Date().toISOString() }
      for (let i = 0; i < 3; i++) {
        const { data, error } = await supabase.from('classroom_rounds').insert({ ...row, code: newCode() }).select(columns).single()
        if (!error) return res.status(201).json(data)
        if (error.code !== '23505') throw error
      }
      return res.status(503).json({ error: 'Yeni bir kod üretilemedi.' })
    }
    if (!['GET', 'PUT', 'DELETE'].includes(req.method)) return res.status(405).json({ error: 'Method not allowed' })
    const code = req.method === 'GET' ? req.query.code : body.code
    if (typeof code !== 'string' || !/^[A-HJ-NP-Z2-9]{8}$/.test(code)) return res.status(400).json({ error: 'Kod geçersiz.' })
    if (req.method === 'DELETE') {
      const { data, error } = await supabase.from('classroom_rounds').delete().eq('code', code).eq('host', host).select('code')
      if (error) throw error
      if (!data.length) return res.status(404).json({ error: 'Etkinlik bulunamadı.' })
      return res.status(200).json({ ok: true })
    }
    const { data: round, error } = await supabase.from('classroom_rounds').select(columns + ',host').eq('code', code).maybeSingle()
    if (error) throw error
    if (!round) return res.status(404).json({ error: 'Etkinlik bulunamadı.' })
    const { host: owner, ...room } = round
    if (req.method === 'GET') {
      return res.status(200).json(owner === host ? { ...room, stats: await aggregate(room) } : room)
    }
    const { family, answers, id, home, initial } = body
    if (initial !== undefined && (family || room.challenge_id !== 'proof' || !Number.isInteger(initial)))
      return res.status(400).json({ error: 'İlk yanıt geçersiz.' })
    if (!validId(id) || typeof family !== 'boolean' ||
      !Array.isArray(answers) || !answers.every(Number.isInteger) || answers.length !== (family ? 3 : 4))
      return res.status(400).json({ error: 'Yanıt geçersiz.' })
    const valid = family ? familyAnswers(answers) : answers.slice(0, 3).every(v => room.slots.includes(v))
    if (!valid) return res.status(400).json({ error: 'Seçim geçersiz.' })
    if (!family) {
      const card = await supabase.from('classroom_challenges').select('options').eq('id', room.challenge_id).single()
      if (card.error) throw card.error
      if (!card.data.options[answers[3]] || (initial !== undefined && !card.data.options[initial]))
        return res.status(400).json({ error: 'Seçenek geçersiz.' })
    }
    // The teacher can confirm both halves of one sheet in a single atomic write.
    // They remain independent anonymous responses, just like the online form.
    const rows = [{ id, code, family, answers: initial === undefined ? answers : [...answers, initial] }]
    if (home !== undefined) {
      if (owner !== host) return res.status(403).json({ error: 'Yalnızca etkinliği oluşturan öğretmen iki bölümü birlikte ekleyebilir.' })
      if (family || !validId(home?.id) || home.id.toLowerCase() === id.toLowerCase() || !familyAnswers(home.answers))
        return res.status(400).json({ error: 'Aile yanıtı geçersiz.' })
      rows.push({ id: home.id, code, family: true, answers: home.answers })
    }
    // A retry after a dropped connection must not count the same turn twice.
    const saved = await supabase.from('classroom_responses').insert(rows).select('id')
    if (saved.error && saved.error.code !== '23505') throw saved.error
    return res.status(200).json({ ok: true })
  } catch (err) {
    console.error('Classroom:', err.message)
    return res.status(500).json({ error: 'Sınıf bilgilerine ulaşılamadı.' })
  }
}
