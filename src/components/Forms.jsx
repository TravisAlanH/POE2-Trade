import { useId, useState } from 'react'
import * as E from '../lib/engine.js'
import Dialog from './Dialog.jsx'

function NumberField({ label, id, value, min = 0, max = 1e12, step = 1, optional = false }) {
  return (
    <label className="field">
      {label}{' '}
      <input
        name={id}
        type="number"
        defaultValue={value ?? ''}
        min={min}
        step={step}
        max={max}
        required={!optional}
        placeholder={optional ? 'Untracked' : ''}
      />
    </label>
  )
}
function ItemField({ label, id, value, catalog }) {
  return (
    <label className="field">
      {label}{' '}
      <input
        name={id}
        defaultValue={value ? catalog.label(value) : ''}
        placeholder="Search items"
        list="catalog"
        required
        autoComplete="off"
        onFocus={(e) => e.target.select()}
      />
    </label>
  )
}
function Inventory({ p, catalog, done, onError, formId }) {
  const [rows, setRows] = useState(() =>
    [...new Set([...Object.keys(p.bag), E.D, E.X, E.C])].map((id, i) => ({ id, i })),
  )
  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault()
        try {
          const data = new FormData(e.currentTarget)
          const bag = {}
          for (const { i } of rows) {
            const id = catalog.resolve(data.get('item' + i)),
              amount = +data.get('qty' + i)
            if (!amount) continue
            if (bag[id]) throw Error('Combine duplicate holdings first.')
            bag[id] = amount
          }
          done({
            ...p,
            bag,
            gold: data.get('gold') === '' ? null : +data.get('gold'),
            next: null,
            log: p.log.map((t) => ({ ...t, before: null })),
          })
        } catch (err) {
          onError(err)
        }
      }}
    >
      <p>Enter your available quantities. Set an item to zero to remove it.</p>
      {p.log[0]?.before && <p>Saving a new inventory disables undo for previous fills.</p>}
      {rows.map(({ id, i }) => (
        <div className="item-fields inventory-item" key={i}>
          <ItemField id={'item' + i} label="Item" value={id} catalog={catalog} />
          <NumberField id={'qty' + i} label="Amount" value={p.bag[id] || 0} />
          <button type="button" onClick={() => setRows(rows.filter((r) => r.i !== i))}>
            Remove
          </button>
        </div>
      ))}
      <div className="toolbar">
        <button type="button" onClick={() => setRows([...rows, { i: (rows.at(-1)?.i ?? -1) + 1 }])}>
          Add item
        </button>
        <NumberField id="gold" value={p.gold} label="Gold" optional />
      </div>
    </form>
  )
}
function Limits({ p, done, name, onError, formId }) {
  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault()
        try {
          const data = new FormData(e.currentTarget)
          const fees = Object.fromEntries(Object.keys(E.knownFees).map((id) => [id, +data.get(id)]))
          done({
            ...p,
            slip: +data.get('slip'),
            share: +data.get('share'),
            minEdge: +data.get('edge'),
            spendDiv: data.has('allow'),
            reserve: +data.get('reserve'),
            fees,
          })
        } catch (err) {
          onError(err)
        }
      }}
    >
      <div className="limit-fields">
        <NumberField id="slip" value={p.slip} label="Rate buffer (%)" max={30} step={0.1} />
        <NumberField id="share" value={p.share} label="Hourly volume cap (%)" min={1} max={100} />
        <NumberField id="edge" value={p.minEdge} label="Minimum improvement (%)" max={200} step={0.1} />
      </div>
      <div className="toolbar">
        <label>
          <input type="checkbox" name="allow" defaultChecked={p.spendDiv} /> Allow loops starting with
          Divine Orbs
        </label>
        <NumberField id="reserve" value={p.reserve} label="Divines to reserve" />
      </div>
      <h3>Estimated gold per item received</h3>
      <div className="fee-fields">
        {Object.entries(E.knownFees).map(([id, v]) => (
          <NumberField key={id} id={id} label={name(id)} value={p.fees[id] ?? v} />
        ))}
      </div>
    </form>
  )
}
function Trade({ form, p, done, catalog, route, onError, formId }) {
  const quote = form.kind === 'Quote',
    leg = form.leg || {}
  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault()
        try {
          const data = new FormData(e.currentTarget)
          const ts = Date.now()
          const t = {
            a: catalog.resolve(data.get('a')),
            b: catalog.resolve(data.get('b')),
            pay: +data.get('pay'),
            get: +data.get('get'),
            cost: +data.get('cost'),
            ts,
          }
          E.checkFill(t)
          if (quote) {
            const rest = p.quotes.filter((q) => ts - q.ts < E.TTL && (q.a !== t.a || q.b !== t.b))
            done({ ...p, quotes: [t, ...rest] })
          } else {
            const next = E.fill(p, t)
            next.next =
              route?.legs.length > 1 && route.src === t.a && route.legs[0].b === t.b
                ? { items: route.legs.map((l) => l.b), until: ts + E.TTL }
                : null
            done(next, true)
          }
        } catch (err) {
          onError(err)
        }
      }}
    >
      <p>
        {quote
          ? 'Enter the maximum lot and its gold cost. The rate applies in this direction for 15 minutes.'
          : 'Enter the actual amounts exchanged. For a partial fill, record only the new quantities.'}
      </p>
      <div className="item-fields">
        <ItemField
          label="Pay"
          id="a"
          value={leg.a || Object.keys(p.bag).find((k) => k !== E.D) || E.X}
          catalog={catalog}
        />
        <NumberField
          id="pay"
          label={quote ? 'Quantity to pay' : 'Paid quantity'}
          value={leg.pay}
          min={1}
        />
      </div>
      <div className="item-fields">
        <ItemField label="Receive" id="b" value={leg.b || E.D} catalog={catalog} />
        <NumberField
          id="get"
          label={quote ? 'Quantity to receive' : 'Received quantity'}
          value={leg.get}
          min={1}
        />
      </div>
      <NumberField id="cost" label={quote ? 'Gold for this lot' : 'Gold spent'} value={leg.cost} />
    </form>
  )
}

const editors = {
  Inventory: { Child: Inventory, title: 'Edit inventory', action: 'Save inventory' },
  'Trading limits': { Child: Limits, title: 'Trading limits', action: 'Apply limits' },
  Quote: { Child: Trade, title: 'Add quote', action: 'Save quote' },
  'Record fill': { Child: Trade, title: 'Record fill', action: 'Confirm fill' },
}

export default function Forms(props) {
  const { form, close, catalog } = props
  const formId = useId()
  const [error, setError] = useState('')
  const { Child, title, action } = editors[form.kind]
  return (
    <Dialog
      title={form.kind === 'Quote' && form.leg?.pay ? 'Update quote' : title}
      close={close}
      error={error}
      actions={
        <button type="submit" form={formId}>
          {action}
        </button>
      }
    >
      {Child !== Limits && (
        <datalist id="catalog">
          {catalog.items.map((id) => (
            <option value={catalog.label(id)} key={id} />
          ))}
        </datalist>
      )}
      <Child {...props} formId={formId} onError={(e) => setError(e.message)} />
    </Dialog>
  )
}
