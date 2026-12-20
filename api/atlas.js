import '../server/data-env.js'
import supabase from './db-client.js'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  try {
    if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })
    const { data, error } = await supabase
      .from('atlas_systems')
      .select('*, structures:atlas_structures(*, theatre:theatre_plates(structure_id))')
      .order('position', { ascending: true })
    if (error) throw error
    res.setHeader('Cache-Control', 'public, max-age=120, s-maxage=3600, stale-while-revalidate=600')
    return res.status(200).json(data)
  } catch (err) {
    console.error('Atlas:', err)
    return res.status(500).json({ error: 'Anatomi verileri okunamadı.' })
  }
}
