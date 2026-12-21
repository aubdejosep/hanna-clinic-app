// PATCH  /api/appointments/:id/record/:entryId {title, description, details} -> edits what a vet wrote
// DELETE /api/appointments/:id/record/:entryId -> takes it off the record (kept in the database, marked removed)
// Vets, owners and admins. The automatic entries (services, vaccines) follow the visit and can't be edited here.
// A prescription's medicines stay on the visit: remove them under Services & Products if they weren't given.

import { json, fail, readJson, audit } from '../../../../../lib/http.js'
import { WRITERS, entryInput } from '../../../../../lib/recordInput.js'
import { diffEntryChanges, recordEntryAudit } from '../../../../../lib/recordAudit.js'

async function load(env, params) {
  return env.DB.prepare(`SELECT e.* FROM medical_entries e JOIN medical_records m ON m.id = e.record_id
    WHERE e.id = ? AND m.appointment_id = ? AND m.source = 'staff' AND e.deleted_at IS NULL`).bind(Number(params.entryId), Number(params.id)).first()
}

export async function onRequestPatch({ request, env, params, data }) {
  if (!WRITERS.includes(data.staff.role)) return fail(403, 'Only vets and clinic owners edit medical records.')
  const e = await load(env, params)
  if (!e) return fail(404, 'This entry was not found.')
  const { values, errors } = entryInput({ ...(await readJson(request)), type: e.type }, { partial: true })
  delete values.type
  if (Object.keys(errors).length) return fail(400, 'Some details need fixing.', { errors })
  const sets = []
  const binds = []
  const next = {}
  if ('day' in values) {
    sets.push('day = ?')
    binds.push(values.day)
    next.day = values.day
  }
  if ('vaccines' in values && e.type === 'vaccination') {
    const itemsJson = JSON.stringify((values.vaccines || []).map((name) => ({ kind: 'vaccine', name })))
    sets.push('items = ?')
    binds.push(itemsJson)
    next.itemsJson = itemsJson
  }
  if ('medicines' in values && e.type === 'prescription') {
    const itemsJson = JSON.stringify((values.medicines || []).map((m) => ({
      kind: 'product',
      name: m.name,
      detail: m.dose,
      qty: m.qty || null,
      ...(m.productId ? { productId: m.productId } : {}),
      ...(m.dispense ? {} : { notes: 'Not given from the clinic' }),
    })))
    sets.push('items = ?')
    binds.push(itemsJson)
    next.itemsJson = itemsJson
  }
  if ('title' in values) {
    const fallbackTitle = e.type === 'prescription' ? 'Prescription' : e.type === 'vaccination' ? ((values.vaccines || []).join(', ').slice(0, 120) || 'Vaccination') : null
    const nextTitle = values.title || fallbackTitle
    sets.push('title = ?')
    binds.push(nextTitle)
    next.title = nextTitle
  }
  if ('description' in values) {
    sets.push('description = ?')
    binds.push(values.description)
    next.description = values.description
  }
  if ('details' in values) {
    const detailsJson = Object.keys(values.details).length ? JSON.stringify(values.details) : null
    sets.push('details = ?')
    binds.push(detailsJson)
    next.detailsJson = detailsJson
  }
  if (!sets.length) return fail(400, 'Nothing to change.')
  const now = new Date().toISOString()
  const changes = diffEntryChanges(e, next)
  const changed = changes.map((c) => c.field)
  await env.DB.prepare(`UPDATE medical_entries SET ${sets.join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`).bind(...binds, now, data.staff.name, e.id).run()
  await recordEntryAudit(env, e, changes, data.staff.name, now)
  await audit(env, data.staff.email, 'edit_record', 'medical_entry', e.id, { by: data.staff.name, changed, changes, before: { day: e.day, title: e.title, description: e.description, details: e.details } })
  return json({ ok: true })
}

export async function onRequestDelete({ env, params, data }) {
  if (!WRITERS.includes(data.staff.role)) return fail(403, 'Only vets and clinic owners edit medical records.')
  const e = await load(env, params)
  if (!e) return fail(404, 'This entry was not found.')
  if (e.auto) return fail(400, 'This entry follows the visit by itself. Change the visit instead.')
  await env.DB.prepare('UPDATE medical_entries SET deleted_at = ?, deleted_by = ? WHERE id = ?').bind(new Date().toISOString(), data.staff.name, e.id).run()
  await audit(env, data.staff.email, 'remove_record', 'medical_entry', e.id, { type: e.type, title: e.title })
  return json({ ok: true })
}
