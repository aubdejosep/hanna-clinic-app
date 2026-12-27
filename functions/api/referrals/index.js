// GET /api/referrals  -> list Refer a Fur-Parent referrals & KPIs
// POST /api/referrals -> create referral, generate HANNA-XXXX code, and SMS the referred friend

import { json, fail, canManage, readJson, audit } from '../../../lib/http.js'
import { createReferral, listReferrals } from '../../../lib/referrals.js'

export async function onRequestGet({ env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Referrals are for clinic owners and admins.')
  return json(await listReferrals(env))
}

export async function onRequestPost({ request, env, data }) {
  if (!canManage(data.staff)) return fail(403, 'Referrals are for clinic owners and admins.')
  const body = await readJson(request)
  if (!body) return fail(400, 'Send the referral details as JSON.')
  try {
    const ref = await createReferral(env, data.staff, body)
    await audit(env, data.staff.email, 'create', 'referral', ref.id, {
      code: ref.code,
      referrerPhone: ref.referrerPhone,
      referredPhone: ref.referredPhone,
      smsSent: !!ref.referredSmsSentAt,
    })
    return json(ref, 201)
  } catch (err) {
    return fail(err.status || 500, err.message || 'Could not create referral.')
  }
}
