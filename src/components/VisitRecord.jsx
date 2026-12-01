// The visit's medical record on the appointment page: what the vet writes (Note, Diagnosis,
// Prescription, Treatment Plan) and what's added by itself at check-out (services and products, vaccines).
// Below it, the pet's whole Medical History.
import { useMemo, useRef, useState } from 'react'
import { ClipboardList, FileHeart, ImagePlus, NotebookPen, Pencil, Pill, Plus, Stethoscope, Syringe, Trash2, X } from 'lucide-react'
import { ErrorNote, Field, Panel, PawLoader } from './ui.jsx'
import { Entry, RecentHistory } from './MedicalRecords.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { useStaff } from '../lib/staff.js'
import { prettyDay } from '../lib/format.js'

const WRITERS = ['vet', 'owner', 'admin']
const KINDS = {
  note: { label: 'Note', icon: NotebookPen, hint: 'General observations' },
  diagnosis: { label: 'Diagnosis', icon: Stethoscope, hint: 'Findings, e.g. PE, Dx and Rx' },
  vaccination: { label: 'Vaccination', icon: Syringe, hint: 'Vaccines given at this visit' },
  prescription: { label: 'Prescription', icon: Pill, hint: 'Medicines to give or take home' },
  treatment_plan: { label: 'Treatment Plan', icon: ClipboardList, hint: 'A plan over days or weeks' },
}
const DEFAULT_VACCINES = ['Anti-Rabies', '5-in-1', '6-in-1', '8-in-1', '4-in-1 (Cat)', 'Kennel Cough', 'Deworming']
const VACCINE_SVC = /vaccin|rabies|arv|kcv|deworm/i
// A new diagnosis starts from the clinic's usual layout; vets fill in each line.
const DIAGNOSIS_TEMPLATE = { diagnosis: 'PE: \nDx: \nRx: \nFF UP: ' }
// Photos on what a vet writes: made at most 1600 px and JPEG before uploading (mobile data).
async function shrinkPhoto(file) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale)
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((ok) => canvas.toBlob((b) => ok(b), 'image/jpeg', 0.82))
    return { blob: blob || file, w: canvas.width, h: canvas.height }
  } catch { return { blob: file, w: null, h: null } }
}
async function uploadPhoto(appointmentId, entryId, file) {
  const { blob, w, h } = await shrinkPhoto(file)
  const res = await fetch(`/api/appointments/${appointmentId}/record/${entryId}/photos`, { method: 'POST', body: blob, credentials: 'same-origin',
    headers: { 'Content-Type': blob.type || 'image/jpeg', ...(w ? { 'X-Width': String(w), 'X-Height': String(h) } : {}) } })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'A photo didn’t upload. Try again.')
}

function PhotoField({ kept, setKept, added, setAdded, hint = 'optional: lab results, X-rays, skin, wounds' }) {
  const input = useRef(null)
  const pick = (fileList) => {
    const files = [...fileList].filter((f) => f.type.startsWith('image/')) // copied now: the list empties when the input is reset
    setAdded((a) => [...a, ...files.map((file) => ({ file, url: URL.createObjectURL(file) }))].slice(0, 20))
  }
  return (
    <div className="stack" style={{ gap: 8 }}>
      <span className="field-label">Photos <span className="cell-sub">({hint})</span></span>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
      {(kept.length > 0 || added.length > 0) && (
        <div className="vr-photos">
          {kept.map((im) => (
            <span key={im.id} className="vr-photo"><img src={`/api/photos/${im.id}`} alt="" loading="lazy" />
              <button type="button" className="icon-btn" onClick={() => setKept((k) => k.filter((x) => x.id !== im.id))} aria-label="Remove Photo" title="Remove Photo"><X /></button></span>
          ))}
          {added.map((p, i) => (
            <span key={p.url} className="vr-photo is-new"><img src={p.url} alt="" />
              <button type="button" className="icon-btn" onClick={() => setAdded((a) => a.filter((_, j) => j !== i))} aria-label="Remove Photo" title="Remove Photo"><X /></button></span>
          ))}
        </div>
      )}
      <button type="button" className="btn btn-quiet" style={{ justifySelf: 'start' }} onClick={() => input.current.click()}><ImagePlus aria-hidden /> Add Photos</button>
      {added.length > 0 && <p className="field-hint" style={{ margin: 0 }}>{added.length} new photo{added.length > 1 ? 's' : ''} will upload when you save.</p>}
    </div>
  )
}

