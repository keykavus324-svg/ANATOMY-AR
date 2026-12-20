import '../server/data-env.js'
import supabase from './db-client.js'
import { viewer } from '../server/viewer.js'

const fields = 'tsm,labels,opacity,layers,selected'

// Older layer settings are a list of visible systems, or null for all systems.
function readPrefs({ layers, ...prefs }) {
  const view = layers && !Array.isArray(layers) ? layers : { visible: layers }
  return { ...prefs, layers: view.visible, labelLang: view.labelLang === 'la' ? 'la' : 'tr',
    lite: view.lite === true, large: view.large === true }
}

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
        .from('atlas_preferences')
        .select('owner,' + fields)
        .in('owner', [owner, 'initial'])
      if (error) throw error
      const row = data.find((row) => row.owner === owner) || data[0]
      if (!row) throw new Error('Atlas preferences unavailable')
      delete row.owner
      return res.status(200).json(readPrefs(row))
    }
    if (req.method === 'PUT') {
      const { tsm, labels, labelLang = 'tr', opacity, layers, selected, lite = false, large = false } = req.body || {}
      if (
        typeof tsm !== 'boolean' ||
        typeof labels !== 'boolean' ||
        typeof lite !== 'boolean' || typeof large !== 'boolean' ||
        (labelLang !== 'tr' && labelLang !== 'la') ||
        !Number.isInteger(opacity) ||
        opacity < 5 ||
        opacity > 100 ||
        typeof selected !== 'string' ||
        !/^[a-z0-9_]{1,45}$/.test(selected) ||
        (layers !== null &&
          (!Array.isArray(layers) ||
            layers.length < 1 ||
            layers.length > 16 ||
            layers.some((id) => typeof id !== 'string' || !/^[a-z_]{1,32}$/.test(id))))
      )
        return res.status(400).json({ error: 'Ayarlar geçersiz.' })
      const { data, error } = await supabase
        .from('atlas_preferences')
        .upsert({
          owner, tsm, labels, opacity, selected,
          layers: { visible: layers, labelLang, lite, large },
          updated_at: new Date().toISOString(),
        })
        .select(fields)
        .single()
      if (error) throw error
      return res.status(200).json(readPrefs(data))
    }
    return res.status(405).json({ error: 'Method not allowed' })
  } catch (err) {
    console.error('Preferences:', err)
    return res.status(500).json({ error: 'Görünüm tercihleri kaydedilemedi.' })
  }
}
