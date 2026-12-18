// The visit's medical record on the appointment page: what the vet writes (Note, Diagnosis,
// Vaccination, Prescription, Treatment Plan) and what's added by itself at check-out.
// Below it, the pet's whole Medical History.
import { useState } from 'react'
import { ClipboardList, FileHeart, NotebookPen, Pencil, Pill, Plus, Stethoscope, Syringe } from 'lucide-react'
import { Panel, PawLoader } from './ui.jsx'
import { Entry, RecentHistory } from './MedicalRecords.jsx'
import WritePanel, { KINDS, WRITERS } from './RecordEntryEditor.jsx'
import { useApi } from '../lib/useApi.js'
import { useStaff } from '../lib/staff.js'
import { prettyDay } from '../lib/format.js'

const TABS = [['note', 'Notes'], ['diagnosis', 'Diagnosis'], ['vaccination', 'Vaccination'], ['treatment_plan', 'Treatment Plans'], ['prescription', 'Prescriptions']]
const ICON = { note: NotebookPen, diagnosis: Stethoscope, vaccination: Syringe, treatment_plan: ClipboardList, prescription: Pill }

// The visit's record in a window: a tab per kind with its count, that kind's entries,
// an Add button, and Edit on every entry across all 5 tabs.
function RecordWindow({ a, record, allVaccinations = [], canWrite, open, tab, setTab, onWrite, onClose }) {
  const entries = record?.entries || []
  const counts = {}
  for (const e of entries) counts[e.type] = (counts[e.type] || 0) + 1
  const list = entries.filter((e) => e.type === tab).sort((x, y) => (x.auto ? 1 : 0) - (y.auto ? 1 : 0))
  const currentIds = new Set(entries.map((e) => e.id))
  const prevVaccinations = tab === 'vaccination' ? allVaccinations.filter((v) => !currentIds.has(v.id)) : []
  return (
    <Panel wide title="Medical Record" intro={`${a.pet.name} · ${prettyDay(a.day)} · #${a.no}`} onClose={onClose}>
      <div className="rec-tabs" role="tablist" aria-label="Kind of entry">
        {TABS.map(([k, label]) => {
          const I = ICON[k]
          return (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className="rec-tab" onClick={() => setTab(k)}>
              <span className="rec-tab-top"><I aria-hidden /> <strong>{label}</strong> <span className="tab-count">{counts[k] || 0}</span></span>
            </button>
          )
        })}
      </div>
      {canWrite && open && KINDS[tab] && (
        <button type="button" className="btn" style={{ justifySelf: 'start' }} onClick={() => onWrite(tab, null)}><Plus aria-hidden /> Add {KINDS[tab].label}</button>
      )}
      {list.length ? (
        <ul className="entries rec-entries">
          {list.map((e) => (
            <li key={e.id} className="visit-entry">
              <Entry e={e} as="div" />
              {canWrite && KINDS[e.type] && <button type="button" className="icon-btn visit-entry-edit" onClick={() => onWrite(e.type, e)} aria-label={`Edit ${e.title || 'entry'}`} title="Edit"><Pencil /></button>}
            </li>
          ))}
        </ul>
      ) : <p className="muted" style={{ margin: 0 }}>No {TABS.find(([k]) => k === tab)[1].toLowerCase()} for this visit yet.</p>}
      {tab === 'vaccination' && (
        <div className="vax-history">
          <div className="vax-history-head">
            <span className="label" style={{ margin: 0 }}>Previous Vaccinations ({prevVaccinations.length})</span>
            <span className="cell-sub">{a.pet.name}’s past visits</span>
          </div>
          {prevVaccinations.length ? (
            <ul className="entries rec-entries">
              {prevVaccinations.map((v) => (
                <li key={v.id} className="vax-history-item">
                  <span className="badge badge-soft">{prettyDay(v.day)}</span>
                  <Entry e={v} as="div" />
                </li>
              ))}
            </ul>
          ) : <p className="muted" style={{ margin: 0 }}>No previous vaccinations on file for {a.pet.name}.</p>}
        </div>
      )}
    </Panel>
  )
}

