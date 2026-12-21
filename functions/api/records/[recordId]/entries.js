// POST /api/records/:recordId/entries {type, title, description, details, vaccines, medicines}
// Adds an entry (note, diagnosis, vaccination, treatment_plan, prescription) to any medical record
// from Medical History. Vets, owners and admins only.
import { json, fail, readJson, audit } from '../../../../lib/http.js'
import { WRITERS, entryInput } from '../../../../lib/recordInput.js'

export async function onRequestPost({ request, env, params, data }) {
  if (!WRITERS.includes(data.staff.role)) return fail(403, 'Only vets and clinic owners write medical records.')
  const recId = Number(params.recordId)
  const rec = await env.DB.prepare('SELECT id, pet_id, day FROM medical_records WHERE id = ? AND deleted_at IS NULL').bind(recId).first()
  if (!rec) return fail(404, 'This medical record was not found.')
  const body = (await readJson(request)) || {}
  const { values: v, errors } = entryInput(body)
  if (Object.keys(errors).length) return fail(400, 'Some details need fixing.', { errors })

  let items = []
  if (v.type === 'prescription') {
    items = (v.medicines || []).map((m) => ({
      kind: 'product',
      name: m.name,
      detail: m.dose,
      qty: m.qty || null,
      ...(m.productId ? { productId: m.productId } : {}),
      ...(m.dispense ? {} : { notes: 'Not given from the clinic' }),
    }))
  }
  if (v.type === 'vaccination') {
    items = (v.vaccines || []).map((name) => ({ kind: 'vaccine', name }))
  }
  const sort = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM medical_entries WHERE record_id = ? AND auto IS NULL').bind(recId).first()
  const fallbackTitle = v.type === 'prescription' ? 'Prescription' : v.type === 'vaccination' ? ((v.vaccines || []).join(', ').slice(0, 120) || 'Vaccination') : null
  const row = await env.DB.prepare(`INSERT INTO medical_entries (record_id, pet_id, day, type, title, description, items, details, sort, created_by, staff_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(recId, rec.pet_id, v.day, v.type, v.title || fallbackTitle, v.description, JSON.stringify(items),
      v.details && Object.keys(v.details).length ? JSON.stringify(v.details) : null, Math.min(sort.n, 999), data.staff.name, data.staff.id).first()
  await audit(env, data.staff.email, 'write_record', 'medical_entry', row.id, { record: recId, day: v.day, type: v.type, title: v.title || fallbackTitle })
  return json({ ok: true, entryId: row.id }, 201)
}
