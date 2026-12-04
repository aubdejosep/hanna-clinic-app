// POST /api/campaigns/test -> send a single test SMS and/or Email before launching a campaign

import { json, fail, canManage, readJson, audit, isEmail, normalizeMobile } from '../../../lib/http.js'
import { sendSms, smsReady } from '../../../lib/sms.js'
import { sendEmail } from '../../../lib/email.js'
import { buildCampaignEmail, renderRecipientCopy } from '../../../lib/campaigns.js'

export async function onRequestPost({ request, env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Campaigns are for clinic owners and admins.')
  const body = await readJson(request)
  if (!body) return fail(400, 'Send the test details as JSON.')

  const channel = ['sms', 'email', 'both'].includes(body.channel) ? body.channel : 'sms'
  const wantSms = channel === 'sms' || channel === 'both'
  const wantEmail = channel === 'email' || channel === 'both'
  const mobile = normalizeMobile(body.mobile || '')
  const email = String(body.email || '').trim().toLowerCase()

  if (wantSms && !mobile) return fail(400, 'Enter a valid Philippine mobile number for the test text.')
  if (wantEmail && !isEmail(email)) return fail(400, 'Enter a valid email address for the test email.')
  if (wantSms && !smsReady(env)) return fail(503, 'Texting isn’t set up yet on this app.')
  if (wantEmail && !env.RESEND_API_KEY) return fail(503, 'Email sending isn’t set up yet on this app.')

  const rendered = renderRecipientCopy(
    { smsText: body.smsText, emailSubject: body.emailSubject, emailIntro: body.emailIntro },
    { ownerName: body.sampleName || 'Maria', pets: body.samplePets || ['Coco'] },
  )

  const out = { ok: true, sms: null, email: null }
  if (wantSms) {
    if (!rendered.sms) return fail(400, 'Enter the SMS wording first.')
    const res = await sendSms(env, mobile, rendered.sms)
    out.sms = { id: res.id, to: mobile, text: rendered.sms, credits: rendered.smsInfo.parts }
    await env.DB.prepare(
      `INSERT INTO message_log (template_key, channel, to_addr, body, status, provider_id, sent_by)
       VALUES ('campaign_test', 'sms', ?, ?, 'sent', ?, ?)`,
    ).bind(mobile, rendered.sms, res.id, data.staff.name || data.staff.email).run().catch(() => {})
  }
  if (wantEmail) {
    if (!rendered.emailSubject || !rendered.emailIntro) return fail(400, 'Enter both an email subject and message first.')
    const useBookLink = !['barkada_groom', 'grooming_comeback'].includes(body.segment) && (!body.smsText || /\/book\b/i.test(body.smsText))
    const mail = buildCampaignEmail({ subject: `[TEST] ${rendered.emailSubject}`, intro: rendered.emailIntro, firstName: rendered.firstName, pets: rendered.petText, useBookLink })
    const res = await sendEmail(env, { to: email, ...mail })
    out.email = { id: res.id, to: email, subject: mail.subject }
    await env.DB.prepare(
      `INSERT INTO message_log (template_key, channel, to_addr, body, status, provider_id, sent_by)
       VALUES ('campaign_test', 'email', ?, ?, 'sent', ?, ?)`,
    ).bind(email, mail.subject, res.id, data.staff.name || data.staff.email).run().catch(() => {})
  }

  await audit(env, data.staff.email, 'test', 'campaign', null, { channel, mobile: wantSms ? mobile : null, email: wantEmail ? email : null })
  return json(out)
}
