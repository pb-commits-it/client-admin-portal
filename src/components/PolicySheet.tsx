import { PINNED_POLICY_SHA256, verifyCrossServicePolicy } from '../domain/readiness.ts';
import type { GateConfigView, PolicySpec } from '../domain/types.ts';

const DISPLAY_TUNABLES = [
  'session_lifetime',
  'visitor_lifetime',
  'lease_seconds',
  'sse_poll',
  'body_limit',
  'actions_per_generation',
] as const;

export function PolicySheet(props: {
  policySha256: string;
  policyDoc: PolicySpec;
  gateConfig: GateConfigView;
  replayPolicySha256?: string;
}) {
  const check = verifyCrossServicePolicy({
    pinnedSha256: PINNED_POLICY_SHA256,
    samplePolicySha256: props.policySha256,
    replayPolicySha256: props.replayPolicySha256,
    policyDoc: props.policyDoc,
    gateConfig: props.gateConfig,
  });

  const rows: Array<{
    name: string;
    val: string;
    desc: string;
    tbm: boolean;
  }> = [
    {
      name: 'threshold_cents',
      val: '50,000 cents ($500.00)',
      desc: 'Inclusive human-approval ceiling in support-policy.v1',
      tbm: false,
    },
    ...DISPLAY_TUNABLES.map((tName) => {
      const found = props.gateConfig.tunables.find((t) => t.name === tName);
      return {
        name: tName,
        val: found
          ? `${found.value.toLocaleString('en-US')} ${found.unit}`
          : 'to be measured',
        desc: found?.guards_against ?? 'Operational guardrail (#7 config)',
        tbm: found ? found.to_be_measured : true,
      };
    }),
  ];

  return (
    <section
      className="sec-pad-top-tight split-2"
      aria-label="Policy v1 and operational configuration"
    >
      <div className="panel panel-shadow">
        <div className="panel-head">
          <div>
            <p className="eyebrow">Pinned policy specification · read-only v1</p>
            <h2 className="h-2">
              <code className="mono" data-fact="policy.id">
                {props.policyDoc.policy_id}
              </code>
            </h2>
          </div>
          <span className={check.matched ? 'chip chip-green' : 'chip chip-stop'}>
            {check.matched ? 'SHA-256 matched' : 'Policy mismatch'}
          </span>
        </div>
        <dl className="kv-list">
          <div>
            <dt>Policy ID</dt>
            <dd className="mono">
              {props.policyDoc.policy_id} (version {props.policyDoc.version})
            </dd>
          </div>
          <div>
            <dt>Approval rule</dt>
            <dd>
              <code className="mono">amount_cents &gt;= 50000</code> waits for a
              person (
              <strong data-fact="policy.threshold">
                {props.policyDoc.threshold_display}
              </strong>{' '}
              inclusive)
            </dd>
          </div>
          <div>
            <dt>Return window</dt>
            <dd>
              <span data-fact="policy.return_days">
                {props.policyDoc.return_window_days}
              </span>{' '}
              days from delivery
            </dd>
          </div>
          <div>
            <dt>Operations</dt>
            <dd className="mono">
              {props.policyDoc.operations.join(', ')} (ledger: credit, return_credit)
            </dd>
          </div>
          <div>
            <dt>Currency</dt>
            <dd className="mono">
              {props.policyDoc.currency} (integer minor units)
            </dd>
          </div>
          <div>
            <dt>Mutability</dt>
            <dd>
              <code className="mono">read_only: true</code> — committed proposals
              never change policy mid-generation
            </dd>
          </div>
        </dl>
        <p className="eyebrow mt-14">
          Canonical file SHA-256 (verified across #7 and #10)
        </p>
        <p className="digest-box mt-6" data-fact="policy.sha256">
          {props.policySha256}
        </p>
      </div>

      <div className="panel">
        <div className="panel-head">
          <div>
            <p className="eyebrow">
              Sandbox &amp; portal guardrails (#7 GET /api/v1/config)
            </p>
            <h2 className="h-2">Operational tunables</h2>
          </div>
          <span className="chip">Conservative defaults</span>
        </div>
        <table
          className="data-table desktop-table"
          aria-label="Operational tunables"
        >
          <thead>
            <tr>
              <th className="col-154">Parameter</th>
              <th className="col-124">Default</th>
              <th>Failure guarded against</th>
              <th className="col-146">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.name}>
                <td className="mono">
                  <strong>{r.name}</strong>
                </td>
                <td className="mono">{r.val}</td>
                <td>{r.desc}</td>
                <td>
                  {r.tbm ? (
                    <span className="tbm">to be measured</span>
                  ) : (
                    <span className="chip chip-green">Fixed design v1</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <ul className="m-cards" aria-label="Operational tunable cards">
          {rows.map((r) => (
            <li key={r.name} className="m-card">
              <div className="m-card-top">
                <strong className="mono">{r.name}</strong>
                {r.tbm ? (
                  <span className="tbm">to be measured</span>
                ) : (
                  <span className="chip chip-green">Fixed v1</span>
                )}
              </div>
              <p className="mono">{r.val}</p>
              <p className="note">{r.desc}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
