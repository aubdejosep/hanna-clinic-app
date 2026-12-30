// Two helper modes for fixing legacy VetAssist vaccination dates:
//   1. npm run vaccinations:targets  (--export-targets)
//      Queries remote D1 for all pets that have 2+ legacy vaccination entries in the same record
//      and writes output-vaccinations/targets.json.
//   2. npm run vaccinations:apply    (preview only; add --apply to execute on remote D1)
//      Matches output-vaccinations/vaccinations.jsonl against targets.json, writes
//      output-vaccinations/update-vax-dates.sql, and with --apply runs it on Cloudflare D1.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(__dirname, '../..')
const OUT = resolve(__dirname, 'output-vaccinations')
const TARGETS_FILE = join(OUT, 'targets.json')
const JSONL_FILE = join(OUT, 'vaccinations.jsonl')
const SQL_FILE = join(OUT, 'update-vax-dates.sql')

mkdirSync(OUT, { recursive: true })

const argv = new Set(process.argv.slice(2))
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const sqlStr = (s) => `'${String(s).replace(/'/g, "''")}'`

function runWrangler(args) {
  const localWrangler = join(REPO_ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js')
  if (existsSync(localWrangler)) {
    return execFileSync(process.execPath, [localWrangler, ...args], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
      maxBuffer: 50 * 1024 * 1024,
    })
  }
  return execFileSync('npx', ['wrangler', ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 50 * 1024 * 1024,
  })
}

function queryD1(sql) {
  const oneLine = sql.replace(/\s+/g, ' ').trim()
  const raw = runWrangler(['d1', 'execute', 'hanna-clinic', '--remote', '--json', '--command', oneLine])
  const parsed = JSON.parse(raw)
  const first = Array.isArray(parsed) ? parsed[0] : parsed
  return first?.results || []
}

// ---------- Mode 1: Export targets from D1 ----------
if (argv.has('--export-targets')) {
  console.log('Querying Cloudflare D1 for pets with multi-vaccination legacy records…')
  const rows = queryD1(`
    WITH multi AS (
      SELECT e.pet_id, e.record_id
      FROM medical_entries e
      JOIN medical_records r ON r.id = e.record_id
      WHERE r.source = 'legacy' AND e.type = 'vaccination' AND e.deleted_at IS NULL
      GROUP BY e.pet_id, e.record_id
      HAVING COUNT(*) > 1
    )
    SELECT e.id AS entry_id, e.pet_id, e.record_id, e.day, e.title, e.description, e.created_by, e.sort,
      p.name AS pet_name, o.full_name AS owner_name, o.mobile
    FROM medical_entries e
    JOIN multi m ON m.pet_id = e.pet_id AND m.record_id = e.record_id
    JOIN pets p ON p.id = e.pet_id
    JOIN owners o ON o.id = p.owner_id
    WHERE e.type = 'vaccination' AND e.deleted_at IS NULL
    ORDER BY e.pet_id, e.record_id, e.sort, e.id
  `)

  const byPet = new Map()
  for (const r of rows) {
    if (!byPet.has(r.pet_id)) {
      byPet.set(r.pet_id, {
        petId: r.pet_id,
        petName: r.pet_name,
        ownerName: r.owner_name,
        mobile: r.mobile || '',
        entries: [],
      })
    }
    byPet.get(r.pet_id).entries.push({
      id: r.entry_id,
      recordId: r.record_id,
      day: r.day,
      title: r.title || '',
      description: r.description || '',
      createdBy: r.created_by || null,
      sort: r.sort,
    })
  }

  const pets = [...byPet.values()]
  writeFileSync(TARGETS_FILE, JSON.stringify({ exportedAt: new Date().toISOString(), petCount: pets.length, entryCount: rows.length, pets }, null, 2))
  console.log(`\nSaved ${pets.length} pets (${rows.length} vaccination entries) to:\n  ${TARGETS_FILE}`)
  console.log('\nNext step:\n  npm run vaccinations-test   (test 5 pets first)\n  npm run vaccinations        (run all affected pets)\n')
  process.exit(0)
}

// ---------- Mode 2: Match & generate/apply SQL ----------
if (!existsSync(TARGETS_FILE) || !existsSync(JSONL_FILE)) {
  console.error('\nMissing targets.json or vaccinations.jsonl. Run:\n  npm run vaccinations:targets\n  npm run vaccinations\n')
  process.exit(1)
}

