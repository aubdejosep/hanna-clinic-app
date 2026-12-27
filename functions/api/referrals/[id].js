// PATCH /api/referrals/:id -> complete visit (& SMS referrer), mark rewarded, cancel, or resend SMS

import { json, fail, canManage, readJson, audit, clean } from '../../../lib/http.js'
import { completeReferral, referralOut, resendReferralSms } from '../../../lib/referrals.js'

export async function onRequestPatch({ request, env, data, params }) {
  if (!canManage(data.staff)) return fail(403, 'Referrals are for clinic owners and admins.')
  const id = Number(params.id)
  if (!id) return fail(400, 'Invalid referral ID.')
  const body = await readJson(request)
  if (!body) return fail(400, 'Send the action as JSON.')

  try {
    if (body.action === 'complete') {
      const ref = await completeReferral(env, id, { sendRewardSms: body.sendSms !== false })
      await audit(env, data.staff.email, 'complete', 'referral', id, {
        code: ref.code,
        milestoneNum: ref.milestoneNum,
        referrerSmsSent: !!ref.referrerSmsSentAt,
      })
      return json(ref)
    }

    if (body.action === 'reward') {
      const choice = clean(body.rewardChoice, 120) || 'Reward claimed'
      const row = await env.DB.prepare(
        `UPDATE referrals SET status = 'rewarded', reward_choice = ?, rewarded_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ? RETURNING *`
      ).bind(choice, id).first()
      if (!row) return fail(404, 'Referral not found.')
      await audit(env, data.staff.email, 'reward', 'referral', id, { code: row.code, rewardChoice: choice })
      return json(referralOut(row))
    }

    if (body.action === 'cancel') {
      const row = await env.DB.prepare(
        `UPDATE referrals SET status = 'cancelled' WHERE id = ? RETURNING *`
      ).bind(id).first()
      if (!row) return fail(404, 'Referral not found.')
      await audit(env, data.staff.email, 'cancel', 'referral', id, { code: row.code })
      return json(referralOut(row))
    }

    if (body.action === 'resend_referred' || body.action === 'resend_referrer') {
      const target = body.action === 'resend_referrer' ? 'referrer' : 'referred'
      const ref = await resendReferralSms(env, id, target)
      await audit(env, data.staff.email, body.action, 'referral', id, { code: ref.code })
      return json(ref)
    }

    return fail(400, 'Unknown referral action.')
  } catch (err) {
    return fail(err.status || 500, err.message || 'Could not update referral.')
  }
}
