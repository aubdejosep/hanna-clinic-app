// Pet Page ▸ Medical History ▸ Import PDF / ZIP (vets, owners, admins).
// Reads a VetAssist .zip or individual .pdf files right in the browser (lazy-loaded), previews the
// records & embedded photos, imports the records onto this pet, and uploads any missing photos.
import { useRef, useState } from 'react'
import { Check, FileUp, Image, TriangleAlert } from 'lucide-react'
import { ErrorNote, Panel, PawLoader } from './ui.jsx'
import { api } from '../lib/api.js'

export default function ImportPetRecords({ pet, onClose, onDone }) {
  const input = useRef(null)
  const [phase, setPhase] = useState('idle') // idle | reading | ready | importing
  const [parsed, setParsed] = useState(null) // { records, errors }
  const [progress, setProgress] = useState('')
  const [error, setError] = useState(null)

  async function pickFiles(files) {
    const list = Array.from(files || [])
    if (!list.length) return
    setError(null)
    setParsed(null)
    setPhase('reading')
    setProgress(`Reading ${list.length} file${list.length === 1 ? '' : 's'}…`)
    try {
      const { parseVetAssistFiles } = await import('../lib/vetassistPdf.js')
      const res = await parseVetAssistFiles(list)
      if (!res.records.length && !res.errors.length) {
        res.errors.push('No readable VetAssist PDFs were found in the selected file.')
      }
      setParsed(res)
      setPhase('ready')
      setProgress('')
    } catch (err) {
      setError(err)
      setPhase('idle')
      setProgress('')
    }
  }

  async function runImport() {
    if (!parsed?.records?.length) return
    setError(null)
    setPhase('importing')
    setProgress(`Importing ${parsed.records.length} record${parsed.records.length === 1 ? '' : 's'}…`)
    try {
      // Strip raw PDF bytes before sending JSON to the server.
      const payload = parsed.records.map(({ _bytes, ...rest }) => rest)
      const res = await api(`pets/${pet.id}/records/import`, { method: 'POST', body: { records: payload } })

      // Extract & upload embedded clinical photos for any entry that doesn't have them yet.
      const byLegacyId = new Map(parsed.records.map((r) => [String(r.recordId), r]))
      const photoJobs = []
      for (const rec of res.imported || []) {
        const raw = byLegacyId.get(String(rec.legacyRecordId))
        if (!raw?._bytes) continue
        for (const e of rec.entries || []) {
          if (e.imagePages?.length && e.uploadedImages < e.imagePages.length) {
            photoJobs.push({ recordId: rec.recordId, entryId: e.entryId, bytes: raw._bytes, pages: e.imagePages, already: e.uploadedImages })
          }
        }
      }

      let uploadedPhotos = 0
      let failedPhotos = 0
      if (photoJobs.length) {
        const { extractPdfPhotos } = await import('../lib/vetassistPdf.js')
        const totalExpected = photoJobs.reduce((n, j) => n + Math.max(0, j.pages.length - j.already), 0)
        for (const job of photoJobs) {
          setProgress(`Extracting photos (${uploadedPhotos} of ${totalExpected})…`)
          const photos = await extractPdfPhotos(job.bytes, job.pages)
          const toSend = photos.slice(job.already)
          for (const ph of toSend) {
            setProgress(`Uploading photo ${uploadedPhotos + 1} of ${totalExpected}…`)
            const up = await fetch(`/api/records/${job.recordId}/entries/${job.entryId}/photos`, {
              method: 'POST',
              body: ph.blob,
              credentials: 'same-origin',
              headers: {
                'Content-Type': 'image/jpeg',
                ...(ph.width ? { 'X-Width': String(ph.width), 'X-Height': String(ph.height) } : {}),
              },
            })
            if (up.ok) uploadedPhotos++
            else failedPhotos++
          }
        }
      }

      const s = res.summary || {}
      const parts = []
      if (s.newRecords) parts.push(`${s.newRecords} new`)
      if (s.updatedRecords) parts.push(`${s.updatedRecords} updated`)
      if (!parts.length && s.unchangedRecords) parts.push(`${s.unchangedRecords} already up to date`)
      if (uploadedPhotos) parts.push(`${uploadedPhotos} photo${uploadedPhotos === 1 ? '' : 's'} uploaded`)
      if (failedPhotos) parts.push(`${failedPhotos} photo${failedPhotos === 1 ? '' : 's'} skipped`)
      onDone(`Imported for ${pet.name}: ${parts.join(', ') || 'done'}`)
    } catch (err) {
      setError(err)
      setPhase('ready')
      setProgress('')
    }
  }

  const busy = phase === 'reading' || phase === 'importing'
  const recs = parsed?.records || []
  const totalEntries = recs.reduce((n, r) => n + (r.entries?.length || 0), 0)
  const totalPhotos = recs.reduce((n, r) => n + (r.entries || []).reduce((m, e) => m + (e.imagePages?.length || e.imageCount || 0), 0), 0)
  const mismatchNames = [...new Set(recs.map((r) => r.pet?.name).filter((n) => n && n.trim().toLowerCase() !== String(pet.name || '').trim().toLowerCase()))]

  return (
    <Panel wide title="Import VetAssist PDF / ZIP" intro={`Add missing medical records and clinical photos directly onto ${pet.name}.`} onClose={onClose} busy={busy}
      footer={(
        <>
          <button type="button" className="btn btn-quiet" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="button" className="btn" onClick={runImport} disabled={busy || !recs.length}>
            {phase === 'importing' ? 'Importing…' : `Import ${recs.length || ''} Record${recs.length === 1 ? '' : 's'}${totalPhotos ? ` & ${totalPhotos} Photo${totalPhotos === 1 ? '' : 's'}` : ''}`}
          </button>
        </>
      )}>
      <ErrorNote error={error} />
      <div className="stack" style={{ gap: 14 }}>
        <input ref={input} type="file" accept=".zip,application/zip,.pdf,application/pdf" multiple hidden onChange={(e) => { const files = Array.from(e.target.files || []); e.target.value = ''; if (files.length) pickFiles(files) }} />
        <div className="inline-row">
          <button type="button" className="btn btn-quiet" onClick={() => input.current?.click()} disabled={busy}>
            <FileUp aria-hidden /> {recs.length ? 'Choose Different Files' : 'Choose VetAssist ZIP or PDFs'}
          </button>
          <span className="field-hint" style={{ margin: 0 }}>Accepts VetAssist’s “Download All PDFs” `.zip` or individual `.pdf` files. Safe to re-run (no duplicates).</span>
        </div>

        {busy && <PawLoader small label={progress || 'Working…'} />}

        {parsed?.errors?.length > 0 && (
          <div className="color-warn" role="alert">
            <TriangleAlert size={16} aria-hidden />
            <div><strong>Some files couldn’t be read:</strong> {parsed.errors.join(' · ')}</div>
          </div>
        )}

        {mismatchNames.length > 0 && (
          <div className="color-warn" role="status">
            <TriangleAlert size={16} aria-hidden />
            <div><strong>Check the pet name:</strong> These PDFs list <strong>{mismatchNames.join(', ')}</strong>, while you’re on <strong>{pet.name}</strong>’s page. Make sure you picked the right file before importing.</div>
          </div>
        )}

        {phase === 'ready' && recs.length > 0 && (
          <div className="stack" style={{ gap: 8 }}>
            <p className="field-hint" style={{ margin: 0 }}>
              <Check size={14} style={{ verticalAlign: '-2px' }} aria-hidden /> Ready to import <strong>{recs.length} PDF{recs.length === 1 ? '' : 's'}</strong> ({totalEntries} entr{totalEntries === 1 ? 'y' : 'ies'}{totalPhotos ? `, ${totalPhotos} embedded photo${totalPhotos === 1 ? '' : 's'}` : ''}):
            </p>
            <ul className="entries">
              {recs.map((r, i) => {
                const imgs = (r.entries || []).reduce((m, e) => m + (e.imagePages?.length || e.imageCount || 0), 0)
                return (
                  <li key={`${r.file}-${i}`} className="entry" style={{ padding: '10px 12px' }}>
                    <div className="entry-head">
                      <strong>{r.date || 'No date'}</strong>
                      <span className="badge badge-soft">{r.kind === 'appointment' ? (r.appointmentNo ? `#${r.appointmentNo}` : 'Appointment') : `Record #${r.recordId || '—'}`}</span>
                      <span className="cell-sub">{r.entries.length} entr{r.entries.length === 1 ? 'y' : 'ies'}</span>
                      {imgs > 0 && <span className="cell-sub"><Image size={12} aria-hidden /> {imgs} photo{imgs === 1 ? '' : 's'}</span>}
                    </div>
                    <span className="cell-sub">{r.file}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  )
}
