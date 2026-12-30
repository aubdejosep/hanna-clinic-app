// PATCH  /api/records/:recordId/entries/:entryId -> edits any entry on a medical record (all 5 types)
// POST   /api/records/:recordId/entries/:entryId {action: 'restore'} -> restores a soft-deleted entry
// DELETE /api/records/:recordId/entries/:entryId -> soft-deletes a non-auto entry (kept in Deleted with Undo)
// DELETE /api/records/:recordId/entries/:entryId?permanent=1 -> permanently deletes a soft-deleted entry (owners & admins only)
import { json, fail, readJson, audit, canManage } from '../../../../../lib/http.js'
import { WRITERS, entryInput } from '../../../../../lib/recordInput.js'

async function load(env, params, { includeDeleted = false } = {}) {
  return env.DB.prepare(`SELECT e.* FROM medical_entries e JOIN medical_records m ON m.id = e.record_id
    WHERE e.id = ? AND m.id = ? AND m.deleted_at IS NULL${includeDeleted ? '' : ' AND e.deleted_at IS NULL'}`)
    .bind(Number(params.entryId), Number(params.recordId)).first()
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
  if ('vaccines' in values && e.type === 'vaccination') {
    sets.push('items = ?')
    binds.push(JSON.stringify((values.vaccines || []).map((name) => ({ kind: 'vaccine', name }))))
  }
  if ('medicines' in values && e.type === 'prescription') {
    sets.push('items = ?')
    binds.push(JSON.stringify((values.medicines || []).map((m) => ({
      kind: 'product',
      name: m.name,
      detail: m.dose,
      qty: m.qty || null,
      ...(m.productId ? { productId: m.productId } : {}),
      ...(m.dispense ? {} : { notes: 'Not given from the clinic' }),
    }))))
  }
  if ('title' in values) {
    const fallbackTitle = e.type === 'prescription' ? 'Prescription' : e.type === 'vaccination' ? ((values.vaccines || []).join(', ').slice(0, 120) || 'Vaccination') : null
    sets.push('title = ?')
    binds.push(values.title || fallbackTitle)
  }
  if ('description' in values) { sets.push('description = ?'); binds.push(values.description) }
  if ('details' in values) { sets.push('details = ?'); binds.push(Object.keys(values.details).length ? JSON.stringify(values.details) : null) }
  if (!sets.length) return fail(400, 'Nothing to change.')
  const changed = []
  if ('title' in values && (values.title || null) !== (e.title || null)) changed.push('Title')
  if ('description' in values && (values.description || null) !== (e.description || null)) changed.push('Description')
  if ('vaccines' in values && e.type === 'vaccination') changed.push('Vaccines')
  if ('medicines' in values && e.type === 'prescription') changed.push('Medicines')
  if ('details' in values) changed.push('Treatment Plan')
  await env.DB.prepare(`UPDATE medical_entries SET ${sets.join(', ')}, updated_at = ?, updated_by = ? WHERE id = ?`)
    .bind(...binds, new Date().toISOString(), data.staff.name, e.id).run()
  await audit(env, data.staff.email, 'edit_record', 'medical_entry', e.id, { record: Number(params.recordId), by: data.staff.name, changed, before: { title: e.title, description: e.description, details: e.details } })
  return json({ ok: true })
}

export async function onRequestPost({ request, env, params, data }) {
  if (!WRITERS.includes(data.staff.role)) return fail(403, 'Only vets and clinic owners restore medical records.')
  const body = (await readJson(request)) || {}
  if (body.action !== 'restore') return fail(400, 'Unknown action.')
  const e = await load(env, params, { includeDeleted: true })
  if (!e || !e.deleted_at) return fail(404, 'This deleted entry was not found.')
  await env.DB.prepare('UPDATE medical_entries SET deleted_at = NULL, deleted_by = NULL WHERE id = ?').bind(e.id).run()
  await audit(env, data.staff.email, 'restore_record', 'medical_entry', e.id, { record: Number(params.recordId), type: e.type, title: e.title, by: data.staff.name })
  return json({ ok: true })
}

export async function onRequestDelete({ request, env, params, data }) {
  const permanent = new URL(request.url).searchParams.get('permanent') === '1'
  if (permanent) {
    if (!canManage(data.staff)) return fail(403, 'Only clinic owners and admins can delete entries permanently.')
    const e = await load(env, params, { includeDeleted: true })
    if (!e || !e.deleted_at) return fail(404, 'Delete the entry first before deleting it permanently.')
    const { results: imgs } = await env.DB.prepare('SELECT id, r2_key FROM medical_images WHERE entry_id = ?').bind(e.id).all()
    if (env.PHOTOS && imgs.length) {
      await Promise.all(imgs.map((im) => (im.r2_key ? env.PHOTOS.delete(im.r2_key).catch(() => {}) : null)))
    }
    await env.DB.batch([
      env.DB.prepare('DELETE FROM medical_images WHERE entry_id = ?').bind(e.id),
      env.DB.prepare('DELETE FROM medical_entries WHERE id = ?').bind(e.id),
    ])
    await audit(env, data.staff.email, 'purge_record', 'medical_entry', e.id, { record: Number(params.recordId), type: e.type, title: e.title, day: e.day, by: data.staff.name })
    return json({ ok: true })
  }
  if (!WRITERS.includes(data.staff.role)) return fail(403, 'Only vets and clinic owners edit medical records.')
  const e = await load(env, params)
  if (!e) return fail(404, 'This entry was not found.')
  if (e.auto) return fail(400, 'This entry follows the visit by itself. Change the visit instead.')
  await env.DB.prepare('UPDATE medical_entries SET deleted_at = ?, deleted_by = ? WHERE id = ?')
    .bind(new Date().toISOString(), data.staff.name, e.id).run()
  await audit(env, data.staff.email, 'remove_record', 'medical_entry', e.id, { record: Number(params.recordId), type: e.type, title: e.title, by: data.staff.name })
  return json({ ok: true })
}
