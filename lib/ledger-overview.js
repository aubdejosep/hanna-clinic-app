// Dashboard ▸ Overview ▸ Ledger (owners and admins): Finances ▸ Ledger per day for a period, with the period
// before. Income (Total Income less Discounts: what was actually charged) and Commissions from the receipts, Expenses from the expenses;
// rows removed (bin icon, Undo Import) left out.

const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

export async function ledgerOverview(env, r) {
  const lo = r.prevFrom < r.from ? r.prevFrom : r.from
  const [lines, expenses, checks] = await env.DB.batch([
    env.DB.prepare(`SELECT day, SUM(COALESCE(income_cents, 0)) - SUM(CASE WHEN income_cents IS NOT NULL THEN COALESCE(discount_cents, 0) ELSE 0 END) AS income, SUM(COALESCE(commission_cents, 0)) AS commissions
      FROM cash_lines WHERE branch_id = 1 AND book = 'owner' AND deleted_at IS NULL AND day BETWEEN ?1 AND ?2 GROUP BY day`).bind(lo, r.to),
    env.DB.prepare(`SELECT day, SUM(amount_cents) AS expenses FROM cash_expenses WHERE branch_id = 1 AND book = 'owner' AND deleted_at IS NULL AND day BETWEEN ?1 AND ?2 GROUP BY day`).bind(lo, r.to),
    env.DB.prepare(`SELECT day, SUM(amount_cents) AS checks FROM cash_checks WHERE branch_id = 1 AND deleted_at IS NULL AND day BETWEEN ?1 AND ?2 GROUP BY day`).bind(lo, r.to),
  ])
  const by = {}
  const dayOf = (d) => (by[d] ||= { income: 0, commissions: 0, expenses: 0, checks: 0 })
  for (const x of lines.results) { const b = dayOf(x.day); b.income = x.income / 100; b.commissions = x.commissions / 100 }
  for (const x of expenses.results) dayOf(x.day).expenses = x.expenses / 100
  for (const x of checks.results) dayOf(x.day).checks = x.checks / 100
  const perDay = []
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) perDay.push({ day: d, income: 0, expenses: 0, commissions: 0, checks: 0, ...by[d] })
  const total = (from, to) => Object.entries(by).filter(([d]) => d >= from && d <= to).reduce((t, [, v]) => ({
    income: t.income + v.income, expenses: t.expenses + v.expenses, commissions: t.commissions + v.commissions, checks: t.checks + v.checks }), { income: 0, expenses: 0, commissions: 0, checks: 0 })
  return { range: r, cur: total(r.from, r.to), prev: total(r.prevFrom, r.prevTo), perDay, days: perDay.filter((d) => by[d.day]).length }
}
