import { useEffect, useMemo, useRef, useState } from 'react'
import Settings from './components/Settings.jsx'
import Planner from './components/Planner.jsx'
import Forms from './components/Forms.jsx'
import { Markets, TradeLog } from './components/Markets.jsx'
import * as E from './lib/engine.js'
import { useMarket } from './lib/useMarket.js'
import { catalogFor } from './lib/catalog.js'
import { practice, routesFor, bundle } from './lib/plan.js'
import { KEY, backup, loadBook, newBook, readKey, restore, saveBook, saveKey } from './lib/storage.js'
import { requestAI, date, qty } from './lib/api.js'

const practiceOnly = !!document.querySelector('meta[name="practice-only"]')
function initial() {
  if (practiceOnly) return { book: newBook(), key: '' }
  try {
    return { book: loadBook(), key: readKey() }
  } catch {
    return {
      book: newBook(),
      key: '',
      warning: 'Unable to load saved data. Check browser storage before saving changes.',
    }
  }
}
const pages = ['Planner', 'Markets', 'Trade log', 'Settings']
export default function App() {
  const [start] = useState(initial)
  const [book, setBook] = useState(start.book)
  const [apiKey, setApiKey] = useState(start.key)
  const [message, setMessage] = useState(start.warning || '')
  const [demo, setDemo] = useState(() => (practiceOnly ? practice() : null)),
    [page, setPage] = useState('Planner'),
    [form, setForm] = useState(null)
  const [attempt, setAttempt] = useState({}),
    [chosen, select] = useState(null)
  const [epoch, tick] = useState(0)
  const autoNext = useRef(false),
    reviewId = useRef(0)
  const live = useMarket(!demo)
  const market = demo?.market || live.market,
    league = demo ? 'Practice' : book.league
  const p = demo?.profile || book.profiles[league]
  const leagues = [
    ...new Set([
      ...Object.keys(book.profiles),
      ...market.snapshots.flatMap((s) => Object.keys(s.leagues)),
    ]),
  ]
  const hist = useMemo(() => E.history(market.snapshots, league), [market.snapshots, league])
  const catalog = useMemo(() => catalogFor(p, hist, market.aliases), [p, hist, market.aliases])
  const scan = useMemo(() => routesFor(p, hist, Date.now()), [p, hist, epoch])
  const ai = attempt.scan === scan ? attempt : {}
  const index = chosen?.scan === scan ? chosen.index : 0
  const route = index === null ? null : scan.result[index]
  const stale = () =>
    !demo &&
    ((scan.fresh && Date.now() >= hist.end + 3 * E.H) ||
      scan.manual.some((q) => Date.now() - q.ts >= E.TTL))
  useEffect(() => {
    const timer = setInterval(() => {
      if (stale()) tick((n) => n + 1)
    }, 10000)
    return () => clearInterval(timer)
  }, [scan])
  useEffect(() => {
    if (practiceOnly) return
    const listen = (e) => {
      if (e.key === KEY || e.key === null) {
        setApiKey(readKey())
        resetReview()
      }
    }
    window.addEventListener('storage', listen)
    return () => window.removeEventListener('storage', listen)
  }, [])
  function resetReview() {
    reviewId.current++
    setAttempt({})
    select(null)
  }
  function persist(next) {
    saveBook(next)
    setBook(next)
  }
  function settings(key, model, auto) {
    if (!/^(?!sk-)[\w.-]{2,100}$/i.test(model)) throw Error('Enter a valid model ID.')
    if (auto && !key) throw Error('Enter an API key first or turn off automatic reviews.')
    setApiKey(saveKey(key))
    persist({ ...book, model, auto })
    resetReview()
  }
  function forget() {
    setApiKey(saveKey(''))
    resetReview()
    persist({ ...book, auto: false })
  }
  function go(next) {
    setPage(next)
    setForm(null)
    setMessage('')
  }
  function open(kind, leg) {
    if (stale() && leg) {
      tick((n) => n + 1)
      setMessage('A rate expired. Check the updated plan.')
      return
    }
    setMessage('')
    setForm({ kind, leg, route })
  }
  function commit(next, fill = false) {
    if (demo) setDemo({ ...demo, profile: next })
    else persist({ ...book, profiles: { ...book.profiles, [league]: next } })
    resetReview()
    autoNext.current = !!(fill && book.auto && apiKey && !demo)
    setForm(null)
    if (page === 'Markets') {
      setMessage('Quote saved. See the updated routes in Planner.')
    } else {
      setPage('Planner')
      setMessage(fill ? 'Fill recorded. Updated inventory and routes.' : 'Changes saved.')
    }
  }
  function act(fn) {
    try {
      fn()
    } catch (e) {
      setMessage(e.message)
    }
  }
  function changeLeague(l) {
    act(() => {
      persist({ ...book, league: l, profiles: { ...book.profiles, [l]: book.profiles[l] || E.blank() } })
      resetReview()
      go('Planner')
    })
  }
  function togglePractice() {
    setDemo(demo && !practiceOnly ? null : practice())
    resetReview()
    go('Planner')
  }
  async function review() {
    if (!apiKey || demo || ai.loading) return
    if (stale()) {
      tick((n) => n + 1)
      setMessage('A rate expired. Check the new plan.')
      return
    }
    if (!scan.result.length) {
      setMessage('No eligible route. Skipped the AI request.')
      return
    }
    const id = ++reviewId.current
    setAttempt({ scan, loading: true })
    try {
      const data = bundle(p, league, hist, scan, catalog.name)
      const pick = await requestAI('review', { model: book.model, data }, apiKey)
      if (id !== reviewId.current) return
      if (stale()) {
        tick((n) => n + 1)
        setMessage('Rates expired during review.')
        return
      }
      if (!Number.isInteger(pick.route) || pick.route < 0 || pick.route > data.routes.length)
        throw Error('Invalid route from AI.')
      setAttempt({ scan, pick })
      select({ scan, index: pick.route ? pick.route - 1 : null })
    } catch (e) {
      if (id === reviewId.current) setAttempt({ scan, error: e.message })
    }
  }
  useEffect(() => {
    if (autoNext.current) {
      autoNext.current = false
      review()
    }
  }, [scan])
  function exportData() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([backup(book, live.market)], { type: 'application/json' }))
    a.download = 'DivineRoute-' + new Date().toISOString().slice(0, 10) + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
  }
  async function importData(file) {
    try {
      const data = restore(JSON.parse(await file.text()))
      persist(data.book)
      live.replace(data.market)
      resetReview()
      go('Planner')
      setMessage('Portfolio restored. Automatic reviews are off.')
    } catch (e) {
      setMessage('Restore failed. ' + e.message)
    }
  }
  return (
    <main>
      <header>
        <div className="toolbar">
          <h1>
            Divine Route <small>Path of Exile 2</small>
          </h1>
          <nav aria-label="Main">
            {pages.map((tab) => (
              <button
                key={tab}
                disabled={!!demo && tab === 'Settings'}
                aria-current={page === tab ? 'page' : undefined}
                onClick={() => go(tab)}
              >
                {tab}
              </button>
            ))}
          </nav>
          <button onClick={togglePractice}>
            {practiceOnly ? 'Reset practice' : demo ? 'Exit practice' : 'Try practice'}
          </button>
        </div>
        {demo ? (
          <small>Practice uses sample balances and rates. Changes last for this session only.</small>
        ) : (
          <div className="rates">
            <label>
              League
              <select value={league} onChange={(e) => changeLeague(e.target.value)}>
                {leagues.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </select>
            </label>
            <button disabled={live.busy} onClick={live.sync}>
              {live.busy ? 'Syncing…' : 'Sync rates'}
            </button>
            <small role="status">
              {hist.end
                ? `Hour ending ${date(hist.end + E.H)} · ${qty(hist.rows.size / 2)} pairs in history. `
                : 'No saved rates for this league. '}
              {hist.end > 0 && !scan.fresh ? 'Stale rates. Only fresh quotes qualify. ' : ''}
              {live.status} {live.warning}
            </small>
          </div>
        )}
      </header>
      {message && (
        <p role="status" className="message">
          {message}
        </p>
      )}
      {page === 'Planner' ? (
        <Planner
          p={p}
          name={catalog.name}
          scan={scan}
          index={index}
          route={route}
          choose={(index) => select({ scan, index })}
          open={open}
          remove={(q) => act(() => commit({ ...p, quotes: p.quotes.filter((x) => q !== x) }))}
          review={review}
          ai={ai}
          hasKey={!!apiKey}
          settings={() => go('Settings')}
          demo={demo}
        />
      ) : page === 'Markets' ? (
        <Markets
          hist={hist}
          catalog={catalog}
          importFiles={(files) => live.importFiles(files).catch((e) => setMessage(e.message))}
          open={open}
          demo={demo}
        />
      ) : page === 'Trade log' ? (
        <TradeLog p={p} name={catalog.name} open={open} undo={() => act(() => commit(E.undo(p)))} />
      ) : (
        <Settings
          apiKey={apiKey}
          book={book}
          onSave={settings}
          onForget={forget}
          onExport={exportData}
          onImport={importData}
        />
      )}
      {form && (
        <Forms
          form={form}
          p={p}
          name={catalog.name}
          catalog={catalog}
          close={() => setForm(null)}
          route={form.route}
          done={commit}
        />
      )}
      <footer>Divine Route · React 2.0 · Independent of Grinding Gear Games</footer>
    </main>
  )
}
