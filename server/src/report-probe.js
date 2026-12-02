// One-off, temporary: reads MaidCentral's own reports once after start-up and writes only
// their STRUCTURE to the server log, so the Reports pages read them correctly. Logged: each
// report's column paths (merged header cells resolved), the layout of a few rows as value
// kinds (money, number, date, text), row labels of small summary tables (statuses, reasons,
// teams), the values of category columns (frequency, zone, team, lead source, reason) with
// counts, and column sums (company totals). Never logged: names, addresses, phones, emails,
// notes or any other text from a person's row.
//
// Reads only (GET, through the same read-only guard as every other call), one report every
// 2 seconds, once per start, and only until PROBE_UNTIL. Removed once the Reports pages are
// checked against these reports.
import { htmlRoot, grid, toNumber } from './mc-tables.js';
import { localToday } from './geo.js';

const PROBE_UNTIL = '2026-12-09';

const clean = (s) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const short = (s, n = 40) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function kindOf(v) {
  const s = clean(v);
  if (!s) return 'empty';
  if (/^\(?-?\$\s?-?[\d,]+(\.\d+)?\)?$/.test(s)) return 'money';
  if (/^-?[\d,]+(\.\d+)?\s?%$/.test(s)) return 'percent';
  if (/^-?[\d,]+(\.\d+)?$/.test(s)) return 'number';
  if (/^\d{1,2}\/\d{1,2}\/\d{2,4}( \d{1,2}:\d{2}( ?[AP]M)?)?$/i.test(s) || /^\d{4}-\d{2}-\d{2}/.test(s)) return 'date';
  if (/^\d{1,2}:\d{2}( ?[AP]M)?$/i.test(s)) return 'time';
  if (/^-?[\d.]+\s?(hrs?|hours|h|min|mins|minutes)$/i.test(s)) return 'duration';
  if (/^(yes|no|true|false)$/i.test(s)) return 'yes/no';
  return 'text';
}

// Columns whose text may be a person or a place: never logged, even in small tables.
const PERSONAL = /customer|name|home|address|employee|tech|sent to|comment|note|first|last|phone|email|booked by|sold by|created by|user|desc|bio|photo/i;
// Category columns: their values are business categories, logged with counts.
const CATEGORY = /(^|› )(scope|scope group|source|lead source|customer source|zone|current frequency|previous frequency|frequency|default team\(s\)|team|reason|service set|branch|response|day|week)$/i;

function tableReport(g) {
  const kinds = (line) => line.map((t) => kindOf(t)).join(',');
  const small = g.rows.length <= 20;
  const labels = small
    ? g.rows.map((l) => l.slice(0, 3).map((t, j) => (j < 2 && !PERSONAL.test(g.columns[j] || '') && kindOf(t) === 'text' ? short(clean(t)) : kindOf(t))).join(' | '))
    : undefined;
  const cats = {};
  g.columns.forEach((c, j) => {
    if (!CATEGORY.test(c) || PERSONAL.test(c)) return;
    const n = new Map();
    for (const l of g.rows) {
      const v = short(clean(l[j]), 50);
      n.set(v, (n.get(v) || 0) + 1);
    }
    if (n.size) cats[c] = [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([v, k]) => `${v || '(blank)'}=${k}`);
  });
  const sums = {};
  g.columns.forEach((c, j) => {
    const vals = g.rows.map((l) => l[j]).filter((t) => ['money', 'number', 'duration'].includes(kindOf(t)));
    if (vals.length >= Math.max(1, g.rows.length / 2) && !/date|month|id$|zip/i.test(c)) sums[c || `#${j + 1}`] = Math.round(vals.reduce((s, t) => s + (toNumber(t) || 0), 0) * 100) / 100;
  });
  const sample = [...g.rows.slice(0, 2), ...(g.rows.length > 4 ? g.rows.slice(-2) : [])].map(kinds);
  const totals = g.totals.slice(0, 3).map((l) => l.map((t) => (['money', 'number', 'percent', 'duration'].includes(kindOf(t)) ? t : kindOf(t) === 'empty' ? '' : '·')));
  return { id: g.id || undefined, headRows: g.headRows, rows: g.rows.length, columns: g.columns, sample, labels, totals, cats, sums };
}

