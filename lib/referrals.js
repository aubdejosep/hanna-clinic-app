// Refer a Fur-Parent: referral code generation, SMS notifications (via Semaphore), and milestone tracking.

import { clean, cleanMultiline } from './http.js'
import { niceName, smsSafe } from './messages.js'
import { sendSms, smsReady } from './sms.js'

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

export function normalizePhMobile(raw) {
  const m = String(raw || '').replace(/[^\d+]/g, '').match(/^(?:\+?63|0)?(9\d{9})$/)
  return m ? `0${m[1]}` : null
}

function randomCode() {
  const bytes = new Uint8Array(4)
  crypto.getRandomValues(bytes)
  let s = ''
  for (let i = 0; i < 4; i++) s += ALPHABET[bytes[i] % ALPHABET.length]
  return `HANNA-${s}`
}

async function uniqueCode(env) {
  for (let i = 0; i < 8; i++) {
    const code = randomCode()
    const clash = await env.DB.prepare('SELECT id FROM referrals WHERE code = ?').bind(code).first()
    if (!clash) return code
  }
  return `HANNA-${Date.now().toString(36).slice(-4).toUpperCase()}`
}

export function buildReferredSms(ref) {
  const friend = niceName(String(ref.referred_name || '').trim().split(/\s+/)[0]) || 'Fur Parent'
  const referrer = niceName(String(ref.referrer_name || '').trim().split(/\s+/)[0]) || 'a friend'
  return smsSafe(
    `Hi ${friend}! ${referrer} referred you to Hanna Pet Wellness Center (Malate, Manila). ` +
    `Show code ${ref.code} at our clinic for 15% OFF your 1st Full Grooming OR FREE Nail Trim + Ear Cleaning w/ any paid Vaccine/Deworming/Preventive (plus our free 1st check-up)! ` +
    `Book: hannapetwellnesscenter.com/book or call 0968 661 0021.`
  )
}

export function buildReferrerRewardSms(ref, milestoneNum) {
  const referrer = niceName(String(ref.referrer_name || '').trim().split(/\s+/)[0]) || 'Fur Parent'
  const friend = niceName(String(ref.referred_name || '').trim().split(/\s+/)[0]) || 'your friend'
  const n = Number(milestoneNum || 1)
  if (n > 0 && n % 3 === 0) {
    return smsSafe(
      `Hi ${referrer}! Congrats - ${friend} was your #${n} paying referral at Hanna Pet Wellness Center! ` +
      `You unlocked 1 FREE Full Grooming (small-med; 50% off large, code ${ref.code}). ` +
      `Call (02) 8899-8194 or 0968 661 0021 to reserve your reward slot!`
    )
  }
  return smsSafe(
    `Hi ${referrer}! Great news - ${friend} completed their visit at Hanna Pet Wellness Center! ` +
    `You unlocked a FREE Deworming OR FREE Nail Trim + Ear Cleaning (Referral #${n}, code ${ref.code}). ` +
    `Show this text on your next visit. Refer 3 friends for a FREE Full Grooming! Call 0968 661 0021.`
  )
}

export function referralOut(r) {
  return {
    id: r.id,
    code: r.code,
    referrerOwnerId: r.referrer_owner_id,
    referrerName: r.referrer_name,
    referrerPhone: r.referrer_phone,
    referredOwnerId: r.referred_owner_id,
    referredName: r.referred_name,
    referredPhone: r.referred_phone,
    status: r.status,
    milestoneNum: r.milestone_num,
    rewardChoice: r.reward_choice,
    notes: r.notes,
    referredSmsId: r.referred_sms_id,
    referredSmsSentAt: r.referred_sms_sent_at,
    referredSmsError: r.referred_sms_error,
    referrerSmsId: r.referrer_sms_id,
    referrerSmsSentAt: r.referrer_sms_sent_at,
    referrerSmsError: r.referrer_sms_error,
    createdBy: r.created_by,
    createdAt: r.created_at,
    completedAt: r.completed_at,
    rewardedAt: r.rewarded_at,
  }
}

export async function listReferrals(env) {
  const { results } = await env.DB.prepare(
    `SELECT * FROM referrals ORDER BY id DESC LIMIT 200`
  ).all()
  const items = results.map(referralOut)
  const counts = {
    total: items.length,
    pending: items.filter((r) => r.status === 'pending').length,
    completed: items.filter((r) => r.status === 'completed').length,
    rewarded: items.filter((r) => r.status === 'rewarded').length,
  }
  return { ready: smsReady(env), sender: env.SEMAPHORE_SENDER_NAME || 'HANNAPETVET', counts, referrals: items }
}

