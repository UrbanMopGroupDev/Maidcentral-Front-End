// Reports: the business's KPIs from MaidCentral, for a period compared with the one before
// it, and month by month.
//
// Sources (all reads, shared with the other screens):
// - Dispatch Board (prices.js boardRows): every booking with its price (Bill Rate), allowed
//   hours (cleaner-hours), frequency, team, customer and status. Revenue, visits, skips and
//   cancellations, customers (new, active, churned) come from here.
// - The schedule's shifts (planner.js dayShifts): who was scheduled each day and for how long.
//   Scheduled cleaner-hours (the hours paid for) and cleaners (headcount, new, left).
// - The employee list (employee.js): cleaners' names and hire dates.
// - Scorecards (scorecards.js): the average score.
// Money for costs (wages, supplies, card fees) is applied in the browser from the office's
// own assumptions, like Optimization, so the server sends hours and revenue.
//
// Definitions (written out on the page too):
// - Revenue: the price of visits done (Completed or Closed, dated before today). A visit
//   billed hourly counts its rate x the team's hours (allowed hours / 2), marked estimated.
// - Utilization: cleaner-hours of visits done (allowed hours) / scheduled cleaner-hours.
// - A recurring customer is active on a date when they had a real visit within their
//   lapse time before it: twice their interval plus a week (weekly 21 days, every 2 weeks
//   35, every 4 weeks 63). They churn when that time runs out with nothing booked after.
//   New: first real recurring visit, with none in the 120 days before.
// - At risk (today): a recurring customer more than a week past their usual interval with
//   nothing booked.
// - Cleaners: headcount = anyone with a shift in the period. Left = their last shift is in
//   the period, at least 3 weeks ago, and nothing scheduled since (or in the next 2 weeks).
//   New = first shift in the period after 60 days with none.
import { boardRows, isVisit, kindOf } from './prices.js';
import { dayShifts } from './planner.js';
import { cleanerDirectory } from './employee.js';
import { scorecards } from './scorecards.js';
import { mcDate, McError } from './mc.js';
import { localToday } from './geo.js';
import { keyed, FRESH } from './cache.js';

const DAY = 86_400_000;
const HOUR = 3_600_000;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
const addDays = (d, n) => iso(ms(d) + n * DAY);
const daysBetween = (a, b) => Math.round((ms(b) - ms(a)) / DAY);
const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
const round = (n, d = 1) => (n == null || !Number.isFinite(n) ? null : Math.round(n * 10 ** d) / 10 ** d);
const DONE = /complete|closed/i;
const SKIP = /skip/i;
const CANCEL = /cancel/i;
const MOVED = /moved/i;
const NEW_GAP = 120; // days with no visit before a "new" customer's first
const LEFT_AFTER = 21; // days since a cleaner's last shift before they count as left
const HIRE_GAP = 60; // days with no shift before a cleaner's first counts as new

// Days between visits for a frequency name ("Every Two Weeks" -> 14); null for one-time.
export function intervalOf(freq) {
  const f = String(freq || '').toLowerCase();
  if (kindOf(f) !== 'recurring') return null;
  if (/every week|weekly/.test(f)) return 7;
  if (/two weeks|2 weeks|bi-?weekly/.test(f)) return 14;
  if (/three weeks|3 weeks/.test(f)) return 21;
  if (/four weeks|4 weeks/.test(f)) return 28;
  if (/month/.test(f)) return 30;
  if (/six weeks|6 weeks/.test(f)) return 42;
  if (/eight weeks|8 weeks/.test(f)) return 56;
  return 28;
}
const lapseOf = (interval) => interval * 2 + 7;

// The revenue of one Dispatch Board row (a visit done or booked).
function revenueOf(r) {
  if (/hour/i.test(r.billingType || '')) return { amount: (r.price || 0) * ((r.allowedHours || 0) / 2), estimated: true };
  return { amount: r.price || 0, estimated: false };
}

// Customers: real visits per customer (name + address), recurring interval, first and last.
export function customerHistory(rows) {
  const by = new Map();
  for (const r of rows) {
    if (!r.date || !r.customer || !isVisit(r.status)) continue;
    const k = `${norm(r.customer)}|${norm(r.address)}`;
    if (!by.has(k)) by.set(k, { key: k, customer: r.customer, address: r.address || null, team: r.team || null, interval: null, frequency: null, dates: [] });
    const c = by.get(k);
    c.dates.push(r.date);
    const iv = intervalOf(r.frequency);
    if (iv && (c.interval == null || r.date >= (c.freqDate || ''))) Object.assign(c, { interval: iv, frequency: r.frequency, freqDate: r.date, team: r.team || c.team });
  }
  for (const c of by.values()) {
    c.dates.sort();
    c.first = c.dates[0];
    c.last = c.dates[c.dates.length - 1];
    c.recurring = c.interval != null;
    c.lapse = c.recurring ? lapseOf(c.interval) : null;
    delete c.freqDate;
  }
  return [...by.values()];
}

