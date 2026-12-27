// Clinic Operations ▸ Campaigns (owners and admins): targeted SMS & Email blasts with
// 4-layer deceased-pet protection, lapsed-client safety guards, 14-day fatigue cooldowns,
// 200/day SMS cap, exact per-recipient GSM-7 credit preview, and last-touch attribution.

import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, Coins, Eye, EyeOff,
  Mail, Megaphone, MessageSquareText, Plus, Send, ShieldAlert, Sparkles,
  TrendingUp, TriangleAlert,
} from 'lucide-react'
import { Empty, ErrorNote, PageHead, PawLoader, useToast } from '../components/ui.jsx'
import { api } from '../lib/api.js'
import { canManage, useStaff } from '../lib/staff.js'
import { fillIn, niceName, petList, smsInfo, smsSafe } from '../../lib/messages.js'
import ReferralsPanel from '../components/ReferralsPanel.jsx'

const fmtPeso = (n) => `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? String(iso).slice(0, 10) : d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })
}
const CHANNEL_LABEL = { sms: 'SMS', email: 'Email', both: 'SMS + Email' }

function manilaDow() {
  return new Date(Date.now() + 8 * 3600e3).getUTCDay() // 0 Sun .. 6 Sat
}

function renderLocalSms(template, ownerName, pets) {
  const first = niceName(String(ownerName || '').trim().split(/\s+/)[0]) || 'Maria'
  const petStr = petList(Array.isArray(pets) ? pets : ['Coco']) || 'Coco'
  const text = smsSafe(fillIn(template || '', { first_name: first, pets: petStr })).trim()
  return { text, info: smsInfo(text), first, petStr }
}

const SOURCE_LABEL = { website: 'Online', staff: 'Staff', legacy: 'Legacy', tag: 'Tag' }
const METHOD_LABEL = { cash: 'Cash', gcash: 'GCash', maya: 'Maya', card: 'Card', bank: 'Bank', no_charge: 'No Charge' }
const STATUS_LABEL = {
  pending: 'Pending',
  accepted: 'Booked',
  arrived: 'Arrived',
  started: 'In Progress',
  inpatient: 'Inpatient',
  dispense: 'Dispensing',
  completed: 'Completed',
}

function fmtApptDay(day, time) {
  if (!day) return '—'
  const [y, m, d] = String(day).split('-').map(Number)
  const dateStr = y && m && d ? `${m}/${d}/${y}` : day
  return time ? `${dateStr} · ${time}` : dateStr
}

function sourceBadgeOf(a) {
  if (a.source === 'website') return { label: 'Online', cls: '' }
  if (a.kind === 'walk_in') return { label: 'Walk-in', cls: 'badge-warm' }
  return { label: SOURCE_LABEL[a.source] || a.source || 'Staff', cls: 'badge-soft' }
}

function CampaignDetail({ id }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [tab, setTab] = useState(null)

  useEffect(() => {
    let live = true
    setTab(null)
    api(`campaigns/${id}`).then((d) => {
      if (!live) return
      setData(d)
      if ((d.appointments || []).length > 0) setTab('appointments')
      else if ((d.receipts || []).length > 0) setTab('receipts')
      else setTab('recipients')
    }).catch((e) => live && setError(e))
    return () => { live = false }
  }, [id])

  if (error) return <div className="card-pad"><ErrorNote error={error} /></div>
  if (!data) return <div className="card-pad"><PawLoader label="Loading campaign details…" /></div>

  const { campaign: c, recipients, appointments = [], receipts = [] } = data
  const activeTab = tab || 'recipients'
  const bookedOwnerIds = new Set(appointments.map((a) => a.ownerId))
  const paidOwnerIds = new Set(receipts.map((r) => r.ownerId))
  const receiptTotal = receipts.reduce((sum, r) => sum + Number(r.amount || 0), 0)

  return (
    <div className="camp-detail">
      {c.smsText && <p className="camp-detail-copy"><strong>SMS Copy:</strong> {c.smsText}</p>}
      {c.emailSubject && <p className="camp-detail-copy"><strong>Email Subject:</strong> {c.emailSubject}</p>}

      <div className="inline-row" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'appointments' ? '' : 'btn-quiet'}`}
          onClick={() => setTab('appointments')}
        >
          Appointments ({appointments.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'receipts' ? '' : 'btn-quiet'}`}
          onClick={() => setTab('receipts')}
        >
          Receipts ({receipts.length}{receiptTotal > 0 ? ` · ${fmtPeso(receiptTotal)}` : ''})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'recipients' ? '' : 'btn-quiet'}`}
          onClick={() => setTab('recipients')}
        >
          Recipients ({recipients.length})
        </button>
      </div>

      {activeTab === 'appointments' && (
        appointments.length === 0 ? (
          <p className="cell-sub" style={{ margin: '8px 0 4px' }}>No attributed appointments yet within this campaign’s {c.attributionDays}-day window.</p>
        ) : (
          <>
            <p className="cell-sub" style={{ margin: '0 0 10px' }}>
              Non-cancelled appointments booked and scheduled within this campaign’s {c.attributionDays}-day window (routine future follow-ups excluded).
            </p>
            <table className="table">
              <thead>
                <tr><th>Date &amp; Time</th><th>Owner</th><th>Pet</th><th>Source</th><th>Status</th><th style={{ textAlign: 'right' }}>Income Generated</th><th>Visit</th></tr>
              </thead>
              <tbody>
                {appointments.map((a) => {
                  const sb = sourceBadgeOf(a)
                  return (
                    <tr key={a.id}>
                      <td data-label="Date & Time">
                        {fmtApptDay(a.day, a.time)}
                        {a.reason && <span className="cell-sub" style={{ display: 'block' }}>{a.reason}</span>}
                      </td>
                      <td data-label="Owner">
                        <Link to={`/clients/${a.ownerId}`}>{a.ownerName}</Link>
                      </td>
                      <td data-label="Pet">{a.petName}</td>
                      <td data-label="Source">
                        <span className={`badge ${sb.cls}`}>{sb.label}</span>
                        {a.source === 'staff' && a.bookedByName && (
                          <span className="cell-sub" style={{ display: 'block' }}>by {a.bookedByName}</span>
                        )}
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${a.status === 'completed' ? '' : 'badge-soft'}`}>
                          {STATUS_LABEL[a.status] || a.status}
                        </span>
                      </td>
                      <td data-label="Income Generated" style={{ textAlign: 'right', fontWeight: a.income > 0 ? 700 : 400 }}>
                        {a.income > 0 ? fmtPeso(a.income) : <span className="cell-sub">—</span>}
                      </td>
                      <td data-label="Visit">
                        <Link to={`/appointments/${a.id}`}>Open →</Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        )
      )}

      {activeTab === 'receipts' && (
        receipts.length === 0 ? (
          <p className="cell-sub" style={{ margin: '8px 0 4px' }}>No attributed receipts or payments recorded yet for this campaign.</p>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Date</th><th>Owner</th><th>For</th><th>Receipt</th><th>Method</th><th style={{ textAlign: 'right' }}>Amount</th></tr>
            </thead>
            <tbody>
              {receipts.map((r) => {
                const receiptHref = r.cashLineId
                  ? `/finances/receipts?day=${r.ledgerDay}&r=${r.cashLineId}`
                  : `/finances/receipts?day=${r.day}`
                return (
                  <tr key={r.id}>
                    <td data-label="Date">{fmtApptDay(r.day)}</td>
                    <td data-label="Owner">
                      <Link to={`/clients/${r.ownerId}`}>{r.ownerName}</Link>
                    </td>
                    <td data-label="For">
                      {r.appointmentId ? (
                        <Link to={`/appointments/${r.appointmentId}`}>
                          Visit{r.petName ? ` · ${r.petName}` : ''}
                        </Link>
                      ) : (
                        <span>Over-the-counter sale</span>
                      )}
                    </td>
                    <td data-label="Receipt">
                      <Link to={receiptHref}>
                        {r.receiptNo ? `Receipt #${r.receiptNo}` : 'View in Receipts →'}
                      </Link>
                      {r.reference && <span className="cell-sub" style={{ display: 'block' }}>Ref: {r.reference}</span>}
                    </td>
                    <td data-label="Method">
                      <span className="badge badge-soft">{METHOD_LABEL[r.method] || r.method}</span>
                    </td>
                    <td data-label="Amount" style={{ textAlign: 'right', fontWeight: 700 }}>
                      {fmtPeso(r.amount)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )
      )}

      {activeTab === 'recipients' && (
        <table className="table">
          <thead>
            <tr><th>Owner</th><th>Pets</th><th>SMS</th><th>Email</th><th>Sent</th></tr>
          </thead>
          <tbody>
            {recipients.map((r) => (
              <tr key={r.id}>
                <td data-label="Owner">
                  <div className="inline-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                    {r.ownerId ? <Link to={`/clients/${r.ownerId}`}>{r.ownerName}</Link> : r.ownerName}
                    {r.ownerId && paidOwnerIds.has(r.ownerId) && <span className="badge">Paid</span>}
                    {r.ownerId && !paidOwnerIds.has(r.ownerId) && bookedOwnerIds.has(r.ownerId) && <span className="badge badge-soft">Booked</span>}
                  </div>
                  <span className="cell-sub" style={{ display: 'block' }}>{r.customerNo || ''} {r.mobileLocal ? `· ${r.mobileLocal}` : ''}</span>
                </td>
                <td data-label="Pets">{r.petNames || '—'}</td>
                <td data-label="SMS">
                  <span className={`badge ${r.smsStatus === 'sent' ? '' : r.smsStatus === 'failed' ? 'badge-warn' : 'badge-soft'}`}>
                    {r.smsStatus}{r.smsStatus === 'sent' && r.smsCredits ? ` (${r.smsCredits} cr)` : ''}
                  </span>
                  {r.smsError && <span className="cell-sub" style={{ display: 'block', color: 'var(--red)' }}>{r.smsError}</span>}
                </td>
                <td data-label="Email">
                  <span className={`badge ${r.emailStatus === 'sent' ? '' : r.emailStatus === 'failed' ? 'badge-warn' : 'badge-soft'}`}>{r.emailStatus}</span>
                  {r.emailError && <span className="cell-sub" style={{ display: 'block', color: 'var(--red)' }}>{r.emailError}</span>}
                </td>
                <td data-label="Sent"><span className="cell-sub">{fmtDate(r.sentAt)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function CampaignBuilder({ meta, onCancel, onLaunched }) {
  const toast = useToast()
  const init = meta.initialTemplate
  const defaultSeg = meta.segments.find((s) => s.key === (init?.segment || 'grooming_comeback')) || meta.segments[0]

  const [name, setName] = useState(init?.name || `Blast - ${defaultSeg.label}`)
  const [templateKey, setTemplateKey] = useState(init?.key || null)
  const [channel, setChannel] = useState(init?.channel || (meta.ready.sms && meta.ready.email ? 'both' : meta.ready.sms ? 'sms' : 'email'))
  const [attributionDays, setAttributionDays] = useState(init?.attributionDays ?? 14)
  const [segment, setSegment] = useState(defaultSeg.key)
  const [segmentParams, setSegmentParams] = useState(init?.segmentParams || defaultSeg.defaultParams)
  const [fatigueDays, setFatigueDays] = useState(init?.fatigueDays ?? 14)
  const [excludeBooked, setExcludeBooked] = useState(true)
  const [smsText, setSmsText] = useState(init?.smsText || '')
  const [emailSubject, setEmailSubject] = useState(init?.emailSubject || '')
  const [emailIntro, setEmailIntro] = useState(init?.emailIntro || '')

  const [preview, setPreview] = useState(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [previewError, setPreviewError] = useState(null)
  const [selected, setSelected] = useState(() => new Set())
  const [showRecipients, setShowRecipients] = useState(true)
  const [previewRecipKey, setPreviewRecipKey] = useState('sample')

  const [testMobile, setTestMobile] = useState('')
  const [testEmail, setTestEmail] = useState('')
  const [testing, setTesting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState(null)

  const smsRef = useRef(null)
  const segDef = meta.segments.find((s) => s.key === segment) || meta.segments[0]
  const activeTemplate = meta.templates.find((t) => t.key === templateKey)
  const wantSms = channel === 'sms' || channel === 'both'
  const wantEmail = channel === 'email' || channel === 'both'

  // Fetch live audience preview whenever segment, params, channel, or guards change
  useEffect(() => {
    let live = true
    setLoadingPreview(true)
    setPreviewError(null)
    const timer = setTimeout(() => {
      api('campaigns/preview', {
        method: 'POST',
        body: { segment, segmentParams, channel, fatigueDays, excludeBooked, smsText, emailSubject, emailIntro },
      })
        .then((d) => {
          if (!live) return
          setPreview(d)
          setSelected(new Set(d.recipients.filter((r) => r.defaultSelected).map((r) => r.key)))
        })
        .catch((e) => live && setPreviewError(e))
        .finally(() => live && setLoadingPreview(false))
    }, 220)
    return () => { live = false; clearTimeout(timer) }
  }, [segment, JSON.stringify(segmentParams), channel, fatigueDays, excludeBooked]) // eslint-disable-line react-hooks/exhaustive-deps

  function onSegmentChange(newKey) {
    const def = meta.segments.find((s) => s.key === newKey)
    setSegment(newKey)
    setTemplateKey(null)
    if (def) setSegmentParams(def.defaultParams)
  }

  function insertChip(token) {
    const el = smsRef.current
    if (!el) { setSmsText((t) => `${t}${token}`); return }
    const s = el.selectionStart ?? smsText.length
    const e = el.selectionEnd ?? smsText.length
    setSmsText(`${smsText.slice(0, s)}${token}${smsText.slice(e)}`)
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + token.length, s + token.length) })
  }

  // Re-compute exact per-recipient SMS length & credits locally as the user edits copy!
  const enrichedRecipients = useMemo(() => {
    const list = preview?.recipients || []
    return list.map((r) => {
      const rendered = renderLocalSms(smsText, r.ownerName, r.pets)
      return {
        ...r,
        liveSms: rendered.text,
        liveChars: rendered.info.length,
        liveParts: rendered.info.parts || (wantSms ? 1 : 0),
        liveSpecial: rendered.info.special,
      }
    })
  }, [preview, smsText, wantSms])

  const selectedList = useMemo(() => enrichedRecipients.filter((r) => selected.has(r.key)), [enrichedRecipients, selected])
  const smsTargets = useMemo(() => selectedList.filter((r) => r.canSms), [selectedList])
  const emailTargets = useMemo(() => selectedList.filter((r) => r.canEmail), [selectedList])
  const totalSmsCredits = useMemo(() => smsTargets.reduce((sum, r) => sum + r.liveParts, 0), [smsTargets])
  const multiPartCount = useMemo(() => smsTargets.filter((r) => r.liveParts > 1).length, [smsTargets])
  const remainingCap = Math.max(0, (preview?.dailyCap ?? meta.dailyCap) - (preview?.todayUsage?.credits ?? meta.todayUsage?.credits ?? 0))
  const overCap = wantSms && totalSmsCredits > remainingCap

  const previewTarget = previewRecipKey === 'sample'
    ? { ownerName: 'Maria Santos', pets: ['Coco'] }
    : enrichedRecipients.find((r) => r.key === previewRecipKey) || { ownerName: 'Maria Santos', pets: ['Coco'] }
  const sampleRendered = renderLocalSms(smsText, previewTarget.ownerName, previewTarget.pets)
  const sampleEmailSubject = fillIn(emailSubject || '', { first_name: sampleRendered.first, pets: sampleRendered.petStr })
  const sampleEmailIntro = fillIn(emailIntro || '', { first_name: sampleRendered.first, pets: sampleRendered.petStr })

  const dow = manilaDow()
  const groomScheduleWarn = templateKey === 'dec_groom_protect' && (dow === 0 || dow === 1)

  function toggleOne(key) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }
  function selectCleanOnly() {
    setSelected(new Set(enrichedRecipients.filter((r) => !r.warnings?.length).map((r) => r.key)))
  }
  function selectFirstN(n) {
    const clean = enrichedRecipients.filter((r) => !r.warnings?.length).slice(0, n)
    setSelected(new Set(clean.map((r) => r.key)))
  }

  async function sendTest() {
    setTesting(true)
    setSendError(null)
    try {
      await api('campaigns/test', {
        method: 'POST',
        body: {
          channel,
          mobile: testMobile,
          email: testEmail,
          smsText,
          emailSubject,
          emailIntro,
          sampleName: previewTarget.ownerName,
          samplePets: previewTarget.pets,
        },
      })
      toast('Test message sent!')
    } catch (err) {
      setSendError(err)
    } finally {
      setTesting(false)
    }
  }

  async function launchNow() {
    setSending(true)
    setSendError(null)
    try {
      const res = await api('campaigns', {
        method: 'POST',
        body: {
          name,
          templateKey,
          channel,
          segment,
          segmentParams,
          fatigueDays,
          attributionDays,
          excludeBooked,
          smsText,
          emailSubject,
          emailIntro,
          selectedKeys: [...selected],
        },
      })
      toast(`Campaign sent to ${res.sentCount} recipient${res.sentCount === 1 ? '' : 's'}!`)
      onLaunched()
    } catch (err) {
      setSendError(err)
      setConfirmOpen(false)
    } finally {
      setSending(false)
    }
  }

  const sup = preview?.suppressed
  const supItems = sup ? [
    [sup.deceasedOrNoPet, 'deceased / no living pet'],
    [sup.bereaved, 'bereaved (<90d)'],
    [sup.fatigue, 'fatigue cooldown'],
    [sup.alreadyBooked, 'already booked / recent visit'],
    [sup.lapsedOneStrike, 'lapsed one-strike'],
    [sup.optedOut, 'opted out'],
    [sup.duplicateMobile, 'shared mobile'],
    [sup.noContact, 'no mobile/email'],
  ].filter(([n]) => n > 0) : []

  return (
    <div className="stack">
      <div className="inline-row" style={{ justifyContent: 'space-between' }}>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onCancel}><ArrowLeft aria-hidden /> Back to Campaigns</button>
      </div>

      {activeTemplate?.scheduleHint && (
        <div className="alert" role="note">
          <Sparkles aria-hidden />
          <div>
            <strong>Promo &amp; Schedule Check:</strong> {activeTemplate.scheduleHint}
            {groomScheduleWarn && ' Today is Sunday/Monday — consider launching Tuesday afternoon or Wednesday morning so clients book right as the Wed–Sun window opens.'}
          </div>
        </div>
      )}

      {/* 1. Campaign Scope */}
      <section className="card card-pad stack">
        <h2 style={{ margin: 0 }}>1. Campaign Scope</h2>
        <div className="camp-grid-4">
          <label className="field">
            <span>Campaign Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="e.g. Dec Blast - Groom + Protect" />
          </label>
          <label className="field">
            <span>Mode</span>
            <select value="blast" disabled>
              <option value="blast">One-time blast (send to matched list now)</option>
            </select>
          </label>
          <label className="field">
            <span>Channel</span>
            <select value={channel} onChange={(e) => setChannel(e.target.value)}>
              <option value="both">SMS + Email (Semaphore &amp; Resend)</option>
              <option value="sms">SMS only (Semaphore)</option>
              <option value="email">Email only (Resend)</option>
            </select>
          </label>
          <label className="field">
            <span>Attribution Window (Days)</span>
            <input type="number" min={1} max={90} value={attributionDays} onChange={(e) => setAttributionDays(Number(e.target.value) || 14)} />
          </label>
        </div>
      </section>

      {/* 2. Target Audience */}
      <section className="card card-pad stack">
        <h2 style={{ margin: 0 }}>2. Target Audience</h2>
        <div className="camp-grid-3">
          <label className="field">
            <span>Audience Segment</span>
            <select value={segment} onChange={(e) => onSegmentChange(e.target.value)}>
              {meta.segments.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            <span className="field-hint">{segDef.description}</span>
          </label>

          <div className="form-row">
            {segDef.paramLabels?.minDays && (
              <label className="field">
                <span>{segDef.paramLabels.minDays}</span>
                <input type="number" min={0} max={730} value={segmentParams.minDays ?? 0} onChange={(e) => setSegmentParams((p) => ({ ...p, minDays: Number(e.target.value) || 0 }))} />
              </label>
            )}
            {segDef.paramLabels?.maxDays && (
              <label className="field">
                <span>{segDef.paramLabels.maxDays}</span>
                <input type="number" min={1} max={730} value={segmentParams.maxDays ?? 180} onChange={(e) => setSegmentParams((p) => ({ ...p, maxDays: Number(e.target.value) || 180 }))} />
              </label>
            )}
          </div>

          <label className="field">
            <span>Fatigue Guard (Skip in Last X Days)</span>
            <input type="number" min={0} max={90} value={fatigueDays} onChange={(e) => setFatigueDays(Number(e.target.value) || 0)} />
            <span className="field-hint">Skips owners who got a campaign or recent reminder.</span>
          </label>
        </div>

        <div className="inline-row" style={{ flexWrap: 'wrap', gap: 16 }}>
          <label className="check">
            <input type="checkbox" checked={excludeBooked} onChange={(e) => setExcludeBooked(e.target.checked)} />
            <span>Skip owners already booked in the next 14 days or visited in the last 7 days</span>
          </label>
        </div>

        {preview?.warning && <div className="alert"><TriangleAlert aria-hidden /><div>{preview.warning}</div></div>}
        <ErrorNote error={previewError} />

        {/* Summary Bar */}
        <div className="camp-summary">
          <div className="camp-summary-text">
            {loadingPreview ? (
              <span>Checking eligible recipients…</span>
            ) : (
              <>
                <strong>{selectedList.length} recipient{selectedList.length === 1 ? '' : 's'} selected</strong>
                {wantSms && (
                  <>
                    {' · '}Est. <strong style={overCap ? { color: 'var(--red)' } : undefined}>{totalSmsCredits} SMS credit{totalSmsCredits === 1 ? '' : 's'}</strong>
                    {' '}(today’s cap remaining: {remainingCap} / {preview?.dailyCap ?? meta.dailyCap})
                  </>
                )}
                {wantEmail && <> {' · '}<strong>{emailTargets.length} email{emailTargets.length === 1 ? '' : 's'}</strong></>}
              </>
            )}
            {supItems.length > 0 && (
              <span className="cell-sub" style={{ display: 'block', marginTop: 4 }}>
                Auto-protected &amp; excluded: {supItems.map(([n, l]) => `${n} ${l}`).join(' · ')}
              </span>
            )}
          </div>
          <div className="inline-row" style={{ flexWrap: 'wrap', gap: 8 }}>
            {enrichedRecipients.length > 60 && (
              <button type="button" className="btn btn-quiet btn-sm" onClick={() => selectFirstN(60)}>Select First 60</button>
            )}
            <button type="button" className="btn btn-quiet btn-sm" onClick={selectCleanOnly}>Select Safe Only</button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setSelected(new Set())}>Clear All</button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => setShowRecipients((v) => !v)}>
              {showRecipients ? <><EyeOff aria-hidden /> Hide Recipients</> : <><Eye aria-hidden /> Show Recipients</>}
            </button>
          </div>
        </div>

        {overCap && (
          <div className="alert alert-danger" role="alert">
            <ShieldAlert aria-hidden />
            <div>
              <strong>Over Today’s Daily SMS Cap:</strong> Selected recipients need {totalSmsCredits} SMS credits, but only {remainingCap} remain today. Uncheck some recipients or use “Select First 60” to pace the blast across days.
            </div>
          </div>
        )}

        {showRecipients && !loadingPreview && (
          enrichedRecipients.length === 0 ? (
            <Empty icon={Megaphone} title="No Matching Recipients" text="No owners match these filters after deceased-pet, fatigue, and booking safety guards." />
          ) : (
            <div className="camp-table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th style={{ width: 38 }}></th>
                    <th>Owner</th>
                    <th>Living Pet(s)</th>
                    <th>Last Visit</th>
                    <th>Visits</th>
                    <th>Delivery</th>
                  </tr>
                </thead>
                <tbody>
                  {enrichedRecipients.map((r) => {
                    const isChecked = selected.has(r.key)
                    return (
                      <tr key={r.key} className={r.warnings?.length ? 'camp-row-warn' : ''}>
                        <td>
                          <input type="checkbox" checked={isChecked} onChange={() => toggleOne(r.key)} aria-label={`Select ${r.ownerName}`} />
                        </td>
                        <td data-label="Owner">
                          <div>
                            {r.ownerId ? <Link to={`/clients/${r.ownerId}`} target="_blank" rel="noreferrer"><strong>{r.ownerName}</strong></Link> : <strong>{r.ownerName}</strong>}
                            <span className="cell-sub"> {r.customerNo}</span>
                          </div>
                          {r.warnings?.length > 0 && (
                            <div className="inline-row" style={{ gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                              {r.warnings.map((w) => (
                                <span key={w.code} className={`badge ${w.code === 'check_pet_status' ? 'badge-warn' : 'badge-warm'}`} title="Unchecked by default for safety. Review owner record before including.">
                                  {w.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </td>
                        <td data-label="Living Pet(s)">
                          <span>{r.petNames}</span>
                        </td>
                        <td data-label="Last Visit"><span className="cell-sub">{r.lastVisit || '—'}</span></td>
                        <td data-label="Visits">{r.visits}</td>
                        <td data-label="Delivery">
                          <div className="inline-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                            {r.canSms && (
                              <span className={`badge ${r.liveParts > 1 ? 'badge-warm' : 'badge-soft'}`} title={r.liveSms}>
                                SMS · {r.liveParts} cr
                              </span>
                            )}
                            {r.canEmail && <span className="badge badge-soft">Email</span>}
                            <button type="button" className="btn-link" onClick={() => setPreviewRecipKey(r.key)}>Preview</button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>

      {/* 3. Message Wording */}
      <section className="card card-pad stack">
        <div className="inline-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <h2 style={{ margin: 0 }}>3. Message Wording</h2>
          <div className="inline-row" style={{ gap: 6 }}>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => insertChip('{first_name}')}>+ {'{first_name}'}</button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => insertChip('{pets}')}>+ {'{pets}'}</button>
          </div>
        </div>

        {wantSms && (
          <div className="field">
            <span>SMS Text</span>
            <textarea ref={smsRef} rows={3} value={smsText} onChange={(e) => setSmsText(e.target.value)} maxLength={459} placeholder="Hi {first_name}! ..." />
            <span className="field-hint">
              {sampleRendered.info.length} / {sampleRendered.info.limit} chars ({previewTarget.ownerName.split(' ')[0]} · {sampleRendered.petStr}) · <strong>{sampleRendered.info.parts || 0} text ({sampleRendered.info.parts || 0} credit{sampleRendered.info.parts === 1 ? '' : 's'})</strong>
              {sampleRendered.info.special.length > 0 && (
                <span style={{ color: 'var(--red)' }}> · Non-GSM characters ({sampleRendered.info.special.join(' ')}) cut limit to 70 chars/credit!</span>
              )}
              {multiPartCount > 0 && (
                <span style={{ color: 'var(--red)' }}> · {multiPartCount} selected recipient{multiPartCount === 1 ? '' : 's'} exceed 160 chars (2+ credits) due to longer pet names.</span>
              )}
            </span>
          </div>
        )}

        {wantEmail && (
          <div className="stack">
            <label className="field">
              <span>Email Subject</span>
              <input value={emailSubject} onChange={(e) => setEmailSubject(e.target.value)} maxLength={160} placeholder="e.g. 20% off {pets}'s grooming this December (Wed-Sun)" />
            </label>
            <label className="field">
              <span>Email Message</span>
              <textarea rows={3} value={emailIntro} onChange={(e) => setEmailIntro(e.target.value)} maxLength={1500} placeholder="Opening paragraph sent in the Hanna Pet Wellness Center email template…" />
            </label>
          </div>
        )}

        {/* Live Preview Box */}
        <div className="camp-preview-box">
          <div className="inline-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
            <span className="label">Live Message Preview</span>
            <select value={previewRecipKey} onChange={(e) => setPreviewRecipKey(e.target.value)} style={{ maxWidth: 260, height: 34 }}>
              <option value="sample">Sample (Maria Santos · Coco)</option>
              {selectedList.slice(0, 40).map((r) => (
                <option key={r.key} value={r.key}>{r.ownerName} ({r.petNames})</option>
              ))}
            </select>
          </div>
          {wantSms && (
            <div className="camp-sms-bubble">
              <span className="cell-sub" style={{ display: 'block', marginBottom: 4 }}>From {meta.ready.sender} · {sampleRendered.info.length} chars · {sampleRendered.info.parts || 0} credit</span>
              <div>{sampleRendered.text || 'Enter SMS wording above…'}</div>
            </div>
          )}
          {wantEmail && (
            <div className="camp-email-preview">
              <div style={{ fontWeight: 700, color: 'var(--heading)', marginBottom: 4 }}>Subject: {sampleEmailSubject || '—'}</div>
              <div>Hi {sampleRendered.first},</div>
              <p style={{ margin: '8px 0' }}>{sampleEmailIntro || 'Enter email wording above…'}</p>
              <span className="cell-sub">
                {['barkada_groom', 'grooming_comeback'].includes(segment) || (smsText && !/\/book\b/i.test(smsText))
                  ? 'Includes clinic phone numbers ((02) 8899-8194 · 0968 661 0021), clinic footer, and opt-out note.'
                  : 'Includes Book Online link (hannapetwellnesscenter.com/book), clinic footer, and opt-out note.'}
              </span>
            </div>
          )}
        </div>

        {/* Send Test Row */}
        <div className="camp-test-bar">
          <span className="label" style={{ alignSelf: 'center' }}>Send Test First</span>
          {wantSms && <input value={testMobile} onChange={(e) => setTestMobile(e.target.value)} placeholder="Your mobile (e.g. 0917 123 4567)" inputMode="tel" />}
          {wantEmail && <input value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="Your email" type="email" />}
          <button type="button" className="btn btn-quiet btn-sm" onClick={sendTest} disabled={testing}>
            <Send aria-hidden /> {testing ? 'Sending Test…' : 'Send Test'}
          </button>
        </div>

        <ErrorNote error={sendError} />

        {/* Confirmation Box or Launch Action */}
        {confirmOpen ? (
          <div className="camp-confirm">
            <div>
              <h3 style={{ margin: '0 0 6px' }}>Confirm Campaign Send</h3>
              <p style={{ margin: 0 }}>
                You are about to send <strong>{name}</strong> to <strong>{selectedList.length} recipient{selectedList.length === 1 ? '' : 's'}</strong>
                {wantSms ? <> ({smsTargets.length} SMS · <strong>{totalSmsCredits} credits</strong>)</> : null}
                {wantEmail ? <> ({emailTargets.length} email{emailTargets.length === 1 ? '' : 's'})</> : null}.
                This cannot be undone once sent to Semaphore/Resend.
              </p>
            </div>
            <div className="inline-row" style={{ gap: 8 }}>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirmOpen(false)} disabled={sending}>Cancel</button>
              <button type="button" className="btn" onClick={launchNow} disabled={sending}>
                <Send aria-hidden /> {sending ? 'Sending Campaign…' : 'Confirm and Send Now'}
              </button>
            </div>
          </div>
        ) : (
          <div className="inline-row" style={{ justifyContent: 'flex-end', gap: 10 }}>
            <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
            <button
              type="button"
              className="btn"
              disabled={!selectedList.length || overCap || !name.trim() || (wantSms && !smsText.trim()) || (wantEmail && (!emailSubject.trim() || !emailIntro.trim()))}
              onClick={() => setConfirmOpen(true)}
            >
              <CheckCircle2 aria-hidden /> Review and Send ({selectedList.length})
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

export default function CampaignsPage() {
  const staff = useStaff()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [builder, setBuilder] = useState(null) // null | { initialTemplate }
  const [expandedId, setExpandedId] = useState(null)
  const [mainTab, setMainTab] = useState('blasts') // 'blasts' | 'referrals'

  function load() {
    setError(null)
    api('campaigns').then(setData).catch(setError)
  }

  useEffect(() => {
    if (canManage(staff)) load()
  }, [staff]) // eslint-disable-line react-hooks/exhaustive-deps

  const head = (
    <PageHead
      crumbs={[{ label: 'Clinic' }, { label: 'Campaigns' }]}
      title="Campaigns"
      intro="Targeted SMS & email blasts and automated Refer a Fur-Parent SMS referral tracking."
      action={!builder && data && mainTab === 'blasts' ? (
        <button type="button" className="btn" onClick={() => setBuilder({ initialTemplate: null })}>
          <Plus aria-hidden /> New Campaign
        </button>
      ) : null}
    />
  )

  if (!canManage(staff)) return <>{head}<ErrorNote error={new Error('Only an owner or admin can open Campaigns.')} /></>
  if (error) return <>{head}<ErrorNote error={error} /></>
  if (!data) return <>{head}<PawLoader label="Loading campaigns…" /></>

  if (builder) {
    return (
      <>
        {head}
        <CampaignBuilder
          meta={{ ...data, initialTemplate: builder.initialTemplate }}
          onCancel={() => setBuilder(null)}
          onLaunched={() => { setBuilder(null); load() }}
        />
      </>
    )
  }

  const channelsText = data.ready.sms && data.ready.email ? 'SMS & Email' : data.ready.sms ? 'SMS Only' : data.ready.email ? 'Email Only' : 'Not Set Up'

  return (
    <>
      {head}

      <div className="inline-row" style={{ gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button type="button" className={`btn btn-sm ${mainTab === 'blasts' ? '' : 'btn-quiet'}`} onClick={() => setMainTab('blasts')}>
          <Megaphone size={15} aria-hidden /> SMS &amp; Email Blasts
        </button>
        <button type="button" className={`btn btn-sm ${mainTab === 'referrals' ? '' : 'btn-quiet'}`} onClick={() => setMainTab('referrals')}>
          <Sparkles size={15} aria-hidden /> Refer a Fur-Parent (SMS)
        </button>
      </div>

      {mainTab === 'referrals' ? (
        <ReferralsPanel />
      ) : (
        <>
      {/* Top 4 KPI Cards */}
      <div className="stat-grid sms-stats">
        <div className="card stat">
          <div className="stat-top"><span className="label">Semaphore Credits</span><Coins aria-hidden /></div>
          <div className="stat-value">{data.balance != null ? data.balance.toLocaleString('en-PH') : '—'}</div>
          <span className="cell-sub">Sender: {data.ready.sender}</span>
        </div>
        <div className="card stat">
          <div className="stat-top"><span className="label">Texts Sent Today</span><MessageSquareText aria-hidden /></div>
          <div className="stat-value">{data.todayUsage.credits} / {data.dailyCap}</div>
          <span className="cell-sub">Daily SMS credit cap</span>
        </div>
        <div className="card stat">
          <div className="stat-top"><span className="label">Channels Ready</span><Mail aria-hidden /></div>
          <div className="stat-value" style={{ fontSize: 'var(--fs-h2)' }}>{channelsText}</div>
          <span className="cell-sub">10 AM–7 PM Manila time</span>
        </div>
        <div className="card stat">
          <div className="stat-top"><span className="label">Campaign Revenue</span><TrendingUp aria-hidden /></div>
          <div className="stat-value">{fmtPeso(data.totalRevenue)}</div>
          <span className="cell-sub">Last-touch attributed</span>
        </div>
      </div>

      {/* Ready-to-launch templates */}
      <section className="card card-pad" style={{ marginBottom: 16 }}>
        <h2 style={{ margin: '0 0 4px' }}>Ready-to-Launch Templates</h2>
        <p className="cell-sub" style={{ margin: '0 0 14px' }}>
          Pick a template to pre-fill the audience filter and 1-credit SMS copy — you can review every recipient and send a test before launching.
        </p>
        <div className="camp-templates">
          {data.templates.map((t) => (
            <button key={t.key} type="button" className="btn btn-quiet btn-sm" onClick={() => setBuilder({ initialTemplate: t })}>
              {t.pill}
            </button>
          ))}
        </div>
      </section>

      {/* Campaign List */}
      <section className="card">
        <div className="card-head">
          <div>
            <h2>Your Campaigns ({data.campaigns.length})</h2>
            <p>Click any campaign to inspect delivery statuses and copy.</p>
          </div>
        </div>
        {data.campaigns.length === 0 ? (
          <Empty icon={Megaphone} title="No Campaigns Yet" text="Pick a template above or click New Campaign to preview your audience and send a test." />
        ) : (
          <div className="camp-list">
            {data.campaigns.map((c) => {
              const open = expandedId === c.id
              return (
                <div key={c.id} className="camp-item">
                  <button type="button" className="camp-item-row" onClick={() => setExpandedId(open ? null : c.id)} aria-expanded={open}>
                    <div className="camp-item-main">
                      <div className="inline-row" style={{ gap: 8, flexWrap: 'wrap' }}>
                        <strong>{c.name}</strong>
                        <span className={`badge ${c.status === 'completed' ? '' : c.status === 'failed' ? 'badge-warn' : 'badge-soft'}`}>{c.status}</span>
                      </div>
                      <span className="cell-sub">
                        One-time blast · {CHANNEL_LABEL[c.channel] || c.channel} · {c.attributionDays}d window · Created {fmtDate(c.createdAt)}
                      </span>
                    </div>
                    <div className="camp-item-metrics">
                      <span><strong>{c.stats.sent}</strong> sent</span>
                      <span><strong>{c.stats.booked}</strong> booked</span>
                      <span><strong>{c.stats.returned}</strong> returned</span>
                      <span><strong>{c.stats.paid}</strong> paid</span>
                      <span className="camp-rev"><strong>{fmtPeso(c.stats.revenue)}</strong></span>
                      {open ? <ChevronUp size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
                    </div>
                  </button>
                  {open && <CampaignDetail id={c.id} />}
                </div>
              )
            })}
          </div>
        )}
      </section>
        </>
      )}
    </>
  )
}
