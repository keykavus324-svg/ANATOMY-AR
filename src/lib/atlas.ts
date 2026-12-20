import { useEffect, useMemo, useRef, useState } from 'react'
import type { Hit } from './picking'

export type Pin = {
  x: number
  y: number
  side: number
  dy: number
  secondary?: boolean
  rx?: number
  ry?: number
}
export type Structure = {
  id: string
  system_id: string
  theatre: { structure_id: string } | null
  name: string
  latin: string
  summary: string
  detail: string
  note: string
  location: string
  fact: string
  value: string
  art: string | null
  pin: Pin | null
  featured: boolean
  lower: boolean
  position: number
}
export type System = { id: string; title: string; icon: string; position: number; structures: Structure[] }
type Pose = { yaw: number; pitch: number; zoom: number }
export type PairView = {
  left: Pose; right?: Pose; last: number; relative: boolean; illustration: boolean; side?: Hit
}

// The fragment describes only public structures and their views, never a browser or class session.
export function pairLink(pair: Structure[], view: PairView) {
  const params = new URLSearchParams()
  const pose = ({ yaw, pitch, zoom }: Pose) => [yaw % (2 * Math.PI), pitch % (2 * Math.PI), zoom]
    .map(v => Number(v.toFixed(5))).join('_')
  const left = pose(view.left)
  if (left !== '0_0_1') params.set('a', left)
  if (view.right) {
    params.set('b', pose(view.right))
    if (view.last === 1) params.set('son', '2')
  }
  if (view.relative) params.set('olcek', '1')
  if (view.illustration) params.set('gorsel', '1')
  const ids = pair.map(p => p.id + (view.side?.id === p.id ? view.side.side === 'Sol' ? '-sol' : '-sag' : ''))
  return `${location.origin}${location.pathname}#karsilastir/${ids.join('/')}${params.size ? '?' + params : ''}`
}

export function readPair(hash: string, parts: Structure[]) {
  const match = /^#karsilastir\/([a-z0-9_]+)(-sol|-sag)?\/([a-z0-9_]+)(-sol|-sag)?(?:\?(.+))?$/.exec(hash)
  if (!match || match[1] === match[3] || (match[2] && match[4])) return null
  const first = parts.find(p => p.id === match[1]), second = parts.find(p => p.id === match[3])
  if (!first || !second) return null
  const params = new URLSearchParams(match[5])
  function pose(text: string) {
    const values = text.split('_')
    if (values.length !== 3 || values.some(v => !/^-?\d(?:\.\d{1,5})?$/.test(v))) return
    const [yaw, pitch, zoom] = values.map(Number)
    if (Math.abs(yaw) > 6.284 || Math.abs(pitch) > 6.284 || zoom < .5 || zoom > 3) return
    return { yaw, pitch, zoom }
  }
  const left = pose(params.get('a') ?? '0_0_1'), right = pose(params.get('b') ?? '')
  if (!left || (params.has('b') && !right)) return null
  const half = match[2] || match[4]
  const shared: PairView & { hash: string } = {
    hash, left, right, last: params.get('son') === '2' ? 1 : 0,
    relative: params.get('olcek') === '1', illustration: params.get('gorsel') === '1',
    side: half ? { id: match[2] ? first.id : second.id, side: half === '-sol' ? 'Sol' : 'Sağ' } : undefined,
  }
  return { first, second, shared }
}

export type Landmark = { name: string; latin: string; x: number; y: number; note?: string }
export type TheatrePlate = { structure_id: string; title: string; latin: string; guide: [number, number][]; landmarks: Landmark[] }
export type Prefs = {
  tsm: boolean
  lite: boolean
  large: boolean
  labels: boolean
  labelLang: 'tr' | 'la'
  opacity: number
  selected: string
  layers: string[] | null
}
export const normalize = (text: string) =>
  text
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replaceAll('ı', 'i')
    .trim()

// Search can span both languages and word orders. Keep grading exact.
export function wordMatch(query: string) {
  const words = query.split(/[^\p{L}\p{N}]+/u).filter(Boolean)
  return (text: string) => words.length > 1 && words.every(word => text.includes(word))
}

// Rank names before incidental mentions, e.g. Ulna before a muscle containing “ulnaris”.
export function findStructures(parts: Structure[], search: string, systems: System[] = []) {
  const query = normalize(search)
  if (!query) return parts
  const titles = new Map(systems.map(s => [s.id, normalize(s.title)]))
  const matches = wordMatch(query)
  return parts.flatMap(part => {
    const name = normalize(part.name), latin = normalize(part.latin)
    const topic = titles.get(part.system_id) ?? ''
    const rank = name === query || latin === query ? 0
      : name.startsWith(query) || latin.startsWith(query) ? 1
      : name.includes(query) || latin.includes(query) ? 2
      : matches(`${name} ${latin}`) ? 3
      : normalize(part.value).includes(query) || normalize(part.location).includes(query) ? 4
      : topic.includes(query) || matches(`${name} ${latin} ${topic} ${normalize(part.location)}`) ? 5 : -1
    return rank === -1 ? [] : [{ rank, part }]
  }).sort((a, b) => a.rank - b.rank).map(item => item.part)
}

