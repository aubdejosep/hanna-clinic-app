// POST /api/campaigns/preview -> dry-run audience evaluation with safety guards & exact credit counts

import { json, fail, canManage, readJson } from '../../../lib/http.js'
import { DAILY_SMS_CAP, previewAudience, smsSentToday } from '../../../lib/campaigns.js'

export async function onRequestPost({ request, env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Campaigns are for clinic owners and admins.')
  const body = await readJson(request)
  if (!body) return fail(400, 'Send the preview options as JSON.')
  const [preview, todayUsage] = await Promise.all([
    previewAudience(env, {
      segment: body.segment,
      segmentParams: body.segmentParams,
      channel: body.channel,
      fatigueDays: body.fatigueDays,
      excludeBooked: body.excludeBooked !== false,
      smsText: body.smsText || '',
      emailSubject: body.emailSubject || '',
      emailIntro: body.emailIntro || '',
    }),
    smsSentToday(env),
  ])
  return json({ ...preview, todayUsage, dailyCap: DAILY_SMS_CAP })
}
