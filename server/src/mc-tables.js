// MaidCentral's report tables as a grid: every header and body cell placed in its column,
// with merged cells (colspan / rowspan) spread over the columns and rows they cover. A
// column's name is its header path, top to bottom ("Closed/Completed › $"), so a report is
// read by column names, not positions, and keeps working if MaidCentral adds a column.
import { parse } from 'node-html-parser';

export const clean = (s) => String(s ?? '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
const isCell = (n) => n.tagName === 'TD' || n.tagName === 'TH';
const span = (el, name) => Math.max(1, Math.min(200, parseInt(el.getAttribute(name) || '1', 10) || 1));

export function htmlRoot(html) {
  return typeof html === 'string' ? parse(html, { blockTextElements: { script: false, style: false, noscript: false } }) : html;
}

// Rows of <tr> -> lines of cells, merged cells repeated where they reach.
// Each cell: { text, th, spanned (a copy of a merged cell), cs, rs, mark (no text but an icon,
// image or ticked box: MaidCentral shows some yes/no columns as a check mark) }.
export function expandRows(trs) {
  const carry = []; // carry[col] = { cell, rowsLeft }
  const lines = [];
  for (const tr of trs) {
    const line = [];
    let c = 0;
    const takeCarry = () => {
      while (carry[c]?.rowsLeft > 0) {
        line[c] = { ...carry[c].cell, spanned: true };
        carry[c].rowsLeft -= 1;
        c += 1;
      }
    };
    for (const el of tr.childNodes.filter(isCell)) {
      takeCarry();
      const cs = span(el, 'colspan');
      const rs = span(el, 'rowspan');
      const text = clean(el.text);
      const cell = { text, th: el.tagName === 'TH', cs, rs, el, mark: !text && Boolean(el.querySelector?.('i, img, svg, .fa, .glyphicon, input[checked]')) };
      for (let k = 0; k < cs; k++) {
        line[c] = k ? { ...cell, spanned: true } : cell;
        if (rs > 1) carry[c] = { cell, rowsLeft: rs - 1 };
        c += 1;
      }
    }
    takeCarry();
    for (let k = c; k < carry.length; k++) {
      if (carry[k]?.rowsLeft > 0) {
        line[k] = { ...carry[k].cell, spanned: true };
        carry[k].rowsLeft -= 1;
      }
    }
    for (let k = 0; k < line.length; k++) if (!line[k]) line[k] = { text: '', th: false, cs: 1, rs: 1, spanned: false };
    lines.push(line);
  }
  return lines;
}

const directRows = (el) => (el ? el.childNodes.filter((n) => n.tagName === 'TR') : []);

// One table -> { id, columns: [path], rows: [[text]], totals: [[text]], foot: [[text]], headRows }.
// Header rows: the <thead>'s, else the table's first rows made only of <th>.
export function grid(table) {
  const sections = table.childNodes.filter((n) => n.tagName);
  const thead = sections.find((n) => n.tagName === 'THEAD');
  const tfoot = sections.find((n) => n.tagName === 'TFOOT');
  const bodies = sections.filter((n) => n.tagName === 'TBODY');
  let bodyTrs = [...bodies.flatMap(directRows), ...directRows(table)];
  let headTrs = directRows(thead);
  if (!headTrs.length) {
    const lead = [];
    for (const tr of bodyTrs) {
      const cells = tr.childNodes.filter(isCell);
      if (cells.length && cells.every((c) => c.tagName === 'TH')) lead.push(tr);
      else break;
    }
    headTrs = lead;
    bodyTrs = bodyTrs.slice(lead.length);
  }
  const head = expandRows(headTrs);
  const bodyLines = expandRows(bodyTrs);
  const body = bodyLines.map((l) => l.map((c) => c.text));
  const foot = expandRows(directRows(tfoot)).map((l) => l.map((c) => c.text));
  const width = Math.max(0, ...head.map((l) => l.length), ...body.map((l) => l.length), ...foot.map((l) => l.length));
  const columns = Array.from({ length: width }, (_, j) => {
    const parts = [];
    for (const l of head) {
      const t = l[j]?.text || '';
      if (t && parts[parts.length - 1] !== t) parts.push(t);
    }
    return parts.join(' › ');
  });
  const isTotal = (l) => /^(grand )?totals?:?$|^all$/i.test(l.find((t) => t) || '');
  const keep = body.map((l) => !isTotal(l) && l.some((t) => t));
  return {
    id: table.getAttribute('id') || null,
    columns,
    rows: body.filter((_, i) => keep[i]),
    marks: bodyLines.filter((_, i) => keep[i]).map((l) => l.map((c) => c.mark)),
    totals: [...body.filter(isTotal), ...foot.filter((l) => l.some((t) => t))],
    headRows: head.length,
  };
}

// Every top-level table on a page, as grids.
export function grids(html) {
  const r = htmlRoot(html);
  return r.querySelectorAll('table').filter((t) => !t.parentNode?.closest?.('table')).map(grid);
}

// ---------- Values ----------

// "$1,234.50" -> 1234.5, "($295.00)" -> -295, "88%" -> 88, "1,734.83" -> 1734.83,
// "3.5 hrs" -> 3.5; blank or text -> null.
export function toNumber(s) {
  const t = clean(s);
  if (!t) return null;
  const neg = /^\(.*\)$/.test(t) || /^-|^−|^\$-|^-\$/.test(t);
  const m = t.replace(/[()$,%\s]/g, '').replace(/−/g, '-').match(/^-?\d+(\.\d+)?/);
  if (!m) return null;
  const n = Math.abs(Number(m[0]));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
}

// "11/3/2026", "11/03/2026 9:30 AM", "2026-11-03" -> "2026-11-03"; else null.
export function toIsoDate(s) {
  const t = clean(s);
  let m = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${String(m[1]).padStart(2, '0')}-${String(m[2]).padStart(2, '0')}`;
  }
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

// A column by name: the first column whose path matches every given test, in order of the
// tests' preference. `tests` are strings (exact, case-insensitive, on the whole path or on
// its last part) or regexes on the whole path. Returns the index or -1.
export function findColumn(columns, ...tests) {
  const norm = (s) => clean(s).toLowerCase();
  for (const t of tests) {
    const i = columns.findIndex((c) => {
      if (t instanceof RegExp) return t.test(c);
      const parts = c.split(' › ');
      return norm(c) === norm(t) || norm(parts[parts.length - 1]) === norm(t);
    });
    if (i >= 0) return i;
  }
  return -1;
}

// A yes/no cell: "Yes", "Y", "True", "1", "✓" (not "No", "0", "-").
const yes = (s) => {
  const t = clean(s).toLowerCase();
  return Boolean(t) && !/^(no|n|false|0|-|–)$/.test(t);
};

// Rows as objects: { key: value } for the named columns. spec: { key: [test...] | {tests, as} }
// with as = 'text' (default), 'number', 'date' or 'flag' (yes/no, or a check mark). Columns
// not found are reported in `missing`.
export function readRows(g, spec) {
  const at = {};
  const missing = [];
  for (const [key, s] of Object.entries(spec)) {
    const tests = Array.isArray(s) ? s : s.tests;
    at[key] = { i: findColumn(g.columns, ...tests), as: Array.isArray(s) ? 'text' : s.as || 'text', optional: !Array.isArray(s) && s.optional };
    if (at[key].i < 0 && !at[key].optional) missing.push(key);
  }
  const value = (line, { i, as }, marks) => {
    if (i < 0) return null;
    const t = line[i] ?? '';
    if (as === 'number') return toNumber(t);
    if (as === 'date') return toIsoDate(t);
    if (as === 'flag') return yes(t) || Boolean(marks?.[i]);
    return clean(t) || null;
  };
  const conv = (line, r, marks) => Object.fromEntries(Object.entries(at).map(([k, a]) => [k, value(line, a, marks?.[r])]));
  return { rows: g.rows.map((line, r) => conv(line, r, g.marks)), totals: g.totals.map((line) => conv(line)), missing };
}