export async function createReferral(env, staff, body) {
  const referrerName = clean(body?.referrerName, 80)
  const referrerPhone = normalizePhMobile(body?.referrerPhone)
  const referredName = clean(body?.referredName, 80)
  const referredPhone = normalizePhMobile(body?.referredPhone)
  const notes = cleanMultiline(body?.notes, 300) || null
  const referrerOwnerId = Number(body?.referrerOwnerId) || null
  const sendNow = body?.sendSms !== false

  if (!referrerName) throw Object.assign(new Error('Enter the referrer’s name.'), { status: 400 })
  if (!referrerPhone) throw Object.assign(new Error('Enter a valid Philippine mobile number for the referrer (e.g. 09XX XXX XXXX).'), { status: 400 })
  if (!referredName) throw Object.assign(new Error('Enter the referred friend’s name.'), { status: 400 })
  if (!referredPhone) throw Object.assign(new Error('Enter a valid Philippine mobile number for the referred friend.'), { status: 400 })
  if (referrerPhone === referredPhone) throw Object.assign(new Error('Referrer and referred friend cannot have the same mobile number.'), { status: 400 })

  const code = await uniqueCode(env)
  const row = await env.DB.prepare(
    `INSERT INTO referrals (code, referrer_owner_id, referrer_name, referrer_phone, referred_name, referred_phone, notes, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`
  ).bind(code, referrerOwnerId, referrerName, referrerPhone, referredName, referredPhone, notes, staff?.email || null).first()

  let updated = row
  if (sendNow) {
    const text = buildReferredSms(row)
    try {
      const { id: msgId } = await sendSms(env, referredPhone, text)
      updated = await env.DB.prepare(
        `UPDATE referrals SET referred_sms_id = ?, referred_sms_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), referred_sms_error = NULL WHERE id = ? RETURNING *`
      ).bind(msgId, row.id).first()
    } catch (err) {
      updated = await env.DB.prepare(
        `UPDATE referrals SET referred_sms_error = ? WHERE id = ? RETURNING *`
      ).bind(err.message || 'SMS failed', row.id).first()
    }
  }
  return referralOut(updated)
}

export async function completeReferral(env, id, { sendRewardSms = true } = {}) {
  const ref = await env.DB.prepare('SELECT * FROM referrals WHERE id = ?').bind(id).first()
  if (!ref) throw Object.assign(new Error('Referral not found.'), { status: 404 })
  if (ref.status === 'cancelled') throw Object.assign(new Error('This referral was cancelled.'), { status: 400 })

  // Count how many completed/rewarded referrals this referrer now has (including this one)
  const cntRow = await env.DB.prepare(
    `SELECT COUNT(*) AS n FROM referrals
     WHERE referrer_phone = ? AND status IN ('completed', 'rewarded') AND id != ?`
  ).bind(ref.referrer_phone, ref.id).first()
  const milestoneNum = (cntRow?.n || 0) + 1

  let updated = await env.DB.prepare(
    `UPDATE referrals
     SET status = CASE WHEN status = 'rewarded' THEN 'rewarded' ELSE 'completed' END,
         milestone_num = COALESCE(milestone_num, ?),
         completed_at = COALESCE(completed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
     WHERE id = ? RETURNING *`
  ).bind(milestoneNum, ref.id).first()

  if (sendRewardSms && !updated.referrer_sms_sent_at) {
    const text = buildReferrerRewardSms(updated, updated.milestone_num)
    try {
      const { id: msgId } = await sendSms(env, updated.referrer_phone, text)
      updated = await env.DB.prepare(
        `UPDATE referrals SET referrer_sms_id = ?, referrer_sms_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), referrer_sms_error = NULL WHERE id = ? RETURNING *`
      ).bind(msgId, ref.id).first()
    } catch (err) {
      updated = await env.DB.prepare(
        `UPDATE referrals SET referrer_sms_error = ? WHERE id = ? RETURNING *`
      ).bind(err.message || 'SMS failed', ref.id).first()
    }
  }
  return referralOut(updated)
}

export async function resendReferralSms(env, id, target) {
  const ref = await env.DB.prepare('SELECT * FROM referrals WHERE id = ?').bind(id).first()
  if (!ref) throw Object.assign(new Error('Referral not found.'), { status: 404 })

  if (target === 'referrer') {
    const text = buildReferrerRewardSms(ref, ref.milestone_num || 1)
    const { id: msgId } = await sendSms(env, ref.referrer_phone, text)
    const updated = await env.DB.prepare(
      `UPDATE referrals SET referrer_sms_id = ?, referrer_sms_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), referrer_sms_error = NULL WHERE id = ? RETURNING *`
    ).bind(msgId, ref.id).first()
    return referralOut(updated)
  }

  const text = buildReferredSms(ref)
  const { id: msgId } = await sendSms(env, ref.referred_phone, text)
  const updated = await env.DB.prepare(
    `UPDATE referrals SET referred_sms_id = ?, referred_sms_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), referred_sms_error = NULL WHERE id = ? RETURNING *`
  ).bind(msgId, ref.id).first()
  return referralOut(updated)
}
