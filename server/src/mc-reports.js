// MaidCentral's own reports, read for the Reports pages. Each is a GET of the report page as
// MaidCentral shows it (the same read-only guard as every other call), read by column name
// (mc-tables.js), so a column MaidCentral adds or moves doesn't break anything; a column it
// renames is logged and left blank.
//
// Parsers are pure (html or JSON -> plain data) and exported for tests. Loaders keep a copy
// per person: reports for periods already over for 6 hours, the rest for 10 minutes
// (FRESH in cache.js), and read at most 3 reports at a time (they're heavy pages).
//
// Reports read (MaidCentral menu: Reports):
//   Job Count Status by Date     jobs and dollars per day by status (done, skipped…)
//   Revenue Past / Future        the last 7 days and the next 7 (vs a week ago), as on the Kiosk
//   Revenue by Week              weekly recurring revenue gained and lost (this year)
//   Revenue Production Planning  booked revenue, allowed and scheduled hours per day ahead
//   Gross Profit by Service Set  each service set: price, rate history, jobs, revenue, labour
//   Sales KPI (JSON)             leads, quotes, sales, losses, by source and by person
//   Cancelled Service            every cancelled service set with its reason
//   Customer Stats               every customer: revenue, start, last and next cleaning
//   Consistency                  same team, same time, arrival on time, per customer
//   Employee Stats               per cleaner: days, lates, jobs, hours, revenue, scorecards
//   Employee Turnover            hires by month and how many quit within 30 / 90 days
//   Employee Turnover Annual     weekly headcount, hires, terminations, rolling turnover
//   First Time In Jobs           first visits for new customers
import { grids, readRows, toNumber, toIsoDate, findColumn, clean } from './mc-tables.js';
import { keyed, FRESH } from './cache.js';
import { McError } from './mc.js';
import { localToday } from './geo.js';

const DAY = 86_400_000;
const ms = (d) => Date.parse(`${d}T00:00:00Z`);
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const pad = (n) => String(n).padStart(2, '0');
const r2 = (n) => Math.round(n * 100) / 100;
// "2026-11-03" -> "11/3/2026" (how MaidCentral's report filters take dates)
export const usDate = (d) => {
  const [y, m, dd] = d.split('-').map(Number);
  return `${m}/${dd}/${y}`;
};
const upstream = (name) => new McError('upstream', `MaidCentral's ${name} report didn't return its table. It may have changed; the other reports are shown.`);
const num = (...tests) => ({ tests, as: 'number' });
const date = (...tests) => ({ tests, as: 'date' });
const text = (...tests) => ({ tests, as: 'text' });

// Days between visits for a frequency name ("Every Two Weeks" -> 14); null when not recurring.
export function intervalOf(freq) {
  const f = String(freq || '').toLowerCase();
  if (!f || /single|one[- ]?time|once|on demand/.test(f)) return null;
  if (/every week|^weekly/.test(f)) return 7;
  if (/two weeks|2 weeks|bi-?weekly/.test(f)) return 14;
  if (/three weeks|3 weeks/.test(f)) return 21;
  if (/four weeks|4 weeks/.test(f)) return 28;
  if (/six weeks|6 weeks/.test(f)) return 42;
  if (/eight weeks|8 weeks/.test(f)) return 56;
  if (/month/.test(f)) return 30.44;
  return /every|week/.test(f) ? 28 : null;
}
// Visits a month for a frequency (0 for one-time).
export const visitsPerMonth = (freq) => {
  const i = intervalOf(freq);
  return i ? 30.44 / i : 0;
};

// A person's name as a key that matches "Ann Smith", "Smith, Ann" and "smith ann".
export const personKey = (name) => clean(name).toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ');

// "Wed 12/2" -> the date with that month and day nearest to today.
export function dateOfLabel(label, today) {
  const m = /(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/.exec(String(label || ''));
  if (!m) return null;
  if (m[3]) return toIsoDate(m[0]);
  const ty = Number(today.slice(0, 4));
  return [ty - 1, ty, ty + 1].map((y) => `${y}-${pad(m[1])}-${pad(m[2])}`).sort((a, b) => Math.abs(ms(a) - ms(today)) - Math.abs(ms(b) - ms(today)))[0];
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
// A week's start in Revenue by Week ("28-Dec", "1/5/2026", "1/5", "Jan 5", "2026-01-05") -> ISO date.
export function weekStartOf(label, year) {
  const t = clean(label);
  const full = toIsoDate(t);
  if (full) return full;
  let m = /(\d{1,2})\/(\d{1,2})/.exec(t);
  if (m) return `${year}-${pad(m[1])}-${pad(m[2])}`;
  m = /^(\d{1,2})[-\s]([A-Za-z]{3})/.exec(t);
  if (m && MONTHS[m[2].toLowerCase()]) return `${year}-${pad(MONTHS[m[2].toLowerCase()])}-${pad(m[1])}`;
  m = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2})/.exec(t);
  if (m && MONTHS[m[1].toLowerCase()]) return `${year}-${pad(MONTHS[m[1].toLowerCase()])}-${pad(m[2])}`;
  return null;
}

