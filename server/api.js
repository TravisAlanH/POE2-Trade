import { host, port, origin } from './address.js'
import { openAI } from '../src/lib/openai.js'

export { host, port, origin }

export async function api(req, res) {
  const reply = (status, body) => {
    res.writeHead(status, {
      'Content-Type': 'application/json;charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(JSON.stringify(body))
  }
  try {
    const path = req.url.slice(5)
    if (
      req.headers.host !== `${host}:${port}` ||
      req.headers.origin !== origin ||
      req.method !== 'POST' ||
      req.headers['content-type'] !== 'application/json'
    )
      return reply(403, { error: 'Open Divine Route from ' + origin })
    let raw = ''
    req.setEncoding('utf8')
    for await (const part of req) {
      raw += part
      if (raw.length > 140000) throw Error('Review payload too large.')
    }
    const input = JSON.parse(raw)
    if (['test-review', 'models', 'review'].includes(path)) {
      const key = (req.headers.authorization || '').replace(/^Bearer /, '')
      return reply(200, await openAI(path, key, input))
    }
    if (path !== 'market' && path !== 'names') return reply(404, { error: 'Unknown request.' })
    const { hour } = input
    if (
      path === 'market' &&
      (!Number.isInteger(hour) ||
        hour % 3600 !== 0 ||
        hour * 1000 > Date.now() - 3600000 ||
        hour * 1000 < Date.now() - 864000000)
    )
      throw Error('Choose a recent completed hour.')
    const url =
      path === 'market'
        ? 'https://web.poecdn.com/api/currency-exchange/poe2/' + hour
        : 'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/dev/src/Data/CurrencyNames.lua'
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20000),
      headers: { 'User-Agent': 'DivineRoute/2.0 (personal PoE2 market planner)' },
    })
    if (!response.ok)
      throw Error(
        'Market service HTTP ' + response.status + '. Try syncing later or import a rate file.',
      )
    reply(200, path === 'market' ? await response.json() : { lua: await response.text() })
  } catch (e) {
    const message =
      e.name === 'TimeoutError' || e.message === 'fetch failed'
        ? 'No response from the service. Check your connection and retry.'
        : e instanceof SyntaxError
          ? 'Invalid response or request data.'
          : e.message
    reply(400, { error: message })
  }
}
