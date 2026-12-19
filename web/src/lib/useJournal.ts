// IndexedDB 일지 목록 훅 (개인 기록은 이 기기에서만 읽고 쓴다)
import { useCallback, useEffect, useState } from 'react'
import { getEntry, listEntries } from './db'
import type { JournalEntry } from './journal'

export function useEntries(): { entries: JournalEntry[] | null; error: string | null; reload: () => void } {
  const [entries, setEntries] = useState<JournalEntry[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    listEntries()
      .then((xs) => alive && setEntries([...xs].sort((a, b) => b.created_at.localeCompare(a.created_at))))
      .catch((e) => alive && setError(String(e)))
    return () => {
      alive = false
    }
  }, [tick])
  const reload = useCallback(() => setTick((t) => t + 1), [])
  return { entries, error, reload }
}

export function useEntry(id: string): { entry: JournalEntry | null | undefined; setEntry: (e: JournalEntry) => void; error: string | null } {
  const [entry, setEntry] = useState<JournalEntry | null | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setEntry(undefined)
    getEntry(id)
      .then((e) => alive && setEntry(e ?? null))
      .catch((e) => alive && setError(String(e)))
    return () => {
      alive = false
    }
  }, [id])
  return { entry, setEntry, error }
}