const { pets } = JSON.parse(readFileSync(TARGETS_FILE, 'utf8'))
const scrapedByPetId = new Map()
for (const line of readFileSync(JSONL_FILE, 'utf8').split('\n')) {
  if (!line.trim()) continue
  try {
    const rec = JSON.parse(line)
    for (const pid of rec.petIds || []) scrapedByPetId.set(pid, rec)
  } catch { /* skip malformed line */ }
}

const updates = []
let matchedPets = 0
let matchedEntries = 0
let skippedNoDate = 0
let unmatchedEntries = 0

for (const pet of pets) {
  const scraped = scrapedByPetId.get(pet.petId)
  if (!scraped) continue
  matchedPets++

  // Only consider VetAssist rows that have a real Date Administered (skip "No date recorded" placeholders).
  const pool = (scraped.vaccinations || [])
    .filter((v) => v.date && !/^vaccination record auto-created/i.test(v.description || ''))
    .map((v, i) => ({ ...v, _i: i, _used: false, _nt: norm(v.vaccine), _nd: norm(v.description) }))

  const pick = (fn) => {
    const found = pool.find((v) => !v._used && fn(v))
    if (found) found._used = true
    return found || null
  }

  for (const e of pet.entries) {
    const nt = norm(e.title)
    const nd = norm(e.description)
    // Pass 1: exact normalized (title + description) in order
    let m = pick((v) => v._nt === nt && v._nd === nd)
    // Pass 2: exact normalized title
    if (!m && nt) m = pick((v) => v._nt === nt)
    // Pass 3: exact non-empty description
    if (!m && nd && nd.length >= 6) m = pick((v) => v._nd === nd)
    // Pass 4: title contains/contained
    if (!m && nt && nt.length >= 3) m = pick((v) => v._nt && (v._nt.includes(nt) || nt.includes(v._nt)))

    if (!m) { unmatchedEntries++; continue }
    if (!m.date) { skippedNoDate++; continue }
    matchedEntries++
    const dayChanged = m.date !== e.day
    const byChanged = !e.createdBy && !!m.administeredBy
    if (dayChanged || byChanged) {
      updates.push({
        entryId: e.id,
        petName: pet.petName,
        title: e.title,
        oldDay: e.day,
        newDay: m.date,
        administeredBy: m.administeredBy || e.createdBy || null,
      })
    }
  }
}

const sqlLines = [
  `-- Generated ${new Date().toISOString()} (${updates.length} vaccination date updates across ${matchedPets} pets)`,
  ...updates.map((u) => (
    u.administeredBy
      ? `UPDATE medical_entries SET day = ${sqlStr(u.newDay)}, created_by = COALESCE(created_by, ${sqlStr(u.administeredBy)}) WHERE id = ${u.entryId};`
      : `UPDATE medical_entries SET day = ${sqlStr(u.newDay)} WHERE id = ${u.entryId};`
  )),
]
writeFileSync(SQL_FILE, sqlLines.join('\n') + '\n')

console.log(`
------------------------------------------------------------------
 Matched pets:      ${matchedPets} / ${pets.length}
 Matched entries:   ${matchedEntries}
 Unmatched entries: ${unmatchedEntries} (e.g. "No date recorded" in VetAssist)
 Updates to apply:  ${updates.length}
 SQL file written:  ${SQL_FILE}
------------------------------------------------------------------`)

if (updates.length) {
  console.log('\nSample updates (first 12):')
  for (const u of updates.slice(0, 12)) {
    console.log(`  #${u.entryId} ${u.petName} · ${u.title}: ${u.oldDay} -> ${u.newDay}${u.administeredBy ? ` (${u.administeredBy})` : ''}`)
  }
}

if (!argv.has('--apply')) {
  console.log('\nPreview complete! Nothing was changed in D1 yet.')
  console.log('To apply these updates to your live database, run:\n  npm run vaccinations:apply -- --apply\n')
  process.exit(0)
}

if (!updates.length) {
  console.log('\nNo updates to apply.')
  process.exit(0)
}

console.log(`\nApplying ${updates.length} updates to Cloudflare D1…`)
runWrangler(['d1', 'execute', 'hanna-clinic', '--remote', '--file', SQL_FILE])
console.log('Done! All vaccination dates have been updated in Cloudflare D1.\n')
