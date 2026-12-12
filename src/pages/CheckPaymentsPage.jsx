// Finances ▸ Check Payments (owners and admins): master register of all Purchase Order check payments across all
// dates. Filter by Date Released or Check Date, search by Check No. / Payee / Particulars, preview check photos,
// add new checks directly, or click any row's Date Released to open it in Finances ▸ Ledger.
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, Plus, Search, X } from 'lucide-react'
import { ErrorNote, Field, PageHead, PawLoader, useToast } from '../components/ui.jsx'
import { api } from '../lib/api.js'
import { useApi, useDebounced } from '../lib/useApi.js'
import { canManage, useStaff } from '../lib/staff.js'
import { prettyDay } from '../lib/format.js'
import { peso, shift, today } from './DailyCashPage.jsx'

const monthStart = (d) => `${d.slice(0, 8)}01`
const toCents = (v) => {
  const t = String(v ?? '').replace(/[₱,\s]/g, '')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN
}

async function shrink(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale)
    canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    return await new Promise((ok) => canvas.toBlob((b) => ok(b || file), 'image/jpeg', 0.82))
  } catch {
    return file
  }
}

function Lightbox({ row, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Check photo" onClick={onClose}>
      <img src={`/api/finances/daily/check-photos/${row.id}`} alt={`Check ${row.checkNo || ''}`} onClick={(e) => e.stopPropagation()} />
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <strong>{row.checkNo ? `Check ${row.checkNo}` : 'Check Payment'}</strong>
        {row.payee && <span>· {row.payee}</span>}
        {row.amountCents ? <span>· {peso(row.amountCents)}</span> : null}
        <Link className="btn btn-quiet btn-sm" to={`/finances/daily?day=${row.day}&check=${row.id}`}>Open in Ledger</Link>
      </div>
      <button type="button" className="icon-btn rc-lightbox-close" onClick={onClose} aria-label="Close" title="Close"><X /></button>
    </div>
  )
}

function AddCheckForm({ onDone, onClose }) {
  const toast = useToast()
  const [day, setDay] = useState(today())
  const [checkDate, setCheckDate] = useState(today())
  const [checkNo, setCheckNo] = useState('')
  const [payee, setPayee] = useState('')
  const [particulars, setParticulars] = useState('')
  const [amount, setAmount] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const fileRef = useRef(null)

  async function submit(e) {
    e.preventDefault()
    setErr(null)
    const cents = toCents(amount)
    if (Number.isNaN(cents)) { setErr(new Error('Enter the amount as a number, e.g. 11430.')); return }
    if (!checkNo.trim() && !payee.trim() && !cents) { setErr(new Error('Enter at least a check number, payee, or amount.')); return }
    setBusy(true)
    try {
      const res = await api('finances/daily/checks', {
        method: 'POST',
        body: { day, checkDate: checkDate || null, checkNo: checkNo.trim(), payee: payee.trim(), particulars: particulars.trim(), amountCents: cents },
      })
      if (file && res?.row?.id) {
        const blob = await shrink(file)
        const up = await fetch(`/api/finances/daily/check-photos/${res.row.id}`, {
          method: 'POST',
          body: blob,
          headers: { 'Content-Type': blob.type || 'image/jpeg' },
          credentials: 'same-origin',
        })
        if (!up.ok) toast('Check saved, but the photo did not upload. Try again in the Ledger.')
      }
      toast('Check payment added')
      onDone()
    } catch (error) {
      setErr(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card card-pad stack" style={{ gap: 12 }} onSubmit={submit}>
      <div className="card-head" style={{ padding: 0, border: 0 }}>
        <h2>Add Check Payment</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X /></button>
      </div>
      <ErrorNote error={err} />
      <div className="grid grid-3" style={{ gap: 12 }}>
        <Field label="Date Released">{(a) => <input {...a} type="date" value={day} required onChange={(e) => { setDay(e.target.value); if (checkDate === day) setCheckDate(e.target.value) }} />}</Field>
        <Field label="Check Date">{(a) => <input {...a} type="date" value={checkDate} onChange={(e) => setCheckDate(e.target.value)} />}</Field>
        <Field label="Check No.">{(a) => <input {...a} type="text" placeholder="e.g. 0000450974" value={checkNo} onChange={(e) => setCheckNo(e.target.value)} maxLength={60} />}</Field>
        <Field label="Payee / Supplier">{(a) => <input {...a} type="text" placeholder="Supplier name" value={payee} onChange={(e) => setPayee(e.target.value)} maxLength={160} />}</Field>
        <Field label="Particulars">{(a) => <input {...a} type="text" placeholder="SI / DR no., notes" value={particulars} onChange={(e) => setParticulars(e.target.value)} maxLength={300} />}</Field>
        <Field label="Amount (₱)">{(a) => <input {...a} type="text" inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} maxLength={14} />}</Field>
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => setFile(e.target.files?.[0] || null)} />
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => fileRef.current?.click()}><Camera aria-hidden /> {file ? `Photo: ${file.name}` : 'Attach Check Photo'}</button>
        {file && <button type="button" className="text-btn" onClick={() => { setFile(null); if (fileRef.current) fileRef.current.value = '' }}>Clear</button>}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save Check'}</button>
        </span>
      </div>
    </form>
  )
}

