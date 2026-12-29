// PATCH  /api/appointments/:id/follow-ups/:followUpId {days?, dueDay?, time?, reason?} -> updates one follow-up (and its linked booking if still scheduled)
// DELETE /api/appointments/:id/follow-ups/:followUpId -> soft-deletes one follow-up (and cancels its unstarted booking if any)

import { json, fail, readJson, audit } from '../../../../../lib/http.js'
import { isTime, manilaNow, startsAt } from '../../../../../lib/appointments.js'
import { parseFollowUpInput, syncAppointmentFollowUpSummary } from '../../../../../lib/followUps.js'
import { syncVisitRecord } from '../../../../../lib/visitRecord.js'
import { loadFull } from '../../[id].js'

export async function onRequestPatch({ request, env, params, data }) {
  const id = Number(params.id)
  const fuId = Number(params.followUpId)
  const appt = await env.DB.prepare('SELECT id, pet_id, owner_id, day, status FROM appointments WHERE id = ? AND deleted_at IS NULL').bind(id).first()
  if (!appt) return fail(404, 'This appointment was not found.')
  const existing = await env.DB.prepare('SELECT * FROM appointment_follow_ups WHERE id = ? AND appointment_id = ? AND deleted_at IS NULL').bind(fuId, id).first()
  if (!existing) return fail(404, 'This follow-up was not found.')

  const body = (await readJson(request)) || {}
  const { values, errors } = parseFollowUpInput(appt.day, body)
  const time = body.time ? String(body.time).trim() : ''
  if (time) {
    if (!isTime(time)) errors.time = 'Choose a valid time.'
    if (!errors.dueDay && values.dueDay < manilaNow().day) {
      errors.dueDay = 'Choose today or a future date to book on the calendar.'
    }
    if (!errors.dueDay && values.dueDay) {
      const closed = await env.DB.prepare('SELECT reason FROM closed_dates WHERE branch_id = 1 AND day = ? AND deleted_at IS NULL AND open IS NULL').bind(values.dueDay).first()
      if (closed) errors.dueDay = `The clinic is closed that day${closed.reason ? ` (${closed.reason})` : ''}. Choose another date.`
    }
  }
  if (Object.keys(errors).length) return fail(400, Object.values(errors)[0], { errors })

  const now = new Date().toISOString()
  let bookedApptId = existing.booked_appointment_id || null
  const reasonText = values.reason ? `Follow-up: ${values.reason}` : 'Follow-up'

  if (bookedApptId) {
    const linked = await env.DB.prepare('SELECT id, time, status FROM appointments WHERE id = ? AND deleted_at IS NULL').bind(bookedApptId).first()
    if (linked && ['pending', 'accepted'].includes(linked.status)) {
      const nextTime = time || linked.time
      await env.DB.prepare('UPDATE appointments SET day = ?, time = ?, starts_at = ?, reason = ?, updated_at = ? WHERE id = ?')
        .bind(values.dueDay, nextTime, startsAt(values.dueDay, nextTime), reasonText, now, linked.id).run()
    } else if (!linked || ['cancelled', 'no_show'].includes(linked.status)) {
      bookedApptId = null
    }
  }

  if (!bookedApptId && time) {
    const newAppt = await env.DB.prepare(`
      INSERT INTO appointments
        (pet_id, owner_id, day, time, starts_at, status, kind, source, emergency, reason, booked_by_staff_id, booked_by_name)
      VALUES (?, ?, ?, ?, ?, 'accepted', 'follow_up', 'staff', 0, ?, ?, ?) RETURNING id
    `).bind(appt.pet_id, appt.owner_id, values.dueDay, time, startsAt(values.dueDay, time), reasonText, data.staff.id, data.staff.name).first()
    bookedApptId = newAppt.id
    const { results: staffRows } = await env.DB.prepare('SELECT staff_id FROM appointment_staff WHERE appointment_id = ?').bind(id).all()
    await env.DB.batch([
      env.DB.prepare('INSERT INTO appointment_events (appointment_id, at, from_status, to_status, via, actor) VALUES (?, ?, NULL, ?, ?, ?)')
        .bind(bookedApptId, now, 'accepted', 'booking', data.staff.name),
      ...staffRows.map((s) => env.DB.prepare('INSERT OR IGNORE INTO appointment_staff (appointment_id, staff_id) VALUES (?, ?)').bind(bookedApptId, s.staff_id)),
    ])
  }

  await env.DB.prepare('UPDATE appointment_follow_ups SET days = ?, due_day = ?, reason = ?, booked_appointment_id = ?, updated_at = ? WHERE id = ?')
    .bind(values.days, values.dueDay, values.reason, bookedApptId, now, fuId).run()
  await syncAppointmentFollowUpSummary(env, id, now)
  await syncVisitRecord(env, id, data.staff)
  await audit(env, data.staff.email, 'edit_follow_up', 'appointment', id, {
    followUpId: fuId,
    bookedAppointmentId: bookedApptId,
    days: values.days,
    dueDay: values.dueDay,
    time: time || null,
    reason: values.reason,
    by: data.staff.name,
  })
  return json({ appointment: await loadFull(env, id) })
}

export async function onRequestDelete({ env, params, data }) {
  const id = Number(params.id)
  const fuId = Number(params.followUpId)
  const existing = await env.DB.prepare('SELECT * FROM appointment_follow_ups WHERE id = ? AND appointment_id = ? AND deleted_at IS NULL').bind(fuId, id).first()
  if (!existing) return fail(404, 'This follow-up was not found.')

  const now = new Date().toISOString()
  await env.DB.prepare('UPDATE appointment_follow_ups SET deleted_at = ?, deleted_by = ? WHERE id = ?')
    .bind(now, data.staff.name, fuId).run()
  if (existing.booked_appointment_id) {
    const linked = await env.DB.prepare("SELECT id, status FROM appointments WHERE id = ? AND deleted_at IS NULL AND status IN ('pending', 'accepted')").bind(existing.booked_appointment_id).first()
    if (linked) {
      await env.DB.batch([
        env.DB.prepare("UPDATE appointments SET status = 'cancelled', cancel_reason = 'Follow-up removed', cancelled_at = ?, updated_at = ? WHERE id = ?")
          .bind(now, now, linked.id),
        env.DB.prepare('INSERT INTO appointment_events (appointment_id, at, from_status, to_status, via, actor) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(linked.id, now, linked.status, 'cancelled', 'button', data.staff.name),
      ])
    }
  }
  await syncAppointmentFollowUpSummary(env, id, now)
  await syncVisitRecord(env, id, data.staff)
  await audit(env, data.staff.email, 'remove_follow_up', 'appointment', id, {
    followUpId: fuId,
    days: existing.days,
    dueDay: existing.due_day,
    reason: existing.reason,
    by: data.staff.name,
  })
  return json({ appointment: await loadFull(env, id) })
}
