// Appointments ▸ In Clinic Now: live list of pets currently checked in (plus any unclosed visits from earlier days).
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CalendarPlus, LogIn, TriangleAlert } from 'lucide-react'
import { ErrorNote, PageHead, PawLoader, PetAvatar, useToast } from '../components/ui.jsx'
import { BookPanel, StatusBadge, WalkInPanel } from '../components/AppointmentPanels.jsx'
import { PaymentPanel } from '../components/QuickAdd.jsx'
import { ReaderSwitch, appointmentsChanged, useAppointmentsChanged } from '../components/TagCheckIn.jsx'
import { useApi } from '../lib/useApi.js'
import { prettyDay } from '../lib/format.js'
import { STATUS, clockTime, since } from '../lib/appointments.js'

export default function InClinicPage() {
  const { data, error, reload } = useApi('appointments/today')
  const [checkingOut, setCheckingOut] = useState(null)
  const [panel, setPanel] = useState(null)
  const toast = useToast()
  const navigate = useNavigate()
  useAppointmentsChanged(reload)
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) reload() }, 60000)
    return () => clearInterval(t)
  }, [reload])

  const c = data?.counts || {}
  const booked = (c.accepted || 0) + (c.pending || 0)
  return (
    <>
      <PageHead
        crumbs={[{ label: 'Appointments', to: '/appointments' }, { label: 'In Clinic Now' }]}
        title="In Clinic Now"
        intro="Pets currently checked in at the clinic, plus any visits from earlier days that still need to be closed."
      >
        <div className="head-actions">
          <ReaderSwitch />
          <button type="button" className="btn btn-quiet" onClick={() => setPanel('walkin')}><LogIn aria-hidden /> Walk In</button>
          <button type="button" className="btn" onClick={() => setPanel('book')}><CalendarPlus aria-hidden /> Book Appointment</button>
        </div>
      </PageHead>
      <ErrorNote error={error} />
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Checked In Today</h2>
            <p>{data ? `Today: ${booked} still to come · ${(c.completed || 0)} done · ${(c.no_show || 0) + (c.cancelled || 0)} cancelled or no show` : '…'}</p>
          </div>
        </div>
        {data?.notCheckedOut.length > 0 && (
          <div className="card-pad" style={{ paddingBottom: 0 }}>
            <div className="alert" role="note">
              <TriangleAlert aria-hidden />
              <div style={{ flex: 1 }}>
                <strong>Not Checked Out</strong> — {data.notCheckedOut.length} visit{data.notCheckedOut.length > 1 ? 's' : ''} from earlier days {data.notCheckedOut.length > 1 ? 'were' : 'was'} never tapped out. Close {data.notCheckedOut.length > 1 ? 'them' : 'it'} so the records are right.
                <ul className="mini-list">
                  {data.notCheckedOut.map((a) => (
                    <li key={a.id}>
                      <Link to={`/appointments/${a.id}`}><strong>{a.pet.name}</strong></Link> · {a.owner.name} · {prettyDay(a.day)} · {STATUS[a.status].label}
                      <button type="button" className="text-btn" onClick={() => setCheckingOut(a)}>Check Out</button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}
        {!data ? <PawLoader label="Checking who’s in…" /> : !data.inClinic.length ? (
          <p className="card-pad muted" style={{ margin: 0 }}>No pets checked in right now. Tap a pet’s tag at the front desk, or use <strong>Walk In</strong>.</p>
        ) : (
          <ul className="in-clinic">
            {(data?.inClinic || []).map((a) => (
              <li key={a.id}>
                <Link to={`/appointments/${a.id}`} className="in-clinic-row">
                  <PetAvatar species={a.pet.species} />
                  <span className="in-clinic-who">
                    <strong>{a.pet.name}</strong>
                    <span className="cell-sub">{a.owner.name}{a.items.length ? ` · ${a.items[0]}${a.items.length > 1 ? ` +${a.items.length - 1}` : ''}` : ''}</span>
                  </span>
                  <StatusBadge status={a.status} emergency={a.emergency} />
                  <span className="cell-sub in-clinic-time">
                    {a.status === 'inpatient' ? `Admitted ${prettyDay((a.admittedAt || a.checkedInAt || a.startsAt).slice(0, 10))} · ${since(a.admittedAt || a.checkedInAt)}` : `In ${clockTime(a.checkedInAt)} · ${since(a.checkedInAt)}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {checkingOut && <PaymentPanel appointmentId={checkingOut.id} onClose={() => setCheckingOut(null)} onDone={(n, msg) => { setCheckingOut(null); toast(msg); appointmentsChanged() }} />}
      </section>
      {panel === 'book' && (
        <BookPanel onClose={() => setPanel(null)} onDone={(a) => { setPanel(null); appointmentsChanged(); toast(`Booked ${a.pet.name}`); navigate(`/appointments/${a.id}`) }} />
      )}
      {panel === 'walkin' && (
        <WalkInPanel onClose={() => setPanel(null)} onDone={(a) => { setPanel(null); appointmentsChanged(); toast(`${a.pet.name} checked in`); navigate(`/appointments/${a.id}`) }} />
      )}
    </>
  )
}
