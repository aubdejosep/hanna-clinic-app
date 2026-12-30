import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronLeft, ChevronRight, ClipboardList, Download, FileHeart, FileUp, History, Image, LayoutGrid, List, NotebookPen, Package, Pencil, Pill, Plus, RotateCcw, Search, Stethoscope, Syringe, Trash2, X } from 'lucide-react'
import { Empty, ErrorNote, Pager, Panel, PawLoader, useToast } from './ui.jsx'
import WritePanel, { KINDS, WRITERS } from './RecordEntryEditor.jsx'
import ImportPetRecords from './ImportPetRecords.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { canManage, useStaff } from '../lib/staff.js'
import { prettyDay } from '../lib/format.js'

export const ENTRY = {
  note: { label: 'Note', icon: NotebookPen },
  vaccination: { label: 'Vaccination', icon: Syringe },
  diagnosis: { label: 'Diagnosis', icon: Stethoscope },
  treatment_plan: { label: 'Treatment Plan', icon: ClipboardList },
  prescription: { label: 'Prescription', icon: Pill },
  services: { label: 'Services', icon: Package },
  other: { label: 'Entry', icon: FileHeart },
}
const BOOKING_STATUS = { completed: 'visit completed', unclosed: 'never closed in the old system', no_show: 'no show', cancelled: 'cancelled', accepted: 'booked', arrived: 'in clinic', started: 'in clinic' }
const itemText = (i) => `${i.name}${i.detail ? ` · ${i.detail}` : ''}${i.qty && i.qty !== 1 ? ` × ${i.qty}` : ''}`

export function EntryBadge({ type }) {
  const t = ENTRY[type] || ENTRY.other
  return <span className={`badge entry-badge entry-${type}`}><t.icon aria-hidden /> {t.label}</span>
}

const kb = (n) => (n ? `${Math.round(n / 1024).toLocaleString()} KB` : '')

// Photos on an entry: thumbnails like the old system; one opens full screen with arrows.
function Photos({ images }) {
  const [open, setOpen] = useState(null)
  return (
    <>
      <ul className="photo-grid">
        {images.map((im, i) => (
          <li key={im.id}>
            <button type="button" className="photo-thumb" onClick={() => setOpen(i)} aria-label={`Open image ${i + 1} of ${images.length}`}>
              <img src={`/api/photos/${im.id}`} alt="" loading="lazy" width={im.width || undefined} height={im.height || undefined} draggable={false} onContextMenu={(e) => e.preventDefault()} />
              <span className="photo-tag">Image {i + 1}{im.bytes ? <span className="cell-sub">{kb(im.bytes)}</span> : null}</span>
            </button>
          </li>
        ))}
      </ul>
      {open !== null && <Lightbox images={images} at={open} setAt={setOpen} />}
    </>
  )
}

