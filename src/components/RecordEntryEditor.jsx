// Shared add/edit panel for all 5 medical record entry kinds (Note, Diagnosis, Vaccination,
// Treatment Plan, Prescription). Used by both the visit Medical Record window (VisitRecord.jsx)
// and Medical History records (MedicalRecords.jsx).
import { useMemo, useRef, useState } from 'react'
import { ClipboardList, ImagePlus, NotebookPen, Pill, Plus, Stethoscope, Syringe, Trash2, X } from 'lucide-react'
import { ErrorNote, Field, Panel, PawLoader } from './ui.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { prettyDay } from '../lib/format.js'

export const WRITERS = ['vet', 'owner', 'admin']
export const KINDS = {
  note: { label: 'Note', icon: NotebookPen, hint: 'General observations' },
  diagnosis: { label: 'Diagnosis', icon: Stethoscope, hint: 'Findings, e.g. PE, Dx and Rx' },
  vaccination: { label: 'Vaccination', icon: Syringe, hint: 'Vaccines given at this visit' },
  prescription: { label: 'Prescription', icon: Pill, hint: 'Medicines to give or take home' },
  treatment_plan: { label: 'Treatment Plan', icon: ClipboardList, hint: 'A plan over days or weeks' },
}
const DEFAULT_VACCINES = ['Anti-Rabies', '5-in-1', '6-in-1', '8-in-1', '4-in-1 (Cat)', 'Kennel Cough', 'Deworming']
const VACCINE_SVC = /vaccin|rabies|arv|kcv|deworm/i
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

async function uploadPhoto(url, file) {
  const { blob, w, h } = await shrinkPhoto(file)
  const res = await fetch(url, {
    method: 'POST',
    body: blob,
    credentials: 'same-origin',
    headers: { 'Content-Type': blob.type || 'image/jpeg', ...(w ? { 'X-Width': String(w), 'X-Height': String(h) } : {}) },
  })
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'A photo didn’t upload. Try again.')
}

