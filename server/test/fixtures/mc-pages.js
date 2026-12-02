// MaidCentral report pages as MaidCentral lays them out (header rows, merged cells, total
// rows, the same column names), built from made-up rows. Used by the tests and by the fake
// MaidCentral for checking the Reports pages in a browser. No real names or data.
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const th = (t, a = '') => `<th${a}>${esc(t)}</th>`;
const td = (t) => `<td>${esc(t)}</td>`;
const tr = (cells) => `<tr>${cells.join('')}</tr>`;
export const $ = (n) => (n == null ? '' : `${n < 0 ? '(' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}${n < 0 ? ')' : ''}`);
export const us = (d) => {
  if (!d) return '';
  const [y, m, dd] = d.split('-').map(Number);
  return `${m}/${dd}/${y}`;
};
const pctOf = (a, b) => (b ? `${((a / b) * 100).toFixed(2)}%` : '0.00%');
const page = (body) => `<!DOCTYPE html><html><head><title>MaidCentral</title></head><body><nav><h3>Reports</h3></nav>${body}</body></html>`;
const BRANCH = 'Clean Bee Home Cleaning Service';
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const label = (d) => {
  const [, m, dd] = d.split('-').map(Number);
  return `${DOW[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${m}/${dd}`;
};

export const STATUS_GROUPS = [['done', 'Closed/Completed'], ['pending', 'Pending'], ['cancelled', 'Cancelled'], ['moved', 'Moved'], ['lockout', 'Lock Out'], ['skipped', 'Skipped'], ['bumped', 'Bumped']];

// Job Count Status by Date. days: [{ date, done: { n, amount }, skipped: {...}, ... }]
export function jobCountsPage(days) {
  const z = { n: 0, amount: 0 };
  const total = (d) => STATUS_GROUPS.reduce((s, [k]) => ({ n: s.n + (d[k] || z).n, amount: s.amount + (d[k] || z).amount }), { n: 0, amount: 0 });
  const head = (first) => `<thead>${tr([th(''), th('Total', ' colspan="2"'), ...STATUS_GROUPS.map(([, n]) => th(n, ' colspan="4"'))])}${tr([th(first), th('No.'), th('$'), ...STATUS_GROUPS.flatMap(() => [th('No.'), th('$'), th('No. % Total'), th('$ % Total')])])}</thead>`;
  const cells = (d) => {
    const t = total(d);
    return [td(t.n), td($(t.amount)), ...STATUS_GROUPS.flatMap(([k]) => {
      const x = d[k] || z;
      return [td(x.n), td($(x.amount)), td(pctOf(x.n, t.n)), td(pctOf(x.amount, t.amount))];
    })];
  };
  const all = Object.fromEntries(STATUS_GROUPS.map(([k]) => [k, days.reduce((s, d) => ({ n: s.n + (d[k] || z).n, amount: s.amount + (d[k] || z).amount }), { n: 0, amount: 0 })]));
  return page(`<table class="table">${head('Branch')}<tbody>${tr([td(BRANCH), ...cells(all)])}</tbody></table>
    <table class="table">${head('Date')}<tbody>${days.map((d) => tr([td(us(d.date)), ...cells(d)])).join('')}${tr([td('Total'), ...cells(all)])}</tbody></table>`);
}

// Revenue Past (Kiosk): the last 7 days, newest first. days: [{ date, revenue, jobs }]
export function revenuePastPage(days) {
  const sorted = [...days].sort((a, b) => b.date.localeCompare(a.date));
  const tot = (k) => sorted.reduce((s, d) => s + d[k], 0);
  return page(`<table>${tr([th(''), th(''), ...sorted.map((d) => th(label(d.date))), th('Total')])}
    ${tr([td(BRANCH), td(''), ...sorted.map((d) => td($(d.revenue))), td($(tot('revenue')))])}
    ${tr([td(BRANCH), td(''), ...sorted.map((d) => td(d.jobs)), td(tot('jobs'))])}
    ${tr([td('Total'), td(''), ...sorted.map((d) => td($(d.revenue))), td($(tot('revenue')))])}
    ${tr([td('Total'), td(''), ...sorted.map((d) => td(d.jobs)), td(tot('jobs'))])}</table>`);
}

