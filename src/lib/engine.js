const D = 'CurrencyModValues',
  X = 'CurrencyAddModToRare',
  C = 'CurrencyRerollRare',
  A = 'CurrencyRemoveMod',
  V = 'CurrencyCorrupt'
const H = 3600000,
  TTL = 15 * 60000
const names = {
  [D]: 'Divine Orb',
  [X]: 'Exalted Orb',
  [C]: 'Chaos Orb',
  [A]: 'Orb of Annulment',
  [V]: 'Vaal Orb',
  CurrencyUpgradeToMagic: 'Orb of Transmutation',
  CurrencyAddModToMagic: 'Orb of Augmentation',
  CurrencyUpgradeRandomly: 'Orb of Chance',
  CurrencyUpgradeMagicToRare: 'Regal Orb',
  CurrencyUpgradeToRare: 'Orb of Alchemy',
  CurrencyWeaponQuality: "Blacksmith's Whetstone",
  CurrencyArmourQuality: "Armourer's Scrap",
  CurrencyGemQuality: "Gemcutter's Prism",
  CurrencyFlaskQuality: "Glassblower's Bauble",
  CurrencyDuplicate: 'Mirror of Kalandra',
  CurrencyAddEquipmentSocket: "Artificer's Orb",
  CurrencyAddSkillGemSocket3: "Lesser Jeweller's Orb",
  CurrencyAddSkillGemSocket4: "Greater Jeweller's Orb",
  CurrencyAddSkillGemSocket5: "Perfect Jeweller's Orb",
}
for (const id of [
  X,
  C,
  'CurrencyUpgradeToMagic',
  'CurrencyAddModToMagic',
  'CurrencyUpgradeMagicToRare',
]) {
  names[id + '2'] = 'Greater ' + names[id]
  names[id + '3'] = 'Perfect ' + names[id]
}
const knownFees = { [D]: 800, [X]: 120, [C]: 160, [A]: 1000 }
const idOf = (id) => String(id).replace(/^Metadata\/Items\/Currency\//, '')
const name = (id, aliases = {}) =>
  aliases[id] ||
  names[id] ||
  id
    .split('/')
    .at(-1)
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-z])(\d)/gi, '$1 $2')
const key = (a, b) => a + '|' + b
const validID = (x) =>
  typeof x === 'string' &&
  x.length > 0 &&
  x.length < 240 &&
  !/[|\u0000-\u001f]/.test(x) &&
  !(x in Object.prototype)
