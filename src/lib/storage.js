import * as E from './engine.js'

export const KEY = 'divine-route.openai-key'
const BOOK = 'divine-route.portfolio.v2'
const baseLeague = 'Conquerors of Wraeclast'

export function readKey() {
  return localStorage.getItem(KEY) || ''
}
export function saveKey(value) {
  const key = value.trim()
  if (!key) {
    localStorage.removeItem(KEY)
    return ''
  }
  if (!/^[A-Za-z0-9_.-]{12,512}$/.test(key))
    throw Error('Check your API key for spaces or missing characters.')
  localStorage.setItem(KEY, key)
  return key
}

export function newBook(league = baseLeague) {
  return { league, profiles: { [league]: E.blank() }, model: 'gpt-5-mini', auto: false }
}
function bag(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('Invalid inventory.')
  return Object.fromEntries(
    Object.entries(value).map(([id, n]) => {
      if (!E.validID(id) || !E.units(n)) throw Error('Invalid item or quantity.')
      return [id, n]
    }),
  )
}
const gold = (n) => {
  if (n !== null && !E.units(n)) throw Error('Invalid gold amount.')
  return n
}
function follow(plan) {
  if (
    !plan ||
    !Array.isArray(plan.items) ||
    !plan.items.every(E.validID) ||
    !Number.isSafeInteger(plan.until)
  )
    return null
  return { items: plan.items, until: plan.until }
}
function trade(t) {
  E.checkFill(t)
  if (!Number.isSafeInteger(t.ts)) throw Error('Invalid trade date.')
  return { a: t.a, b: t.b, pay: t.pay, get: t.get, cost: t.cost, ts: t.ts }
}
function profile(p) {
  if (
    !E.units(p.reserve) ||
    ![p.share, p.slip, p.minEdge].every(Number.isFinite) ||
    p.share < 1 ||
    p.share > 100 ||
    p.slip < 0 ||
    p.slip > 30 ||
    p.minEdge < 0 ||
    p.minEdge > 200
  )
    throw Error('Invalid trading limits.')
  return {
    bag: bag(p.bag),
    gold: gold(p.gold),
    reserve: p.reserve,
    spendDiv: !!p.spendDiv,
    fees: bag(p.fees),
    quotes: p.quotes.map(trade),
    log: p.log.map((t) => ({
      ...trade(t),
      before: t.before
        ? { bag: bag(t.before.bag), gold: gold(t.before.gold), next: follow(t.before.next) }
        : null,
    })),
    slip: p.slip,
    share: p.share,
    minEdge: p.minEdge,
    next: follow(p.next),
  }
}
export function cleanBook(data) {
  if (
    !E.validID(data?.league) ||
    !data.profiles ||
    typeof data.profiles !== 'object' ||
    !/^(?!sk-)[\w.-]{2,100}$/i.test(data.model)
  )
    throw Error('Choose a valid Divine Route backup.')
  const profiles = Object.fromEntries(
    Object.entries(data.profiles).map(([league, p]) => {
      if (!E.validID(league)) throw Error('Invalid league.')
      return [league, profile(p)]
    }),
  )
  profiles[data.league] ??= E.blank()
  return { league: data.league, model: data.model, auto: data.auto === true, profiles }
}
export function loadBook() {
  const raw = localStorage.getItem(BOOK)
  return raw ? cleanBook(JSON.parse(raw)) : newBook()
}
export function saveBook(data) {
  localStorage.setItem(BOOK, JSON.stringify(cleanBook(data)))
}
export function backup(book, market) {
  return JSON.stringify({
    version: 2,
    data: { ...cleanBook(book), snapshots: market.snapshots, aliases: market.aliases },
  })
}
export function restore(raw) {
  const data = raw.data ?? raw
  const book = cleanBook(data)
  book.auto = false
  const snapshots = (data.snapshots || []).slice(0, 32).map(({ hour, leagues }) => {
    if (!Number.isSafeInteger(hour) || hour % E.H !== 0 || hour > Date.now() - E.H)
      throw Error('Invalid snapshot hour.')
    const valid = Object.entries(leagues).map(([league, rows]) => {
      if (!E.validID(league) || !Array.isArray(rows)) throw Error('Invalid market.')
      return [
        league,
        rows.map(([a, b, x, y, lo, hi]) => {
          if (!E.validID(a) || !E.validID(b) || a === b || !E.whole(x) || !E.whole(y))
            throw Error('Invalid market pair.')
          return [a, b, x, y, Number.isFinite(lo) ? lo : null, Number.isFinite(hi) ? hi : null]
        }),
      ]
    })
    return { hour, leagues: Object.fromEntries(valid) }
  })
  const aliases = Object.fromEntries(
    Object.entries(data.aliases || {}).filter(([id, v]) => E.validID(id) && typeof v === 'string'),
  )
  return { book, market: { snapshots, aliases } }
}

// Market history grows beyond localStorage quotas. Keep the larger dataset in IndexedDB.
let database
async function openCache() {
  if (!database)
    database = new Promise((ok, fail) => {
      const request = indexedDB.open('DivineRoute-market', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('samples')
      request.onsuccess = () => ok(request.result)
      request.onerror = () => fail(request.error)
    })
  return database
}
export async function cache(value) {
  const db = await openCache()
  return new Promise((ok, fail) => {
    const tx = db.transaction('samples', value ? 'readwrite' : 'readonly')
    const store = tx.objectStore('samples')
    const request = value ? store.put(value, 'recent') : store.get('recent')
    tx.oncomplete = () => ok(request.result)
    tx.onabort = () => fail(tx.error)
  })
}
