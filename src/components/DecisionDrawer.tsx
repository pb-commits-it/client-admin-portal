import {
  formatCentsUsd,
  safeRelativeHref,
  shortDigest,
} from '../domain/format.ts';
import { evaluateProposalPolicyChecks } from '../domain/readiness.ts';
import type {
  AccountRow,
  GateAction,
  OrderLineRow,
} from '../domain/types.ts';

export function DecisionDrawer(props: {
  generation: number;
  selectedAction: GateAction;
  allActions: GateAction[];
  accounts: AccountRow[];
  orderLines: OrderLineRow[];
  mutationsEnabled: boolean;
  mutationDisabledReason: string | null;
  decisionError: string | null;
  busy?: boolean;
  onApprove?: (action: GateAction) => void;
  onReject?: (action: GateAction) => void;
}) {
  const act = props.selectedAction;
  const acct = props.accounts.find((a) => a.account_id === act.account_id);
  const line = props.orderLines.find((l) => l.line_id === act.line_id);
  const reservedCents = props.allActions
    .filter((a) => a.line_id === act.line_id && a.state === 'Approved')
    .reduce((sum, a) => sum + a.amount_cents, 0);
  const checks = evaluateProposalPolicyChecks(act, line, reservedCents, 50_000);
  const a43 = props.allActions.find((a) => a.action_id === 'A-1043');
  const isA42 = act.action_id === 'A-1042';
  const canDecide =
    props.mutationsEnabled && act.state === 'Waiting' && !props.busy;

  const remainingCents = line
    ? Math.max(0, line.invoiced_cents - line.credited_cents - reservedCents)
    : 0;

  return (
    <aside className="drawer" aria-labelledby="dr-h">
      <div className="drawer-head">
        <div className="m-card-top">
          <span className="eyebrow">Selected proposal ({act.state})</span>
          <span className="chip chip-hold">
            {act.needs_person ? 'Needs person · >= $500.00' : 'Under $500.00'}
          </span>
        </div>
        <h2 id="dr-h" className="h-2">
          <span data-fact={isA42 ? 'gate.a42.id' : undefined}>{act.action_id}</span> ·{' '}
          <span className="money" data-fact={isA42 ? 'gate.a42.amount' : undefined}>
            {formatCentsUsd(act.amount_cents)}
          </span>{' '}
          {act.operation}
        </h2>
        <p className="note">
          Ticket <strong className="mono">{act.ticket_id}</strong> (
          <code className="mono">{act.run_id}</code>) ·{' '}
          <code className="mono">client_request_id: {act.client_request_id}</code>
        </p>
      </div>

      <div>
        <h3 className="h-3">Order line &amp; refundable capacity</h3>
        <p className="note mt-4">
          Seed line metadata (<code className="mono">client-a-support-desk</code> v1) with
          live ledger credit &amp; reservation deduction.
        </p>
        <dl className="kv-list mt-8">
          <div>
            <dt>Account</dt>
            <dd>
              <span className="mono">{act.account_id}</span> ·{' '}
              {acct?.name ?? 'Synthetic account'}
            </dd>
          </div>
          <div>
            <dt>Order line</dt>
            <dd>
              <span className="mono">{act.line_id}</span> ·{' '}
              <span className="mono">{line?.sku ?? 'SKU'}</span>
            </dd>
          </div>
          <div>
            <dt>Part</dt>
            <dd>{line?.description ?? 'Synthetic line'}</dd>
          </div>
          <div>
            <dt>Invoiced</dt>
            <dd>
              <span className="money">
                {formatCentsUsd(line?.invoiced_cents ?? act.amount_cents)}
              </span>{' '}
              <span className="mono">
                ({(line?.invoiced_cents ?? act.amount_cents).toLocaleString('en-US')}c)
              </span>
            </dd>
          </div>
          <div>
            <dt>Credited / held</dt>
            <dd>
              <span className="money">{formatCentsUsd(line?.credited_cents ?? 0)}</span>{' '}
              credited ·{' '}
              <span className="money">{formatCentsUsd(reservedCents)}</span> reserved
            </dd>
          </div>
          <div>
            <dt>Available</dt>
            <dd>
              <strong className="money">{formatCentsUsd(remainingCents)}</strong>{' '}
              remaining
            </dd>
          </div>
        </dl>
      </div>

      <div>
        <h3 className="h-3">
          Policy check breakdown (
          <code className="mono" data-fact="policy.id">
            support-policy.v1
          </code>
          )
        </h3>
        <ul className="check-list mt-8">
          {checks.map((c) => (
            <li key={c.id}>
              <span className={c.status} aria-hidden="true" />
              <span>
                {c.id === 'ceiling' ? (
                  <>
                    Amount &gt;={' '}
                    <strong data-fact="policy.threshold">$500.00</strong> inclusive
                    ceiling (<code className="mono">50,000c</code>)
                  </>
                ) : (
                  c.label
                )}
              </span>
              <span className="mono">{c.badge}</span>
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="eyebrow">
          Compare-and-set payload digest (<code className="mono">SHA-256</code>)
        </p>
        <p
          className="digest-box mt-6"
          data-fact={isA42 ? 'gate.a42.digest' : undefined}
        >
          {act.payload_digest}
        </p>
        <p className="note mt-6">
          <code className="mono">
            POST /support/durable-approval-gate/api/v1/actions/{act.action_id}/approve
          </code>{' '}
          sends{' '}
          <code className="mono">
            {`{"generation":${props.generation},"payload_digest":"${shortDigest(act.payload_digest, 12)}"}`}
          </code>{' '}
          with <code className="mono">Origin</code> CSRF check.
          {a43 && (
            <>
              {' '}
              Held return item: <strong className="mono">{a43.action_id}</strong> (
              <span className="money" data-fact="gate.a43.amount">
                {formatCentsUsd(a43.amount_cents)}
              </span>
              ).
            </>
          )}
        </p>
      </div>

      {props.decisionError && (
        <p className="decision-error" role="alert">
          {props.decisionError}
        </p>
      )}

      <div className="decision-bar">
        <button
          className="btn btn-green"
          type="button"
          disabled={!canDecide}
          title={props.mutationDisabledReason ?? undefined}
          onClick={() => props.onApprove?.(act)}
          data-action="approve-selected"
        >
          Approve {formatCentsUsd(act.amount_cents)}
        </button>
        <button
          className="btn btn-stop"
          type="button"
          disabled={!canDecide}
          title={props.mutationDisabledReason ?? undefined}
          onClick={() => props.onReject?.(act)}
          data-action="reject-selected"
        >
          Reject {act.action_id}
        </button>
      </div>

      <p className="decision-note">
        <strong>Fail-closed mutation rule:</strong> Buttons enable only inside an open,
        authenticated <code className="mono">#7</code> sandbox generation on a{' '}
        <code className="mono">Waiting</code> proposal; in{' '}
        <a href={safeRelativeHref('traces-config.html#standalone-banner')}>
          standalone sample mode
        </a>{' '}
        or unauthenticated views they stay <code className="mono">disabled</code>.
      </p>

      <div>
        <h3 className="h-3">Immutable receipt &amp; ledger link</h3>
        <dl className="kv-list mt-8">
          <div>
            <dt>Entry #0006</dt>
            <dd>
              <code className="mono">A-1035</code> ·{' '}
              <span className="money">$1,050.00</span> ·{' '}
              <code className="mono">applied</code> (<code className="mono">w-01</code>)
            </dd>
          </div>
          <div>
            <dt>Entry #0007</dt>
            <dd>
              <code className="mono">A-1038</code> ·{' '}
              <span className="money">$640.00</span> ·{' '}
              <code className="mono">applied</code> (<code className="mono">w-01</code>)
            </dd>
          </div>
          <div>
            <dt>Conflict</dt>
            <dd>
              <code className="mono">A-1039</code> ·{' '}
              <code className="mono">rejected_domain_conflict</code> (
              <code className="mono">line_already_returned</code>, no ledger row)
            </dd>
          </div>
        </dl>
        <p className="mt-10">
          <a className="link-arrow" href={safeRelativeHref('traces-config.html')}>
            Inspect A-1039 conflict receipt trace
          </a>
        </p>
      </div>
    </aside>
  );
}
