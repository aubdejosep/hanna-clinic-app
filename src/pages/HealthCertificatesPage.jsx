// Certificates ▸ Health Certificate: create, edit, search, and export Veterinary Health Certificates as PDF.
// Uses a 5-step right-side slide-over wizard (1. Owner → 2. Pet → 3. Vaccine → 4. Travel → 5. Vet + Signature).
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, FileDown, Pencil, Plus, RotateCcw, Search, Send, Trash2, Undo2 } from 'lucide-react'
import { ErrorNote, Field, PageHead, Panel, PawLoader, useToast } from '../components/ui.jsx'
import { api } from '../lib/api.js'
import { useApi, useDebounced } from '../lib/useApi.js'
import { useLogo } from '../lib/logo.js'
import { prettyDay, SEX_LABEL, SPECIES_LABEL } from '../lib/format.js'
import { exportHealthCertificatePdf } from '../lib/healthCertificatePdf.js'

const today = () => new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10)
const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

const STEPS = [
  { id: 1, label: '1. Owner', subtitle: 'Owner Details' },
  { id: 2, label: '2. Pet', subtitle: 'Pet Details' },
  { id: 3, label: '3. Vaccine', subtitle: 'Vaccination & Preventive Care' },
  { id: 4, label: '4. Travel', subtitle: 'Travel Details' },
  { id: 5, label: '5. Vet', subtitle: 'Veterinarian Details' },
]

function blankForm() {
  const t = today()
  return {
    ownerId: null,
    ownerName: '',
    ownerContact: '',
    ownerEmail: '',
    ownerAddress: '',
    ownerTin: '',
    ownerPassport: '',
    petId: null,
    petName: '',
    petSpecies: '',
    petBreed: '',
    petColor: '',
    petGender: '',
    petBirthdate: '',
    petMicrochip: '',
    vaccinations: [],
    deworming: [],
    tickFlea: [],
    destination: '',
    modeOfTravel: 'Air',
    carrier: '',
    travelDate: t,
    validUntil: addDays(t, 8),
    vetStaffId: null,
    vetName: '',
    vetLicenseNo: '',
    vetLicenseExpiry: '',
    vetPtrNo: '',
    dateExamined: t,
    signatureData: '',
  }
}

// Drawing canvas for Veterinarian Signature (mouse & touch, adjustable stroke width, Undo, Clear).
function SignaturePad({ value, onChange }) {
  const canvasRef = useRef(null)
  const strokesRef = useRef([])
  const drawingRef = useRef(false)
  const [width, setWidth] = useState(2.4)
  const [strokeCount, setStrokeCount] = useState(0)

  const redraw = (baseImg) => {
    const c = canvasRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    ctx.clearRect(0, 0, c.width, c.height)
    const drawStrokes = () => {
      for (const s of strokesRef.current) {
        if (!s.pts.length) continue
        ctx.beginPath()
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        ctx.strokeStyle = '#111827'
        ctx.lineWidth = s.w
        ctx.moveTo(s.pts[0][0], s.pts[0][1])
        for (let i = 1; i < s.pts.length; i++) ctx.lineTo(s.pts[i][0], s.pts[i][1])
        ctx.stroke()
      }
    }
    if (baseImg) {
      const img = new Image()
      img.onload = () => { ctx.drawImage(img, 0, 0, c.width, c.height); drawStrokes() }
      img.src = baseImg
    } else {
      drawStrokes()
    }
  }

  useEffect(() => {
    if (value && strokesRef.current.length === 0) redraw(value)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const pos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const scaleX = canvasRef.current.width / rect.width
    const scaleY = canvasRef.current.height / rect.height
    return [(e.clientX - rect.left) * scaleX, (e.clientY - rect.top) * scaleY]
  }

  const start = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    drawingRef.current = true
    const p = pos(e)
    strokesRef.current.push({ w: width, pts: [p, [p[0] + 0.1, p[1] + 0.1]] })
    redraw()
  }
  const move = (e) => {
    if (!drawingRef.current) return
    strokesRef.current[strokesRef.current.length - 1].pts.push(pos(e))
    redraw()
  }
  const end = () => {
    if (!drawingRef.current) return
    drawingRef.current = false
    setStrokeCount(strokesRef.current.length)
    onChange(canvasRef.current.toDataURL('image/png'))
  }
  const undo = () => {
    strokesRef.current.pop()
    setStrokeCount(strokesRef.current.length)
    redraw()
    onChange(strokesRef.current.length ? canvasRef.current.toDataURL('image/png') : '')
  }
  const clear = () => {
    strokesRef.current = []
    setStrokeCount(0)
    redraw()
    onChange('')
  }

  return (
    <div className="hc-sig-wrap">
      <span className="cell-sub">Draw signature below (mouse or touch).</span>
      <canvas
        ref={canvasRef}
        width={560}
        height={160}
        className="hc-sig-canvas"
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
      />
      <div className="hc-sig-tools">
        <label className="hc-sig-width">
          <span>{width.toFixed(1)}</span>
          <input type="range" min="1.2" max="4.5" step="0.2" value={width} onChange={(e) => setWidth(Number(e.target.value))} aria-label="Stroke width" />
        </label>
        <div style={{ display: 'flex', gap: 6 }}>
          <button type="button" className="btn btn-quiet btn-sm" onClick={undo} disabled={!strokeCount}><Undo2 size={14} aria-hidden /> Undo</button>
          <button type="button" className="btn btn-quiet btn-sm" onClick={clear} disabled={!strokeCount && !value}><Trash2 size={14} aria-hidden /> Clear</button>
        </div>
      </div>
    </div>
  )
}

