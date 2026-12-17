import { useEffect, useRef, useState } from 'react'
import { decode, H, idOf, validID } from './engine.js'
import { date, marketHour, itemNames } from './api.js'
import { cache } from './storage.js'
import { latest } from './plan.js'

export function mergeSamples(old, added) {
  const all = new Map(old.map((s) => [s.hour, s]))
  for (const s of added) all.set(s.hour, s)
  return [...all.values()].sort((a, b) => b.hour - a.hour).slice(0, 32)
}

// Backfill once. Keep two earlier samples for the recent median and five for the day's trend.
function missingHours(data, hour) {
  const saved = new Set(data.snapshots.map((s) => s.hour))
  const previous = [...saved].filter((t) => t < hour && t >= hour - 24 * H)
  const enoughHistory = previous.length >= 5 && previous.filter((t) => t >= hour - 3 * H).length >= 2
  const offsets = enoughHistory ? [0, 1] : [0, 1, 3, 6, 12, 24]
  return offsets.map((offset) => hour - offset * H).filter((t) => !saved.has(t))
}

async function refreshNames(data, signal) {
  if (data.namedAt && Date.now() - data.namedAt < 7 * 24 * H) return data
  const lua = await itemNames(signal)
  const aliases = { ...data.aliases }
  for (const m of lua.matchAll(
    /\[\s*["'](Metadata\/Items\/[^"'\]]+)["']\s*\]\s*=\s*"([^"\r\n]{1,110})"/g,
  )) {
    const id = idOf(m[1])
    if (validID(id)) aliases[id] = m[2]
  }
  return { ...data, aliases, namedAt: Date.now() }
}

export function useMarket(enabled) {
  const [market, setMarket] = useState({ snapshots: [], aliases: {} })
  const [status, setStatus] = useState('Loading saved rates…')
  const [busy, setBusy] = useState(false)
  const [warning, warn] = useState('')
  const current = useRef(market),
    active = useRef(null),
    ready = useRef(false)
  const retryAfter = useRef(0)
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
    retryAfter.current = 0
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
    const data = current.current
    const added = []
    const hour = latest()
    const targets = missingHours(data, hour)
    try {
      for (const [i, target] of targets.entries()) {
        if (i) await new Promise((r) => setTimeout(r, 1050))
        if (signal.aborted) return
        setStatus('Loading hour ending ' + date(target + H) + '…')
        const raw = await marketHour(target / 1000, signal)
        if (raw.next_change_id === target / 1000) {
          // At the end of the feed, wait for the next hour before polling again.
          if (target === hour) retryAfter.current = hour + 2 * H
          continue
        }
        added.push(decode(raw, target))
      }
      if (signal.aborted) return
      if (added.length) update({ ...data, snapshots: mergeSamples(data.snapshots, added) })
      setStatus(
        current.current.snapshots.some((s) => s.hour === hour)
          ? targets.length
            ? 'Completed hours only.'
            : 'Rates are up to date.'
          : 'Latest hour pending.',
      )
      const cached = current.current
      const named = await refreshNames(cached, signal).catch(() => cached)
      if (!signal.aborted && named !== cached) update(named)
    } catch (e) {
      if (signal.aborted) return
      if (added.length) update({ ...data, snapshots: mergeSamples(data.snapshots, added) })
      retryAfter.current = Math.min(Date.now() + 15 * 60000, hour + 2 * H)
      setStatus('Sync failed. ' + e.message + ' Use Markets to import a GGG JSON file.')
    } finally {
      if (!signal.aborted) {
        active.current = null
        setBusy(false)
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
        Date.now() >= retryAfter.current &&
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
