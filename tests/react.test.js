import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { IDBFactory } from 'fake-indexeddb'
import { setTimeout as delay } from 'node:timers/promises'
import { KEY, backup, newBook, restore } from '../src/lib/storage.js'
import { origin } from '../server/api.js'
import { diagnostic, openAI } from '../src/lib/openai.js'
import { D, X, H } from '../src/lib/engine.js'
import { latest } from '../src/lib/plan.js'

const secret = 'sk-synthetic-key-local-000000000'
const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
const script = readFileSync(
  new URL('../dist' + html.match(/src="(\/assets\/[^"]+.js)"/)[1], import.meta.url),
  'utf8',
)
async function launch(previous = {}, { url = origin, respond, db, now } = {}) {
  const app = new JSDOM(html, { url, runScripts: 'outside-only', pretendToBeVisual: true })
  const { window: w } = app,
    doc = w.document,
    requests = []
  for (const [k, v] of Object.entries(previous)) w.localStorage.setItem(k, v)
  if (db) w.indexedDB = db
  if (now) w.Date.now = () => now
  // Match the browser's abort signals, including AbortSignal.any for proxy timeouts.
  w.AbortController = AbortController
  w.AbortSignal = AbortSignal
  // jsdom 23 exposes HTMLDialogElement without the native modal methods.
  w.HTMLDialogElement.prototype.showModal ??= function () {
    this.open = true
  }
  w.HTMLDialogElement.prototype.close ??= function () {
    this.open = false
  }
  w.fetch = async (path, options) => {
    requests.push({ path, ...options })
    if (respond) return respond(path, options)
    const reply =
      path === '/api/models'
        ? { models: ['gpt-4.1-mini', 'gpt-5-mini'] }
        : path === '/api/test-review'
          ? { ok: true, model: 'gpt-5-mini' }
          : path === '/api/review'
            ? {
                route: 0,
                reason: 'Wait for price confirmation.',
                check: 'Verify quotes.',
                risk: 'Low volume.',
              }
            : { error: 'No external calls in test.' }
    return { ok: !reply.error, json: async () => reply }
  }
  w.eval(script)
  await delay(75)
  const text = () => doc.body.textContent
  const click = async (label) => {
    const scope = doc.querySelector('dialog[open]') || doc
    const b = Array.from(scope.querySelectorAll('button')).find((x) => x.textContent === label)
    assert(b && !b.disabled, 'Missing or disabled button ' + label + ' in ' + text().slice(0, 500))
    b.click()
    await delay(30)
  }
  const type = (selector, value) => {
    const input = doc.querySelector(selector)
    assert(input, selector)
    Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, 'value').set.call(input, String(value))
    input.dispatchEvent(new w.Event('input', { bubbles: true }))
  }
  const snapshot = () => ({ ...w.localStorage })
  return { w, doc, requests, text, click, type, snapshot }
}
test('Save, reload, check, edit balances, fill, reload, undo and forget in compiled React', async () => {
  let site = await launch()
  try {
    await site.click('Settings')
    site.type('[type="password"]', secret)
    await site.click('Save settings')
    assert.equal(site.w.localStorage.getItem(KEY), secret)
    assert.equal(site.doc.querySelector('[type="password"]').value, '')
    assert(!site.doc.body.innerHTML.includes(secret))
    const afterSave = site.snapshot()
    site.w.close()
    site = await launch(afterSave)
    await site.click('Settings')
    assert.match(site.text(), /Key saved in this browser/)
    await site.click('Check models')
    assert.match(site.text(), /key lists the selected model/)
    assert.equal(site.requests.at(-1).headers.Authorization, 'Bearer ' + secret)
    assert(!site.requests.at(-1).body.includes(secret))
    await site.click('Test review')
    assert.match(site.text(), /Test passed/)
    assert(site.requests.filter((r) => r.path === '/api/market').every((r) => !r.headers.Authorization))
    await site.click('Planner')
    await site.click('Edit inventory')
    site.type('[name=qty1]', 1000)
    site.type('[name=gold]', 8000)
    await site.click('Save inventory')
    assert.match(site.text(), /1,000 Exalted Orb/)
    await site.click('Add quote')
    site.type('[name=pay]', 800)
    site.type('[name=get]', 4)
    site.type('[name=cost]', 3200)
    await site.click('Save quote')
    await site.click('Review market')
    assert.match(site.text(), /Wait for price confirmation/)
    await site.click('1')
    await site.click('Record first fill')
    site.type('[name=pay]', 400)
    site.type('[name=get]', 2)
    site.type('[name=cost]', 1600)
    await site.click('Confirm fill')
    assert.match(site.text(), /600 Exalted Orb/)
    assert.match(site.text(), /2 Divine Orb/)
    assert.match(site.text(), /6,400/)
    const afterFill = site.snapshot()
    assert(
      !backup(JSON.parse(afterFill['divine-route.portfolio.v2']), {
        snapshots: [],
        aliases: {},
      }).includes(secret),
    )
    site.w.close()
    site = await launch(afterFill)
    assert.match(site.text(), /600 Exalted Orb/)
    await site.click('Trade log')
    await site.click('Undo last fill')
    assert.match(site.doc.querySelector('dialog[open]').textContent, /400 Exalted Orb for 2 Divine Orb/)
    await site.click('Cancel')
    assert.match(site.text(), /Undo last fill/)
    await site.click('Undo last fill')
    await site.click('Undo fill')
    assert.match(site.text(), /1,000 Exalted Orb/)
    await site.click('Try practice')
    assert.match(site.text(), /Record first fill/)
    await site.click('Exit practice')
    assert.match(site.text(), /1,000 Exalted Orb/)
    await site.click('Settings')
    await site.click('Forget key')
    assert.equal(site.w.localStorage.getItem(KEY), null)
    const cleared = site.snapshot()
    site.w.close()
    site = await launch(cleared)
    assert.match(site.text(), /Add API key/)
    assert.equal(site.w.localStorage.getItem(KEY), null)
  } finally {
    site.w.close()
  }
})
test('Planner dialogs keep the page mounted and contain validation, dismissal and edits', async () => {
  const { w, doc, click, type, snapshot, text } = await launch()
  try {
    await click('Try practice')
    const saved = snapshot()
    const comparison = doc.querySelector('table')
    await click('Edit inventory')
    const editor = doc.querySelector('dialog[open]')
    assert.equal(
      doc.getElementById(editor.getAttribute('aria-labelledby')).textContent,
      'Edit inventory',
    )
    assert.equal(doc.querySelector('table'), comparison)
    type('[name=qty0]', 20)
    editor.dispatchEvent(new w.Event('cancel', { cancelable: true }))
    await delay(30)
    assert.equal(doc.querySelector('dialog'), null)
    assert.match(text(), /1,200 Exalted Orb/)
    await click('Record first fill')
    assert.ok(doc.querySelector('[name=pay]').value)
    type('[name=pay]', 1e6)
    await click('Confirm fill')
    assert.match(doc.querySelector('dialog [role=alert]').textContent, /not have enough/)
    await click('Cancel')
    await click('Trading limits')
    type('[name=slip]', 3)
    await click('Apply limits')
    assert.equal(doc.querySelector('dialog'), null)
    await click('Trading limits')
    assert.equal(doc.querySelector('[name=slip]').value, '3')
    await click('Cancel')
    assert.deepEqual(snapshot(), saved)
  } finally {
    w.close()
  }
})
test('Market history and quotes keep the selected direction and search in place', async () => {
  const { w, doc, click, type, text } = await launch()
  try {
    await click('Try practice')
    await click('Markets')
    const search = doc.querySelector('[type=search]')
    type('[type=search]', 'Exalted Orb')
    await delay(30)
    const [from, to] = Array.from(
      doc.querySelectorAll('tbody tr:first-child td'),
      (td) => td.textContent,
    )
    await click('View')
    assert.equal(doc.querySelector('dialog h2').textContent, to + ' per ' + from)
    assert.equal(doc.querySelectorAll('dialog tbody tr').length, 25)
    await click('Invert rate')
    assert.equal(doc.querySelector('dialog h2').textContent, from + ' per ' + to)
    await click('Enter quote')
    assert.equal(doc.querySelectorAll('dialog[open]').length, 1)
    assert.equal(doc.querySelector('[name=a]').value, to)
    assert.equal(doc.querySelector('[name=b]').value, from)
    await click('Cancel')
    assert.equal(doc.querySelector('[type=search]'), search)
    await click('View')
    await click('Enter quote')
    type('[name=pay]', 200)
    type('[name=get]', 1)
    type('[name=cost]', 800)
    await click('Save quote')
    assert.equal(doc.querySelector('dialog'), null)
    assert.equal(doc.querySelector('[type=search]').value, 'Exalted Orb')
    await click('Planner')
    assert.match(text(), /Remove quote/)
  } finally {
    w.close()
  }
})
test('Restoring a backup requires confirmation with the file name', async () => {
  const { w, doc, click, snapshot } = await launch()
  try {
    const saved = snapshot()
    await click('Settings')
    const input = doc.querySelector('input[type=file]')
    const file = { name: 'portfolio.json', text: async () => JSON.stringify(newBook('Imported')) }
    Object.defineProperty(input, 'files', { value: [file] })
    input.dispatchEvent(new w.Event('change', { bubbles: true }))
    await delay(30)
    assert.match(doc.querySelector('dialog[open]').textContent, /portfolio.json/)
    await click('Cancel')
    assert.deepEqual(snapshot(), saved)
    input.dispatchEvent(new w.Event('change', { bubbles: true }))
    await delay(30)
    await click('Replace portfolio')
    assert.equal(doc.querySelector('dialog'), null)
    assert.equal(doc.querySelector('select').value, 'Imported')
  } finally {
    w.close()
  }
})
test('Windows v1 backup imports with automatic calls off and strips unrelated properties', () => {
  const old = { ...newBook(), auto: true, key: secret, snapshots: [], aliases: {} }
  const restored = restore({ version: 1, data: old })
  assert.equal(restored.book.auto, false)
  assert(!JSON.stringify(restored).includes(secret))
})
test('OpenAI client validates route IDs and redacts upstream errors', async () => {
  const sent = async (url, opts) => {
    assert.equal(url, 'https://api.openai.com/v1/responses')
    assert.equal(opts.headers.Authorization, 'Bearer ' + secret)
    assert.equal(JSON.parse(opts.body).text.format.strict, true)
    assert(!opts.body.includes(secret))
    return Response.json({
      status: 'completed',
      output: [
        {
          type: 'message',
          content: [
            {
              type: 'output_text',
              text: JSON.stringify({ route: 2, check: 'OK', reason: 'test', risk: 'test' }),
            },
          ],
        },
      ],
    })
  }
  await assert.rejects(
    openAI('review', secret, { model: 'gpt-5-mini', data: { routes: [{}] } }, sent),
    /invalid route/,
  )
  const msg = diagnostic(
    404,
    { error: { message: 'Unknown model ' + secret, code: 'model_not_found' } },
    'req_test',
    secret,
  )
  assert(!msg.includes(secret))
  assert.match(msg, /model_not_found/)
  assert.match(msg, /req_test/)
})