function TreatmentSection({ title, buttonLabel, emptyText, namePlaceholder, listId, staffListId, rows, onChange, defaultBy }) {
  const add = () => onChange([...rows, { name: '', dateGiven: today(), administeredBy: defaultBy || '' }])
  const patch = (i, p) => onChange(rows.map((r, idx) => (idx === i ? { ...r, ...p } : r)))
  const remove = (i) => onChange(rows.filter((_, idx) => idx !== i))
  return (
    <div className="hc-vax-sec">
      <div className="hc-vax-head">
        <strong>{title}</strong>
        <button type="button" className="btn btn-quiet btn-sm" onClick={add}><Plus size={14} aria-hidden /> {buttonLabel}</button>
      </div>
      {!rows.length ? (
        <p className="hc-vax-empty">{emptyText}</p>
      ) : (
        <div className="stack" style={{ gap: 8 }}>
          {rows.map((r, i) => (
            <div key={i} className="hc-vax-row">
              <input className="input" list={listId} autoComplete="off" value={r.name} placeholder={namePlaceholder} onChange={(e) => patch(i, { name: e.target.value })} maxLength={120} aria-label={`${title} name`} />
              <input className="input" type="date" value={r.dateGiven} onChange={(e) => patch(i, { dateGiven: e.target.value })} aria-label="Date given" />
              <input className="input" list={staffListId} autoComplete="off" value={r.administeredBy} placeholder="Administered by" onChange={(e) => patch(i, { administeredBy: e.target.value })} maxLength={120} aria-label="Administered by" />
              <button type="button" className="icon-btn" onClick={() => remove(i)} aria-label="Remove"><Trash2 /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function CertificateWizard({ initial, vetDefaults, onClose, onSaved }) {
  const editing = !!initial?.id
  const [step, setStep] = useState(1)
  const [f, setF] = useState(() => (initial ? { ...blankForm(), ...initial } : blankForm()))
  const [ownerQuery, setOwnerQuery] = useState('')
  const [ownerResults, setOwnerResults] = useState([])
  const [ownerPets, setOwnerPets] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const dq = useDebounced(ownerQuery.trim(), 200)
  const staffDir = useApi('staff/directory')
  const picker = useApi('services/picker')
  const allStaff = staffDir.data?.staff || []
  const vets = allStaff.filter((s) => ['vet', 'owner', 'admin'].includes(s.role))
  const serviceOptions = (() => {
    const seen = new Set()
    const out = []
    const push = (name) => {
      const n = String(name || '').trim()
      if (!n) return
      const k = n.toLowerCase()
      if (seen.has(k)) return
      seen.add(k)
      out.push(n)
    }
    for (const s of picker.data?.services || []) {
      push(s.name)
      for (const v of s.variations || []) push(v.name)
    }
    for (const p of picker.data?.products || []) push(p.name)
    return out
  })()

  const set = (patch) => setF((x) => ({ ...x, ...patch }))

  useEffect(() => {
    if (dq.length < 1) { setOwnerResults([]); return undefined }
    let live = true
    api(`owners?q=${encodeURIComponent(dq)}&size=10`).then((d) => { if (live) setOwnerResults(d.owners || []) }).catch(() => {})
    return () => { live = false }
  }, [dq])

  async function pickOwner(o) {
    setOwnerQuery('')
    setOwnerResults([])
    set({
      ownerId: o.id,
      ownerName: o.name || '',
      ownerContact: o.mobileLocal || o.mobile || '',
      ownerEmail: o.email || '',
      ownerAddress: o.address || '',
    })
    try {
      const d = await api(`owners/${o.id}`)
      const full = d.owner || {}
      const pets = (full.pets || []).filter((p) => !p.deceasedOn)
      set({
        ownerId: o.id,
        ownerName: full.name || o.name || '',
        ownerContact: full.mobileLocal || full.mobile || o.mobileLocal || '',
        ownerEmail: full.email || o.email || '',
        ownerAddress: full.address || o.address || '',
      })
      setOwnerPets(pets)
      if (pets.length === 1) pickPetObj(pets[0])
    } catch { /* keep basic info */ }
  }

  async function pickPetObj(p) {
    if (!p) { set({ petId: null }); return }
    set({
      petId: p.id,
      petName: p.name || '',
      petSpecies: SPECIES_LABEL[p.species] || p.species || '',
      petBreed: p.breed || '',
      petColor: p.color || '',
      petGender: SEX_LABEL[p.sex] || p.sex || '',
      petBirthdate: p.dob || '',
      petMicrochip: p.microchip || '',
    })
    try {
      const rec = await api(`pets/${p.id}/records`)
      const vaxes = (rec.vaccinations || []).slice(0, 10).map((v) => ({
        name: (v.items || []).map((i) => i.detail || i.name).filter(Boolean).join(', ') || v.title || 'Vaccination',
        dateGiven: v.day || '',
        administeredBy: v.by || '',
      }))
      if (vaxes.length) set({ vaccinations: vaxes })
    } catch { /* optional */ }
  }

  function pickPet(petId) {
    pickPetObj(ownerPets.find((x) => String(x.id) === String(petId)) || null)
  }

  function pickVet(staffId) {
    if (!staffId) { set({ vetStaffId: null }); return }
    const s = vets.find((x) => String(x.id) === String(staffId))
    const prev = vetDefaults?.[staffId]
    set({
      vetStaffId: Number(staffId),
      vetName: prev?.vetName || s?.name || '',
      vetLicenseNo: prev?.vetLicenseNo || f.vetLicenseNo,
      vetLicenseExpiry: prev?.vetLicenseExpiry || f.vetLicenseExpiry,
      vetPtrNo: prev?.vetPtrNo || f.vetPtrNo,
    })
  }

  function validateStep(s) {
    if (s === 1) {
      if (!f.ownerName.trim()) return 'Enter the owner’s name.'
      if (!f.ownerContact.trim()) return 'Enter the owner’s contact number.'
      if (!f.ownerAddress.trim()) return 'Enter the owner’s address.'
    }
    if (s === 2 && !f.petName.trim()) return 'Enter the pet’s name.'
    if (s === 4) {
      if (!f.destination.trim()) return 'Enter the travel destination.'
      if (!f.travelDate) return 'Choose the travel date.'
      if (!f.validUntil) return 'Choose the valid until date.'
    }
    if (s === 5) {
      if (!f.vetName.trim()) return 'Enter the veterinarian’s name.'
      if (!f.vetLicenseNo.trim()) return 'Enter the veterinarian’s license number.'
      if (!f.dateExamined) return 'Choose the date examined.'
    }
    return null
  }

  function next() {
    const msg = validateStep(step)
    if (msg) { setError(new Error(msg)); return }
    setError(null)
    setStep((s) => Math.min(5, s + 1))
  }

  async function submit() {
    for (const s of [1, 2, 4, 5]) {
      const msg = validateStep(s)
      if (msg) { setStep(s); setError(new Error(msg)); return }
    }
    setBusy(true); setError(null)
    try {
      const res = await api(editing ? `certificates/health/${initial.id}` : 'certificates/health', {
        method: editing ? 'PATCH' : 'POST',
        body: f,
      })
      onSaved(res.certificate, editing)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  const cur = STEPS[step - 1]
  return (
    <Panel
      wide
      dirty
      discardTitle="Discard this health certificate?"
      title={editing ? `Edit Health Certificate (${initial.certNo})` : 'Add Veterinary Health Certificate'}
      intro={cur.subtitle}
      onClose={onClose}
      busy={busy}
      footer={
        <>
          {step > 1
            ? <button type="button" className="btn btn-quiet" onClick={() => { setError(null); setStep((s) => s - 1) }} disabled={busy}><ChevronLeft size={16} aria-hidden /> Back</button>
            : <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>}
          {step < 5
            ? <button type="button" className="btn" onClick={next}>Next <ChevronRight size={16} aria-hidden /></button>
            : <button type="button" className="btn" onClick={submit} disabled={busy}><Send size={15} aria-hidden /> {busy ? 'Saving…' : editing ? 'Save Certificate' : 'Submit Certificate'}</button>}
        </>
      }
    >
      <div className="hc-wiz-top">
        <div className="hc-steps" role="tablist" aria-label="Certificate steps">
          {STEPS.map((st) => (
            <button key={st.id} type="button" role="tab" aria-selected={step === st.id}
              className={`hc-step ${step === st.id ? 'is-cur' : ''} ${step > st.id ? 'is-done' : ''}`}
              onClick={() => { setError(null); setStep(st.id) }}>
              {st.label}
            </button>
          ))}
        </div>
        <button type="button" className="text-btn" onClick={() => { setF(blankForm()); setOwnerPets([]); setStep(1); setError(null) }}>
          <RotateCcw size={13} aria-hidden /> Reset
        </button>
      </div>
      <div className="hc-progress" aria-hidden><div style={{ width: `${(step / 5) * 100}%` }} /></div>
      <ErrorNote error={error} />

      {step === 1 && (
        <section className="form-section">
          <Field label="Select Existing Pet Owner" optional>
            {(a) => (
              <div className="hc-picker">
                <input {...a} value={ownerQuery} placeholder="Search pet owner by name or phone…" onChange={(e) => setOwnerQuery(e.target.value)} autoComplete="off" />
                {ownerResults.length > 0 && (
                  <ul className="hc-picker-list card">
                    {ownerResults.map((o) => (
                      <li key={o.id}>
                        <button type="button" onClick={() => pickOwner(o)}>
                          <strong>{o.name}</strong>
                          <span className="cell-sub">{[o.mobileLocal, o.email].filter(Boolean).join(' · ')}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </Field>
          <Field label="Owner Name">{(a) => <input {...a} value={f.ownerName} onChange={(e) => set({ ownerName: e.target.value })} placeholder="Enter owner name" maxLength={100} required />}</Field>
          <Field label="Contact Number">{(a) => <input {...a} value={f.ownerContact} onChange={(e) => set({ ownerContact: e.target.value })} placeholder="09XX XXX XXXX" maxLength={40} required />}</Field>
          <Field label="Email Address" optional>{(a) => <input {...a} type="email" value={f.ownerEmail} onChange={(e) => set({ ownerEmail: e.target.value })} placeholder="owner@email.com" maxLength={100} />}</Field>
          <Field label="Address">{(a) => <textarea {...a} rows={3} value={f.ownerAddress} onChange={(e) => set({ ownerAddress: e.target.value })} placeholder="Enter address" maxLength={250} required />}</Field>
          <div className="form-row">
            <Field label="TIN Number" optional>{(a) => <input {...a} value={f.ownerTin} onChange={(e) => set({ ownerTin: e.target.value })} placeholder="Enter TIN number" maxLength={60} />}</Field>
            <Field label="Passport Number" optional>{(a) => <input {...a} value={f.ownerPassport} onChange={(e) => set({ ownerPassport: e.target.value })} placeholder="Enter passport number" maxLength={60} />}</Field>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="form-section">
          {ownerPets.length > 0 && (
            <Field label="Select Existing Pet" optional>
              {(a) => (
                <select {...a} value={f.petId || ''} onChange={(e) => pickPet(e.target.value)}>
                  <option value="">Select a pet…</option>
                  {ownerPets.map((p) => <option key={p.id} value={p.id}>{p.name} ({SPECIES_LABEL[p.species] || p.species}{p.breed ? ` · ${p.breed}` : ''})</option>)}
                </select>
              )}
            </Field>
          )}
          <Field label="Pet Name">{(a) => <input {...a} value={f.petName} onChange={(e) => set({ petName: e.target.value })} placeholder="Enter pet name" maxLength={100} required />}</Field>
          <div className="form-row">
            <Field label="Species" optional>
              {(a) => (
                <select {...a} value={f.petSpecies} onChange={(e) => set({ petSpecies: e.target.value })}>
                  <option value="">Select species…</option>
                  {['Dog', 'Cat', 'Bird', 'Rabbit', 'Other'].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              )}
            </Field>
            <Field label="Breed" optional>{(a) => <input {...a} value={f.petBreed} onChange={(e) => set({ petBreed: e.target.value })} placeholder="Enter breed" maxLength={80} />}</Field>
          </div>
          <div className="form-row">
            <Field label="Color" optional>{(a) => <input {...a} value={f.petColor} onChange={(e) => set({ petColor: e.target.value })} placeholder="Enter color" maxLength={60} />}</Field>
            <Field label="Gender" optional>
              {(a) => (
                <select {...a} value={f.petGender} onChange={(e) => set({ petGender: e.target.value })}>
                  <option value="">Select gender…</option>
                  {['Male', 'Female', 'Neutered Male', 'Spayed Female'].map((g) => <option key={g} value={g}>{g}</option>)}
                </select>
              )}
            </Field>
          </div>
          <Field label="Birthdate" optional>{(a) => <input {...a} type="date" value={f.petBirthdate} onChange={(e) => set({ petBirthdate: e.target.value })} />}</Field>
          <Field label="Microchip Number" optional>{(a) => <input {...a} value={f.petMicrochip} onChange={(e) => set({ petMicrochip: e.target.value })} placeholder="Enter microchip number" maxLength={60} />}</Field>
        </section>
      )}

      {step === 3 && (
        <section className="form-section">
          <datalist id="hc-services-list">{serviceOptions.map((n) => <option key={n} value={n} />)}</datalist>
          <datalist id="hc-staff-list">{allStaff.map((s) => <option key={s.id} value={s.name} />)}</datalist>
          <TreatmentSection
            title="Vaccination Records"
            buttonLabel="Add Vaccine"
            emptyText='No vaccination records added yet. Click "Add Vaccine" to add one.'
            namePlaceholder="e.g. Anti-Rabies, 5-in-1"
            listId="hc-services-list"
            staffListId="hc-staff-list"
            rows={f.vaccinations}
            onChange={(vaccinations) => set({ vaccinations })}
            defaultBy={f.vetName}
          />
          <TreatmentSection
            title="Deworming"
            buttonLabel="Add Treatment"
            emptyText='No deworming recorded yet. Click "Add Treatment" to add one.'
            namePlaceholder="e.g. Drontal Plus"
            listId="hc-services-list"
            staffListId="hc-staff-list"
            rows={f.deworming}
            onChange={(deworming) => set({ deworming })}
            defaultBy={f.vetName}
          />
          <TreatmentSection
            title="Tick/Flea"
            buttonLabel="Add Treatment"
            emptyText='No tick/flea recorded yet. Click "Add Treatment" to add one.'
            namePlaceholder="e.g. Bravecto, NexGard"
            listId="hc-services-list"
            staffListId="hc-staff-list"
            rows={f.tickFlea}
            onChange={(tickFlea) => set({ tickFlea })}
            defaultBy={f.vetName}
          />
        </section>
      )}

      {step === 4 && (
        <section className="form-section">
          <Field label="Destination">{(a) => <input {...a} value={f.destination} onChange={(e) => set({ destination: e.target.value })} placeholder="e.g. Japan, Cebu, Davao" maxLength={120} required />}</Field>
          <Field label="Mode of Travel">
            {(a) => (
              <select {...a} value={f.modeOfTravel} onChange={(e) => set({ modeOfTravel: e.target.value })}>
                {['Air', 'Land', 'Sea'].map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            )}
          </Field>
          <Field label="Carrier" optional>{(a) => <input {...a} value={f.carrier} onChange={(e) => set({ carrier: e.target.value })} placeholder="e.g. Philippine Airlines" maxLength={120} />}</Field>
          <div className="form-row">
            <Field label="Travel Date">{(a) => <input {...a} type="date" value={f.travelDate} onChange={(e) => set({ travelDate: e.target.value })} required />}</Field>
            <Field label="Valid Until">{(a) => <input {...a} type="date" value={f.validUntil} onChange={(e) => set({ validUntil: e.target.value })} required />}</Field>
          </div>
        </section>
      )}

      {step === 5 && (
        <section className="form-section">
          <Field label="Select Veterinarian (Staff)" optional>
            {(a) => (
              <select {...a} value={f.vetStaffId || ''} onChange={(e) => pickVet(e.target.value)}>
                <option value="">Manual / External Veterinarian</option>
                {vets.map((v) => <option key={v.id} value={v.id}>{v.name}{v.title ? ` (${v.title})` : ''}</option>)}
              </select>
            )}
          </Field>
          <Field label="Veterinarian Name">{(a) => <input {...a} value={f.vetName} onChange={(e) => set({ vetName: e.target.value })} placeholder="Enter veterinarian name" maxLength={120} required />}</Field>
          <Field label="License Number">{(a) => <input {...a} value={f.vetLicenseNo} onChange={(e) => set({ vetLicenseNo: e.target.value })} placeholder="e.g. 0011321" maxLength={60} required />}</Field>
          <div className="form-row">
            <Field label="License Expiry Date" optional>{(a) => <input {...a} type="date" value={f.vetLicenseExpiry} onChange={(e) => set({ vetLicenseExpiry: e.target.value })} />}</Field>
            <Field label="PTR Number" optional>{(a) => <input {...a} value={f.vetPtrNo} onChange={(e) => set({ vetPtrNo: e.target.value })} placeholder="e.g. 5578" maxLength={60} />}</Field>
          </div>
          <Field label="Date Examined">{(a) => <input {...a} type="date" value={f.dateExamined} onChange={(e) => set({ dateExamined: e.target.value })} required />}</Field>
          <div className="stack" style={{ gap: 6 }}>
            <span className="field-label">Veterinarian Signature</span>
            <SignaturePad value={f.signatureData} onChange={(signatureData) => set({ signatureData })} />
          </div>
        </section>
      )}
    </Panel>
  )
}

export default function HealthCertificatesPage() {
  const [query, setQuery] = useState('')
  const q = useDebounced(query.trim(), 250)
  const [stamp, setStamp] = useState(0)
  const [drawer, setDrawer] = useState(null) // null | { mode: 'new' } | { mode: 'edit', cert }
  const [confirmDel, setConfirmDel] = useState(null)
  const toast = useToast()
  const logo = useLogo()
  const { data, error } = useApi(`certificates/health${q || stamp ? `?${new URLSearchParams({ ...(q ? { q } : {}), ...(stamp ? { v: String(stamp) } : {}) })}` : ''}`)

  async function remove(cert) {
    if (confirmDel !== cert.id) {
      setConfirmDel(cert.id)
      setTimeout(() => setConfirmDel((c) => (c === cert.id ? null : c)), 3000)
      return
    }
    try {
      await api(`certificates/health/${cert.id}`, { method: 'DELETE' })
      setConfirmDel(null)
      setStamp(Date.now())
      toast(`Removed ${cert.certNo}`)
    } catch (err) {
      toast(err.message)
    }
  }

  async function downloadPdf(cert) {
    try {
      await exportHealthCertificatePdf(cert, data?.clinic, logo)
    } catch (err) {
      toast(err.message)
    }
  }

  const certs = data?.certificates || []
  return (
    <div className="stack" style={{ gap: 16 }}>
      <PageHead
        crumbs={[{ label: 'Certificates' }, { label: 'Health Certificate' }]}
        title="Health Certificate"
        intro="Issue and export Veterinary Health Certificates for pet travel."
      >
        <button type="button" className="btn" onClick={() => setDrawer({ mode: 'new' })}>
          <Plus aria-hidden /> Add Certificate
        </button>
      </PageHead>

      <section className="card card-pad">
        <div className="search" style={{ maxWidth: 360 }}>
          <Search aria-hidden />
          <input type="search" value={query} placeholder="Search cert no., pet, owner, destination…" onChange={(e) => setQuery(e.target.value)} aria-label="Search health certificates" />
        </div>
      </section>

      <ErrorNote error={error} />
      {!data ? <PawLoader label="Loading health certificates…" /> : (
        <section className="card">
          {certs.length === 0 ? (
            <p className="card-pad muted" style={{ margin: 0 }}>No health certificates yet. Click <strong>Add Certificate</strong> to create one.</p>
          ) : (
            <div className="lg-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Cert No.</th>
                    <th>Pet &amp; Owner</th>
                    <th>Destination</th>
                    <th>Travel Date</th>
                    <th>Valid Until</th>
                    <th>Veterinarian</th>
                    <th className="num">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {certs.map((c) => (
                    <tr key={c.id} style={{ cursor: 'default' }}>
                      <td data-label="Cert No."><strong>{c.certNo}</strong><span className="cell-sub">{prettyDay(c.issueDate)}</span></td>
                      <td data-label="Pet & Owner"><strong>{c.petName}</strong><span className="cell-sub">{c.ownerName}</span></td>
                      <td data-label="Destination">{c.destination}<span className="cell-sub">{c.modeOfTravel}{c.carrier ? ` · ${c.carrier}` : ''}</span></td>
                      <td data-label="Travel Date">{prettyDay(c.travelDate)}</td>
                      <td data-label="Valid Until">{prettyDay(c.validUntil)}</td>
                      <td data-label="Veterinarian">{c.vetName}<span className="cell-sub">Lic. {c.vetLicenseNo}</span></td>
                      <td className="num" data-label="Actions">
                        <span style={{ display: 'inline-flex', gap: 6, justifyContent: 'flex-end' }}>
                          <button type="button" className="btn btn-quiet btn-sm" onClick={() => downloadPdf(c)} title="Export PDF"><FileDown size={15} aria-hidden /> PDF</button>
                          <button type="button" className="icon-btn" onClick={() => setDrawer({ mode: 'edit', cert: c })} aria-label={`Edit ${c.certNo}`} title="Edit"><Pencil /></button>
                          <button type="button" className={`icon-btn lg-del ${confirmDel === c.id ? 'is-confirm' : ''}`} onClick={() => remove(c)} aria-label={confirmDel === c.id ? 'Tap again to remove' : `Remove ${c.certNo}`} title={confirmDel === c.id ? 'Tap again to remove' : 'Remove'}>{confirmDel === c.id ? '?' : <Trash2 />}</button>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {drawer && (
        <CertificateWizard
          initial={drawer.mode === 'edit' ? drawer.cert : null}
          vetDefaults={data?.vetDefaults}
          onClose={() => setDrawer(null)}
          onSaved={(cert, wasEdit) => {
            setDrawer(null)
            setStamp(Date.now())
            toast(wasEdit ? `Updated ${cert.certNo}` : `Issued ${cert.certNo}`)
            if (!wasEdit) downloadPdf(cert)
          }}
        />
      )}
    </div>
  )
}
