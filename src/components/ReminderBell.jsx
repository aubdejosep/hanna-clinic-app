import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ban, Bell, CalendarCheck, CalendarClock, CalendarDays, CalendarPlus, ChevronDown, ChevronRight, Globe, ClipboardCheck, Package, PawPrint, Wallet, Pill, Stethoscope, UserRound, X } from 'lucide-react'
import { useToast } from './ui.jsx'
import { useAppointmentsChanged } from './TagCheckIn.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { prettyDay } from '../lib/format.js'

export const KIND = {
  follow_up: { icon: CalendarPlus, label: 'Follow-Ups' },
  dispense: { icon: Pill, label: 'Dispensed Items' },
  unpaid: { icon: Wallet, label: 'Payments' },
  low_stock: { icon: Package, label: 'Stock' },
  expiring: { icon: CalendarClock, label: 'Stock' },
  no_services: { icon: ClipboardCheck, label: 'Services' },
  no_vet: { icon: Stethoscope, label: 'Staff' },
  pet_info: { icon: PawPrint, label: 'Pet Details' },
  owner_info: { icon: UserRound, label: 'Owner Details' },
  website_client: { icon: Globe, label: 'Online Clients' },
  online_booking: { icon: CalendarCheck, label: 'Online Bookings' },
  balance: { icon: Wallet, label: 'Balances' },
  voided_sale: { icon: Ban, label: 'Voided Sales' },
}
export const dismissLabel = (r) => (['low_stock', 'expiring', 'balance'].includes(r.kind) ? 'Hide for Today' : ['online_booking', 'voided_sale'].includes(r.kind) ? 'Mark as Seen' : 'Not Needed')
export const linkOf = (r) => (r.kind === 'low_stock' ? '/inventory?filter=low' : r.kind === 'expiring' ? '/inventory?filter=expiring' : r.kind === 'voided_sale' ? `/inventory?sales=1${r.day ? `&day=${r.day}` : ''}` : r.kind === 'pet_info' ? `/pets/${r.pet.id}` : ['owner_info', 'website_client', 'balance'].includes(r.kind) ? `/clients/${r.owner.id}` : `/appointments/${r.appointmentId}${r.kind === 'unpaid' ? '?pay=1' : r.kind === 'follow_up' ? '?followup=1' : ''}`)

const GROUPS = [
  { id: 'appointments', label: 'Bookings & Appointments', icon: CalendarDays, kinds: ['online_booking', 'follow_up', 'unpaid', 'dispense', 'no_services', 'no_vet'] },
  { id: 'pets', label: 'Pets', icon: PawPrint, kinds: ['pet_info'] },
  { id: 'owners', label: 'Owners', icon: UserRound, kinds: ['owner_info', 'website_client', 'balance'] },
  { id: 'inventory', label: 'Inventory & Sales', icon: Package, kinds: ['voided_sale', 'low_stock', 'expiring'] },
]

function groupSummary(items) {
  const counts = new Map()
  for (const r of items) {
    const label = KIND[r.kind]?.label || 'Other'
    counts.set(label, (counts.get(label) || 0) + 1)
  }
  return [...counts.entries()].map(([label, n]) => `${n} ${label.toLowerCase()}`).join(' · ')
}

