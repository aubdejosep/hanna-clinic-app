// PATCH  /api/appointments/:id/follow-ups/:followUpId {days?, dueDay?, reason?} -> updates one follow-up
// DELETE /api/appointments/:id/follow-ups/:followUpId -> soft-deletes one follow-up

import { json, fail, readJson, audit } from '../../../../../lib/http.js'
import { parseFollowUpInput, syncAppointmentFollowUpSummary } from '../../../../../lib/followUps.js'
import { syncVisitRecord } from '../../../../../lib/visitRecord.js'
import { loadFull } from '../../[id].js'

export async function onRequestPatch({ request, env, params, data }) {
  const id = Number(params.id)
  const fuId = Number(params.followUpId)
  const appt = await env.DB.prepare('SELECT id, day, status FROM appointments WHERE id = ? AND deleted_at IS NULL').bind(id).first()
  if (!appt) return fail(404, 'This appointment was not found.')
  const existing = await env.DB.prepare('SELECT * FROM appointment_follow_ups WHERE id = ? AND appointment_id = ? AND deleted_at IS NULL').bind(fuId, id).first()
  if (!existing) return fail(404, 'This follow-up was not found.')

  const body = (await readJson(request)) || {}
  const { values, errors } = parseFollowUpInput(appt.day, body)
  if (Object.keys(errors).length) return fail(400, Object.values(errors)[0], { errors })

  const now = new Date().toISOString()
  await env.DB.prepare('UPDATE appointment_follow_ups SET days = ?, due_day = ?, reason = ?, updated_at = ? WHERE id = ?')
    .bind(values.days, values.dueDay, values.reason, now, fuId).run()
  await syncAppointmentFollowUpSummary(env, id, now)
  await syncVisitRecord(env, id, data.staff)
  await audit(env, data.staff.email, 'edit_follow_up', 'appointment', id, {
    followUpId: fuId,
    days: values.days,
    dueDay: values.dueDay,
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
