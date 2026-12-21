// Appointments: the status steps, how rows are shaped on the way out, and the end-of-day sweep.

import { sizeFor, sizeOptions } from './sizing.js'
import { syncVisit } from './visitRecord.js'
import { clean, manilaToday } from './http.js'
import { localMobile } from './clients.js'

export const STATUSES = ['pending', 'accepted', 'arrived', 'started', 'inpatient', 'dispense', 'completed', 'cancelled', 'no_show']
export const OPEN_VISIT = ['arrived', 'started', 'inpatient', 'dispense'] // tapped in, not yet tapped out
export const BOOKED = ['pending', 'accepted']

// Where each status can go with a button (tap in / tap out use the same steps).
export const NEXT = {
  pending: ['accepted', 'arrived', 'cancelled', 'no_show'],
  accepted: ['arrived', 'cancelled', 'no_show'],
  no_show: ['arrived', 'accepted'],
  arrived: ['started', 'completed', 'cancelled'],
  started: ['inpatient', 'dispense', 'completed'],
  inpatient: ['dispense', 'completed'],
  dispense: ['completed'],
  completed: [],
  cancelled: [],
}
// The timestamp each step sets.
export const STAMP = { arrived: 'checked_in_at', started: 'started_at', inpatient: 'admitted_at', dispense: 'dispense_at', completed: 'checked_out_at', cancelled: 'cancelled_at' }

const MANILA_MS = 8 * 60 * 60 * 1000
export function manilaNow(now = new Date()) { // -> { day: '2026-11-10', time: '14:05' }
  const iso = new Date(now.getTime() + MANILA_MS).toISOString()
  return { day: iso.slice(0, 10), time: iso.slice(11, 16) }
}
export function startsAt(day, time) { // Manila day + HH:MM -> UTC ISO
  return new Date(`${day}T${time}:00+08:00`).toISOString()
}
export function isTime(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''))
}
export function apptNo(r) { // like the old system: #2026A4511
  return `${String(r.day).slice(0, 4)}A${r.id}`
}