const blankMed = () => ({ name: '', productId: null, dose: '', qty: '1', dispense: true })

function WritePanel({ a, kind, entry, onClose, onDone }) {
  const editing = !!entry
  const K = KINDS[kind]
  const picker = useApi((kind === 'prescription' && !editing) || kind === 'vaccination' ? 'services/picker' : null)
  const products = picker.data?.products || []
  const byName = useMemo(() => Object.fromEntries(products.map((p) => [p.name.toLowerCase(), p])), [products])
  const d = entry?.details || {}
  const [v, setV] = useState({
    title: entry?.title || '', description: entry ? entry.description || '' : DIAGNOSIS_TEMPLATE[kind] || '',
    status: d.status || 'active', priority: d.priority || 'medium', start: d.start || a.day, targetEnd: d.targetEnd || '', objectives: d.objectives || '', protocol: d.protocol || '',
  })
  const [meds, setMeds] = useState([blankMed()])
  const [vaccines, setVaccines] = useState(() => (kind === 'vaccination' && entry?.items?.length ? entry.items.map((i) => i.detail || i.name).filter(Boolean) : []))
  const [customVax, setCustomVax] = useState('')
  const [kept, setKept] = useState(() => entry?.images || [])
  const [added, setAdded] = useState([])
  const [busy, setBusy] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [error, setError] = useState(null)
  const errors = error?.body?.errors || {}
  const set = (patch) => setV((x) => ({ ...x, ...patch }))
  const setMed = (i, patch) => setMeds((m) => m.map((x, k) => (k === i ? { ...x, ...patch } : x)))

  const vaccineOptions = useMemo(() => {
    if (kind !== 'vaccination') return []
    const out = []
    const seen = new Set()
    const push = (name) => {
      const clean = String(name || '').trim()
      if (!clean) return
      const key = clean.toLowerCase()
      if (seen.has(key)) return
      seen.add(key)
      out.push(clean)
    }
    for (const sv of picker.data?.services || []) {
      if (!VACCINE_SVC.test(sv.name || '') && !VACCINE_SVC.test(sv.category || '')) continue
      if (sv.variations?.length) sv.variations.forEach((vr) => push(vr.name))
      else push(sv.name)
    }
    if (!out.length && picker.data) DEFAULT_VACCINES.forEach(push)
    vaccines.forEach(push)
    return out
  }, [kind, picker.data, vaccines])

  const toggleVaccine = (name) => {
    setVaccines((prev) => (prev.some((x) => x.toLowerCase() === name.toLowerCase())
      ? prev.filter((x) => x.toLowerCase() !== name.toLowerCase())
      : [...prev, name]))
  }
  const addCustomVaccine = () => {
    const clean = customVax.trim()
    if (!clean) return
    if (!vaccines.some((x) => x.toLowerCase() === clean.toLowerCase())) setVaccines((prev) => [...prev, clean])
    setCustomVax('')
  }

  async function save() {
    setBusy(true)
    setError(null)
    const details = kind === 'treatment_plan' ? { status: v.status, priority: v.priority, start: v.start, targetEnd: v.targetEnd, objectives: v.objectives, protocol: v.protocol } : undefined
    try {
      let entryId = entry?.id
      if (editing) {
        await api(`appointments/${a.id}/record/${entry.id}`, {
          method: 'PATCH',
          body: {
            title: kind === 'vaccination' ? '' : v.title,
            description: v.description,
            ...(details ? { details } : {}),
            ...(kind === 'vaccination' ? { vaccines } : {}),
          },
        })
      } else {
        entryId = (await api(`appointments/${a.id}/record`, { method: 'POST', body: {
          type: kind, title: v.title, description: v.description, details,
          vaccines: kind === 'vaccination' ? vaccines : undefined,
          medicines: kind === 'prescription' ? meds.filter((m) => m.name.trim()).map((m) => ({ productId: m.productId, name: m.name.trim(), dose: m.dose, qty: m.qty, dispense: m.dispense })) : undefined,
        } })).entryId
      }
      // Photos: the removed ones off, the new ones up (one by one; a failure keeps the panel open to retry).
      for (const im of entry?.images || []) if (!kept.some((k) => k.id === im.id)) await api(`appointments/${a.id}/record/${entryId}/photos?imageId=${im.id}`, { method: 'DELETE' })
      for (let i = 0; i < added.length; i++) {
        try { await uploadPhoto(a.id, entryId, added[i].file) } catch (err) { setAdded(added.slice(i)); throw err } // the saved ones aren't sent twice
      }
      onDone(editing ? `${K.label} updated` : `${K.label} added to ${a.pet.name}'s record`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }
  async function remove() {
    setBusy(true)
    try {
      await api(`appointments/${a.id}/record/${entry.id}`, { method: 'DELETE' })
      onDone(`${K.label} removed`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }
  const given = meds.filter((m) => m.name.trim() && m.dispense && Number(m.qty) > 0)
  return (
    <Panel wide title={`${editing ? 'Edit' : 'Add'} ${K.label}`} intro={`${a.pet.name} · this visit's medical record`} onClose={onClose} busy={busy}
      footer={confirmRemove ? (
        <>
          <span className="field-hint" style={{ marginRight: 'auto' }}>Take this {K.label.toLowerCase()} off the record? It's kept in the activity log.</span>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirmRemove(false)} disabled={busy}>Keep It</button>
          <button type="button" className="btn btn-dark" onClick={remove} disabled={busy}>Remove {K.label}</button>
        </>
      ) : (
        <>
          {editing && <button type="button" className="icon-btn" style={{ marginRight: 'auto' }} onClick={() => setConfirmRemove(true)} aria-label={`Remove ${K.label}`} title={`Remove ${K.label}`}><Trash2 /></button>}
          <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save Changes' : `Add ${K.label}`}</button>
        </>
      )}>
      <ErrorNote error={error && !Object.keys(errors).length ? error : null} />
      <section className="form-section">
        {kind === 'vaccination' ? (
          <div className="stack" style={{ gap: 10 }}>
            <span className="field-label">Vaccines</span>
            {!picker.data ? <PawLoader small label="Loading vaccines…" /> : (
              <div className="chips" role="group" aria-label="Select vaccines">
                {vaccineOptions.map((name) => {
                  const on = vaccines.some((x) => x.toLowerCase() === name.toLowerCase())
                  return (
                    <button key={name} type="button" className="choice" aria-pressed={on} onClick={() => toggleVaccine(name)}>
                      {name}
                    </button>
                  )
                })}
              </div>
            )}
            <div className="inline-row">
              <label className="sr-only" htmlFor="vax-custom">Other vaccine</label>
              <input
                id="vax-custom"
                className="input"
                value={customVax}
                onChange={(e) => setCustomVax(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomVaccine() } }}
                maxLength={100}
                placeholder="Add another vaccine, e.g. Deworming + ARV"
              />
              <button type="button" className="btn btn-quiet" onClick={addCustomVaccine} disabled={!customVax.trim()}>
                <Plus aria-hidden /> Add
              </button>
            </div>
            {errors.vaccines && <span className="field-error">{errors.vaccines}</span>}
          </div>
        ) : (
          <Field label="Title" optional={kind === 'prescription'} error={errors.title}>{(f) => <input {...f} value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={120}
            placeholder={{ note: 'e.g. Post-op check', diagnosis: 'e.g. Skin check: dermatitis', prescription: 'Prescription', treatment_plan: 'e.g. Pulse dosing, itraconazole' }[kind]} autoFocus />}</Field>
        )}
        {kind === 'treatment_plan' && (
          <>
            <div className="form-row">
              <Field label="Status">{(f) => <select {...f} value={v.status} onChange={(e) => set({ status: e.target.value })}>{['active', 'on hold', 'completed', 'cancelled'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>}</Field>
              <Field label="Priority">{(f) => <select {...f} value={v.priority} onChange={(e) => set({ priority: e.target.value })}>{['low', 'medium', 'high'].map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}</select>}</Field>
            </div>
            <div className="form-row">
              <Field label="Start">{(f) => <input {...f} type="date" value={v.start} onChange={(e) => set({ start: e.target.value })} />}</Field>
              <Field label="Target End" optional>{(f) => <input {...f} type="date" value={v.targetEnd} onChange={(e) => set({ targetEnd: e.target.value })} />}</Field>
            </div>
            <Field label="Objectives" optional>{(f) => <textarea {...f} rows={3} value={v.objectives} onChange={(e) => set({ objectives: e.target.value })} />}</Field>
            <Field label="Protocol" optional>{(f) => <textarea {...f} rows={4} value={v.protocol} onChange={(e) => set({ protocol: e.target.value })} />}</Field>
          </>
        )}
        {kind === 'prescription' && !editing && (
          <div className="stack" style={{ gap: 10 }}>
            <span className="field-label">Medicines</span>
            <datalist id="rx-products">{products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
            {meds.map((m, i) => (
              <div key={i} className="rx-row">
                <Field label="Medicine">{(f) => <input {...f} list="rx-products" value={m.name} autoComplete="off" placeholder="Search the medicines list, or type one"
                  onChange={(e) => { const p = byName[e.target.value.toLowerCase()]; setMed(i, { name: e.target.value, productId: p?.id || null }) }} />}</Field>
                <Field label="Dose or Instructions" optional>{(f) => <input {...f} value={m.dose} onChange={(e) => setMed(i, { dose: e.target.value })} maxLength={120} placeholder="e.g. ½ tab twice a day, 7 days" />}</Field>
                <Field label={`Quantity${m.productId && byName[m.name.toLowerCase()]?.unit ? ` (${byName[m.name.toLowerCase()].unit}s)` : ''}`}>{(f) => <input {...f} value={m.qty} onChange={(e) => setMed(i, { qty: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" style={{ width: 80 }} />}</Field>
                <label className="check rx-dispense"><input type="checkbox" checked={m.dispense} onChange={(e) => setMed(i, { dispense: e.target.checked })} /> <span>Given from clinic stock</span></label>
                {meds.length > 1 && <button type="button" className="icon-btn" onClick={() => setMeds(meds.filter((_, k) => k !== i))} aria-label="Remove Medicine"><Trash2 /></button>}
              </div>
            ))}
            {errors.medicines && <span className="field-error">{errors.medicines}</span>}
            <button type="button" className="btn btn-quiet" style={{ justifySelf: 'start' }} onClick={() => setMeds([...meds, blankMed()])}><Plus aria-hidden /> Add Medicine</button>
            {given.length > 0 && <p className="field-hint" style={{ margin: 0 }}>{given.length} medicine{given.length > 1 ? 's' : ''} will also be added to the visit, so they're on the bill and come off stock at check-out.</p>}
          </div>
        )}
        {kind === 'prescription' && editing && entry.items.length > 0 && (
          <p className="field-hint" style={{ margin: 0 }}>Medicines: {entry.items.map((i) => `${i.name}${i.detail ? ` · ${i.detail}` : ''}`).join(', ')}. To change them, remove this prescription and add a new one (and update Services &amp; Products if something wasn't given).</p>
        )}
        <Field label={kind === 'note' || kind === 'diagnosis' ? 'Description' : 'Notes'} optional={kind !== 'note' && kind !== 'diagnosis'} error={errors.description}>
          {(f) => <textarea {...f} rows={kind === 'diagnosis' || kind === 'note' ? 8 : 4} value={v.description} onChange={(e) => set({ description: e.target.value })}
            placeholder={kind === 'vaccination' ? 'e.g. brand, lot number, injection site, or next dose' : undefined} />}
        </Field>
        <PhotoField kept={kept} setKept={setKept} added={added} setAdded={setAdded}
          hint={kind === 'vaccination' ? 'optional: vaccine sticker, booklet, or card' : undefined} />
      </section>
    </Panel>
  )
}

const TABS = [['note', 'Notes'], ['diagnosis', 'Diagnosis'], ['vaccination', 'Vaccination'], ['treatment_plan', 'Treatment Plans'], ['prescription', 'Prescriptions']]
const ICON = { note: NotebookPen, diagnosis: Stethoscope, vaccination: Syringe, treatment_plan: ClipboardList, prescription: Pill }

// The visit's record in a window (like the old system's Medical Record): a tab per kind with its count,
// that kind's entries, and its Add button. Keeps the appointment page short.
function RecordWindow({ a, record, canWrite, open, tab, setTab, onWrite, onClose }) {
  const entries = record?.entries || []
  const counts = {}
  for (const e of entries) counts[e.type] = (counts[e.type] || 0) + 1
  const list = entries.filter((e) => e.type === tab).sort((x, y) => (x.auto ? 1 : 0) - (y.auto ? 1 : 0))
  return (
    <Panel wide title="Medical Record" intro={`${a.pet.name} · ${prettyDay(a.day)} · #${a.no}`} onClose={onClose}>
      <div className="rec-tabs" role="tablist" aria-label="Kind of entry">
        {TABS.map(([k, label]) => {
          const I = ICON[k]
          return (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="rec-tab" onClick={() => setTab(k)}>
              <span className="rec-tab-top"><I aria-hidden /> <strong>{label}</strong> <span className="tab-count">{counts[k] || 0}</span></span>
            </button>
          )
        })}
      </div>
      {canWrite && open && KINDS[tab] && (
        <button type="button" className="btn" style={{ justifySelf: 'start' }} onClick={() => onWrite(tab, null)}><Plus aria-hidden /> Add {KINDS[tab].label}</button>
      )}
      {list.length ? (
        <ul className="entries rec-entries">
          {list.map((e) => (
            <li key={e.id} className="visit-entry">
              <Entry e={e} as="div" />
              {canWrite && !e.auto && <button type="button" className="icon-btn visit-entry-edit" onClick={() => onWrite(e.type, e)} aria-label={`Edit ${e.title || 'entry'}`} title="Edit"><Pencil /></button>}
            </li>
          ))}
        </ul>
      ) : <p className="muted" style={{ margin: 0 }}>No {TABS.find(([k]) => k === tab)[1].toLowerCase()} for this visit yet.</p>}
    </Panel>
  )
}

// On the page: one short card. Counts per kind, quick Add buttons, and Open Record for the full window.
function VisitRecordCard({ a, record, canWrite, open, onWrite, onOpen }) {
  const entries = record?.entries || []
  const counts = {}
  for (const e of entries) counts[e.type] = (counts[e.type] || 0) + 1
  const NAMES = { note: ['Note', 'Notes'], diagnosis: ['Diagnosis', 'Diagnoses'], vaccination: ['Vaccination', 'Vaccinations'], treatment_plan: ['Treatment Plan', 'Treatment Plans'], prescription: ['Prescription', 'Prescriptions'] }
  const summary = TABS.filter(([k]) => counts[k]).map(([k]) => `${counts[k]} ${NAMES[k][counts[k] === 1 ? 0 : 1]}`)
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Medical Record</h2><p>{entries.length ? `This visit · ${summary.join(' · ')}` : open ? 'Nothing written for this visit yet' : 'Written once the pet is checked in'}</p></div>
        {(entries.length > 0 || (canWrite && open)) && <button type="button" className="btn btn-quiet" onClick={() => onOpen()}><FileHeart aria-hidden /> Open Record</button>}
      </div>
      {canWrite && open && (
        <div className="card-pad write-quick">
          {Object.entries(KINDS).map(([k, K]) => (
            <button key={k} type="button" className="chip-btn" onClick={() => onWrite(k, null)}><Plus aria-hidden /> {K.label}</button>
          ))}
        </div>
      )}
    </section>
  )
}

// Appointment page: this visit's record (a short card and a window) and the pet's whole history, as
// three pieces the page places where it likes: { card, history, overlays }.
export function useVisitMedical({ a, onVisitChanged, toast }) {
  const staff = useStaff()
  const { data, error, reload } = useApi(`pets/${a.pet.id}/records`)
  const [writing, setWriting] = useState(null) // {kind, entry, back}
  const [windowTab, setWindowTab] = useState(null) // the record window is open on this tab
  const record = (data?.records || []).find((r) => r.appointmentId === a.id && r.source === 'staff')
  const canWrite = WRITERS.includes(staff?.role)
  const open = !['cancelled', 'no_show', 'accepted', 'pending'].includes(a.status)
  const firstTab = () => (TABS.find(([k]) => (record?.entries || []).some((e) => e.type === k)) || TABS[1])[0]
  // One panel at a time: writing closes the window and comes back to it.
  const write = (kind, entry, back) => { setWindowTab(null); setWriting({ kind, entry, back }) }
  const finish = () => { const back = writing?.back; const kind = writing?.kind; setWriting(null); if (back) setWindowTab(kind) }
  return {
    card: !data && !error ? <section className="card"><PawLoader small label="Loading the medical record…" /></section>
      : <VisitRecordCard a={a} record={record} canWrite={canWrite} open={open} onWrite={(k, e) => write(k, e, false)} onOpen={() => setWindowTab(firstTab())} />,
    history: <RecentHistory pet={a.pet} data={data} error={error} currentDay={a.day} currentAppointmentId={a.id} />,
    overlays: (
      <>
        {windowTab && <RecordWindow a={a} record={record} canWrite={canWrite} open={open} tab={windowTab} setTab={setWindowTab} onWrite={(k, e) => write(k, e, true)} onClose={() => setWindowTab(null)} />}
        {writing && <WritePanel a={a} kind={writing.kind} entry={writing.entry} onClose={finish}
          onDone={(msg) => { finish(); reload(); onVisitChanged(); toast(msg) }} />}
      </>
    ),
  }
}
