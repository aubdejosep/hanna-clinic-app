// Clinic Operations ▸ Campaigns (owners and admins): targeted SMS & Email blasts with
// 4-layer deceased-pet protection, lapsed-client safety guards, 14-day fatigue cooldowns,
// 200/day SMS cap, exact per-recipient GSM-7 credit counting, and last-touch attribution.

import { manilaToday } from './http.js'
import { localMobile } from './clients.js'
import { openItems } from './balances.js'
import { fillIn, niceName, petList, smsInfo, smsSafe } from './messages.js'
import { sendSms, smsReady } from './sms.js'
import { sendEmail } from './email.js'
import { clientEmail } from './client-email.js'

export const DAILY_SMS_CAP = 200
export const DEFAULT_FATIGUE_DAYS = 14
export const DEFAULT_ATTRIBUTION_DAYS = 14

const realEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e || '') && !/noemail/i.test(e)
const last10 = (m) => { const d = String(m || '').replace(/\D/g, '').slice(-10); return d.length === 10 ? d : null }
const GROOM_RE = /\bgroom/i
const GROOM_EXCLUDE_RE = /\b(nail\s*cut|anal\s*sac|ear\s*clean|tooth\s*brush)\b/i
const LARGE_BREED_RE = /\b(large|x-?large|xl|xxl|giant|golden\s*retriever|labrador|husky|german\s*shepherd|rottweiler|doberman|great\s*dane|samoyed|alaskan\s*malamute|chow\s*chow|belgian\s*malinois|saint\s*bernard|akita|boxer|cane\s*corso|mastiff|pitbull|american\s*bully)\b/i
const SPAY_NEUTER_RE = /\b(spay|neuter|castrat\w*|ovariohysterectomy|orchiectomy|kapon)\b/i
const BEREAVEMENT_RE = /\b(euthan\w*|deceased|passed\s+away|died|cremat\w*|rainbow\s+bridge|doa)\b/i

export function addDays(day, n) {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export function spanDays(a, b) {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5)
}

function manilaDayOf(iso) {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return String(iso).slice(0, 10)
  return new Date(ms + 8 * 3600e3).toISOString().slice(0, 10)
}

export const CAMPAIGN_SEGMENTS = [
  {
    key: 'grooming_comeback',
    label: 'Grooming Comeback',
    description: 'Owners whose living pet had a grooming visit between Min and Max days ago, with no grooming since.',
    defaultParams: { minDays: 30, maxDays: 365 },
    paramLabels: { minDays: 'Last groomed at least (days ago)', maxDays: 'Up to (days ago)' },
  },
  {
    key: 'barkada_groom',
    label: 'Barkada Groom (3+ Small-Med Dogs)',
    description: 'Owners with 3 or more living small-to-medium dogs on file and no grooming in the last X days.',
    defaultParams: { minDays: 30, maxDays: 365 },
    paramLabels: { minDays: 'No grooming in last (days)', maxDays: 'Active within last (days)' },
  },
  {
    key: 'spay_neuter_dental',
    label: 'Spay, Neuter & Dental Candidates',
    description: 'Active owners (seen within Max days) with a living dog or cat over 6 months old and no prior spay/neuter record.',
    defaultParams: { minDays: 0, maxDays: 180 },
    paramLabels: { maxDays: 'Visited within last (days)' },
  },
  {
    key: 'lapsed_regulars',
    label: 'Lapsed Regulars (6–18 Months)',
    description: 'Owners with 2+ visits, last seen 180–548 days ago, with at least 1 living pet. Auto-skips anyone who ignored a prior win-back.',
    defaultParams: { minDays: 180, maxDays: 548 },
    paramLabels: { minDays: 'Last visited at least (days ago)', maxDays: 'Up to (days ago)' },
  },
  {
    key: 'free_consult_unredeemed',
    label: 'Unredeemed Free Consult Sign-Ups',
    description: 'Website /free-consult sign-ups whose code has not been used or expired yet, with no booking on file.',
    defaultParams: { minDays: 1, maxDays: 30 },
    paramLabels: { minDays: 'Signed up at least (days ago)', maxDays: 'Up to (days ago)' },
  },
  {
    key: 'active_owners',
    label: 'Active Clinic Clients',
    description: 'Opted-in owners with at least 1 living pet who visited within the last X days.',
    defaultParams: { minDays: 7, maxDays: 180 },
    paramLabels: { minDays: 'Last visited at least (days ago)', maxDays: 'Up to (days ago)' },
  },
]