// Revenue Future (Kiosk): the next 7 days, booked now and 7 days ago.
export function revenueFuturePage(days) {
  const tot = (k) => days.reduce((s, d) => s + d[k], 0);
  const trio = (now, ago, money) => [td(money ? $(now) : now), td(money ? $(ago) : ago), td(money ? $(now - ago) : now - ago)];
  const line = (first, money) => tr([td(first), td(''), ...days.flatMap((d) => trio(money ? d.revenue : d.jobs, money ? d.revenueWeekAgo : d.jobsWeekAgo, money)), ...trio(tot(money ? 'revenue' : 'jobs'), tot(money ? 'revenueWeekAgo' : 'jobsWeekAgo'), money)]);
  return page(`<table><thead>${tr([th('', ' colspan="2" rowspan="2"'), ...days.map((d) => th(label(d.date), ' colspan="3"')), th('Total', ' colspan="3"')])}
    ${tr([...days, 'total'].flatMap(() => [th('Today'), th('7 Days Ago'), th('Variance')]))}</thead>
    <tbody>${line(BRANCH, true)}${line(BRANCH, false)}${line('Total', true)}${line('Total', false)}</tbody></table>`);
}

// Revenue by Week: weekly recurring revenue gained and lost. weeks: [{ weekStart, gained, gainedWeekly, lost, lostWeekly }]
export function byWeekPage(weeks, year) {
  return page(`<table><thead>${tr([th(String(year)), th(BRANCH, ' colspan="6"')])}${tr([th('Week Start'), th('Gain', ' colspan="2"'), th('Lost', ' colspan="2"'), th('Net', ' colspan="2"')])}</thead>
    <tbody>${weeks.map((w) => {
      const [, m, d] = w.weekStart.split('-').map(Number);
      return tr([td(`${d}-${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1]}`), td(w.gained || ''), td(w.gained ? $(w.gainedWeekly) : ''), td(w.lost ? -w.lost : ''), td(w.lost ? $(-w.lostWeekly) : ''), td(w.gained - w.lost), td($(w.gainedWeekly - w.lostWeekly))]);
    }).join('')}</tbody></table>`);
}

