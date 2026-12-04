// Panels for registering and editing owners and pets.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus, Trash2, TriangleAlert } from 'lucide-react'
import { api, ApiError } from '../lib/api.js'
import { BREED_NAMES } from '../lib/breeds.js'
import { SOCIAL_FEATURE_OPTIONS } from '../lib/labels.js'
import { ErrorNote, Field, Panel } from './ui.jsx'

const blankPet = () => ({ name: '', species: 'dog', sex: 'unknown', breed: '', birthdate: '', weightKg: '' })

function Seg({ name, value, options, onChange }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, label]) => (
        <label key={v}>
          <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
          <span>{label}</span>
        </label>
      ))}
    </div>
  )
}

function OwnerFields({ value, set, errors }) {
  return (
    <>
      <Field label="Full Name" error={errors.name}>
        {(a) => <input {...a} value={value.name} onChange={(e) => set({ name: e.target.value })} autoComplete="off" maxLength={100} />}
      </Field>
      <div className="form-row">
        <Field label="Mobile" hint="For appointment reminders by SMS. e.g. 0917 123 4567" error={errors.mobile}>
          {(a) => <input {...a} value={value.mobile} onChange={(e) => set({ mobile: e.target.value })} inputMode="tel" autoComplete="off" />}
        </Field>
        <Field label="Email" optional hint="Leave blank if they don't have one." error={errors.email}>
          {(a) => <input {...a} type="email" value={value.email} onChange={(e) => set({ email: e.target.value })} autoComplete="off" />}
        </Field>
      </div>
      <div className="form-row">
        <Field label="Additional Owner" optional hint="Family member who also brings the pets in.">
          {(a) => <input {...a} value={value.additionalOwner} onChange={(e) => set({ additionalOwner: e.target.value })} maxLength={100} />}
        </Field>
        <Field label="Messenger Name or Link" optional>
          {(a) => <input {...a} value={value.messenger} onChange={(e) => set({ messenger: e.target.value })} maxLength={200} />}
        </Field>
      </div>
      <Field label="Address" optional>
        {(a) => <textarea {...a} value={value.address} onChange={(e) => set({ address: e.target.value })} rows={2} maxLength={300} />}
      </Field>
      <div className="field">
        <span>Facebook Feature</span>
        <Seg
          name="socialFeature"
          value={value.socialFeature || ''}
          onChange={(socialFeature) => set({ socialFeature: socialFeature || null })}
          options={SOCIAL_FEATURE_OPTIONS}
        />
        {errors.socialFeature && <span className="field-error">{errors.socialFeature}</span>}
      </div>
      <label className="check">
        <input type="checkbox" checked={value.remindersOptIn} onChange={(e) => set({ remindersOptIn: e.target.checked })} />
        <span>Send appointment reminders to this owner</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={!!value.marketingConsent} onChange={(e) => set({ marketingConsent: e.target.checked })} />
        <span>Send clinic promos and offers (SMS / Email)</span>
      </label>
    </>
  )
}

function PetFields({ value, set, errors = {}, idx = 0, full }) {
  return (
    <>
      <div className="form-row">
        <Field label="Pet's Name" error={errors.name}>
          {(a) => <input {...a} value={value.name} onChange={(e) => set({ name: e.target.value })} maxLength={50} autoComplete="off" />}
        </Field>
        <Field label="Breed" hint="Pick from the list or type it." error={errors.breed}>
          {(a) => <input {...a} value={value.breed} onChange={(e) => set({ breed: e.target.value })} list="breed-names" maxLength={60} autoComplete="off" />}
        </Field>
      </div>
      <div className="form-row">
        <div className="field">
          <span>Species</span>
          <Seg name={`species-${idx}`} value={value.species} onChange={(species) => set({ species })} options={[['dog', 'Dog'], ['cat', 'Cat'], ['other', 'Other']]} />
        </div>
        <div className="field">
          <span>Sex</span>
          <Seg name={`sex-${idx}`} value={value.sex} onChange={(sex) => set({ sex })} options={[['male', 'Male'], ['female', 'Female'], ['unknown', 'Not Sure']]} />
        </div>
      </div>
      <div className="form-row">
        <Field label="Birthdate" optional hint="An estimate is fine." error={errors.birthdate}>
          {(a) => <input {...a} type="date" value={value.birthdate} onChange={(e) => set({ birthdate: e.target.value })} max={new Date().toISOString().slice(0, 10)} />}
        </Field>
        <Field label="Weight (kg)" hint="Doses go by weight." error={errors.weightKg}>
          {(a) => <input {...a} value={value.weightKg ?? ''} onChange={(e) => set({ weightKg: e.target.value })} inputMode="decimal" maxLength={6} placeholder="e.g. 4.5" />}
        </Field>
      </div>
      {full && (
        <>
          <div className="form-row">
            <Field label="Colour and Markings" optional>
              {(a) => <input {...a} value={value.colorMarkings} onChange={(e) => set({ colorMarkings: e.target.value })} maxLength={100} />}
            </Field>
            <Field label="Microchip Number" optional>
              {(a) => <input {...a} value={value.microchip} onChange={(e) => set({ microchip: e.target.value })} inputMode="numeric" maxLength={30} />}
            </Field>
          </div>
          <Field label="Allergies" optional hint="Shown in orange on the pet's page and appointments.">
            {(a) => <textarea {...a} value={value.allergies} onChange={(e) => set({ allergies: e.target.value })} rows={2} maxLength={500} />}
          </Field>
          <Field label="Notes" optional>
            {(a) => <textarea {...a} value={value.notes} onChange={(e) => set({ notes: e.target.value })} rows={3} maxLength={2000} />}
          </Field>
          {'deceasedOn' in value && (
            <Field label="Passed Away On" optional hint="Clear the date if this was marked by mistake." error={errors.deceasedOn}>
              {(a) => <input {...a} type="date" value={value.deceasedOn || ''} onChange={(e) => set({ deceasedOn: e.target.value })} max={new Date().toISOString().slice(0, 10)} />}
            </Field>
          )}
        </>
      )}
    </>
  )
}

