// Finances ▸ Ledger ▸ Check Payments (owners and admins): Purchase Order check payments released on this date.
// Lives on the Date Released (the ledger's day), with a separate Check Date for post-dated checks, and an optional
// photo of the check stored in R2. Excluded from daily Cash On Hand; shown in Overview ▸ Ledger.
import { useEffect, useRef, useState } from 'react'
import { Camera, Trash2, X } from 'lucide-react'
import { useToast } from './ui.jsx'
import { api } from '../lib/api.js'
import { prettyDay } from '../lib/format.js'

const peso = (c) => `${Number(c || 0) < 0 ? '−' : ''}₱${(Math.abs(Number(c || 0)) / 100).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
const toPesos = (c) => (c == null ? '' : String(Math.round(c) / 100))
const toCents = (v) => {
  const t = String(v ?? '').replace(/[₱,\s]/g, '')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN
}
const photoUrl = (row) => `/api/finances/daily/check-photos/${row.id}${row.photoV ? `?v=${row.photoV}` : ''}`

const blankRow = (day) => ({
  day,
  checkDate: day,
  checkNo: '',
  payee: '',
  particulars: '',
  amountCents: null,
  photo: false,
})

const hasContent = (r) => Boolean(
  (r.checkNo && r.checkNo.trim()) ||
  (r.payee && r.payee.trim()) ||
  (r.particulars && r.particulars.trim()) ||
  (r.amountCents != null && r.amountCents > 0) ||
  r.photo,
)

// Shrink big phone photos to max 1600 px JPEG before uploading.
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

function Lightbox({ row, onClose, onReplace, onRemove, busy }) {
  const input = useRef(null)
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Check photo" onClick={onClose}>
      <img src={photoUrl(row)} alt={`Check ${row.checkNo || ''}`} onClick={(e) => e.stopPropagation()} />
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) onReplace(row, e.target.files[0]); e.target.value = '' }} />
        <strong>{row.checkNo ? `Check ${row.checkNo}` : 'Check Payment'}</strong>
        {row.payee && <span>· {row.payee}</span>}
        {row.amountCents ? <span>· {peso(row.amountCents)}</span> : null}
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => input.current?.click()}><Camera aria-hidden /> Replace Photo</button>
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => onRemove(row)}><Trash2 aria-hidden /> Remove Photo</button>
      </div>
      <button type="button" className="icon-btn rc-lightbox-close" onClick={onClose} aria-label="Close" title="Close"><X /></button>
    </div>
  )
}

function MoneyInput({ value, onChange, onCommit, grid, r, c, label }) {
  const [text, setText] = useState(toPesos(value))
  const [focus, setFocus] = useState(false)
  useEffect(() => { if (!focus) setText(toPesos(value)) }, [value, focus])
  const nav = (e) => {
    const move = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!move) return
    e.preventDefault()
    e.currentTarget.blur()
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-grid="${grid}"][data-r="${r + move}"][data-c="${c}"]`)
      if (el) el.focus()
    })
  }
  return (
    <input
      data-grid={grid} data-r={r} data-c={c} aria-label={label}
      className="lg-cell lg-num" inputMode="decimal" autoComplete="off" maxLength={14}
      value={focus ? text : text === '' ? '' : (toCents(text) / 100).toLocaleString('en-PH', { maximumFractionDigits: 2 })}
      onFocus={() => setFocus(true)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={nav}
      onBlur={() => {
        setFocus(false)
        const v = toCents(text)
        if (Number.isNaN(v)) { setText(toPesos(value)); return }
        if (v !== (value ?? null)) { onChange(v); onCommit() }
      }}
    />
  )
}