function PhotoField({ kept, setKept, added, setAdded, hint = 'optional: lab results, X-rays, skin, wounds' }) {
  const input = useRef(null)
  const pick = (fileList) => {
    const files = [...fileList].filter((f) => f.type.startsWith('image/'))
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

function initialMeds(kind, entry) {
  if (kind !== 'prescription' || !entry?.items?.length) return [blankMed()]
  return entry.items.map((i) => ({
    name: i.name || '',
    productId: i.productId || null,
    dose: i.detail || '',
    qty: i.qty != null ? String(i.qty) : '1',
    dispense: i.notes !== 'Not given from the clinic',
  }))
}

export default function WritePanel({ petName, day, appointmentId, recordId, kind, entry, previousVaccinations, onClose, onDone }) {
  const editing = !!entry
  const K = KINDS[kind] || KINDS.note
  const picker = useApi(kind === 'prescription' || kind === 'vaccination' ? 'services/picker' : null)
  const products = picker.data?.products || []
  const byName = useMemo(() => Object.fromEntries(products.map((p) => [p.name.toLowerCase(), p])), [products])
  const d = entry?.details || {}
  const [entryDay, setEntryDay] = useState(entry?.day || '')
  const [v, setV] = useState({
    title: entry?.title || '',
    description: entry ? entry.description || '' : DIAGNOSIS_TEMPLATE[kind] || '',
    status: d.status || 'active',
    priority: d.priority || 'medium',
    start: d.start || '',
    targetEnd: d.targetEnd || '',
    objectives: d.objectives || '',
    protocol: d.protocol || '',
  })
  const [meds, setMeds] = useState(() => initialMeds(kind, entry))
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

  const baseApi = appointmentId ? `appointments/${appointmentId}/record` : `records/${recordId}/entries`
  const entryApi = (id) => `${baseApi}/${id}`
  const photoApi = (id) => `/api/${baseApi}/${id}/photos`

  async function save() {
    setBusy(true)
    setError(null)
    const details = kind === 'treatment_plan' ? { status: v.status, priority: v.priority, start: v.start, targetEnd: v.targetEnd, objectives: v.objectives, protocol: v.protocol } : undefined
    const shapedMeds = kind === 'prescription' ? meds.filter((m) => m.name.trim()).map((m) => ({ productId: m.productId, name: m.name.trim(), dose: m.dose, qty: m.qty, dispense: m.dispense })) : undefined
    try {
      let entryId = entry?.id
      if (editing) {
        await api(entryApi(entry.id), {
          method: 'PATCH',
          body: {
            day: entryDay,
            title: kind === 'vaccination' ? '' : v.title,
            description: v.description,
            ...(details ? { details } : {}),
            ...(kind === 'vaccination' ? { vaccines } : {}),
            ...(kind === 'prescription' ? { medicines: shapedMeds } : {}),
          },
        })
      } else {
        entryId = (await api(baseApi, {
          method: 'POST',
          body: {
            type: kind,
            day: entryDay,
            title: v.title,
            description: v.description,
            details,
            vaccines: kind === 'vaccination' ? vaccines : undefined,
            medicines: shapedMeds,
          },
        })).entryId
      }
      for (const im of entry?.images || []) if (!kept.some((k) => k.id === im.id)) await api(`${entryApi(entryId)}/photos?imageId=${im.id}`, { method: 'DELETE' })
      for (let i = 0; i < added.length; i++) {
        try { await uploadPhoto(photoApi(entryId), added[i].file) } catch (err) { setAdded(added.slice(i)); throw err }
      }
      onDone(editing ? `${K.label} updated` : `${K.label} added to ${petName ? `${petName}'s` : 'the'} record`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      await api(entryApi(entry.id), { method: 'DELETE' })
      onDone(`${K.label} removed`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  const given = meds.filter((m) => m.name.trim() && m.dispense && Number(m.qty) > 0)
  return (
    <Panel wide title={`${editing ? 'Edit' : 'Add'} ${K.label}`} intro={`${petName || 'Pet'} · medical record`} onClose={onClose} busy={busy}
      footer={confirmRemove ? (
        <>
          <span className="field-hint" style={{ marginRight: 'auto' }}>Take this {K.label.toLowerCase()} off the record? It's kept in the activity log.</span>
          <button type="button" className="btn btn-quiet" onClick={() => setConfirmRemove(false)} disabled={busy}>Keep It</button>
          <button type="button" className="btn btn-dark" onClick={remove} disabled={busy}>Remove {K.label}</button>
        </>
      ) : (
        <>
          {editing && !entry.auto && <button type="button" className="icon-btn" style={{ marginRight: 'auto' }} onClick={() => setConfirmRemove(true)} aria-label={`Remove ${K.label}`} title={`Remove ${K.label}`}><Trash2 /></button>}
          <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : editing ? 'Save Changes' : `Add ${K.label}`}</button>
        </>
      )}>
      <ErrorNote error={error && !Object.keys(errors).length ? error : null} />
      <section className="form-section">
        <Field label="Date" error={errors.day}>
          {(f) => <input {...f} type="date" value={entryDay} onChange={(e) => setEntryDay(e.target.value)} required />}
        </Field>
        {kind === 'vaccination' ? (
          <div className="stack" style={{ gap: 10 }}>
            {Array.isArray(previousVaccinations) && (
              <details className="vax-prev-box" open={previousVaccinations.length > 0}>
                <summary><strong>Previous Vaccinations ({previousVaccinations.length})</strong></summary>
                {previousVaccinations.length ? (
                  <ul className="vax-prev-list">
                    {previousVaccinations.map((pv) => {
                      const names = (pv.items || []).map((i) => i.detail || i.name).filter(Boolean).join(', ')
                      return (
                        <li key={pv.id}>
                          <div className="vax-prev-top">
                            <strong>{names || pv.title || 'Vaccination'}</strong>
                            <span className="badge badge-soft">{prettyDay(pv.day)}</span>
                          </div>
                          {pv.description && <span className="cell-sub">{pv.description}</span>}
                          {pv.by && <span className="cell-sub">By {pv.by}</span>}
                        </li>
                      )
                    })}
                  </ul>
                ) : <p className="field-hint" style={{ margin: '8px 0 0' }}>No previous vaccinations on file for {petName}.</p>}
              </details>
            )}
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
        {kind === 'prescription' && (
          <div className="stack" style={{ gap: 10 }}>
            <span className="field-label">Medicines</span>
            <datalist id="rx-products">{products.map((p) => <option key={p.id} value={p.name} />)}</datalist>
            {meds.map((m, i) => (
              <div key={i} className="rx-row">
                <Field label="Medicine">{(f) => <input {...f} list="rx-products" value={m.name} autoComplete="off" placeholder="Search the medicines list, or type one"
                  onChange={(e) => { const p = byName[e.target.value.toLowerCase()]; setMed(i, { name: e.target.value, productId: p?.id || null }) }} />}</Field>
                <Field label="Dose or Instructions" optional>{(f) => <input {...f} value={m.dose} onChange={(e) => setMed(i, { dose: e.target.value })} maxLength={120} placeholder="e.g. ½ tab twice a day, 7 days" />}</Field>
                <Field label={`Quantity${m.productId && byName[m.name.toLowerCase()]?.unit ? ` (${byName[m.name.toLowerCase()].unit}s)` : ''}`}>{(f) => <input {...f} value={m.qty} onChange={(e) => setMed(i, { qty: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" style={{ width: 80 }} />}</Field>
                {!editing && appointmentId && <label className="check rx-dispense"><input type="checkbox" checked={m.dispense} onChange={(e) => setMed(i, { dispense: e.target.checked })} /> <span>Given from clinic stock</span></label>}
                {meds.length > 1 && <button type="button" className="icon-btn" onClick={() => setMeds(meds.filter((_, k) => k !== i))} aria-label="Remove Medicine"><Trash2 /></button>}
              </div>
            ))}
            {errors.medicines && <span className="field-error">{errors.medicines}</span>}
            <button type="button" className="btn btn-quiet" style={{ justifySelf: 'start' }} onClick={() => setMeds([...meds, blankMed()])}><Plus aria-hidden /> Add Medicine</button>
            {!editing && appointmentId && given.length > 0 && <p className="field-hint" style={{ margin: 0 }}>{given.length} medicine{given.length > 1 ? 's' : ''} will also be added to the visit, so they're on the bill and come off stock at check-out.</p>}
          </div>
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
