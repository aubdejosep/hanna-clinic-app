import { useEffect, useRef, useState } from 'react'
import { BalanceCheckInAlert } from './Balances.jsx'
import { TypingHost } from './ReceiptTyping.jsx'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { BookOpenText, ReceiptText, PanelLeftClose, PanelLeftOpen, ChevronDown, ChevronRight, ChevronsUpDown, Images, LogOut, Menu, MonitorSmartphone, Settings, X } from 'lucide-react'
import { AppointmentsClockIcon, BoardOverviewIcon, CertificatesBadgeIcon, ClinicHouseIcon, ClientsOwnerDogIcon, FinancesCoinsIcon, GuideCompassIcon, InventoryLayersIcon, MedicalCatNurseIcon, PrescriptionDogRxIcon } from './MenuIcons.jsx'
import { api } from '../lib/api.js'
import { useApi } from '../lib/useApi.js'
import { useLogo } from '../lib/logo.js'
import { initials } from '../lib/format.js'
import { canManage, ROLE_LABEL } from '../lib/staff.js'
import TagCheckIn, { useAppointmentsChanged } from './TagCheckIn.jsx'
import ReminderBell from './ReminderBell.jsx'
import OmniSearch from './OmniSearch.jsx'
import OfflineBanner from './OfflineBanner.jsx'
import UpdateNotice from './UpdateNotice.jsx'
import QuickActions from './QuickActions.jsx'

// Main navigation menu with custom pet-themed icons and clean clinic labels.
const NAV = [
  { to: '/', label: 'Board/Overview', icon: BoardOverviewIcon, end: true },
  { label: 'Clinic', icon: ClinicHouseIcon, children: [
    { to: '/clinic/profile', label: 'Profile' },
    { to: '/clinic/staff', label: 'Staff', owners: true },
    { to: '/clinic/services', label: 'Services' },
    { to: '/clinic/vetassist', label: 'Import', owners: true },
    { to: '/clinic/campaigns', label: 'Campaigns', owners: true },
    { to: '/clinic/sms-logs', label: 'Outbox', owners: true },
    { to: '/clinic/backups', label: 'Backups', owners: true },
  ] },
  { label: 'Appointments', icon: AppointmentsClockIcon, children: [
    { to: '/appointments', label: 'Appointment List' },
    { to: '/appointments/in-clinic', label: 'In Clinic Now' },
    { to: '/appointments/missing-follow-up', label: 'Missing Follow-Up', countKey: 'missingFollowUp' },
  ] },
  { label: 'Clients', icon: ClientsOwnerDogIcon, children: [
    { to: '/clients', label: 'All Records' },
    { to: '/analytics/customers', label: 'Customer Analytics', owners: true },
  ] },
  { label: 'Medical Records', icon: MedicalCatNurseIcon, children: [
    { to: '/records', label: 'Records List' },
    { to: '/records/templates', label: 'Templates', soon: true },
  ] },
  { label: 'Prescriptions', icon: PrescriptionDogRxIcon, children: [
    { to: '/prescription/medications', label: 'Medication List' },
    { to: '/prescription/medications/new', label: 'Add Medication' },
  ] },
  { label: 'Certificates', icon: CertificatesBadgeIcon, children: [
    { to: '/certificates/health', label: 'Health Certificate' },
  ] },
  { label: 'Inventory', icon: InventoryLayersIcon, children: [
    { to: '/inventory', label: 'Product List' },
    { to: '/inventory/movements', label: 'Changelog' },
    { to: '/inventory/counts', label: 'Stock Count' },
  ] },
  { label: 'Finances', icon: FinancesCoinsIcon, children: [
    { to: '/finances/receipts', label: 'Receipts' },
    { to: '/finances/daily', label: 'Ledger', owners: true },
    { to: '/finances/commissions', label: 'Commissions', owners: true },
    { to: '/finances/transactions', label: 'Transactions', owners: true },
    { to: '/finances/balances', label: 'Balances' },
    { to: '/finances/master', label: 'All Receipts' },
    { to: '/finances/checks', label: 'All Checks' },
  ] },
  { to: '/guide', label: 'User Guide', icon: GuideCompassIcon },
]

const isInside = (group, pathname) => group.children.some((c) => pathname === c.to || pathname.startsWith(`${c.to}/`) || (c.to === '/clients' && pathname.startsWith('/pets')))

