import { useRef, useState } from 'react'
import { D, key, H } from '../lib/engine.js'
import { qty, fmt, date } from '../lib/api.js'
import Dialog from './Dialog.jsx'

export function TradeLog({ p, name, undo, open }) {
  const [confirming, setConfirming] = useState(false)
  const last = p.log[0]
  return (
    <section>
      <div className="toolbar">
        <h2>Trade log</h2>
        <div className="row">
          <button onClick={() => open('Record fill')}>Record fill</button>
          {last?.before && <button onClick={() => setConfirming(true)}>Undo last fill</button>}
        </div>
      </div>
      {confirming && last?.before && (
        <Dialog
          title="Undo last fill?"
          close={() => setConfirming(false)}
          actions={
            <button
              onClick={() => {
                setConfirming(false)
                undo()
              }}
            >
              Undo fill
            </button>
          }
        >
          <p>
            Remove the trade of {qty(last.pay)} {name(last.a)} for {qty(last.get)} {name(last.b)} and
            restore your balances from before this fill, including {qty(last.cost)} gold?
          </p>
        </Dialog>
      )}
      {!p.log.length ? (
        <p>No confirmed trades.</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Paid</th>
                <th>Received</th>
                <th className="numeric">Gold</th>
                <th className="numeric">Divine change</th>
              </tr>
            </thead>
            <tbody>
              {p.log.map((t, i) => (
                <tr key={i}>
                  <td>{date(t.ts)}</td>
                  <td>
                    {qty(t.pay)} {name(t.a)}
                  </td>
                  <td>
                    {qty(t.get)} {name(t.b)}
                  </td>
                  <td className="numeric">{qty(t.cost)}</td>
                  <td className="numeric">{qty(t.b === D ? t.get : t.a === D ? -t.pay : 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

function History({ hist, name, pair, setPair, open }) {
  const [a, b] = pair.split('|')
  const series = hist.rows.get(pair) || []
  return (
    <Dialog
      title={name(b) + ' per ' + name(a)}
      close={() => setPair(null)}
      closeLabel="Close"
      actions={
        <button
          onClick={() => {
            setPair(null)
            open('Quote', { a, b })
          }}
        >
          Enter quote
        </button>
      }
    >
      <div className="toolbar">
        <h3>Hourly history</h3>
        <button onClick={() => setPair(key(b, a))}>Invert rate</button>
      </div>
      {series.length ? (
        <table>
          <thead>
            <tr>
              <th>Hour ending</th>
              <th className="numeric">Rate</th>
              <th className="numeric">Volume sold</th>
            </tr>
          </thead>
          <tbody>
            {series
              .slice()
              .reverse()
              .map((x) => (
                <tr key={x.hour}>
                  <td>{date(x.hour + H)}</td>
                  <td className="numeric">{fmt(x.r)}</td>
                  <td className="numeric">{qty(x.vol)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      ) : (
        <p>No hourly samples for this pair.</p>
      )}
    </Dialog>
  )
}

const pageSize = 30
export function Markets({ hist, catalog, importFiles, open, demo }) {
  const [search, filter] = useState(''),
    [page, setPage] = useState(0),
    [pair, setPair] = useState(null)
  const fileInput = useRef(null)
  const { name } = catalog
  const term = search.trim().toLowerCase()
  const rows = [...hist.rows]
    .filter(([id, s]) => {
      const [u, v] = id.split('|')
      return (
        u < v &&
        s.at(-1).hour === hist.end &&
        (name(u) + ' ' + name(v) + ' ' + id).toLowerCase().includes(term)
      )
    })
    .sort((a, b) => b[1].at(-1).vol - a[1].at(-1).vol)
  const pages = Math.ceil(rows.length / pageSize)
  const current = Math.min(page, Math.max(0, pages - 1))
  return (
    <section>
      <div className="toolbar">
        <h2>Exchange markets</h2>
        <div className="row">
          <button onClick={() => open('Quote')}>Add quote</button>
          {!demo && (
            <>
              <button onClick={() => fileInput.current.click()}>Import GGG JSON</button>
              <input
                ref={fileInput}
                hidden
                type="file"
                multiple
                accept=".json,application/json"
                onChange={(e) => {
                  const files = Array.from(e.target.files)
                  e.target.value = ''
                  if (files.length) importFiles(files)
                }}
              />
            </>
          )}
        </div>
      </div>
      <div className="toolbar">
        <div className="row">
          <input
            type="search"
            value={search}
            placeholder="Find item or metadata ID"
            aria-label="Find item"
            onChange={(e) => {
              filter(e.target.value)
              setPage(0)
            }}
          />
          <small>
            {qty(rows.length)} {rows.length === 1 ? 'pair' : 'pairs'} this hour
          </small>
        </div>
        {pages > 1 && (
          <div className="row">
            <button disabled={!current} onClick={() => setPage(current - 1)}>
              Previous
            </button>
            <span>
              Page {current + 1} of {pages}
            </span>
            <button disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>
              Next
            </button>
          </div>
        )}
      </div>
      {!rows.length ? (
        <p>{term ? 'No pairs match your search.' : 'No rates available for this league yet.'}</p>
      ) : (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Sell one</th>
                <th>Receive</th>
                <th className="numeric">Rate</th>
                <th className="numeric">Change since first sample</th>
                <th className="numeric">Volume sold</th>
                <th>History</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(current * pageSize, (current + 1) * pageSize).map(([id, s]) => {
                const [u, v] = id.split('|'),
                  last = s.at(-1)
                return (
                  <tr key={id}>
                    <td title={u}>{name(u)}</td>
                    <td title={v}>{name(v)}</td>
                    <td className="numeric">{fmt(last.r)}</td>
                    <td className="numeric">
                      {s.length > 1 ? ((last.r / s[0].r - 1) * 100).toFixed(2) + '%' : 'N/A'}
                    </td>
                    <td className="numeric">{qty(last.vol)}</td>
                    <td>
                      <button
                        aria-label={`View history for ${name(u)} to ${name(v)}`}
                        onClick={() => setPair(id)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {pair && <History hist={hist} name={name} pair={pair} setPair={setPair} open={open} />}
    </section>
  )
}
