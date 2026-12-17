import { useEffect, useRef, useState } from 'react'
import { decode, H, idOf, validID } from './engine.js'
import { date, request } from './api.js'
import { cache } from './storage.js'
import { latest } from './plan.js'

export function mergeSamples(old, added) {
  const all = new Map(old.map((s) => [s.hour, s]))
  for (const s of added) all.set(s.hour, s)
  return [...all.values()].sort((a, b) => b.hour - a.hour).slice(0, 32)
}

export function useMarket(enabled) {
  const [market, setMarket] = useState({ snapshots: [], aliases: {} })
  const [status, setStatus] = useState('Loading saved rates…')
  const [busy, setBusy] = useState(false)
  const [warning, warn] = useState('')
  const current = useRef(market),
    active = useRef(null),
    ready = useRef(false)
  const lastAttempt = useRef(0)
  function update(value) {
    current.current = value
    setMarket(value)
    cache(value).catch(() =>
      warn('Browser cache unavailable. Market samples will last for this session.'),
    )
  }
  function replace(data) {
    active.current?.abort()
    active.current = null
    ready.current = true
    setBusy(false)
    update(data)
    setStatus('Market data imported.')
  }
  async function sync() {
    if (!ready.current || active.current || !enabled) return
    const controller = new AbortController()
    const { signal } = controller
    active.current = controller
    setBusy(true)
    lastAttempt.current = Date.now()
    let data = current.current,
      added = []
    const hour = latest()
    try {
      for (const offset of [0, 1, 3, 6, 12, 24]) {
        const target = hour - offset * H
        if (data.snapshots.some((s) => s.hour === target)) continue
        if (added.length) await new Promise((r) => setTimeout(r, 1050))
        if (signal.aborted) return
        setStatus('Loading hour ending ' + date(target + H) + '…')
        const raw = await request('market', { hour: target / 1000 }, '', signal)
        if (raw.next_change_id === target / 1000) continue
        added.push(decode(raw, target))
      }
    } catch (e) {
      if (!signal.aborted)
        setStatus('Sync failed. ' + e.message + ' Use Markets to import a GGG JSON file.')
      if (!added.length) return
    } finally {
      if (!signal.aborted) {
        if (added.length) {
          data = { ...data, snapshots: mergeSamples(data.snapshots, added) }
          update(data)
        }
        active.current = null
        setBusy(false)
      }
    }
    if (signal.aborted) return
    setStatus(
      data.snapshots.some((s) => s.hour === hour) ? 'Completed hours only.' : 'Latest hour pending.',
    )
    if (!data.namedAt || Date.now() - data.namedAt > 7 * 24 * H) {
      try {
        const { lua } = await request('names', {}, '', signal)
        if (current.current !== data || signal.aborted) return
        const aliases = { ...data.aliases }
        for (const m of lua.matchAll(
          /\[\s*["'](Metadata\/Items\/[^"'\]]+)["']\s*\]\s*=\s*"([^"\r\n]{1,110})"/g,
        )) {
          const id = idOf(m[1])
          if (validID(id)) aliases[id] = m[2]
        }
        update({ ...data, aliases, namedAt: Date.now() })
      } catch {
        /* Rate IDs remain usable without optional labels. */
      }
    }
  }
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    async function start() {
      if (!ready.current) {
        const data = await cache().catch(() => null)
        if (cancelled || ready.current) return
        if (data) {
          current.current = data
          setMarket(data)
        }
        ready.current = true
      }
      sync()
    }
    start()
    const timer = setInterval(() => {
      if (
        Date.now() - lastAttempt.current > 15 * 60000 &&
        !current.current.snapshots.some((s) => s.hour === latest())
      )
        sync()
    }, 30000)
    return () => {
      cancelled = true
      clearInterval(timer)
      active.current?.abort()
      active.current = null
      setBusy(false)
    }
  }, [enabled])
  return {
    market,
    sync,
    status,
    busy,
    warning,
    replace,
    importFiles: async (files) => {
      const rows = []
      for (const f of Array.from(files).slice(0, 32)) rows.push(decode(JSON.parse(await f.text())))
      replace({ ...current.current, snapshots: mergeSamples(current.current.snapshots, rows) })
    },
  }
}