const units = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000000000000
const whole = (n) => units(n) && n > 0
function decode(raw, requested) {
  if (!raw || !Array.isArray(raw.markets) || !Number.isSafeInteger(raw.next_change_id))
    throw Error('Expected a GGG Currency Exchange JSON file.')
  const hour = (raw.next_change_id - 3600) * 1000
  if (
    !Number.isSafeInteger(hour) ||
    hour % H !== 0 ||
    hour < 1700000000000 ||
    hour + H > Date.now() + 60000 ||
    (requested != null && hour !== requested)
  )
    throw Error('No completed digest for this hour yet.')
  const leagues = Object.create(null)
  for (const m of raw.markets) {
    const pair = m.market_pair || m.market_id?.split('|')
    if (!Array.isArray(pair) || pair.length !== 2 || !validID(m.league)) continue
    const [a, b] = pair.map(idOf),
      x = m.volume_traded?.[pair[0]],
      y = m.volume_traded?.[pair[1]]
    if (!validID(a) || !validID(b) || a === b || !whole(x) || !whole(y)) continue
    const ratio = (o) => (o?.[pair[0]] > 0 && o?.[pair[1]] > 0 ? o[pair[1]] / o[pair[0]] : null)
    const lo = ratio(m.lowest_ratio),
      hi = ratio(m.highest_ratio)
    ;(leagues[m.league] ??= []).push([a, b, x, y, lo, hi])
  }
  if (!Object.keys(leagues).length) throw Error('No trades in this hour. Try another snapshot.')
  return { hour, leagues }
}
function blank() {
  return {
    bag: {},
    gold: null,
    reserve: 0,
    spendDiv: false,
    quotes: [],
    fees: {},
    log: [],
    slip: 1,
    share: 5,
    minEdge: 2,
  }
}
function checkFill(t) {
  if (!validID(t.a) || !validID(t.b) || t.a === t.b || !whole(t.pay) || !whole(t.get) || !units(t.cost))
    throw Error('Use two different items, positive whole amounts and a nonnegative gold cost.')
}
function fill(p, t, now = Date.now()) {
  checkFill(t)
  if ((p.bag[t.a] || 0) < t.pay) throw Error('You do not have enough of the payment item.')
  if (p.gold != null && p.gold < t.cost)
    throw Error('Gold cost exceeds your balance. Check your inventory.')
  const sum = (p.bag[t.b] || 0) + t.get
  if (!units(sum)) throw Error('Quantity exceeds the supported limit.')
  const bag = { ...p.bag, [t.a]: p.bag[t.a] - t.pay, [t.b]: sum }
  if (!bag[t.a]) delete bag[t.a]
  const q = p.quotes.filter((v) => !(v.a === t.a && v.b === t.b))
  const record = { ...t, ts: now, before: { bag: p.bag, gold: p.gold, next: p.next || null } }
  return { ...p, bag, gold: p.gold == null ? null : p.gold - t.cost, log: [record, ...p.log], quotes: q }
}
function undo(p) {
  const t = p.log[0]
  if (!t?.before) throw Error('Nothing to undo.')
  return { ...p, ...t.before, log: p.log.slice(1) }
}
function history(snapshots, league) {
  const rows = new Map()
  const hours = snapshots.filter((s) => s.leagues[league]).sort((a, b) => a.hour - b.hour)
  const end = hours.at(-1)?.hour || 0
  for (const s of hours)
    for (const [a, b, x, y, lo, hi] of s.leagues[league]) {
      for (const [u, v, vol, out, rev] of [
        [a, b, x, y, false],
        [b, a, y, x, true],
      ]) {
        const k = key(u, v)
        if (!rows.has(k)) rows.set(k, [])
        rows
          .get(k)
          .push({
            hour: s.hour,
            r: out / vol,
            vol,
            out,
            low: lo && hi ? (rev ? 1 / Math.max(lo, hi) : Math.min(lo, hi)) : null,
            high: lo && hi ? (rev ? 1 / Math.min(lo, hi) : Math.max(lo, hi)) : null,
          })
      }
    }
  return { rows, end, hours: hours.map((s) => s.hour) }
}
function analyze(p, hist, now = Date.now()) {
  const { end, rows } = hist
  const edges = new Map(),
    adj = new Map()
  const age = now - (end + H)
  const fresh = age >= -60000 && age < 2 * H
  const fee = (id) => p.fees[id] ?? knownFees[id] ?? null
  const manual = p.quotes.filter((q) => q.ts <= now && now - q.ts < TTL)
  const add = (e) => edges.set(key(e.a, e.b), e)
  if (fresh)
    for (const [k, series] of rows) {
      const last = series.at(-1)
      if (last.hour !== end) continue
      const [a, b] = k.split('|')
      const recent = series
        .filter((x) => x.hour >= end - 3 * H)
        .map((x) => x.r)
        .sort((x, y) => x - y)
      const median =
        (recent[Math.floor((recent.length - 1) / 2)] + recent[Math.floor(recent.length / 2)]) / 2
      const rate = Math.min(last.r, median) * (1 - p.slip / 100)
      const cap = Math.floor((last.vol * p.share) / 100)
      if (rate > 0 && cap >= 1 && rate * cap >= 1 - 1e-9)
        add({ a, b, rate, cap, fee: fee(b), manual: false, volume: last.vol })
    }
  for (const q of manual)
    add({
      a: q.a,
      b: q.b,
      rate: q.get / q.pay,
      cap: q.pay,
      fee: q.cost / q.get,
      manual: true,
      volume: null,
      ts: q.ts,
    })
  for (const e of edges.values()) {
    if (!adj.has(e.a)) adj.set(e.a, [])
    adj.get(e.a).push(e)
  }
  const result = []
  let explored = 0
  const floor = (n) => Math.floor(n + 1e-9),
    ceil = (n) => Math.ceil(n - 1e-9)
  // Bound each leg by available supply, then work back to avoid spending on dust.
  function route(path, balance) {
    explored++
    const src = path[0].a,
      dest = path.at(-1).b,
      cycle = src === dest
    let out = balance
    for (const e of path) {
      out = floor(Math.min(out, e.cap) * e.rate)
      if (!whole(out)) return
    }
    function costOf(target) {
      let gold = 0,
        missing = false,
        need = target
      const legs = []
      for (let i = path.length - 1; i >= 0; i--) {
        const e = path[i],
          pay = ceil(need / e.rate)
        if (!whole(pay) || pay > e.cap) return null
        const cost = e.fee == null ? null : ceil(need * e.fee)
        if (cost == null) missing = true
        else gold += cost
        legs.unshift({ ...e, pay, get: need, cost })
        need = pay
      }
      return { legs, gold, missing, pay: need, get: target }
    }
    let r = costOf(out)
    if (!r || r.pay > balance) return
    if (p.gold != null && r.gold > p.gold) {
      let l = 0,
        u = out
      while (l < u) {
        const mid = Math.ceil((l + u) / 2),
          t = costOf(mid)
        if (t && t.gold <= p.gold) l = mid
        else u = mid - 1
      }
      if (!l) return
      r = costOf(l)
    }
    const direct = edges.get(key(src, D))
    const benchmark = src === D ? 1 : direct?.rate
    const directDiv = benchmark ? floor(benchmark * r.pay) : null
    const gross = cycle ? r.get - r.pay : r.get
    const edge = cycle
      ? (r.get / r.pay - 1) * 100
      : benchmark
        ? (r.get / (r.pay * benchmark) - 1) * 100
        : null
    if (cycle && (gross < 1 || edge + 1e-7 < p.minEdge)) return
    if (!cycle && path.length > 1 && benchmark && (r.get < directDiv || edge + 1e-7 < p.minEdge)) return
    const gain = cycle
      ? benchmark
        ? gross * benchmark
        : 0
      : benchmark && path.length > 1
        ? r.get - r.pay * benchmark
        : 0
    const extra = cycle ? gross : directDiv == null ? null : r.get - directDiv
    const kind = cycle ? 'cycle' : path.length === 1 ? 'direct' : benchmark ? 'via' : 'conversion'
    result.push({
      ...r,
      kind,
      src,
      dest,
      edge: kind === 'direct' ? null : edge,
      directDiv,
      gain,
      extra,
      manual: path.every((e) => e.manual),
      output: dest === D ? gross : 0,
    })
  }
  // Enumerate simple conversions and profitable closed loops of at most three trades.
  for (const [src, n] of Object.entries(p.bag)) {
    const bal = src === D ? (p.spendDiv ? Math.max(0, n - p.reserve) : 0) : n
    if (!bal) continue
    for (const e of adj.get(src) || []) {
      if (e.b === D) {
        route([e], bal)
        continue
      }
      if (e.rate * Math.min(e.cap, bal) < 1 - 1e-9) continue
      for (const f of adj.get(e.b) || []) {
        if (f.b === src || f.b === D) {
          route([e, f], bal)
          continue
        }
        const last = edges.get(key(f.b, D)),
          back = src === D ? null : edges.get(key(f.b, src))
        if (last) route([e, f, last], bal)
        if (back) route([e, f, back], bal)
      }
    }
  }
  result.sort(
    (a, b) => b.gain - a.gain || b.output - a.output || a.legs.length - b.legs.length || a.gold - b.gold,
  )
  return { result, edges, explored, manual, fresh }
}
export {
  D,
  X,
  C,
  A,
  V,
  names,
  knownFees,
  H,
  TTL,
  idOf,
  name,
  key,
  validID,
  units,
  whole,
  decode,
  blank,
  fill,
  undo,
  history,
  analyze,
  checkFill,
}
