// Certificates ▸ Health Certificate API
//   GET    /api/certificates/health?q=   -> list health certificates (newest first) + clinic profile + remembered vet credentials
//   POST   /api/certificates/health      -> create a new health certificate (auto-generates TC-1, TC-2, ...)
//   PATCH  /api/certificates/health/:id  -> update an existing health certificate
//   DELETE /api/certificates/health/:id  -> soft-delete a health certificate

import { json, fail, readJson, clean, cleanMultiline, audit, likePattern, manilaToday } from '../../../../lib/http.js'

const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '')
const parseJson = (s, fallback = []) => { try { const v = JSON.parse(s); return Array.isArray(v) ? v : fallback } catch { return fallback } }

function cleanRows(arr) {
  if (!Array.isArray(arr)) return []
  return arr.slice(0, 40).map((r) => ({
    name: clean(r?.name, 120) || '',
    dateGiven: isDay(r?.dateGiven) ? r.dateGiven : '',
    administeredBy: clean(r?.administeredBy, 120) || '',
  })).filter((r) => r.name || r.dateGiven || r.administeredBy)
}

function shape(r) {
  return {
    id: r.id,
    certNo: r.cert_no,
    issueDate: r.issue_date,
    validUntil: r.valid_until,
    ownerId: r.owner_id || null,
    ownerName: r.owner_name || '',
    ownerContact: r.owner_contact || '',
    ownerEmail: r.owner_email || '',
    ownerAddress: r.owner_address || '',
    ownerTin: r.owner_tin || '',
    ownerPassport: r.owner_passport || '',
    petId: r.pet_id || null,
    petName: r.pet_name || '',
    petSpecies: r.pet_species || '',
    petBreed: r.pet_breed || '',
    petColor: r.pet_color || '',
    petGender: r.pet_gender || '',
    petBirthdate: r.pet_birthdate || '',
    petMicrochip: r.pet_microchip || '',
    vaccinations: parseJson(r.vaccinations_json, []),
    deworming: parseJson(r.deworming_json, []),
    tickFlea: parseJson(r.tick_flea_json, []),
    destination: r.destination || '',
    modeOfTravel: r.mode_of_travel || 'Air',
    carrier: r.carrier || '',
    travelDate: r.travel_date || '',
    vetStaffId: r.vet_staff_id || null,
    vetName: r.vet_name || '',
    vetLicenseNo: r.vet_license_no || '',
    vetLicenseExpiry: r.vet_license_expiry || '',
    vetPtrNo: r.vet_ptr_no || '',
    dateExamined: r.date_examined || '',
    signatureData: r.signature_data || '',
    createdAt: r.created_at,
    createdBy: r.created_by || '',
  }
}

function validate(b) {
  const errors = {}
  const ownerName = clean(b.ownerName, 100)
  const ownerContact = clean(b.ownerContact, 40)
  const ownerAddress = cleanMultiline(b.ownerAddress, 250)
  const petName = clean(b.petName, 100)
  const destination = clean(b.destination, 120)
  const modeOfTravel = ['Air', 'Land', 'Sea'].includes(b.modeOfTravel) ? b.modeOfTravel : 'Air'
  const travelDate = isDay(b.travelDate) ? b.travelDate : ''
  const validUntil = isDay(b.validUntil) ? b.validUntil : ''
  const vetName = clean(b.vetName, 120)
  const vetLicenseNo = clean(b.vetLicenseNo, 60)
  const dateExamined = isDay(b.dateExamined) ? b.dateExamined : ''
  const issueDate = isDay(b.issueDate) ? b.issueDate : (dateExamined || manilaToday())

  if (!ownerName) errors.ownerName = 'Enter the owner’s name.'
  if (!ownerContact) errors.ownerContact = 'Enter the owner’s contact number.'
  if (!ownerAddress) errors.ownerAddress = 'Enter the owner’s address.'
  if (!petName) errors.petName = 'Enter the pet’s name.'
  if (!destination) errors.destination = 'Enter the travel destination.'
  if (!travelDate) errors.travelDate = 'Choose the travel date.'
  if (!validUntil) errors.validUntil = 'Choose the valid until date.'
  if (!vetName) errors.vetName = 'Enter the veterinarian’s name.'
  if (!vetLicenseNo) errors.vetLicenseNo = 'Enter the veterinarian’s license number.'
  if (!dateExamined) errors.dateExamined = 'Choose the date examined.'

  const sig = typeof b.signatureData === 'string' && b.signatureData.startsWith('data:image/png;base64,') && b.signatureData.length <= 350000 ? b.signatureData : null

  return {
    errors,
    data: {
      issue_date: issueDate,
      valid_until: validUntil,
      owner_id: Number(b.ownerId) > 0 ? Number(b.ownerId) : null,
      owner_name: ownerName,
      owner_contact: ownerContact,
      owner_email: clean(b.ownerEmail, 100) || null,
      owner_address: ownerAddress,
      owner_tin: clean(b.ownerTin, 60) || null,
      owner_passport: clean(b.ownerPassport, 60) || null,
      pet_id: Number(b.petId) > 0 ? Number(b.petId) : null,
      pet_name: petName,
      pet_species: clean(b.petSpecies, 40) || null,
      pet_breed: clean(b.petBreed, 80) || null,
      pet_color: clean(b.petColor, 60) || null,
      pet_gender: clean(b.petGender, 30) || null,
      pet_birthdate: isDay(b.petBirthdate) ? b.petBirthdate : null,
      pet_microchip: clean(b.petMicrochip, 60) || null,
      vaccinations_json: JSON.stringify(cleanRows(b.vaccinations)),
      deworming_json: JSON.stringify(cleanRows(b.deworming)),
      tick_flea_json: JSON.stringify(cleanRows(b.tickFlea)),
      destination,
      mode_of_travel: modeOfTravel,
      carrier: clean(b.carrier, 120) || null,
      travel_date: travelDate,
      vet_staff_id: Number(b.vetStaffId) > 0 ? Number(b.vetStaffId) : null,
      vet_name: vetName,
      vet_license_no: vetLicenseNo,
      vet_license_expiry: isDay(b.vetLicenseExpiry) ? b.vetLicenseExpiry : null,
      vet_ptr_no: clean(b.vetPtrNo, 60) || null,
      date_examined: dateExamined,
      signature_data: sig,
    },
  }
}

