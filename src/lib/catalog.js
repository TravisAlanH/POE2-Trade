import { names, name } from './engine.js'
export function catalogFor(profile, hist, aliases) {
  const ids = new Set([
    ...Object.keys(names),
    ...Object.keys(profile.bag),
    ...profile.quotes.flatMap((q) => [q.a, q.b]),
  ])
  for (const pair of hist.rows.keys()) for (const part of pair.split('|')) ids.add(part)
  const display = (id) => name(id, aliases)
  const items = [...ids].sort((a, b) => display(a).localeCompare(display(b)))
  const tally = new Map()
  for (const id of items) {
    const label = display(id).toLowerCase()
    tally.set(label, 1 + (tally.get(label) || 0))
  }
  const label = (id) =>
    tally.get(display(id).toLowerCase()) > 1 ? display(id) + ' [' + id + ']' : display(id)
  const lookup = new Map(items.map((id) => [label(id).toLowerCase(), id]))
  return {
    items,
    label,
    name: display,
    resolve(value) {
      const id = lookup.get(value.trim().toLowerCase()) || value.trim()
      if (!ids.has(id)) throw Error('Choose an item from the list, or sync rates to load more items.')
      return id
    },
  }
}
