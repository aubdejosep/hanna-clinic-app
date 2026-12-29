// POST /api/appointments/:id/follow-ups {days?, dueDay?, time?, reason?}
// Adds a new follow-up to an appointment (unlimited per appointment).
// When `time` is provided, immediately books the follow-up appointment on the calendar and links it.

import { json, fail, readJson, audit } from '../../../../lib/http.js'
import { isTime, manilaNow, startsAt } from '../../../../lib/appointments.js'
import { parseFollowUpInput, syncAppointmentFollowUpSummary } from '../../../../lib/followUps.js'
import { syncVisitRecord } from '../../../../lib/visitRecord.js'
import { loadFull } from '../[id].js'

export async function onRequestPost({ request, env, params, data }) {
  const id = Number(params.id)
  const body = (await readJson(request)) || {}
  const appt = await env.DB.prepare('SELECT id, pet_id, owner_id, day, status FROM appointments WHERE id = ? AND deleted_at IS NULL').bind(id).first()
  if (!appt) return fail(404, 'This appointment was not found.')
  if (['cancelled', 'no_show'].includes(appt.status)) return fail(400, 'Cannot add follow-ups to a cancelled or no-show appointment.')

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
  let bookedApptId = null
  try {
    if (time) {
      const reasonText = values.reason ? `Follow-up: ${values.reason}` : 'Follow-up'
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

    const created = await env.DB.prepare(`
      INSERT INTO appointment_follow_ups (appointment_id, days, due_day, reason, booked_appointment_id, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(id, values.days, values.dueDay, values.reason, bookedApptId, data.staff.name, now).first()

    await syncAppointmentFollowUpSummary(env, id, now)
    await syncVisitRecord(env, id, data.staff)
    await audit(env, data.staff.email, 'add_follow_up', 'appointment', id, {
      followUpId: created.id,
      bookedAppointmentId: bookedApptId,
      days: values.days,
      dueDay: values.dueDay,
      time: time || null,
      reason: values.reason,
      by: data.staff.name,
    })
  } catch (err) {
    if (/no such table/i.test(String(err?.message || ''))) {
      return fail(503, 'Follow-ups database update is pending. Run npm run db:migrate:remote once to enable multiple follow-ups.')
    }
    throw err
  }
  return json({ appointment: await loadFull(env, id) }, 201)
}
