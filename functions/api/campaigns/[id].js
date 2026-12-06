// GET /api/campaigns/:id -> campaign details, recipient delivery statuses, and attribution stats

import { json, fail, canManage } from '../../../lib/http.js'
import { localMobile } from '../../../lib/clients.js'
import { computeAttribution } from '../../../lib/campaigns.js'

export async function onRequestGet({ env, params, data }) {
  if (!canManage(data.staff)) return fail(403, 'Campaigns are for clinic owners and admins.')
  const id = Number(params.id)
  if (!Number.isInteger(id) || id <= 0) return fail(400, 'Invalid campaign id.')

  const [camp, recipsQ, attr] = await Promise.all([
    env.DB.prepare('SELECT * FROM campaigns WHERE id = ? AND deleted_at IS NULL').bind(id).first(),
    env.DB.prepare('SELECT * FROM campaign_recipients WHERE campaign_id = ? ORDER BY id').bind(id).all(),
    computeAttribution(env, { includeDetails: true }),
  ])
  if (!camp) return fail(404, 'Campaign not found.')

  const a = attr.byCampaign[camp.id] || { sent: camp.sent_count || 0, booked: 0, returned: 0, paid: 0, revenueCents: 0 }
  const det = attr.detailsByCampaign?.[camp.id] || { appointments: [], receipts: [] }
  return json({
    campaign: {
      id: camp.id,
      name: camp.name,
      templateKey: camp.template_key,
      mode: camp.mode,
      channel: camp.channel,
      segment: camp.segment,
      fatigueDays: camp.fatigue_days,
      attributionDays: camp.attribution_days,
      smsText: camp.sms_text,
      emailSubject: camp.email_subject,
      emailIntro: camp.email_intro,
      status: camp.status,
      sentCount: camp.sent_count,
      smsSent: camp.sms_sent,
      smsFailed: camp.sms_failed,
      smsCredits: camp.sms_credits,
      emailSent: camp.email_sent,
      emailFailed: camp.email_failed,
      createdBy: camp.created_by,
      createdAt: camp.created_at,
      launchedAt: camp.launched_at,
      completedAt: camp.completed_at,
      stats: { sent: a.sent, booked: a.booked, returned: a.returned, paid: a.paid, revenue: Math.round(a.revenueCents) / 100 },
    },
    appointments: det.appointments,
    receipts: det.receipts,
    recipients: recipsQ.results.map((r) => ({
      id: r.id,
      ownerId: r.owner_id,
      ownerName: r.owner_name,
      customerNo: r.customer_no,
      mobileLocal: localMobile(r.mobile),
      email: r.email,
      petNames: r.pet_names,
      smsStatus: r.sms_status,
      smsCredits: r.sms_credits,
      smsError: r.sms_error,
      emailStatus: r.email_status,
      emailError: r.email_error,
      sentAt: r.sent_at,
    })),
  })
}
