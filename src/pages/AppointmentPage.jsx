import { useEffect, useRef, useState } from 'react'
import { announceCheckIn } from '../lib/checkin-alert.js'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, Ban, CalendarClock, ChevronDown, Wallet, CalendarDays, CircleX, Clock, History, MessageSquare, Nfc, Pencil, Plus, Siren, Stethoscope, Trash2, TriangleAlert, Undo2, User, UserRound } from 'lucide-react'
import { ErrorNote, Field, PageHead, Panel, PetAvatar, SocialFeatureBadge, useToast, PawLoader } from '../components/ui.jsx'
import { BookPanel, CancelPanel, ReschedulePanel, ServicePicker, StatusBadge } from '../components/AppointmentPanels.jsx'
import { METHOD_LABEL, PaymentPanel, peso, toSend } from '../components/QuickAdd.jsx'
import { appointmentsChanged, useAppointmentsChanged } from '../components/TagCheckIn.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { age, prettyDay, SEX_LABEL, SPECIES_LABEL } from '../lib/format.js'
import { ACTIONS, STATUS, addDays, clockTime, closedOn, longDay, prettyTime, timeSlots } from '../lib/appointments.js'
import { canManage, ROLE_LABEL, useStaff } from '../lib/staff.js'
import { BalanceCallout } from '../components/Balances.jsx'
import { useVisitMedical } from '../components/VisitRecord.jsx'

const PATH = [
  ['accepted', 'Accepted'], ['arrived', 'Arrived'], ['started', 'Started'],
  ['inpatient', 'Inpatient', true], ['dispense', 'Dispense', true], ['completed', 'Completed'],
]
const VIA = { button: '', tag: ' (tag tap)', auto: ' (end of day)', booking: '', import: ' (old system)' }

function Stepper({ a }) {
  const reached = new Set(a.history.map((h) => h.to).concat(a.status))
  if (a.status === 'pending') reached.add('accepted')
  const order = PATH.map(([k]) => k)
  const at = order.indexOf(a.status === 'pending' ? 'accepted' : a.status)
  return (
    <ol className="kiosk-steps appt-steps" style={{ gridTemplateColumns: `repeat(${PATH.length}, 1fr)` }}>
      {PATH.map(([key, label, optional], i) => {
        const done = at > i && (!optional || reached.has(key))
        const skipped = at > i && optional && !reached.has(key)
        const S = STATUS[key]
        return (
          <li key={key} className={`${done ? 'done' : ''} ${at === i ? 'current' : ''} ${skipped ? 'skipped' : ''} ${optional ? 'optional' : ''}`}>
            <span className="kiosk-dot"><S.icon aria-hidden /></span>
            <span className="kiosk-step-label">{label}{optional && <small>If needed</small>}</span>
          </li>
        )
      })}
    </ol>
  )
}

function StatusControl({ a, onChange, setPanel }) {
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const actions = ACTIONS[a.status] || []
  async function go(body, key) {
    setBusy(key)
    setError(null)
    try {
      const res = await api(`appointments/${a.id}/status`, { method: 'POST', body })
      onChange(res.appointment, body.undo ? 'Step undone' : `${a.pet.name}: ${STATUS[body.to].label}`)
      if (!body.undo && ['arrived', 'inpatient'].includes(body.to) && !a.checkedInAt) announceCheckIn(res.appointment)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }
  const closed = ['cancelled', 'no_show'].includes(a.status)
  return (
    <section className="card">
      <div className="card-head"><div><h2>Status Control</h2><p>Appointment progress</p></div>
        <div className="head-actions"><StatusBadge status={a.status} emergency={a.emergency} />
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setPanel('timeline')} title="Every step, who and when"><History aria-hidden /> History</button></div></div>
      <div className="card-pad stack">
        {closed ? (
          <div className="alert" role="note">
            <CircleX aria-hidden />
            <span>{a.status === 'cancelled' ? <>Cancelled{a.cancelReason ? `: ${a.cancelReason}` : ''}.</> : <>No Show: nobody tapped in for this booking on the day.</>}</span>
          </div>
        ) : <Stepper a={a} />}
        <ErrorNote error={error} />
        {(actions.length > 0 || a.canUndo || a.status === 'completed') && (
          <div className="status-actions">
            {actions.map(([to, label, hint], i) => (
              <button key={to} type="button" className={`btn ${i === 0 ? '' : 'btn-quiet'}`} onClick={() => (to === 'completed' && a.paymentStatus !== 'paid' && a.paymentStatus !== 'not_tracked' ? setPanel('pay') : go({ to }, to))} disabled={!!busy} title={hint || undefined}>
                {busy === to ? 'Saving…' : label} {i === 0 && <ArrowRight aria-hidden />}
              </button>
            ))}
            {a.status === 'completed' && <span className="cell-sub">Visit closed{a.checkedOutAt ? ` at ${clockTime(a.checkedOutAt)}` : ''}. To correct anything, add a Staff Note.</span>}
            {a.canUndo && (
              <button type="button" className="text-btn" onClick={() => go({ undo: true }, 'undo')} disabled={!!busy}>
                <Undo2 size={14} aria-hidden /> {busy === 'undo' ? 'Undoing…' : 'Undo Last Step'}
              </button>
            )}
          </div>
        )}
      </div>
    </section>
  )
}