// Recurring customers active on a date: a real visit (on or before it) within their lapse time.
function activeOn(customers, d) {
  return customers.filter((c) => c.recurring && c.first <= d && c.dates.some((x) => x <= d && daysBetween(x, d) < c.lapse));
}

// One period's KPIs from the loaded data. Exported for tests.
//   rows: Dispatch Board rows; shifts: [{ date, employeeId, teamId, hours, absent }]
export function periodKpis({ rows, shifts, customers, from, to, today }) {
  const end = to < today ? to : addDays(today, -1); // results up to yesterday
  const inP = (d) => d >= from && d <= end;
  const real = rows.filter((r) => r.date && inP(r.date) && !MOVED.test(r.status));
  const done = real.filter((r) => DONE.test(r.status));
  let revenue = 0;
  let estimatedRevenue = 0;
  let estimatedVisits = 0;
  for (const r of done) {
    const v = revenueOf(r);
    revenue += v.amount;
    if (v.estimated) (estimatedRevenue += v.amount), (estimatedVisits += 1);
  }
  const onsite = done.reduce((s, r) => s + (r.allowedHours || 0), 0);
  const recurringRevenue = done.filter((r) => kindOf(r.frequency) === 'recurring').reduce((s, r) => s + revenueOf(r).amount, 0);
  const skipped = real.filter((r) => SKIP.test(r.status)).length;
  const cancelled = real.filter((r) => CANCEL.test(r.status)).length;
  const scheduledVisits = real.filter((r) => isVisit(r.status) || SKIP.test(r.status) || CANCEL.test(r.status)).length;
  // Hours scheduled (paid) and who worked.
  const sh = shifts.filter((s) => inP(s.date) && !s.absent && s.hours > 0);
  const scheduled = sh.reduce((s, x) => s + x.hours, 0);
  const people = new Set(sh.map((s) => s.employeeId));
  // Cleaners who left / started.
  const byPerson = new Map();
  for (const s of shifts) {
    if (s.absent || !(s.hours > 0)) continue;
    if (!byPerson.has(s.employeeId)) byPerson.set(s.employeeId, []);
    byPerson.get(s.employeeId).push(s.date);
  }
  const left = [];
  const started = [];
  for (const [id, dates] of byPerson) {
    dates.sort();
    const last = dates[dates.length - 1];
    if (inP(last) && daysBetween(last, today) >= LEFT_AFTER) left.push({ employeeId: id, lastShift: last });
    // New: first shift in the period, none in the HIRE_GAP days before it (and the loaded
    // shifts reach back that far, so "none" is known).
    const firstIn = dates.find((d) => inP(d));
    const known = daysBetween(shifts.minDate || from, firstIn || from) >= HIRE_GAP;
    if (firstIn && known && !dates.some((d) => d < firstIn && daysBetween(d, firstIn) <= HIRE_GAP)) started.push({ employeeId: id, firstShift: firstIn });
  }
  // Customers.
  const startActive = activeOn(customers, addDays(from, -1));
  const endActive = activeOn(customers, end);
  const churned = customers.filter((c) => c.recurring && (() => {
    const at = addDays(c.last, c.lapse);
    return at >= from && at <= end && at <= today;
  })());
  // New: a recurring customer whose first real visit is in the period, with the bookings
  // loaded far enough back to know there was none in the NEW_GAP days before.
  const fresh = customers.filter((c) => c.recurring && inP(c.first) && (!c.loadedFrom || daysBetween(c.loadedFrom, c.first) > NEW_GAP));
  const oneTime = new Set(done.filter((r) => kindOf(r.frequency) !== 'recurring').map((r) => `${norm(r.customer)}|${norm(r.address)}`));
  return {
    from,
    to: end,
    days: daysBetween(from, end) + 1,
    revenue: round(revenue, 2),
    recurringRevenue: round(recurringRevenue, 2),
    estimatedRevenue: round(estimatedRevenue, 2),
    estimatedVisits,
    visits: done.length,
    averageTicket: done.length ? round(revenue / done.length, 2) : null,
    onsiteHours: round(onsite),
    scheduledHours: round(scheduled),
    utilization: scheduled ? round((onsite / scheduled) * 100) : null,
    revenuePerScheduledHour: scheduled ? round(revenue / scheduled, 2) : null,
    revenuePerOnsiteHour: onsite ? round(revenue / onsite, 2) : null,
    skipped,
    cancelled,
    scheduledVisits,
    skipRate: scheduledVisits ? round((skipped / scheduledVisits) * 100) : null,
    cancelRate: scheduledVisits ? round((cancelled / scheduledVisits) * 100) : null,
    customersStart: startActive.length,
    customersEnd: endActive.length,
    newCustomers: fresh.length,
    churnedCustomers: churned.length,
    churnRate: startActive.length ? round((churned.length / startActive.length) * 100) : null,
    oneTimeCustomers: oneTime.size,
    cleaners: people.size,
    cleanersLeft: left.length,
    cleanersStarted: started.length,
    cleanerTurnover: people.size ? round((left.length / people.size) * 100) : null,
    lists: {
      churned: churned.map((c) => ({ customer: c.customer, address: c.address, frequency: c.frequency, team: c.team, lastVisit: c.last })).sort((a, b) => b.lastVisit.localeCompare(a.lastVisit)),
      new: fresh.map((c) => ({ customer: c.customer, address: c.address, frequency: c.frequency, team: c.team, firstVisit: c.first })).sort((a, b) => b.firstVisit.localeCompare(a.firstVisit)),
      left,
      started,
    },
    byTeam: [...done.reduce((m, r) => {
      for (const t of String(r.team || 'No team').split(',').map((x) => x.trim()).filter(Boolean)) {
        const x = m.get(t) || { team: t, revenue: 0, visits: 0, onsiteHours: 0 };
        const share = 1 / String(r.team || 'x').split(',').filter(Boolean).length;
        x.revenue += revenueOf(r).amount * share;
        x.visits += share;
        x.onsiteHours += (r.allowedHours || 0) * share;
        m.set(t, x);
      }
      return m;
    }, new Map()).values()]
      .map((x) => ({ ...x, revenue: round(x.revenue, 2), visits: round(x.visits), onsiteHours: round(x.onsiteHours) }))
      .sort((a, b) => b.revenue - a.revenue),
  };
}

