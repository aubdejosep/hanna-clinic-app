// Finances ▸ All Checks (owners and admins): master register of all Purchase Order check payments across all
// dates. Filter by Date Released or Check Date, search by Check No. / Payee / Particulars, upload or preview
// check photos (linked directly to the Ledger's check record), add new checks, or click any row to open it in Ledger.
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Camera, Plus, Search, Trash2, X } from 'lucide-react'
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

async function uploadCheckPhoto(checkId, file) {
  const blob = await shrink(file)
  const res = await fetch(`/api/finances/daily/check-photos/${checkId}`, {
    method: 'POST',
    body: blob,
    headers: { 'Content-Type': blob.type || 'image/jpeg' },
    credentials: 'same-origin',
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'The photo didn’t upload. Try again.')
}

function Lightbox({ row, photoV, busy, manager, onClose, onReplace, onRemove }) {
  const input = useRef(null)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Check photo" onClick={onClose}>
      <img src={`/api/finances/daily/check-photos/${row.id}${photoV ? `?v=${photoV}` : ''}`} alt={`Check ${row.checkNo || ''}`} onClick={(e) => e.stopPropagation()} />
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files?.[0]) onReplace(row, e.target.files[0]); e.target.value = '' }} />
        <strong>{row.checkNo ? `Check ${row.checkNo}` : 'Check Payment'}</strong>
        {row.payee && <span>· {row.payee}</span>}
        {row.amountCents ? <span>· {peso(row.amountCents)}</span> : null}
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => input.current?.click()}><Camera aria-hidden /> Replace Photo</button>
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => onRemove(row)}><Trash2 aria-hidden /> Remove Photo</button>
        {manager && <Link className="btn btn-quiet btn-sm" to={`/finances/daily?day=${row.day}&check=${row.id}`}>Open in Ledger</Link>}
      </div>
      <button type="button" className="icon-btn rc-lightbox-close" onClick={onClose} aria-label="Close" title="Close"><X /></button>
    </div>
  )
}

