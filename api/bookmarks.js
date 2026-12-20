import '../server/data-env.js'
import supabase from './db-client.js'
import { viewer } from '../server/viewer.js'

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (req.method === 'OPTIONS') return res.status(204).end()
  res.setHeader('Cache-Control', 'no-store')
  try {
    const owner = viewer(req)
    if (!owner) return res.status(401).json({ error: 'Geçersiz tarayıcı oturumu.' })
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('atlas_bookmarks')
        .select('structure_id,created_at')
        .eq('owner', owner)
        .order('created_at', { ascending: false })
      if (error) throw error
      return res.status(200).json(data)
    }
    if (req.method === 'POST' || req.method === 'DELETE') {
      const { structure_id } = req.body || {}
      if (typeof structure_id !== 'string' || !/^[a-z0-9_]{1,45}$/.test(structure_id))
        return res.status(400).json({ error: 'Geçersiz yapı.' })
      if (req.method === 'POST') {
        const { data, error } = await supabase
          .from('atlas_bookmarks')
          .upsert({ id: owner + ':' + structure_id, owner, structure_id })
          .select('structure_id,created_at')
          .single()
        if (error?.code === '23503') return res.status(400).json({ error: 'Yapı bulunamadı.' })
        if (error) throw error
        return res.status(201).json(data)
      }
      const { error } = await supabase
        .from('atlas_bookmarks')
        .delete()
        .eq('owner', owner)
        .eq('structure_id', structure_id)
      if (error) throw error
      return res.status(200).json({ ok: true })
    }
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err) {
    console.error('Bookmarks:', err)
    return res.status(500).json({ error: 'Kayıtlar güncellenemedi.' })
  }
}