// On the page: one short card. Counts per kind, quick Add buttons, and Open Record for the full window.
function VisitRecordCard({ a, record, canWrite, open, onWrite, onOpen }) {
  const entries = record?.entries || []
  const counts = {}
  for (const e of entries) counts[e.type] = (counts[e.type] || 0) + 1
  const NAMES = { note: ['Note', 'Notes'], diagnosis: ['Diagnosis', 'Diagnoses'], vaccination: ['Vaccination', 'Vaccinations'], treatment_plan: ['Treatment Plan', 'Treatment Plans'], prescription: ['Prescription', 'Prescriptions'] }
  const summary = TABS.filter(([k]) => counts[k]).map(([k]) => `${counts[k]} ${NAMES[k][counts[k] === 1 ? 0 : 1]}`)
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Medical Record</h2><p>{entries.length ? `This visit · ${summary.join(' · ')}` : open ? 'Nothing written for this visit yet' : 'Written once the pet is checked in'}</p></div>
        {(entries.length > 0 || (canWrite && open)) && <button type="button" className="btn btn-quiet" onClick={() => onOpen()}><FileHeart aria-hidden /> Open Record</button>}
      </div>
      {canWrite && open && (
        <div className="card-pad write-quick">
          {Object.entries(KINDS).map(([k, K]) => (
            <button key={k} type="button" className="chip-btn" onClick={() => onWrite(k, null)}><Plus aria-hidden /> {K.label}</button>
          ))}
        </div>
      )}
    </section>
  )
}

// Appointment page: this visit's record (a short card and a window) and the pet's whole history, as
// three pieces the page places where it likes: { card, history, overlays }.
export function useVisitMedical({ a, onVisitChanged, toast }) {
  const staff = useStaff()
  const { data, error, reload } = useApi(`pets/${a.pet.id}/records`)
  const [writing, setWriting] = useState(null) // {kind, entry, back}
  const [windowTab, setWindowTab] = useState(null) // the record window is open on this tab
  const record = (data?.records || []).find((r) => r.appointmentId === a.id && r.source === 'staff')
  const allVaccinations = data?.vaccinations || []
  const canWrite = WRITERS.includes(staff?.role)
  const open = !['cancelled', 'no_show', 'accepted', 'pending'].includes(a.status)
  const firstTab = () => (TABS.find(([k]) => (record?.entries || []).some((e) => e.type === k)) || TABS[1])[0]
  // One panel at a time: writing closes the window and comes back to it.
  const write = (kind, entry, back) => { setWindowTab(null); setWriting({ kind, entry, back }) }
  const finish = () => { const back = writing?.back; const kind = writing?.kind; setWriting(null); if (back) setWindowTab(kind) }
  const refreshAll = () => { reload(); onVisitChanged?.() }
  return {
    card: !data && !error ? <section className="card"><PawLoader small label="Loading the medical record…" /></section>
      : <VisitRecordCard a={a} record={record} canWrite={canWrite} open={open} onWrite={(k, e) => write(k, e, false)} onOpen={() => setWindowTab(firstTab())} />,
    history: <RecentHistory pet={a.pet} data={data} error={error} currentDay={a.day} currentAppointmentId={a.id} onChanged={refreshAll} />,
    overlays: (
      <>
        {windowTab && <RecordWindow a={a} record={record} allVaccinations={allVaccinations} canWrite={canWrite} open={open} tab={windowTab} setTab={setWindowTab} onWrite={(k, e) => write(k, e, true)} onClose={() => setWindowTab(null)} />}
        {writing && <WritePanel petName={a.pet.name} day={a.day} appointmentId={a.id} kind={writing.kind} entry={writing.entry}
          previousVaccinations={writing.kind === 'vaccination' ? allVaccinations.filter((v) => v.id !== writing.entry?.id) : undefined}
          onClose={finish} onDone={(msg) => { finish(); refreshAll(); toast(msg) }} />}
      </>
    ),
  }
}