const BreedList = () => (
  <datalist id="breed-names">{BREED_NAMES.map((b) => <option key={b} value={b} />)}</datalist>
)

function fieldErrors(err, prefix = '') {
  const out = {}
  if (err instanceof ApiError && err.body.errors) {
    Object.entries(err.body.errors).forEach(([k, v]) => { if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v })
  }
  return out
}

// --- Register a new owner, with one or more pets ---
export function RegisterPanel({ onClose, onDone }) {
  const [owner, setOwner] = useState({ name: '', mobile: '', email: '', additionalOwner: '', messenger: '', address: '', socialFeature: null, remindersOptIn: true, marketingConsent: true })
  const [pets, setPets] = useState([blankPet()])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [dupes, setDupes] = useState(null)

  async function save(confirmDuplicate = false) {
    setBusy(true)
    setError(null)
    try {
      const body = { ...owner, pets: pets.filter((p) => p.name.trim()), confirmDuplicate }
      const { owner: saved } = await api('owners', { method: 'POST', body })
      onDone(saved)
    } catch (err) {
      if (err.body?.code === 'possible_duplicate') setDupes(err.body.matches)
      else setError(err)
    } finally {
      setBusy(false)
    }
  }
  const errors = fieldErrors(error)
  const petErrors = (i) => fieldErrors(error, `pets.${i}.`)

  return (
    <Panel
      title={<>Register Owner</>}
      intro="Owner first, then their pets. You can add more pets later from the owner's page."
      onClose={onClose}
      busy={busy}
      footer={(
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={() => save(false)} disabled={busy}>{busy ? 'Saving…' : 'Register Owner'}</button>
        </>
      )}
    >
      <BreedList />
      {dupes && (
        <div className="alert" role="alert">
          <TriangleAlert aria-hidden />
          <div>
            <strong>This mobile number is already on file.</strong> Open the owner below to add the pet there, or register anyway if it's a different person.
            <ul style={{ margin: '8px 0', paddingLeft: 18 }}>
              {dupes.map((d) => <li key={d.id}><Link to={`/clients/${d.id}`} onClick={onClose}>{d.name}</Link> · {d.customerNo}</li>)}
            </ul>
            <button type="button" className="btn btn-quiet" onClick={() => save(true)} disabled={busy}>Register Anyway</button>
          </div>
        </div>
      )}
      <ErrorNote error={error && !Object.keys(errors).length ? error : null} />
      <section className="form-section">
        <h3 className="label">Owner</h3>
        <OwnerFields value={owner} set={(p) => setOwner((o) => ({ ...o, ...p }))} errors={errors} />
      </section>
      {pets.map((pet, i) => (
        <section className="form-section" key={i}>
          <div className="form-section-head">
            <h3 className="label">Pet {pets.length > 1 ? i + 1 : ''}</h3>
            {pets.length > 1 && (
              <button type="button" className="icon-btn" onClick={() => setPets((ps) => ps.filter((_, j) => j !== i))} aria-label={`Remove pet ${i + 1}`} title="Remove This Pet">
                <Trash2 />
              </button>
            )}
          </div>
          <PetFields idx={i} value={pet} errors={petErrors(i)} set={(p) => setPets((ps) => ps.map((x, j) => (j === i ? { ...x, ...p } : x)))} />
        </section>
      ))}
      {pets.length < 5 && (
        <button type="button" className="btn btn-quiet" onClick={() => setPets((ps) => [...ps, blankPet()])}>
          <Plus aria-hidden /> Add another pet
        </button>
      )}
    </Panel>
  )
}

