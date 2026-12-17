import * as E from './engine.js'
const { D, X, C, A, V, H } = E
export const latest = () => Math.floor(Date.now() / H) * H - H
export function practice() {
  const snapshots = []
  for (let i = 24; i >= 0; i--) {
    const r = (a, b, x, y) => [a, b, x, y, (y / x) * 0.98, (y / x) * 1.02]
    snapshots.push({
      hour: latest() - i * H,
      leagues: {
        Practice: [
          r(X, D, Math.round(200 + i * 0.44 + 2 * Math.sin(i)) * 1000, 1000),
          r(X, C, 60000, 10000),
          r(C, D, 28000, 1000),
          r(X, A, 45000, 1000),
          r(A, D, 4900, 1000),
          r(V, C, 33000, 10000),
          r(X, V, 19000, 10000),
          r(V, D, 111000, 1000),
        ],
      },
    })
  }
  return {
    profile: { ...E.blank(), gold: 140000, bag: { [X]: 1200, [C]: 12, [D]: 3, [V]: 38 } },
    market: { snapshots, aliases: {} },
  }
}
export function routesFor(p, hist, now) {
  const scan = E.analyze(p, hist, now)
  const follow = p.next
  if (follow && follow.until > now) {
    const i = scan.result.findIndex(
      (r) =>
        r.legs.length === follow.items.length - 1 &&
        r.legs.every((e, j) => e.a === follow.items[j] && e.b === follow.items[j + 1]),
    )
    if (i >= 0) {
      scan.result[i].follow = true
      scan.result.unshift(...scan.result.splice(i, 1))
    }
  }
  return scan
}
export function bundle(p, league, hist, scan, name) {
  const pairs = {},
    routes = scan.result.slice(0, 12).map((route, i) => {
      const legs = route.legs.map((e) => {
        const id = E.key(e.a, e.b)
        pairs[id] ??= (hist.rows.get(id) || [])
          .slice(-12)
          .map((x) => [new Date(x.hour + H).toISOString(), +x.r.toPrecision(6), x.vol, x.low, x.high])
        return {
          pair: id,
          sell: name(e.a),
          pay: e.pay,
          buy: name(e.b),
          receive: e.get,
          gold: e.cost,
          source: e.manual ? 'entered quote' : 'hourly estimate',
        }
      })
      return {
        id: i + 1,
        kind: route.kind,
        continuesLastFill: !!route.follow,
        legs,
        extraUnits: route.extra,
        comparison: route.kind === 'cycle' ? 'change in starting item' : 'extra Divines vs direct sale',
        directAtReferenceRate: route.directDiv,
        estimatedEdgeDivines: route.gain,
        unknownFees: route.missing,
      }
    })
  return {
    league,
    asOf: new Date().toISOString(),
    holdings: Object.entries(p.bag).map(([id, qty]) => [name(id), qty]),
    availableGold: p.gold,
    reservedDivines: p.spendDiv ? p.reserve : p.bag[D] || 0,
    bufferPct: p.slip,
    maxVolumePct: p.share,
    routes,
    samples: ['hourEndingUTC', 'receivedPerPaid', 'paidVolume', 'low', 'high'],
    pairs,
  }
}
