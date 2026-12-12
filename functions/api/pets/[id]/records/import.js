// POST /api/pets/:id/records/import { records: [...rawParsedVetAssistPdfObjects] }
// Imports VetAssist PDF/ZIP medical records directly onto this pet (vets, owners, admins).
// Safe to re-run: matches existing records by legacy_record_id and preserves already-uploaded photos.
// Returns entry IDs and existing photo counts so the browser can upload any missing embedded photos.
import { json, fail, readJson, audit } from '../../../../../lib/http.js'
import { WRITERS } from '../../../../../lib/recordInput.js'
import { readRecords, recordSignature } from '../../../../../lib/vetassist.js'

const parse = (s) => { try { return s ? JSON.parse(s) : null } catch { return null } }

export async function onRequestPost({ request, env, params, data }) {
  if (!WRITERS.includes(data.staff.role)) return fail(403, 'Only vets and clinic owners import medical records.')
  const petId = Number(params.id)
  const pet = await env.DB.prepare('SELECT id, owner_id, name, birthdate FROM pets WHERE id = ? AND deleted_at IS NULL').bind(petId).first()
  if (!pet) return fail(404, 'This pet was not found.')

  const body = (await readJson(request)) || {}
  const rawList = Array.isArray(body.records) ? body.records : []
  if (!rawList.length) return fail(400, 'No PDF records to import.')
  if (rawList.length > 100) return fail(400, 'Import up to 100 PDFs at a time on a pet page (use Clinic ▸ Import for bulk imports).')

  // Normalize with the same readRecords() rules used by bulk VetAssist import.
  const jsonl = rawList.map((r) => JSON.stringify(r)).join('\n')
  const { rows, skipped } = readRecords(jsonl)
  if (!rows.length) return fail(400, 'None of those PDFs had usable medical record entries.')

  // Keep a lookup of original imagePages per (recordId, entryIndex) from the raw parsed PDFs.
  const rawById = new Map()
  for (const r of rawList) {
    if (r?.recordId) rawById.set(String(r.recordId), r)
  }

  const now = new Date().toISOString()
  const imported = []
  let newRecords = 0
  let updatedRecords = 0
  let unchangedRecords = 0
  let latestBirthdate = null
  let latestAddress = null
  let latestDay = ''

  for (const r of rows) {
    if (r.day >= latestDay) {
      latestDay = r.day
      if (r.pet.birthdate) latestBirthdate = r.pet.birthdate
      if (r.owner.address) latestAddress = r.owner.address
    }

    let rec = await env.DB.prepare("SELECT id, pet_id, day, kind, booking_only, legacy_record_id, legacy_file, deleted_at FROM medical_records WHERE source = 'legacy' AND legacy_record_id = ? AND pet_id = ? LIMIT 1")
      .bind(r.recordId, petId).first()

    let status = 'same'
    let recId = rec?.id || null

    if (!rec) {
      const appt = await env.DB.prepare("SELECT id FROM appointments WHERE pet_id = ? AND day = ? AND deleted_at IS NULL AND status <> 'cancelled' ORDER BY id LIMIT 1")
        .bind(petId, r.day).first()
      const made = await env.DB.prepare(`INSERT INTO medical_records (pet_id, owner_id, day, kind, booking_only, appointment_id, source, legacy_record_id, legacy_appointment_no, legacy_file, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'legacy', ?, ?, ?, ?) RETURNING id`)
        .bind(petId, pet.owner_id, r.day, r.kind, r.bookingOnly ? 1 : 0, appt?.id || null, r.recordId, r.apptNo, r.file, now).first()
      recId = made.id
      const stmts = r.entries.map((e, i) => env.DB.prepare(`INSERT INTO medical_entries (record_id, pet_id, day, type, title, description, items, details, image_count, sort, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .bind(recId, petId, r.day, e.type, e.title, e.description, JSON.stringify(e.items), e.details ? JSON.stringify(e.details) : null, e.imageCount, i, now))
      if (stmts.length) await env.DB.batch(stmts)
      status = 'new'
      newRecords++
    } else if (!rec.deleted_at) {
      const { results: curEntries } = await env.DB.prepare('SELECT id, type, title, description, items, details, image_count, sort FROM medical_entries WHERE record_id = ? AND deleted_at IS NULL ORDER BY sort, id')
        .bind(recId).all()
      const curSig = recordSignature({
        day: rec.day,
        kind: rec.kind,
        bookingOnly: rec.booking_only,
        entries: curEntries.map((e) => ({ type: e.type, title: e.title, description: e.description, items: parse(e.items) || [], details: parse(e.details), imageCount: e.image_count })),
      })
      if (curSig !== recordSignature(r)) {
        await env.DB.batch([
          env.DB.prepare('UPDATE medical_records SET day = ?, kind = ?, booking_only = ?, legacy_appointment_no = ?, legacy_file = ? WHERE id = ?')
            .bind(r.day, r.kind, r.bookingOnly ? 1 : 0, r.apptNo, r.file, recId),
          env.DB.prepare('UPDATE medical_entries SET deleted_at = ?, deleted_by = ? WHERE record_id = ? AND deleted_at IS NULL')
            .bind(now, data.staff.name, recId),
          ...r.entries.map((e, i) => env.DB.prepare(`INSERT INTO medical_entries (record_id, pet_id, day, type, title, description, items, details, image_count, sort, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
            .bind(recId, petId, r.day, e.type, e.title, e.description, JSON.stringify(e.items), e.details ? JSON.stringify(e.details) : null, e.imageCount, i, now)),
          env.DB.prepare(`UPDATE medical_images SET entry_id = (SELECT n.id FROM medical_entries n WHERE n.record_id = medical_images.record_id AND n.deleted_at IS NULL
            AND n.sort = (SELECT o.sort FROM medical_entries o WHERE o.id = medical_images.entry_id)) WHERE record_id = ? AND deleted_at IS NULL`).bind(recId),
        ])
        status = 'updated'
        updatedRecords++
      } else {
        unchangedRecords++
      }
    } else {
      unchangedRecords++
    }

    // Load live entries + how many actual photos are already stored in medical_images for each entry.
    const { results: liveEntries } = await env.DB.prepare(`SELECT e.id, e.sort, e.type, e.title, e.image_count,
        (SELECT COUNT(*) FROM medical_images im WHERE im.entry_id = e.id AND im.deleted_at IS NULL) AS uploaded_images
      FROM medical_entries e WHERE e.record_id = ? AND e.deleted_at IS NULL ORDER BY e.sort, e.id`).bind(recId).all()

    const raw = rawById.get(r.recordId)
    const rawEntries = raw?.entries || []
    imported.push({
      legacyRecordId: r.recordId,
      recordId: recId,
      day: r.day,
      status,
      entries: liveEntries.map((le, idx) => ({
        entryId: le.id,
        sort: le.sort,
        type: le.type,
        title: le.title,
        imageCount: le.image_count,
        uploadedImages: le.uploaded_images || 0,
        imagePages: rawEntries[idx]?.imagePages || [],
      })),
    })
  }

  // Fill in missing birthdate/address if empty on the pet/owner.
  const fills = []
  if (latestBirthdate && !pet.birthdate) fills.push(env.DB.prepare('UPDATE pets SET birthdate = ?, updated_at = ? WHERE id = ? AND birthdate IS NULL').bind(latestBirthdate, now, petId))
  if (latestAddress) fills.push(env.DB.prepare("UPDATE owners SET address = ?, updated_at = ? WHERE id = ? AND (address IS NULL OR address = '')").bind(latestAddress, now, pet.owner_id))
  if (fills.length) await env.DB.batch(fills)

  await audit(env, data.staff.email, 'import_pet_pdf', 'pet', petId, { newRecords, updatedRecords, unchangedRecords, totalPdfs: rawList.length })
  return json({ imported, summary: { newRecords, updatedRecords, unchangedRecords, skipped } })
}