// Viewing is for every staff member; downloading a record's photo is for owners and admins only
// (the server checks too: /api/photos/:id?download=1).
function Lightbox({ images, at, setAt }) {
  const im = images[at]
  const mayDownload = canManage(useStaff())
  useEffect(() => {
    const onKey = (e) => {
      if (!['Escape', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
      e.stopPropagation()
      e.preventDefault()
      if (e.key === 'Escape') setAt(null)
      if (e.key === 'ArrowLeft') setAt((n) => (n - 1 + images.length) % images.length)
      if (e.key === 'ArrowRight') setAt((n) => (n + 1) % images.length)
    }
    document.addEventListener('keydown', onKey, true) // before the panel's own Escape
    return () => document.removeEventListener('keydown', onKey, true)
  }, [images.length, setAt])
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Image ${at + 1} of ${images.length}`} onClick={() => setAt(null)}>
      <img src={`/api/photos/${im.id}`} alt={`Image ${at + 1} of ${images.length}`} onClick={(e) => e.stopPropagation()} draggable={mayDownload} onContextMenu={mayDownload ? undefined : (e) => e.preventDefault()} />
      <div className="lightbox-bar" onClick={(e) => e.stopPropagation()}>
        {images.length > 1 && <button type="button" className="icon-btn" onClick={() => setAt((at - 1 + images.length) % images.length)} aria-label="Previous Image"><ChevronLeft /></button>}
        <span>Image {at + 1} of {images.length}</span>
        {images.length > 1 && <button type="button" className="icon-btn" onClick={() => setAt((at + 1) % images.length)} aria-label="Next Image"><ChevronRight /></button>}
        {mayDownload && <a className="btn btn-quiet" href={`/api/photos/${im.id}?download=1`} download><Download aria-hidden /> Download</a>}
        <button type="button" className="icon-btn" onClick={() => setAt(null)} aria-label="Close Image"><X /></button>
      </div>
    </div>
  )
}

const formatStamp = (iso) => `${prettyDay(new Date(Date.parse(iso) + 8 * 3600e3).toISOString().slice(0, 10))} ${new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}`

export function Entry({ e, as: Tag = 'li' }) {
  const [showLog, setShowLog] = useState(false)
  const d = e.details || {}
  const fuSummary = Array.isArray(d.followUps) && d.followUps.length
    ? d.followUps.map((f) => `In ${f.days} day${f.days === 1 ? '' : 's'}${f.dueDay ? ` (${prettyDay(f.dueDay)})` : ''}${f.reason ? `: ${f.reason}` : ''}`).join(' · ')
    : d.followUpDays && `In ${d.followUpDays} day${d.followUpDays === 1 ? '' : 's'}${d.followUpReason ? `: ${d.followUpReason}` : ''}`
  const plan = [['Weight', d.weightKg != null && `${d.weightKg} kg`], ['Follow-Up', fuSummary],
    ['Status', d.status && `${d.status[0].toUpperCase()}${d.status.slice(1)}${d.priority ? ` · ${d.priority} priority` : ''}`],
    ['Start', d.start && prettyDay(d.start)], ['Target End', d.targetEnd && prettyDay(d.targetEnd)],
    ['Objectives', d.objectives], ['Protocol', d.protocol], ['Veterinarian', d.vet]].filter(([, v]) => v)
  const log = e.history?.length ? e.history : (e.edited ? [{ id: 'latest', at: e.edited.at, by: e.edited.by, changed: null }] : [])
  return (
    <Tag className="entry">
      <div className="entry-head">
        <EntryBadge type={d.booked ? 'services' : e.type} />
        {e.title && <strong>{e.title}</strong>}
      </div>
      {e.description && <p className="entry-text">{e.description}</p>}
      {plan.length > 0 && (
        <dl className="entry-plan">
          {plan.map(([k, v]) => <div key={k}><dt className="label">{k}</dt><dd>{v}</dd></div>)}
        </dl>
      )}
      {e.items.length > 0 && <div className="chips">{e.items.map((i, n) => <span key={n} className="chip" title={i.notes || undefined}>{itemText(i)}</span>)}</div>}
      {e.images?.length > 0 && <Photos images={e.images} />}
      {(((e.by || e.auto) && e.at) || log.length > 0) && (
        <div className="entry-foot-row">
          <p className="cell-sub entry-foot">
            {(e.by || e.auto) && e.at && <>{e.auto ? 'Added at check-out' : `By ${e.by}`} · {formatStamp(e.at)}</>}
            {(e.by || e.auto) && e.at && e.edited && ' · '}
            {e.edited && <>Edited by {e.edited.by} · {formatStamp(e.edited.at)}</>}
          </p>
          {log.length > 0 && (
            <button type="button" className="text-btn entry-log-btn" onClick={() => setShowLog((s) => !s)} aria-expanded={showLog}>
              <History size={13} aria-hidden /> Changelog ({log.length})
            </button>
          )}
        </div>
      )}
      {showLog && log.length > 0 && (
        <ul className="entry-changelog" aria-label="Edit changelog">
          {log.map((item) => (
            <li key={item.id}>
              <strong>{item.by}</strong>
              {item.changed?.length ? <span> · edited {item.changed.join(', ')}</span> : <span> · edited entry</span>}
              <span className="cell-sub"> · {formatStamp(item.at)}</span>
            </li>
          ))}
        </ul>
      )}
      {(d.assigned || e.imageCount > (e.images?.length || 0)) && (
        <p className="cell-sub entry-foot">
          {d.assigned && <>Assigned: {d.assigned}</>}
          {d.assigned && e.imageCount > (e.images?.length || 0) && ' · '}
          {e.imageCount > (e.images?.length || 0) && <><Image size={13} aria-hidden /> {e.imageCount - (e.images?.length || 0)} image{e.imageCount - (e.images?.length || 0) > 1 ? 's' : ''} not uploaded yet</>}
        </p>
      )}
    </Tag>
  )
}

export function RecordCard({ r, showPetLink, current }) {
  return (
    <article className={`record ${current ? 'is-current' : ''}`} id={`record-${r.id}`}>
      <header className="record-head">
        <strong>{prettyDay(r.day)}</strong>{current && <span className="badge">This Visit</span>}
        <span className="cell-sub">
          {r.kind === 'visit' ? 'Visit' : 'Record'}
          {r.appointmentNo && <> · {r.appointmentId ? <Link to={`/appointments/${r.appointmentId}`}>#{r.appointmentNo}</Link> : `#${r.appointmentNo}`}</>}
          {r.source === 'legacy' && ' · from the old system'}
          {r.bookingOnly && ` · booked services only${r.appointmentStatus ? ` · ${BOOKING_STATUS[r.appointmentStatus] || r.appointmentStatus}` : ''}`}
          {r.source === 'legacy' && r.day > new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10) && ' · dated by a future booking (written early in the old system)'}
        </span>
        {showPetLink}
      </header>
      <ul className="entries">{r.entries.map((e) => <Entry key={e.id} e={e} />)}</ul>
    </article>
  )
}