// Only one group is open at a time: opening one closes the other (the page's own group opens on arrival).
// With the menu collapsed (icons only), a group opens as a small list beside its icon.
function NavGroup({ group, pathname, staff, open, onToggle, mini, counts }) {
  const inside = isInside(group, pathname)
  const Chevron = open ? ChevronDown : ChevronRight
  const visibleChildren = group.children.filter((c) => !c.owners || canManage(staff))
  const groupCount = visibleChildren.reduce((sum, c) => sum + (c.countKey && counts?.[c.countKey] > 0 ? counts[c.countKey] : 0), 0)
  return (
    <div className="nav-groupbox">
      <button type="button" className={`nav-link nav-parent ${inside ? 'inside' : ''}`} onClick={onToggle} aria-expanded={open} title={mini ? group.label : undefined}>
        <group.icon aria-hidden /> <span className="nav-label">{group.label}</span>
        {group.soon && <span className="badge badge-soft soon">Soon</span>}
        {mini && groupCount > 0 && <span className="badge badge-warm nav-count">{groupCount > 99 ? '99+' : groupCount}</span>}
        <Chevron className="nav-chevron" aria-hidden />
      </button>
      {open && (
        <div className="nav-children">
          {mini && <span className="nav-flyout-title">{group.label}</span>}
          {visibleChildren.map((c) => {
            const count = c.countKey ? counts?.[c.countKey] : null
            return (
              <NavLink
                key={c.to}
                to={c.to}
                end={c.to === '/appointments' || c.to === '/records' || c.to === '/inventory' || c.to === '/prescription/medications'}
                className={({ isActive }) => `nav-link nav-child ${isActive || (c.to === '/clients' && pathname.startsWith('/pets')) || (c.to === '/appointments' && /^\/appointments\/\d+/.test(pathname)) ? 'active' : ''}`}
              >
                <span>{c.label}</span>
                {count != null && (
                  <span className={`badge ${count > 0 ? 'badge-warm' : 'badge-soft'} nav-count`} aria-label={`${count} requiring follow-up`}>
                    {count > 999 ? '999+' : count}
                  </span>
                )}
              </NavLink>
            )
          })}
        </div>
      )}
    </div>
  )
}

function Brand({ clinicName }) {
  const logo = useLogo()
  const name = clinicName || 'Clinic App'
  return (
    <NavLink to="/" className="brand" aria-label={`${name}: Board/Overview`} title="Board/Overview">
      <img src={logo} alt={name} width="96" height="96" />
    </NavLink>
  )
}

// One bell at a time: in the sidebar on wide screens, in the top bar on phones (same breakpoint as the CSS).
function useMobile() {
  const query = '(max-width: 860px)'
  const [m, setM] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

// The account button at the foot of the sidebar opens: Settings, Device Management, Log Out.
// (Notifications live in the bell, whose See All opens the full page.)
function AccountMenu({ staff }) {
  const [open, setOpen] = useState(false)
  const box = useRef(null)
  const { pathname } = useLocation()
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return undefined
    const onDown = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    box.current?.querySelector('.account-menu a, .account-menu button')?.focus()
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])
  return (
    <div className="account" ref={box}>
      {open && (
        <div className="account-menu card" role="menu" aria-label="Account">
          <div className="account-menu-head">
            <span className="avatar">{initials(staff.name)}</span>
            <span className="who"><strong>{staff.name}</strong><span>{staff.email}</span></span>
          </div>
          <Link role="menuitem" to="/settings" className="account-item"><Settings aria-hidden /> Settings</Link>
          <Link role="menuitem" to="/devices" className="account-item"><MonitorSmartphone aria-hidden /> Device Management</Link>
          <Link role="menuitem" to="/content" className="account-item"><Images aria-hidden /> Content</Link>
          <button role="menuitem" type="button" className="account-item account-out" onClick={logOut}><LogOut aria-hidden /> Log Out</button>
        </div>
      )}
      <button type="button" className="account-btn" onClick={() => setOpen(!open)} aria-expanded={open} aria-haspopup="menu" title="Account">
        <span className="avatar">{initials(staff.name)}</span>
        <span className="who">
          <strong>{staff.name}</strong>
          <span>{staff.title || ROLE_LABEL[staff.role] || staff.role}</span>
        </span>
        <ChevronsUpDown className="account-chev" aria-hidden />
      </button>
    </div>
  )
}

async function logOut() {
  try {
    await api('auth/logout', { method: 'POST' })
  } finally {
    window.location.assign('/')
  }
}

