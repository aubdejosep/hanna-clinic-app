// PATCH  /api/appointments/:id/items/:itemId  {price} -> updates an item's unit price on an unpaid visit
// DELETE /api/appointments/:id/items/:itemId  -> takes a service or product off the appointment

import { json, fail, readJson, audit } from '../../../../../lib/http.js'
import { syncVisit } from '../../../../../lib/visitRecord.js'
import { loadFull } from '../../[id].js'

export async function onRequestPatch({ request, env, params, data }) {
  const id = Number(params.id)
  const appt = await env.DB.prepare('SELECT id, status, payment_status FROM appointments WHERE id = ? AND deleted_at IS NULL').bind(id).first()
  if (!appt) return fail(404, 'This appointment was not found.')
  if (appt.status === 'cancelled') return fail(400, 'Cancelled appointments cannot be edited.')
  if (appt.payment_status === 'paid') return fail(400, 'This visit is already paid. Void the payment first to change prices.')
  const item = await env.DB.prepare('SELECT * FROM appointment_items WHERE id = ? AND appointment_id = ? AND deleted_at IS NULL').bind(Number(params.itemId), id).first()
  if (!item) return fail(404, 'This item was not found.')
  const body = (await readJson(request)) || {}
  const raw = String(body.price ?? '').replace(/[₱,\s]/g, '').trim()
  const price = Number(raw)
  if (raw === '' || !Number.isFinite(price) || price < 0 || price > 1000000) {
    return fail(400, 'Enter a valid price (0 or higher).', { errors: { price: 'Enter a valid price.' } })
  }
  const cents = Math.round(price * 100)
  await env.DB.prepare('UPDATE appointment_items SET price_cents = ? WHERE id = ?').bind(cents, item.id).run()
  await audit(env, data.staff.email, 'edit_item_price', 'appointment', id, {
    by: data.staff.name,
    itemId: item.id,
    name: item.name,
    detail: item.detail,
    oldPrice: item.price_cents == null ? null : item.price_cents / 100,
    newPrice: cents / 100,
  })
  return json({ appointment: await loadFull(env, id) })
}

export async function onRequestDelete({ env, params, data }) {
  const id = Number(params.id)
  const item = await env.DB.prepare('SELECT * FROM appointment_items WHERE id = ? AND appointment_id = ? AND deleted_at IS NULL').bind(Number(params.itemId), id).first()
  if (!item) return fail(404, 'This item was not found.')
  await env.DB.prepare('UPDATE appointment_items SET deleted_at = ?, deleted_by = ? WHERE id = ?').bind(new Date().toISOString(), data.staff.email, item.id).run()
  await syncVisit(env, id, data.staff) // only changes stock on a visit already paid and checked out
  await audit(env, data.staff.email, 'remove_item', 'appointment', id, {
    by: data.staff.name,
    name: item.name,
    detail: item.detail,
    price: item.price_cents == null ? null : item.price_cents / 100,
  })
  return json({ appointment: await loadFull(env, id) })
}
