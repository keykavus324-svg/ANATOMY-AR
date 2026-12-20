import { createContext, useContext, useSyncExternalStore } from 'react'
import type { Prefs } from './atlas'

type Access = { lite: boolean; large: boolean; update: (changes: Partial<Prefs>) => void }
export const AtlasAccess = createContext<Access | null>(null)
export const useAccess = () => useContext(AtlasAccess)!

function subscribe(change: () => void) {
  window.addEventListener('online', change)
  window.addEventListener('offline', change)
  return () => {
    window.removeEventListener('online', change)
    window.removeEventListener('offline', change)
  }
}
export const useOffline = () => useSyncExternalStore(subscribe, () => navigator.onLine === false)
