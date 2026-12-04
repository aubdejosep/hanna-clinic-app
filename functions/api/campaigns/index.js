// GET /api/campaigns  -> KPIs, templates, segments, and campaign list with last-touch attribution
// POST /api/campaigns -> launch a one-time SMS/Email blast to the confirmed recipient list

import { json, fail, canManage, readJson, audit } from '../../../lib/http.js'
import { smsReady } from '../../../lib/sms.js'
import {
  CAMPAIGN_SEGMENTS,
  CAMPAIGN_TEMPLATES,
  DAILY_SMS_CAP,
  computeAttribution,
  fetchSemaphoreBalance,
  launchBlast,
  smsSentToday,
} from '../../../lib/campaigns.js'

export async function onRequestGet({ env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Campaigns are for clinic owners and admins.')
  const [balance, todayUsage, attr, listQ] = await Promise.all([
    fetchSemaphoreBalance(env),
    smsSentToday(env),
    computeAttribution(env),
    env.DB.prepare(
      `SELECT id, name, template_key, mode, channel, segment, fatigue_days, attribution_days, status,
              target_count, sent_count, sms_sent, sms_failed, sms_credits, email_sent, email_failed,
              created_by, created_at, launched_at, completed_at
       FROM campaigns WHERE deleted_at IS NULL ORDER BY id DESC LIMIT 100`,
    ).all(),
  ])

  const campaigns = listQ.results.map((c) => {
    const a = attr.byCampaign[c.id] || { sent: c.sent_count || 0, booked: 0, returned: 0, paid: 0, revenueCents: 0 }
    return {
      id: c.id,
      name: c.name,
      templateKey: c.template_key,
      mode: c.mode,
      channel: c.channel,
      segment: c.segment,
      fatigueDays: c.fatigue_days,
      attributionDays: c.attribution_days,
      status: c.status,
      targetCount: c.target_count,
      sentCount: c.sent_count,
      smsSent: c.sms_sent,
      smsFailed: c.sms_failed,
      smsCredits: c.sms_credits,
      emailSent: c.email_sent,
      emailFailed: c.email_failed,
      createdBy: c.created_by,
      createdAt: c.created_at,
      launchedAt: c.launched_at,
      completedAt: c.completed_at,
      stats: {
        sent: a.sent,
        booked: a.booked,
        returned: a.returned,
        paid: a.paid,
        revenue: Math.round(a.revenueCents) / 100,
      },
    }
  })

  return json({
    ready: {
      sms: smsReady(env),
      email: !!env.RESEND_API_KEY,
      sender: env.SEMAPHORE_SENDER_NAME || 'HANNAPETVET',
    },
    balance,
    todayUsage,
    dailyCap: DAILY_SMS_CAP,
    activeAutomations: 0,
    totalRevenue: Math.round(attr.totalRevenueCents) / 100,
    segments: CAMPAIGN_SEGMENTS,
    templates: CAMPAIGN_TEMPLATES,
    campaigns,
  })
}

export async function onRequestPost({ request, env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Campaigns are for clinic owners and admins.')
  const body = await readJson(request)
  if (!body) return fail(400, 'Send the campaign details as JSON.')
  try {
    const res = await launchBlast(env, data.staff, body)
    await audit(env, data.staff.email, 'launch', 'campaign', res.id, {
      name: body.name,
      channel: body.channel,
      segment: body.segment,
      sentCount: res.sentCount,
      smsCredits: res.smsCredits,
      emailSent: res.emailSent,
    })
    return json(res, 201)
  } catch (err) {
    return fail(err.status || 500, err.message || 'Could not send the campaign.')
  }
}