export default function CheckPaymentsPage() {
  const staff = useStaff()
  const [by, setBy] = useState('released')
  const [dates, setDates] = useState({ from: '', to: '' })
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const [stamp, setStamp] = useState(0)
  const q = useDebounced(query.trim(), 250)

  const ok = !dates.from || !dates.to || dates.from <= dates.to
  const qs = new URLSearchParams()
  qs.set('by', by)
  if (dates.from) qs.set('from', dates.from)
  if (dates.to) qs.set('to', dates.to)
  if (q) qs.set('q', q)
  if (stamp) qs.set('v', String(stamp))

  const { data, error } = useApi(canManage(staff) && ok ? `finances/daily/checks?${qs.toString()}` : null)
  const head = (
    <PageHead
      crumbs={[{ label: 'Finances' }, { label: 'Check Payments' }]}
      title="Check Payments"
      intro="All Purchase Order check payments across every Ledger date. Excluded from daily Cash On Hand; included in Overview ▸ Ledger."
      actions={canManage(staff) && (
        <button type="button" className="btn" onClick={() => setAdding((o) => !o)} aria-expanded={adding}>
          <Plus aria-hidden /> Add Check
        </button>
      )}
    />
  )
  if (!canManage(staff)) return <>{head}<ErrorNote error={new Error('Only an owner or admin can open Check Payments.')} /></>

  const lastMonthEnd = shift(monthStart(today()), -1)
  const quick = [
    ['All Time', '', ''],
    ['This Month', monthStart(today()), today()],
    ['Last Month', monthStart(lastMonthEnd), lastMonthEnd],
    ['Next 30 Days', today(), shift(today(), 30)],
  ]
  const checks = data?.checks || []
  const totalCents = data?.totalCents || 0
  const withPhoto = checks.filter((c) => c.photo).length
  const periodLabel = dates.from && dates.to
    ? `${prettyDay(dates.from)} to ${prettyDay(dates.to)}`
    : dates.from
      ? `From ${prettyDay(dates.from)}`
      : dates.to
        ? `Up to ${prettyDay(dates.to)}`
        : 'All Dates'

  return (
    <div className="stack" style={{ gap: 16 }}>
      {head}
      {adding && <AddCheckForm onClose={() => setAdding(false)} onDone={() => { setAdding(false); setStamp(Date.now()) }} />}
      <section className="card card-pad stack" style={{ gap: 12 }}>
        <div className="cm-dates">
          <Field label="Search">{(a) => (
            <div className="search" style={{ minWidth: 220 }}>
              <Search aria-hidden />
              <input {...a} type="search" value={query} placeholder="Check no., payee, particulars…" onChange={(e) => setQuery(e.target.value)} />
            </div>
          )}</Field>
          <Field label="Filter By">{(a) => (
            <select {...a} className="select" value={by} onChange={(e) => setBy(e.target.value)}>
              <option value="released">Date Released</option>
              <option value="check_date">Check Date</option>
            </select>
          )}</Field>
          <Field label="Start Date">{(a) => <input {...a} type="date" value={dates.from} max={dates.to || undefined} onChange={(e) => setDates({ ...dates, from: e.target.value })} />}</Field>
          <Field label="End Date">{(a) => <input {...a} type="date" value={dates.to} min={dates.from || undefined} onChange={(e) => setDates({ ...dates, to: e.target.value })} />}</Field>
          <div className="cm-quick">
            {quick.map(([label, from, to]) => (
              <button
                key={label}
                type="button"
                className={`btn btn-sm ${dates.from === from && dates.to === to ? '' : 'btn-quiet'}`}
                onClick={() => {
                  setDates({ from, to })
                  if (label === 'Next 30 Days') setBy('check_date')
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {!ok && <ErrorNote error={new Error('Pick a start date on or before the end date.')} />}
      </section>
      <ErrorNote error={error} />
      {ok && !data ? <PawLoader label="Loading check payments…" /> : ok && (
        <>
          <div className="cm-totals">
            <div className="card card-pad"><span className="label">Total Check Payments</span><strong>{peso(totalCents)}</strong><span className="cell-sub">{checks.length} check{checks.length === 1 ? '' : 's'}</span></div>
            <div className="card card-pad"><span className="label">Check Photos</span><strong>{withPhoto} / {checks.length}</strong><span className="cell-sub">{checks.length - withPhoto === 0 ? 'All checks have photos' : `${checks.length - withPhoto} missing photo`}</span></div>
            <div className="card card-pad"><span className="label">{by === 'check_date' ? 'Check Date Range' : 'Date Released Range'}</span><strong>{periodLabel}</strong><span className="cell-sub">Tap a Date Released to edit in Ledger</span></div>
          </div>
          <section className="card">
            {checks.length === 0 ? (
              <p className="card-pad" style={{ margin: 0 }}>No check payments match these filters. Use <strong>Add Check</strong> above or add one in <strong>Finances ▸ Ledger</strong>.</p>
            ) : (
              <div className="lg-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 64 }}>Photo</th>
                      <th>Check No.</th>
                      <th>Date Released</th>
                      <th>Check Date</th>
                      <th>Payee / Supplier</th>
                      <th>Particulars</th>
                      <th className="num">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checks.map((c) => (
                      <tr key={c.id} style={{ cursor: 'default' }}>
                        <td data-label="Photo">
                          {c.photo ? (
                            <button type="button" className="rc-thumb" onClick={() => setLightbox(c)} title="Open check photo">
                              <img src={`/api/finances/daily/check-photos/${c.id}`} alt="" loading="lazy" />
                            </button>
                          ) : <span className="muted">—</span>}
                        </td>
                        <td data-label="Check No.">
                          <Link to={`/finances/daily?day=${c.day}&check=${c.id}`} title="Open in Ledger">
                            <strong>{c.checkNo || '—'}</strong>
                          </Link>
                        </td>
                        <td data-label="Date Released">
                          <Link to={`/finances/daily?day=${c.day}&check=${c.id}`} title="Open this day in the Ledger">
                            {prettyDay(c.day)}
                          </Link>
                        </td>
                        <td data-label="Check Date">{c.checkDate ? prettyDay(c.checkDate) : '—'}</td>
                        <td data-label="Payee / Supplier">{c.payee || '—'}</td>
                        <td data-label="Particulars">{c.particulars || '—'}</td>
                        <td className="num" data-label="Amount">{peso(c.amountCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={6}><strong>Total</strong></td>
                      <td className="num" data-label="Amount"><strong>{peso(totalCents)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </>
      )}
      {lightbox && <Lightbox row={lightbox} onClose={() => setLightbox(null)} />}
    </div>
  )
}
