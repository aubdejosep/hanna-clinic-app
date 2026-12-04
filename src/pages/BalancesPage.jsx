// Finances ▸ Balances (every staff member): who still owes the clinic, biggest first, with what each item
// is and the last time they paid. Cleared: the latest payments against balances, and clears.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Search, Wallet } from 'lucide-react'
import { Empty, ErrorNote, PageHead, PawLoader } from '../components/ui.jsx'
import { BalanceItems } from '../components/Balances.jsx'
import { METHODS, peso } from '../components/QuickAdd.jsx'
import { useApi } from '../lib/useApi.js'
import { prettyDay } from '../lib/format.js'

const METHOD_LABEL = Object.fromEntries(METHODS)

function Open() {
  const { data, error, reload } = useApi('balances')
  const [q, setQ] = useState('')
  const list = useMemo(() => (data?.owners || []).filter((o) => !q.trim() || `${o.name} ${o.customerNo} ${o.mobile || ''} ${o.items.map((i) => `${i.label} ${i.petName || ''}`).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase())), [data, q])
  if (error) return <ErrorNote error={error} />
  if (!data) return <PawLoader label="Adding up balances…" />
  if (!data.owners.length) return <Empty icon={Wallet} title="No open balances" text="When a visit is paid in part, checked out without a payment, a receipt has a balance, or an old-system invoice is unpaid, the owner shows here." />
  return (
    <>
      <div className="toolbar">
        <div className="search"><Search aria-hidden /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search owner, customer no., mobile or invoice" aria-label="Search balances" /></div>
        <span className="cell-sub" style={{ display: 'inline' }}>{data.owners.length} owner{data.owners.length > 1 ? 's' : ''} owe <strong>{peso(data.total)}</strong> in all</span>
      </div>
      <table className="table balances-table">
        <thead><tr><th>Owner</th><th>Date of Service</th><th>Receipt / Invoice</th><th className="num">Balance</th><th>Details &amp; Actions</th></tr></thead>
        <tbody>
          {list.map((o) => {
            const dates = [...new Set(o.items.map((i) => i.day).filter(Boolean))]
            const refs = [...new Set(o.items.map((i) => i.invoiceNo).filter(Boolean))]
            return (
              <tr key={o.id} className="no-hover">
                <td className="balances-owner">
                  <Link className="row-link" to={`/clients/${o.id}`}><strong>{o.name}</strong></Link>
                  <span className="cell-sub">
                    {o.customerNo}
                    {o.mobile && <> · <a href={`tel:${o.mobile.replace(/\s/g, '')}`}>{o.mobile}</a></>}
                  </span>
                </td>
                <td className="nowrap balances-date" data-label="Date of Service">
                  {dates.length ? dates.map((d) => <div key={d}>{prettyDay(d)}</div>) : '—'}
                </td>
                <td className="nowrap balances-ref" data-label="Receipt / Invoice">
                  {refs.length ? refs.map((r) => <div key={r}>{r}</div>) : '—'}
                </td>
                <td className="num nowrap balances-total" data-label="Balance">
                  <strong>{peso(o.total)}</strong>
                  <span className="cell-sub">{o.lastPayment ? `Last paid ${prettyDay(o.lastPayment)}` : 'No payments yet'}</span>
                </td>
                <td data-label="Details" className="balances-inline-cell">
                  <BalanceItems items={o.items} onChanged={reload} inline hideDate={o.items.length === 1} hideRef={o.items.length === 1} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
  )
}

function Cleared() {
  const { data, error } = useApi('balances/cleared')
  if (error) return <ErrorNote error={error} />
  if (!data) return <PawLoader label="Loading…" />
  if (!data.cleared.length) return <Empty icon={Wallet} title="Nothing cleared yet" text="Payments against balances, and balances cleared by an owner, show here." />
  return (
    <table className="table">
      <thead><tr><th>Date</th><th>Owner</th><th>What</th><th className="num">Amount</th><th className="hide-sm">By</th></tr></thead>
      <tbody>
        {data.cleared.map((c) => (
          <tr key={c.id} className="no-hover">
            <td className="nowrap">{prettyDay(c.at.slice(0, 10))}</td>
            <td><Link className="row-link" to={`/clients/${c.owner.id}`}><strong>{c.owner.name}</strong></Link></td>
            <td data-label="What">{c.kind === 'payment' ? `Paid by ${METHOD_LABEL[c.method] || c.method}` : `Cleared: ${c.reason}`}<span className="cell-sub">{c.invoiceNo ? `Old system invoice ${c.invoiceNo}` : c.appointmentId ? <Link to={`/appointments/${c.appointmentId}`}>Visit</Link> : c.cashLineId ? (c.ledgerDay ? <Link to={`/finances/receipts?day=${c.ledgerDay}&r=${c.cashLineId}`}>{c.receiptLabel ? `Receipt ${c.receiptLabel}` : 'Receipt balance'}</Link> : (c.receiptLabel ? `Receipt ${c.receiptLabel}` : 'Receipt balance')) : ''}</span></td>
            <td className="num" data-label="Amount">{peso(c.amount)}</td>
            <td className="hide-sm">{c.by}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export default function BalancesPage() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'cleared' ? 'cleared' : 'open'
  return (
    <>
      <PageHead crumbs={[{ label: 'Finances' }, { label: 'Balances' }]} title="Balances" intro="What clients still owe. The front desk sees it on the owner’s page and in Notifications when they check in." />
      <section className="card">
        <div className="toolbar" style={{ borderBottom: '1px solid var(--border)' }}>
          <div className="tabs" role="group" aria-label="Show">
            <button type="button" className="tab" aria-pressed={tab === 'open'} onClick={() => setParams({}, { replace: true })}>Open Balances</button>
            <button type="button" className="tab" aria-pressed={tab === 'cleared'} onClick={() => setParams({ tab: 'cleared' }, { replace: true })}>Cleared</button>
          </div>
        </div>
        {tab === 'open' ? <Open /> : <Cleared />}
      </section>
    </>
  )
}
