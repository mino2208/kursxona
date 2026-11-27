import { useMemo, useSyncExternalStore } from 'react'
import { getState, subscribe, persist } from './store.js'
import { getRemote, subscribeRemote } from './remote.js'

/** Bitta jadval qatorlari — faqat shu jadval o'zgarganda qayta chiziladi */
export function useTable(t) {
  return useSyncExternalStore(subscribe, () => getState().tables[t])
}

export function useMeta() {
  return useSyncExternalStore(subscribe, () => getState().meta)
}

export function useSettings() {
  const meta = useMeta()
  return meta.settings || {}
}

/** id -> qator xaritasi */
export function useById(t) {
  const list = useTable(t)
  return useMemo(() => new Map(list.map((r) => [r.id, r])), [list])
}

export function useRecord(t, id) {
  const map = useById(t)
  return map.get(Number(id)) || null
}

export function usePersistStatus() {
  return useSyncExternalStore(persist.subscribeStatus, persist.getStatus)
}

/** Server rejimi holati: sessiya ma'lumoti va jonli ulanish */
export function useRemote() {
  return useSyncExternalStore(subscribeRemote, getRemote)
}