const hosted = 'https://poe2trade.netlify.app'
const modelsUrl = 'https://api.openai.com/v1/models'
const responsesUrl = 'https://api.openai.com/v1/responses'

function mockExchange(hour, league) {
  return Response.json({
    next_change_id: hour + 3600,
    markets: [{ league, market_pair: [X, D], volume_traded: { [X]: 80000, [D]: 400 } }],
  })
}

async function waitForSync(site) {
  for (let i = 0; i < 160; i++) {
    if (site.text().includes('Sync rates') && !site.text().includes('Loading saved rates')) return
    await delay(50)
  }
  assert.fail('Sync did not finish. ' + site.text().slice(0, 240))
}

test('Hosted sync caches each proxied hour and item names across refreshes and reloads', async () => {
  const db = new IDBFactory()
  const hour = latest()
  const league = newBook().league
  const respond = (path) => {
    if (path === '/api/names')
      return new Response('["Metadata/Items/Currency/' + X + '"] = "Sample item"')
    const match = path.match(/^\/api\/market\/(\d+)$/)
    return match ? mockExchange(+match[1], league) : new Response('', { status: 404 })
  }
  const options = { url: hosted, db, respond, now: hour + H + 60000 }
  let site = await launch({ [KEY]: secret }, options)
  try {
    await waitForSync(site)
    assert.match(site.text(), /Completed hours only/)
    assert.deepEqual(
      site.requests.map((r) => r.path),
      [
        ...[0, 1, 3, 6, 12, 24].map((offset) => '/api/market/' + (hour - offset * H) / 1000),
        '/api/names',
      ],
    )
    for (const r of site.requests) {
      assert.equal(r.method, 'GET')
      assert.equal(r.credentials, 'omit')
      assert.equal(r.redirect, 'error')
      assert.equal(r.headers?.Authorization, undefined)
      assert.equal(r.body, undefined)
    }
    await site.click('Sync rates')
    assert.match(site.text(), /Rates are up to date/)
    assert.equal(site.requests.length, 7)
    const saved = site.snapshot()
    site.w.close()
    site = await launch(saved, options)
    await waitForSync(site)
    assert.equal(site.requests.length, 0)
    assert.match(site.text(), /Rates are up to date/)
    await site.click('Markets')
    assert.match(site.text(), /Sample item/)
    await site.click('View')
    assert.equal(site.doc.querySelectorAll('dialog tbody tr').length, 6)
    await site.click('Close')
    site.w.Date.now = () => options.now + H
    await site.click('Sync rates')
    await waitForSync(site)
    assert.deepEqual(
      site.requests.map((r) => r.path),
      ['/api/market/' + (hour + H) / 1000],
    )
  } finally {
    site.w.close()
  }
})

