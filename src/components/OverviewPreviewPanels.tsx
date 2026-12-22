import {
  formatCentsUsd,
  formatEntryNumber,
  safeRelativeHref,
} from '../domain/format.ts';
import type {
  GateAction,
  LedgerEntryRow,
  LedgerTotals,
  OrderLineRow,
} from '../domain/types.ts';

export function OverviewPreviewPanels(props: {
  generation: number;
  actions: GateAction[];
  orderLines: OrderLineRow[];
  ledgerEntries: LedgerEntryRow[];
  totals: LedgerTotals;
}) {
  const lineMap = new Map(props.orderLines.map((l) => [l.line_id, l]));
  const entryMap = new Map(props.ledgerEntries.map((e) => [e.action_id, e]));
  const previewIds = ['A-1042', 'A-1043', 'A-1035', 'A-1038', 'A-1039'];
  const previewRows = previewIds
    .map((id) => props.actions.find((a) => a.action_id === id))
    .filter((a): a is GateAction => Boolean(a));

  const waitingCents = props.actions
    .filter((a) => a.state === 'Waiting')
    .reduce((sum, a) => sum + a.amount_cents, 0);

  return (
    <section
      className="sec-pad split-2"
      aria-label="Pending proposals and dual-adapter boundary"
    >
      <div className="panel panel-shadow">
        <div className="panel-head">
          <div>
            <p className="eyebrow">
              Sandbox generation {props.generation} · example proposals
            </p>
            <h2 className="h-2">
              Pending $500.00+ decisions &amp; latest receipts
            </h2>
          </div>
          <span className="chip chip-hold">
            {props.totals.states.Waiting} waiting · {formatCentsUsd(waitingCents)}
          </span>
        </div>
        <table
          className="data-table desktop-table"
          aria-label="Operator queue preview"
        >
          <thead>
            <tr>
              <th className="col-84">Action</th>
              <th className="col-94">Ticket</th>
              <th>Account &amp; SKU</th>
              <th className="num col-108">Amount</th>
              <th className="col-152">State / Receipt</th>
            </tr>
          </thead>
          <tbody>
            {previewRows.map((a) => {
              const ln = lineMap.get(a.line_id);
              const entry = entryMap.get(a.action_id);
              const trCls =
                a.state === 'Waiting'
                  ? 'row-waiting'
                  : a.state === 'DomainConflict'
                    ? 'row-conflict'
                    : undefined;
              return (
                <tr key={a.action_id} className={trCls}>
                  <td className="mono">
                    <strong>{a.action_id}</strong>
                  </td>
                  <td className="mono">{a.ticket_id}</td>
                  <td>
                    <strong>{a.account_id}</strong> ·{' '}
                    <span className="mono">{ln?.sku ?? a.line_id}</span>{' '}
                    {ln?.description ?? ''}
                  </td>
                  <td className="num">{formatCentsUsd(a.amount_cents)}</td>
                  <td>
                    {a.state === 'Waiting' ? (
                      <span className="chip chip-hold">Waiting · &gt;= $500</span>
                    ) : a.state === 'Applied' ? (
                      <span className="chip chip-green">
                        Applied · {entry ? formatEntryNumber(entry.entry_no) : ''}
                      </span>
                    ) : (
                      <span className="chip chip-stop">{a.state}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <ul className="m-cards" aria-label="Operator queue preview cards">
          {previewRows.slice(0, 4).map((a) => {
            const ln = lineMap.get(a.line_id);
            const entry = entryMap.get(a.action_id);
            const cardCls =
              a.state === 'Waiting'
                ? 'm-card waiting'
                : a.state === 'DomainConflict'
                  ? 'm-card conflict'
                  : 'm-card';
            return (
              <li key={a.action_id} className={cardCls}>
                <div className="m-card-top">
                  <strong className="mono">
                    {a.action_id} · {a.ticket_id}
                  </strong>
                  {a.state === 'Waiting' ? (
                    <span className="chip chip-hold">
                      Waiting · {formatCentsUsd(a.amount_cents)}
                    </span>
                  ) : a.state === 'Applied' ? (
                    <span className="chip chip-green">
                      Applied · {entry ? formatEntryNumber(entry.entry_no) : ''}
                    </span>
                  ) : (
                    <span className="chip chip-stop">{a.state}</span>
                  )}
                </div>
                <p>
                  <strong>{a.account_id}</strong> ·{' '}
                  <span className="mono">{ln?.sku ?? a.line_id}</span>{' '}
                  {ln?.description ?? ''} ({a.operation})
                </p>
              </li>
            );
          })}
        </ul>
        <div className="panel-foot">
          <span>
            {props.actions.length} total actions in gen {props.generation} · ledger
            sum{' '}
            <strong className="money">
              {formatCentsUsd(props.totals.ledger_total_cents)}
            </strong>
          </span>
          <a className="link-arrow" href={safeRelativeHref('queue.html')}>
            Inspect payload digests &amp; approve
          </a>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Standalone &amp; connected contract</p>
            <h2 className="h-2">Per-panel fail-closed adapters</h2>
          </div>
          <span className="chip">Zero own backend</span>
        </div>
        <p className="note">
          Project 12 ships as static assets only. Each data panel binds its
          upstream independently and degrades without blank screens or fake
          mutations:
        </p>
        <dl className="kv-list mt-12">
          <div>
            <dt>Connected (#7)</dt>
            <dd>
              <code className="mono">LiveFieldAdapter</code> folds{' '}
              <code className="mono">GET api/v1/events</code> (
              <code className="mono">&lt;gen&gt;:&lt;seq&gt;</code>) and sends{' '}
              <code className="mono">generation + payload_digest</code> with
              same-origin <code className="mono">field_visitor</code> cookie and
              exact <code className="mono">Origin</code> header.
            </dd>
          </div>
          <div>
            <dt>Connected (#10)</dt>
            <dd>
              Fetches content-addressed{' '}
              <code className="mono">bundles/&lt;sha256&gt;/</code> and checks every
              file via <code className="mono">crypto.subtle.digest(&apos;SHA-256&apos;)</code>{' '}
              before parsing.
            </dd>
          </div>
          <div>
            <dt>Standalone clone</dt>
            <dd>
              <code className="mono">SampleStandaloneAdapter</code> serves local
              synthetic fixtures, shows the standalone banner, and keeps{' '}
              <code className="mono">Approve</code>,{' '}
              <code className="mono">Reject</code>, and{' '}
              <code className="mono">Reset</code> strictly{' '}
              <code className="mono">disabled</code>.
            </dd>
          </div>
          <div>
            <dt>Initial GET</dt>
            <dd>
              Creates zero cookies, SQLite files, or workers until the visitor
              clicks <em>Connect live sandbox</em> (
              <code className="mono">POST /session/</code>).
            </dd>
          </div>
        </dl>
        <div className="panel-foot">
          <span>Standalone banner &amp; policy inspector on screen 4</span>
          <a
            className="link-arrow"
            href={safeRelativeHref('traces-config.html#standalone-banner')}
          >
            View standalone state
          </a>
        </div>
      </div>
    </section>
  );
}
