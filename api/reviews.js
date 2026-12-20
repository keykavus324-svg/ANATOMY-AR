import '../server/data-env.js'
import supabase from './db-client.js'
import { viewer } from '../server/viewer.js'

const fields = 'lesson_id,slot,attempts,correct,streak,due_at,updated_at,event'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  res.setHeader('Cache-Control', 'private, no-store')
  try {
    const owner = viewer(req)
    if (!owner) return res.status(401).json({ error: 'Geçersiz tarayıcı oturumu.' })
    if (req.method === 'GET') {
      const { data, error } = await supabase.from('academy_reviews').select(fields)
        .eq('owner', owner).order('updated_at', { ascending: false }).limit(1000)
      if (error) throw error
      return res.status(200).json(data)
    }
    if (req.method === 'PUT') {
      const { lesson_id, slot, ok, event } = req.body || {}
      if (!Number.isInteger(lesson_id) || lesson_id < 1 || lesson_id > 9999 || !Number.isInteger(slot) ||
          slot < -1 || slot > 80 || typeof ok !== 'boolean' || typeof event !== 'string' || !/^[0-9a-f-]{36}$/i.test(event))
        return res.status(400).json({ error: 'Yanıt geçersiz.' })
      // The case is slot -1. A term keeps its review state across practice formats.
      const id = `${owner}:${lesson_id}:${slot}`
      const [lesson, prev] = await Promise.all([
        supabase.from('academy_lessons').select('terms').eq('id', lesson_id).maybeSingle(),
        supabase.from('academy_reviews').select(fields).eq('id', id).maybeSingle(),
      ])
      if (lesson.error || prev.error) throw lesson.error || prev.error
      if (!lesson.data || slot >= lesson.data.terms.length) return res.status(400).json({ error: 'Kart bulunamadı.' })
      const row = prev.data
      if (row?.event === event) return res.status(200).json(row)
      const now = Date.now()
      // Early repeats do not advance the interval. Errors return to today's queue.
      const early = ok && row?.streak && new Date(row.due_at).getTime() > now
      const streak = !ok ? 0 : early ? row.streak : Math.min((row?.streak || 0) + 1, 5)
      const due = early ? row.due_at : new Date(now + [0, 1, 3, 7, 14, 30][streak] * 86400000).toISOString()
      const { data, error } = await supabase.from('academy_reviews').upsert({
        id, owner, lesson_id, slot, event, streak, due_at: due, updated_at: new Date(now).toISOString(),
        attempts: (row?.attempts || 0) + 1, correct: (row?.correct || 0) + Number(ok),
      }).select(fields).single()
      if (error) throw error
      return res.status(200).json(data)
    }
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err) {
    console.error('Reviews:', err)
    return res.status(500).json({ error: 'Çalışma kaydı güncellenemedi.' })
  }
}