// ---------- Parsers (html or JSON -> data) ----------

// Job Count Status by Date: per day, jobs (No.) and dollars ($) by status.
export const STATUSES = [['total', 'Total'], ['done', 'Closed/Completed'], ['pending', 'Pending'], ['cancelled', 'Cancelled'], ['moved', 'Moved'], ['lockout', 'Lock Out'], ['skipped', 'Skipped'], ['bumped', 'Bumped']];
export function parseJobCounts(html) {
  const g = grids(html).find((t) => findColumn(t.columns, 'Date') >= 0 && findColumn(t.columns, 'Closed/Completed › $') >= 0);
  if (!g) throw upstream('Job Count Status by Date');
  const spec = { date: date('Date') };
  for (const [k, name] of STATUSES) {
    spec[`${k}N`] = num(`${name} › No.`);
    spec[`${k}A`] = num(`${name} › $`);
  }
  const r = readRows(g, spec);
  const days = r.rows.filter((x) => x.date).map((x) => {
    const d = { date: x.date };
    for (const [k] of STATUSES) d[k] = { n: x[`${k}N`] || 0, amount: x[`${k}A`] || 0 };
    return d;
  });
  return { days, missing: r.missing };
}

// The lines of a Revenue Past / Future table: dollars and job counts (the Total lines when
// there are several branches, else the branch's own).
function kioskLines(g) {
  const lines = g.totals.length >= 2 ? g.totals : g.rows;
  const money = lines.find((l) => l.some((t) => /\$/.test(t)));
  const count = lines.find((l) => l !== money && l.some((t) => /^\(?-?[\d,]+\)?$/.test(clean(t))));
  return { money, count };
}

// Revenue Past: the last 7 days (today first), dollars and jobs per day.
export function parseRevenuePast(html, today) {
  const g = grids(html)[0];
  if (!g) throw upstream('Revenue Past');
  const { money, count } = kioskLines(g);
  const days = [];
  g.columns.forEach((c, j) => {
    if (!/\d{1,2}\/\d{1,2}/.test(c)) return;
    days.push({ date: dateOfLabel(c, today), label: c, revenue: toNumber(money?.[j]) ?? 0, jobs: toNumber(count?.[j]) ?? 0 });
  });
  return { days: days.sort((a, b) => a.date.localeCompare(b.date)), missing: money ? [] : ['revenue line'] };
}

// Revenue Future: the next 7 days, booked now and as it stood 7 days ago.
export function parseRevenueFuture(html, today) {
  const g = grids(html)[0];
  if (!g) throw upstream('Revenue Future');
  const { money, count } = kioskLines(g);
  const by = new Map();
  g.columns.forEach((c, j) => {
    const [day, what] = c.split(' › ');
    if (!what || !/\d{1,2}\/\d{1,2}/.test(day)) return;
    const k = /today/i.test(what) ? 'now' : /ago/i.test(what) ? 'weekAgo' : null;
    if (!k) return;
    if (!by.has(day)) by.set(day, { date: dateOfLabel(day, today), label: day, revenue: 0, revenueWeekAgo: 0, jobs: 0, jobsWeekAgo: 0 });
    const x = by.get(day);
    if (k === 'now') (x.revenue = toNumber(money?.[j]) ?? 0), (x.jobs = toNumber(count?.[j]) ?? 0);
    else (x.revenueWeekAgo = toNumber(money?.[j]) ?? 0), (x.jobsWeekAgo = toNumber(count?.[j]) ?? 0);
  });
  return { days: [...by.values()].sort((a, b) => a.date.localeCompare(b.date)), missing: money ? [] : ['revenue line'] };
}

