// One-off, temporary: reads MaidCentral's own reports once after start-up and writes only
// their STRUCTURE to the server log, so the Reports page can be built on MaidCentral's own
// figures. Logged: each report's columns, the kind of value in each column (money, number,
// percent, date, text), row counts, section titles, the data URLs its page loads, and the
// numbers in total rows (company totals, no names). Never logged: names, addresses, phones,
// emails or any other text from a row.
//
// Reads only (GET, through the same read-only guard as every other call), one report every
// 2 seconds, once per start, and only until PROBE_UNTIL. Removed once the Reports page uses
// these reports.
import { root, textOf } from './extract.js';
import { localToday } from './geo.js';

const PROBE_UNTIL = '2026-12-09';

const clean = (s) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const short = (s, n = 48) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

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

// The kinds seen in a column, most common first: "money" or "text|empty".
function columnKind(values) {
  const n = new Map();
  for (const v of values) n.set(kindOf(v), (n.get(kindOf(v)) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).join('|') || 'none';
}

const numbers = (cells) => cells.map((c) => clean(c)).map((s) => (['money', 'percent', 'number', 'duration'].includes(kindOf(s)) ? s : kindOf(s) === 'empty' ? '' : '·'));

// HTML report page -> structure only.
export function htmlShape(html) {
  const r = root(html);
  const out = {};
  const titles = r.querySelectorAll('h1, h2, h3, h4, h5, .panel-title, .card-title, .widget-title, .box-title, legend')
    .map(textOf).filter((t) => t && t.length < 60 && kindOf(t) === 'text');
  out.titles = [...new Set(titles)].slice(0, 30).map((t) => short(t));
  out.tables = r.querySelectorAll('table').filter((t) => !t.parentNode?.closest?.('table')).slice(0, 12).map((t) => {
    const headRows = t.querySelectorAll('thead tr');
    const headers = (headRows.length ? headRows[headRows.length - 1] : t.querySelector('tr'))?.querySelectorAll('th, td').map((c) => short(textOf(c), 40)) || [];
    const groups = headRows.length > 1 ? headRows[0].querySelectorAll('th, td').map((c) => `${short(textOf(c), 30)}×${c.getAttribute('colspan') || 1}`) : undefined;
    let rows = t.querySelectorAll('tbody tr');
    if (!rows.length) rows = t.querySelectorAll('tr').slice(headRows.length ? 0 : 1).filter((tr) => !tr.closest('thead'));
    const cells = rows.map((tr) => tr.querySelectorAll('td, th').map(textOf));
    const totalRows = cells.filter((c) => /^(grand )?totals?:?$|^sum$|^all$/i.test(clean(c[0])));
    const foot = t.querySelectorAll('tfoot tr').map((tr) => tr.querySelectorAll('td, th').map(textOf));
    const width = Math.max(headers.length, ...cells.map((c) => c.length), 0);
    const kinds = Array.from({ length: width }, (_, i) => columnKind(cells.filter((c) => !totalRows.includes(c)).map((c) => c[i])));
    return {
      id: t.getAttribute('id') || undefined,
      rows: cells.length,
      groups,
      columns: Array.from({ length: width }, (_, i) => `${headers[i] || `#${i + 1}`}: ${kinds[i]}`),
      totals: [...totalRows, ...foot].slice(0, 3).map(numbers),
    };
  });
  // Values shown as label: number tiles (dashboards), labels kept only when they read as labels.
  const tiles = [];
  for (const el of r.querySelectorAll('.stat, .tile, .info-box, .small-box, .kpi, .widget, .panel-body, .card-body, .number, .count, .value').slice(0, 200)) {
    const t = clean(el.text);
    const m = t.match(/^([A-Za-z][A-Za-z %#&/().'-]{2,40}?)\s*:?\s*(\(?-?\$?\s?[\d,]+(?:\.\d+)?%?\)?)$/) || t.match(/^(\(?-?\$?\s?[\d,]+(?:\.\d+)?%?\)?)\s+([A-Za-z][A-Za-z %#&/().'-]{2,40})$/);
    if (m) tiles.push(/^[A-Za-z]/.test(m[1]) ? `${m[1].trim()} = ${kindOf(m[2])}` : `${m[2].trim()} = ${kindOf(m[1])}`);
  }
  out.tiles = [...new Set(tiles)].slice(0, 40);
  out.forms = r.querySelectorAll('form').slice(0, 4).map((f) => ({
    action: f.getAttribute('action'),
    method: (f.getAttribute('method') || 'get').toLowerCase(),
    fields: [...new Set(f.querySelectorAll('input, select, textarea').map((i) => i.getAttribute('name')).filter(Boolean))].slice(0, 30),
    dates: f.querySelectorAll('input').filter((i) => /date|start|end|from|to/i.test(i.getAttribute('name') || '') && kindOf(i.getAttribute('value')) === 'date').map((i) => `${i.getAttribute('name')}=${i.getAttribute('value')}`),
  }));
  // Data the page loads by script: URLs into MaidCentral and names of embedded data.
  const scripts = r.querySelectorAll('script').map((s) => s.text || s.innerHTML || '').join('\n');
  out.loads = [...new Set([...scripts.matchAll(/["'](\/(?:Report|Api|Home|Job|Customer|Employee|Dashboard|Kiosk)\/[A-Za-z0-9_/]+)["'?]/g)].map((m) => m[1]))].slice(0, 30);
  out.embedded = [...new Set([...scripts.matchAll(/(?:var|let|const)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:\[|\{|JSON\.parse)/g)].map((m) => m[1]))].slice(0, 20);
  out.charts = [...new Set([...scripts.matchAll(/(?:categories|labels|seriesName|name)\s*:\s*\[?\s*["']([^"']{2,40})["']/g)].map((m) => m[1]).filter((t) => kindOf(t) === 'text'))].slice(0, 20);
  return out;
}

// JSON -> key names and value kinds (first item of each list), three levels deep.
export function jsonShape(v, depth = 0) {
  if (Array.isArray(v)) return v.length ? [`${v.length} items`, jsonShape(v[0], depth + 1)] : ['0 items'];
  if (v && typeof v === 'object') {
    if (depth > 3) return '{…}';
    return Object.fromEntries(Object.entries(v).slice(0, 60).map(([k, x]) => [k, jsonShape(x, depth + 1)]));
  }
  if (typeof v === 'string') return v.startsWith('/Date(') ? 'date' : kindOf(v) === 'text' ? 'text' : kindOf(v);
  return v === null ? 'null' : typeof v;
}

function targets(today) {
  const [y, m] = today.split('-').map(Number);
  const prev = new Date(Date.UTC(y, m - 2, 1));
  const last = new Date(Date.UTC(y, m - 1, 0));
  const us = (d) => `${d.getUTCMonth() + 1}/${d.getUTCDate()}/${d.getUTCFullYear()}`;
  const from = us(prev);
  const to = us(last);
  const range = { StartDate: from, EndDate: to };
  return [
    ['/Report/RevenuePast', {}, true],
    ['/Report/RevenueFuture', {}, true],
    ['/Report/SalesKpiJson', range, true],
    ['/Report/SalesKpi', range],
    ['/Report/SalesKpi2', {}],
    ['/Report/SalesKpiEmployeeList', range, true],
    ['/Report/GrossProfitByServiceSet', { Start: from, End: to }],
    ['/Report/CancelledService', range],
    ['/Report/CustomerRetention', {}],
    ['/Report/EmployeeTurnover', {}],
    ['/Report/EmployeeTurnoverAnnual', {}],
    ['/Report/EmployeeStats', { Start: from, End: to }],
    ['/Report/EmployeeProductivity', {}],
    ['/Report/JobCountStatusByDate', range],
    ['/Report/RevenueByWeek', {}],
    ['/Report/RevenueProductionPlanning', {}],
    ['/Report/CustomerIncome', {}],
    ['/Report/Consistency', range],
    ['/Report/ScorecardResults', {}],
    ['/Report/CustomerStats', {}],
    ['/Report/FirstTimeInJobs', {}],
    ['/Report/SpotlightDashboard', {}],
    ['/Report/Kiosk', {}],
  ];
}

async function probeOne(mc, [pathname, query, xhr], log) {
  const url = new URL(pathname, mc.origin);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await mc.request('GET', url.href, { headers: xhr ? { 'x-requested-with': 'XMLHttpRequest', accept: 'application/json, text/html' } : {} });
  const landed = new URL(res.url).pathname;
  const head = { report: pathname, status: res.status, type: res.contentType.split(';')[0], kb: Math.round(res.text.length / 1024), landed: landed === pathname ? undefined : landed };
  if (landed.toLowerCase().startsWith('/account/login')) {
    log(head, 'signed out');
    return false;
  }
  if (res.status >= 400) return log(head);
  if (res.contentType.includes('json') || /^\s*[[{]/.test(res.text)) {
    let shape;
    try {
      shape = jsonShape(JSON.parse(res.text));
    } catch {
      shape = 'not JSON';
    }
    return log({ ...head, json: shape });
  }
  const s = htmlShape(res.text);
  log({ ...head, titles: s.titles, tiles: s.tiles, forms: s.forms, loads: s.loads, embedded: s.embedded, charts: s.charts, tables: s.tables.length });
  s.tables.forEach((t, i) => log({ report: pathname, table: i + 1, ...t }));
  return true;
}

export function scheduleReportProbe({ hubUser, delayMs = 90_000, gapMs = 2_000 }) {
  if (localToday() > PROBE_UNTIL || process.env.REPORT_PROBE === 'off') return;
  const log = (o, note) => console.log(`report-probe ${JSON.stringify(o)}${note ? ` (${note})` : ''}`);
  const t = setTimeout(async () => {
    if (!hubUser.signedIn()) return console.log(`report-probe: skipped, the Hub user is ${hubUser.status().state}`);
    console.log('report-probe: start (structure only: columns, value kinds, row counts, totals)');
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