export const CAMPAIGN_TEMPLATES = [
  {
    key: 'jan27_refer_fur_parent',
    pill: 'Jan 2027: Refer a Fur-Parent',
    name: 'Jan 2027 Blast - Refer a Fur-Parent Launch',
    segment: 'active_owners',
    segmentParams: { minDays: 7, maxDays: 365 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 30,
    scheduleHint: 'Invites existing clients to refer new paying fur parents. When a client replies or messages with a friend’s name & mobile, log it in the Refer a Fur-Parent (SMS) tab to text them their HANNA-XXXX code.',
    smsText: 'Hi {first_name}! Refer a friend to Hanna Pet: get FREE Deworming or Nail+Ear Trim (3rd ref=FREE Groom!). See perks: hannapetwellnesscenter.com/promos',
    emailSubject: 'Refer a Fur-Parent & earn FREE perks at Hanna Pet Wellness Center',
    emailIntro: "Happy New Year! Share Hanna Pet Wellness Center with a fellow fur parent this 2027: your new paying friend gets 15% off their 1st Full Grooming OR a FREE Nail Trim + Ear Cleaning with any paid vet visit (on top of our free 1st check-up), and you unlock FREE Deworming or FREE Nail Trim + Ear Cleaning! Every 3rd paying referral unlocks 1 FREE Full Grooming (small-med; 50% off large). Reply or message us your friend's name & mobile so we can text them their HANNA-XXXX code — full details at hannapetwellnesscenter.com/promos.",
  },
  {
    key: 'jan27_paw_pass',
    pill: 'Jan 2027: 2027 Paw-Pass Card',
    name: 'Jan 2027 Blast - 2027 Paw-Pass 8-Stamp Card',
    segment: 'grooming_comeback',
    segmentParams: { minDays: 21, maxDays: 365 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 30,
    scheduleHint: 'Great for grooming & regular clients. Highlights the 8-stamp Paw-Pass (P500+ qualifying paid visit) and Double-Stamp Bonus when pairing Grooming + Vet/Preventive.',
    smsText: 'Hi {first_name}! Get your 2027 Paw-Pass at Hanna Pet: 8 stamps=FREE Groom (#4=FREE perk, Groom+Vet=2 stamps). Call (02) 8899-8194 or 0968 661 0021.',
    emailSubject: 'Your 2027 Paw-Pass Loyalty Card is here for {pets}!',
    emailIntro: "Ask our front desk for your physical 2027 Paw-Pass card on {pets}'s next visit! Earn 1 stamp per qualifying P500+ paid visit (Full Grooming, Vaccines, Deworming, Tick/Flea/Heartworm Preventives, Consults, Dental, or Surgery) — or earn 2 stamps (Double-Stamp Bonus) when you pair Full Grooming + any Vet or Preventive service on the same visit. Stamp #4 unlocks FREE Nail Trim + Ear Cleaning or FREE Deworming, and Stamp #8 unlocks FREE Full Grooming (small-med; 50% off large) or 50% OFF any Preventive, Dental, or Vet Package. Call (02) 8899-8194 or 0968 661 0021 for grooming, or view full terms at hannapetwellnesscenter.com/promos.",
  },
  {
    key: 'jan27_booklet_review',
    pill: 'Jan 2027: FREE Booklet Review',
    name: 'Jan 2027 Blast - FREE 2027 Wellness & Booklet Review',
    segment: 'active_owners',
    segmentParams: { minDays: 30, maxDays: 365 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 30,
    scheduleHint: 'Available all January 2027 for apparently healthy pets paired with a paid Vaccine, Deworming, Tick/Flea Preventive, or Full Grooming. Includes a 20% Off Dental or Spay/Neuter 30-day follow-up voucher.',
    smsText: 'Hi {first_name}! Jan 2027: FREE Vaccine Booklet Review w/ any paid Vax, Deworm, Preventive or Groom at Hanna Pet! Book: hannapetwellnesscenter.com/book',
    emailSubject: 'Start 2027 right: FREE Wellness & Vaccine Booklet Review for {pets}',
    emailIntro: "Bring {pets}'s vaccine booklet this January 2027 for a FREE 5-10 minute Preventive Wellness & Vaccine Booklet Review when paired with any paid Vaccine, Deworming, Tick/Flea Preventive, or Full Grooming visit (apparently healthy pets only; sick-pet consults & labs billed at regular rates). Plus, unlock a 20% Off follow-up voucher for Dental Prophylaxis or Spay/Neuter scheduled within 30 days! Book online at hannapetwellnesscenter.com/book or call (02) 8899-8194 / 0968 661 0021 for grooming.",
  },
  {
    key: 'dec_groom_protect',
    pill: 'Dec: Groom + Protect (Wed-Sun)',
    name: 'Dec Blast - Groom + Protect (Wed-Sun)',
    segment: 'grooming_comeback',
    segmentParams: { minDays: 30, maxDays: 365 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 14,
    scheduleHint: 'Groom + Protect is Wed-Sun only. Best sent Tue afternoon or Wed morning so clients book midweek slots before weekends fill up.',
    smsText: "Hi {first_name}! Get 20% off {pets}'s groom when you add a vaccine, deworming or preventive (Wed-Sun thru Dec 31). Call (02) 8899-8194 or 0968 661 0021.",
    emailSubject: "Get 20% off {pets}'s grooming this December (Wed-Sun)",
    emailIntro: "Get 20% off {pets}'s grooming when you add a vaccine, deworming, or tick/flea preventive! Available every Wednesday to Sunday through Dec 31 at Hanna Pet Wellness Center (20% discount applies to grooming only). Call (02) 8899-8194 or 0968 661 0021 to book your grooming slot.",
  },
  {
    key: 'dec_barkada_groom',
    pill: 'Dec: Barkada Groom (3+ Pets)',
    name: 'Dec Blast - Barkada Groom (3rd Pet 50% Off)',
    segment: 'barkada_groom',
    segmentParams: { minDays: 30, maxDays: 365 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 14,
    scheduleHint: 'Applies to small-to-medium breeds only (3 pets, same owner, same day). Consider sending Mon-Thu to pace groomer slots.',
    smsText: 'Hi {first_name}! Barkada Groom thru Dec 31: 3rd pet 50% off (small-med breeds, same day) at Hanna Pet! Call (02) 8899-8194 or 0968 661 0021.',
    emailSubject: 'Barkada Groom: 3rd pet 50% off grooming this December',
    emailIntro: 'Have a full fur family? Bring 3 small-to-medium pets on the same day through Dec 31 and get 50% off grooming for the 3rd pet at Hanna Pet Wellness Center. Call (02) 8899-8194 or 0968 661 0021 to reserve your grooming slots.',
  },
  {
    key: 'dec_spay_dental',
    pill: 'Dec: Spay / Neuter / Dental',
    name: 'Dec Blast - 50% Off Spay, Neuter & Dental',
    segment: 'spay_neuter_dental',
    segmentParams: { minDays: 0, maxDays: 180 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 30,
    scheduleHint: '50% off applies to the procedure fee only (excludes anesthesia, blood tests, vaccines, and meds). Uses a 30-day attribution window.',
    smsText: 'Hi {first_name}! Dec promo at Hanna Pet: 50% off Spay, Neuter or Dental procedure (procedure only) thru Dec 31. Book: hannapetwellnesscenter.com/book',
    emailSubject: 'December Promo: 50% off Spay, Neuter & Dental Prophylaxis',
    emailIntro: 'Through Dec 31, enjoy 50% off Spay, Neuter, or Dental Prophylaxis (procedure fee only; excludes anesthesia, blood tests, and medications) for {pets} at Hanna Pet Wellness Center.',
  },
  {
    key: 'dec_lapsed_winback',
    pill: 'Dec: Lapsed Regulars Win-Back',
    name: 'Dec Blast - Lapsed Regulars Win-Back',
    segment: 'lapsed_regulars',
    segmentParams: { minDays: 180, maxDays: 548 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 30,
    scheduleHint: 'One-strike rule active: only targets 2+ visit regulars last seen 6-18 months ago who have not been sent an unanswered win-back.',
    smsText: 'Hi {first_name}, we miss {pets} at Hanna Pet! Hope all is well. Enjoy our Dec grooming & wellness promos thru Dec 31. Book: hannapetwellnesscenter.com/book',
    emailSubject: 'We miss {pets} at Hanna Pet Wellness Center',
    emailIntro: "It's been a while since we last saw {pets} and we hope you're all doing well! If they're due for grooming, a check-up, or vaccines, our December promos run through Dec 31.",
  },
  {
    key: 'dec_free_consult',
    pill: 'Dec: Unredeemed Free Consult',
    name: 'Dec Blast - Unredeemed Free Consult Reminder',
    segment: 'free_consult_unredeemed',
    segmentParams: { minDays: 1, maxDays: 30 },
    channel: 'both',
    fatigueDays: 14,
    attributionDays: 14,
    scheduleHint: 'Targets website /free-consult sign-ups whose code is still unused and not expired.',
    smsText: 'Hi {first_name}! Your Free Consult for {pets} at Hanna Pet is still ready to use. Book your visit here: hannapetwellnesscenter.com/book or 0916 415 8426',
    emailSubject: "Your Free Consultation for {pets} is still ready",
    emailIntro: "Just a friendly reminder that your Free Consultation for {pets} at Hanna Pet Wellness Center is still available. Book a time online whenever you're ready to visit.",
  },
]

export function renderRecipientCopy({ smsText, emailSubject, emailIntro }, { ownerName, pets }) {
  const firstName = niceName(String(ownerName || '').trim().split(/\s+/)[0]) || 'there'
  const petText = petList(Array.isArray(pets) ? pets : String(pets || '').split(',').map((s) => s.trim())) || 'your pet'
  const vars = { first_name: firstName, pets: petText }
  const renderedSms = smsSafe(fillIn(smsText || '', vars)).trim()
  const info = smsInfo(renderedSms)
  const renderedSubject = fillIn(emailSubject || '', vars).trim()
  const renderedIntro = fillIn(emailIntro || '', vars).trim()
  return { firstName, petText, sms: renderedSms, smsInfo: info, emailSubject: renderedSubject, emailIntro: renderedIntro }
}

export function buildCampaignEmail({ subject, intro, firstName, pets, useBookLink = true }) {
  return clientEmail({
    subject,
    intro,
    firstName,
    details: [
      ['Pets', pets],
      useBookLink
        ? ['Book Online', 'hannapetwellnesscenter.com/book']
        : ['Call to Book', '(02) 8899-8194 · 0968 661 0021'],
    ],
    note: "Prefer not to receive clinic promos? Just reply to this email or message us on Messenger and we'll take you off the list.",
  })
}

export async function smsSentToday(env, today = manilaToday()) {
  const startUtc = new Date(`${today}T00:00:00+08:00`).toISOString()
  const endUtc = new Date(`${addDays(today, 1)}T00:00:00+08:00`).toISOString()
  const row = await env.DB.prepare(
    `SELECT COALESCE(SUM(sms_credits), 0) AS credits, COUNT(*) AS texts
     FROM campaign_recipients
     WHERE sms_status = 'sent' AND sent_at >= ? AND sent_at < ?`,
  ).bind(startUtc, endUtc).first().catch(() => ({ credits: 0, texts: 0 }))
  return { texts: Number(row?.texts || 0), credits: Number(row?.credits || 0) }
}

export async function fetchSemaphoreBalance(env) {
  if (!env.SEMAPHORE_API_KEY) return null
  const base = env.SEMAPHORE_API_URL ? env.SEMAPHORE_API_URL.replace(/\/messages$/, '') : 'https://api.semaphore.co/api/v4'
  const res = await fetch(`${base}/account?apikey=${encodeURIComponent(env.SEMAPHORE_API_KEY)}`).catch(() => null)
  if (!res?.ok) return null
  const body = await res.json().catch(() => null)
  return body && body.credit_balance != null ? Number(body.credit_balance) : null
}

// Evaluates an audience segment with all safety guards and returns the reviewable recipient list.
export async function previewAudience(env, {
  segment = 'grooming_comeback',
  segmentParams = {},
  channel = 'sms',
  fatigueDays = DEFAULT_FATIGUE_DAYS,
  excludeBooked = true,
  smsText = '',
  emailSubject = '',
  emailIntro = '',
  today = manilaToday(),
} = {}) {
  const segDef = CAMPAIGN_SEGMENTS.find((s) => s.key === segment) || CAMPAIGN_SEGMENTS[0]
  const params = { ...segDef.defaultParams, ...(segmentParams || {}) }
  const minDays = Math.max(0, Number(params.minDays ?? 0))
  const maxDays = Math.max(minDays, Number(params.maxDays ?? 365))
  const fDays = Math.max(0, Math.min(90, Number(fatigueDays ?? DEFAULT_FATIGUE_DAYS)))
  const fatigueSinceIso = new Date(Date.parse(`${today}T00:00:00+08:00`) - fDays * 864e5).toISOString()
  const reminderBufferIso = new Date(Date.now() - 48 * 3600e3).toISOString()
  const bereavementCutoff = addDays(today, -90)
  const upcomingCutoff = addDays(today, 14)
  const recentVisitCutoff = addDays(today, -7)
  const voidCutoff = addDays(today, -90)
  const lapsedStrikeIso = new Date(Date.parse(`${today}T00:00:00+08:00`) - 180 * 864e5).toISOString()

  const suppressed = {
    noContact: 0,
    optedOut: 0,
    deceasedOrNoPet: 0,
    bereaved: 0,
    fatigue: 0,
    alreadyBooked: 0,
    lapsedOneStrike: 0,
    duplicateMobile: 0,
  }

  // Pull shared clinic context needed for all guards
  const [
    recentCampaignsQ,
    recentRemindersQ,
    upcomingQ,
    recentVisitsQ,
    voidsQ,
    openInboxQ,
    pastBlastStatsQ,
  ] = await env.DB.batch([
    env.DB.prepare(`SELECT owner_id, mobile FROM campaign_recipients
      WHERE (sms_status = 'sent' OR email_status = 'sent') AND sent_at >= ?`).bind(fatigueSinceIso),
    env.DB.prepare(`SELECT owner_id, to_addr FROM message_log
      WHERE status = 'sent' AND created_at >= ?`).bind(reminderBufferIso),
    env.DB.prepare(`SELECT DISTINCT owner_id FROM appointments
      WHERE deleted_at IS NULL AND status IN ('accepted', 'pending') AND day >= ? AND day <= ?`).bind(today, upcomingCutoff),
    env.DB.prepare(`SELECT DISTINCT owner_id FROM appointments
      WHERE deleted_at IS NULL AND status IN ('arrived', 'started', 'inpatient', 'dispense', 'completed') AND day >= ? AND day <= ?`).bind(recentVisitCutoff, today),
    env.DB.prepare(`SELECT DISTINCT a.owner_id FROM payments p JOIN appointments a ON a.id = p.appointment_id
      WHERE p.voided_at IS NOT NULL AND p.day >= ?
      UNION SELECT DISTINCT owner_id FROM sales WHERE voided_at IS NOT NULL AND owner_id IS NOT NULL AND day >= ?`).bind(voidCutoff, voidCutoff),
    env.DB.prepare(`SELECT DISTINCT owner_id FROM inbox_threads WHERE status = 'open' AND owner_id IS NOT NULL`),
    env.DB.prepare(`SELECT r.owner_id, c.segment, r.sent_at
      FROM campaign_recipients r JOIN campaigns c ON c.id = r.campaign_id
      WHERE r.owner_id IS NOT NULL AND (r.sms_status = 'sent' OR r.email_status = 'sent') AND c.deleted_at IS NULL`),
  ])

  const fatiguedOwners = new Set()
  const fatiguedMobiles = new Set()
  for (const r of recentCampaignsQ.results) {
    if (r.owner_id) fatiguedOwners.add(r.owner_id)
    const m = last10(r.mobile)
    if (m) fatiguedMobiles.add(m)
  }
  for (const r of recentRemindersQ.results) {
    if (r.owner_id) fatiguedOwners.add(r.owner_id)
    const m = last10(r.to_addr)
    if (m) fatiguedMobiles.add(m)
  }
  const upcomingOwners = new Set(upcomingQ.results.map((r) => r.owner_id))
  const recentVisitOwners = new Set(recentVisitsQ.results.map((r) => r.owner_id))
  const frictionOwners = new Set([
    ...voidsQ.results.map((r) => r.owner_id),
    ...openInboxQ.results.map((r) => r.owner_id),
  ])

  // Special segment: Website Free Consult Sign-Ups (from env.LEADS)
  if (segment === 'free_consult_unredeemed') {
    if (!env.LEADS) {
      return { segment, recipients: [], suppressed, warning: 'Website leads database (LEADS) is not linked in this environment.' }
    }
    const minCreated = new Date(Date.parse(`${today}T23:59:59+08:00`) - maxDays * 864e5).toISOString()
    const maxCreated = new Date(Date.parse(`${today}T23:59:59+08:00`) - minDays * 864e5).toISOString()
    const nowIso = new Date().toISOString()
    const { results: leads } = await env.LEADS.prepare(
      `SELECT code, created_at, expires_at, owner_name, mobile, email, pet_name, species, marketing_consent
       FROM free_consult_signups
       WHERE deleted_at IS NULL AND used_at IS NULL AND expires_at > ? AND created_at >= ? AND created_at <= ?
       ORDER BY created_at DESC`,
    ).bind(nowIso, minCreated, maxCreated).all().catch(() => ({ results: [] }))

    // Group multi-pet sign-ups by mobile/email
    const grouped = new Map()
    for (const l of leads) {
      const m10 = last10(l.mobile)
      const em = realEmail(l.email) ? String(l.email).toLowerCase() : null
      const key = m10 || em || l.code
      if (!grouped.has(key)) grouped.set(key, { code: l.code, ownerName: l.owner_name, mobile: l.mobile, email: em, createdAt: l.created_at, expiresAt: l.expires_at, pets: [] })
      const g = grouped.get(key)
      if (l.pet_name && !g.pets.includes(l.pet_name)) g.pets.push(l.pet_name)
    }

    // Match against existing owners by mobile/email to check bookings & opt-out
    const ownersQ = await env.DB.prepare('SELECT id, customer_no, mobile, email, marketing_consent FROM owners WHERE deleted_at IS NULL').all()
    const ownerByMob = new Map()
    const ownerByEmail = new Map()
    for (const o of ownersQ.results) {
      const m = last10(o.mobile)
      if (m && !ownerByMob.has(m)) ownerByMob.set(m, o)
      if (o.email && !ownerByEmail.has(o.email.toLowerCase())) ownerByEmail.set(o.email.toLowerCase(), o)
    }

    const recipients = []
    const seenMob = new Set()
    for (const g of grouped.values()) {
      const m10 = last10(g.mobile)
      const matched = (m10 && ownerByMob.get(m10)) || (g.email && ownerByEmail.get(g.email)) || null
      if (matched && !matched.marketing_consent) { suppressed.optedOut++; continue }
      if (excludeBooked && matched && (upcomingOwners.has(matched.id) || recentVisitOwners.has(matched.id))) { suppressed.alreadyBooked++; continue }
      if ((matched && fatiguedOwners.has(matched.id)) || (m10 && fatiguedMobiles.has(m10))) { suppressed.fatigue++; continue }
      const hasSms = !!m10
      const hasEmail = !!g.email
      if ((channel === 'sms' && !hasSms) || (channel === 'email' && !hasEmail) || (channel === 'both' && !hasSms && !hasEmail)) {
        suppressed.noContact++; continue
      }
      if (m10 && seenMob.has(m10)) { suppressed.duplicateMobile++; continue }
      if (m10) seenMob.add(m10)

      const rendered = renderRecipientCopy({ smsText, emailSubject, emailIntro }, { ownerName: g.ownerName, pets: g.pets })
      recipients.push({
        key: matched ? `owner:${matched.id}` : `lead:${g.code}`,
        ownerId: matched?.id || null,
        leadKey: `fc:${g.code}`,
        customerNo: matched?.customer_no || 'Lead',
        ownerName: g.ownerName,
        mobile: m10 ? `+63${m10}` : null,
        mobileLocal: m10 ? localMobile(`+63${m10}`) : null,
        email: g.email,
        pets: g.pets,
        petNames: rendered.petText,
        lastVisit: manilaDayOf(g.createdAt),
        visits: 0,
        warnings: [],
        defaultSelected: true,
        canSms: hasSms && (channel === 'sms' || channel === 'both'),
        canEmail: hasEmail && (channel === 'email' || channel === 'both'),
        smsText: rendered.sms,
        smsChars: rendered.smsInfo.length,
        smsParts: rendered.smsInfo.parts,
        smsSpecial: rendered.smsInfo.special,
      })
    }
    return { segment, recipients, suppressed }
  }

  // Standard clinic segments: load owners, pets, visits, grooming items, bereavement signals
  const [ownersQ, petsQ, visitsQ, groomQ, spayQ, keywordNotesQ] = await env.DB.batch([
    env.DB.prepare(`SELECT id, customer_no, full_name, mobile, email, marketing_consent, notes
      FROM owners WHERE deleted_at IS NULL`),
    env.DB.prepare(`SELECT id, owner_id, name, species, breed, birthdate, deceased_on, notes
      FROM pets WHERE deleted_at IS NULL`),
    env.DB.prepare(`SELECT owner_id, day FROM medical_records WHERE deleted_at IS NULL AND booking_only = 0 AND day <= ?1
      UNION SELECT owner_id, day FROM appointments WHERE status = 'completed' AND deleted_at IS NULL AND day <= ?1`).bind(today),
    env.DB.prepare(`SELECT owner_id, MAX(day) AS last_groom FROM (
        SELECT a.owner_id, a.day
        FROM appointment_items i JOIN appointments a ON a.id = i.appointment_id
        WHERE i.deleted_at IS NULL AND a.deleted_at IS NULL AND a.status = 'completed'
          AND (lower(i.name) LIKE '%groom%' OR lower(COALESCE(i.detail,'')) LIKE '%groom%'
            OR lower(i.name) LIKE '%bath%' OR lower(i.name) LIKE '%blowdry%' OR lower(i.name) LIKE '%haircut%')
        UNION ALL
        SELECT a.owner_id, a.day
        FROM appointments a
        WHERE a.deleted_at IS NULL AND a.status = 'completed'
          AND (lower(COALESCE(a.reason,'')) LIKE '%groom%' OR lower(COALESCE(a.reason,'')) LIKE '%bath%')
        UNION ALL
        SELECT mr.owner_id, mr.day
        FROM medical_entries me JOIN medical_records mr ON mr.id = me.record_id
        WHERE me.deleted_at IS NULL AND mr.deleted_at IS NULL AND mr.booking_only = 0
          AND (lower(COALESCE(me.items,'')) LIKE '%groom%' OR lower(COALESCE(me.title,'')) LIKE '%groom%'
            OR lower(COALESCE(me.description,'')) LIKE '%groom%' OR lower(COALESCE(me.items,'')) LIKE '%bath%')
      ) GROUP BY owner_id`),
    env.DB.prepare(`SELECT DISTINCT pet_id FROM (
        SELECT a.pet_id FROM appointment_items i JOIN appointments a ON a.id = i.appointment_id
        WHERE i.deleted_at IS NULL AND a.deleted_at IS NULL AND a.status = 'completed'
          AND (lower(i.name) LIKE '%spay%' OR lower(i.name) LIKE '%neuter%' OR lower(i.name) LIKE '%castrat%' OR lower(i.name) LIKE '%kapon%')
        UNION
        SELECT pet_id FROM medical_entries
        WHERE deleted_at IS NULL AND (
          lower(COALESCE(title,'')) LIKE '%spay%' OR lower(COALESCE(title,'')) LIKE '%neuter%' OR lower(COALESCE(title,'')) LIKE '%kapon%'
          OR lower(COALESCE(description,'')) LIKE '%spayed%' OR lower(COALESCE(description,'')) LIKE '%neutered%'
        )
      )`),
    env.DB.prepare(`SELECT DISTINCT owner_id FROM (
        SELECT owner_id FROM appointments WHERE deleted_at IS NULL AND cancel_reason IS NOT NULL AND (
          lower(cancel_reason) LIKE '%deceased%' OR lower(cancel_reason) LIKE '%passed%' OR lower(cancel_reason) LIKE '%died%' OR lower(cancel_reason) LIKE '%euthan%'
        )
        UNION
        SELECT mr.owner_id FROM medical_entries me JOIN medical_records mr ON mr.id = me.record_id
        WHERE me.deleted_at IS NULL AND mr.deleted_at IS NULL AND me.day >= ? AND (
          lower(COALESCE(me.title,'')) LIKE '%euthan%' OR lower(COALESCE(me.title,'')) LIKE '%deceased%' OR lower(COALESCE(me.title,'')) LIKE '%cremat%'
          OR lower(COALESCE(me.description,'')) LIKE '%euthan%' OR lower(COALESCE(me.description,'')) LIKE '%passed away%' OR lower(COALESCE(me.description,'')) LIKE '%deceased%'
        )
      )`).bind(addDays(today, -365)),
  ])

  const livingPetsByOwner = new Map()
  const bereavedOwners = new Set()
  const bereavementNoteOwners = new Set(keywordNotesQ.results.map((r) => r.owner_id))
  for (const p of petsQ.results) {
    if (p.deceased_on) {
      if (p.deceased_on >= bereavementCutoff) bereavedOwners.add(p.owner_id)
      continue
    }
    if (p.notes && BEREAVEMENT_RE.test(p.notes)) bereavementNoteOwners.add(p.owner_id)
    if (!livingPetsByOwner.has(p.owner_id)) livingPetsByOwner.set(p.owner_id, [])
    livingPetsByOwner.get(p.owner_id).push(p)
  }

  const visitDaysByOwner = new Map()
  for (const v of visitsQ.results) {
    if (!visitDaysByOwner.has(v.owner_id)) visitDaysByOwner.set(v.owner_id, [])
    visitDaysByOwner.get(v.owner_id).push(v.day)
  }
  for (const list of visitDaysByOwner.values()) list.sort()

  const lastGroomByOwner = new Map(groomQ.results.map((r) => [r.owner_id, r.last_groom]))
  const spayedPets = new Set(spayQ.results.map((r) => r.pet_id))

  // Past blast history for one-strike lapsed rule & unresponsive suppression
  const blastsByOwner = new Map()
  for (const b of pastBlastStatsQ.results) {
    if (!blastsByOwner.has(b.owner_id)) blastsByOwner.set(b.owner_id, [])
    blastsByOwner.get(b.owner_id).push(b)
  }

  const sixMonthsAgo = addDays(today, -180)
  const candidates = []

  for (const o of ownersQ.results) {
    if (o.notes && BEREAVEMENT_RE.test(o.notes)) bereavementNoteOwners.add(o.id)
    const living = livingPetsByOwner.get(o.id) || []
    const days = visitDaysByOwner.get(o.id) || []
    const lastVisit = days.length ? days[days.length - 1] : null
    const visits = days.length

    // Segment matching (before counting suppressions so suppression counts reflect this segment)
    let matchedPets = living
    let matchesSegment = false

    if (segment === 'grooming_comeback') {
      const lg = lastGroomByOwner.get(o.id)
      if (lg) {
        const g = spanDays(lg, today)
        if (g >= minDays && g <= maxDays) matchesSegment = true
      }
    } else if (segment === 'barkada_groom') {
      const smallMedDogs = living.filter((p) => p.species === 'dog' && !LARGE_BREED_RE.test(p.breed || ''))
      if (smallMedDogs.length >= 3) {
        const lg = lastGroomByOwner.get(o.id)
        const groomOk = !lg || spanDays(lg, today) >= minDays
        const activeOk = !lastVisit || spanDays(lastVisit, today) <= maxDays
        if (groomOk && activeOk) {
          matchesSegment = true
          matchedPets = smallMedDogs
        }
      }
    } else if (segment === 'spay_neuter_dental') {
      if (lastVisit && spanDays(lastVisit, today) <= maxDays) {
        const eligiblePets = living.filter((p) => (p.species === 'dog' || p.species === 'cat') && !spayedPets.has(p.id) && (!p.birthdate || p.birthdate <= sixMonthsAgo))
        if (eligiblePets.length) {
          matchesSegment = true
          matchedPets = eligiblePets
        }
      }
    } else if (segment === 'lapsed_regulars') {
      if (visits >= 2 && lastVisit) {
        const g = spanDays(lastVisit, today)
        if (g >= minDays && g <= maxDays) matchesSegment = true
      }
    } else if (segment === 'active_owners') {
      if (lastVisit) {
        const g = spanDays(lastVisit, today)
        if (g >= minDays && g <= maxDays) matchesSegment = true
      }
    }

    if (!matchesSegment) continue

    // Layer 1 & 2: Deceased pets & 90-day bereavement shield
    if (!living.length) { suppressed.deceasedOrNoPet++; continue }
    if (bereavedOwners.has(o.id)) { suppressed.bereaved++; continue }

    // Consent check
    if (!o.marketing_consent) { suppressed.optedOut++; continue }

    // Already booked / visited recently
    if (excludeBooked && (upcomingOwners.has(o.id) || recentVisitOwners.has(o.id))) {
      suppressed.alreadyBooked++; continue
    }

    // Fatigue guard
    const m10 = last10(o.mobile)
    if (fatiguedOwners.has(o.id) || (m10 && fatiguedMobiles.has(m10))) {
      suppressed.fatigue++; continue
    }

    // One-strike lapsed rule & unresponsive suppression (2+ blasts with 0 visits since first blast)
    const past = blastsByOwner.get(o.id) || []
    if (past.length) {
      const sortedPast = [...past].sort((a, b) => String(a.sent_at).localeCompare(String(b.sent_at)))
      const firstBlastDay = manilaDayOf(sortedPast[0].sent_at)
      const visitedAfterFirst = lastVisit && firstBlastDay && lastVisit > firstBlastDay
      if (past.length >= 2 && !visitedAfterFirst) {
        suppressed.lapsedOneStrike++; continue
      }
      if (segment === 'lapsed_regulars') {
        const recentWinback = sortedPast.find((b) => b.segment === 'lapsed_regulars' && b.sent_at >= lapsedStrikeIso)
        if (recentWinback && (!lastVisit || lastVisit <= manilaDayOf(recentWinback.sent_at))) {
          suppressed.lapsedOneStrike++; continue
        }
      }
    }

    // Channel contactability
    const em = realEmail(o.email) ? o.email.toLowerCase() : null
    const hasSms = !!m10
    const hasEmail = !!em
    if ((channel === 'sms' && !hasSms) || (channel === 'email' && !hasEmail) || (channel === 'both' && !hasSms && !hasEmail)) {
      suppressed.noContact++; continue
    }

    candidates.push({ o, m10, em, hasSms, hasEmail, matchedPets, lastVisit, visits })
  }

  // Open balances check in one batch for matched candidates
  const openBalanceOwners = new Set()
  if (candidates.length) {
    const ids = candidates.map((c) => c.o.id)
    const items = await openItems(env, { ownerIds: ids }).catch(() => [])
    for (const it of items) if (it.left > 0) openBalanceOwners.add(it.ownerId)
  }

  // Deduplicate by mobile (keep owner with most visits / most recent visit first)
  candidates.sort((a, b) => (b.visits - a.visits) || String(b.lastVisit || '').localeCompare(String(a.lastVisit || '')))
  const seenMob = new Set()
  const recipients = []
  for (const c of candidates) {
    if (c.m10 && seenMob.has(c.m10)) { suppressed.duplicateMobile++; continue }
    if (c.m10) seenMob.add(c.m10)

    const warnings = []
    if (bereavementNoteOwners.has(c.o.id)) warnings.push({ code: 'check_pet_status', label: 'Check Pet Status' })
    if (openBalanceOwners.has(c.o.id)) warnings.push({ code: 'open_balance', label: 'Open Balance' })
    if (frictionOwners.has(c.o.id)) warnings.push({ code: 'check_history', label: 'Check History' })

    const petNamesArr = c.matchedPets.map((p) => p.name)
    const rendered = renderRecipientCopy({ smsText, emailSubject, emailIntro }, { ownerName: c.o.full_name, pets: petNamesArr })

    recipients.push({
      key: `owner:${c.o.id}`,
      ownerId: c.o.id,
      leadKey: null,
      customerNo: c.o.customer_no,
      ownerName: c.o.full_name,
      mobile: c.m10 ? `+63${c.m10}` : null,
      mobileLocal: c.m10 ? localMobile(`+63${c.m10}`) : null,
      email: c.em,
      pets: petNamesArr,
      petNames: rendered.petText,
      lastVisit: c.lastVisit,
      visits: c.visits,
      warnings,
      defaultSelected: warnings.length === 0,
      canSms: c.hasSms && (channel === 'sms' || channel === 'both'),
      canEmail: c.hasEmail && (channel === 'email' || channel === 'both'),
      smsText: rendered.sms,
      smsChars: rendered.smsInfo.length,
      smsParts: rendered.smsInfo.parts,
      smsSpecial: rendered.smsInfo.special,
    })
  }

  return { segment, recipients, suppressed }
}

// Last-touch attribution across all non-deleted campaigns.
// Excludes pre-existing bookings (created before sent_at) and balance settlements (payments.kind = 'balance').
export async function computeAttribution(env, { includeDetails = false } = {}) {
  const [campsQ, recipsQ] = await env.DB.batch([
    env.DB.prepare('SELECT id, attribution_days FROM campaigns WHERE deleted_at IS NULL'),
    env.DB.prepare(`SELECT id, campaign_id, owner_id, mobile, sent_at
      FROM campaign_recipients
      WHERE (sms_status = 'sent' OR email_status = 'sent') AND sent_at IS NOT NULL`),
  ])
  const windowByCamp = new Map(campsQ.results.map((c) => [c.id, Number(c.attribution_days || DEFAULT_ATTRIBUTION_DAYS)]))
  const stats = {}
  const detailsByCampaign = {}
  for (const c of campsQ.results) {
    stats[c.id] = { sent: 0, booked: 0, returned: 0, paid: 0, revenueCents: 0, bookedOwners: new Set(), returnedOwners: new Set(), paidOwners: new Set() }
    if (includeDetails) detailsByCampaign[c.id] = { appointments: [], receipts: [] }
  }
  if (!recipsQ.results.length) return { byCampaign: {}, totalRevenueCents: 0, detailsByCampaign }

  // Resolve any lead-only recipients to owner_id by mobile if they subsequently registered
  const leadMobiles = [...new Set(recipsQ.results.filter((r) => !r.owner_id && r.mobile).map((r) => last10(r.mobile)).filter(Boolean))]
  const mobToOwner = new Map()
  for (let i = 0; i < leadMobiles.length; i += 50) {
    const part = leadMobiles.slice(i, i + 50)
    const { results } = await env.DB.prepare(
      `SELECT id, substr(mobile, -10) AS m FROM owners WHERE deleted_at IS NULL AND substr(mobile, -10) IN (${part.map(() => '?').join(',')})`,
    ).bind(...part).all()
    for (const o of results) if (!mobToOwner.has(o.m)) mobToOwner.set(o.m, o.id)
  }

  const touchesByOwner = new Map()
  let earliestSent = null
  for (const r of recipsQ.results) {
    if (stats[r.campaign_id]) stats[r.campaign_id].sent++
    const oid = r.owner_id || (r.mobile ? mobToOwner.get(last10(r.mobile)) : null)
    if (!oid || !windowByCamp.has(r.campaign_id)) continue
    if (!earliestSent || r.sent_at < earliestSent) earliestSent = r.sent_at
    if (!touchesByOwner.has(oid)) touchesByOwner.set(oid, [])
    touchesByOwner.get(oid).push({ campaignId: r.campaign_id, sentAt: r.sent_at, windowDays: windowByCamp.get(r.campaign_id) })
  }
  for (const list of touchesByOwner.values()) list.sort((a, b) => a.sentAt.localeCompare(b.sentAt))

  const ownerIds = [...touchesByOwner.keys()]
  if (!ownerIds.length || !earliestSent) {
    const byCampaign = Object.fromEntries(Object.entries(stats).map(([id, s]) => [id, { sent: s.sent, booked: 0, returned: 0, paid: 0, revenueCents: 0 }]))
    return { byCampaign, totalRevenueCents: 0, detailsByCampaign }
  }

  const earliestDay = manilaDayOf(earliestSent)
  const appts = []
  const apptPayments = []
  const walkinSales = []

  for (let i = 0; i < ownerIds.length; i += 50) {
    const part = ownerIds.slice(i, i + 50)
    const ph = part.map(() => '?').join(',')
    const [aQ, pQ, sQ] = await env.DB.batch([
      includeDetails
        ? env.DB.prepare(`SELECT a.id, a.owner_id, o.full_name AS owner_name, a.pet_id, pt.name AS pet_name,
            a.day, a.time, a.status, a.kind, a.source, a.reason, a.booked_by_name, a.created_at, a.checked_in_at
            FROM appointments a
            JOIN owners o ON o.id = a.owner_id
            LEFT JOIN pets pt ON pt.id = a.pet_id
            WHERE a.deleted_at IS NULL AND a.status NOT IN ('cancelled', 'no_show')
              AND a.owner_id IN (${ph}) AND a.day >= ?`).bind(...part, earliestDay)
        : env.DB.prepare(`SELECT id, owner_id, day, status, kind, created_at, checked_in_at
            FROM appointments WHERE deleted_at IS NULL AND status NOT IN ('cancelled', 'no_show')
              AND owner_id IN (${ph}) AND day >= ?`).bind(...part, earliestDay),
      includeDetails
        ? env.DB.prepare(`SELECT p.id, p.appointment_id, a.owner_id, o.full_name AS owner_name, pt.name AS pet_name,
            p.amount_cents, p.method, p.reference, p.day, p.at,
            cl.id AS cash_line_id, cl.day AS ledger_day, cl.receipt_no
            FROM payments p
            JOIN appointments a ON a.id = p.appointment_id
            JOIN owners o ON o.id = a.owner_id
            LEFT JOIN pets pt ON pt.id = a.pet_id
            LEFT JOIN cash_lines cl ON cl.payment_id = p.id AND cl.deleted_at IS NULL
            WHERE p.voided_at IS NULL AND p.kind = 'visit' AND a.owner_id IN (${ph}) AND p.day >= ?`).bind(...part, earliestDay)
        : env.DB.prepare(`SELECT p.appointment_id, a.owner_id, p.amount_cents, p.day, p.at
            FROM payments p JOIN appointments a ON a.id = p.appointment_id
            WHERE p.voided_at IS NULL AND p.kind = 'visit' AND a.owner_id IN (${ph}) AND p.day >= ?`).bind(...part, earliestDay),
      includeDetails
        ? env.DB.prepare(`SELECT p.id, p.sale_id, s.owner_id, o.full_name AS owner_name,
            p.amount_cents, p.method, p.reference, p.day, p.at,
            cl.id AS cash_line_id, cl.day AS ledger_day, cl.receipt_no
            FROM payments p
            JOIN sales s ON s.id = p.sale_id
            JOIN owners o ON o.id = s.owner_id
            LEFT JOIN cash_lines cl ON cl.payment_id = p.id AND cl.deleted_at IS NULL
            WHERE p.voided_at IS NULL AND p.kind = 'sale' AND s.voided_at IS NULL AND s.owner_id IN (${ph}) AND p.day >= ?`).bind(...part, earliestDay)
        : env.DB.prepare(`SELECT p.sale_id, s.owner_id, p.amount_cents, p.day, p.at
            FROM payments p JOIN sales s ON s.id = p.sale_id
            WHERE p.voided_at IS NULL AND p.kind = 'sale' AND s.voided_at IS NULL AND s.owner_id IN (${ph}) AND p.day >= ?`).bind(...part, earliestDay),
    ])
    appts.push(...aQ.results)
    apptPayments.push(...pQ.results)
    walkinSales.push(...sQ.results)
  }

  function lastTouchFor(ownerId, eventIso) {
    const touches = touchesByOwner.get(ownerId)
    if (!touches || !eventIso) return null
    const evMs = Date.parse(eventIso)
    if (!Number.isFinite(evMs)) return null
    let best = null
    for (const t of touches) {
      const sentMs = Date.parse(t.sentAt)
      if (!Number.isFinite(sentMs) || sentMs >= evMs) continue
      if (evMs - sentMs <= t.windowDays * 864e5) best = t
    }
    return best
  }

  // Helper: check if YYYY-MM-DD visit day falls within [sentDay, sentDay + windowDays]
  function dayWithinWindow(visitDay, sentIso, windowDays) {
    if (!visitDay || !sentIso) return false
    const sentDay = manilaDayOf(sentIso)
    const vMs = Date.parse(`${visitDay}T00:00:00Z`)
    const sMs = Date.parse(`${sentDay}T00:00:00Z`)
    if (!Number.isFinite(vMs) || !Number.isFinite(sMs)) return false
    const diffDays = (vMs - sMs) / 864e5
    return diffDays >= 0 && diffDays <= windowDays
  }

  // Attribute appointments:
  // - Exclude routine follow-ups (kind = 'follow_up') booked for future vaccine/deworming cycles
  // - Must be created_at > sent_at within windowDays AND scheduled visit day within windowDays
  const attributedAppt = new Map() // appointment_id -> campaign_id
  const apptDetailById = new Map()
  for (const a of appts) {
    if (a.kind === 'follow_up') continue
    const triggerIso = a.created_at || a.checked_in_at
    const touch = lastTouchFor(a.owner_id, triggerIso)
    if (!touch) continue
    if (!dayWithinWindow(a.day, touch.sentAt, touch.windowDays)) continue
    attributedAppt.set(a.id, touch.campaignId)
    const st = stats[touch.campaignId]
    st.bookedOwners.add(a.owner_id)
    if (['arrived', 'started', 'inpatient', 'dispense', 'completed'].includes(a.status)) {
      st.returnedOwners.add(a.owner_id)
    }
    if (includeDetails && detailsByCampaign[touch.campaignId]) {
      const row = {
        id: a.id,
        ownerId: a.owner_id,
        ownerName: a.owner_name,
        petId: a.pet_id,
        petName: a.pet_name || '—',
        day: a.day,
        time: a.time,
        status: a.status,
        kind: a.kind,
        source: a.source,
        reason: a.reason || '',
        bookedByName: a.booked_by_name || '',
        createdAt: a.created_at,
        paidCents: 0,
        income: 0,
      }
      detailsByCampaign[touch.campaignId].appointments.push(row)
      apptDetailById.set(a.id, row)
    }
  }

  let totalRevenueCents = 0
  for (const p of apptPayments) {
    const cid = attributedAppt.get(p.appointment_id)
    if (!cid) continue
    const amtCents = Number(p.amount_cents || 0)
    const st = stats[cid]
    st.paidOwners.add(p.owner_id)
    st.revenueCents += amtCents
    totalRevenueCents += amtCents
    if (includeDetails && detailsByCampaign[cid]) {
      const apptRow = apptDetailById.get(p.appointment_id)
      if (apptRow) {
        apptRow.paidCents += amtCents
        apptRow.income = Math.round(apptRow.paidCents) / 100
      }
      detailsByCampaign[cid].receipts.push({
        id: p.id,
        kind: 'visit',
        appointmentId: p.appointment_id,
        saleId: null,
        ownerId: p.owner_id,
        ownerName: p.owner_name,
        petName: p.pet_name || '',
        amount: Math.round(amtCents) / 100,
        method: p.method,
        reference: p.reference || '',
        day: p.day,
        at: p.at,
        cashLineId: p.cash_line_id || null,
        ledgerDay: p.ledger_day || p.day,
        receiptNo: p.receipt_no || '',
      })
    }
  }

  for (const s of walkinSales) {
    const touch = lastTouchFor(s.owner_id, s.at)
    if (!touch) continue
    const st = stats[touch.campaignId]
    st.returnedOwners.add(s.owner_id)
    st.paidOwners.add(s.owner_id)
    st.revenueCents += Number(s.amount_cents || 0)
    totalRevenueCents += Number(s.amount_cents || 0)
    if (includeDetails && detailsByCampaign[touch.campaignId]) {
      detailsByCampaign[touch.campaignId].receipts.push({
        id: s.id,
        kind: 'sale',
        appointmentId: null,
        saleId: s.sale_id,
        ownerId: s.owner_id,
        ownerName: s.owner_name,
        petName: '',
        amount: Math.round(Number(s.amount_cents || 0)) / 100,
        method: s.method,
        reference: s.reference || '',
        day: s.day,
        at: s.at,
        cashLineId: s.cash_line_id || null,
        ledgerDay: s.ledger_day || s.day,
        receiptNo: s.receipt_no || '',
      })
    }
  }

  if (includeDetails) {
    for (const det of Object.values(detailsByCampaign)) {
      det.appointments.sort((a, b) => (b.day || '').localeCompare(a.day || '') || (b.createdAt || '').localeCompare(a.createdAt || ''))
      det.receipts.sort((a, b) => (b.at || b.day || '').localeCompare(a.at || a.day || ''))
    }
  }

  const byCampaign = {}
  for (const [id, s] of Object.entries(stats)) {
    byCampaign[id] = {
      sent: s.sent,
      booked: s.bookedOwners.size,
      returned: s.returnedOwners.size,
      paid: s.paidOwners.size,
      revenueCents: s.revenueCents,
    }
  }
  return { byCampaign, totalRevenueCents, detailsByCampaign }
}

// Dispatches a one-time blast to the exact recipient keys confirmed by the user.
export async function launchBlast(env, staff, payload) {
  const name = String(payload.name || '').trim().slice(0, 120)
  if (!name) throw Object.assign(new Error('Enter a campaign name.'), { status: 400 })
  const channel = ['sms', 'email', 'both'].includes(payload.channel) ? payload.channel : 'sms'
  const segment = CAMPAIGN_SEGMENTS.some((s) => s.key === payload.segment) ? payload.segment : 'grooming_comeback'
  const fatigueDays = Math.max(0, Math.min(90, Number(payload.fatigueDays ?? DEFAULT_FATIGUE_DAYS)))
  const attributionDays = Math.max(1, Math.min(90, Number(payload.attributionDays ?? DEFAULT_ATTRIBUTION_DAYS)))
  const smsText = String(payload.smsText || '').trim()
  const emailSubject = String(payload.emailSubject || '').trim()
  const emailIntro = String(payload.emailIntro || '').trim()

  if ((channel === 'sms' || channel === 'both') && !smsText) throw Object.assign(new Error('Enter the SMS wording before sending.'), { status: 400 })
  if ((channel === 'email' || channel === 'both') && (!emailSubject || !emailIntro)) throw Object.assign(new Error('Enter both an email subject and message before sending.'), { status: 400 })
  if ((channel === 'sms' || channel === 'both') && !smsReady(env)) throw Object.assign(new Error('Texting isn’t set up yet (SEMAPHORE_API_KEY and SEMAPHORE_SENDER_NAME are required).'), { status: 503 })
  if ((channel === 'email' || channel === 'both') && !env.RESEND_API_KEY) throw Object.assign(new Error('Email sending isn’t set up yet (RESEND_API_KEY is required).'), { status: 503 })

  const selectedKeys = new Set(Array.isArray(payload.selectedKeys) ? payload.selectedKeys.map(String) : [])
  if (!selectedKeys.size) throw Object.assign(new Error('Select at least one recipient before sending.'), { status: 400 })

  // Re-evaluate audience on the server so guards are enforced even if the UI tab was open a while
  const preview = await previewAudience(env, {
    segment,
    segmentParams: payload.segmentParams || {},
    channel,
    fatigueDays,
    excludeBooked: payload.excludeBooked !== false,
    smsText,
    emailSubject,
    emailIntro,
  })
  const targets = preview.recipients.filter((r) => selectedKeys.has(r.key))
  if (!targets.length) throw Object.assign(new Error('None of the selected recipients are still eligible to send.'), { status: 400 })

  // Enforce daily SMS cap
  const todayUsage = await smsSentToday(env)
  const neededCredits = targets.reduce((sum, r) => sum + (r.canSms ? r.smsParts : 0), 0)
  const remainingCap = Math.max(0, DAILY_SMS_CAP - todayUsage.credits)
  if ((channel === 'sms' || channel === 'both') && neededCredits > remainingCap) {
    throw Object.assign(new Error(`This blast needs ${neededCredits} SMS credits, but only ${remainingCap} remain under today’s ${DAILY_SMS_CAP}-credit daily cap. Trim the recipient list or send the rest tomorrow.`), { status: 400 })
  }

  const nowIso = new Date().toISOString()
  const camp = await env.DB.prepare(
    `INSERT INTO campaigns (name, template_key, mode, channel, segment, segment_params, fatigue_days, attribution_days, sms_text, email_subject, email_intro, status, target_count, created_by, launched_at)
     VALUES (?, ?, 'blast', ?, ?, ?, ?, ?, ?, ?, ?, 'sending', ?, ?, ?) RETURNING id`,
  ).bind(
    name, payload.templateKey || null, channel, segment, JSON.stringify(payload.segmentParams || {}),
    fatigueDays, attributionDays, smsText || null, emailSubject || null, emailIntro || null,
    targets.length, staff.email, nowIso,
  ).first()

  let sentCount = 0
  let smsSent = 0
  let smsFailed = 0
  let smsCredits = 0
  let emailSent = 0
  let emailFailed = 0

  for (const t of targets) {
    const rendered = renderRecipientCopy({ smsText, emailSubject, emailIntro }, { ownerName: t.ownerName, pets: t.pets })
    let smsStatus = 'skipped'
    let smsProviderId = null
    let smsError = null
    let credits = 0

    if (t.canSms && t.mobile) {
      try {
        const res = await sendSms(env, t.mobile, rendered.sms)
        smsStatus = 'sent'
        smsProviderId = res.id
        credits = rendered.smsInfo.parts || 1
        smsSent++
        smsCredits += credits
      } catch (err) {
        smsStatus = 'failed'
        smsError = String(err.message || err).slice(0, 300)
        smsFailed++
      }
      await env.DB.prepare(
        `INSERT INTO message_log (template_key, channel, to_addr, owner_id, ref, body, status, provider_id, error, sent_by)
         VALUES (?, 'sms', ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(`campaign:${camp.id}`, t.mobile, t.ownerId, `camp:${camp.id}:${t.key}`, rendered.sms, smsStatus === 'sent' ? 'sent' : 'failed', smsProviderId, smsError, staff.name || staff.email).run().catch(() => {})
    }

    let emailStatus = 'skipped'
    let emailProviderId = null
    let emailError = null
    if (t.canEmail && t.email) {
      try {
        const useBookLink = !['barkada_groom', 'grooming_comeback'].includes(segment) && (!smsText || /\/book\b/i.test(smsText))
        const mail = buildCampaignEmail({ subject: rendered.emailSubject, intro: rendered.emailIntro, firstName: rendered.firstName, pets: rendered.petText, useBookLink })
        const res = await sendEmail(env, { to: t.email, ...mail })
        emailStatus = 'sent'
        emailProviderId = res.id
        emailSent++
      } catch (err) {
        emailStatus = 'failed'
        emailError = String(err.message || err).slice(0, 300)
        emailFailed++
      }
      await env.DB.prepare(
        `INSERT INTO message_log (template_key, channel, to_addr, owner_id, ref, body, status, provider_id, error, sent_by)
         VALUES (?, 'email', ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).bind(`campaign:${camp.id}`, t.email, t.ownerId, `camp:${camp.id}:${t.key}`, rendered.emailSubject, emailStatus === 'sent' ? 'sent' : 'failed', emailProviderId, emailError, staff.name || staff.email).run().catch(() => {})
    }

    const anySent = smsStatus === 'sent' || emailStatus === 'sent'
    if (anySent) sentCount++

    await env.DB.prepare(
      `INSERT INTO campaign_recipients (campaign_id, owner_id, lead_key, owner_name, customer_no, mobile, email, pet_names, sms_status, sms_provider_id, sms_credits, sms_error, email_status, email_provider_id, email_error, sent_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      camp.id, t.ownerId, t.leadKey, t.ownerName, t.customerNo, t.mobile, t.email, rendered.petText,
      smsStatus, smsProviderId, credits, smsError, emailStatus, emailProviderId, emailError,
      anySent ? new Date().toISOString() : null,
    ).run()
  }

  const finalStatus = sentCount > 0 ? 'completed' : 'failed'
  await env.DB.prepare(
    `UPDATE campaigns SET status = ?, sent_count = ?, sms_sent = ?, sms_failed = ?, sms_credits = ?, email_sent = ?, email_failed = ?, completed_at = ? WHERE id = ?`,
  ).bind(finalStatus, sentCount, smsSent, smsFailed, smsCredits, emailSent, emailFailed, new Date().toISOString(), camp.id).run()

  return { id: camp.id, status: finalStatus, sentCount, smsSent, smsFailed, smsCredits, emailSent, emailFailed }
}
