import { origin as localOrigin } from '../../server/address.js'
import { openAI } from './openai.js'

// Only the loopback server supports the original JSON POST endpoints.
async function postLocal(path, body, key, signal) {
  const headers = { 'Content-Type': 'application/json' }
  if (key && ['models', 'test-review', 'review'].includes(path)) headers.Authorization = 'Bearer ' + key
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
    redirect: 'error',
  })
  const data = await response.json()
  if (!response.ok) throw Error(data.error || 'Request failed.')
  return data
}

export async function requestAI(action, body, key) {
  if (location.origin === localOrigin) return postLocal(action, body, key)
  try {
    return await openAI(action, key, body)
  } catch (error) {
    if (error.name === 'TimeoutError') throw Error('OpenAI timed out. Please try again.')
    if (error instanceof TypeError)
      throw Error('Could not reach OpenAI. Check your connection and retry.')
    throw error
  }
}

// Public requests never accept a key or send portfolio data.
async function readProxy(path, signal) {
  const timeout = AbortSignal.timeout(20000)
  const response = await fetch(path, {
    method: 'GET',
    credentials: 'omit',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (!response.ok) throw Error('Market service HTTP ' + response.status + '.')
  if (response.headers.get('content-type')?.includes('text/html'))
    throw Error('The market proxy returned a web page. Check the Netlify redirects.')
  return response
}

export async function marketHour(hour, signal) {
  if (!Number.isSafeInteger(hour) || hour % 3600 !== 0) throw Error('Invalid market hour.')
  if (location.origin === localOrigin) return postLocal('market', { hour }, null, signal)
  return (await readProxy('/api/market/' + hour, signal)).json()
}

export async function itemNames(signal) {
  if (location.origin === localOrigin) return (await postLocal('names', {}, null, signal)).lua
  return (await readProxy('/api/names', signal)).text()
}

export const fmt = (n) => Number(n).toLocaleString('en-US', { maximumSignificantDigits: 6 })
export const qty = (n) => Number(n).toLocaleString('en-US')
export const date = (ts) =>
  new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
