// GET /api/pets/:id/records?day=YYYY-MM-DD
//   -> the pet's medical history (records with their entries, newest first) and its vaccinations.
//      day limits the records to one day (the appointment page uses it).

import { json, fail, isoDay, manilaToday } from '../../../../lib/http.js'
import { recordsWithEntries, entryOut } from '../../../../lib/records.js'

export async function onRequestGet({ request, env, params }) {
  const id = Number(params.id)
  const pet = await env.DB.prepare('SELECT id FROM pets WHERE id = ?').bind(id).first()
  if (!pet) return fail(404, 'This pet was not found.')
  const day = isoDay(new URL(request.url).searchParams.get('day'))
  // Booking-only records for future days are upcoming bookings (under Appointments), not history.
  const records = await recordsWithEntries(env, day ? 'pet_id = ? AND day = ?' : 'pet_id = ? AND NOT (booking_only = 1 AND day > ?)', day ? [id, day] : [id, manilaToday()])
  if (day) return json({ records })
  const [{ results: vacc }, { results: deleted }] = await env.DB.batch([
    env.DB.prepare(`SELECT * FROM medical_entries WHERE pet_id = ? AND type = 'vaccination' AND deleted_at IS NULL
      ORDER BY day DESC, id DESC`).bind(id),
    env.DB.prepare(`SELECT e.*, r.appointment_id, r.legacy_appointment_no
      FROM medical_entries e
      JOIN medical_records r ON r.id = e.record_id
      WHERE e.pet_id = ? AND e.type IN ('vaccination', 'diagnosis', 'note')
        AND e.auto IS NULL AND e.deleted_at IS NOT NULL AND r.deleted_at IS NULL
      ORDER BY e.deleted_at DESC, e.id DESC LIMIT 200`).bind(id),
  ])
  const deletedEntries = deleted.map((e) => ({
    ...entryOut(e),
    deletedAt: e.deleted_at,
    deletedBy: e.deleted_by || null,
    appointmentId: e.appointment_id || null,
    appointmentNo: e.legacy_appointment_no || null,
  }))
  return json({ records, vaccinations: vacc.map(entryOut), deletedEntries })
}