// The period to compare with. A period starting on the 1st of a month compares with the
// same days of the month before (a whole month with the whole previous month; month to
// date with the same dates last month); anything else with the same number of days just
// before it.
export function previousPeriod(from, to) {
  const len = daysBetween(from, to) + 1;
  if (from.endsWith('-01')) {
    const [y, m] = from.split('-').map(Number);
    const pFrom = iso(Date.UTC(y, m - 2, 1));
    const prevLast = iso(Date.UTC(y, m - 1, 0));
    const monthEnd = iso(Date.UTC(y, m, 0));
    if (to === monthEnd) return { from: pFrom, to: prevLast };
    if (to < monthEnd) {
      const t = addDays(pFrom, len - 1);
      return { from: pFrom, to: t < prevLast ? t : prevLast };
    }
  }
  const pTo = addDays(from, -1);
  return { from: addDays(pTo, -(len - 1)), to: pTo };
}

// Calendar months covering the last `n` months up to today (the current one so far).
export function monthBlocks(today, n) {
  const out = [];
  const [y, m] = today.split('-').map(Number);
  for (let k = n - 1; k >= 0; k--) {
    const d = new Date(Date.UTC(y, m - 1 - k, 1));
    const from = iso(d.getTime());
    const last = iso(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
    out.push({ label: `${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })} ${d.getUTCFullYear()}`, from, to: last, partial: last >= today });
  }
  return out;
}

// Customers at risk today: past their usual interval by more than a week, nothing booked.
export function atRisk(customers, today) {
  return customers
    .filter((c) => c.recurring && c.last < today && daysBetween(c.last, today) > c.interval + 7 && daysBetween(c.last, today) < c.lapse)
    .map((c) => ({ customer: c.customer, address: c.address, frequency: c.frequency, team: c.team, lastVisit: c.last, daysSince: daysBetween(c.last, today), lapsesOn: addDays(c.last, c.lapse) }))
    .sort((a, b) => a.lapsesOn.localeCompare(b.lapsesOn));
}

// ---------- Loading ----------

const progress = new WeakMap();
export function reportsStatus(mc) {
  return progress.get(mc) || null;
}
const cached = keyed({ max: 20 });

async function shiftRows(mc, from, to, prog) {
  const days = [];
  for (let d = from; d <= to; d = addDays(d, 1)) days.push(d);
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 10 }, async () => {
      while (next < days.length) {
        const d = days[next++];
        const list = await dayShifts(mc, d);
        for (const s of list || []) {
          const a = mcDate(s.Start);
          const b = mcDate(s.End);
          out.push({ date: d, employeeId: s.EmployeeID, teamId: s.TeamID || 0, hours: a && b && b > a ? (b - a) / HOUR : 0, absent: Boolean(s.Absent) });
        }
        prog.done += 1;
      }
    }),
  );
  out.minDate = from;
  return out;
}

