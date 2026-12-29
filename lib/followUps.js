// Helpers for multiple follow-up check-ups per appointment (appointment_follow_ups table),
// keeping the legacy appointments.follow_up_days / follow_up_reason summary columns in sync
// so existing reminders, visit records, and reports never break.

import { clean, isoDay } from './http.js'
import { apptNo } from './appointments.js'

export const MAX_FOLLOW_UP_DAYS = 730

export function addDaysIso(day, n) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function diffDaysIso(fromDay, toDay) {
  const a = Date.parse(`${fromDay}T00:00:00Z`)
  const b = Date.parse(`${toDay}T00:00:00Z`)
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  return Math.round((b - a) / 864e5)
}

export function parseFollowUpInput(apptDay, body = {}) {
  const errors = {}
  let dueDay = body.dueDay ? isoDay(body.dueDay) : null
  let days = body.days != null && body.days !== '' ? Math.round(Number(body.days)) : null

  if (dueDay) {
    days = diffDaysIso(apptDay, dueDay)
    if (days == null || days < 1 || days > MAX_FOLLOW_UP_DAYS) {
      errors.dueDay = `Choose a date after the visit (1 to ${MAX_FOLLOW_UP_DAYS} days ahead).`
    }
  } else if (days != null) {
    if (!Number.isFinite(days) || days < 1 || days > MAX_FOLLOW_UP_DAYS) {
      errors.days = `Choose from 1 to ${MAX_FOLLOW_UP_DAYS} days.`
    } else {
      dueDay = addDaysIso(apptDay, days)
    }
  } else {
    errors.dueDay = 'Choose a follow-up date or number of days.'
  }

  const reason = clean(body.reason, 200) || null
  return { values: { days, dueDay, reason }, errors }
}

// Loads all active follow-ups for an appointment, each with its own linked booked appointment (if booked).
// Returns { rows, migrated: false } if the migration has not been applied yet.
export async function loadFollowUps(env, appointmentId) {
  try {
    const { results } = await env.DB.prepare(`
      SELECT f.id, f.days, f.due_day, f.reason, f.booked_appointment_id, f.created_by, f.created_at,
        b.id AS b_id, b.day AS b_day, b.time AS b_time, b.status AS b_status
      FROM appointment_follow_ups f
      LEFT JOIN appointments b
        ON b.id = f.booked_appointment_id
       AND b.deleted_at IS NULL
       AND b.status NOT IN ('cancelled', 'no_show')
      WHERE f.appointment_id = ? AND f.deleted_at IS NULL
      ORDER BY f.due_day ASC, f.id ASC
    `).bind(appointmentId).all()
    return {
      migrated: true,
      rows: results.map((r) => ({
        id: r.id,
        days: r.days,
        dueDay: r.due_day,
        reason: r.reason || null,
        by: r.created_by || null,
        at: r.created_at || null,
        booked: r.b_id ? { id: r.b_id, no: apptNo({ id: r.b_id, day: r.b_day }), day: r.b_day, time: r.b_time, status: r.b_status } : null,
      })),
    }
  } catch {
    return { migrated: false, rows: [] }
  }
}

// Keeps appointments.follow_up_days / follow_up_reason / follow_up_by aligned with active appointment_follow_ups.
export async function syncAppointmentFollowUpSummary(env, appointmentId, now) {
  const { migrated, rows } = await loadFollowUps(env, appointmentId)
  if (!migrated) return
  if (!rows.length) {
    await env.DB.prepare('UPDATE appointments SET follow_up_days = NULL, follow_up_reason = NULL, follow_up_by = NULL, updated_at = ? WHERE id = ?')
      .bind(now, appointmentId).run()
    return
  }
  const unbooked = rows.filter((r) => !r.booked)
  const primary = unbooked[0] || rows[0]
  const reasons = rows.map((r) => r.reason).filter(Boolean)
  const summaryReason = reasons.length ? reasons.join('; ').slice(0, 200) : null
  await env.DB.prepare('UPDATE appointments SET follow_up_days = ?, follow_up_reason = ?, follow_up_by = ?, updated_at = ? WHERE id = ?')
    .bind(primary.days, summaryReason, primary.by || null, now, appointmentId).run()
}
