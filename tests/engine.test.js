import assert from 'node:assert/strict'
import * as E from '../src/lib/engine.js'
const { D, X, C, A, V, H, TTL } = E
const league = 'Conquerors of Wraeclast'
const stamp = Math.floor(Date.now() / H) * H
const real = [
  [V, C, 25642, 8266],
  [V, D, 17805, 179],
  [V, A, 37, 3],
  [V, X, 20495, 52542],
  [C, D, 2698334, 90008],
  [C, A, 75326, 11630],
  [C, X, 108917, 772826],
  [D, A, 2856, 12377],
  [D, X, 17818, 3636945],
  [A, X, 4453, 179217],
]
function digest(t = stamp) {
  const markets = real.concat([[C, 'NoTrades', 0, 0]]).map(([a, b, x, y]) => {
    const market_pair = [a, b].map((i) => 'Metadata/Items/Currency/' + i)
    return { league, market_pair, volume_traded: { [market_pair[0]]: x, [market_pair[1]]: y } }
  })
  return { next_change_id: t / 1000, markets }
}
const snap = E.decode(digest()),
  h = E.history([snap], league)
assert.equal(h.rows.size, 20)
assert.equal(h.rows.get(E.key(X, D))[0].r, 17818 / 3636945)
assert.equal(E.history([snap], 'Other').rows.size, 0)
assert.throws(() => E.decode(digest(), stamp - 2 * H))
const p = { ...E.blank(), bag: { [X]: 1200, [D]: 100 }, gold: 200000 }
const report = E.analyze(p, h)
assert(report.result.length > 0)
assert(report.result.every((r) => r.src !== D && r.legs.length <= 3 && r.pay <= 1200))
assert.equal(report.result.find((t) => t.kind === 'direct').get, 5)
assert.equal(E.analyze({ ...p, gold: 799 }, h).result.filter((r) => r.dest === D).length, 0)
assert.equal(E.analyze(p, h, stamp + 3 * H).result.length, 0)
console.log(
  'Real-volume sample, zero trades, league isolation, rounding, reserves, fees and freshness passed.',
)
const now = Date.now(),
  empty = E.history([], 'offline')
const q = (a, b, pay, get, cost) => ({ a, b, pay, get, cost, ts: now })
const manual = {
  ...p,
  bag: { [X]: 1000 },
  quotes: [q(X, C, 1000, 200, 1000), q(C, D, 200, 10, 2000), q(X, D, 1000, 5, 500)],
}
const top = E.analyze(manual, empty, now).result[0]
assert.equal(top.get, 10)
assert.equal(top.extra, 5)
assert.equal(top.gold, 3000)
assert.equal(E.analyze(manual, empty, now + TTL).result.length, 0)
const filled = E.fill(manual, q(X, C, 500, 95, 550))
assert.deepEqual(filled.bag, { [C]: 95, [X]: 500 })
assert.equal(filled.gold, 199450)
assert.equal(filled.quotes.length, 2)
assert.equal(E.analyze(filled, empty).result.find((x) => x.src === C).get, 4)
assert.deepEqual(E.undo(filled).bag, manual.bag)
assert.throws(() => E.fill(filled, q(X, C, 501, 100, 0)))
assert.throws(() => E.fill(filled, q(X, C, 1, 100, 199451)))
assert.throws(() => E.fill(filled, q(C, X, 0.1, 20, 0)))
const loop = {
  ...p,
  spendDiv: true,
  reserve: 95,
  bag: { [D]: 100 },
  quotes: [q(D, C, 10, 300, 3000), q(C, X, 300, 2400, 200), q(X, D, 2400, 12, 300)],
}
assert.equal(E.analyze(loop, empty).result[0].extra, 1)
assert.equal(E.analyze({ ...loop, reserve: 96 }, empty).result.length, 0)
console.log('Manual quotes, partial fills, undo, overspending, route refresh and Divine loops passed.')