let browserId = ''
function getBrowserId() {
  if (browserId) return browserId
  try {
    browserId = localStorage.getItem('anatomiar-session') || ''
  } catch {
    /* storage is optional in embedded browsers */
  }
  if (!/^[a-f0-9-]{36,80}$/i.test(browserId)) {
    browserId = Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) =>
      b.toString(16).padStart(2, '0'),
    ).join('')
    try {
      localStorage.setItem('anatomiar-session', browserId)
    } catch {
      /* retain the in-memory key */
    }
  }
  return browserId
}
export async function api<T>(resource: string, method = 'GET', body?: object): Promise<T> {
  const headers: Record<string, string> = {}
  if (resource !== 'atlas' && resource !== 'academy') headers.Authorization = 'Bearer ' + getBrowserId()
  if (body) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api/' + resource, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    keepalive: method !== 'GET',
  })
  if (!response.ok) throw new Error('İşlem başarısız: ' + response.status)
  return response.json()
}
const readBookmarks = async () =>
  (await api<{ structure_id: string }[]>('bookmarks')).map((b) => b.structure_id)

// The operating room and the location exercise share one set of coordinates.
export function usePlates(parts: Structure[], supplied?: TheatrePlate[]) {
  const [plates, setPlates] = useState<TheatrePlate[]>(supplied ?? [])
  const [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (supplied) return
    const controller = new AbortController()
    async function load() {
      try {
        const res = await fetch('/api/theatre', { signal: controller.signal })
        if (!res.ok) throw new Error()
        const models = (await res.json() as TheatrePlate[]).filter(p => parts.some(s => s.id === p.structure_id))
        if (!models.length) throw new Error()
        if (!controller.signal.aborted) setPlates(models)
      } catch { if (!controller.signal.aborted) setFailed(true) }
    }
    void load()
    return () => controller.abort()
  }, [attempt, parts, supplied])
  return { plates, failed, retry: () => { setFailed(false); setAttempt(n => n + 1) } }
}

export function useAtlas() {
  const [systems, setSystems] = useState<System[]>([])
  const parts = useMemo(() => systems.flatMap(s => s.structures), [systems])
  const [prefs, setPrefs] = useState<Prefs | null>(null)
  const [bookmarks, setBookmarks] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(false)
  const [toast, setToast] = useState('')
  const toastTimer = useRef(0)
  const pending = useRef(Promise.resolve())
  const prefVersion = useRef(0)
  const bookVersion = useRef(0)
  const latest = useRef<Prefs | null>(null)
  const recentBooks = useRef<string[]>([])
  const notify = (message: string) => {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }
  const load = async () => {
    try {
      const [all, settings, saved] = await Promise.all([
        api<System[]>('atlas'),
        api<Prefs>('preferences'),
        readBookmarks(),
      ])
      if (!all.length || !all.every((s) => s.structures.length)) throw new Error('Atlas boş')
      for (const system of all) {
        system.structures.sort((a, b) => a.position - b.position)
        for (const part of system.structures) {
          const description = part.detail?.trim() || part.summary?.trim() || part.note?.trim() ||
            `${part.name} · ${system.title}${part.location ? ' · ' + part.location : ''}`
          part.detail = part.detail?.trim() || description
          part.summary = part.summary?.trim() || description
          part.note = part.note?.trim() || [part.latin, part.location].filter(Boolean).join(' · ')
        }
      }
      setSystems(all)
      setPrefs(settings)
      latest.current = settings
      setBookmarks(saved)
      recentBooks.current = saved
    } catch {
      setError(true)
    } finally {
      setLoading(false)
    }
  }
  const retry = () => {
    setLoading(true)
    setError(false)
    void load()
  }
  useEffect(() => {
    const initialLoad = window.setTimeout(load, 0)
    return () => {
      window.clearTimeout(initialLoad)
      window.clearTimeout(toastTimer.current)
    }
  }, [])
  function update(changes: Partial<Prefs>) {
    const before = latest.current
    if (!before) return
    const value = { ...before, ...changes }
    latest.current = value
    setPrefs(value)
    const n = ++prefVersion.current
    pending.current = pending.current.then(async () => {
      try {
        await api('preferences', 'PUT', value)
        const next = await api<Prefs>('preferences')
        if (n === prefVersion.current) {
          setPrefs(next)
          latest.current = next
        }
      } catch {
        notify('Ayarlar kaydedilemedi. Bağlantınızı kontrol edin.')
      }
    })
  }
  function toggleBookmark(id: string) {
    const prev = recentBooks.current
    const remove = prev.includes(id)
    const next = remove ? prev.filter((x) => x !== id) : [id, ...prev]
    setBookmarks(next)
    recentBooks.current = next
    const n = ++bookVersion.current
    pending.current = pending.current.then(async () => {
      try {
        await api('bookmarks', remove ? 'DELETE' : 'POST', { structure_id: id })
        const stored = await readBookmarks()
        if (n === bookVersion.current) {
          setBookmarks(stored)
          recentBooks.current = stored
          notify(remove ? 'Kaydedilenlerden kaldırıldı.' : 'Kaydedilenlere eklendi.')
        }
      } catch {
        if (n === bookVersion.current) {
          setBookmarks(prev)
          recentBooks.current = prev
        }
        notify('Kayıt değiştirilemedi. Lütfen tekrar deneyin.')
      }
    })
  }
  return {
    systems,
    parts,
    prefs,
    update,
    bookmarks,
    toggleBookmark,
    loading,
    error,
    retry,
    toast,
    notify,
  }
}