const TABS = [['note', 'Notes', 'General observations'], ['diagnosis', 'Diagnosis', 'Medical findings'], ['vaccination', 'Vaccination', 'Immunization records'],
  ['treatment_plan', 'Treatment Plans', 'Treatment protocol'], ['prescription', 'Prescriptions', 'Medications prescribed']]
const SIZES = [6, 12, 24]

// What a card shows as its title: the first entry with a real title, else the services list.
const headline = (r) => r.entries.find((e) => e.title && !e.details?.booked) || r.entries[0]
// A services list is titled by what's on it, e.g. "PROHEART, VACCINE · FLUVACCINE".
const cardTitle = (h) => (h?.details?.booked && h.items.length ? h.items.slice(0, 2).map((i) => `${i.name}${i.detail ? ` · ${i.detail}` : ''}`).join(', ') + (h.items.length > 2 ? ` +${h.items.length - 2}` : '') : h?.title || 'Record')
const images = (r) => r.entries.reduce((n, e) => n + (e.imageCount || 0), 0)
const words = (r) => [r.appointmentNo, ...r.entries.flatMap((e) => [e.title, e.description, ...e.items.map((i) => `${i.name} ${i.detail || ''}`)])].join(' ').toLowerCase()

// One record in Medical History: a tab per kind of entry with its count, Add button, and Edit on every entry.
function RecordPanel({ r, pet, onClose, onChanged }) {
  const staff = useStaff()
  const toast = useToast()
  const canWrite = WRITERS.includes(staff?.role)
  const counts = {}
  for (const e of r.entries) counts[e.type] = (counts[e.type] || 0) + 1
  const [tab, setTab] = useState(() => (TABS.find(([k]) => counts[k]) || TABS[0])[0])
  const [writing, setWriting] = useState(null) // { kind, entry }
  const list = r.entries.filter((e) => e.type === tab).sort((x, y) => (x.auto ? 1 : 0) - (y.auto ? 1 : 0))
  if (writing) {
    return (
      <WritePanel
        petName={pet?.name}
        day={r.day}
        recordId={r.id}
        kind={writing.kind}
        entry={writing.entry}
        onClose={() => setWriting(null)}
        onDone={(msg) => { setWriting(null); onChanged?.(); toast(msg) }}
      />
    )
  }
  return (
    <Panel wide onClose={onClose} title="Medical Record"
      intro={<>{pet?.name ? `${pet.name} · ` : ''}{prettyDay(r.day)}{r.appointmentNo && <> · {r.appointmentId ? <Link to={`/appointments/${r.appointmentId}`} onClick={onClose}>#{r.appointmentNo}</Link> : `#${r.appointmentNo}`}</>}
        {r.source === 'legacy' && ' · from the old system'}{r.bookingOnly && ` · booked services only${r.appointmentStatus ? ` · ${BOOKING_STATUS[r.appointmentStatus] || r.appointmentStatus}` : ''}`}</>}>
      <div className="rec-tabs" role="tablist" aria-label="Kind of entry">
        {TABS.map(([k, label, hint]) => {
          const T = ENTRY[k]
          return (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="rec-tab" onClick={() => setTab(k)} disabled={!canWrite && !counts[k]}>
              <span className="rec-tab-top"><T.icon aria-hidden /> <strong>{label}</strong> <span className="tab-count">{counts[k] || 0}</span></span>
              <span className="cell-sub">{hint}</span>
            </button>
          )
        })}
      </div>
      {canWrite && KINDS[tab] && (
        <button type="button" className="btn" style={{ justifySelf: 'start' }} onClick={() => setWriting({ kind: tab, entry: null })}><Plus aria-hidden /> Add {KINDS[tab].label}</button>
      )}
      {list.length ? (
        <ul className="entries rec-entries">
          {list.map((e) => (
            <li key={e.id} className="visit-entry">
              <Entry e={e} as="div" />
              {canWrite && KINDS[e.type] && (
                <button type="button" className="icon-btn visit-entry-edit" onClick={() => setWriting({ kind: e.type, entry: e })} aria-label={`Edit ${e.title || 'entry'}`} title="Edit"><Pencil /></button>
              )}
            </li>
          ))}
        </ul>
      ) : <p className="muted" style={{ margin: 0 }}>Nothing of this kind in this record.</p>}
    </Panel>
  )
}

// The pet's whole history, newest first, as cards (or a table) with search and pages, like the old
// system. A card opens the record. On an appointment, the record from its day is marked This Visit.
// ---- A visit at a glance, for watching progress from visit to visit ----
const WEIGHT_RE = /(?:body\s*weight|weight|wt|bw)\s*[-:=.]?\s*(\d{1,3}(?:\.\d+)?)\s*kgs?\b/i
const WEIGHT_LINE = /^\s*(\d{1,3}(?:\.\d+)?)\s*kgs?\.?\s*$/im
const linesOf = (e) => String(e?.description || '').split('\n').map((l) => l.trim()).filter(Boolean)
// Weight at the visit: weighed in the app, or as the vet typed it ("weight - 9.7 kg", "BW 21kg", "1.9 kg").
export function weightOf(r) {
  if (r.weightKg != null) return Number(r.weightKg)
  for (const e of r.entries) if (e.details?.weightKg != null) return Number(e.details.weightKg)
  for (const e of r.entries) {
    const t = e.description || ''
    const m = t.match(WEIGHT_RE) || t.match(WEIGHT_LINE)
    if (m && Number(m[1]) > 0 && Number(m[1]) < 120) return Number(m[1])
  }
  return null
}
// The finding: a "Dx:" line, else the first line of the diagnosis (or note) that isn't a weight or Rx.
function findingOf(r) {
  for (const e of r.entries) for (const l of linesOf(e)) {
    const m = l.match(/^(?:dx|diagnosis|impression|assessment)\s*[:.\-]\s*(.+)/i)
    if (m) return m[1]
  }
  const e = r.entries.find((x) => x.type === 'diagnosis' && x.description) || r.entries.find((x) => x.type === 'note' && !x.auto && !x.details?.booked && x.description)
  const l = linesOf(e).find((x) => !WEIGHT_LINE.test(x) && !/^rx\b/i.test(x) && !WEIGHT_RE.test(x))
  return l ? l.replace(/^(?:pe|c\/?c|cc|hx|c\/s)\s*[:.;\-]\s*/i, '') : null
}
// What was prescribed, with doses: prescriptions written in the app, medicines on the visit, or an "Rx" line.
function rxOf(r) {
  const meds = []
  const add = (i) => { if (!meds.some((m) => m.name === i.name)) meds.push({ name: i.name, dose: i.detail || null, qty: i.qty }) }
  for (const e of r.entries) {
    if (e.type === 'prescription') e.items.forEach(add)
    else if (e.details?.visit) e.items.filter((i) => i.kind === 'product').forEach(add)
  }
  if (meds.length) return meds
  for (const e of r.entries) for (const l of linesOf(e)) {
    const m = l.match(/^rx\s*[:.\-]?\s*(.+)/i)
    if (m && /[a-z]{3}/i.test(m[1])) return [{ name: m[1], dose: null }]
  }
  return []
}
const vaccinesOf = (r) => [...new Set(r.entries.filter((e) => e.type === 'vaccination').map((e) => e.title).filter(Boolean))]
const servicesOf = (r) => [...new Set(r.entries.filter((e) => e.details?.booked || e.details?.visit).flatMap((e) => e.items.filter((i) => i.kind !== 'product' && !/VACCIN/i.test(i.name)).map((i) => (i.detail ? `${i.name} · ${i.detail}` : i.name))))]

export function Snapshot({ r, prevWeight, hideServices }) {
  const w = weightOf(r)
  const finding = findingOf(r)
  const rx = rxOf(r)
  const vacc = vaccinesOf(r)
  const svc = servicesOf(r)
  const delta = w != null && prevWeight != null ? Math.round((w - prevWeight) * 100) / 100 : null
  return (
    <span className="snap">
      {w != null && <span className="snap-weight" title={delta != null ? `${delta > 0 ? '+' : ''}${delta} kg since the visit before` : 'Weight at this visit'}>{w} kg{delta ? <span className={delta > 0 ? 'snap-up' : 'snap-down'}> {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}</span> : null}</span>}
      {finding && <span className="snap-line"><span className="snap-k">Finding</span><span className="snap-v">{finding}</span></span>}
      {rx.length > 0 && <span className="snap-line"><span className="snap-k">Rx</span><span className="snap-v">{rx.map((m, i) => <span key={i} className="snap-rx">{m.name}{m.dose && <em> · {m.dose}</em>}{m.qty > 1 ? ` × ${m.qty}` : ''}</span>)}</span></span>}
      {vacc.length > 0 && <span className="snap-line"><span className="snap-k">Vaccines</span><span className="snap-v">{vacc.join(', ')}</span></span>}
      {svc.length > 0 && !hideServices && <span className="snap-line"><span className="snap-k">Services</span><span className="snap-v">{svc.slice(0, 4).join(', ')}{svc.length > 4 ? ` +${svc.length - 4}` : ''}</span></span>}
    </span>
  )
}

// Weight at the visit before each record (the next older record with a weight), by record id.
// Visit numbers, oldest = 1, counting only visits that happened (not old bookings with nothing written).
export function visitNumbers(records) {
  const out = {}
  let n = 0
  for (let i = records.length - 1; i >= 0; i--) {
    const r = records[i]
    if (!r.bookingOnly || r.appointmentStatus === 'completed') out[r.id] = ++n
  }
  return out
}

export function previousWeights(records) {
  const out = {}
  let last = null
  for (let i = records.length - 1; i >= 0; i--) { // oldest first
    out[records[i].id] = last
    const w = weightOf(records[i])
    if (w != null) last = w
  }
  return out
}

// Appointment page: the latest few records in one row; View All opens the whole history in a panel.
export function RecentHistory({ pet, data, error, currentDay, currentAppointmentId, onChanged }) {
  const [all, setAll] = useState(false)
  const [openId, setOpenId] = useState(null)
  const records = data?.records || []
  const open = openId != null ? records.find((r) => r.id === openId) || null : null
  const prev = useMemo(() => previousWeights(records), [records])
  const nums = useMemo(() => visitNumbers(records), [records])
  // The latest visits that happened (old bookings with nothing written are under View All).
  const visits = records.filter((r) => nums[r.id])
  const shown = (visits.length ? visits : records).slice(0, 4)
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Medical History</h2><p>{data ? `${visits.length} visit${visits.length === 1 ? '' : 's'}, ${records.length} record${records.length === 1 ? '' : 's'} for ${pet.name}${records.length > shown.length ? ` · the latest ${shown.length}${visits.length ? ' visits' : ''}` : ''}` : '…'}</p></div>
        {records.length > 0 && <button type="button" className="btn btn-sm btn-quiet" onClick={() => setAll(true)}><FileHeart aria-hidden /> View All{records.length > shown.length ? ` ${records.length}` : ''}</button>}
      </div>
      {error ? <div className="card-pad"><ErrorNote error={error} /></div> : !data ? <PawLoader small label="Loading the medical history…" /> : !records.length ? (
        <p className="card-pad muted" style={{ margin: 0 }}>No medical records for {pet.name} yet.</p>
      ) : (
        <ul className="rec-list">
          {shown.map((r) => {
            const h = headline(r)
            const current = currentAppointmentId ? r.appointmentId === currentAppointmentId : currentDay && r.day === currentDay
            return (
              <li key={r.id}>
                <button type="button" className={`rec-row ${current ? 'is-current' : ''}`} onClick={() => setOpenId(r.id)}>
                  <span className="rec-row-head">
                    <span className="rec-row-visit">{nums[r.id] ? `Visit ${nums[r.id]}` : 'Booked'}</span>
                    <span className="rec-row-day">{prettyDay(r.day)}</span>
                    {current && <span className="badge">This Visit</span>}
                    <span className="rec-row-badge"><EntryBadge type={h?.details?.booked ? 'services' : h?.type} /></span>
                  </span>
                  <strong className="rec-row-title">{cardTitle(h)}</strong>
                  <Snapshot r={r} prevWeight={prev[r.id]} hideServices={!!h?.details?.booked} />
                  {r.bookingOnly && <span className="cell-sub">Booked services only{r.appointmentStatus === 'unclosed' ? ' · never closed in the old system' : ''}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {open && <RecordPanel r={open} pet={pet} onClose={() => setOpenId(null)} onChanged={onChanged} />}
      {all && (
        <Panel wide title="Medical History" intro={`${pet.name} · ${records.length} records`} onClose={() => setAll(false)}>
          <MedicalHistory pet={pet} data={data} error={error} currentDay={currentDay} currentAppointmentId={currentAppointmentId} onChanged={onChanged} />
        </Panel>
      )}
    </section>
  )
}

function RecordCardButton({ r, current, onOpen }) {
  const h = headline(r)
  const img = images(r)
  return (
    <button type="button" className={`rec-card ${current ? 'is-current' : ''}`} onClick={onOpen}>
      <span className="rec-card-top">
        <span className="badge badge-soft">{prettyDay(r.day)}</span>
        {current && <span className="badge">This Visit</span>}
        <EntryBadge type={h?.details?.booked ? 'services' : h?.type} />
      </span>
      <strong className="rec-card-title">{cardTitle(h)}</strong>
      <span className="cell-sub">{r.entries.length} {r.entries.length === 1 ? 'entry' : 'entries'}{img ? ` · ${img} image${img > 1 ? 's' : ''}` : ''}{r.bookingOnly ? ' · booked services only' : ''}</span>
    </button>
  )
}

export function MedicalHistory({ pet, data, error, currentDay, currentAppointmentId, onChanged }) {
  const staff = useStaff()
  const toast = useToast()
  const canWrite = WRITERS.includes(staff?.role)
  const [find, setFind] = useState('')
  const [view, setView] = useState('cards')
  const [size, setSize] = useState(6)
  const [page, setPage] = useState(1)
  const [openId, setOpenId] = useState(null)
  const [importing, setImporting] = useState(false)
  const { hash } = useLocation()
  const q = find.trim().toLowerCase()
  const all = data?.records || []
  const open = openId != null ? all.find((r) => r.id === openId) || null : null
  const shown = useMemo(() => (q ? all.filter((r) => q.split(/\s+/).every((w) => words(r).includes(w))) : all), [all, q])
  const prevW = useMemo(() => previousWeights(all), [all])
  const pages = Math.max(1, Math.ceil(shown.length / size))
  const at = Math.min(page, pages)
  const slice = shown.slice((at - 1) * size, at * size)
  useEffect(() => { // opened from the Records List: open that record
    const m = hash.match(/^#record-(\d+)$/)
    if (!m || !data) return
    const r = all.find((x) => String(x.id) === m[1])
    if (r) setOpenId(r.id)
  }, [hash, data]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Medical History</h2><p>{data ? `${all.length} record${all.length === 1 ? '' : 's'} for ${pet.name} · notes, diagnoses, vaccinations and prescriptions` : '…'}</p></div>
        {canWrite && onChanged && (
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setImporting(true)}>
            <FileUp aria-hidden /> Import PDF / ZIP
          </button>
        )}
      </div>
      {error ? <div className="card-pad"><ErrorNote error={error} /></div> : !data ? <PawLoader label="Loading the medical history…" /> : !all.length ? (
        <Empty icon={FileHeart} title="No medical records" text={`No medical records for ${pet.name} yet.`} />
      ) : (
        <>
          <div className="toolbar">
            <div className="search">
              <Search aria-hidden />
              <label className="sr-only" htmlFor={`mh-${pet.id}`}>Search Medical Records</label>
              <input id={`mh-${pet.id}`} type="search" value={find} onChange={(e) => { setFind(e.target.value); setPage(1) }} placeholder="Search medical records" autoComplete="off" />
            </div>
            <div className="tabs" role="group" aria-label="View">
              <button type="button" className="tab" aria-pressed={view === 'cards'} onClick={() => setView('cards')}><LayoutGrid size={14} aria-hidden /> Cards</button>
              <button type="button" className="tab" aria-pressed={view === 'table'} onClick={() => setView('table')}><List size={14} aria-hidden /> Table</button>
            </div>
          </div>
          {!shown.length ? <p className="card-pad muted" style={{ margin: 0 }}>No record matches “{find}”.</p> : view === 'cards' ? (
            <ul className="rec-cards">
              {slice.map((r) => {
                const h = headline(r)
                const img = images(r)
                const current = currentAppointmentId ? r.appointmentId === currentAppointmentId : currentDay && r.day === currentDay
                return (
                  <li key={r.id}>
                    <button type="button" className={`rec-card ${current ? 'is-current' : ''}`} onClick={() => setOpenId(r.id)} id={`record-${r.id}`}>
                      <span className="rec-card-top">
                        <span className="badge badge-soft">{prettyDay(r.day)}</span>
                        {current && <span className="badge">This Visit</span>}
                        <EntryBadge type={h?.details?.booked ? 'services' : h?.type} />
                      </span>
                      <span className="chips">
                        <span className="chip"><FileHeart aria-hidden /> {r.entries.length} {r.entries.length === 1 ? 'Entry' : 'Entries'}</span>
                        {img > 0 && <span className="chip"><Image aria-hidden /> {img}</span>}
                      </span>
                      <strong className="rec-card-title">{cardTitle(h)}</strong>
                      <Snapshot r={r} prevWeight={prevW[r.id]} hideServices={!!h?.details?.booked} />
                      <span className="cell-sub">{r.appointmentNo ? `#${r.appointmentNo}` : 'Record'}{r.bookingOnly ? ` · booked services only${r.appointmentStatus ? ` · ${BOOKING_STATUS[r.appointmentStatus] || r.appointmentStatus}` : ''}` : ''}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <table className="table">
              <thead><tr><th>Date</th><th>Title</th><th className="hide-sm">Kinds</th><th className="num">Entries</th></tr></thead>
              <tbody>
                {slice.map((r) => {
                  const h = headline(r)
                  return (
                    <tr key={r.id} onClick={() => setOpenId(r.id)} className={(currentAppointmentId ? r.appointmentId === currentAppointmentId : currentDay && r.day === currentDay) ? 'is-current-row' : undefined}>
                      <td className="nowrap" data-label="Date">{prettyDay(r.day)}</td>
                      <td><strong>{cardTitle(h)}</strong>{r.bookingOnly && <span className="cell-sub">Booked services only</span>}</td>
                      <td className="hide-sm">{[...new Set(r.entries.map((e) => (e.details?.booked ? 'services' : e.type)))].map((t) => <EntryBadge key={t} type={t} />)}</td>
                      <td className="num" data-label="Entries">{r.entries.length}{images(r) ? ` · ${images(r)} img` : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <Pager page={at} pageSize={size} total={shown.length} onPage={setPage} noun="records"
            right={<label className="inline-row" style={{ gap: 8 }}>Rows per page
              <select className="select" value={size} onChange={(e) => { setSize(Number(e.target.value)); setPage(1) }}>{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
            </label>} />
        </>
      )}
      {open && <RecordPanel r={open} pet={pet} onClose={() => setOpenId(null)} onChanged={onChanged} />}
      {importing && <ImportPetRecords pet={pet} onClose={() => setImporting(false)} onDone={(msg) => { setImporting(false); onChanged?.(); toast(msg) }} />}
    </section>
  )
}

// Appointment page: the pet's whole history, with this visit's record marked.
export function AppointmentHistory({ pet, day }) {
  const { data, error, reload } = useApi(`pets/${pet.id}/records`)
  return <MedicalHistory pet={pet} data={data} error={error} currentDay={day} onChanged={reload} />
}

export function VaccinationsCard({ data }) {
  const [all, setAll] = useState(false)
  const list = data?.vaccinations || []
  return (
    <section className="card">
      <div className="card-head"><div><h2>Vaccinations</h2><p>{data ? `${list.length} on record` : '…'}</p></div></div>
      {data && !list.length ? <p className="card-pad muted" style={{ margin: 0 }}>No vaccinations on record.</p> : (
        <ul className="vacc-list">
          {list.slice(0, all ? list.length : 6).map((v) => (
            <li key={v.id}>
              <span className="vacc-day">{prettyDay(v.day)}</span>
              <span>
                <strong>{v.title || 'Vaccination'}</strong>
                {v.items.length > 0 && <span className="cell-sub">{v.items.map(itemText).join(', ')}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {list.length > 6 && <div className="card-pad" style={{ paddingTop: 0 }}><button type="button" className="text-btn" onClick={() => setAll(!all)}>{all ? 'Show Fewer' : `Show All ${list.length}`}</button></div>}
    </section>
  )
}

// Appointment page: the medical record written for this pet on the appointment's day.
export function VisitRecord({ petId, day, showEmpty }) {
  const { data, error } = useApi(`pets/${petId}/records?day=${day}`)
  if (error) return <ErrorNote error={error} />
  if (!data || (!data.records.length && !showEmpty)) return null
  return (
    <section className="card">
      <div className="card-head"><div><h2>Medical Record</h2><p>{data.records.length ? 'Written for this pet on this day' : 'Nothing written for this pet on this day'}</p></div>
        <Link className="btn btn-quiet" to={`/pets/${petId}`}>Full History</Link></div>
      {data.records.length > 0 && <div className="records">{data.records.map((r) => <RecordCard key={r.id} r={r} />)}</div>}
    </section>
  )
}

// Pet record page: vaccination, diagnosis and notes history in one clean filterable table,
// with soft-delete, a Deleted tab with Undo/Restore, and owner/admin-only Delete Permanently.
export function ClinicalHistoryTable({ pet, data, error, onChanged }) {
  const staff = useStaff()
  const toast = useToast()
  const canWrite = WRITERS.includes(staff?.role)
  const isManager = canManage(staff)
  const [filter, setFilter] = useState('all')
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState(null)
  const pageSize = 10

  const shapeRow = (e, r = null) => {
    const isVax = e.type === 'vaccination'
    const isDx = e.type === 'diagnosis'
    const itemsLine = (e.items || []).map(itemText).filter(Boolean).join(', ')
    const title = isVax ? (itemsLine || e.title || 'Vaccination') : (e.title || (isDx ? 'Diagnosis' : 'Note'))
    return {
      id: e.id,
      recordId: e.recordId || r?.id,
      day: e.day || r?.day,
      type: e.type,
      title,
      detail: isVax ? e.description : [e.description, itemsLine].filter(Boolean).join('\n'),
      by: e.by || (e.auto ? 'Check-out' : null),
      auto: !!e.auto,
      appointmentId: e.appointmentId ?? r?.appointmentId ?? null,
      appointmentNo: e.appointmentNo ?? r?.appointmentNo ?? null,
      deletedAt: e.deletedAt || null,
      deletedBy: e.deletedBy || null,
    }
  }

  const rows = useMemo(() => {
    const out = []
    for (const r of data?.records || []) {
      for (const e of r.entries || []) {
        const isVax = e.type === 'vaccination'
        const isDx = e.type === 'diagnosis'
        const isNote = e.type === 'note' && !e.auto && !e.details?.booked
        if (!isVax && !isDx && !isNote) continue
        out.push(shapeRow(e, r))
      }
    }
    return out.sort((a, b) => String(b.day || '').localeCompare(String(a.day || '')) || b.id - a.id)
  }, [data])

  const deletedRows = useMemo(() => (data?.deletedEntries || []).map((e) => shapeRow(e)), [data])

  const counts = useMemo(() => ({
    all: rows.length,
    vaccination: rows.filter((x) => x.type === 'vaccination').length,
    diagnosis: rows.filter((x) => x.type === 'diagnosis').length,
    note: rows.filter((x) => x.type === 'note').length,
    deleted: deletedRows.length,
  }), [rows, deletedRows])

  const isDeletedTab = filter === 'deleted'
  const filtered = useMemo(() => {
    if (filter === 'deleted') return deletedRows
    if (filter === 'all') return rows
    return rows.filter((x) => x.type === filter)
  }, [rows, deletedRows, filter])
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const at = Math.min(page, pages)
  const slice = filtered.slice((at - 1) * pageSize, at * pageSize)

  async function softDelete(row) {
    setBusyId(row.id)
    try {
      await api(`records/${row.recordId}/entries/${row.id}`, { method: 'DELETE' })
      toast(`${row.title} moved to Deleted`)
      onChanged?.()
    } catch (err) {
      toast(err.message || 'Could not delete entry.')
    } finally {
      setBusyId(null)
    }
  }

  async function restoreEntry(row) {
    setBusyId(row.id)
    try {
      await api(`records/${row.recordId}/entries/${row.id}`, { method: 'POST', body: { action: 'restore' } })
      toast(`${row.title} restored`)
      onChanged?.()
    } catch (err) {
      toast(err.message || 'Could not restore entry.')
    } finally {
      setBusyId(null)
    }
  }

  async function deletePermanently(row) {
    if (!window.confirm(`Permanently delete "${row.title}" (${prettyDay(row.day)})? This cannot be undone.`)) return
    setBusyId(row.id)
    try {
      await api(`records/${row.recordId}/entries/${row.id}?permanent=1`, { method: 'DELETE' })
      toast(`${row.title} permanently deleted`)
      onChanged?.()
    } catch (err) {
      toast(err.message || 'Could not permanently delete entry.')
    } finally {
      setBusyId(null)
    }
  }

  const tabs = [
    ['all', 'All'],
    ['vaccination', 'Vaccinations'],
    ['diagnosis', 'Diagnosis'],
    ['note', 'Notes'],
    ...(deletedRows.length > 0 || isDeletedTab ? [['deleted', 'Deleted']] : []),
  ]

  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2>Vaccination, Diagnosis &amp; Notes History</h2>
          <p>{data ? `${rows.length} ${rows.length === 1 ? 'entry' : 'entries'} for ${pet.name}${deletedRows.length ? ` · ${deletedRows.length} deleted` : ''}` : '…'}</p>
        </div>
      </div>
      {error ? (
        <div className="card-pad"><ErrorNote error={error} /></div>
      ) : !data ? (
        <PawLoader small label="Loading history…" />
      ) : !rows.length && !deletedRows.length ? (
        <p className="card-pad muted" style={{ margin: 0 }}>No vaccinations, diagnoses or notes recorded for {pet.name} yet.</p>
      ) : (
        <>
          <div className="toolbar">
            <div className="tabs" role="group" aria-label="Filter history">
              {tabs.map(([k, label]) => (
                <button key={k} type="button" className="tab" aria-pressed={filter === k} onClick={() => { setFilter(k); setPage(1) }}>
                  {label} <span className="tab-count">{counts[k]}</span>
                </button>
              ))}
            </div>
          </div>
          {!filtered.length ? (
            <p className="card-pad muted" style={{ margin: 0 }}>No entries in this category yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Details</th>
                  <th className="hide-sm">{isDeletedTab ? 'Deleted By' : 'Recorded By'}</th>
                  {canWrite && <th><span className="sr-only">Actions</span></th>}
                </tr>
              </thead>
              <tbody>
                {slice.map((row) => (
                  <tr key={row.id} style={{ cursor: 'default' }}>
                    <td className="nowrap" data-label="Date">
                      <strong>{prettyDay(row.day)}</strong>
                      {row.appointmentNo && (
                        <span className="cell-sub">
                          {row.appointmentId ? <Link to={`/appointments/${row.appointmentId}`}>#{row.appointmentNo}</Link> : `#${row.appointmentNo}`}
                        </span>
                      )}
                    </td>
                    <td className="nowrap" data-label="Type"><EntryBadge type={row.type} /></td>
                    <td data-label="Details">
                      <strong>{row.title}</strong>
                      {row.detail && <span className="cell-sub" style={{ whiteSpace: 'pre-line' }}>{row.detail}</span>}
                    </td>
                    <td className="hide-sm nowrap" data-label={isDeletedTab ? 'Deleted By' : 'Recorded By'}>
                      {isDeletedTab ? (
                        <>
                          <span>{row.deletedBy || '—'}</span>
                          {row.deletedAt && <span className="cell-sub">{formatStamp(row.deletedAt)}</span>}
                        </>
                      ) : (
                        row.by || '—'
                      )}
                    </td>
                    {canWrite && (
                      <td className="row-action nowrap">
                        {isDeletedTab ? (
                          <span className="inline-row" style={{ gap: 6, justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="btn btn-sm btn-quiet"
                              onClick={() => restoreEntry(row)}
                              disabled={busyId === row.id}
                              title="Undo delete and restore entry"
                            >
                              <RotateCcw size={13} aria-hidden /> Undo
                            </button>
                            {isManager && (
                              <button
                                type="button"
                                className="btn btn-sm btn-dark"
                                onClick={() => deletePermanently(row)}
                                disabled={busyId === row.id}
                                title="Delete permanently (owners and admins only)"
                              >
                                <Trash2 size={13} aria-hidden /> Delete Permanently
                              </button>
                            )}
                          </span>
                        ) : !row.auto && row.recordId ? (
                          <button
                            type="button"
                            className="icon-btn"
                            onClick={() => softDelete(row)}
                            disabled={busyId === row.id}
                            aria-label={`Delete ${row.title}`}
                            title="Delete (can be undone)"
                          >
                            <Trash2 />
                          </button>
                        ) : null}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {filtered.length > pageSize && (
            <Pager page={at} pageSize={pageSize} total={filtered.length} onPage={setPage} noun="entries" />
          )}
        </>
      )}
    </section>
  )
}
