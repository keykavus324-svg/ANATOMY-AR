import '../server/data-env.js'
import supabase from './db-client.js'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
    const { data, error } = await supabase.from('clinical_stations')
      .select('id,lesson_id,model_id,title,history,locate,slot,contrast').order('id')
    if (error) throw error
    res.setHeader('Cache-Control', 'public, max-age=180, s-maxage=1800, stale-while-revalidate=3600')
    return res.status(200).json(data)
  } catch (error) {
    console.error('Clinical stations:', error)
    return res.status(500).json({ error: 'Klinik vakalar yüklenemedi.' })
  }
}