// The report for a period (default this month so far) with the previous period of the same
// length, and `months` (6 or 12) of monthly trend.
export async function reports(mc, q = {}) {
  const today = localToday();
  const months = Number(q.months) === 12 ? 12 : 6;
  const from = q.from || `${today.slice(0, 7)}-01`;
  const to = q.to || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw new McError('input', 'Choose a period (from and to).');
  const len = daysBetween(from, to < today ? to : addDays(today, -1)) + 1;
  if (len > 370) throw new McError('input', 'Choose a period of up to a year.');
  const { from: pFrom, to: pTo } = previousPeriod(from, to < today ? to : addDays(today, -1));
  const blocks = monthBlocks(today, months);
  const earliest = [pFrom, blocks[0].from].sort()[0];
  const key = JSON.stringify([today, from, to, months]);
  return cached(mc, key, FRESH.board, async () => {
    const prog = { stage: 'bookings', done: 0, total: 0 };
    progress.set(mc, prog);
    try {
      // Bookings from 4 months before the earliest date (to know who was a customer) to 6
      // weeks ahead (who is still booked); shifts from 60 days before to 2 weeks ahead.
      const boardFrom = addDays(earliest, -NEW_GAP - 10);
      const shiftFrom = addDays(earliest, -HIRE_GAP - 5);
      const shiftTo = addDays(today, 14);
      prog.total = daysBetween(shiftFrom, shiftTo) + 1;
      const [board, shifts, directory, scores] = await Promise.all([
        boardRows(mc, boardFrom, addDays(today, 42)),
        shiftRows(mc, shiftFrom, shiftTo, prog),
        cleanerDirectory(mc).catch((e) => {
          if (e.code === 'expired') throw e;
          return null;
        }),
        scorecards(mc, { from, to: to < today ? to : today }).catch((e) => {
          if (e.code === 'expired') throw e;
          return null;
        }),
      ]);
      prog.stage = 'working';
      const customers = customerHistory(board.rows).map((c) => ({ ...c, loadedFrom: boardFrom }));
      const kpi = (f, t) => periodKpis({ rows: board.rows, shifts, customers, from: f, to: t, today });
      const now = kpi(from, to);
      const before = kpi(pFrom, pTo);
      const trend = blocks.map((b) => {
        const k = kpi(b.from, b.to);
        const { lists, byTeam, ...rest } = k;
        return { ...b, ...rest };
      });
      // Names for cleaners (employee list), with hire dates.
      const names = new Map();
      if (directory) {
        const col = (h) => directory.headers.indexOf(h);
        for (const r of directory.rows) {
          const name = [r.cells[col('First Name')], r.cells[col('Last Name')]].filter(Boolean).join(' ').trim();
          if (r.id) names.set(String(r.id), { name, hired: col('Hire Date') >= 0 ? r.cells[col('Hire Date')] : null });
        }
      }
      const person = (p) => ({ ...p, name: names.get(String(p.employeeId))?.name || `Employee ${p.employeeId}`, hired: names.get(String(p.employeeId))?.hired || null });
      for (const k of [now, before]) {
        k.lists.left = k.lists.left.map(person);
        k.lists.started = k.lists.started.map(person);
      }
      return {
        today,
        period: { from: now.from, to: now.to, requestedTo: to },
        previous: { from: before.from, to: before.to },
        now,
        before,
        trend,
        atRisk: atRisk(customers, today),
        booked: (() => {
          // Revenue already booked for the next 4 weeks (real visits, not done yet).
          const ahead = board.rows.filter((r) => r.date >= today && r.date <= addDays(today, 27) && isVisit(r.status) && !DONE.test(r.status));
          return { from: today, to: addDays(today, 27), visits: ahead.length, revenue: round(ahead.reduce((s, r) => s + revenueOf(r).amount, 0), 2), hours: round(ahead.reduce((s, r) => s + (r.allowedHours || 0), 0)) };
        })(),
        scorecards: scores ? { average: scores.now?.average ?? null, responses: scores.now?.responses ?? 0, before: scores.before?.average ?? null } : null,
        checked: { at: new Date(board.at).toISOString(), bookings: board.rows.length, shiftDays: prog.total, bookingsFrom: boardFrom, shiftsFrom: shiftFrom },
      };
    } finally {
      progress.delete(mc);
    }
  });
}