// Revenue Production Planning. days: [{ date, pendingJobs, revenue, allowedHours, scheduledHours, unusedHours }]
export function planningPage(days) {
  const cols = ['Pending Jobs', 'Revenue', 'Allowed Hours', 'Scheduled Hours', 'Unused Hours'];
  const vals = (d) => [td(d.pendingJobs), td($(d.revenue)), td(d.allowedHours.toFixed(2)), td(d.scheduledHours.toFixed(2)), td(d.unusedHours.toFixed(2))];
  const wk = (d) => `${Math.ceil(Number(d.slice(8)) / 7)} - ${Math.ceil((Date.parse(`${d}T00:00:00Z`) - Date.UTC(Number(d.slice(0, 4)), 0, 1)) / 6048e5)}`;
  return page(`<form action="/Report/RevenueProductionPlanning" method="post"><input name="StartDate" type="datetime"></form>
    <table><thead>${tr([th('', ' colspan="4"'), th(BRANCH, ' colspan="5"'), th('Total', ' colspan="5"')])}${tr([th('Date'), th('Date'), th('Day'), th('Week'), ...cols.map((c) => th(c)), ...cols.map((c) => th(c))])}</thead>
    <tbody>${days.map((d) => tr([td(us(d.date)), td(d.date), td(new Date(`${d.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })), td(wk(d.date)), ...vals(d), ...vals(d)])).join('')}
    ${tr([td('Total'), td('Total'), td('Total'), td('Total'), ...Array(10).fill(td(''))])}</tbody></table>`);
}

// Gross Profit by Service Set.
export const SET_COLUMNS = ['Scope', 'Customer', 'Source', 'Start Date', 'Home', 'Home Svc Id', 'Zone', 'Svc Set Id', 'Service Set Description', 'Default Team(s)', 'Last Rate Change (Days)', 'Current Rate Effective Date', 'Current Base Fee', 'Current Allowed Hrs', 'Current Frequency', 'Previous Rate Effective Date', 'Previous Base Fee', 'Previous Allowed Hrs', 'Previous Frequency', 'Complete Jobs', 'Closed Jobs', 'Pending Jobs', 'Cancelled Jobs', 'Moved Jobs', 'Lock Out Jobs', 'Skipped Jobs', 'Bumped Jobs', 'Total Jobs', 'Redo Jobs', 'Revenue', 'Total Labor Hrs', 'Avg Labor Hrs/Job', 'Min Labor Hrs', 'Max Labor Hrs', 'Labor Hrs Variance', 'Rev/Labor Hr', 'Quote Labor Hrs', 'Wet Rooms', 'Dry Rooms', 'Other Rooms', 'Total Rooms', 'Home Sq Feet', 'Booked By'];
export function serviceSetsPage(sets) {
  const row = (s) => {
    const avg = s.complete ? s.laborHours / s.complete : 0;
    const v = {
      Scope: s.frequency === 'Single' ? 'House Cleaning - Single' : 'House Cleaning - Residential Cleaning',
      Customer: s.customer, Source: s.source, 'Start Date': us(s.startDate), Home: 'Main Home', 'Home Svc Id': s.id + 1000, Zone: s.zone, 'Svc Set Id': s.id,
      'Service Set Description': s.frequency === 'Single' ? 'Single' : 'Residential Cleaning', 'Default Team(s)': s.teams, 'Last Rate Change (Days)': s.lastRateChangeDays,
      'Current Rate Effective Date': us(s.rateDate), 'Current Base Fee': $(s.fee), 'Current Allowed Hrs': s.allowedHours.toFixed(2), 'Current Frequency': s.frequency,
      'Previous Rate Effective Date': us(s.prevRateDate), 'Previous Base Fee': s.prevFee ? $(s.prevFee) : '', 'Previous Allowed Hrs': s.prevFee ? s.allowedHours.toFixed(2) : '', 'Previous Frequency': s.prevFee ? s.frequency : '',
      'Complete Jobs': s.complete, 'Closed Jobs': s.closed, 'Pending Jobs': 12, 'Cancelled Jobs': s.cancelled || 0, 'Moved Jobs': 0, 'Lock Out Jobs': 0, 'Skipped Jobs': s.skipped || 0, 'Bumped Jobs': 0,
      'Total Jobs': s.complete + (s.skipped || 0) + (s.cancelled || 0), 'Redo Jobs': 0, Revenue: $(s.revenue), 'Total Labor Hrs': s.laborHours.toFixed(2), 'Avg Labor Hrs/Job': avg.toFixed(2),
      'Min Labor Hrs': (avg * 0.9).toFixed(2), 'Max Labor Hrs': (avg * 1.1).toFixed(2), 'Labor Hrs Variance': (avg * 0.2).toFixed(2), 'Rev/Labor Hr': $(s.laborHours ? s.revenue / s.laborHours : 0),
      'Quote Labor Hrs': '0.00', 'Wet Rooms': 0, 'Dry Rooms': 0, 'Other Rooms': 0, 'Total Rooms': 0, 'Home Sq Feet': s.sqft || '', 'Booked By': s.bookedBy || '',
    };
    return tr(SET_COLUMNS.map((c) => td(v[c])));
  };
  return page(`<form action="/Report/GrossProfitByServiceSet" method="post"></form><table><thead>${tr(SET_COLUMNS.map((c) => th(c)))}</thead><tbody>${sets.map(row).join('')}</tbody></table>`);
}

// Sales KPI JSON.
export function salesJson({ company, items = [], people = [], goal = 0 }) {
  return {
    ServiceCompanyGroupId: 1,
    StartDate: '/Date(1793000000000)/',
    EndDate: '/Date(1795000000000)/',
    ServiceCompanies: [{ Id: 'x', ServiceCompanyId: 252, ServiceCompanyName: BRANCH, RecurringSalesGoal: goal, RecurringSalesRevenueGoal: 0 }],
    Employees: people.map((p, i) => ({ Id: String(i), ServiceCompanyId: 252, EmployeeInformationId: i, FirstName: p.name.split(' ')[0], LastName: p.name.split(' ')[1], FullName: p.name, Leads: p.leads, Quotes: p.quotes, Sales: p.sales, Revenue: p.revenue, SalesRecurring: p.salesRecurring, SalesOneTime: p.sales - p.salesRecurring, SalesTotal: p.sales, LossRecurring: p.lossRecurring || 0, LossOneTime: 0, LossTotal: p.lossRecurring || 0, WeeklyRevenue: p.weekly, WeeklyRevenueVal: p.weekly, LossRecurringRevenue: -(p.lossWeekly || 0), LossOneTimeRevenue: 0, QuoteTolead: 0, SalesToQuote: 0, IsVisible: true })),
    ServiceSetTypeGroups: [{ ServiceCompanyId: 252, ServiceSetTypeGroupId: 677, ServiceSetTypeGroupName: 'House Cleaning' }],
    SalesKpiItems: items.map((x, i) => ({ ServiceSetDifferencesId: i + 1, ServiceCompanyId: 252, CustomerQuoteId: x.status === 'Booked' || x.status === 'Lost' ? null : 5000 + i, CustomerFirstName: x.customer.split(' ')[0], CustomerLastName: x.customer.split(' ')[1] || '', QuoteStatusId: x.status === 'Needs Contacted' ? 1 : x.status === 'Quoted' ? 5 : 9, QuoteStatusName: x.status, DateCreated: `/Date(${Date.parse(`${x.date}T15:00:00Z`)})/`, LocalDate: x.date, CreatedByFirstName: 'Office', CreatedByLastName: 'Person', CreatedByFullName: x.createdBy || 'Office Person', SoldByFullName: x.status === 'Booked' ? x.createdBy || 'Office Person' : '', CustomerSourceId: 1, CustomerSourceName: `${x.source} `, BillRate: x.billRate || 0, WeeklyRevenue: x.weekly || 0, HomeServiceInformationId: 1, UtmSource: null, UtmMedium: null, UtmCampaign: null })),
    CompanyMetrics: [{ ServiceCompanyId: 252, ServiceCompanyName: BRANCH, ...company }],
    CanEditBookedBy: false,
    ShowUtm: false,
  };
}

// Cancelled Service. list: [{ customer, source, clientSince, cancelledOn, teams, frequency, billRate, reason, avgScorecard, lastScore, within60, notes }]
const MC_BUCKETS = [['< 3 Months', 3], ['3-6 Months', 6], ['6-12 Months', 12], ['1-2 Years', 24], ['2-5 Years', 60], ['5+ Years', Infinity]];
const bucketOf = (x) => {
  if (!x.clientSince) return '< 3 Months';
  const months = (Date.parse(`${x.cancelledOn}T00:00:00Z`) - Date.parse(`${x.clientSince}T00:00:00Z`)) / 864e5 / 30.44;
  return MC_BUCKETS.find(([, m]) => months < m)[0];
};
export function cancellationsPage(list) {
  const reasons = [...new Set(list.map((x) => x.reason))].sort();
  const teams = [...new Set(list.map((x) => x.teams))].sort();
  const n = (r, b) => list.filter((x) => (r == null || x.reason === r) && (b == null || bucketOf(x) === b)).length;
  const summary = `<table id="tblTicketSummary"><thead>${tr(['Reason', ...MC_BUCKETS.map(([b]) => b), 'Total', 'Percent'].map((h) => th(h)))}</thead>
    <tbody>${reasons.map((r) => tr([td(r), ...MC_BUCKETS.map(([b]) => td(n(r, b))), td(n(r)), td(pctOf(n(r), list.length))])).join('')}</tbody>
    <tfoot>${tr([td(''), ...MC_BUCKETS.map(([b]) => td(n(null, b))), td(list.length), td('')])}</tfoot></table>`;
  const byTeam = `<table id="tblTeamSummary"><thead>${tr([th('Team'), th('Total'), th('Percent')])}</thead><tbody>${teams.map((t) => tr([td(t), td(list.filter((x) => x.teams === t).length), td('')])).join('')}</tbody><tfoot>${tr([td(''), td(list.length), td('')])}</tfoot></table>`;
  const cols = ['Customer', 'Lead Source', 'Scope Group', 'Client Since', 'Date of Cancellation', 'Default Team(s)', 'Frequency', 'Bill Rate', 'Reason', 'Avg. Scorecard', 'Last Scorecard', 'Cancelled within 60', 'Notes'];
  const rows = list.map((x) => tr([td(x.customer), td(x.source), td('House Cleaning'), td(us(x.clientSince)), td(us(x.cancelledOn)), td(x.teams), td(x.frequency), td($(x.billRate)), td(x.reason), td(x.avgScorecard != null ? `${x.avgScorecard}%` : ''), td(x.lastScore != null ? `${x.lastScore} - Score` : ''), x.within60 ? '<td><i class="fa fa-check"></i></td>' : td(''), td(x.notes || '')]));
  return page(`<form action="/Report/CancelledService" method="post"></form>${summary}${byTeam}<table id="tblServiceSets"><thead>${tr(cols.map((c) => th(c)))}</thead><tbody>${rows.join('')}</tbody><tfoot>${tr([td(''), td(''), td(''), td(''), td(''), td(''), td(''), td('$212.17'), td(''), td('91%'), td('3.63'), td(list.filter((x) => x.within60).length), td('')])}</tfoot></table>`);
}

// Customer Stats. customers: [{ firstName, lastName, source, allTime, last12, startDate, lastCleaning, nextCleaning }]
export function customerStatsPage(customers) {
  return page(`<a href="/Report/CustomerStats?HideInactive=True">Hide inactive</a><table id="stats"><thead>${tr(['Last Name', 'First Name', 'Customer Source', 'All Time Revenue', 'Revenue Last 12', 'Start Date', 'Last Cleaning', 'Next Cleaning'].map((h) => th(h)))}</thead>
    <tbody>${customers.map((c) => tr([td(c.lastName), td(c.firstName), td(c.source || ''), td($(c.allTime)), td(c.last12 ? $(c.last12) : ''), td(us(c.startDate)), td(us(c.lastCleaning)), td(us(c.nextCleaning))])).join('')}</tbody></table>`);
}

// Consistency. rows: [{ customer, frequency, teams, jobs, byTeam, atTime, uniqueTechs, onTime }]
export function consistencyPage(rows) {
  const cols = ['Customer', 'Home', 'Address', 'Scope', 'Service Set', 'Frequency', 'Default Team(s)', 'Default Start Time', 'Jobs Completed', 'Jobs Completed by Default Team(s)', 'Jobs Completed by Default Team(s) %', 'Scheduled at Default Start Time', 'Scheduled at Default Start Time %', 'Unique Technicians', 'Unique Technicians %', 'Arrived During Arrival Time', 'Arrived During Arrival Time %'];
  return page(`<h3>Consistency</h3><table id="consistency-table"><thead>${tr(cols.map((c) => th(c)))}</thead>
    <tbody>${rows.map((r) => tr([td(r.customer), td('Main Home'), td('1 Test St'), td('House Cleaning - Residential Cleaning'), td('Residential Cleaning'), td(r.frequency), td(r.teams), td('9:00 AM'), td(r.jobs), td(r.byTeam), td(pctOf(r.byTeam, r.jobs)), td(r.atTime), td(pctOf(r.atTime, r.jobs)), td(r.uniqueTechs), td('5%'), td(r.onTime), td(pctOf(r.onTime, r.jobs))])).join('')}</tbody>
    <tfoot>${tr([td(''), td(''), td(''), td(''), td(''), td(''), td(''), td(''), td('5.21'), td('4.32'), td('82%'), td('4.1'), td('79%'), td('6.79'), td('5%'), td('1.46'), td('31%')])}</tfoot></table>`);
}

// Employee Stats (with people who left and productivity).
export function cleanerStatsPage(cleaners) {
  const g1 = [th('Employee', ' colspan="7"'), th('Days', ' colspan="5"'), th('Score', ' rowspan="2"'), th('Jobs', ' rowspan="2"'), th('PTO Hours', ' colspan="2"'), th('Sick Hours', ' colspan="2"'), th('Future Requests', ' colspan="2"'), th('Scorecards', ' colspan="8"'), th('Hours, Revenue and Efficiency', ' colspan="6"'), th('Productivity', ' colspan="2"')];
  const g2 = ['Last name', 'First name', 'Birth Date', 'Birth Month', 'Hire Date', 'Hire Month', 'Termination Date', 'Worked', 'Excused', 'Unexcused', 'Late', 'Off', 'Used', 'Available', 'Used', 'Available', 'Approved', 'All', 'Total', '4', '3', '2', '1', '0', 'Avg.', 'Response Rate', 'Job Hours', 'Clock Hours', 'Revenue', 'Efficiency', 'NPT Factor', 'Rev./Clock Hr.', 'Residential Cleaning', 'Single'].map((h) => th(h));
  const row = (c) => {
    const n = c.s4 + c.s3 + c.s2 + c.s1 + c.s0;
    const avg = n ? (4 * c.s4 + 3 * c.s3 + 2 * c.s2 + c.s1) / n / 4 : 0;
    return tr([td(c.lastName), td(c.firstName), td('1/1/1990'), td(1), td(us(c.hireDate)), td(Number(c.hireDate.slice(5, 7))), td(us(c.terminationDate)), td(c.worked), td(0), td(c.unexcused || 0), td(c.late), td(c.off), td(c.worked ? '90%' : ''), td(c.jobs), td(0), td(0), td(0), td(0), td(0), td(0), td(n), td(c.s4), td(c.s3), td(c.s2), td(c.s1), td(c.s0), td(`${(avg * 100).toFixed(2)}%`), td('30.00%'), td(c.jobHours.toFixed(2)), td(c.clockHours.toFixed(2)), td($(c.revenue)), td(c.clockHours ? `${((c.jobHours / c.clockHours) * 107).toFixed(2)}%` : '0.00%'), td('81.00%'), td($(c.clockHours ? c.revenue / c.clockHours : 0)), td('99.00%'), td('98.00%')]);
  };
  return page(`<form action="/Report/EmployeeStats" method="post"></form><table id="statDetails"><thead>${tr(g1)}${tr(g2)}</thead><tbody>${cleaners.map(row).join('')}</tbody>
    <tfoot>${tr([td('Total', ), td(''), td(''), td(''), td(''), td(''), td(''), ...Array(29).fill(td('1'))])}</tfoot></table>`);
}

// Employee Turnover: hires by month and how many quit within 30 / 90 days.
export function turnoverCohortsPage(months) {
  const sub = [th('Quit', ' colspan="3"'), th('Still'), th('Total'), th('% Quit', ' colspan="3"')];
  const leaf = ['30 Days', '90 Days', 'Total', 'Here', 'Hired', '30 Days', '90 Days', 'Total'].map((h) => th(h));
  const vals = (m) => [td(m.quit30), td(m.quit90), td(m.quitTotal), td(m.stillHere), td(m.hired), td(pctOf(m.quit30, m.hired)), td(pctOf(m.quit90, m.hired)), td(pctOf(m.quitTotal, m.hired))];
  const total = months.reduce((s, m) => ({ quit30: s.quit30 + m.quit30, quit90: s.quit90 + m.quit90, quitTotal: s.quitTotal + m.quitTotal, stillHere: s.stillHere + m.stillHere, hired: s.hired + m.hired }), { quit30: 0, quit90: 0, quitTotal: 0, stillHere: 0, hired: 0 });
  return page(`<table><thead>${tr([th('', ' rowspan="3"'), th(BRANCH, ' colspan="8"'), th('Total', ' colspan="8"')])}${tr([...sub, ...sub])}${tr([...leaf, ...leaf])}</thead>
    <tbody>${months.map((m) => tr([td(m.month), ...vals(m), ...vals(m)])).join('')}${tr([td('Total'), ...vals(total), ...vals(total)])}</tbody></table>`);
}

// Employee Turnover Annual: weekly headcount and rolling turnover.
export function turnoverWeeksPage(weeks) {
  return page(`<form action="/Report/EmployeeTurnoverAnnual" method="post"></form><table><thead>${tr([th('Start Date', ' rowspan="2"'), th('Year-Week', ' rowspan="2"'), th('Cleaning Professionals', ' colspan="4"'), th('Annual % Turnover', ' colspan="2"')])}${tr(['Start', 'Hired', 'Term', 'End', '3 MMA', '12 MMA'].map((h) => th(h)))}</thead>
    <tbody>${weeks.map((w) => tr([td(us(w.weekStart)), td(w.yearWeek), td(w.start), td(w.hired), td(w.terminated), td(w.end), td(`${w.mma3}%`), td(`${w.mma12}%`)])).join('')}</tbody></table>`);
}

// First Time In Jobs.
export function firstCleansPage(visits) {
  return page(`<table><thead>${tr(['First name', 'Last name', 'Home Name', 'Address', 'Service Set', 'Job Date', 'Frequency', 'Allowed Hours', 'Bill Rate'].map((h) => th(h)))}</thead>
    <tbody>${visits.map((v) => tr([td(v.customer.split(' ')[0]), td(v.customer.split(' ')[1] || ''), td('Main Home'), td('1 Test St'), td(v.frequency === 'Single' ? 'Single' : 'Residential Cleaning'), td(us(v.jobDate)), td(v.frequency), td(v.allowedHours.toFixed(2)), td($(v.billRate))])).join('')}</tbody></table>`);
}

// Scorecard Results (the columns scorecards.js reads).
const RESPONSES = { 4: "4 - We're Thrilled - Great Work", 3: "3 - We're Happy - Good Work", 2: '2 - We Have a Few Concerns', 1: "1 - We've Got Major Concerns", 0: '0 - Considering Another Company' };
export function scorecardsPage(rows) {
  return page(`<table id="scorecards"><thead>${tr(['Customer', 'Home Name', 'Job Date', 'Sent To', 'Techs', 'Response Date', 'Last Sent', 'Response', 'Response', 'Trend', 'Comments', 'Actions'].map((h) => th(h)))}</thead>
    <tbody>${rows.map((r) => tr([td(r.customer), td('Main Home'), td(us(r.jobDate)), td('ada@example.com'), td(r.techs), td(r.score != null ? us(r.jobDate) : ''), td(us(r.jobDate)), td(r.score != null ? RESPONSES[r.score] : ''), td(''), td(''), td(r.comment || ''), td('Resend')])).join('')}</tbody></table>`);
}