// Weight taken at this visit; also becomes the pet's latest weight.
function WeightToday({ a, onChange }) {
  const [kg, setKg] = useState(a.weightKg ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      const res = await api(`appointments/${a.id}`, { method: 'PATCH', body: { weightKg: kg } })
      onChange(res.appointment, kg === '' ? 'Weight cleared' : `Weight saved: ${kg} kg`)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  const changed = String(kg) !== String(a.weightKg ?? '')
  return (
    <div>
      <label className="field-label" htmlFor="weight-today">Weight Today (kg)</label>
      <div className="inline-row" style={{ marginTop: 6 }}>
        <input id="weight-today" value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d.]/g, ''))} inputMode="decimal" maxLength={6}
          placeholder={a.pet.weightKg ? `Last: ${a.pet.weightKg} kg` : 'e.g. 4.5'} aria-invalid={!!error} />
        <button type="button" className="btn btn-quiet" onClick={save} disabled={busy || !changed}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
      {error && <span className="field-error">{error.message}</span>}
    </div>
  )
}

const FU_PRESETS = [
  [7, '7d'], [14, '14d'], [30, '30d'], [60, '60d'], [90, '90d'], [365, '1 year'],
]

// Needs a Follow-Up: unlimited follow-ups per visit (e.g. separate timelines for Deworming and Vaccine).
// Picking a date + time + notes immediately books the follow-up on the calendar in one step.
function FollowUp({ a, onChange, onBookFollowUp }) {
  const list = a.followUps || []
  const [form, setForm] = useState(null) // null | { id: null | number, days: number, dueDay: string, time: string, reason: string }
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const clinic = useApi(form ? 'clinic' : null).data?.clinic

  const slots = form?.dueDay ? timeSlots(form.dueDay, clinic?.hours, clinic?.closedDates) : []
  const closure = form?.dueDay ? closedOn(form.dueDay, clinic?.closedDates) : null

  useEffect(() => {
    if (!form || !form.dueDay || !slots.length) return
    if (form.time && slots.includes(form.time)) return
    const prefer = form.time || a.time || ''
    const nextTime = (prefer && slots.includes(prefer)) ? prefer : (prefer && slots.find((x) => x >= prefer)) || slots[0]
    if (nextTime && nextTime !== form.time) setForm((f) => (f ? { ...f, time: nextTime } : f))
  }, [form?.dueDay, slots.length]) // eslint-disable-line react-hooks/exhaustive-deps

  const openAdd = () => {
    setError(null)
    setForm({ id: null, days: 14, dueDay: addDays(a.day, 14), time: a.time || '', reason: '' })
  }
  const openEdit = (fu) => {
    setError(null)
    setForm({ id: fu.id, days: fu.days, dueDay: fu.dueDay || addDays(a.day, fu.days), time: fu.booked?.time || a.time || '', reason: fu.reason || '' })
  }
  const pickDays = (n) => setForm((f) => (f ? { ...f, days: n, dueDay: addDays(a.day, n) } : f))
  const pickDate = (val) => {
    if (!val) { setForm((f) => (f ? { ...f, dueDay: '' } : f)); return }
    const d = Math.round((Date.parse(`${val}T00:00:00Z`) - Date.parse(`${a.day}T00:00:00Z`)) / 864e5)
    setForm((f) => (f ? { ...f, dueDay: val, days: d >= 1 && d <= 730 ? d : f.days } : f))
  }

  async function save() {
    if (!form) return
    setBusy(true)
    setError(null)
    try {
      const payload = { dueDay: form.dueDay, days: form.days, time: form.time || undefined, reason: form.reason }
      const res = form.id && form.id !== 'legacy'
        ? await api(`appointments/${a.id}/follow-ups/${form.id}`, { method: 'PATCH', body: payload })
        : await api(`appointments/${a.id}/follow-ups`, { method: 'POST', body: payload })
      onChange(res.appointment, form.id ? 'Follow-up updated' : `Follow-up booked for ${prettyDay(form.dueDay)}${form.time ? `, ${prettyTime(form.time)}` : ''}`)
      setForm(null)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function remove(fu) {
    setBusy(true)
    setError(null)
    try {
      const res = fu.id === 'legacy'
        ? await api(`appointments/${a.id}`, { method: 'PATCH', body: { followUpDays: null, followUpReason: null } })
        : await api(`appointments/${a.id}/follow-ups/${fu.id}`, { method: 'DELETE' })
      onChange(res.appointment, 'Follow-up removed')
      if (form?.id === fu.id) setForm(null)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="stack" style={{ gap: 8, marginTop: 6 }}>
      <div className="inline-row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="label" style={{ margin: 0 }}>Follow-Ups{list.length > 0 ? ` (${list.length})` : ''}</span>
        {!form && list.length > 0 && (
          <button type="button" className="text-btn" onClick={openAdd} disabled={busy}>
            <Plus size={14} aria-hidden /> Add Follow-Up
          </button>
        )}
      </div>

      {list.length > 0 && (
        <ul className="fu-list">
          {list.map((fu, idx) => (
            <li key={fu.id} className="fu-item">
              <div className="fu-item-top">
                <p style={{ margin: 0 }}>
                  {list.length > 1 && <span className="badge badge-soft" style={{ marginRight: 6 }}>#{idx + 1}</span>}
                  <strong>{prettyDay(fu.dueDay)}</strong>
                  {fu.booked?.time && <> · <strong>{prettyTime(fu.booked.time)}</strong></>}{' '}
                  <span className="cell-sub" style={{ display: 'inline' }}>(in {fu.days} day{fu.days === 1 ? '' : 's'})</span>
                </p>
                {fu.reason && <p className="fu-reason">{fu.reason}</p>}
              </div>
              <div className="inline-row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {fu.booked ? (
                  <Link className="chip" to={`/appointments/${fu.booked.id}`}>
                    <CalendarDays aria-hidden /> Booked · #{fu.booked.no}
                  </Link>
                ) : (
                  <button type="button" className="text-btn" onClick={() => onBookFollowUp(fu)} disabled={busy}>
                    <CalendarClock size={14} aria-hidden /> Book on Calendar
                  </button>
                )}
                {fu.id !== 'legacy' && (
                  <button type="button" className="text-btn" onClick={() => openEdit(fu)} disabled={busy}>Edit</button>
                )}
                <button type="button" className="text-btn" onClick={() => remove(fu)} disabled={busy}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {form ? (
        <div className="fu-form stack" style={{ gap: 8 }}>
          <span className="cell-sub" style={{ margin: 0 }}>{form.id ? 'Edit follow-up' : 'New follow-up'} · pick fixed days or choose a date &amp; time</span>
          <div className="fu-presets" role="group" aria-label="Quick follow-up days">
            {FU_PRESETS.map(([d, label]) => (
              <button
                key={d}
                type="button"
                className={`chip-btn ${form.days === d ? 'is-active' : ''}`}
                aria-pressed={form.days === d}
                onClick={() => pickDays(d)}
                disabled={busy}
              >
                +{label}
              </button>
            ))}
          </div>
          <div className="inline-row" style={{ gap: 8, flexWrap: 'wrap' }}>
            <label className="sr-only" htmlFor="fu-date">Follow-up date</label>
            <input
              id="fu-date"
              type="date"
              className="input"
              style={{ width: 'auto' }}
              value={form.dueDay}
              min={addDays(a.day, 1)}
              max={addDays(a.day, 730)}
              onChange={(e) => pickDate(e.target.value)}
              disabled={busy}
            />
            <label className="sr-only" htmlFor="fu-time">Follow-up time</label>
            <select
              id="fu-time"
              className="select"
              style={{ width: 'auto' }}
              value={form.time}
              onChange={(e) => setForm((f) => (f ? { ...f, time: e.target.value } : f))}
              disabled={busy || !slots.length}
            >
              <option value="">{slots.length ? 'Choose time' : 'Clinic closed'}</option>
              {slots.map((t) => <option key={t} value={t}>{prettyTime(t)}</option>)}
            </select>
          </div>
          {form.dueDay && !slots.length && clinic && (
            <span className="field-error">The clinic is closed on {prettyDay(form.dueDay)}{closure?.reason ? ` (${closure.reason})` : ''}. Pick another date.</span>
          )}
          <input
            className="input"
            value={form.reason}
            onChange={(e) => setForm((f) => (f ? { ...f, reason: e.target.value } : f))}
            maxLength={200}
            placeholder="Notes: e.g. Deworming 2nd dose, 5-in-1 Vaccine booster, Wound recheck"
            aria-label="Notes for this follow-up"
            disabled={busy}
          />
          {error && <span className="field-error">{error.message}</span>}
          <div className="inline-row">
            <button type="button" className="btn btn-sm" onClick={save} disabled={busy || !form.dueDay || !form.time}>
              {busy ? 'Booking…' : form.id ? 'Save Changes' : 'Add & Book Follow-Up'}
            </button>
            <button type="button" className="btn btn-sm btn-quiet" onClick={() => { setForm(null); setError(null) }} disabled={busy}>Cancel</button>
          </div>
        </div>
      ) : list.length === 0 ? (
        <button type="button" className="btn btn-quiet" onClick={openAdd}><CalendarClock aria-hidden /> Add Follow-Up</button>
      ) : null}
    </div>
  )
}

function ReviewToggle({ a, onChange }) {
  const [busy, setBusy] = useState(false)
  if (a.source === 'legacy' || ['cancelled', 'no_show'].includes(a.status)) return null
  const on = a.reviewRequest !== false
  async function toggle() {
    setBusy(true)
    try {
      const res = await api(`appointments/${a.id}`, { method: 'PATCH', body: { reviewRequest: !on } })
      onChange(res.appointment, !on ? 'Google Review SMS switched On' : 'Google Review SMS switched Off')
    } finally {
      setBusy(false)
    }
  }
  const sentRecently = a.reviewSentAt && (Date.now() - Date.parse(a.reviewSentAt)) < 180 * 864e5
  const hint = a.pet.deceasedOn
    ? 'Auto-skipped (pet passed away).'
    : a.status === 'inpatient'
      ? 'Auto-skipped while confined.'
      : sentRecently
        ? `Already sent to this owner on ${prettyDay(a.reviewSentAt.slice(0, 10))} (6-month cooldown).`
        : !on
          ? 'Off — no review SMS will be sent for this visit.'
          : 'Sends automatically 2–3 hrs after check-out (9 AM – 8 PM). Switch Off for sensitive visits.'
  return (
    <div className="review-box">
      <div className="review-row">
        <span className="label" style={{ margin: 0 }}>Google Review SMS</span>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="Send Google Review SMS"
          className={`review-switch ${on ? 'is-on' : ''}`}
          disabled={busy || !!a.pet.deceasedOn}
          onClick={toggle}
        >
          <span className="review-knob" />
          <span className="review-state">{on ? 'Yes' : 'No'}</span>
        </button>
      </div>
      <span className="field-hint" style={{ margin: 0 }}>{hint}</span>
    </div>
  )
}

function Actions({ a, onChange, setPanel }) {
  const [busy, setBusy] = useState(false)
  const canSchedule = ['pending', 'accepted', 'no_show'].includes(a.status)
  const canCancel = ['pending', 'accepted', 'no_show', 'arrived'].includes(a.status)
  async function emergency() {
    setBusy(true)
    try {
      const res = await api(`appointments/${a.id}`, { method: 'PATCH', body: { emergency: !a.emergency } })
      onChange(res.appointment, a.emergency ? 'Emergency flag removed' : 'Marked as emergency')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card">
      <div className="card-head"><div><h2>Appointment Actions</h2><p>{!canSchedule && !canCancel ? (a.status === 'completed' ? 'This visit is closed.' : a.status === 'cancelled' ? 'This appointment is cancelled.' : 'The visit has started, so it can’t be moved now.') : 'Emergency, schedule and follow-up'}</p></div></div>
      <div className="card-pad stack" style={{ gap: 10 }}>
        <div className="action-row">
          <button type="button" className={`btn btn-sm ${a.emergency ? 'btn-dark' : 'btn-quiet'}`} onClick={emergency} disabled={busy || a.status === 'cancelled'}>
            <Siren aria-hidden /> {a.emergency ? 'Remove Emergency' : 'Emergency'}
          </button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setPanel('reschedule')} disabled={!canSchedule}><CalendarClock aria-hidden /> Reschedule</button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => setPanel('cancel')} disabled={!canCancel}><CircleX aria-hidden /> Cancel</button>
        </div>
        {!['cancelled', 'no_show', 'pending', 'accepted'].includes(a.status) && <FollowUp a={a} onChange={onChange} onBookFollowUp={(fu) => setPanel({ type: 'followup', followUp: fu })} />}
        <ReviewToggle a={a} onChange={onChange} />
      </div>
    </section>
  )
}

// Staff for this visit, picked from a short list at the top of the page (saved as you tick).
function StaffPicker({ a, onChange }) {
  const { data } = useApi('staff/directory')
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const box = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  const ids = a.staff.map((s) => s.id)
  async function toggle(id) {
    setBusy(true)
    try {
      const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
      const res = await api(`appointments/${a.id}`, { method: 'PATCH', body: { staffIds: next } })
      onChange(res.appointment, 'Staff saved')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="staff-picker" ref={box}>
      <span className="field-label">Staff</span>
      <button type="button" className="staff-picker-btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Stethoscope aria-hidden />
        <span>{a.staff.length ? a.staff.map((s) => s.name).join(', ') : 'Assign staff'}</span>
        <ChevronDown aria-hidden />
      </button>
      {open && (
        <div className="staff-pop card" role="group" aria-label="Staff for this visit">
          {(data?.staff || []).map((s) => (
            <label key={s.id} className="staff-opt">
              <input type="checkbox" checked={ids.includes(s.id)} onChange={() => toggle(s.id)} disabled={busy} />
              <span className="staff-opt-text">
                <strong>{s.name}</strong>
                <span className="cell-sub">{s.title || ROLE_LABEL[s.role] || s.role}</span>
              </span>
            </label>
          ))}
          {!data && <span className="cell-sub">Loading…</span>}
        </div>
      )}
    </div>
  )
}

// Inline date editor inside the appointment header card.
function VisitDate({ a, onChange, onDateChanged }) {
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState(a.day)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    if (!day) return
    if (day === a.day) { setEditing(false); return }
    setBusy(true)
    setError(null)
    try {
      const res = await api(`appointments/${a.id}`, { method: 'PATCH', body: { day } })
      onChange(res.appointment, `Appointment date changed to ${prettyDay(day)}`)
      onDateChanged?.()
      setEditing(false)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  if (editing) {
    return (
      <div className="stack" style={{ gap: 6 }}>
        <div className="inline-row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <label className="sr-only" htmlFor="visit-date">Appointment Date</label>
          <input id="visit-date" type="date" className="input" style={{ width: 'auto' }} value={day} onChange={(e) => setDay(e.target.value)} disabled={busy} autoFocus />
          <button type="button" className="btn btn-sm" onClick={save} disabled={busy || !day}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" className="btn btn-sm btn-quiet" onClick={() => { setEditing(false); setError(null) }} disabled={busy}>Cancel</button>
        </div>
        {error && <span className="field-error">{error.message}</span>}
      </div>
    )
  }
  return (
    <span className="appt-when">
      <CalendarDays aria-hidden />
      <span>{longDay(a.day)}</span>
      {a.status !== 'cancelled' && (
        <button type="button" className="icon-btn" style={{ width: 28, height: 28 }} onClick={() => { setDay(a.day); setError(null); setEditing(true) }} aria-label="Change appointment date" title="Change date">
          <Pencil size={14} />
        </button>
      )}
    </span>
  )
}

// The top of the page: the pet and owner, when, the staff, and today's weight, in one row.
function VisitBar({ a, onChange, onDateChanged }) {
  const p = a.pet
  return (
    <section className="card visit-bar">
      <div className="vb-pet">
        <PetAvatar species={p.species} />
        <div className="vb-text">
          <Link to={`/pets/${p.id}`} className="vb-name">{p.name}</Link>
          <span className="cell-sub">{[SPECIES_LABEL[p.species], p.breed, SEX_LABEL[p.sex], age(p.birthdate)].filter(Boolean).join(' · ')}</span>
          <span className="cell-sub"><User size={12} aria-hidden /> <Link to={`/clients/${a.owner.id}`}>{a.owner.name}</Link>{a.owner.mobileLocal && <> · <a href={`tel:${a.owner.mobile}`}>{a.owner.mobileLocal}</a></>}</span>
          <span className="vb-chips">
            {p.allergies && <span className="badge badge-warn" title={p.allergies}><TriangleAlert aria-hidden /> Allergies: {p.allergies}</span>}
            {p.tag ? <span className="badge badge-soft"><Nfc aria-hidden /> {p.tag}</span> : <Link className="cell-sub" to={`/pets/${p.id}`}>No NFC tag</Link>}
            <SocialFeatureBadge value={a.owner.socialFeature} updatedAt={a.owner.socialFeatureAt} />
          </span>
          {p.notes && <span className="cell-sub vb-notes" title={p.notes}>Pet notes: {p.notes}</span>}
        </div>
      </div>
      <div className="vb-when">
        <VisitDate a={a} onChange={onChange} onDateChanged={onDateChanged} />
        <span className="appt-when"><Clock aria-hidden /> {prettyTime(a.time)}<span className="cell-sub">#{a.no}</span></span>
        <span className="vb-chips">
          {a.kind === 'walk_in' && <span className="chip"><UserRound aria-hidden /> Walk-In</span>}
          {a.from && <span className="chip"><CalendarClock aria-hidden /> Rescheduled</span>}
          {a.source === 'legacy' && <span className="chip">From the Old System</span>}
          {a.bookedBy && <span className="chip">Booked by {a.bookedBy}</span>}
        </span>
        {a.checkedInAt && <span className="cell-sub">In {clockTime(a.checkedInAt)}{a.checkedOutAt ? ` · Out ${clockTime(a.checkedOutAt)}` : ''}</span>}
      </div>
      <div className="vb-side">
        <StaffPicker a={a} onChange={onChange} />
        {!['cancelled', 'no_show'].includes(a.status) && <WeightToday a={a} onChange={onChange} />}
      </div>
    </section>
  )
}

function Notes({ a, onChange }) {
  const me = useStaff()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function add() {
    if (!text.trim()) return
    setBusy(true)
    setError(null)
    try {
      const res = await api(`appointments/${a.id}/notes`, { method: 'POST', body: { body: text } })
      onChange({ ...a, notes: [res.note, ...a.notes] }, 'Note added')
      setText('')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  async function remove(n) {
    await api(`appointments/${a.id}/notes/${n.id}`, { method: 'DELETE' })
    onChange({ ...a, notes: a.notes.filter((x) => x.id !== n.id) }, 'Note removed')
  }
  return (
    <section className="card">
      <div className="card-head"><div><h2>Staff Notes</h2><p>{a.notes.length ? `${a.notes.length} note${a.notes.length === 1 ? '' : 's'} · ` : ''}Only clinic staff see these</p></div></div>
      <div className="card-pad stack" style={{ gap: 10 }}>
        <ErrorNote error={error} />
        <div className="inline-row">
          <label className="sr-only" htmlFor="staff-note">Add a Note</label>
          <input id="staff-note" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} maxLength={2000} placeholder="Add a note, e.g. owner will pick up at 5" />
          <button type="button" className="btn btn-sm btn-quiet" onClick={add} disabled={busy || !text.trim()}><MessageSquare aria-hidden /> {busy ? 'Adding…' : 'Add'}</button>
        </div>
        {a.notes.length > 0 && (
          <ul className="notes">
            {a.notes.map((n) => (
              <li key={n.id}>
                <p>{n.body}</p>
                <span className="cell-sub">{n.author} · {prettyDay(n.at.slice(0, 10))} {clockTime(n.at)}</span>
                {(n.staffId === me?.id || canManage(me)) && (
                  <button type="button" className="icon-btn" onClick={() => remove(n)} aria-label="Remove note" title="Remove Note"><Trash2 /></button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}

function Items({ a, onChange, setPanel }) {
  const [adding, setAdding] = useState(false)
  const [picked, setPicked] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [draftPrice, setDraftPrice] = useState('')
  const [savingId, setSavingId] = useState(null)
  const [priceErr, setPriceErr] = useState(null)
  const [showHistory, setShowHistory] = useState(false)
  const canEditPrice = a.status !== 'cancelled' && a.paymentStatus !== 'paid'
  const itemHistory = a.itemHistory || []

  async function save() {
    setBusy(true)
    setError(null)
    try {
      const res = await api(`appointments/${a.id}/items`, { method: 'POST', body: { items: toSend(picked) } })
      onChange(res.appointment, `${picked.length} added`)
      setAdding(false)
      setPicked([])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  async function savePrice(it) {
    const clean = String(draftPrice).trim()
    if (clean === '' || !Number.isFinite(Number(clean)) || Number(clean) < 0) {
      setPriceErr('Enter a valid price.')
      return
    }
    setSavingId(it.id)
    setPriceErr(null)
    try {
      const res = await api(`appointments/${a.id}/items/${it.id}`, { method: 'PATCH', body: { price: Number(clean) } })
      onChange(res.appointment, `${it.name} price updated to ${peso(Number(clean))}`)
      setEditingId(null)
    } catch (err) {
      setPriceErr(err.message || 'Could not update price.')
    } finally {
      setSavingId(null)
    }
  }
  async function remove(it) {
    const res = await api(`appointments/${a.id}/items/${it.id}`, { method: 'DELETE' })
    onChange(res.appointment, `${it.name} removed`)
  }
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Services &amp; Payment</h2><p>{a.items.length} item{a.items.length === 1 ? '' : 's'} · total {peso(a.due)}</p></div>
        {a.status !== 'cancelled' && <button type="button" className="btn btn-quiet" onClick={() => setAdding(true)}><Plus aria-hidden /> Add Items</button>}
      </div>
      {a.items.length ? (
        <table className="table table-compact">
          <thead><tr><th>Item</th><th className="num">Price</th><th><span className="sr-only">Actions</span></th></tr></thead>
          <tbody>
            {a.items.map((it) => {
              const isEditing = editingId === it.id
              const qty = it.qty || 1
              return (
                <tr key={it.id} style={{ cursor: 'default' }}>
                  <td><strong>{it.name}</strong>
                    <span className="cell-sub">{[it.detail, it.kind === 'product' ? `Product${qty !== 1 ? ` × ${qty}` : ''}` : qty !== 1 ? `× ${qty}` : null].filter(Boolean).join(' · ')}</span></td>
                  <td data-label="Price" className="num">
                    {isEditing ? (
                      <div className="stack" style={{ gap: 4, alignItems: 'flex-end' }}>
                        <div className="inline-row" style={{ gap: 6, justifyContent: 'flex-end', flexWrap: 'nowrap' }}>
                          <span className="cell-sub" style={{ margin: 0 }}>₱</span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="input"
                            style={{ width: 92, textAlign: 'right', padding: '4px 8px' }}
                            value={draftPrice}
                            onChange={(e) => setDraftPrice(e.target.value.replace(/[^\d.]/g, ''))}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') { e.preventDefault(); savePrice(it) }
                              if (e.key === 'Escape') { setEditingId(null); setPriceErr(null) }
                            }}
                            aria-label={`Price for ${it.name}`}
                            disabled={savingId === it.id}
                            autoFocus
                          />
                          <button type="button" className="btn btn-sm" onClick={() => savePrice(it)} disabled={savingId === it.id}>
                            {savingId === it.id ? '…' : 'Save'}
                          </button>
                          <button type="button" className="btn btn-sm btn-quiet" onClick={() => { setEditingId(null); setPriceErr(null) }} disabled={savingId === it.id}>
                            Cancel
                          </button>
                        </div>
                        {qty > 1 && <span className="cell-sub">Unit price (× {qty} = {peso((Number(draftPrice) || 0) * qty)})</span>}
                        {priceErr && <span className="field-error">{priceErr}</span>}
                      </div>
                    ) : (
                      <span className="inline-row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        <span>{it.price != null ? peso(it.price * qty) : '—'}</span>
                        {canEditPrice && (
                          <button
                            type="button"
                            className="icon-btn"
                            style={{ width: 28, height: 28 }}
                            onClick={() => { setEditingId(it.id); setDraftPrice(it.price != null ? String(it.price) : ''); setPriceErr(null) }}
                            aria-label={`Edit price for ${it.name}`}
                            title="Edit price"
                          >
                            <Pencil size={14} />
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="row-action">{a.status !== 'cancelled' && <button type="button" className="icon-btn" onClick={() => remove(it)} aria-label={`Remove ${it.name}`} title="Remove"><Trash2 /></button>}</td>
                </tr>
              )
            })}
          </tbody>
          <tfoot><tr className="no-hover"><td><strong>Total</strong></td><td className="num" data-label="Total"><strong>{peso(a.due)}</strong></td><td /></tr></tfoot>
        </table>
      ) : <p className="card-pad muted" style={{ margin: 0 }}>No services yet. Add what was done during the visit.</p>}
      <PaymentLine a={a} setPanel={setPanel} />
      {itemHistory.length > 0 && (
        <div className="card-pad" style={{ paddingTop: 0 }}>
          <button type="button" className="text-btn entry-log-btn" onClick={() => setShowHistory((s) => !s)} aria-expanded={showHistory}>
            <History size={13} aria-hidden /> Line Item History ({itemHistory.length})
          </button>
          {showHistory && (
            <ul className="entry-changelog" aria-label="Line item edit history">
              {itemHistory.map((h) => {
                const d = h.detail || {}
                const label = [d.name, d.detail].filter(Boolean).join(' · ')
                const stamp = `${prettyDay(new Date(Date.parse(h.at) + 8 * 3600e3).toISOString().slice(0, 10))} ${clockTime(h.at)}`
                return (
                  <li key={h.id}>
                    <strong>{h.by}</strong>{' '}
                    {h.action === 'edit_item_price' ? (
                      <>
                        · changed <strong>{label || 'item'}</strong> price:{' '}
                        <span style={{ color: 'var(--muted)', textDecoration: 'line-through' }}>{d.oldPrice != null ? peso(d.oldPrice) : '—'}</span>{' '}
                        → <strong>{d.newPrice != null ? peso(d.newPrice) : '—'}</strong>
                      </>
                    ) : h.action === 'remove_item' ? (
                      <>· removed <strong>{label || 'item'}</strong>{d.price != null ? ` (${peso(d.price)})` : ''}</>
                    ) : (
                      <>· added <strong>{Array.isArray(d.items) ? d.items.join(', ') : (label || 'items')}</strong></>
                    )}
                    <span className="cell-sub"> · {stamp}</span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
      {adding && (
        <Panel dirty={picked.length > 0} discardTitle="Discard the items you picked?" title="Add Services & Products" intro={`${a.pet.name} · ${prettyDay(a.day)}`} onClose={() => setAdding(false)} busy={busy}
          footer={<><button type="button" className="btn btn-quiet" onClick={() => setAdding(false)} disabled={busy}>Cancel</button>
            <button type="button" className="btn" onClick={save} disabled={busy || !picked.length}>{busy ? 'Adding…' : `Add ${picked.length || ''} Item${picked.length === 1 ? '' : 's'}`}</button></>}>
          <ErrorNote error={error} />
          <ServicePicker items={picked} setItems={setPicked} products appointmentId={a.id} existing={a.items} onWeightSaved={(n) => onChange(n)} />
        </Panel>
      )}
    </section>
  )
}

// Payment, as the footer of Services & Products: paid (how, by whom) or Take Payment; owners can void.
function PaymentLine({ a, setPanel }) {
  const staff = useStaff()
  if (['cancelled', 'no_show', 'accepted', 'pending'].includes(a.status) && !a.payments.length) return null
  const live = a.payments.find((p) => !p.voidedAt)
  const voided = a.payments.filter((p) => p.voidedAt)
  return (
    <div className="pay-line">
      <Wallet aria-hidden />
      <div className="pay-line-text">
        {live ? (
          <>
            <strong>Paid {peso(live.amount)} · {METHOD_LABEL[live.method]}{live.reference ? ` · Ref ${live.reference}` : ''}</strong>
            <span className="cell-sub">{live.by} · {prettyDay(live.at.slice(0, 10))}{live.amount !== live.due ? ` · total was ${peso(live.due)}` : ''}{live.note ? ` · ${live.note}` : ''} · {a.stockDeductedAt ? 'taken off stock' : 'stock comes off at check-out'}</span>
          </>
        ) : a.paymentStatus === 'not_tracked' ? <strong>From before payments were recorded in the app</strong> : <strong>Not paid yet</strong>}
        {voided.length > 0 && <span className="cell-sub">{voided.length} voided: {voided.map((p) => `${peso(p.amount)} by ${p.voidedBy} (${p.voidReason})`).join('; ')}</span>}
      </div>
      {a.paymentStatus === 'unpaid' && <button type="button" className="btn btn-sm" onClick={() => setPanel('pay')}><Wallet aria-hidden /> Take Payment</button>}
      {live && canManage(staff) && <button type="button" className="btn btn-sm btn-quiet" onClick={() => setPanel('void')}><Ban aria-hidden /> Void</button>}
    </div>
  )
}

function VoidPanel({ a, onClose, onDone }) {
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function save() {
    setBusy(true)
    setError(null)
    try {
      const res = await api(`appointments/${a.id}/pay`, { method: 'DELETE', body: { reason } })
      onDone(res.appointment)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }
  return (
    <Panel dirty={!!reason.trim()} title="Void Payment" intro={`${a.pet.name} · ${prettyDay(a.day)}. The visit goes back to unpaid and its stock goes back on the shelf until it's paid again.`} onClose={onClose} busy={busy}
      footer={<><button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Keep It</button>
        <button type="button" className="btn btn-dark" onClick={save} disabled={busy || !reason.trim()}>{busy ? 'Voiding…' : 'Void Payment'}</button></>}>
      <ErrorNote error={error && !error.body?.errors ? error : null} />
      <section className="form-section">
        <Field label="Reason" error={error?.body?.errors?.reason}>{(f) => <input {...f} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="e.g. charged the wrong pet" autoFocus />}</Field>
      </section>
    </Panel>
  )
}

// Every step of the visit, who and when (opened from Status Control's History button).
function TimelinePanel({ a, onClose }) {
  return (
    <Panel title="Visit History" intro={`${a.pet.name} · ${prettyDay(a.day)} · #${a.no}`} onClose={onClose}>
      <section className="form-section">
        {a.source === 'legacy' ? (
          <p style={{ margin: 0 }}>Imported from the old system{a.legacyStatus ? `, where it showed as ${a.legacyStatus}` : ''}.{a.legacyUnclosed ? ' It was never closed there; the medical records import will settle whether the visit happened.' : ''}</p>
        ) : (
          <ul className="timeline">
            {a.history.map((h, i) => (
              <li key={i}>
                <strong>{STATUS[h.to]?.label || h.to}</strong>
                <span className="cell-sub">{prettyDay(h.at.slice(0, 10))} {clockTime(h.at)}{VIA[h.via]}{h.actor && h.via !== 'auto' ? ` · ${h.actor.replace(/ \((tag|undo)\)$/, '')}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        {a.checkedInAt && a.checkedOutAt && (
          <p className="field-hint" style={{ margin: 0 }}>In clinic for {Math.round((Date.parse(a.checkedOutAt) - Date.parse(a.checkedInAt)) / 60000)} minutes.</p>
        )}
      </section>
    </Panel>
  )
}

// The page as a grid of rows; the cards in a row share its height, so there are no holes:
//   1  header (wide)              | Appointment Actions
//   2  Status Control             | Medical Record, Staff Notes, the latest Medical History
//   3  Services & Payment         |   (one stack beside rows 2 and 3; View All opens the whole history)
// The visit timeline and the full history open in panels. On narrow screens it's one column.
function MissedBar({ a }) {
  if (a.source === 'legacy' || ['pending', 'accepted', 'cancelled', 'no_show'].includes(a.status)) return null
  const inCare = ['started', 'inpatient', 'dispense', 'completed'].includes(a.status)
  const atEnd = ['dispense', 'completed'].includes(a.status)
  const items = a.items || []
  const missed = [
    a.weightKg == null && 'Forgot to take weight',
    inCare && (!a.staff || a.staff.length === 0) && 'Forgot to assign staff',
    atEnd && items.length === 0 && 'Forgot to add services',
    atEnd && (a.dispenseAt || a.status === 'dispense') && !items.some((it) => it.kind === 'product') && 'Forgot to dispense',
    a.status === 'completed' && a.paymentStatus === 'unpaid' && 'Forgot to take payment',
  ].filter(Boolean)
  if (!missed.length) return null
  return (
    <div className="appt-missed" role="status">
      <TriangleAlert aria-hidden />
      <div className="appt-missed-body">
        <strong>Missed on This Appointment</strong>
        <div className="appt-missed-tags">
          {missed.map((m) => <span key={m} className="appt-missed-tag">{m}</span>)}
        </div>
      </div>
    </div>
  )
}

function AppointmentBody({ a, changed, reload, toast, setPanel, banners }) {
  const med = useVisitMedical({ a, onVisitChanged: reload, toast })
  return (
    <div className="appt-grid">
      <div className="ag-head stack">
        <VisitBar a={a} onChange={changed} onDateChanged={med.reload} />
        <MissedBar a={a} />
        <BalanceCallout ownerId={a.owner.id} ownerName={a.owner.name} compact />
        {banners.length > 0 && (
          <section className="card banners">
            {banners.map((b) => {
              const inner = <><b.icon aria-hidden /><span>{b.no && <span className="badge badge-soft">#{b.no}</span>} <strong>{b.title}</strong><span className="cell-sub">{b.text}</span></span>{b.link && <ArrowRight aria-hidden />}</>
              return b.link ? <Link key={b.title} to={b.link} className="banner">{inner}</Link>
                : b.onClick ? <button key={b.title} type="button" className="banner banner-action" onClick={b.onClick}>{inner}<ArrowRight aria-hidden /></button>
                : <div key={b.title} className="banner">{inner}</div>
            })}
          </section>
        )}
      </div>
      <div className="ag-actions"><Actions a={a} onChange={changed} setPanel={setPanel} /></div>
      <div className="ag-status"><StatusControl a={a} onChange={changed} setPanel={setPanel} /></div>
      <div className="ag-bill"><Items a={a} onChange={changed} setPanel={setPanel} /></div>
      <div className="ag-side">
        {med.card}
        <Notes a={a} onChange={changed} />
        {med.history}
      </div>
      {med.overlays}
    </div>
  )
}

export default function AppointmentPage() {
  const { id } = useParams()
  const { data, error, setData, reload } = useApi(`appointments/${id}`)
  useAppointmentsChanged(reload)
  const [params, setParams] = useSearchParams()
  const [panel, setPanel] = useState(params.get('pay') ? 'pay' : params.get('followup') ? 'followup' : null)
  const toast = useToast()
  const closePanel = () => { setPanel(null); if (params.get('pay') || params.get('followup')) setParams({}, { replace: true }) }
  const navigate = useNavigate()
  const a = data?.appointment
  const crumbs = [{ label: 'Dashboard', to: '/' }, { label: 'Appointments', to: '/appointments' }, { label: 'Appointment Details' }]
  if (error) return <><PageHead crumbs={crumbs} title="Appointment" /><ErrorNote error={error} /></>
  if (!a) return <><PageHead crumbs={crumbs} title=" " /><PawLoader label="Loading the appointment…" /></>
  const changed = (appointment, message) => {
    setData({ appointment })
    if (message) toast(message)
    appointmentsChanged()
  }
  const banners = [
    a.to && { icon: CalendarDays, title: 'New Appointment', text: `Rescheduled to ${prettyDay(a.to.day)}, ${prettyTime(a.to.time)}`, link: `/appointments/${a.to.id}`, no: a.to.no },
    a.from && { icon: CalendarClock, title: 'View Original Appointment', text: `This appointment was rescheduled${a.rescheduleReason ? `: ${a.rescheduleReason}` : ''}`, link: `/appointments/${a.from.id}`, no: a.from.no },
    a.legacyInfo && { icon: TriangleAlert, title: 'Note from the Old System', text: a.legacyInfo },
    a.status === 'completed' && a.paymentStatus === 'unpaid' && { icon: Wallet, title: 'Take Payment', text: 'Checked out without a payment. Its medicines stay on the stock count until it is paid.', onClick: () => setPanel('pay') },
    a.reason && { icon: MessageSquare, title: a.kind === 'walk_in' ? 'Reason for the Visit' : 'Notes for the Visit', text: a.reason },
  ].filter(Boolean)

  return (
    <>
      <PageHead crumbs={crumbs} title={`${a.pet.name} · ${prettyDay(a.day)}`} />
      <AppointmentBody a={a} changed={changed} reload={reload} toast={toast} setPanel={setPanel} banners={banners} />

      {panel === 'reschedule' && (
        <ReschedulePanel appointment={a} onClose={() => setPanel(null)}
          onDone={(n) => { setPanel(null); appointmentsChanged(); toast(`Rescheduled to ${prettyDay(n.day)}, ${prettyTime(n.time)}`); navigate(`/appointments/${n.id}`) }} />
      )}
      {(panel === 'followup' || panel?.type === 'followup') && (() => {
        const activeFu = panel?.followUp || (a.followUps || []).find((f) => !f.booked) || (a.followUps || [])[0] || null
        return (
          <BookPanel
            pet={{ ...a.pet, owner: a.owner }}
            defaultDay={activeFu?.dueDay || addDays(a.day, a.followUpDays || 7)}
            followUpOf={{
              id: a.id,
              followUpId: activeFu && activeFu.id !== 'legacy' ? activeFu.id : undefined,
              reason: activeFu?.reason || a.followUpReason,
              time: a.time,
              staffIds: a.staff.map((x) => x.id),
            }}
            onClose={closePanel}
            onDone={(n) => { closePanel(); appointmentsChanged(); toast(`Follow-up booked for ${prettyDay(n.day)}, ${prettyTime(n.time)}`); reload() }}
          />
        )
      })()}
      {panel === 'timeline' && <TimelinePanel a={a} onClose={closePanel} />}
      {panel === 'pay' && (
        <PaymentPanel appointmentId={a.id} onClose={closePanel} onDone={(n, msg) => { closePanel(); changed(n, msg) }} />
      )}
      {panel === 'void' && (
        <VoidPanel a={a} onClose={closePanel} onDone={(n) => { closePanel(); changed(n, 'Payment voided') }} />
      )}
      {panel === 'cancel' && (
        <CancelPanel appointment={a} onClose={() => setPanel(null)} onDone={(n) => { setPanel(null); changed(n, 'Appointment cancelled') }} />
      )}
    </>
  )
}
