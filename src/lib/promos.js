// December 2026 clinic promotions — pure eligibility and discount math for Take Payment.
// Discounts reuse the existing payment discount + note flow so receipts, daily cash, and
// audit logs record every promo cleanly without schema changes.

const PROMO_START = '2026-11-30' // live from Nov 30 so staff can test before Dec 1
const PROMO_END = '2026-12-31'

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100
const fmtPeso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`

const GROOM_RE = /\bgroom/i
const GROOM_EXCLUDE_RE = /\b(nail\s*cut|anal\s*sac|ear\s*clean|tooth\s*brush)\b/i
const LARGE_BREED_RE = /\b(large|x-?large|xl|xxl|giant)\b/i
const PROTECT_RE = /\b(vaccin\w*|deworm\w*|rabies|5-?in-?1|6-?in-?1|8-?in-?1|4-?in-?1|3-?in-?1|tricats?|fvrcp|kennel\s*cough|bravecto|nexgard|simparica|frontline|revolution|advocate|broadline|tick|flea|preventive|heartgard|proheart)\b/i
const PROC_RE = /\b(spay|neuter|castrat\w*|dental|prophylaxis)\b/i
const PROC_EXCLUDE_RE = /\b(anesthes\w*|blood|cbc|chem|extract\w*|x-?ray|radiograph|vaccin\w*|deworm\w*|antibiotic|e-?collar|cone)\b/i

export function isPromoWindow(day) {
  if (!day || typeof day !== 'string') return false
  return day >= PROMO_START && day <= PROMO_END
}

export function isWedToSun(day) {
  if (!day || typeof day !== 'string') return false
  const dow = new Date(`${day}T12:00:00Z`).getUTCDay() // 0 Sun .. 6 Sat
  return dow === 0 || dow >= 3
}

const lineTotalOf = (it) => {
  if (it.lineTotal != null) return Number(it.lineTotal) || 0
  return (Number(it.price) || 0) * (Number(it.qty) || 1)
}

const fullText = (it) => `${it.name || ''} ${it.detail || ''}`.trim()

export const isGroomingItem = (it) => GROOM_RE.test(it.name || '') && !GROOM_EXCLUDE_RE.test(fullText(it))
export const isLargeBreedGroom = (it) => LARGE_BREED_RE.test(fullText(it))
export const isProtectAddon = (it) => !isGroomingItem(it) && PROTECT_RE.test(fullText(it))
export const isSpayNeuterDental = (it) => PROC_RE.test(it.name || '') && !PROC_EXCLUDE_RE.test(fullText(it))

export function evaluateDecemberPromos(day, items = []) {
  const normalized = items.map((it) => ({ ...it, lineTotal: lineTotalOf(it) }))
  const groomItems = normalized.filter(isGroomingItem)
  const pricedGrooms = groomItems.filter((it) => it.lineTotal > 0)
  const smallMedGrooms = pricedGrooms.filter((it) => !isLargeBreedGroom(it))
  const protectItems = normalized.filter(isProtectAddon)
  const procItems = normalized.filter(isSpayNeuterDental).filter((it) => it.lineTotal > 0)

  const wedSun = isWedToSun(day)
  const groomSum = round2(pricedGrooms.reduce((n, it) => n + it.lineTotal, 0))
  const procSum = round2(procItems.reduce((n, it) => n + it.lineTotal, 0))

  // 1. Holiday Ready Groom + Protect Bundle (Wed–Sun, 20% off Grooming only)
  const gpDiscount = wedSun && groomSum > 0 && protectItems.length > 0 ? round2(groomSum * 0.2) : 0
  let gpReason = ''
  if (!wedSun) gpReason = 'Wed–Sun visits only.'
  else if (!groomItems.length) gpReason = 'Add a Grooming item first.'
  else if (!protectItems.length) gpReason = 'Add a Vaccine, Deworming, or Tick/Flea Preventive.'
  else if (!(groomSum > 0)) gpReason = 'Grooming price must be above ₱0.'

  const groomProtect = {
    id: 'groom_protect',
    label: 'Groom + Protect',
    summary: '20% Off Grooming',
    eligible: gpDiscount > 0,
    discount: gpDiscount,
    reason: gpReason,
    hint: 'Wed–Sun only · applies to Grooming only (not vaccine, deworming, or preventive).',
    note: `DEC GROOM+PROTECT: 20% off Grooming (${fmtPeso(gpDiscount)})`,
  }

  // 2. Barkada Groom (3rd pet 50% off Grooming, small–medium breeds only)
  const barkadaBase = smallMedGrooms.length ? Math.min(...smallMedGrooms.map((it) => it.lineTotal)) : 0
  const barkadaDiscount = barkadaBase > 0 ? round2(barkadaBase * 0.5) : 0
  let barkadaReason = ''
  if (!groomItems.length) barkadaReason = 'Add a small–medium Grooming item first.'
  else if (!smallMedGrooms.length && pricedGrooms.length > 0) barkadaReason = 'Small up to medium breeds only.'
  else if (!(barkadaBase > 0)) barkadaReason = 'Grooming price must be above ₱0.'

  const barkada = {
    id: 'barkada_50',
    label: 'Barkada Groom',
    summary: '3rd Pet 50% Off',
    eligible: barkadaDiscount > 0,
    discount: barkadaDiscount,
    reason: barkadaReason,
    hint: smallMedGrooms.length >= 3
      ? '50% off the lowest-priced small–medium grooming item on this visit.'
      : 'Small–medium breeds only · confirm Pets 1 & 2 (same owner, same day) are also booked for grooming.',
    note: `DEC BARKADA 50%: 3rd pet 50% off Grooming (${fmtPeso(barkadaDiscount)})`,
  }

  // 3. 50% Off Spay, Neuter & Dental Prophylaxis (procedure only)
  const procDiscount = procSum > 0 ? round2(procSum * 0.5) : 0
  const procReason = procDiscount > 0 ? '' : 'Add a Spay, Neuter, or Dental Prophylaxis item first.'

  const spayDental = {
    id: 'spay_dental_50',
    label: 'Spay / Neuter / Dental',
    summary: '50% Off Procedure',
    eligible: procDiscount > 0,
    discount: procDiscount,
    reason: procReason,
    hint: 'Applies to spay, neuter, or dental prophylaxis only (excludes anesthesia, blood tests, and vaccines).',
    note: `DEC SPAY/DENTAL 50%: 50% off eligible procedure (${fmtPeso(procDiscount)})`,
  }

  return [groomProtect, barkada, spayDental]
}