// Bookings nobody tapped in for become No Show once their day is over. Runs before lists load,
// so it needs no scheduled job. Imported open rows (legacy_unclosed) are left for the records import.
export async function sweep(env) {
  const today = manilaToday()
  const where = `status IN ('pending', 'accepted') AND day < ? AND legacy_unclosed = 0 AND deleted_at IS NULL`
  const due = await env.DB.prepare(`SELECT COUNT(*) AS n FROM appointments WHERE ${where}`).bind(today).first()
  if (!due?.n) return 0
  const now = new Date().toISOString()
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO appointment_events (appointment_id, at, from_status, to_status, via, actor)
      SELECT id, ?, status, 'no_show', 'auto', 'End of day' FROM appointments WHERE ${where}`).bind(now, today),
    env.DB.prepare(`UPDATE appointments SET status = 'no_show', updated_at = ? WHERE ${where}`).bind(now, today),
  ])
  return due.n
}

// The columns every list needs: the appointment plus its pet and owner.
export const LIST_SELECT = `
  SELECT a.*, p.name AS pet_name, p.species AS pet_species, p.breed AS pet_breed, p.deceased_on AS pet_deceased,
    o.full_name AS owner_name, o.customer_no, o.mobile AS owner_mobile,
    o.social_feature AS owner_social_feature, o.social_feature_at AS owner_social_feature_at,
    (SELECT GROUP_CONCAT(i.name || CASE WHEN i.detail IS NOT NULL AND i.detail <> '' THEN ' · ' || i.detail ELSE '' END, ' | ')
       FROM appointment_items i WHERE i.appointment_id = a.id AND i.deleted_at IS NULL) AS items_text,
    (SELECT GROUP_CONCAT(s.first_name, ', ') FROM appointment_staff x JOIN staff s ON s.id = x.staff_id WHERE x.appointment_id = a.id) AS staff_text,
    (SELECT n.id FROM appointments n WHERE n.rescheduled_from = a.id AND n.deleted_at IS NULL LIMIT 1) AS rescheduled_to
  FROM appointments a
  JOIN pets p ON p.id = a.pet_id
  JOIN owners o ON o.id = a.owner_id`

export function apptOut(r) {
  return {
    id: r.id,
    no: apptNo(r),
    day: r.day,
    time: r.time,
    startsAt: r.starts_at,
    status: r.status,
    kind: r.kind,
    source: r.source,
    emergency: !!r.emergency,
    reason: r.reason,
    checkedInAt: r.checked_in_at,
    startedAt: r.started_at,
    admittedAt: r.admitted_at,
    dispenseAt: r.dispense_at,
    checkedOutAt: r.checked_out_at,
    cancelledAt: r.cancelled_at,
    cancelReason: r.cancel_reason,
    rescheduledFrom: r.rescheduled_from,
    rescheduledTo: r.rescheduled_to ?? null,
    rescheduleReason: r.reschedule_reason,
    bookedBy: r.booked_by_name,
    legacyStatus: r.legacy_status,
    legacyInfo: r.legacy_info,
    legacyUnclosed: !!r.legacy_unclosed,
    weightKg: r.weight_kg ?? null,
    followUpDays: r.follow_up_days ?? null,
    followUpReason: r.follow_up_reason ?? null,
    followUpBy: r.follow_up_by ?? null,
    reviewRequest: r.review_request !== 0,
    itemsConfirmedAt: r.items_confirmed_at ?? null,
    itemsConfirmedBy: r.items_confirmed_by ?? null,
    paymentStatus: r.payment_status || 'not_tracked',
    paidAt: r.paid_at ?? null,
    stockDeductedAt: r.stock_deducted_at ?? null,
    items: r.items_text ? r.items_text.split(' | ') : [],
    staff: r.staff_text ? r.staff_text.split(', ') : [],
    pet: { id: r.pet_id, name: r.pet_name, species: r.pet_species, breed: r.pet_breed, deceasedOn: r.pet_deceased },
    owner: {
      id: r.owner_id,
      name: r.owner_name,
      customerNo: r.customer_no,
      mobile: r.owner_mobile,
      mobileLocal: localMobile(r.owner_mobile),
      socialFeature: r.owner_social_feature || null,
      socialFeatureAt: r.owner_social_feature_at || null,
    },
    createdAt: r.created_at,
  }
}

export async function loadAppointment(env, id) {
  const row = await env.DB.prepare(`${LIST_SELECT} WHERE a.id = ? AND a.deleted_at IS NULL`).bind(id).first()
  return row ? apptOut(row) : null
}

// Changes the status, stamps the time and records the event. -> the updated row, or an error message.
export async function moveTo(env, appt, to, { via = 'button', actor, staffId } = {}) {
  if (!STATUSES.includes(to)) return { error: 'Choose a valid step.' }
  if (appt.status === to) return { error: `This appointment is already ${to.replace('_', ' ')}.` }
  if (!(NEXT[appt.status] || []).includes(to)) return { error: `An appointment that is ${appt.status.replace('_', ' ')} can't go to ${to.replace('_', ' ')}.` }
  const now = new Date().toISOString()
  const sets = ['status = ?', 'updated_at = ?', 'legacy_unclosed = 0']
  const binds = [to, now]
  if (STAMP[to]) { sets.push(`${STAMP[to]} = COALESCE(${STAMP[to]}, ?)`); binds.push(now) }
  if (to === 'accepted' || to === 'no_show') sets.push('checked_in_at = NULL')
  // Checking in a booking from another day: the pet is here now, so the visit moves to today (and the
  // Clinic Board and In Clinic Now show it). The original day stays in the visit's history.
  const today = manilaToday()
  let movedFrom = null
  if (to === 'arrived' && appt.day !== today) {
    const hhmm = new Date(Date.now() + 8 * 3600e3).toISOString().slice(11, 16)
    sets.push('day = ?', 'time = ?', 'starts_at = ?')
    binds.push(today, hhmm, startsAt(today, hhmm))
    movedFrom = appt.time ? `${appt.day} ${appt.time}` : appt.day // read back by Undo Last Step
  }
  await env.DB.batch([
    env.DB.prepare(`UPDATE appointments SET ${sets.join(', ')} WHERE id = ?`).bind(...binds, appt.id),
    env.DB.prepare('INSERT INTO appointment_events (appointment_id, at, from_status, to_status, via, actor) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(appt.id, now, appt.status, to, via, movedFrom ? `${actor || ''} (booked for ${movedFrom}, moved to today)`.trim() : actor || null),
  ])
  if (to === 'completed') await syncVisit(env, appt.id, { id: staffId || null, name: actor || null }) // paid + checked out: stock comes off; the visit record is written
  return { ok: true }
}

// Items sent from the booking panel or the appointment page:
// [{serviceId, variationId}] from the price list, [{productId, detail, qty}] from the medicines list,
// or [{name, detail, kind}] typed in. A medicine typed in is added to the medicines list, so next
// time it's one search away.
export async function itemRows(env, list, { actor } = {}) {
  const out = []
  const customPrice = (it) => {
    if (it?.price === undefined || it?.price === null || it?.price === '') return null
    const n = Number(it.price)
    return Number.isFinite(n) && n >= 0 && n <= 1e8 ? Math.round(n * 100) : null
  }
  for (const it of (Array.isArray(list) ? list : []).slice(0, 30)) {
    const serviceId = Number(it?.serviceId) || null
    const qty = Math.max(1, Math.min(99, Number(it?.qty) || 1))
    const override = customPrice(it)
    if (serviceId) {
      const s = await env.DB.prepare('SELECT id, name, price_cents FROM services WHERE id = ? AND deleted_at IS NULL').bind(serviceId).first()
      if (!s) continue
      const variationId = Number(it.variationId) || null
      const v = variationId ? await env.DB.prepare('SELECT id, name, price_cents FROM service_variations WHERE id = ? AND service_id = ?').bind(variationId, serviceId).first() : null
      out.push({ service_id: s.id, variation_id: v?.id || null, product_id: null, name: s.name, detail: v?.name || null, kind: 'service', qty: 1, price_cents: override != null ? override : (v ? v.price_cents : s.price_cents) })
      continue
    }
    let product = Number(it?.productId) ? await env.DB.prepare('SELECT id, name, price_cents FROM products WHERE id = ? AND deleted_at IS NULL').bind(Number(it.productId)).first() : null
    const name = product?.name || clean(it?.name, 60)
    if (!name) continue
    const kind = product || it.kind === 'product' ? 'product' : 'custom'
    if (kind === 'product' && !product) {
      product = await env.DB.prepare('SELECT id, name, price_cents FROM products WHERE branch_id = 1 AND name = ? COLLATE NOCASE AND deleted_at IS NULL').bind(name).first()
      if (!product) {
        await env.DB.prepare("INSERT OR IGNORE INTO products (name, category, source, created_by) VALUES (?, 'Typed In', 'typed', ?)").bind(name, actor || null).run()
        product = await env.DB.prepare('SELECT id, name, price_cents FROM products WHERE branch_id = 1 AND name = ? COLLATE NOCASE AND deleted_at IS NULL').bind(name).first()
      }
    }
    out.push({ service_id: null, variation_id: null, product_id: product?.id || null, name: product?.name || name, detail: clean(it.detail, 80) || null, kind, qty, price_cents: override != null ? override : (product?.price_cents ?? null) })
  }
  return out
}
export function insertItems(env, appointmentId, rows, actor) {
  return rows.map((r) => env.DB.prepare(`INSERT INTO appointment_items (appointment_id, service_id, variation_id, product_id, name, detail, kind, qty, price_cents, added_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(appointmentId, r.service_id, r.variation_id, r.product_id || null, r.name, r.detail, r.kind, r.qty, r.price_cents, actor))
}

// A visit not paid yet: lines still without a price get one from the lists.
//  - services and medicines added while their price was blank take today's price;
//  - a typed line named exactly like a price-list service (e.g. GROOMING from an old website
//    booking) becomes that service, sized from the pet's weight (lib/sizing.js). One that needs a
//    size and has no weight yet waits until the pet is weighed.
// Paid bills are never changed. Costs one small read when nothing is blank.
export async function fillBlankItems(env, id) {
  const { results: blank } = await env.DB.prepare(`SELECT id, name, service_id, product_id FROM appointment_items
    WHERE appointment_id = ? AND deleted_at IS NULL AND price_cents IS NULL`).bind(id).all()
  if (!blank.length) return
  const writes = [
    env.DB.prepare(`UPDATE appointment_items SET price_cents = (SELECT p.price_cents FROM products p WHERE p.id = appointment_items.product_id)
      WHERE appointment_id = ? AND deleted_at IS NULL AND price_cents IS NULL AND product_id IS NOT NULL`).bind(id),
    env.DB.prepare(`UPDATE appointment_items SET price_cents = COALESCE((SELECT v.price_cents FROM service_variations v WHERE v.id = appointment_items.variation_id),
        (SELECT s.price_cents FROM services s WHERE s.id = appointment_items.service_id))
      WHERE appointment_id = ? AND deleted_at IS NULL AND price_cents IS NULL AND service_id IS NOT NULL`).bind(id),
  ]
  const typed = blank.filter((b) => !b.service_id && !b.product_id)
  if (typed.length) {
    const key = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '')
    const [svc, pet] = await env.DB.batch([
      env.DB.prepare(`SELECT s.id, s.name, s.price_cents FROM services s WHERE s.deleted_at IS NULL AND s.active = 1`),
      env.DB.prepare(`SELECT p.species, COALESCE(a.weight_kg, p.weight_kg) AS kg FROM appointments a JOIN pets p ON p.id = a.pet_id WHERE a.id = ?`).bind(id),
    ])
    const { species, kg } = pet.results[0] || {}
    for (const b of typed) {
      const s = svc.results.find((x) => key(x.name) === key(b.name))
      if (!s) continue
      const { results: vars } = await env.DB.prepare('SELECT id, name, price_cents, min_kg AS minKg, max_kg AS maxKg FROM service_variations WHERE service_id = ? AND active = 1 ORDER BY sort, id').bind(s.id).all()
      let v = null
      if (sizeOptions({ name: s.name, variations: vars })) {
        const vid = sizeFor({ name: s.name, variations: vars }, kg, species)
        if (vid === undefined) continue // needs a size: wait for the weight
        v = vars.find((x) => x.id === vid) || null
      }
      writes.push(env.DB.prepare(`UPDATE appointment_items SET service_id = ?, variation_id = ?, name = ?, detail = ?, kind = 'service', price_cents = ?
        WHERE id = ? AND price_cents IS NULL`).bind(s.id, v?.id || null, s.name, v?.name || null, v ? v.price_cents : s.price_cents, b.id))
    }
  }
  await env.DB.batch(writes)
}

// Undo Last Step, one step further back each time: undos cancel the step they undid, so the next
// undo goes to the step before it (Started -> Arrived -> Accepted), never redoes the undone one.
// events: oldest first, as {from, to, via, actor}. -> the step to undo, or null.
export function undoTarget(events, status) {
  const done = []
  for (const e of events) {
    const top = done[done.length - 1]
    // An undo cancels the step it reverses. Before this fix, an "undo" could redo a step instead;
    // those count as ordinary moves.
    if (/\(undo\)$/.test(e.actor || '') && top && e.from === top.to && e.to === top.from) done.pop()
    else done.push(e)
  }
  const last = done[done.length - 1]
  if (!last || !last.from || last.to !== status || ['booking', 'auto', 'import'].includes(last.via)) return null
  return last
}
