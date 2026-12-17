export async function request(path, body = {}, key = '', signal) {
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
export const fmt = (n) => Number(n).toLocaleString('en-US', { maximumSignificantDigits: 6 })
export const qty = (n) => Number(n).toLocaleString('en-US')
export const date = (ts) =>
  new Date(ts).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
