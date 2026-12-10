// How churn is calculated: the agreed definition, shown on the Recurring customers tab (both
// views) so everyone reads the numbers the same way. Same text as the shared definition doc.
import { useState } from 'react';
import { Card } from '../ui.jsx';

const CASES = [
  ['Skips one or two cleans, then continues', 'No', 'Cleaned again within 90 days'],
  ['Skipping now, next clean booked within 90 days of the last', 'No', 'Next clean is booked'],
  ['Every 6 or 8 weeks, or monthly while away for the winter', 'No', 'Gaps are under 90 days'],
  ['Changes frequency, price or home (MaidCentral records a cancellation)', 'No', 'Still on the books under the new service'],
  ['Away more than 90 days with nothing booked', 'Yes', 'If they come back, they count as a returning customer'],
  ['Cancels all recurring service', 'Yes', 'Lost in the month of the cancellation'],
  ['Visits stop with no cancellation recorded and nothing booked', 'Yes', 'Lost in the month they drop off the books'],
];

export default function ChurnDefinition() {
  const [open, setOpen] = useState(false);
  return (
    <Card title="How churn is calculated" actions={<button className="btn ghost sm" onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Full definition'}</button>}>
      <p>
        <b>Monthly churn = recurring customers lost in the month ÷ recurring customers at its start</b> (the count at the end of the month before).
        A customer is only lost after 90 days without a clean, so skips and pauses are not churn.
      </p>
      {open && (
        <>
          <h3 className="sub">Who counts as a recurring customer</h3>
          <p>
            A customer with a recurring service (every week, 2, 3, 4, 6 or 8 weeks, or monthly) who is on the books, counted once by name however many
            services or homes they have. On the books at a month end means a visit (done, skipped or booked) in the 5 weeks before it, or less than 90 days
            between cleans: cleaned again within 90 days, or the next clean already booked within 90 days of the last. A change of frequency, price or home
            stays one customer, although MaidCentral records a cancelled service and a new one.
          </p>
          <h3 className="sub">When a customer counts as lost</h3>
          <div className="tablewrap">
            <table className="data">
              <thead><tr><th>Situation</th><th>Lost?</th><th>Why</th></tr></thead>
              <tbody>{CASES.map(([s, lost, why]) => <tr key={s}><td>{s}</td><td>{lost}</td><td>{why}</td></tr>)}</tbody>
            </table>
          </div>
          <h3 className="sub">Which month a loss counts in</h3>
          <p>
            Each customer is lost once, on one date. With a cancellation recorded in MaidCentral: the month of the cancellation date (a customer who cancels
            on October 20 is October churn, even if their last clean was early October). With none: the month they drop off the books. Back within 90 days:
            never counted as lost, and a loss already shown is reversed, so the last month or two can still drop slightly. Back after more than 90 days: the
            loss stays and they count as a returning customer. The month so far isn't used in averages.
          </p>
          <h3 className="sub">Where the numbers come from</h3>
          <p>
            MaidCentral's Gross Profit by Service Set (recurring visits in the 5 weeks before each month end), Customer Stats (each customer's last and next
            clean) and Cancelled Service (cancellation dates). Recurring lost on the Sales tab, recurring services lost on the Money tab and cancellations on
            the Customers tab are not churn: they count every recorded cancellation, including frequency and price changes, so they run higher.
          </p>
          <h3 className="sub">Keeping it accurate</h3>
          <p>
            Record every cancellation in MaidCentral with the date the customer cancelled and a real reason. Keep a skipping customer's next clean booked.
            Edit a service to change its frequency or price rather than cancelling it. After each month end, check the month's Left list: anyone on it who is
            still a customer usually has nothing booked in MaidCentral.
          </p>
        </>
      )}
    </Card>
  );
}
