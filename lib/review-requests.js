// Automatic Google Review SMS (Account ▸ Settings ▸ Messages ▸ Google Review Request).
// Runs every hour via workers/inbox-intake (0 * * * *).
// Rules:
//  - Only sends during daytime hours: 9:00 AM - 8:00 PM Manila time (UTC+8).
//  - Only completed app visits (not legacy) checked out between 2 and 48 hours ago.
//  - Respects each appointment's review_request toggle (1 = Yes, 0 = No). If any of the owner's
//    completed visits that day has review_request = 0, skips the owner.
//  - Auto-skips if: pet is deceased, owner currently has any pet confined (inpatient),
//    visit is unpaid (left midway / abandoned), or owner already received a Google Review SMS
//    in the last 180 days (6 months).
//  - Combines multiple pets from the same visit day into one SMS per owner (1 credit).

import { sendEmail } from './email.js'
import { sendSms, smsReady } from './sms.js'
import { fillIn, niceName, petList } from './messages.js'
import { clientEmail } from './client-email.js'

const COOLDOWN_DAYS = 180
const MIN_DELAY_MS = 2 * 3600e3   // 2 hours after check-out
const MAX_AGE_MS = 48 * 3600e3    // up to 48 hours after check-out (catches late-evening visits next morning)
const realEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e || '') && !/noemail/i.test(e)

export async function sendReviewRequests(env, { now = new Date() } = {}) {
  // Respect daytime quiet hours in Asia/Manila (9:00 AM through 7:59 PM).
  const manilaHour = new Date(now.getTime() + 8 * 3600e3).getUTCHours()
  if (manilaHour < 9 || manilaHour >= 20) return { skipped: 'quiet hours', manilaHour }

  const t = await env.DB.prepare("SELECT * FROM message_templates WHERE key = 'google_review'").first().catch(() => null)
  const useSms = !!t?.sms_enabled && smsReady(env)
  const useEmail = !!t?.email_enabled && !!env.RESEND_API_KEY
  if (!useSms && !useEmail) return { skipped: 'switched off' }

  const maxOut = new Date(now.getTime() - MIN_DELAY_MS).toISOString()
  const minOut = new Date(now.getTime() - MAX_AGE_MS).toISOString()
  const cooldownSince = new Date(now.getTime() - COOLDOWN_DAYS * 864e5).toISOString()

  const { results } = await env.DB.prepare(`
    SELECT a.id, a.day, a.checked_out_at, a.review_request, a.payment_status,
           o.id AS owner_id, o.full_name, o.email, o.mobile,
           p.name AS pet, p.deceased_on
    FROM appointments a
    JOIN pets p ON p.id = a.pet_id
    JOIN owners o ON o.id = a.owner_id
    WHERE a.deleted_at IS NULL
      AND o.deleted_at IS NULL
      AND p.deleted_at IS NULL
      AND a.source <> 'legacy'
      AND a.status = 'completed'
      AND a.checked_out_at IS NOT NULL
      AND a.checked_out_at BETWEEN ?1 AND ?2
      AND NOT EXISTS (
        SELECT 1 FROM appointments ip
        WHERE ip.owner_id = o.id AND ip.status = 'inpatient' AND ip.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM message_log m
        WHERE m.template_key = 'google_review' AND m.owner_id = o.id AND m.status = 'sent' AND m.created_at >= ?3
      )
    ORDER BY o.id, a.checked_out_at DESC
  `).bind(minOut, maxOut, cooldownSince).all()

  if (!results.length) return { eligible: 0, sms: 0, email: 0, failed: 0, skipped: 0 }

  // Group by owner + visit day so multi-pet visits get one message, and any opted-out / deceased / unpaid visit blocks that owner's send.
  const byOwner = new Map()
  for (const r of results) {
    const key = `${r.owner_id}:${r.day}`
    if (!byOwner.has(key)) byOwner.set(key, { ownerId: r.owner_id, day: r.day, fullName: r.full_name, email: r.email, mobile: r.mobile, pets: [], blocked: false })
    const g = byOwner.get(key)
    if (r.review_request === 0 || r.deceased_on || r.payment_status === 'unpaid') g.blocked = true
    if (!g.pets.includes(r.pet)) g.pets.push(r.pet)
  }

  const out = { eligible: byOwner.size, sms: 0, email: 0, failed: 0, skipped: 0 }
  for (const [ref, g] of byOwner.entries()) {
    if (g.blocked) { out.skipped++; continue }
    const vars = {
      first_name: niceName(String(g.fullName || '').trim().split(/\s+/)[0]) || 'there',
      pets: petList(g.pets),
    }
    const jobs = []
    if (useSms && g.mobile) jobs.push(['sms', g.mobile, fillIn(t.sms_text, vars), () => sendSms(env, g.mobile, fillIn(t.sms_text, vars))])
    if (useEmail && realEmail(g.email)) {
      const mail = clientEmail({ subject: fillIn(t.email_subject, vars), intro: fillIn(t.email_intro, vars), firstName: vars.first_name })
      jobs.push(['email', g.email, mail.subject, () => sendEmail(env, { to: g.email, ...mail })])
    }
    if (!jobs.length) { out.skipped++; continue }

    for (const [channel, to, body, send] of jobs) {
      let id = null
      let error = null
      try { id = (await send()).id } catch (err) { error = String(err.message || err).slice(0, 300) }
      await env.DB.prepare(`INSERT INTO message_log (template_key, channel, to_addr, owner_id, ref, body, status, provider_id, error, sent_by) VALUES ('google_review', ?, ?, ?, ?, ?, ?, ?, ?, 'Auto Review')`)
        .bind(channel, to, g.ownerId, ref, body, error ? 'failed' : 'sent', id, error).run().catch(() => {})
      if (error) out.failed++
      else out[channel]++
    }
  }
  return out
}