function TextInput({ value, onChange, onCommit, grid, r, c, label, placeholder, maxLength = 200 }) {
  const [text, setText] = useState(value ?? '')
  const [focus, setFocus] = useState(false)
  useEffect(() => { if (!focus) setText(value ?? '') }, [value, focus])
  const nav = (e) => {
    const move = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!move) return
    e.preventDefault()
    e.currentTarget.blur()
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-grid="${grid}"][data-r="${r + move}"][data-c="${c}"]`)
      if (el) el.focus()
    })
  }
  return (
    <input
      data-grid={grid} data-r={r} data-c={c} aria-label={label} placeholder={placeholder}
      className="lg-cell" autoComplete="off" maxLength={maxLength}
      value={text}
      onFocus={() => setFocus(true)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={nav}
      onBlur={() => {
        setFocus(false)
        const v = text.trim()
        if (v !== (value ?? '')) { onChange(v); onCommit() }
      }}
    />
  )
}

function PhotoCell({ row, busy, onUpload, onOpen }) {
  const input = useRef(null)
  return (
    <span className="rc-photo">
      <input ref={input} type="file" accept="image/*" hidden onChange={(e) => { if (e.target.files[0]) onUpload(row, e.target.files[0]); e.target.value = '' }} />
      {row.photo ? (
        <>
          <button type="button" className="rc-thumb" onClick={() => onOpen(row)} title="Open check photo">
            <img src={photoUrl(row)} alt="" loading="lazy" />
          </button>
          <button type="button" className="rc-replace" onClick={() => input.current?.click()} disabled={busy} title="Replace check photo" aria-label="Replace Photo">
            <Camera aria-hidden />
          </button>
        </>
      ) : (
        <button type="button" className="lg-additem" onClick={() => input.current?.click()} disabled={busy} title="Upload check photo" aria-label="Upload Check Photo">
          <Camera aria-hidden />{busy ? '…' : ''}
        </button>
      )}
    </span>
  )
}

let nextCk = 1
const withKey = (r) => ({ ...r, ck: `ck${nextCk++}` })

export default function CheckPayments({ rows, day, single, highlightId, onSaved }) {
  const toast = useToast()
  const store = useRef(null)
  const [, redraw] = useState(0)
  const [confirm, setConfirm] = useState(null)
  const [lightbox, setLightbox] = useState(null)
  const [photoBusy, setPhotoBusy] = useState(null)
  const saving = useRef(Promise.resolve())

  if (!store.current) {
    store.current = [...rows.map(withKey), ...(single ? [withKey(blankRow(day))] : [])]
  }
  const rerender = () => redraw((n) => n + 1)
  const find = (ck) => store.current.find((x) => x.ck === ck)
  const set = (ck, k, v) => { const row = find(ck); if (row) { row[k] = v; rerender() } }
  const queue = (job) => { saving.current = saving.current.then(job); return saving.current }

  useEffect(() => {
    if (!highlightId) return
    const el = document.getElementById(`check-${highlightId}`)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [highlightId])

  function ensureSaved(row) {
    return queue(async () => {
      const live = find(row.ck)
      if (!live) return null
      const body = {
        day: live.day,
        checkDate: live.checkDate || null,
        checkNo: live.checkNo || '',
        payee: live.payee || '',
        particulars: live.particulars || '',
        amountCents: live.amountCents,
      }
      if (live.id) {
        await api(`finances/daily/checks/${live.id}`, { method: 'PATCH', body })
        return live.id
      }
      const res = await api('finances/daily/checks', { method: 'POST', body })
      live.id = res.row.id
      if (single && store.current[store.current.length - 1]?.ck === live.ck) {
        store.current.push(withKey(blankRow(live.day)))
      }
      rerender()
      return live.id
    })
  }

  function save(ck) {
    queue(async () => {
      const row = find(ck)
      if (!row) return
      const body = {
        day: row.day,
        checkDate: row.checkDate || null,
        checkNo: row.checkNo || '',
        payee: row.payee || '',
        particulars: row.particulars || '',
        amountCents: row.amountCents,
      }
      try {
        if (row.id) {
          await api(`finances/daily/checks/${row.id}`, { method: 'PATCH', body })
        } else {
          if (!hasContent(row)) return
          const res = await api('finances/daily/checks', { method: 'POST', body })
          row.id = res.row.id
          if (single && store.current[store.current.length - 1]?.ck === ck) {
            store.current.push(withKey(blankRow(row.day)))
          }
          rerender()
        }
        onSaved()
      } catch (err) {
        toast(err.message)
      }
    })
  }

  async function handleUpload(row, file) {
    setPhotoBusy(row.ck)
    try {
      const id = row.id || await ensureSaved(row)
      if (!id) return
      await uploadCheckPhoto(id, file)
      row.photo = true
      row.photoV = Date.now()
      rerender()
      onSaved()
      toast('Check photo saved')
    } catch (err) {
      toast(err.message)
    } finally {
      setPhotoBusy(null)
    }
  }

  async function handleRemovePhoto(row) {
    setPhotoBusy(row.ck)
    try {
      await api(`finances/daily/check-photos/${row.id}`, { method: 'DELETE' })
      row.photo = false
      row.photoV = Date.now()
      setLightbox(null)
      rerender()
      onSaved()
      toast('Check photo removed')
    } catch (err) {
      toast(err.message)
    } finally {
      setPhotoBusy(null)
    }
  }

  async function remove(row) {
    if (confirm !== row.ck) {
      setConfirm(row.ck)
      setTimeout(() => setConfirm((c) => (c === row.ck ? null : c)), 3000)
      return
    }
    try {
      await api(`finances/daily/checks/${row.id}`, { method: 'DELETE' })
      store.current = store.current.filter((x) => x.ck !== row.ck)
      setConfirm(null)
      rerender()
      onSaved()
      toast('Check payment removed')
    } catch (err) {
      toast(err.message)
    }
  }

  const all = store.current
  const saved = all.filter((r) => r.id)
  const totalCents = all.reduce((sum, r) => sum + (r.amountCents || 0), 0)
  let lastDay = null
  let n = 0

  return (
    <section className="card lg-card">
      <div className="card-head">
        <h2>Check Payments</h2>
        <span className="cell-sub">
          Purchase Order Payments released on this date. Excluded from daily Cash On Hand; shown in Overview ▸ Ledger.{' '}
          {saved.length} check{saved.length === 1 ? '' : 's'}
          {single ? ' · type in the last row to add one' : ' · pick one day to add rows'}
        </span>
      </div>
      <div className="lg-scroll">
        <table className="lg-table" style={{ width: '100%', minWidth: 820 }}>
          <colgroup>
            <col style={{ width: 44 }} />
            <col style={{ width: 92 }} />
            <col style={{ width: '15%' }} />
            <col style={{ width: 145 }} />
            <col style={{ width: '24%' }} />
            <col style={{ width: '24%' }} />
            <col style={{ width: 130 }} />
            <col style={{ width: 44 }} />
          </colgroup>
          <thead>
            <tr>
              <th className="lg-rownum">#</th>
              <th>Photo</th>
              <th>Check No.</th>
              <th>Check Date</th>
              <th>Payee / Supplier</th>
              <th>Particulars</th>
              <th className="lg-num">Amount</th>
              <th><span className="sr-only">Remove</span></th>
            </tr>
          </thead>
          <tbody>
            {all.map((row, idx) => {
              const isNew = !row.id
              const groupHead = !single && row.day !== lastDay
              if (row.day !== lastDay) n = 0
              lastDay = row.day
              n++
              return [
                groupHead && (
                  <tr key={`d-${row.day}`} className="lg-day">
                    <td colSpan={8}><span className="lg-dayhead">{prettyDay(row.day)}</span></td>
                  </tr>
                ),
                <tr
                  key={row.ck}
                  id={row.id ? `check-${row.id}` : undefined}
                  className={`${isNew ? 'lg-new' : ''} ${highlightId && row.id === highlightId ? 'lg-highlight' : ''}`}
                >
                  <td className="lg-rownum">{isNew ? '+' : n}</td>
                  <td className="lg-customcol">
                    <PhotoCell row={row} busy={photoBusy === row.ck} onUpload={handleUpload} onOpen={setLightbox} />
                  </td>
                  <td>
                    <TextInput
                      value={row.checkNo}
                      onChange={(v) => set(row.ck, 'checkNo', v)}
                      onCommit={() => save(row.ck)}
                      grid="checks" r={idx} c={0} label="Check Number" placeholder="e.g. 0000450974" maxLength={60}
                    />
                  </td>
                  <td>
                    <input
                      type="date"
                      className="lg-cell"
                      aria-label="Check Date"
                      value={row.checkDate || ''}
                      onChange={(e) => set(row.ck, 'checkDate', e.target.value)}
                      onBlur={() => save(row.ck)}
                    />
                  </td>
                  <td>
                    <TextInput
                      value={row.payee}
                      onChange={(v) => set(row.ck, 'payee', v)}
                      onCommit={() => save(row.ck)}
                      grid="checks" r={idx} c={2} label="Payee or Supplier" placeholder="Supplier name" maxLength={160}
                    />
                  </td>
                  <td>
                    <TextInput
                      value={row.particulars}
                      onChange={(v) => set(row.ck, 'particulars', v)}
                      onCommit={() => save(row.ck)}
                      grid="checks" r={idx} c={3} label="Particulars" placeholder="SI / DR no., notes" maxLength={300}
                    />
                  </td>
                  <td>
                    <MoneyInput
                      value={row.amountCents}
                      onChange={(v) => set(row.ck, 'amountCents', v)}
                      onCommit={() => save(row.ck)}
                      grid="checks" r={idx} c={4} label="Amount"
                    />
                  </td>
                  <td>
                    {!isNew && (
                      <button
                        type="button"
                        className={`icon-btn lg-del ${confirm === row.ck ? 'is-confirm' : ''}`}
                        onClick={() => remove(row)}
                        aria-label={confirm === row.ck ? 'Tap again to remove this check payment' : 'Remove check payment'}
                        title={confirm === row.ck ? 'Tap again to remove' : 'Remove check payment'}
                      >
                        {confirm === row.ck ? '?' : <Trash2 />}
                      </button>
                    )}
                  </td>
                </tr>,
              ]
            })}
          </tbody>
          <tfoot>
            <tr>
              <td className="lg-rownum" />
              <td>Total</td>
              <td />
              <td />
              <td />
              <td />
              <td className="lg-num">{peso(totalCents)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      {lightbox && (
        <Lightbox
          row={lightbox}
          busy={photoBusy === lightbox.ck}
          onClose={() => setLightbox(null)}
          onReplace={handleUpload}
          onRemove={handleRemovePhoto}
        />
      )}
    </section>
  )
}
