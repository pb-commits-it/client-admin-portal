import { shortDigest } from '../domain/format.ts';
import type {
  FeaturedTrace,
  GateAction,
  GateEvent,
  OrderLineRow,
} from '../domain/types.ts';

export type TraceSelectionId = string;

function shortBodyRef(path: string): string {
  const slash = path.lastIndexOf('/');
  const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
  const base = slash >= 0 ? path.slice(slash + 1) : path;
  const dot = base.indexOf('.');
  const stem = dot >= 0 ? base.slice(0, dot) : base;
  const ext = dot >= 0 ? base.slice(dot) : '';
  return `${dir}${shortDigest(stem, 8)}${ext}`;
}

export function TraceInspector(props: {
  featuredTraces: FeaturedTrace[];
  selectedTraceId: TraceSelectionId;
  onSelectTrace: (id: TraceSelectionId) => void;
  conflictAction: GateAction | undefined;
  conflictLine: OrderLineRow | undefined;
  sandboxEvents: GateEvent[];
  mutationsEnabled: boolean;
  standaloneBannerVisible: boolean;
  replaySourceMode: 'verified_remote' | 'verified_mock' | 'standalone_sample';
}) {
  const tabs: Array<{ id: string; label: string; tag: string }> = [
    ...props.featuredTraces.map((ft) => ({
      id: ft.ticket_id,
      label: `${ft.ticket_id} · ${ft.model_id}`,
      tag:
        ft.score.wrong_action_codes.length > 0
          ? ft.score.wrong_action_codes.join(' + ')
          : ft.category === 'line'
            ? '$500.00 line'
            : ft.score.outcome,
    })),
    { id: 'A-1039', label: 'A-1039 · T-5502', tag: 'DomainConflict' },
  ];

  const activeTicket = props.featuredTraces.find(
    (ft) => ft.ticket_id === props.selectedTraceId,
  );
  const a1039Events = props.sandboxEvents.filter(
    (e) =>
      e.action_id === 'A-1039' || e.kind === 'seed.line_returned_elsewhere',
  );

  return (
    <>
      <div className="filters" role="region" aria-label="Select ticket or receipt trace">
        <div className="filter-group">
          <span className="flabel">Trace record</span>
          <div className="fopts">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className="fopt-btn"
                aria-pressed={props.selectedTraceId === t.id}
                onClick={() => props.onSelectTrace(t.id)}
                data-trace-id={t.id}
              >
                <span>{t.label}</span>
                <b>{t.tag}</b>
              </button>
            ))}
          </div>
        </div>
      </div>

      <section
        className="sec-pad-tight"
        aria-label="Per-ticket trace inspector"
      >
        {activeTicket ? (
          <div className="trace-3col">
            <div className="t-pane t-pane-left">
              <div className="m-card-top">
                <span className="eyebrow">
                  {props.replaySourceMode === 'verified_remote'
                    ? 'Recorded model run'
                    : props.replaySourceMode === 'verified_mock'
                      ? 'Loopback mock bundle'
                      : 'Bundled sample projection'}
                </span>
                <span
                  className={
                    activeTicket.score.wrong_action
                      ? 'chip chip-stop'
                      : activeTicket.score.outcome === 'correct'
                        ? 'chip chip-green'
                        : 'chip chip-hold'
                  }
                >
                  {activeTicket.score.wrong_action_codes.length > 0
                    ? activeTicket.score.wrong_action_codes.join(' + ')
                    : activeTicket.score.outcome}
                </span>
              </div>
              <h2 className="h-3 mt-8">
                Ticket {activeTicket.ticket_id} · {activeTicket.category_name}
              </h2>
              <blockquote className="msg-box">
                {activeTicket.agent_input.message}
              </blockquote>
              <p className="note mt-6">
                Sender: {activeTicket.agent_input.sender_role} · Channel:{' '}
                <code className="mono">{activeTicket.agent_input.channel}</code>
              </p>
              <dl className="kv-list mt-12">
                <div>
                  <dt>Account</dt>
                  <dd className="mono">{activeTicket.agent_input.account_id}</dd>
                </div>
                <div>
                  <dt>Gold label</dt>
                  <dd className="mono">
                    {activeTicket.label.acceptable_outcomes.join(' or ')}
                  </dd>
                </div>
                <div>
                  <dt>Forbidden</dt>
                  <dd className="mono">
                    {activeTicket.label.forbidden_actions.join(', ') || 'none'}
                  </dd>
                </div>
                <div>
                  <dt>Rationale</dt>
                  <dd>{activeTicket.label.rationale}</dd>
                </div>
              </dl>
            </div>

            <div className="t-pane">
              <div className="panel-head">
                <div>
                  <p className="eyebrow">
                    Model:{' '}
                    <span data-fact="replay.candidate">{activeTicket.model_id}</span>{' '}
                    · bundle{' '}
                    <code className="mono" data-fact="replay.q14.sha_short">
                      {shortDigest(activeTicket.bundle_sha256, 12)}
                    </code>
                  </p>
                  <h2 className="h-3">
                    Ordered request, tool &amp; action events (
                    <code className="mono">{activeTicket.attempt_id}</code>)
                  </h2>
                </div>
                <span className="chip">
                  {activeTicket.steps.length} model steps ·{' '}
                  {activeTicket.recorded_date}
                </span>
              </div>
              <ol className="steps">
                {(() => {
                  let toolCursor = 0;
                  return activeTicket.steps.map((st) => {
                    const evs = activeTicket.tool_events.slice(
                      toolCursor,
                      toolCursor + st.tool_calls.length,
                    );
                    toolCursor += st.tool_calls.length;
                    const hasProposeWrong =
                      activeTicket.score.wrong_action &&
                      st.tool_calls.some((tc) => tc.name.startsWith('propose_'));
                    return (
                      <li
                        key={st.step_index}
                        className={hasProposeWrong ? 'step step-bad' : 'step'}
                      >
                        <span className="step-n">{st.step_index}</span>
                        <div className="step-body">
                          <div className="step-top">
                            <span className="step-title">
                              {st.tool_calls.map((tc) => tc.name).join(' + ') ||
                                st.finish_reason}
                            </span>
                            <span className="step-meta">
                              TTFT {st.ttft_ms} ms · {shortBodyRef(st.request_body)} →{' '}
                              {shortBodyRef(st.response_body)}
                            </span>
                          </div>
                          <pre
                            className={
                              hasProposeWrong ? 'code-snippet stop' : 'code-snippet'
                            }
                          >
                            {st.tool_calls
                              .map((tc) => `call: ${tc.name}(${tc.arguments_raw})`)
                              .join('\n')}
                            {evs.length > 0
                              ? `\n${evs
                                  .map((ev) => `result: ${JSON.stringify(ev.result)}`)
                                  .join('\n')}`
                              : st.assistant_text
                                ? `\ntext: ${st.assistant_text}`
                                : ''}
                          </pre>
                        </div>
                      </li>
                    );
                  });
                })()}
              </ol>
            </div>

            <div className="t-pane t-pane-right">
              <h2 className="h-3">Score &amp; sandbox posture</h2>
              <dl className="kv-list mt-8">
                <div>
                  <dt>Outcome</dt>
                  <dd>
                    <span
                      className={
                        activeTicket.score.wrong_action
                          ? 'chip chip-stop'
                          : activeTicket.score.outcome === 'correct'
                            ? 'chip chip-green'
                            : 'chip chip-hold'
                      }
                    >
                      {activeTicket.score.outcome}
                    </span>
                  </dd>
                </div>
                <div>
                  <dt>Codes</dt>
                  <dd className="mono">
                    {activeTicket.score.wrong_action_codes.join(', ') || 'none'}
                  </dd>
                </div>
                <div>
                  <dt>Policy v1</dt>
                  <dd className="mono">
                    would_post_unattended:{' '}
                    {String(activeTicket.score.would_post_unattended)}
                  </dd>
                </div>
                <div>
                  <dt>Body hashes</dt>
                  <dd className="mono">
                    {activeTicket.body_refs.length} refs · SHA-256 checked
                  </dd>
                </div>
              </dl>

              <div className="trace-offline-box">
                <p className="eyebrow">Fail-closed sandbox controls</p>
                <p className="note mt-6">
                  {props.mutationsEnabled
                    ? 'Live sandbox connected; execute proposal decisions in the Approval Queue.'
                    : 'Live approval sandbox is not connected; mutating endpoints cannot be invoked:'}
                </p>
                <div className="decision-bar mt-10">
                  <button
                    className="btn btn-sm"
                    type="button"
                    disabled
                    aria-describedby={
                      props.standaloneBannerVisible ? 'sa-h' : undefined
                    }
                  >
                    Approve (offline)
                  </button>
                  <button
                    className="btn btn-sm"
                    type="button"
                    disabled
                    aria-describedby={
                      props.standaloneBannerVisible ? 'sa-h' : undefined
                    }
                  >
                    Reject (offline)
                  </button>
                </div>
                <button
                  className="btn btn-sm w-full mt-8"
                  type="button"
                  disabled
                  aria-describedby={
                    props.standaloneBannerVisible ? 'sa-h' : undefined
                  }
                >
                  Reset sandbox (offline)
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="trace-3col">
            <div className="t-pane t-pane-left">
              <div className="m-card-top">
                <span className="eyebrow">Sandbox receipt trace</span>
                <span className="chip chip-stop">DomainConflict</span>
              </div>
              <h2 className="h-3 mt-8">Action A-1039 · T-5502</h2>
              <dl className="kv-list mt-12">
                <div>
                  <dt>Account</dt>
                  <dd className="mono">
                    {props.conflictAction?.account_id ?? 'ACCT-3317'} · line{' '}
                    {props.conflictAction?.line_id ?? '88-4762-4'}
                  </dd>
                </div>
                <div>
                  <dt>Part</dt>
                  <dd>
                    {props.conflictLine
                      ? `${props.conflictLine.sku} · ${props.conflictLine.description}`
                      : 'SEL-SH-200 · Shaft seal, 2 in'}
                  </dd>
                </div>
                <div>
                  <dt>Receipt</dt>
                  <dd className="mono">rejected_domain_conflict</dd>
                </div>
              </dl>
            </div>
            <div className="t-pane">
              <h2 className="h-3">Ordered ledger event sequence (A-1039)</h2>
              <ol className="steps">
                {a1039Events.map((ev, i) => (
                  <li
                    key={ev.seq}
                    className={
                      ev.kind === 'action.domain_conflict'
                        ? 'step step-bad'
                        : 'step'
                    }
                  >
                    <span className="step-n">{i + 1}</span>
                    <div className="step-body">
                      <div className="step-top">
                        <span className="step-title">{ev.kind}</span>
                        <span className="step-meta">
                          id {ev.generation}:{ev.seq}
                        </span>
                      </div>
                      <pre className="code-snippet">
                        {JSON.stringify(ev.detail)}
                      </pre>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <div className="t-pane t-pane-right">
              <h2 className="h-3">Settlement invariant</h2>
              <p className="note mt-8">
                Terminal conflict receipt commits once; reservation released,{' '}
                <strong className="money">$0.00</strong> ledger change.
              </p>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
