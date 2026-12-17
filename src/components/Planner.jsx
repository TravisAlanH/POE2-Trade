import { qty } from '../lib/api.js'
import { TTL } from '../lib/engine.js'
import { useRef, useState } from 'react'

export function change(r, name) {
  if (r.kind === 'direct') return 'Direct conversion'
  if (r.kind === 'conversion') return 'No direct rate'
  if (r.kind === 'cycle') return '+' + qty(r.extra) + ' ' + name(r.src)
  return '+' + qty(r.extra) + ' vs. direct'
}

function Inventory({ p, name, quotes, open, remove }) {
  const holdings = Object.entries(p.bag)
  return (
    <div>
      <div className="toolbar">
        <h2>Inventory</h2>
        <button onClick={() => open('Inventory')}>Edit inventory</button>
      </div>
      {holdings.length ? (
        <ul className="holdings">
          {holdings.map(([id, n]) => (
            <li key={id}>
              <strong>{qty(n)}</strong> {name(id)}
            </li>
          ))}
        </ul>
      ) : (
        <p>No items yet.</p>
      )}
      <p>
        Gold {p.gold == null ? 'untracked' : qty(p.gold)} ·{' '}
        {p.spendDiv ? qty(p.reserve) + ' Divine Orbs reserved' : 'Divine Orbs protected'}
      </p>
      <button onClick={() => open('Trading limits')}>Trading limits</button>
      <div className="toolbar subsection">
        <h2>Quotes</h2>
        <button onClick={() => open('Quote')}>Add quote</button>
      </div>
      {!quotes.length && <small>No active quotes.</small>}
      {quotes.map((q) => (
        <div key={q.a + '|' + q.b}>
          <p>
            {qty(q.pay)} {name(q.a)} → {qty(q.get)} {name(q.b)}
          </p>
          <div className="toolbar">
            <small>
              {qty(q.cost)} gold · Expires {new Date(q.ts + TTL).toLocaleTimeString()}
            </small>
            <button onClick={() => remove(q)}>Remove quote</button>
          </div>
        </div>
      ))}
    </div>
  )
}

function Review({ ai, demo, hasKey, settings, review, eligible }) {
  return (
    <div className="subsection">
      <div className="toolbar">
        <h2>AI review</h2>
        {!demo &&
          (hasKey ? (
            <button disabled={!eligible || ai.loading} onClick={review}>
              {ai.loading ? 'Reviewing…' : 'Review market'}
            </button>
          ) : (
            <button onClick={settings}>Add API key</button>
          ))}
      </div>
      {demo && <small>Practice uses sample data and skips AI calls.</small>}
      {ai.error && <p role="alert">{ai.error}</p>}
      {ai.pick && (
        <>
          <strong>{ai.pick.route ? 'Route ' + ai.pick.route : 'Hold'}</strong>
          <p>{ai.pick.reason}</p>
          <p>{ai.pick.check}</p>
          <p>Risk · {ai.pick.risk}</p>
        </>
      )}
    </div>
  )
}

export default function Planner({
  p,
  scan,
  name,
  route,
  index,
  choose,
  open,
  remove,
  review,
  ai,
  hasKey,
  settings,
  demo,
}) {
  const nextTrade = useRef(null)
  const hold = !route && ai.pick?.route === 0
  const empty = hold
    ? 'Select a route below to inspect its steps.'
    : !Object.keys(p.bag).length
      ? 'Edit your inventory to compare trades.'
      : !scan.edges.size
        ? 'Sync rates or enter a current quote.'
        : 'Hold. No route meets your limits at these rates.'
  return (
    <>
      <section className="columns">
        <div ref={nextTrade}>
          <div className="toolbar">
            <h2>{hold ? 'AI suggests holding' : route?.follow ? 'Continue route' : 'Next trade'}</h2>
            <button onClick={() => open('Record fill', route?.legs[0])}>
              {route ? 'Record first fill' : 'Record fill'}
            </button>
          </div>
          {!route ? (
            <p>{empty}</p>
          ) : (
            <>
              <p>
                Route {index + 1} · {change(route, name)} · {qty(route.gold)} gold{' '}
                {route.missing ? '+ unknown fees' : 'estimated'}
              </p>
              <ol className="steps">
                {route.legs.map((e, i) => (
                  <li key={i}>
                    <div className="toolbar">
                      <div>
                        Pay{' '}
                        <strong>
                          {qty(e.pay)} {name(e.a)}
                        </strong>{' '}
                        for{' '}
                        <strong>
                          {qty(e.get)} {name(e.b)}
                        </strong>
                        <small>
                          {e.manual ? 'Entered quote' : 'Hourly estimate'} ·{' '}
                          {e.cost == null ? 'Check fee' : qty(e.cost) + ' gold'}
                        </small>
                      </div>
                      <button onClick={() => open('Quote', e)}>Update quote</button>
                    </div>
                  </li>
                ))}
              </ol>
              <small>Check each offer in game and enter the actual amounts after the trade fills.</small>
            </>
          )}
          <Review
            ai={ai}
            demo={demo}
            hasKey={hasKey}
            settings={settings}
            review={review}
            eligible={scan.result.length}
          />
        </div>
        <Inventory p={p} name={name} quotes={scan.manual} open={open} remove={remove} />
      </section>
      <Comparison
        scan={scan}
        name={name}
        selected={route ? index : null}
        choose={(i) => {
          choose(i)
          nextTrade.current.scrollIntoView?.({ block: 'nearest' })
        }}
      />
    </>
  )
}

function Comparison({ scan, name, selected, choose }) {
  const [showAll, setShowAll] = useState(false)
  return (
    <section>
      <div className="toolbar">
        <h2>Route comparison</h2>
        <small>
          {qty(scan.explored)} paths checked · {qty(scan.result.length)} eligible · Up to 3 exchanges
        </small>
      </div>
      {scan.result.length > 0 && (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th>Route</th>
                <th>Path</th>
                <th className="numeric">Pay</th>
                <th className="numeric">Receive</th>
                <th>Comparison</th>
                <th className="numeric">Gold</th>
              </tr>
            </thead>
            <tbody>
              {scan.result.slice(0, showAll ? 100 : 12).map((r, i) => (
                <tr key={i}>
                  <td>
                    <button
                      aria-label={'Select route ' + (i + 1)}
                      disabled={i === selected}
                      onClick={() => choose(i)}
                    >
                      {i + 1}
                    </button>
                  </td>
                  <td>{[r.src, ...r.legs.map((e) => e.b)].map(name).join(' → ')}</td>
                  <td className="numeric">{qty(r.pay)}</td>
                  <td className="numeric">{qty(r.get)}</td>
                  <td>{change(r, name)}</td>
                  <td className="numeric">
                    {qty(r.gold)}
                    {r.missing ? ' + ?' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {scan.result.length > 12 && (
        <button onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Show first 12' : 'Show up to 100'}
        </button>
      )}
      <details>
        <summary>How rates work</summary>
        <p>
          Each step uses the lower of the latest hourly volume ratio and recent median, minus the rate
          buffer. The planner caps trade size by volume, uses whole items, and checks known fees. Quotes
          override one direction for 15 minutes. A direct conversion does not count as profit. AI reviews
          compare the first 12 routes.
        </p>
      </details>
    </section>
  )
}