test('Hosted model check and reviews send the saved key directly to OpenAI only', async () => {
  const respond = (path) => {
    if (path === modelsUrl) return Response.json({ data: [{ id: 'gpt-5-mini' }] })
    if (path === responsesUrl)
      return Response.json({
        status: 'completed',
        output: [
          {
            type: 'message',
            content: [
              {
                type: 'output_text',
                text: JSON.stringify({
                  route: 0,
                  reason: 'Wait for more volume.',
                  check: 'Price',
                  risk: 'Fees',
                }),
              },
            ],
          },
        ],
      })
    return new Response('Missing proxy', { status: 404 })
  }
  const book = newBook()
  const profile = book.profiles[book.league]
  profile.bag = { [X]: 1000 }
  profile.quotes = [{ a: X, b: D, pay: 800, get: 4, cost: 3200, ts: Date.now() }]
  const site = await launch(
    { 'divine-route.portfolio.v2': JSON.stringify(book) },
    { url: hosted, respond },
  )
  try {
    assert.match(site.text(), /Market service HTTP 404/)
    await site.click('Settings')
    site.type('[type=password]', secret)
    await site.click('Save settings')
    assert.equal(site.w.localStorage.getItem(KEY), secret)
    await site.click('Check models')
    assert.match(site.text(), /key lists the selected model/)
    await site.click('Test review')
    assert.match(site.text(), /Test passed/)
    await site.click('Planner')
    await site.click('Review market')
    assert.match(site.text(), /Wait for more volume/)
    const calls = site.requests.filter((r) => r.headers?.Authorization)
    assert.deepEqual(
      calls.map((r) => [r.method, r.path]),
      [
        ['GET', modelsUrl],
        ['POST', responsesUrl],
        ['POST', responsesUrl],
      ],
    )
    for (const call of calls) {
      assert.equal(call.headers.Authorization, 'Bearer ' + secret)
      assert.equal(call.credentials, 'omit')
      assert.equal(call.redirect, 'error')
      assert.equal(call.cache, 'no-store')
      assert(!call.body?.includes(secret))
    }
    const probe = JSON.parse(calls[1].body)
    assert.deepEqual(JSON.parse(probe.input), { test: true, routes: [] })
    const review = JSON.parse(calls[2].body)
    assert.equal(review.store, false)
    assert.equal(review.text.format.strict, true)
    assert.equal(JSON.parse(review.input).routes.length, 1)
    assert(!site.doc.body.innerHTML.includes(secret))
    await site.click('Settings')
    await site.click('Forget key')
    assert.equal(site.w.localStorage.getItem(KEY), null)
  } finally {
    site.w.close()
  }
})