function RowPhotoCell({ row, photoV, busy, onUpload, onOpen }) {
  const input = useRef(null)
  return (
    <span className="rc-photo">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files?.[0]) onUpload(row, e.target.files[0]); e.target.value = '' }} />
      {row.photo ? (
        <>
          <button type="button" className="rc-thumb" onClick={() => onOpen(row)} title="Open check photo">
            <img src={`/api/finances/daily/check-photos/${row.id}${photoV ? `?v=${photoV}` : ''}`} alt="" loading="lazy" />
          </button>
          <button type="button" className="rc-replace" onClick={() => input.current?.click()} disabled={busy} title="Replace check photo" aria-label="Replace Photo">
            <Camera aria-hidden />
          </button>
        </>
      ) : (
        <button type="button" className="lg-additem" onClick={() => input.current?.click()} disabled={busy} title="Add check photo (links to Ledger)" aria-label="Add Check Photo">
          <Camera aria-hidden />{busy ? '…' : ''}
        </button>
      )}
    </span>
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
        try {
          await uploadCheckPhoto(res.row.id, file)
        } catch {
          toast('Check saved, but the photo did not upload. Try uploading it from the row.')
        }
      }
      toast('Check payment added and linked to Ledger')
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
  const manager = canManage(staff)
  const toast = useToast()
  const [params] = useSearchParams()
  const [by, setBy] = useState('released')
  const [dates, setDates] = useState({ from: '', to: '' })
  const [query, setQuery] = useState(() => params.get('q') || '')
  const [adding, setAdding] = useState(false)
  const [lightbox, setLightbox] = useState(null)
  const [photoBusy, setPhotoBusy] = useState(null)
  const [photoV, setPhotoV] = useState({})
  const [stamp, setStamp] = useState(0)
  const q = useDebounced(query.trim(), 250)

  useEffect(() => {
    const pq = params.get('q')
    if (pq != null) setQuery(pq)
  }, [params])

  const ok = !dates.from || !dates.to || dates.from <= dates.to
  const qs = new URLSearchParams()
  qs.set('by', by)
  if (dates.from) qs.set('from', dates.from)
  if (dates.to) qs.set('to', dates.to)
  if (q) qs.set('q', q)
  if (stamp) qs.set('v', String(stamp))

  const { data, error } = useApi(ok ? `finances/daily/checks?${qs.toString()}` : null)
  const head = (
    <PageHead
      crumbs={[{ label: 'Finances' }, { label: 'All Checks' }]}
      title="All Checks"
      intro="All Purchase Order check payments across every date. Checks and photos added here automatically appear on that Date Released in the Ledger."
    >
      <button type="button" className="btn" onClick={() => setAdding((o) => !o)} aria-expanded={adding}>
        <Plus aria-hidden /> Add Check
      </button>
    </PageHead>
  )

  async function handleUpload(row, file) {
    setPhotoBusy(row.id)
    try {
      await uploadCheckPhoto(row.id, file)
      const v = Date.now()
      setPhotoV((m) => ({ ...m, [row.id]: v }))
      setStamp(v)
      if (lightbox?.id === row.id) setLightbox({ ...row, photo: true })
      toast('Check photo saved and linked to Ledger')
    } catch (err) {
      toast(err.message)
    } finally {
      setPhotoBusy(null)
    }
  }

  async function handleRemovePhoto(row) {
    setPhotoBusy(row.id)
    try {
      await api(`finances/daily/check-photos/${row.id}`, { method: 'DELETE' })
      const v = Date.now()
      setPhotoV((m) => ({ ...m, [row.id]: v }))
      setLightbox(null)
      setStamp(v)
      toast('Check photo removed')
    } catch (err) {
      toast(err.message)
    } finally {
      setPhotoBusy(null)
    }
  }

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
            <div className="search" style={{ minWidth: 240 }}>
              <Search aria-hidden />
              <input {...a} type="search" value={query} placeholder="Check no., payee, particulars…" style={{ paddingLeft: 40 }} onChange={(e) => setQuery(e.target.value)} />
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
      {ok && !data ? <PawLoader label="Loading checks…" /> : ok && (
        <>
          <div className="cm-totals">
            <div className="card card-pad"><span className="label">Total Check Payments</span><strong>{peso(totalCents)}</strong><span className="cell-sub">{checks.length} check{checks.length === 1 ? '' : 's'}</span></div>
            <div className="card card-pad"><span className="label">Check Photos</span><strong>{withPhoto} / {checks.length}</strong><span className="cell-sub">{checks.length - withPhoto === 0 ? 'All checks have photos' : `${checks.length - withPhoto} missing photo`}</span></div>
            <div className="card card-pad"><span className="label">{by === 'check_date' ? 'Check Date Range' : 'Date Released Range'}</span><strong>{periodLabel}</strong><span className="cell-sub">{manager ? 'Tap a Date Released to edit in Ledger' : 'Linked automatically to each Ledger date'}</span></div>
          </div>
          <section className="card">
            {checks.length === 0 ? (
              <p className="card-pad" style={{ margin: 0 }}>No checks match these filters. Use <strong>Add Check</strong> above{manager ? <> or add one in <strong>Finances ▸ Ledger</strong></> : ''}.</p>
            ) : (
              <div className="lg-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th style={{ width: 92 }}>Photo</th>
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
                          <RowPhotoCell
                            row={c}
                            photoV={photoV[c.id]}
                            busy={photoBusy === c.id}
                            onUpload={handleUpload}
                            onOpen={setLightbox}
                          />
                        </td>
                        <td data-label="Check No.">
                          {manager ? (
                            <Link to={`/finances/daily?day=${c.day}&check=${c.id}`} title="Open in Ledger">
                              <strong>{c.checkNo || '—'}</strong>
                            </Link>
                          ) : <strong>{c.checkNo || '—'}</strong>}
                        </td>
                        <td data-label="Date Released">
                          {manager ? (
                            <Link to={`/finances/daily?day=${c.day}&check=${c.id}`} title="Open this day in the Ledger">
                              {prettyDay(c.day)}
                            </Link>
                          ) : prettyDay(c.day)}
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
      {lightbox && (
        <Lightbox
          row={lightbox}
          photoV={photoV[lightbox.id]}
          busy={photoBusy === lightbox.id}
          manager={manager}
          onClose={() => setLightbox(null)}
          onReplace={handleUpload}
          onRemove={handleRemovePhoto}
        />
      )}
    </div>
  )
}
