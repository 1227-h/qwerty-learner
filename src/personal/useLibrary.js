import { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'
import { mergeWords } from './model.mjs'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
export const supabase = url && key ? createClient(url, key) : null

const empty = { words: [], attempts: [], pendingWords: [], pendingAttempts: [] }
const storageKey = scope => `qwerty-personal:v1:${scope}`
const read = scope => JSON.parse(localStorage.getItem(storageKey(scope)) ?? 'null') ?? empty
const attemptUnion = (left, right) => [...new Map([...left, ...right].map(row => [row.id, row])).values()]

async function readTable(table, order, userId) {
  const items = []
  const pageSize = 500
  for (let start = 0; ; start += pageSize) {
    const { data, error } = await supabase.from(table).select('*').eq('user_id', userId).order(order).range(start, start + pageSize - 1)
    if (error) throw error
    items.push(...data)
    if (data.length < pageSize) return items
  }
}

export function useLibrary() {
  const [session, setSession] = useState(null)
  const [status, setStatus] = useState(supabase ? '本机保存 · 未登录' : '本机保存 · 云同步尚未配置')
  const [version, refresh] = useState(0)
  const userId = session?.user?.id
  const scope = userId ?? 'guest'
  const library = read(scope)

  function save(target, value) {
    localStorage.setItem(storageKey(target), JSON.stringify(value))
    refresh(old => old + 1)
  }

  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, current) => setSession(current))
    function fromAnotherTab(event) {
      if (event.key?.startsWith('qwerty-personal:v1:')) refresh(old => old + 1)
    }
    window.addEventListener('storage', fromAnotherTab)
    return () => {
      data.subscription.unsubscribe()
      window.removeEventListener('storage', fromAnotherTab)
    }
  }, [])

  useEffect(() => {
    if (!userId) {
      if (supabase) setStatus('本机保存 · 未登录')
      return
    }
    let cancelled = false
    let busy = false
    async function sync() {
      if (cancelled || busy) return
      busy = true
      const snapshot = read(userId)
      try {
        for (let i = 0; i < snapshot.pendingWords.length; i += 100) {
          const { error } = await supabase.rpc('merge_personal_words', { changes: snapshot.pendingWords.slice(i, i + 100) })
          if (error) throw error
        }
        for (let i = 0; i < snapshot.pendingAttempts.length; i += 100) {
          const batch = snapshot.pendingAttempts.slice(i, i + 100).map(row => ({ ...row, user_id: userId }))
          const { error } = await supabase.from('personal_attempts').upsert(batch, { onConflict: 'user_id,id', ignoreDuplicates: true })
          if (error) throw error
        }
        const [words, attempts] = await Promise.all([
          readTable('personal_words', 'word_key', userId), readTable('personal_attempts', 'id', userId),
        ])
        if (cancelled) return
        const latest = read(userId)
        const sentWords = new Set(snapshot.pendingWords.map(row => row.change_id))
        const sentAttempts = new Set(snapshot.pendingAttempts.map(row => row.id))
        const filteredWords = latest.pendingWords.filter(row => !sentWords.has(row.change_id))
        const filteredAttempts = latest.pendingAttempts.filter(row => !sentAttempts.has(row.id))
        const merged = {
          words: mergeWords(words, latest.words), attempts: attemptUnion(attempts, latest.attempts),
          pendingWords: filteredWords, pendingAttempts: filteredAttempts,
        }
        if (JSON.stringify(merged) !== JSON.stringify(latest)) save(userId, merged)
        setStatus(filteredWords.length || filteredAttempts.length ? '等待同步' : '云端已同步')
      } catch {
        if (!cancelled) setStatus('同步未完成 · 已保存在本机')
      } finally {
        busy = false
      }
    }
    void sync()
    const timer = setInterval(sync, 12000)
    window.addEventListener('online', sync)
    return () => {
      cancelled = true
      clearInterval(timer)
      window.removeEventListener('online', sync)
    }
  }, [userId, Boolean(library.pendingWords.length || library.pendingAttempts.length)])

  function saveWords(entries) {
    const latest = read(scope)
    const edited_at = new Date().toISOString()
    const rows = entries.map(entry => ({ word_key: entry.key, entry, edited_at, change_id: crypto.randomUUID() }))
    save(scope, {
      ...latest, words: mergeWords(latest.words, rows),
      pendingWords: userId ? mergeWords(latest.pendingWords, rows) : [],
    })
  }

  function recordAttempt(word_key, correct) {
    const latest = read(scope)
    const row = { word_key, correct, id: crypto.randomUUID(), attempted_at: new Date().toISOString() }
    save(scope, {
      ...latest, attempts: [...latest.attempts, row], pendingAttempts: userId ? [...latest.pendingAttempts, row] : [],
    })
  }

  function importGuest() {
    const current = read(scope)
    const existing = new Set(current.words.map(row => row.word_key))
    const guest = read('guest')
    const rows = guest.words.filter(row => !row.entry.deleted && !existing.has(row.word_key))
    saveWords(rows.map(row => row.entry))
  }

  return { session, status, library, saveWords, recordAttempt, importGuest, scope, version }
}