export async function onRequest({ request, env, params, data }) {
  const [rawId] = [].concat(params.path || [])
  const id = rawId ? Number(rawId) : null
  const method = request.method
  const who = data.staff.name
  const now = new Date().toISOString()

  if (method === 'GET' && !id) {
    const q = (new URL(request.url).searchParams.get('q') || '').trim()
    const where = ['branch_id = 1', 'deleted_at IS NULL']
    const binds = []
    if (q) {
      const pat = likePattern(q)
      where.push("(cert_no LIKE ? ESCAPE '\\' OR owner_name LIKE ? ESCAPE '\\' OR pet_name LIKE ? ESCAPE '\\' OR destination LIKE ? ESCAPE '\\' OR vet_name LIKE ? ESCAPE '\\')")
      binds.push(pat, pat, pat, pat, pat)
    }
    const [listQ, branchQ, vetDefaultsQ] = await env.DB.batch([
      env.DB.prepare(`SELECT * FROM health_certificates WHERE ${where.join(' AND ')} ORDER BY issue_date DESC, id DESC LIMIT 200`).bind(...binds),
      env.DB.prepare('SELECT name, address, phone, email FROM branches WHERE id = 1'),
      env.DB.prepare(`SELECT vet_staff_id, vet_name, vet_license_no, vet_license_expiry, vet_ptr_no
        FROM health_certificates WHERE branch_id = 1 AND deleted_at IS NULL AND vet_staff_id IS NOT NULL
        ORDER BY id DESC LIMIT 50`),
    ])
    const vetDefaults = {}
    for (const v of vetDefaultsQ.results) {
      if (!vetDefaults[v.vet_staff_id]) {
        vetDefaults[v.vet_staff_id] = {
          vetName: v.vet_name || '',
          vetLicenseNo: v.vet_license_no || '',
          vetLicenseExpiry: v.vet_license_expiry || '',
          vetPtrNo: v.vet_ptr_no || '',
        }
      }
    }
    return json({
      certificates: listQ.results.map(shape),
      clinic: branchQ.results[0] || { name: 'Hanna Pet Wellness Center', address: '', phone: '', email: '' },
      vetDefaults,
    })
  }

  if (method === 'DELETE' && id) {
    const res = await env.DB.prepare('UPDATE health_certificates SET deleted_at = ?, deleted_by = ? WHERE id = ? AND deleted_at IS NULL').bind(now, who, id).run()
    if (!res.meta?.changes) return fail(404, 'Certificate not found.')
    await audit(env, data.staff.email, 'delete', 'health_certificate', id)
    return json({ ok: true })
  }

  const body = (await readJson(request)) || {}
  const { errors, data: f } = validate(body)
  if (Object.keys(errors).length) return fail(400, Object.values(errors)[0], { errors })

  if (method === 'POST' && !id) {
    const last = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS n FROM health_certificates').first()
    const certNo = clean(body.certNo, 40) || `TC-${(last?.n || 0) + 1}`
    const cols = ['cert_no', ...Object.keys(f), 'created_by']
    const vals = [certNo, ...Object.values(f), who]
    const row = await env.DB.prepare(`INSERT INTO health_certificates (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING *`).bind(...vals).first()
    await audit(env, data.staff.email, 'create', 'health_certificate', row.id, { certNo: row.cert_no, petName: row.pet_name })
    return json({ certificate: shape(row) }, 201)
  }

  if (method === 'PATCH' && id) {
    const cols = Object.keys(f)
    const row = await env.DB.prepare(`UPDATE health_certificates SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = ?, updated_by = ? WHERE id = ? AND deleted_at IS NULL RETURNING *`)
      .bind(...Object.values(f), now, who, id).first()
    if (!row) return fail(404, 'Certificate not found.')
    await audit(env, data.staff.email, 'update', 'health_certificate', id, { certNo: row.cert_no })
    return json({ certificate: shape(row) })
  }

  return fail(405, 'Not allowed.')
}