// Revenue by Week: weekly recurring revenue gained, lost and net, per week of the year.
// Each measure has two columns: how many (service sets) and the weekly dollars.
export function parseRecurringByWeek(html, today) {
  const g = grids(html).find((t) => t.columns.some((c) => /week start/i.test(c)));
  if (!g) throw upstream('Revenue by Week');
  const wi = g.columns.findIndex((c) => /week start/i.test(c));
  const year = Number((/(\d{4})/.exec(g.columns[wi]) || [])[1]) || Number(today.slice(0, 4));
  const pair = (name) => {
    const all = g.columns.map((c, j) => (new RegExp(`(^|› )${name}$`, 'i').test(c) ? j : -1)).filter((j) => j >= 0);
    const tot = all.filter((j) => /^total ›/i.test(g.columns[j]));
    const [a, b] = (tot.length >= 2 ? tot : all).slice(0, 2);
    // The dollars column is the one with "$" in it.
    const isMoney = (j) => j != null && g.rows.some((l) => /\$/.test(l[j] || ''));
    return isMoney(a) && !isMoney(b) ? [b, a] : [a, b];
  };
  const [gn, ga] = pair('gain');
  const [ln, la] = pair('lost');
  const [nn, na] = pair('net');
  const v = (l, j) => (j == null ? 0 : toNumber(l[j]) || 0);
  const weeks = g.rows.map((l) => ({
    weekStart: weekStartOf(l[wi], year),
    label: clean(l[wi]),
    gained: v(l, gn),
    gainedWeekly: v(l, ga),
    lost: Math.abs(v(l, ln)),
    lostWeekly: Math.abs(v(l, la)),
    net: v(l, nn),
    netWeekly: v(l, na),
  })).filter((w) => w.label);
  // The year's first week can start in December of the year before ("28-Dec" in 2026).
  for (let i = weeks.length - 2; i >= 0; i--) {
    const a = weeks[i].weekStart;
    const b = weeks[i + 1].weekStart;
    if (a && b && a > b) weeks[i].weekStart = `${Number(a.slice(0, 4)) - 1}${a.slice(4)}`;
  }
  const missing = [[gn, 'Gain'], [ln, 'Lost'], [nn, 'Net']].filter(([j]) => j == null).map(([, n]) => n);
  return { year, weeks, missing };
}

// Revenue Production Planning: per day ahead, jobs and revenue booked, allowed hours (the
// work booked) and scheduled hours (cleaners on the schedule).
export function parsePlanning(html) {
  const g = grids(html).find((t) => t.columns.some((c) => /unused hours/i.test(c)));
  if (!g) throw upstream('Revenue Production Planning');
  const col = (name) => {
    const t = findColumn(g.columns, `Total › ${name}`);
    return t >= 0 ? t : findColumn(g.columns, name, new RegExp(`› ${name}$`, 'i'));
  };
  const at = { pendingJobs: col('Pending Jobs'), revenue: col('Revenue'), allowedHours: col('Allowed Hours'), scheduledHours: col('Scheduled Hours'), unusedHours: col('Unused Hours') };
  const dateCols = g.columns.map((c, j) => (/date/i.test(c) ? j : -1)).filter((j) => j >= 0);
  const days = g.rows.map((l) => {
    const d = dateCols.map((j) => toIsoDate(l[j])).find(Boolean);
    return d ? { date: d, ...Object.fromEntries(Object.entries(at).map(([k, j]) => [k, j >= 0 ? toNumber(l[j]) || 0 : 0])) } : null;
  }).filter(Boolean);
  return { days, missing: Object.entries(at).filter(([, j]) => j < 0).map(([k]) => k) };
}

// Gross Profit by Service Set: one row per service set with jobs in the period.
const SET_SPEC = {
  scope: text('Scope'),
  customer: text('Customer'),
  source: text('Source'),
  startDate: date('Start Date'),
  home: text('Home'),
  homeServiceId: text('Home Svc Id'),
  zone: text('Zone'),
  serviceSetId: text('Svc Set Id'),
  description: text('Service Set Description'),
  teams: text('Default Team(s)'),
  lastRateChangeDays: num('Last Rate Change (Days)'),
  rateDate: date('Current Rate Effective Date'),
  fee: num('Current Base Fee'),
  allowedHours: num('Current Allowed Hrs'),
  frequency: text('Current Frequency'),
  prevRateDate: date('Previous Rate Effective Date'),
  prevFee: num('Previous Base Fee'),
  prevAllowedHours: num('Previous Allowed Hrs'),
  prevFrequency: text('Previous Frequency'),
  complete: num('Complete Jobs'),
  closed: num('Closed Jobs'),
  cancelled: num('Cancelled Jobs'),
  moved: num('Moved Jobs'),
  lockout: num('Lock Out Jobs'),
  skipped: num('Skipped Jobs'),
  bumped: num('Bumped Jobs'),
  redo: num('Redo Jobs'),
  revenue: num('Revenue'),
  laborHours: num('Total Labor Hrs'),
  avgLaborHours: num('Avg Labor Hrs/Job'),
  minLaborHours: num('Min Labor Hrs'),
  maxLaborHours: num('Max Labor Hrs'),
  revPerLaborHour: num('Rev/Labor Hr'),
  sqft: num('Home Sq Feet'),
  bookedBy: text('Booked By'),
};
export function parseServiceSets(html) {
  const g = grids(html).find((t) => findColumn(t.columns, 'Svc Set Id') >= 0 || findColumn(t.columns, 'Total Labor Hrs') >= 0);
  if (!g) throw upstream('Gross Profit by Service Set');
  const r = readRows(g, SET_SPEC);
  return { sets: r.rows.filter((x) => x.customer || x.serviceSetId), missing: r.missing };
}

