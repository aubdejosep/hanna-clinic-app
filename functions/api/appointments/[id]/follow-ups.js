// POST /api/appointments/:id/follow-ups {days?, dueDay?, reason?}
// Adds a new follow-up check-up to an appointment (unlimited per appointment).

import { json, fail, readJson, audit } from '../../../../lib/http.js'
import { parseFollowUpInput, syncAppointmentFollowUpSummary } from '../../../../lib/followUps.js'
import { syncVisitRecord } from '../../../../lib/visitRecord.js'
import { loadFull } from '../[id].js'

export async function onRequestPost({ request, env, params, data }) {
  const id = Number(params.id)
  const body = (await readJson(request)) || {}
  const appt = await env.DB.prepare('SELECT id, day, status FROM appointments WHERE id = ? AND deleted_at IS NULL').bind(id).first()
  if (!appt) return fail(404, 'This appointment was not found.')
  if (['cancelled', 'no_show'].includes(appt.status)) return fail(400, 'Cannot add follow-ups to a cancelled or no-show appointment.')

  const { values, errors } = parseFollowUpInput(appt.day, body)
  if (Object.keys(errors).length) return fail(400, Object.values(errors)[0], { errors })

  const now = new Date().toISOString()
  try {
    const created = await env.DB.prepare(`
      INSERT INTO appointment_follow_ups (appointment_id, days, due_day, reason, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?) RETURNING id
    `).bind(id, values.days, values.dueDay, values.reason, data.staff.name, now).first()
    await syncAppointmentFollowUpSummary(env, id, now)
    await syncVisitRecord(env, id, data.staff)
    await audit(env, data.staff.email, 'add_follow_up', 'appointment', id, {
      followUpId: created.id,
      days: values.days,
      dueDay: values.dueDay,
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