function pageReport(html) {
  const r = htmlRoot(html);
  const tables = r.querySelectorAll('table').filter((t) => !t.parentNode?.closest?.('table')).slice(0, 10).map(grid);
  const forms = r.querySelectorAll('form').slice(0, 4).map((f) => ({
    action: f.getAttribute('action'),
    method: (f.getAttribute('method') || 'get').toLowerCase(),
    inputs: [...new Set(f.querySelectorAll('input, select').map((i) => {
      const name = i.getAttribute('name');
      if (!name) return null;
      const v = i.getAttribute('value');
      const type = i.tagName === 'SELECT' ? `select(${i.querySelectorAll('option').length})` : i.getAttribute('type') || 'text';
      return `${name}:${type}${v && ['date', 'number', 'yes/no'].includes(kindOf(v)) ? `=${v}` : ''}`;
    }).filter(Boolean))].slice(0, 30),
  }));
  const links = [...new Set(r.querySelectorAll('a').map((a) => a.getAttribute('href') || '').filter((h) => /\/Report\/[A-Za-z]+\?/.test(h)))].slice(0, 10);
  return { tables, forms, links };
}

function jsonReport(j) {
  const out = {};
  const keyOf = (x, key) => String(x?.[key] ?? '(none)');
  const count = (list, key) => {
    const n = new Map();
    for (const x of list || []) n.set(keyOf(x, key), (n.get(keyOf(x, key)) || 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([v, k]) => `${short(v, 40)}=${k}`);
  };
  const sumBy = (list, key, field) => {
    const n = new Map();
    for (const x of list || []) n.set(keyOf(x, key), Math.round(((n.get(keyOf(x, key)) || 0) + (Number(x?.[field]) || 0)) * 100) / 100);
    return Object.fromEntries(n);
  };
  if (j.SalesKpiItems) {
    const items = j.SalesKpiItems;
    out.items = items.length;
    out.status = count(items, 'QuoteStatusName');
    out.statusId = count(items, 'QuoteStatusId');
    out.source = count(items, 'CustomerSourceName');
    out.group = count(items, 'ServiceSetTypeGroupName');
    out.setType = count(items, 'ServiceSetTypeId');
    out.weeklyByStatus = sumBy(items, 'QuoteStatusName', 'WeeklyRevenue');
    out.billByStatus = sumBy(items, 'QuoteStatusName', 'BillRate');
    out.soldBy = items.filter((x) => x.SoldByUserId).length;
    out.withCustomerInfo = items.filter((x) => x.CustomerInformationId).length;
    out.withQuote = items.filter((x) => x.CustomerQuoteId).length;
    out.withServiceType = items.filter((x) => x.ServiceTypeId).length;
    const dates = items.map((x) => String(x.LocalDate || '')).sort();
    out.dates = [dates[0], dates[dates.length - 1]];
    out.signs = count(items.map((x) => ({ k: `${x.QuoteStatusName}:${x.WeeklyRevenue > 0 ? 'w+' : x.WeeklyRevenue < 0 ? 'w-' : 'w0'}:${x.BillRate > 0 ? 'b+' : 'b0'}` })), 'k');
  }
  if (j.CompanyMetrics) out.company = j.CompanyMetrics.map(({ ServiceCompanyName, ...m }) => m);
  if (j.ServiceCompanies) out.goals = j.ServiceCompanies.map((c) => ({ RecurringSalesGoal: c.RecurringSalesGoal, RecurringSalesRevenueGoal: c.RecurringSalesRevenueGoal }));
  if (j.Employees) {
    out.employees = j.Employees.length;
    const keys = ['Leads', 'Quotes', 'Sales', 'Revenue', 'SalesRecurring', 'SalesOneTime', 'SalesTotal', 'LossRecurring', 'LossOneTime', 'LossTotal', 'WeeklyRevenue', 'WeeklyRevenueVal', 'LossRecurringRevenue', 'LossOneTimeRevenue'];
    out.employeeSums = Object.fromEntries(keys.map((k) => [k, Math.round(j.Employees.reduce((s, e) => s + (Number(e[k]) || 0), 0) * 100) / 100]));
    out.visible = j.Employees.filter((e) => e.IsVisible).length;
  }
  return out;
}

function targets(today) {
  const [y, m, d] = today.split('-').map(Number);
  const us = (yy, mm, dd) => {
    const x = new Date(Date.UTC(yy, mm - 1, dd));
    return `${x.getUTCMonth() + 1}/${x.getUTCDate()}/${x.getUTCFullYear()}`;
  };
  const prevFrom = us(y, m - 1, 1);
  const prevTo = us(y, m, 0);
  const sinceJul = us(2026, 7, 1);
  const now = us(y, m, d);
  const ahead = us(y, m, d + 30);
  return [
    ['/Report/RevenuePast', {}],
    ['/Report/RevenueFuture', {}],
    ['/Report/SalesKpiJson', { StartDate: prevFrom, EndDate: prevTo }, true],
    ['/Report/SalesKpiJson', { StartDate: sinceJul, EndDate: now }, true],
    ['/Report/GrossProfitByServiceSet', { Start: prevFrom, End: prevTo }],
    ['/Report/CancelledService', { StartDate: sinceJul, EndDate: now }],
    ['/Report/CustomerRetention', { LastJobStartDate: sinceJul, LastJobEndDate: now }],
    ['/Report/EmployeeTurnover', {}],
    ['/Report/EmployeeTurnoverAnnual', { StartDate: us(y - 1, m, d), EndDate: now }],
    ['/Report/EmployeeStats', { Start: prevFrom, End: prevTo, IncludeTerminatedEmployees: 'true', IncludeProductivity: 'true' }],
    ['/Report/EmployeeProductivity', {}],
    ['/Report/JobCountStatusByDate', { StartDate: sinceJul, EndDate: now }],
    ['/Report/RevenueByWeek', {}],
    ['/Report/RevenueProductionPlanning', { StartDate: now, EndDate: ahead }],
    ['/Report/CustomerIncome', { StartDate: sinceJul, EndDate: prevTo }],
    ['/Report/Consistency', { StartDate: prevFrom, EndDate: prevTo }],
    ['/Report/ScorecardResults', { Start: prevFrom, End: prevTo }],
    ['/Report/CustomerStats', {}],
    ['/Report/FirstTimeInJobs', { StartDate: prevFrom, EndDate: prevTo }],
  ];
}

async function probeOne(mc, [pathname, query, xhr], log) {
  const url = new URL(pathname, mc.origin);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const t0 = Date.now();
  const res = await mc.request('GET', url.href, { headers: xhr ? { 'x-requested-with': 'XMLHttpRequest', accept: 'application/json, text/html' } : {} });
  const landed = new URL(res.url).pathname;
  const head = { report: pathname, q: Object.keys(query).join(',') || undefined, status: res.status, type: res.contentType.split(';')[0], kb: Math.round(res.text.length / 1024), ms: Date.now() - t0, landed: landed === pathname ? undefined : landed };
  if (landed.toLowerCase().startsWith('/account/login')) {
    log(head, 'signed out');
    return false;
  }
  if (res.status >= 400) return log(head);
  if (res.contentType.includes('json') || /^\s*[[{]/.test(res.text)) {
    try {
      return log({ ...head, json: jsonReport(JSON.parse(res.text)) });
    } catch (e) {
      return log({ ...head, json: `unreadable: ${e.message}` });
    }
  }
  const p = pageReport(res.text);
  log({ ...head, tables: p.tables.length, forms: p.forms, links: p.links });
  p.tables.forEach((g, i) => {
    const { cats, sums, ...rest } = tableReport(g);
    log({ report: pathname, table: i + 1, ...rest });
    if (Object.keys(cats).length) log({ report: pathname, table: i + 1, cats });
    if (Object.keys(sums).length) log({ report: pathname, table: i + 1, sums });
  });
  return true;
}

export function scheduleReportProbe({ hubUser, delayMs = 90_000, gapMs = 2_000 }) {
  if (localToday() > PROBE_UNTIL || process.env.REPORT_PROBE === 'off') return;
  const log = (o, note) => console.log(`report-probe ${JSON.stringify(o)}${note ? ` (${note})` : ''}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`report-probe: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('report-probe: start v2 (structure only: column paths, row layout, category counts, totals)');
    for (const target of targets(localToday())) {
      try {
        const ok = await hubUser.use((mc) => probeOne(mc, target, log));
        if (ok === false) break;
      } catch (e) {
        log({ report: target[0], error: e.message });
      }
      await new Promise((ok) => setTimeout(ok, gapMs));
    }
    console.log('report-probe: done');
  }, delayMs);
  t.unref?.();
}