// Sales KPI (JSON): company metrics, the people who sell, and each lead, quote, sale and loss.
// Statuses: Needs Contacted (a lead), Quoted, Booked (a sale), Lost (a recurring service ended).
const dateOfJson = (v) => {
  if (v == null) return null;
  const m = /\/Date\((-?\d+)/.exec(String(v));
  return m ? iso(Number(m[1])) : toIsoDate(String(v));
};
export function parseSales(j) {
  if (!j || !Array.isArray(j.SalesKpiItems)) throw upstream('Sales KPI');
  const c = j.CompanyMetrics?.[0] || {};
  const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  return {
    company: {
      leads: n(c.Leads),
      quotes: n(c.Quotes),
      salesOneTime: n(c.SalesOneTime),
      salesRecurring: n(c.SalesRecurring),
      salesTotal: n(c.SalesTotal),
      lossOneTime: n(c.LossOneTime),
      lossRecurring: n(c.LossRecurring),
      lossTotal: n(c.LossTotal),
      netGain: n(c.NetGain),
      salesOneTimeRevenue: n(c.SalesOneTimeRevenue),
      salesRecurringWeekly: n(c.SalesRecurringRevenue),
      lossRecurringWeekly: Math.abs(n(c.LossRecurringRevenue)),
      lossOneTimeRevenue: Math.abs(n(c.LossOneTimeRevenue)),
      netGainWeekly: n(c.NetGainRevenue),
      quoteToLead: n(c.QuoteToLead),
      salesToQuote: n(c.SalesToQuoteTotal),
      salesToLead: n(c.SalesToLeadTotal),
    },
    goals: { recurringSales: n(j.ServiceCompanies?.[0]?.RecurringSalesGoal), recurringWeekly: n(j.ServiceCompanies?.[0]?.RecurringSalesRevenueGoal) },
    people: (j.Employees || []).map((e) => ({
      name: clean(e.FullName) || clean(`${e.FirstName || ''} ${e.LastName || ''}`),
      visible: Boolean(e.IsVisible),
      leads: n(e.Leads),
      quotes: n(e.Quotes),
      salesRecurring: n(e.SalesRecurring),
      salesOneTime: n(e.SalesOneTime),
      sales: n(e.SalesTotal ?? e.Sales),
      revenue: n(e.Revenue),
      weekly: n(e.WeeklyRevenue),
      lossRecurring: n(e.LossRecurring),
      lossOneTime: n(e.LossOneTime),
      lossWeekly: Math.abs(n(e.LossRecurringRevenue)),
    })),
    items: j.SalesKpiItems.map((x) => ({
      date: dateOfJson(x.LocalDate) || dateOfJson(x.DateCreated),
      status: clean(x.QuoteStatusName) || 'Unknown',
      customer: clean(`${x.CustomerFirstName || ''} ${x.CustomerLastName || ''}`),
      source: clean(x.CustomerSourceName) || 'Not set',
      billRate: n(x.BillRate),
      weekly: n(x.WeeklyRevenue),
      createdBy: clean(x.CreatedByFullName) || null,
      soldBy: clean(x.SoldByFullName) || null,
      quoteId: x.CustomerQuoteId || null,
      utm: [x.UtmSource, x.UtmMedium, x.UtmCampaign].map(clean).filter(Boolean).join(' / ') || null,
    })),
    missing: [],
  };
}

// Cancelled Service: every service set cancelled in the range, with its reason.
export function parseCancellations(html) {
  const gs = grids(html);
  const g = gs.find((t) => t.id === 'tblServiceSets') || gs.find((t) => findColumn(t.columns, 'Date of Cancellation') >= 0);
  if (!g) throw upstream('Cancelled Service');
  const r = readRows(g, {
    customer: text('Customer'),
    source: text('Lead Source'),
    scopeGroup: text('Scope Group'),
    clientSince: date('Client Since'),
    cancelledOn: date('Date of Cancellation'),
    teams: text('Default Team(s)'),
    frequency: text('Frequency'),
    billRate: num('Bill Rate'),
    reason: text('Reason'),
    avgScorecard: num('Avg. Scorecard'),
    lastScorecard: text('Last Scorecard'),
    within60: { tests: ['Cancelled within 60'], as: 'flag' },
    notes: text('Notes'),
  });
  const list = r.rows.filter((x) => x.cancelledOn).map((x) => ({
    ...x,
    reason: x.reason || 'Not given',
    lastScore: toNumber((/^\s*(\d(?:\.\d+)?)/.exec(x.lastScorecard || '') || [])[1]),
  }));
  // MaidCentral's own summaries for the same range: reasons by how long the customer had been
  // with us (its tenure buckets), cancellations by team, and the 60-day count (table foot).
  const byReason = gs.find((t) => t.id === 'tblTicketSummary') || gs.find((t) => findColumn(t.columns, 'Reason') >= 0 && t.columns.some((c) => /months|years/i.test(c)) && t !== g);
  const byTeam = gs.find((t) => t.id === 'tblTeamSummary') || gs.find((t) => findColumn(t.columns, 'Team') >= 0 && t.columns.length <= 4);
  let summary = null;
  if (byReason) {
    const buckets = byReason.columns.map((c, j) => [c, j]).filter(([c, j]) => j > 0 && /months|years/i.test(c));
    const total = findColumn(byReason.columns, 'Total');
    const reasons = byReason.rows.filter((l) => clean(l[0])).map((l) => ({ reason: clean(l[0]), count: toNumber(l[total]) || 0, tenures: Object.fromEntries(buckets.map(([c, j]) => [c, toNumber(l[j]) || 0])) }));
    const w60 = findColumn(g.columns, 'Cancelled within 60');
    summary = {
      buckets: buckets.map(([c]) => c),
      reasons,
      teams: byTeam ? byTeam.rows.filter((l) => clean(l[0])).map((l) => ({ team: clean(l[0]), count: toNumber(l[1]) || 0 })) : null,
      within60: w60 >= 0 && g.totals[0] ? toNumber(g.totals[0][w60]) : null,
    };
  }
  return { list, summary, missing: r.missing };
}

// Customer Stats: every customer, active or not.
export function parseCustomerStats(html) {
  const gs = grids(html);
  const g = gs.find((t) => t.id === 'stats') || gs.find((t) => findColumn(t.columns, 'Next Cleaning') >= 0);
  if (!g) throw upstream('Customer Stats');
  const r = readRows(g, {
    lastName: text('Last Name'),
    firstName: text('First Name'),
    source: text('Customer Source'),
    allTime: num('All Time Revenue'),
    last12: num('Revenue Last 12'),
    startDate: date('Start Date'),
    lastCleaning: date('Last Cleaning'),
    nextCleaning: date('Next Cleaning'),
  });
  return { customers: r.rows.filter((x) => x.lastName || x.firstName).map((x) => ({ ...x, name: clean(`${x.firstName || ''} ${x.lastName || ''}`) })), missing: r.missing };
}

// Consistency: for each customer's service set, how often the default team cleaned, at the
// default time, how many different cleaners came, and arrivals within the arrival window.
export function parseConsistency(html) {
  const gs = grids(html);
  const g = gs.find((t) => t.id === 'consistency-table') || gs.find((t) => findColumn(t.columns, 'Unique Technicians') >= 0);
  if (!g) throw upstream('Consistency');
  const r = readRows(g, {
    customer: text('Customer'),
    home: text('Home'),
    scope: text('Scope'),
    serviceSet: text('Service Set'),
    frequency: text('Frequency'),
    teams: text('Default Team(s)'),
    defaultStart: text('Default Start Time'),
    jobs: num('Jobs Completed'),
    byTeam: num('Jobs Completed by Default Team(s)'),
    atTime: num('Scheduled at Default Start Time'),
    uniqueTechs: num('Unique Technicians'),
    onTime: num('Arrived During Arrival Time'),
  });
  return { rows: r.rows.filter((x) => x.customer), missing: r.missing };
}

// Employee Stats (with people who have left, and productivity): one row per employee.
export function parseCleanerStats(html) {
  const gs = grids(html);
  const g = gs.find((t) => t.id === 'statDetails') || gs.find((t) => t.columns.some((c) => /clock hours/i.test(c)));
  if (!g) throw upstream('Employee Stats');
  const H = 'Hours, Revenue and Efficiency';
  const spec = {
    lastName: text('Employee › Last name', 'Last name'),
    firstName: text('Employee › First name', 'First name'),
    hireDate: date('Employee › Hire Date', 'Hire Date'),
    terminationDate: date('Employee › Termination Date', 'Termination Date'),
    worked: num('Days › Worked'),
    excused: num('Days › Excused'),
    unexcused: num('Days › Unexcused'),
    late: num('Days › Late'),
    off: num('Days › Off'),
    score: num('Score'),
    jobs: num('Jobs'),
    ptoUsed: num('PTO Hours › Used'),
    sickUsed: num('Sick Hours › Used'),
    scorecards: num('Scorecards › Total'),
    s4: num('Scorecards › 4'),
    s3: num('Scorecards › 3'),
    s2: num('Scorecards › 2'),
    s1: num('Scorecards › 1'),
    s0: num('Scorecards › 0'),
    scorecardAvg: num('Scorecards › Avg.'),
    responseRate: num('Scorecards › Response Rate'),
    jobHours: num(`${H} › Job Hours`, 'Job Hours'),
    clockHours: num(`${H} › Clock Hours`, 'Clock Hours'),
    revenue: num(`${H} › Revenue`),
    efficiency: num(`${H} › Efficiency`, 'Efficiency'),
    npt: num(`${H} › NPT Factor`, 'NPT Factor'),
    revPerClockHour: num(`${H} › Rev./Clock Hr.`, 'Rev./Clock Hr.'),
  };
  const r = readRows(g, spec);
  const prodCols = g.columns.map((c, j) => (/^productivity ›/i.test(c) ? j : -1)).filter((j) => j >= 0);
  const named = r.rows.map((x, i) => ({ x, line: g.rows[i] }));
  const cleaners = named
    .filter(({ x }) => x.lastName || x.firstName)
    .map(({ x, line }) => ({
      ...x,
      name: clean(`${x.firstName || ''} ${x.lastName || ''}`),
      productivity: Object.fromEntries(prodCols.map((j) => [g.columns[j].split(' › ').pop(), toNumber(line[j])]).filter(([, v]) => v != null)),
    }));
  return { cleaners, mcTotals: r.totals[0] || null, missing: r.missing };
}

// Employee Turnover: people hired each month and how many quit within 30 days, 90 days, at all.
export function parseTurnoverCohorts(html) {
  const g = grids(html).find((t) => t.columns.some((c) => /quit › 30 days/i.test(c)));
  if (!g) throw upstream('Employee Turnover');
  const col = (re) => {
    const all = g.columns.map((c, j) => (re.test(c) ? j : -1)).filter((j) => j >= 0);
    return all.find((j) => /^total ›/i.test(g.columns[j])) ?? all[0] ?? -1;
  };
  const at = { quit30: col(/quit › 30 days$/i), quit90: col(/quit › 90 days$/i), quitTotal: col(/quit › total$/i), stillHere: col(/still › here$/i), hired: col(/› hired$/i) };
  const months = g.rows.map((l) => ({ month: clean(l[0]), ...Object.fromEntries(Object.entries(at).map(([k, j]) => [k, j >= 0 ? toNumber(l[j]) || 0 : 0])) })).filter((x) => x.month);
  return { months, missing: Object.entries(at).filter(([, j]) => j < 0).map(([k]) => k) };
}

// Employee Turnover Annual: per week, cleaners at the start, hired, terminated, at the end,
// and MaidCentral's rolling annual turnover (3- and 12-month moving averages).
export function parseTurnoverWeeks(html) {
  const g = grids(html).find((t) => t.columns.some((c) => /12 mma/i.test(c)));
  if (!g) throw upstream('Employee Turnover Annual');
  const r = readRows(g, {
    weekStart: date('Start Date'),
    yearWeek: text('Year-Week'),
    start: num('Cleaning Professionals › Start', /› start$/i),
    hired: num('Cleaning Professionals › Hired', /› hired$/i),
    terminated: num('Cleaning Professionals › Term', /› term$/i),
    end: num('Cleaning Professionals › End', /› end$/i),
    mma3: num('Annual % Turnover › 3 MMA', /3 mma$/i),
    mma12: num('Annual % Turnover › 12 MMA', /12 mma$/i),
  });
  return { weeks: r.rows.filter((x) => x.weekStart).sort((a, b) => a.weekStart.localeCompare(b.weekStart)), missing: r.missing };
}

// First Time In Jobs: the first visit of each new customer.
export function parseFirstCleans(html) {
  const g = grids(html).find((t) => findColumn(t.columns, 'Job Date') >= 0 && findColumn(t.columns, 'Bill Rate') >= 0);
  if (!g) throw upstream('First Time In Jobs');
  const r = readRows(g, {
    firstName: text('First name'),
    lastName: text('Last name'),
    home: text('Home Name'),
    serviceSet: text('Service Set'),
    jobDate: date('Job Date'),
    frequency: text('Frequency'),
    allowedHours: num('Allowed Hours'),
    billRate: num('Bill Rate'),
  });
  return { visits: r.rows.filter((x) => x.jobDate).map((x) => ({ ...x, customer: clean(`${x.firstName || ''} ${x.lastName || ''}`) })), missing: r.missing };
}

// ---------- Loaders ----------

const cached = keyed({ max: 160 });
const queues = new WeakMap();
const progress = new WeakMap();
const checks = new WeakMap();

// At most 3 report pages at a time per person.
function limited(mc, fn) {
  if (!queues.has(mc)) queues.set(mc, { active: 0, waiting: [] });
  const q = queues.get(mc);
  return new Promise((resolve, reject) => {
    const run = () => {
      q.active += 1;
      Promise.resolve()
        .then(fn)
        .then(resolve, reject)
        .finally(() => {
          q.active -= 1;
          q.waiting.shift()?.();
        });
    };
    if (q.active < 3) run();
    else q.waiting.push(run);
  });
}

// What's being read right now (for the page's progress line).
export function readingNow(mc) {
  const p = progress.get(mc);
  return p && p.active ? { reading: [...p.names].slice(-1)[0] || null, done: p.done, started: p.started } : null;
}
// When each report was last read, and anything missing from it.
export function lastChecks(mc) {
  return checks.get(mc) || new Map();
}

function read(mc, { name, key, ttl, fetch, parse }) {
  return cached(mc, key, ttl, async () => {
    if (!progress.has(mc)) progress.set(mc, { active: 0, started: 0, done: 0, names: new Set() });
    const p = progress.get(mc);
    if (!p.active) Object.assign(p, { started: 0, done: 0, names: new Set() });
    p.active += 1;
    p.started += 1;
    p.names.add(name);
    const t0 = Date.now();
    try {
      const data = parse(await limited(mc, () => fetch()));
      if (data.missing?.length) console.warn(`reports: MaidCentral's ${name} is missing ${data.missing.join(', ')}`);
      if (!checks.has(mc)) checks.set(mc, new Map());
      checks.get(mc).set(name, { name, at: new Date().toISOString(), ms: Date.now() - t0, missing: data.missing || [] });
      return data;
    } finally {
      p.active -= 1;
      p.done += 1;
      p.names.delete(name);
    }
  });
}

const ttlFor = (to) => (to < localToday() ? FRESH.reportPast : FRESH.reportNow);
const page = (mc, path, query) => () => mc.getPage(path, query);

// Calendar months covering from..to: [{ from, to, key: 'YYYY-MM' }].
export function monthsCovering(from, to) {
  const out = [];
  let [y, m] = from.split('-').map(Number);
  for (;;) {
    const first = `${y}-${pad(m)}-01`;
    if (first > to) break;
    const last = iso(Date.UTC(y, m, 0));
    out.push({ from: first, to: last, key: `${y}-${pad(m)}` });
    m += 1;
    if (m > 12) (m = 1), (y += 1);
  }
  return out;
}

// Job counts per day for from..to, read a calendar month at a time (each month kept).
export async function jobDays(mc, from, to) {
  const months = await Promise.all(monthsCovering(from, to).map((b) => read(mc, {
    name: 'Job Count Status by Date',
    key: `jobs|${b.key}`,
    ttl: ttlFor(b.to),
    fetch: page(mc, '/Report/JobCountStatusByDate', { StartDate: usDate(b.from), EndDate: usDate(b.to) }),
    parse: parseJobCounts,
  })));
  return { days: months.flatMap((x) => x.days).filter((d) => d.date >= from && d.date <= to), missing: months[0]?.missing || [] };
}

export const revenuePast = (mc) => read(mc, { name: 'Revenue Past', key: `past|${localToday()}`, ttl: FRESH.reportNow, fetch: page(mc, '/Report/RevenuePast', {}), parse: (h) => parseRevenuePast(h, localToday()) });
export const revenueFuture = (mc) => read(mc, { name: 'Revenue Future', key: `future|${localToday()}`, ttl: FRESH.reportNow, fetch: page(mc, '/Report/RevenueFuture', {}), parse: (h) => parseRevenueFuture(h, localToday()) });
export const recurringByWeek = (mc) => read(mc, { name: 'Revenue by Week', key: `byweek|${localToday()}`, ttl: FRESH.reportNow, fetch: page(mc, '/Report/RevenueByWeek', {}), parse: (h) => parseRecurringByWeek(h, localToday()) });
export const planning = (mc, from, to) => read(mc, { name: 'Revenue Production Planning', key: `plan|${from}|${to}`, ttl: FRESH.reportNow, fetch: page(mc, '/Report/RevenueProductionPlanning', { StartDate: usDate(from), EndDate: usDate(to) }), parse: parsePlanning });
export const serviceSets = (mc, from, to) => read(mc, { name: 'Gross Profit by Service Set', key: `sets|${from}|${to}`, ttl: ttlFor(to), fetch: page(mc, '/Report/GrossProfitByServiceSet', { Start: usDate(from), End: usDate(to) }), parse: parseServiceSets });
export const sales = (mc, from, to) => read(mc, { name: 'Sales KPI', key: `sales|${from}|${to}`, ttl: ttlFor(to), fetch: () => mc.getJson('/Report/SalesKpiJson', { StartDate: usDate(from), EndDate: usDate(to) }), parse: parseSales });
export const cancellations = (mc, from, to) => read(mc, { name: 'Cancelled Service', key: `cancel|${from}|${to}`, ttl: ttlFor(to), fetch: page(mc, '/Report/CancelledService', { StartDate: usDate(from), EndDate: usDate(to) }), parse: parseCancellations });
export const customerBase = (mc) => read(mc, { name: 'Customer Stats', key: 'customers', ttl: FRESH.customerBase, fetch: page(mc, '/Report/CustomerStats', {}), parse: parseCustomerStats });
export const consistency = (mc, from, to) => read(mc, { name: 'Consistency', key: `consistency|${from}|${to}`, ttl: ttlFor(to), fetch: page(mc, '/Report/Consistency', { StartDate: usDate(from), EndDate: usDate(to) }), parse: parseConsistency });
export const cleanerStats = (mc, from, to) => read(mc, { name: 'Employee Stats', key: `staff|${from}|${to}`, ttl: ttlFor(to), fetch: page(mc, '/Report/EmployeeStats', { Start: usDate(from), End: usDate(to), IncludeTerminatedEmployees: 'true', IncludeProductivity: 'true' }), parse: parseCleanerStats });
export const turnoverCohorts = (mc) => read(mc, { name: 'Employee Turnover', key: `cohorts|${localToday()}`, ttl: FRESH.reportPast, fetch: page(mc, '/Report/EmployeeTurnover', {}), parse: parseTurnoverCohorts });
export const turnoverWeeks = (mc, from, to) => read(mc, { name: 'Employee Turnover Annual', key: `turnover|${from}|${to}`, ttl: ttlFor(to), fetch: page(mc, '/Report/EmployeeTurnoverAnnual', { StartDate: usDate(from), EndDate: usDate(to) }), parse: parseTurnoverWeeks });
export const firstCleans = (mc, from, to) => read(mc, { name: 'First Time In Jobs', key: `first|${from}|${to}`, ttl: ttlFor(to), fetch: page(mc, '/Report/FirstTimeInJobs', { StartDate: usDate(from), EndDate: usDate(to) }), parse: parseFirstCleans });

// Sales KPI month by month (each month kept on its own).
export async function salesByMonth(mc, blocks) {
  return Promise.all(blocks.map((b) => sales(mc, b.from, b.to < localToday() ? b.to : localToday()).then((s) => ({ ...b, company: s.company }))));
}

// Employee Stats month by month (each month kept on its own).
export async function cleanerStatsByMonth(mc, blocks) {
  const yesterday = iso(ms(localToday()) - DAY);
  return Promise.all(blocks.map((b) => {
    const to = b.to < yesterday ? b.to : yesterday;
    if (to < b.from) return Promise.resolve({ ...b, cleaners: [] });
    return cleanerStats(mc, b.from, to).then((s) => ({ ...b, to, cleaners: s.cleaners }));
  }));
}

export const _r2 = r2;
