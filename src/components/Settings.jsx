import { useRef, useState } from 'react'
import { requestAI } from '../lib/api.js'
import Dialog from './Dialog.jsx'

const recommended = ['gpt-5-mini', 'gpt-4.1-mini', 'gpt-4o-mini', 'gpt-5-nano']
export default function Settings({ apiKey, book, onSave, onForget, onExport, onImport }) {
  const [typed, setTyped] = useState('')
  const [model, setModel] = useState(book.model)
  const [auto, setAuto] = useState(book.auto)
  const [ids, setIds] = useState([])
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)
  const ticket = useRef(0)
  function reset() {
    ticket.current++
    setBusy(false)
    setIds([])
    setStatus('')
  }
  async function check(probe) {
    const key = typed.trim() || apiKey
    if (!key) {
      setStatus('Enter your OpenAI API key first.')
      return
    }
    if (!/^(?!sk-)[\w.-]{2,100}$/i.test(model.trim())) {
      setStatus('Enter a valid model ID.')
      return
    }
    const id = ++ticket.current
    setBusy(true)
    setStatus(probe ? 'Testing review…' : 'Looking up models…')
    try {
      const r = await requestAI(
        probe ? 'test-review' : 'models',
        probe ? { model: model.trim() } : {},
        key,
      )
      if (id !== ticket.current) return
      if (probe) {
        setStatus('Test passed for ' + r.model + '. Save the settings to use this model.')
        return
      }
      const text = r.models.filter(
        (x) =>
          /^(gpt-|o[134])/.test(x) &&
          !/(image|audio|realtime|tts|transcribe|search|instruct|codex|chat-latest)/i.test(x),
      )
      setIds([...new Set([...recommended.filter((x) => text.includes(x)), ...text])])
      setStatus(
        r.models.includes(model.trim())
          ? 'This key lists the selected model. Test review checks the required format.'
          : 'This key does not list the selected model. Check project access or choose another model.',
      )
    } catch (e) {
      if (id === ticket.current) setStatus(e.message)
    } finally {
      if (id === ticket.current) setBusy(false)
    }
  }
  function save(e) {
    e.preventDefault()
    try {
      onSave(typed.trim() || apiKey, model.trim(), auto)
      setTyped('')
      reset()
      setStatus('Settings saved.')
    } catch (error) {
      setStatus(error.message)
    }
  }
  return (
    <section>
      <h2>Settings</h2>
      <div className="columns">
        <form onSubmit={save}>
          <fieldset>
            <legend>OpenAI</legend>
            <label className="field">
              API key
              <input
                type="password"
                autoComplete="new-password"
                value={typed}
                placeholder={apiKey ? 'Saved. Leave blank to keep it.' : 'Enter your API key'}
                onChange={(e) => {
                  setTyped(e.target.value)
                  reset()
                }}
              />
            </label>
            <p>
              {apiKey ? 'Key saved in this browser.' : 'No saved key.'} Scripts on this site can read
              saved keys in plain text from local storage. Use a trusted device. Backups exclude the key.
            </p>
            <label className="field">
              Model
              <input
                type="text"
                value={model}
                required
                spellCheck="false"
                onChange={(e) => {
                  setModel(e.target.value)
                  reset()
                }}
              />
            </label>
            <div className="row">
              <button type="button" disabled={busy} onClick={() => check(false)}>
                Check models
              </button>
              <button type="button" disabled={busy} onClick={() => check(true)}>
                Test review
              </button>
              {ids.length > 0 && (
                <select
                  aria-label="Available models"
                  value=""
                  onChange={(e) => {
                    setModel(e.target.value)
                    setStatus('Selected ' + e.target.value + '. Save settings to keep it.')
                  }}
                >
                  <option value="" disabled>
                    Choose a listed model
                  </option>
                  {ids.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              )}
            </div>
            <p>
              Test review sends a sample without inventory data. Each test or market review uses API
              credits.
            </p>
            <label>
              <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Review
              automatically after each fill
            </label>
            <p className="row">
              <button disabled={busy}>Save settings</button>
              {apiKey && (
                <button
                  type="button"
                  onClick={() => {
                    try {
                      onForget()
                      setTyped('')
                      setAuto(false)
                      reset()
                      setStatus('Key removed.')
                    } catch (e) {
                      setStatus(e.message)
                    }
                  }}
                >
                  Forget key
                </button>
              )}
            </p>
            {status && (
              <p className="message" role="status">
                {status}
              </p>
            )}
          </fieldset>
        </form>
        <PortfolioBackup onExport={onExport} onImport={onImport} />
      </div>
    </section>
  )
}

function PortfolioBackup({ onExport, onImport }) {
  const input = useRef(null)
  const [file, setFile] = useState(null)
  return (
    <fieldset>
      <legend>Portfolio backup</legend>
      <p>Save a copy of your portfolio or restore a JSON export from the Windows or React app.</p>
      <div className="row">
        <button onClick={onExport}>Export backup</button>
        <button onClick={() => input.current.click()}>Restore backup</button>
        <input
          ref={input}
          hidden
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            setFile(e.target.files[0])
            e.target.value = ''
          }}
        />
      </div>
      {file && (
        <Dialog
          title="Replace your portfolio?"
          close={() => setFile(null)}
          actions={
            <button
              onClick={() => {
                setFile(null)
                onImport(file)
              }}
            >
              Replace portfolio
            </button>
          }
        >
          <p>
            Restoring <strong>{file.name}</strong> replaces your local balances, trade log, limits and
            market history. Automatic reviews will turn off.
          </p>
        </Dialog>
      )}
    </fieldset>
  )
}
