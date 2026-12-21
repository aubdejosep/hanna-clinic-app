// The search box beside the bell: how-to steps from the User Guide (src/lib/guides.jsx), receipts and invoices (by number), owners, pets, medicines and products, and services (with their
// variations and prices) in one list. "/" jumps to it; arrows and Enter pick a result.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Camera, FileText, Landmark, Package, PawPrint, Receipt, Search, Stethoscope, UserRound, X } from 'lucide-react'
import { PetAvatar } from './ui.jsx'
import { api } from '../lib/api.js'
import { useDebounced } from '../lib/useApi.js'
import { prettyDay } from '../lib/format.js'
import { searchGuides } from '../lib/guides.jsx'

const peso = (n) => (n == null ? '—' : `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`)
const plural = (unit, n) => (!unit ? '' : n === 1 || unit === 'ml' ? unit : unit === 'box' ? 'boxes' : `${unit}s`)

export default function OmniSearch({ mobile }) {
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState(false)
  const [at, setAt] = useState(0)
  const q = useDebounced(text.trim(), 200)
  const box = useRef(null)
  const input = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (q.length < 2) { setData(null); return undefined }
    let live = true
    setBusy(true)
    api(`search?q=${encodeURIComponent(q)}`).then((d) => { if (live) { setData(d); setAt(0) } }).catch(() => {}).finally(() => { if (live) setBusy(false) })
    return () => { live = false }
  }, [q])

  // "/" focuses the search from anywhere except a field.
  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable) return
      e.preventDefault()
      setOpen(true)
      setTimeout(() => input.current?.focus(), 0)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => {
    if (!open || mobile) return undefined
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open, mobile])

  // One flat list for the arrow keys, in the order shown.
  const guides = useMemo(() => (q.length >= 2 ? searchGuides(q) : []), [q])
  const items = useMemo(() => [
    ...guides.map((g) => ({ key: `g${g.guide.id}-${g.step.title}`, group: 'Guides', to: g.to, g })),
    ...(!data ? [] : [
    ...(data.receipts || []).map((r) => ({ key: `r${r.id}`, group: 'Receipts', to: r.to, r })),
    ...(data.checks || []).map((c) => ({ key: `c${c.id}`, group: 'Check Payments', to: c.to, c })),
    ...(data.invoices || []).map((v) => ({ key: `v${v.key}`, group: 'Invoices', to: v.to, v })),
    ...data.owners.map((o) => ({ key: `o${o.id}`, group: 'Pet Owners', to: `/clients/${o.id}`, o })),
    ...data.pets.map((p) => ({ key: `p${p.id}`, group: 'Pets', to: `/pets/${p.id}`, p })),
    ...data.products.map((p) => ({ key: `i${p.id}`, group: 'Medicines & Products', to: `/inventory?product=${p.id}`, i: p })),
    ...data.services.map((s) => ({ key: `s${s.id}`, group: 'Services', to: `/clinic/services?q=${encodeURIComponent(s.name)}`, s })),
    ]),
  ], [data, guides])
  const go = (it) => { setOpen(false); setText(''); setData(null); input.current?.blur(); navigate(it.to) }
  function onKey(e) {
    if (e.key === 'Escape') { setOpen(false); input.current?.blur(); return }
    if (!items.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((n) => (n + 1) % items.length) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setAt((n) => (n - 1 + items.length) % items.length) }
    if (e.key === 'Enter') { e.preventDefault(); go(items[at]) }
  }
  useEffect(() => { document.getElementById(`omni-${items[at]?.key}`)?.scrollIntoView({ block: 'nearest' }) }, [at, items])

  const showList = open && q.length >= 2
  const results = showList && (
    <div className="omni-results" role="listbox" id="omni-list" aria-label="Search results">
      {data && !items.length && !busy && <p className="omni-empty">Nothing matches “{q}”. Try part of a name, a mobile number, a receipt, check or invoice number, or a product.</p>}
      {!data && busy && !items.length && <p className="omni-empty">Searching…</p>}
      {['Guides', 'Receipts', 'Check Payments', 'Invoices', 'Pet Owners', 'Pets', 'Medicines & Products', 'Services'].map((g) => {
        const list = items.filter((it) => it.group === g)
        if (!list.length) return null
        return (
          <section key={g} className="omni-group">
            <h3 className="label">{g}</h3>
            {list.map((it) => {
              const i = items.indexOf(it)
              return (
                <button key={it.key} id={`omni-${it.key}`} type="button" role="option" aria-selected={i === at} className="omni-item" onMouseEnter={() => setAt(i)} onClick={() => go(it)}>
                  {it.g && <><span className="omni-icon"><BookOpen aria-hidden /></span><span><strong>{it.g.step.title}</strong><span className="cell-sub">User Guide · {it.g.guide.title}</span></span></>}
                  {it.r && <><span className="omni-icon"><Receipt aria-hidden /></span><span><strong>{it.r.receiptNo ? `OR ${it.r.receiptNo}` : `QR ${it.r.receiptQr}`}{it.r.photo && <Camera className="omni-photo" aria-label="Has a photo" />}</strong><span className="cell-sub">{[it.r.book === 'staff' ? 'Staff’s Receipts' : 'Ledger', prettyDay(it.r.day), it.r.client, it.r.pets, it.r.amount ? peso(it.r.amount) : null].filter(Boolean).join(' · ')}</span></span></>}
                  {it.c && <><span className="omni-icon"><Landmark aria-hidden /></span><span><strong>{it.c.checkNo ? `Check ${it.c.checkNo}` : 'Check Payment'}{it.c.photo && <Camera className="omni-photo" aria-label="Has a photo" />}</strong><span className="cell-sub">{[it.c.payee, it.c.amount ? peso(it.c.amount) : null, `Released ${prettyDay(it.c.day)}`, it.c.checkDate && it.c.checkDate !== it.c.day ? `Check Date ${prettyDay(it.c.checkDate)}` : null, it.c.particulars].filter(Boolean).join(' · ')}</span></span></>}
                  {it.v && <><span className="omni-icon"><FileText aria-hidden /></span><span><strong>Invoice {it.v.invoiceNo}</strong><span className="cell-sub">{[it.v.day && prettyDay(it.v.day), it.v.client, it.v.pet, it.v.amount != null && peso(it.v.amount), it.v.unpaid && 'Unpaid', it.v.source === 'old' ? 'Old system' : 'Visit'].filter(Boolean).join(' · ')}</span></span></>}
                  {it.o && (
                    <>
                      <span className="omni-icon"><UserRound aria-hidden /></span>
                      <span>
                        <strong>{it.o.name}</strong>
                        <span className="cell-sub">{[it.o.customerNo, it.o.mobile, it.o.email].filter(Boolean).join(' · ')}</span>
                        {it.o.petNames && <span className="cell-sub"><PawPrint size={11} aria-hidden style={{ verticalAlign: '-1px', marginRight: 4 }} />{it.o.petNames}</span>}
                      </span>
                    </>
                  )}
                  {it.p && <><PetAvatar species={it.p.species} /><span><strong>{it.p.name}</strong><span className="cell-sub">{[it.p.breed, it.p.owner, it.p.deceased && 'Passed away'].filter(Boolean).join(' · ')}</span></span></>}
                  {it.i && <><span className="omni-icon"><Package aria-hidden /></span><span><strong>{it.i.name}</strong><span className="cell-sub">{[it.i.category, it.i.price != null && `${peso(it.i.price)} per ${it.i.unit}`, it.i.onHand != null && `${it.i.onHand} ${plural(it.i.unit, it.i.onHand)} in stock`].filter(Boolean).join(' · ')}</span></span></>}
                  {it.s && (
                    <>
                      <span className="omni-icon"><Stethoscope aria-hidden /></span>
                      <span>
                        <strong>{it.s.name}</strong>
                        <span className="cell-sub">{it.s.category}{!it.s.variations.length && ` · ${peso(it.s.price)}`}</span>
                        {it.s.variations.length > 0 && (
                          <span className="omni-vars">
                            {it.s.variations.slice(0, 8).map((v, n) => <span key={n} className="omni-var"><span>{v.name}</span><span>{peso(v.price)}</span></span>)}
                            {it.s.variations.length > 8 && <span className="cell-sub">+{it.s.variations.length - 8} more</span>}
                          </span>
                        )}
                      </span>
                    </>
                  )}
                </button>
              )
            })}
          </section>
        )
      })}
    </div>
  )
  const field = (
    <div className="search omni-field">
      <Search aria-hidden />
      <label className="sr-only" htmlFor="omni">Search Everything</label>
      <input id="omni" ref={input} type="search" value={text} autoComplete="off" autoFocus={!!mobile} placeholder="Search owners, pets, receipt/check no., products"
        onChange={(e) => { setText(e.target.value); setOpen(true) }} onFocus={() => setOpen(true)} onKeyDown={onKey}
        role="combobox" aria-expanded={!!showList} aria-controls="omni-list" aria-activedescendant={items[at] ? `omni-${items[at].key}` : undefined} />
      {!mobile && !text && <kbd className="omni-kbd" aria-hidden>/</kbd>}
    </div>
  )
  if (mobile) {
    return (
      <>
        <button type="button" className="icon-btn" onClick={() => { setOpen(true); setTimeout(() => input.current?.focus(), 0) }} aria-label="Search" title="Search"><Search /></button>
        {open && (
          <div className="omni-sheet" role="dialog" aria-label="Search">
            <div className="omni-sheet-head">
              {field}
              <button type="button" className="icon-btn" onClick={() => { setOpen(false); setText('') }} aria-label="Close Search"><X /></button>
            </div>
            {results || <p className="omni-empty"><PawPrint size={14} aria-hidden /> Type at least 2 letters: a name, mobile number, product or service.</p>}
          </div>
        )}
      </>
    )
  }
  return <div className="omni" ref={box}>{field}{results}</div>
}