// Shortcuts beside the search: Receipts (everyone) and Ledger (owners and admins). On phones, icons only.
function Shortcuts({ staff, compact }) {
  const links = [{ to: '/finances/receipts', label: 'Receipts', icon: ReceiptText }, ...(canManage(staff) ? [{ to: '/finances/daily', label: 'Ledger', icon: BookOpenText }] : [])]
  return (
    <nav className={`shortcuts ${compact ? 'is-compact' : ''}`} aria-label="Shortcuts">
      {links.map((l) => (
        <NavLink key={l.to} to={l.to} className={compact ? 'icon-btn shortcut-icon' : 'shortcut'} title={l.label} aria-label={compact ? l.label : undefined}>
          <l.icon aria-hidden /><span className="shortcut-label">{l.label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

export default function Layout({ staff, clinicName }) {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const mobile = useMobile()
  useEffect(() => setOpen(false), [pathname])
  const groupFor = (path) => NAV.find((g) => g.children && isInside(g, path))?.label || null
  const [openGroup, setOpenGroup] = useState(() => groupFor(pathname))
  useEffect(() => { const g = groupFor(pathname); if (g) setOpenGroup(g) }, [pathname])
  // Collapse Menu (computers): icons only, remembered on this device. Groups then open as a small list beside the
  // icon, which closes after choosing a page or clicking elsewhere.
  const [mini, setMini] = useState(() => { try { return localStorage.getItem('menu-collapsed') === '1' } catch { return false } })
  const collapsed = mini && !mobile
  const toggleMini = () => { const v = !mini; setMini(v); setOpenGroup(v ? null : groupFor(pathname)); try { localStorage.setItem('menu-collapsed', v ? '1' : '0') } catch { /* private window */ } }
  useEffect(() => { if (collapsed) setOpenGroup(null) }, [pathname, collapsed])
  const navRef = useRef(null)
  useEffect(() => {
    if (!collapsed || !openGroup) return undefined
    const away = (e) => { if (!e.target.closest('.nav-groupbox')) setOpenGroup(null) }
    const esc = (e) => { if (e.key === 'Escape') setOpenGroup(null) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [collapsed, openGroup])

  const missingFollowUp = useApi('appointments/missing-follow-up?countOnly=1')
  useAppointmentsChanged(missingFollowUp.reload)
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) missingFollowUp.reload() }, 2 * 60000)
    const onVisible = () => { if (!document.hidden) missingFollowUp.reload() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', onVisible) }
  }, [missingFollowUp.reload])
  const navCounts = { missingFollowUp: missingFollowUp.data ? missingFollowUp.data.total : null }

  return (
    <div className="shell" data-nav={open ? 'open' : 'closed'} data-mini={collapsed ? '1' : undefined}>
      <div className="topbar">
        <button type="button" className="icon-btn" onClick={() => setOpen(true)} aria-label="Open Menu" aria-expanded={open}>
          <Menu />
        </button>
        <Brand clinicName={clinicName} />
        {mobile && <div className="topbar-bell"><Shortcuts staff={staff} compact /><OmniSearch mobile /><ReminderBell align="right" /></div>}
      </div>

      <nav className="sidebar" aria-label="Main" ref={navRef}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <Brand clinicName={clinicName} />
          {open && (
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Close Menu">
              <X />
            </button>
          )}
        </div>
        <div className="sidebar-nav">
          {NAV.map((item) => item.children ? (
            <NavGroup key={item.label} group={item} pathname={pathname} staff={staff} open={openGroup === item.label} mini={collapsed} counts={navCounts}
              onToggle={() => setOpenGroup((g) => (g === item.label ? null : item.label))} />
          ) : (
            <NavLink key={item.to} to={item.to} end={item.end} className="nav-link" title={collapsed ? item.label : undefined}>
              <item.icon aria-hidden /> <span className="nav-label">{item.label}</span>
              {item.soon && <span className="badge badge-soft soon">Soon</span>}
            </NavLink>
          ))}
        </div>
        {!mobile && (
          <button type="button" className="nav-link nav-collapse" onClick={toggleMini} aria-label={collapsed ? 'Expand Menu' : 'Collapse Menu'} title={collapsed ? 'Expand Menu' : 'Collapse Menu'}>
            {collapsed ? <PanelLeftOpen aria-hidden /> : <PanelLeftClose aria-hidden />} <span className="nav-label">Collapse Menu</span>
          </button>
        )}
        <div className="sidebar-foot">
          <AccountMenu staff={staff} />
        </div>
      </nav>

      <div className="content">
        <OfflineBanner />
        {!mobile && (
          <header className="deskbar">
            <div id="crumb-slot" className="crumb-slot" />
            <Shortcuts staff={staff} />
            <OmniSearch />
            <ReminderBell align="right" />
          </header>
        )}
        <main className="main" id="main">
          <Outlet />
        </main>
      </div>
      <UpdateNotice />
      <TagCheckIn />
      <BalanceCheckInAlert />
      <TypingHost />
      <QuickActions />
    </div>
  )
}
