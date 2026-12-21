// Computes per-field diffs for medical_entries edits and writes them to the dedicated medical_entry_audit table.

const parseJson = (s, fallback) => { try { return s ? JSON.parse(s) : fallback } catch { return fallback } }
const clip = (s, n = 500) => { const t = String(s ?? '').trim(); return t.length > n ? `${t.slice(0, n)}…` : t }

const fmtVaccines = (items) => (items || []).map((i) => i.detail || i.name).filter(Boolean).join(', ')
const fmtMeds = (items) => (items || []).map((i) => [i.name, i.qty ? `×${i.qty}` : null, i.detail].filter(Boolean).join(' ')).filter(Boolean).join('; ')
const fmtPlan = (d) => {
  if (!d || typeof d !== 'object') return ''
  return Object.entries(d).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ')
}

export function diffEntryChanges(existing, next) {
  const changes = []
  const push = (field, oldVal, newVal) => {
    const a = clip(oldVal || '')
    const b = clip(newVal || '')
    if (a !== b) changes.push({ field, oldValue: a || null, newValue: b || null })
  }
  if ('day' in next) push('Date', existing.day, next.day)
  if ('title' in next) push('Title', existing.title, next.title)
  if ('description' in next) push('Description', existing.description, next.description)
  if ('itemsJson' in next) {
    const oldItems = parseJson(existing.items, [])
    const newItems = parseJson(next.itemsJson, [])
    if (existing.type === 'vaccination') push('Vaccines', fmtVaccines(oldItems), fmtVaccines(newItems))
    else if (existing.type === 'prescription') push('Medicines', fmtMeds(oldItems), fmtMeds(newItems))
  }
  if ('detailsJson' in next) {
    push('Treatment Plan', fmtPlan(parseJson(existing.details, null)), fmtPlan(parseJson(next.detailsJson, null)))
  }
  return changes
}

export async function recordEntryAudit(env, entry, changes, staffName, now) {
  if (!changes.length) return
  try {
    const stmts = changes.map((c) => env.DB.prepare(
      'INSERT INTO medical_entry_audit (entry_id, pet_id, record_id, field, old_value, new_value, changed_by, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(entry.id, entry.pet_id || null, entry.record_id || null, c.field, c.oldValue, c.newValue, staffName, now))
    await env.DB.batch(stmts)
  } catch { /* table may not be migrated yet; audit_log still captures the change */ }
}
