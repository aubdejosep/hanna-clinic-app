// Syncs the lightweight VetAssist delta-sync state files to/from the clinic's private Cloudflare R2 bucket
// (hanna-clinic-backups/vetassist-sync-state/), so `npm run sync` can run on ANY computer (desktop or laptop)
// without re-downloading all historical pet ZIPs or photos.
//
//   node sync-state.mjs pull [--force]   -> downloads latest state from R2 if newer or missing locally
//   node sync-state.mjs push             -> uploads local state files to R2
//
// Never uploads login-state.json (VetAssist session stays local on each PC).
// Uses your existing wrangler login (no API keys needed).

import { spawn } from 'node:child_process'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { hostname } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { createGunzip } from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url))
process.chdir(HERE)

const BUCKET = 'hanna-clinic-backups'
const PREFIX = 'vetassist-sync-state'
const WRANGLER = join(HERE, '..', '..', 'node_modules', 'wrangler', 'bin', 'wrangler.js')
const LOCAL_META = resolve('output-sync', 'cloud-state.json')
const TMP_META = resolve('output-sync', 'cloud-meta.tmp.json')

// Only the lightweight index/progress files needed for delta syncs (no raw ZIPs, no login cookies).
const FILES = [
  { local: 'output-appointments/appointments.jsonl', remote: `${PREFIX}/appointments.jsonl`, type: 'application/x-ndjson' },
  { local: 'output/progress.json', remote: `${PREFIX}/download-progress.json`, type: 'application/json' },
  { local: 'output-records/progress.json', remote: `${PREFIX}/records-progress.json`, type: 'application/json' },
  { local: 'output-records/records.jsonl.gz', remote: `${PREFIX}/records.jsonl.gz`, type: 'application/gzip', gunzipTo: 'output-records/records.jsonl' },
  { local: 'output-photos/progress.json', remote: `${PREFIX}/photos-progress.json`, type: 'application/json' },
  { local: 'output-photos/photos.jsonl', remote: `${PREFIX}/photos.jsonl`, type: 'application/x-ndjson' },
  { local: 'output-photos/uploaded.txt', remote: `${PREFIX}/uploaded.txt`, type: 'text/plain' },
]

function wrangler(args) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [WRANGLER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    child.stdout.on('data', (d) => { out += d })
    child.stderr.on('data', (d) => { out += d })
    child.on('close', (code) => {
      if (code === 0) return ok({ ok: true })
      const clean = out.replace(/\x1b\[[0-9;]*m/g, '')
      const notFound = /not found|does not exist|404|NoSuchKey|specified key does not exist/i.test(clean)
      const lines = clean.split('\n').map((l) => l.trim()).filter((l) => l && !/Logs were written|^[─-]+$|^⛅️|wrangler \d/.test(l))
      const err = lines.find((l) => /✘|\[ERROR\]|error|Authentication|403/i.test(l)) || lines.slice(-2).join(' ')
      ok({ ok: false, notFound, error: err || `exit ${code}` })
    })
  })
}

const r2Get = (remote, file) => {
  mkdirSync(dirname(resolve(file)), { recursive: true })
  return wrangler(['r2', 'object', 'get', `${BUCKET}/${remote}`, '--file', resolve(file), '--remote'])
}

const r2Put = (remote, file, type = 'application/octet-stream') =>
  wrangler(['r2', 'object', 'put', `${BUCKET}/${remote}`, '--file', resolve(file), '--content-type', type, '--remote'])

const fmtBytes = (n) => (n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`)

async function pull(force = false) {
  mkdirSync(resolve('output-sync'), { recursive: true })
  const metaRes = await r2Get(`${PREFIX}/meta.json`, TMP_META)
  if (!metaRes.ok) {
    if (existsSync(TMP_META)) unlinkSync(TMP_META)
    if (metaRes.notFound) {
      console.log('Cloud sync state: none in R2 yet (using local files).')
      return
    }
    throw new Error(`Could not check R2 sync state: ${metaRes.error}`)
  }
  const remoteMeta = JSON.parse(readFileSync(TMP_META, 'utf8'))
  unlinkSync(TMP_META)
  const localMeta = existsSync(LOCAL_META) ? JSON.parse(readFileSync(LOCAL_META, 'utf8')) : null
  const missingCore = !existsSync(resolve('output/progress.json')) || !existsSync(resolve('output-appointments/appointments.jsonl'))

  if (!force && !missingCore && localMeta?.pushedAt && localMeta.pushedAt >= remoteMeta.pushedAt) {
    console.log(`Cloud sync state: already up to date (${remoteMeta.pushedAt} from ${remoteMeta.host || 'another PC'}).`)
    return
  }

  console.log(`Pulling VetAssist sync state from R2 (saved ${remoteMeta.pushedAt} from ${remoteMeta.host || 'another PC'})…`)
  let pulled = 0
  for (const f of FILES) {
    const res = await r2Get(f.remote, f.local)
    if (res.ok) {
      pulled++
      const size = statSync(resolve(f.local)).size
      console.log(`  ↓ ${f.local} (${fmtBytes(size)})`)
      if (f.gunzipTo) {
        await pipeline(createReadStream(resolve(f.local)), createGunzip(), createWriteStream(resolve(f.gunzipTo)))
      }
    } else if (!res.notFound) {
      throw new Error(`Failed pulling ${f.local}: ${res.error}`)
    }
  }
  writeFileSync(LOCAL_META, JSON.stringify(remoteMeta, null, 2))
  console.log(`Cloud sync state: pulled ${pulled} file${pulled === 1 ? '' : 's'}. Ready for fast delta sync!`)
}

async function push() {
  mkdirSync(resolve('output-sync'), { recursive: true })
  const present = FILES.filter((f) => existsSync(resolve(f.local)))
  if (!present.length) {
    console.log('Cloud sync state: no local output files found to push.')
    return
  }
  console.log(`Pushing ${present.length} VetAssist sync state file${present.length === 1 ? '' : 's'} to R2 (${BUCKET})…`)
  for (const f of present) {
    const size = statSync(resolve(f.local)).size
    const res = await r2Put(f.remote, f.local, f.type)
    if (!res.ok) throw new Error(`Failed pushing ${f.local}: ${res.error}`)
    console.log(`  ↑ ${f.local} (${fmtBytes(size)})`)
  }
  const meta = { pushedAt: new Date().toISOString(), host: hostname(), files: present.map((f) => f.local) }
  writeFileSync(LOCAL_META, JSON.stringify(meta, null, 2))
  const mRes = await r2Put(`${PREFIX}/meta.json`, LOCAL_META, 'application/json')
  if (!mRes.ok) throw new Error(`Failed pushing meta.json: ${mRes.error}`)
  console.log(`Cloud sync state saved to R2 (${meta.pushedAt}). Any PC can now run fast delta syncs!`)
}

const cmd = process.argv[2]
const force = process.argv.includes('--force')
if (cmd === 'pull') {
  pull(force).catch((err) => { console.error(err.message); process.exit(1) })
} else if (cmd === 'push') {
  push().catch((err) => { console.error(err.message); process.exit(1) })
} else {
  console.error('Usage: node sync-state.mjs <pull|push> [--force]')
  process.exit(1)
}
