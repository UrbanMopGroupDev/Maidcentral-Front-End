// How it's worked out: where each number comes from in MaidCentral, and when each report was read.
import { Card } from '../ui.jsx';
import { fmtDate } from './ui.jsx';

const SOURCES = [
  ['Revenue, cleans, booked, skipped, cancelled, lock-outs', 'Job Count Status by Date', 'Each day\'s visits by status, with their price. Revenue is Closed/Completed. "Booked" is every visit on the books except the old copies of moved and bumped visits (they count once, on their new date). A month is read once and kept; past months for 6 hours, the current one for 10 minutes.'],
  ['Paid hours, hours on jobs, lates, days off, scorecards per cleaner', 'Employee Stats', 'Including people who have left in the period. Paid hours are clocked hours. Revenue per paid hour on the Overview and Money tabs is the Job Count revenue ÷ these hours. MaidCentral\'s own per-cleaner revenue and efficiency are shown as they are on the Cleaners tab.'],
  ['Pricing', 'Gross Profit by Service Set', 'Every service set with cleans in the period: price, allowed hours, frequency, rate history, cleans by status, revenue and labour hours (MaidCentral\'s "Closed" cleans are completed ones already closed out, so they aren\'t counted twice). A clean\'s usual hours are its labour hours ÷ completed cleans in the period. Your usual rate is revenue ÷ labour hours across all of them; "at your usual rate" is a clean\'s usual hours × that rate, rounded up to $5. No costs are assumed and no margins are worked out.'],
  ['Monthly churn', 'Gross Profit by Service Set (the recurring counts)', 'Recurring customers who left during the month ÷ recurring customers at its start (the month end before). A customer is only lost after 90 days without a clean: a skip, a pause or a long gap between cleans (counted again within 90 days, or with their next clean booked within 90 days of their last) keeps them a customer throughout. A loss with a recurring cancellation recorded around then counts in the month of the cancellation. "Not back" leaves out customers who left and were counted again later (a break, not a loss). The current month so far isn\'t included in averages.'],
  ['Leads, quotes, sales and recurring lost', 'Sales KPI', 'MaidCentral\'s own counts and its weekly value for recurring customers (a price spread over the weeks between cleans). Lead sources come from each lead, quote and sale.'],
  ['Recurring revenue gained and lost by week', 'Revenue by Week', 'This year\'s weeks, as MaidCentral shows them.'],
  ['Next 7 days, last 7 days', 'Revenue Future and Revenue Past', 'The Kiosk figures: booked revenue per day now and as it stood 7 days earlier.'],
  ['Booked for the next 30 days', 'Revenue Production Planning', 'Per day: the cleans and revenue booked and their allowed hours.'],
  ['Cancellations and reasons', 'Cancelled Service', 'Every service set cancelled, with its reason, client-since date, price, frequency and team. Reasons by how long the customer had been with you, cancellations by team and the 60-day count are MaidCentral\'s own tables for the period. Value lost a month = price × cleans a month (weekly 4.3, every 2 weeks 2.2, every 4 weeks 1.1).'],
  ['Unique recurring customers over time (Recurring customers tab)', 'Gross Profit by Service Set', 'At each month end (or week end, Saturday): each customer with a recurring service that had a visit (done, skipped or booked) in the 5 weeks before it, counted once by name however many services or homes they have. Joined = counted at this month end but not the one before; left = the other way round; changes = the difference in weekly value (price ÷ weeks between cleans) for customers counted at both. A customer who changes frequency or price stays one customer here, although MaidCentral records a cancelled service set and a new one. A customer is only lost after 90 days without a clean: a skip, a pause or a long gap between cleans (counted again within 90 days, or with their next clean booked within 90 days of their last) keeps them a customer throughout. A loss with a recurring cancellation recorded around then counts in the month of the cancellation. The next clean booked comes from Customer Stats.'],
  ['Why customers leave (Recurring customers tab)', 'Gross Profit by Service Set, Cancelled Service, Sales KPI and Job Count Status by Date', 'Left = no longer counted at the month end (as above). "Left, cancelled" = a recurring cancellation recorded for that customer from 6 weeks before the month to a week after it; the others\' visits stopped without one. "Still a customer" = a cancellation whose customer was counted again at a month end 5 weeks or more after it (a change, another service or a pause recorded as a cancellation). Note themes come from the words in each cancellation\'s note. "Losses by who signed the customer up" is Sales KPI\'s "created by" on each recurring loss: the person who created that customer\'s quote, not who recorded the cancellation (MaidCentral doesn\'t show that).'],
  ['Customers booked, revenue per customer, top customers, at risk', 'Customer Stats', 'Every customer with all-time and last-12-months revenue, start date, last and next clean. At risk: recurring customers cleaned in the last 60 days (Gross Profit by Service Set) who haven\'t cancelled but have no next clean booked, or a next clean much later than their usual gap.'],
  ['New customers and whether they stay', 'First Time In Jobs', 'Each new customer\'s first clean. Still booked = they have a next clean in Customer Stats today.'],
  ['Headcount and turnover', 'Employee Turnover Annual and Employee Turnover', 'Weekly headcount, hires and terminations with MaidCentral\'s rolling turnover; and hires by month with how many quit within 30 and 90 days.'],
  ['Consistency', 'Consistency', 'For each customer: cleans by their default team, at their default start time, arrivals in the arrival window and how many different cleaners came.'],
  ['Scorecards', 'Scorecard Results', 'Scores 0–4 for cleans in the period. Concerns are 0–2. Compared with the same number of days just before.'],
  ['Quality over time', 'Employee Stats, Consistency and Job Count Status by Date', 'Each month: the scorecard average, the share of scorecards with concerns (0–2) and days late ÷ days worked (Employee Stats); usual team, usual time, arrivals in the window and cleaners per customer (Consistency, read for that month alone); skipped visits ÷ booked, lock-outs and cancelled visits (Job Count). The month so far shows but isn\'t used in the comparisons.'],
];

export default function Explain({ data }) {
  return (
    <>
      <Card title="Where each number comes from">
        <dl className="kpi-explain">
          {SOURCES.map(([what, report, how]) => (
            <div key={what} className="rp-explain-row">
              <dt>{what}</dt>
              <dd><b>MaidCentral: {report}.</b> {how}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Card title="The comparisons">
        <p className="small">A period that starts on the 1st compares with the same days of the month before (a whole month with the whole month before). Any other period compares with the same number of days just before it. Periods stop at yesterday, so a month so far compares fairly; on a month's first day it shows today so far.</p>
      </Card>
      {data?.checked?.length > 0 && (
        <Card title="Reports read" className="flush">
          <div className="tablewrap">
            <table className="data">
              <thead><tr><th>MaidCentral report</th><th>Last read</th><th>Took</th><th>Columns not found</th></tr></thead>
              <tbody>
                {data.checked.map((c) => (
                  <tr key={c.name}>
                    <td>{c.name}</td>
                    <td>{fmtDate(c.at.slice(0, 10))} {new Date(c.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</td>
                    <td>{(c.ms / 1000).toFixed(1)} s</td>
                    <td className={c.missing.length ? 'warn-text' : 'muted'}>{c.missing.length ? c.missing.join(', ') : 'none'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