// --- Edit owner details ---
export function EditOwnerPanel({ owner, onClose, onDone }) {
  const [value, setValue] = useState({
    name: owner.name || '', mobile: owner.mobileLocal || owner.mobileRaw || '', email: owner.email || '',
    additionalOwner: owner.additionalOwner || '', messenger: owner.messenger || '', address: owner.address || '',
    socialFeature: owner.socialFeature || null,
    remindersOptIn: owner.remindersOptIn,
    marketingConsent: owner.marketingConsent,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      const res = await api(`owners/${owner.id}`, { method: 'PATCH', body: value })
      onDone(res.owner)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  const errors = fieldErrors(error)
  return (
    <Panel
      title={<>Edit Owner</>}
      intro={owner.customerNo}
      onClose={onClose}
      busy={busy}
      footer={(
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Changes'}</button>
        </>
      )}
    >
      <ErrorNote error={error && !Object.keys(errors).length ? error : null} />
      <section className="form-section">
        <OwnerFields value={value} set={(p) => setValue((v) => ({ ...v, ...p }))} errors={errors} />
      </section>
    </Panel>
  )
}

// --- Add a pet to an owner, or edit one ---
export function PetPanel({ ownerId, ownerName, pet, onClose, onDone }) {
  const [value, setValue] = useState({
    name: pet?.name || '', species: pet?.species || 'dog', sex: pet?.sex || 'unknown', breed: pet?.breed || '',
    birthdate: pet?.birthdate || '', weightKg: pet?.weightKg ?? '', colorMarkings: pet?.colorMarkings || '', microchip: pet?.microchip || '',
    allergies: pet?.allergies || '', notes: pet?.notes || '',
    ...(pet?.deceasedOn ? { deceasedOn: pet.deceasedOn } : {}),
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      const res = pet
        ? await api(`pets/${pet.id}`, { method: 'PATCH', body: value })
        : await api('pets', { method: 'POST', body: { ...value, ownerId } })
      onDone(res.pet)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  const errors = fieldErrors(error)
  return (
    <Panel
      title={pet ? <>Edit {pet.name}</> : <>Add a Pet</>}
      intro={!pet && ownerName ? `Owner: ${ownerName}` : undefined}
      onClose={onClose}
      busy={busy}
      footer={(
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={save} disabled={busy}>{busy ? 'Saving…' : pet ? 'Save Changes' : 'Add Pet'}</button>
        </>
      )}
    >
      <BreedList />
      <ErrorNote error={error && !Object.keys(errors).length ? error : null} />
      <section className="form-section">
        <PetFields value={value} set={(p) => setValue((v) => ({ ...v, ...p }))} errors={errors} full />
      </section>
    </Panel>
  )
}

// --- Register a pet: find the owner first, then the pet form ---
export function RegisterPetPanel({ onClose, onDone }) {
  const [owner, setOwner] = useState(null)
  const [text, setText] = useState('')
  const [results, setResults] = useState(null)
  const [error, setError] = useState(null)

  async function search(q) {
    setText(q)
    if (q.trim().length < 2) { setResults(null); return }
    try {
      const res = await api(`owners?q=${encodeURIComponent(q.trim())}`)
      setResults(res.owners.slice(0, 8))
      setError(null)
    } catch (err) {
      setError(err)
    }
  }

  if (owner) {
    return <PetPanel ownerId={owner.id} ownerName={owner.name} onClose={onClose} onDone={onDone} />
  }
  return (
    <Panel title="Register Pet" intro="First, find the pet’s owner." onClose={onClose}
      footer={<button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>}>
      <ErrorNote error={error} />
      <section className="form-section">
        <Field label="Owner" hint="Type part of their name, mobile number or customer number.">
          {(a) => <input {...a} value={text} onChange={(e) => search(e.target.value)} autoComplete="off" placeholder="e.g. Santos or 0917 123 4567" />}
        </Field>
        {results && (results.length ? (
          <ul className="pick-list">
            {results.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => setOwner(o)}>
                  <strong>{o.name}</strong>
                  <span className="cell-sub">{o.customerNo}{o.mobileLocal ? ` · ${o.mobileLocal}` : ''}{o.pets.length ? ` · ${o.pets.map((p) => p.name).join(', ')}` : ''}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="field-hint" style={{ margin: 0 }}>No owner matches “{text}”. Register the owner first with <strong>Register Owner</strong>.</p>)}
      </section>
    </Panel>
  )
}