// The bell: workflow steps still to finish, grouped by area so it stays compact. Each one clears itself once done.
export default function ReminderBell({ align = 'right' }) {
  const { data, reload, setData } = useApi('reminders')
  // Opening the bell asks for the latest (the server otherwise shares results for 2 minutes).
  const refresh = () => api('reminders?fresh=1').then(setData).catch(() => {})
  const [open, setOpen] = useState(false)
  const [expanded, setExpanded] = useState({})
  const [busy, setBusy] = useState(null)
  const box = useRef(null)
  const toast = useToast()
  useAppointmentsChanged(reload)
  useEffect(() => {
    // Every 2 minutes, and only while this tab is visible (saves database reads).
    const t = setInterval(() => { if (!document.hidden) reload() }, 2 * 60000)
    const onVisible = () => { if (!document.hidden) reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [reload])
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  async function notNeeded(r) {
    setBusy(r.key)
    try {
      await api('reminders', { method: 'POST', body: { key: r.key } })
      toast('Reminder cleared')
      refresh()
    } catch (err) {
      toast(err.message)
    } finally {
      setBusy(null)
    }
  }
  const list = (data?.reminders || []).filter((r) => r.inBell !== false) // balances: Notifications page only
  const hidden = (data?.reminders || []).length - list.length
  const grouped = useMemo(() => {
    const out = []
    const matched = new Set()
    for (const g of GROUPS) {
      const items = list.filter((r) => g.kinds.includes(r.kind))
      if (items.length) {
        items.forEach((r) => matched.add(r.key))
        out.push({ ...g, items })
      }
    }
    const rest = list.filter((r) => !matched.has(r.key))
    if (rest.length) out.push({ id: 'other', label: 'Other', icon: Bell, items: rest })
    return out
  }, [list])

  const toggleGroup = (id) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }))

  return (
    <div className="bell" ref={box}>
      <button type="button" className="icon-btn bell-btn" onClick={() => { setOpen(!open); if (!open) refresh() }} aria-expanded={open}
        aria-label={list.length ? `${list.length} reminders` : 'Reminders'} title="Reminders">
        <Bell />
        {list.length > 0 && <span className="bell-count">{list.length > 99 ? '99+' : list.length}</span>}
      </button>
      {open && (
        <div className={`bell-panel card bell-${align}`} role="dialog" aria-label="Reminders">
          <div className="bell-head">
            <strong>Reminders</strong>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close" title="Close"><X /></button>
          </div>
          {!list.length ? <p className="muted bell-empty">All caught up. Steps that are missed on a visit show here until they're done.</p> : (
            <div className="bell-groups">
              {grouped.map((g) => {
                const isOpen = grouped.length === 1 || !!expanded[g.id]
                const Chevron = isOpen ? ChevronDown : ChevronRight
                return (
                  <div key={g.id} className="bell-group">
                    <button
                      type="button"
                      className="bell-group-btn"
                      onClick={() => toggleGroup(g.id)}
                      aria-expanded={isOpen}
                    >
                      <g.icon className="bell-group-icon" aria-hidden />
                      <span className="bell-group-text">
                        <strong>{g.label}</strong>
                        <span className="cell-sub">{groupSummary(g.items)}</span>
                      </span>
                      <span className="badge badge-warm">{g.items.length}</span>
                      <Chevron className="bell-group-chev" aria-hidden />
                    </button>
                    {isOpen && (
                      <ul className="bell-list">
                        {g.items.map((r) => {
                          const K = KIND[r.kind] || KIND.follow_up
                          return (
                            <li key={r.key}>
                              <K.icon aria-hidden />
                              <div>
                                <strong>{r.title}</strong>
                                <span className="cell-sub">{r.text}{r.day ? ` · Visit ${prettyDay(r.day)}` : ''}</span>
                                <div className="bell-actions">
                                  <Link className="text-btn" to={linkOf(r)} onClick={() => setOpen(false)}>{r.action}</Link>
                                  {!['unpaid'].includes(r.kind) && <button type="button" className="text-btn" onClick={() => notNeeded(r)} disabled={busy === r.key}>{dismissLabel(r)}</button>}
                                </div>
                              </div>
                            </li>
                          )
                        })}
                      </ul>
                    )}
                  </div>
                )
              })}
            </div>
          )}
          <div className="bell-foot"><Link className="text-btn" to="/notifications" onClick={() => setOpen(false)}>See All Notifications{hidden ? ` (${hidden} more)` : ''}</Link></div>
        </div>
      )}
    </div>
  )
}
