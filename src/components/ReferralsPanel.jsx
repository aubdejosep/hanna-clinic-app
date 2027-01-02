// Refer a Fur-Parent tracker & automated SMS workflow inside Clinic Operations ▸ Campaigns.

import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, Gift, Info, RefreshCw, Search, Send, Users } from 'lucide-react'
import { Empty, ErrorNote, PawLoader, useToast } from './ui.jsx'
import { api } from '../lib/api.js'

const STATUS_BADGE = {
  pending: { label: 'Code Sent (Pending)', cls: 'badge-warm' },
  completed: { label: 'Visit Completed', cls: '' },
  rewarded: { label: 'Reward Claimed', cls: 'badge-soft' },
  cancelled: { label: 'Cancelled', cls: 'badge-warn' },
}

const fmtDate = (iso) => {
  if (!iso) return '—'
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? String(iso).slice(0, 10) : d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' })
}

export default function ReferralsPanel() {
  const toast = useToast()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [query, setQuery] = useState('')
  const [busyId, setBusyId] = useState(null)

  const [referrerName, setReferrerName] = useState('')
  const [referrerPhone, setReferrerPhone] = useState('')
  const [referredName, setReferredName] = useState('')
  const [referredPhone, setReferredPhone] = useState('')
  const [notes, setNotes] = useState('')
  const [sendSms, setSendSms] = useState(true)
  const [creating, setCreating] = useState(false)
  const [formError, setFormError] = useState(null)

  function load() {
    setError(null)
    api('referrals').then(setData).catch(setError)
  }

  useEffect(() => { load() }, [])

  const filtered = useMemo(() => {
    const list = data?.referrals || []
    const q = query.trim().toLowerCase()
    if (!q) return list
    return list.filter((r) =>
      [r.code, r.referrerName, r.referrerPhone, r.referredName, r.referredPhone, r.status]
        .some((v) => String(v || '').toLowerCase().includes(q)),
    )
  }, [data, query])

  async function onCreate(e) {
    e.preventDefault()
    setCreating(true)
    setFormError(null)
    try {
      const created = await api('referrals', {
        method: 'POST',
        body: { referrerName, referrerPhone, referredName, referredPhone, notes, sendSms },
      })
      toast(
        created.referredSmsSentAt
          ? `Referral ${created.code} created & SMS sent to ${created.referredName}!`
          : created.referredSmsError
            ? `Referral ${created.code} created, but SMS failed: ${created.referredSmsError}`
            : `Referral ${created.code} created.`,
      )
      setReferrerName('')
      setReferrerPhone('')
      setReferredName('')
      setReferredPhone('')
      setNotes('')
      load()
    } catch (err) {
      setFormError(err)
    } finally {
      setCreating(false)
    }
  }

  async function runAction(id, action, extra = {}) {
    setBusyId(id)
    try {
      const updated = await api(`referrals/${id}`, { method: 'PATCH', body: { action, ...extra } })
      if (action === 'complete') {
        toast(
          updated.referrerSmsSentAt
            ? `Visit completed! Reward SMS sent to ${updated.referrerName} (Referral #${updated.milestoneNum}).`
            : `Visit completed (Referral #${updated.milestoneNum}).${updated.referrerSmsError ? ` SMS note: ${updated.referrerSmsError}` : ''}`,
        )
      } else if (action === 'reward') {
        toast(`Marked ${updated.code} reward as claimed.`)
      } else if (action === 'resend_referred') {
        toast(`Re-sent referral code SMS to ${updated.referredName}.`)
      } else if (action === 'resend_referrer') {
        toast(`Re-sent reward SMS to ${updated.referrerName}.`)
      } else {
        toast(`Updated ${updated.code}.`)
      }
      load()
    } catch (err) {
      toast(err.message || 'Action failed.')
    } finally {
      setBusyId(null)
    }
  }

  if (error) return <ErrorNote error={error} />
  if (!data) return <PawLoader label="Loading referrals…" />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* KPI Row */}
      <div className="stat-grid sms-stats">
        <div className="card stat">
          <div className="stat-top"><span className="label">Total Referrals</span><Users aria-hidden /></div>
          <div className="stat-value">{data.counts.total}</div>
          <span className="cell-sub">Sender: {data.sender}</span>
        </div>
        <div className="card stat">
          <div className="stat-top"><span className="label">Pending Visit</span><Send aria-hidden /></div>
          <div className="stat-value">{data.counts.pending}</div>
          <span className="cell-sub">Code sent to friend</span>
        </div>
        <div className="card stat">
          <div className="stat-top"><span className="label">Unlocked Rewards</span><Gift aria-hidden /></div>
          <div className="stat-value">{data.counts.completed}</div>
          <span className="cell-sub">Ready for referrer to claim</span>
        </div>
        <div className="card stat">
          <div className="stat-top"><span className="label">Rewards Claimed</span><CheckCircle2 aria-hidden /></div>
          <div className="stat-value">{data.counts.rewarded}</div>
          <span className="cell-sub">Completed full loop</span>
        </div>
      </div>

      {/* Create Referral & Send Code SMS */}
      <section className="card card-pad">
        <h2 style={{ margin: '0 0 4px' }}>Log New Referral &amp; Send Code SMS</h2>
        <p className="cell-sub" style={{ margin: '0 0 14px' }}>
          Generates a unique <strong>HANNA-XXXX</strong> code and immediately texts the referred friend with their perk instructions (Free Nail Trim + Ear Cleaning w/ any paid vet or grooming visit).
        </p>
        <form onSubmit={onCreate} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="form-row">
            <label className="field">
              <span>Referrer Name (Existing or Non-Client)</span>
              <input value={referrerName} onChange={(e) => setReferrerName(e.target.value)} placeholder="e.g. Maria Santos" required />
            </label>
            <label className="field">
              <span>Referrer Mobile (PH)</span>
              <input value={referrerPhone} onChange={(e) => setReferrerPhone(e.target.value)} placeholder="09XX XXX XXXX" required />
            </label>
          </div>
          <div className="form-row">
            <label className="field">
              <span>Referred Friend’s Name (New Client)</span>
              <input value={referredName} onChange={(e) => setReferredName(e.target.value)} placeholder="e.g. Anna Reyes" required />
            </label>
            <label className="field">
              <span>Referred Friend’s Mobile (PH)</span>
              <input value={referredPhone} onChange={(e) => setReferredPhone(e.target.value)} placeholder="09XX XXX XXXX" required />
            </label>
          </div>
          <label className="field">
            <span>Notes (Optional)</span>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Interested in Shih Tzu grooming or puppy vaccines" />
          </label>
          <div className="inline-row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <label className="check">
              <input type="checkbox" checked={sendSms} onChange={(e) => setSendSms(e.target.checked)} />
              <span>Immediately send referral code SMS to friend via Semaphore</span>
            </label>
            <button type="submit" className="btn" disabled={creating}>
              <Send aria-hidden /> {creating ? 'Creating…' : sendSms ? 'Create & Send Code SMS' : 'Create Referral Code'}
            </button>
          </div>
          <ErrorNote error={formError} />
        </form>
      </section>

      {/* Referrals Table */}
      <section className="card">
        <div className="card-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h2>Refer a Fur-Parent Tracker ({filtered.length})</h2>
            <p>When a referred friend completes a paid visit, click <strong>Complete &amp; SMS Referrer</strong> to unlock &amp; text their reward (auto-detects every 3rd-referral Free Full Grooming milestone).</p>
          </div>
          <div className="inline-row" style={{ gap: 8 }}>
            <div style={{ position: 'relative' }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 10, opacity: 0.55 }} aria-hidden />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search code, name, or mobile…"
                style={{ paddingLeft: 32, minWidth: 230 }}
              />
            </div>
            <button type="button" className="btn btn-quiet btn-sm" onClick={load}><RefreshCw size={14} aria-hidden /> Refresh</button>
          </div>
        </div>

        {filtered.length === 0 ? (
          <Empty icon={Gift} title="No Referrals Yet" text="Log your first Refer a Fur-Parent entry above to generate a HANNA-XXXX code and send the welcome SMS." />
        ) : (
          <div className="camp-table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Referrer</th>
                  <th>Referred Friend</th>
                  <th>Status</th>
                  <th>SMS Logs</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => {
                  const st = STATUS_BADGE[r.status] || { label: r.status, cls: 'badge-soft' }
                  const isBusy = busyId === r.id
                  const isMilestone = r.milestoneNum && r.milestoneNum % 3 === 0
                  return (
                    <tr key={r.id}>
                      <td data-label="Code">
                        <strong>{r.code}</strong>
                        <span className="cell-sub" style={{ display: 'block' }}>{fmtDate(r.createdAt)}</span>
                      </td>
                      <td data-label="Referrer">
                        <strong>{r.referrerName}</strong>
                        <span className="cell-sub" style={{ display: 'block' }}>{r.referrerPhone}</span>
                        {r.milestoneNum ? (
                          <span className={`badge ${isMilestone ? '' : 'badge-soft'}`} style={{ marginTop: 4 }}>
                            {isMilestone ? `★ #${r.milestoneNum} Free Groom!` : `Ref #${r.milestoneNum}`}
                          </span>
                        ) : null}
                      </td>
                      <td data-label="Referred Friend">
                        <strong>{r.referredName}</strong>
                        <span className="cell-sub" style={{ display: 'block' }}>{r.referredPhone}</span>
                        {r.notes && <span className="cell-sub" style={{ display: 'block' }}>{r.notes}</span>}
                      </td>
                      <td data-label="Status">
                        <span className={`badge ${st.cls}`}>{st.label}</span>
                        {r.rewardChoice && <span className="cell-sub" style={{ display: 'block', marginTop: 4 }}>{r.rewardChoice}</span>}
                      </td>
                      <td data-label="SMS Logs">
                        <span className="cell-sub" style={{ display: 'block' }}>
                          Friend: {r.referredSmsSentAt ? `Sent ${fmtDate(r.referredSmsSentAt)}` : r.referredSmsError ? `Failed` : 'Not sent'}
                        </span>
                        <span className="cell-sub" style={{ display: 'block' }}>
                          Referrer: {r.referrerSmsSentAt ? `Sent ${fmtDate(r.referrerSmsSentAt)}` : r.referrerSmsError ? `Failed` : 'Pending visit'}
                        </span>
                      </td>
                      <td data-label="Actions">
                        <div className="inline-row" style={{ gap: 6, flexWrap: 'wrap' }}>
                          {r.status === 'pending' && (
                            <>
                              <button type="button" className="btn btn-sm" disabled={isBusy} onClick={() => runAction(r.id, 'complete')}>
                                Complete &amp; SMS Referrer
                              </button>
                              <button type="button" className="btn btn-quiet btn-sm" disabled={isBusy} onClick={() => runAction(r.id, 'resend_referred')}>
                                Resend Code
                              </button>
                            </>
                          )}
                          {r.status === 'completed' && (
                            <>
                              <button type="button" className="btn btn-sm" disabled={isBusy} onClick={() => runAction(r.id, 'reward', { rewardChoice: isMilestone ? '3rd Referral Free Full Grooming' : 'Free Nail Trim + Ear Cleaning' })}>
                                Mark Reward Claimed
                              </button>
                              <button type="button" className="btn btn-quiet btn-sm" disabled={isBusy} onClick={() => runAction(r.id, 'resend_referrer')}>
                                Resend Reward SMS
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Staff Guide: What this page is for & when to use it */}
      <section className="card card-pad">
        <div className="inline-row" style={{ gap: 8, marginBottom: 6 }}>
          <Info size={18} style={{ color: 'var(--teal-deep)', flex: 'none' }} aria-hidden />
          <h2 style={{ margin: 0 }}>What This Page Is For &amp; When to Use It</h2>
        </div>
        <p className="cell-sub" style={{ margin: '0 0 14px', fontSize: 'var(--fs-body)', color: 'var(--text)' }}>
          Use this page whenever an existing client (or even a non-client) refers a <strong>brand-new paying fur-parent</strong> to the clinic. It generates their unique <strong>HANNA-XXXX</strong> code, sends the referral and reward SMS automatically, and tracks every <strong>3rd-referral Free Full Grooming</strong> milestone.
        </p>
        <ol style={{ margin: '0 0 12px', paddingLeft: 20, display: 'grid', gap: 8, lineHeight: 1.5 }}>
          <li>
            <strong>When someone refers a friend:</strong> Enter both names and mobile numbers in the form above and click <strong>Create &amp; Send Code SMS</strong>. The friend immediately gets a text with their <strong>HANNA-XXXX</strong> code and welcome perk.
          </li>
          <li>
            <strong>When the referred friend arrives:</strong> Check <strong>All Records</strong> to confirm they are a brand-new client. On their <strong>paid visit</strong> (Take Payment or Receipts), add the ₱0 tracking item <strong>Refer a Fur-Parent: New Friend Perk</strong> (under <em>2027 Promos &amp; Rewards</em>) — <em>15% Off 1st Full Grooming</em> or <em>Free Nail Trim + Ear Cleaning w/ paid vet service</em>.
          </li>
          <li>
            <strong>After the friend completes a paid visit:</strong> Find their name or code in the tracker above and click <strong>Complete &amp; SMS Referrer</strong>. The app automatically texts the referrer that their reward is unlocked (<em>Free Deworming</em> or <em>Free Nail Trim + Ear Cleaning</em>; every <strong>3rd</strong> completed referral unlocks <strong>Free Full Grooming</strong>).
          </li>
          <li>
            <strong>When the referrer comes in to claim their reward:</strong> Add <strong>Refer a Fur-Parent: Referrer Reward</strong> (₱0, under <em>2027 Promos &amp; Rewards</em>) to their visit or receipt, then come back here and click <strong>Mark Reward Claimed</strong>.
          </li>
        </ol>
        <p className="field-hint" style={{ margin: 0 }}>
          <strong>Important reminders:</strong> A <strong>paid visit</strong> is required to unlock the referrer’s reward (a free 1st check-up alone does not count yet). Always enter the referrer’s same mobile number so the app counts their 1st, 2nd, and 3rd referral milestones accurately. If a client missed or deleted a text, use <strong>Resend Code</strong> or <strong>Resend Reward SMS</strong>.
        </p>
      </section>
    </div>
  )
}
