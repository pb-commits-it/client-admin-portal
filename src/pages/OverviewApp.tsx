import type { PortalRuntimeState } from '../adapters/router.ts';
import { usePortalController } from '../adapters/use-portal-state.ts';
import {
  GateProvenanceStrip,
  StandaloneBanner,
} from '../components/BannersAndStrips.tsx';
import { FooterChrome, HeaderChrome } from '../components/HeaderChrome.tsx';
import { OverviewPreviewPanels } from '../components/OverviewPreviewPanels.tsx';
import {
  formatCentsUsd,
  safeRelativeHref,
  shortDigest,
} from '../domain/format.ts';

export function OverviewView(props: {
  state: PortalRuntimeState;
  busy?: boolean;
  onConnect?: () => void;
  onReset?: () => void;
}) {
  const { state } = props;
  const replay = state.replayDataset;
  const q14 = replay?.models[0];
  const nemo = replay?.models[1];
  const q8 = replay?.models[2];
  const waitingCents = state.actions
    .filter((a) => a.state === 'Waiting')
    .reduce((sum, a) => sum + a.amount_cents, 0);

  return (
    <>
      <HeaderChrome
        active="overview"
        crumb="Overview"
        barNote={
          state.gateMode === 'live_connected'
            ? `Sandbox gen ${state.sandbox.generation} · connected`
            : 'Operator console · support desk'
        }
        connectedDot={state.gateMode === 'live_connected'}
      />
      <main id="main" data-gate-mode={state.gateMode} data-replay-mode={state.replayMode}>
        {state.standaloneBannerVisible && (
          <StandaloneBanner bannerText={state.standaloneBannerText} />
        )}
        <GateProvenanceStrip
          gateMode={state.gateMode}
          generation={state.sandbox.generation}
          lastEventSeq={state.totals.last_event_seq}
          provenance={state.gateProvenance}
          canConnectLiveSandbox={state.canConnectLiveSandbox}
          mutationsEnabled={state.mutationsEnabled}
          mutationDisabledReason={state.mutationDisabledReason}
          busy={props.busy}
          onConnect={props.onConnect}
          onReset={props.onReset}
        />

        {q14 && replay && (
          <section className="banner banner-stop" aria-labelledby="gate-alert-h">
            <span className="banner-lamp" aria-hidden="true" />
            <div>
              <h2 id="gate-alert-h" className="banner-h">
                Launch gate blocked · keep support agent in shadow mode
              </h2>
              <p className="banner-sub">
                Shadow replay (
                <code className="mono" data-fact="replay.q14.sha_short">
                  {q14.manifest_sha256_short}
                </code>
                ): <strong data-fact="replay.candidate">{q14.id}</strong> resolves{' '}
                <strong data-fact="replay.q14.resolved_pct">
                  {q14.resolved_pct}
                </strong>{' '}
                (
                <span data-fact="replay.q14.resolved_num">{q14.resolved_num}</span>{' '}
                / <span data-fact="replay.denominator">{replay.denominator}</span>)
                of held-out tickets, but{' '}
                <strong data-fact="replay.q14.unattended_pct">
                  {q14.unattended_pct}
                </strong>{' '}
                (
                <span data-fact="replay.q14.unattended_num">
                  {q14.unattended_num}
                </span>{' '}
                / 300) trigger wrong actions under{' '}
                <span className="money" data-fact="policy.threshold">
                  {state.policyDoc.threshold_display}
                </span>{' '}
                that{' '}
                <code className="mono" data-fact="policy.id">
                  {state.policyDoc.policy_id}
                </code>{' '}
                would post unattended (
                <code className="mono">W5 = {q14.w_codes.W5}</code> ambiguity
                guesses, <code className="mono">W6 = {q14.w_codes.W6}</code> split
                proposals).
              </p>
            </div>
            <div className="banner-tags">
              <span className="chip chip-stop">Unattended launch: held</span>
              <a
                className="btn btn-sm btn-ink btn-arrow"
                href={safeRelativeHref('replay-readiness.html')}
              >
                Inspect blockers
              </a>
            </div>
          </section>
        )}

        <section className="hero-split" aria-labelledby="ov-h">
          <div className="hero-main">
            <p className="eyebrow">
              Project 12 ·{' '}
              <span data-fact="project.slug">client-admin-portal</span> · operator
              desk overview
            </p>
            <h1 id="ov-h" className="h-display">
              Hold{' '}
              <span className="g" data-fact="policy.threshold">
                {state.policyDoc.threshold_display}
              </span>
              + credits. <span className="stop">Gate</span> unsafe autonomy.
            </h1>
            <p className="lead">
              Cotter &amp; Key&rsquo;s support lead inspects pending{' '}
              <span className="money">$500.00+</span> credit and return proposals
              from the durable approval sandbox, checks active{' '}
              <code className="mono">support-policy.v1</code> rules, and reviews
              pre-launch shadow-replay evidence from one static console.
            </p>
            <div className="hero-actions">
              <a
                className="btn btn-ink btn-arrow"
                href={safeRelativeHref('queue.html')}
              >
                Review{' '}
                <span data-fact="gate.waiting_count">
                  {state.totals.states.Waiting}
                </span>{' '}
                held proposals (
                <span className="money" data-fact="gate.waiting_display">
                  {formatCentsUsd(waitingCents)}
                </span>
                )
              </a>
              <a className="btn" href={safeRelativeHref('replay-readiness.html')}>
                Replay comparison
              </a>
              <a className="btn" href={safeRelativeHref('traces-config.html')}>
                Standalone mode &amp; policy
              </a>
            </div>
            <p className="note">
              Queue rows consume <code className="mono">client-a-support-desk</code>{' '}
              v1 example proposals (
              <code className="mono" data-fact="gate.seed_sha_short">
                {shortDigest(state.seedSha256, 12)}
              </code>
              ) and Project 10&rsquo;s{' '}
              <code className="mono">field.recorded-run.v1</code> replay artifacts,
              degrading fail-closed when cloned standalone.
            </p>
          </div>
          <div className="hero-side">
            <dl
              className="tblock"
              aria-label="Portal boundary and upstream sources"
            >
              <div className="tb-wide">
                <dt>Public static route</dt>
                <dd className="mono" data-fact="project.route">
                  /support/client-admin-portal/
                </dd>
              </div>
              <div>
                <dt>Backend daemon</dt>
                <dd>None · static SPA only</dd>
              </div>
              <div>
                <dt>CI profile</dt>
                <dd className="mono" data-fact="project.ci_profile">
                  web-static
                </dd>
              </div>
              <div className="tb-wide">
                <dt>Approval sandbox API (same-origin cookie + Origin check)</dt>
                <dd className="mono" data-fact="gate.base">
                  /support/durable-approval-gate/api/v1/
                </dd>
              </div>
              <div>
                <dt>Policy v1 SHA-256</dt>
                <dd className="mono" data-fact="policy.sha_short">
                  {shortDigest(state.policySha256, 12)}
                </dd>
              </div>
              <div>
                <dt>Replay hardware</dt>
                <dd data-fact="replay.hardware">
                  {replay?.hardware ?? 'one 12 GB RTX 5070'}
                </dd>
              </div>
              <div className="tb-last">
                <dt>Shared host field.slice</dt>
                <dd>
                  <span className="tbm">to be measured</span>
                </dd>
              </div>
              <div className="tb-last">
                <dt>Hosted Lighthouse</dt>
                <dd>
                  <span className="tbm">to be measured</span>
                </dd>
              </div>
            </dl>
          </div>
        </section>

        <section className="pillars" aria-label="Operator desk summary">
          <article className="pillar pillar-hold">
            <div className="pillar-top">
              <span className="eyebrow">1 · Approval sandbox (#7 api/v1/)</span>
              <span className="chip chip-hold">Needs person</span>
            </div>
            <h2 className="h-3">
              Held <span data-fact="policy.threshold">$500.00</span>+ queue
            </h2>
            <p className="pillar-num">
              <span data-fact="gate.waiting_count">
                {state.totals.states.Waiting}
              </span>{' '}
              <small>
                waiting ·{' '}
                <span className="money" data-fact="gate.waiting_display">
                  {formatCentsUsd(waitingCents)}
                </span>{' '}
                held
              </small>
            </p>
            <p className="note">
              Example proposals on synthetic ledger generation{' '}
              <span className="mono" data-fact="gate.generation">
                {state.sandbox.generation}
              </span>{' '}
              (<code className="mono">field_visitor</code> session).
            </p>
            <ul className="pillar-list">
              <li>
                <span>Applied receipts</span>
                <strong>
                  <span data-fact="gate.applied_count">
                    {state.totals.states.Applied}
                  </span>{' '}
                  ·{' '}
                  <span className="money" data-fact="gate.applied_display">
                    {formatCentsUsd(state.totals.ledger_total_cents)}
                  </span>
                </strong>
              </li>
              <li>
                <span>Domain conflict (A-1039)</span>
                <strong>
                  <span data-fact="gate.conflict_count">
                    {state.totals.states.DomainConflict}
                  </span>{' '}
                  · $0.00
                </strong>
              </li>
              <li>
                <span>Visitor rejected (A-1041)</span>
                <strong>
                  <span data-fact="gate.rejected_count">
                    {state.totals.states.Rejected}
                  </span>{' '}
                  · $1,900.00
                </strong>
              </li>
            </ul>
            <p>
              <a className="link-arrow" href={safeRelativeHref('queue.html')}>
                Open approval queue &amp; drawer
              </a>
            </p>
          </article>

          <article className="pillar pillar-green">
            <div className="pillar-top">
              <span className="eyebrow">2 · Active policy &amp; candidate</span>
              <span className="chip chip-green">Read-only v1</span>
            </div>
            <h2 className="h-3">Policy &amp; model posture</h2>
            <p className="pillar-num">
              <span className="money" data-fact="policy.threshold">
                $500.00
              </span>{' '}
              <small>
                inclusive ceiling ·{' '}
                <span data-fact="policy.return_days">
                  {state.policyDoc.return_window_days}
                </span>
                d window
              </small>
            </p>
            <p className="note">
              Pinned{' '}
              <code className="mono" data-fact="policy.id">
                {state.policyDoc.policy_id}
              </code>{' '}
              checked across approval gate and replay bundles. Zero live model calls
              on the public host.
            </p>
            <ul className="pillar-list">
              <li>
                <span>Allowed operations</span>
                <strong>credit, return</strong>
              </li>
              <li>
                <span>Candidate (shadow only)</span>
                <strong data-fact="replay.candidate">Qwen3-14B (Q4_K_M)</strong>
              </li>
              <li>
                <span>Peak VRAM</span>
                <strong data-fact="replay.q14.vram">
                  {q14?.vram_display ?? '9,808 MiB'}
                </strong>
              </li>
            </ul>
            <p>
              <a
                className="link-arrow"
                href={safeRelativeHref('traces-config.html')}
              >
                Inspect policy &amp; step traces
              </a>
            </p>
          </article>

          <article className="pillar pillar-stop">
            <div className="pillar-top">
              <span className="eyebrow">3 · Shadow replay (#10 bundles)</span>
              <span className="chip chip-stop">Gate: hold</span>
            </div>
            <h2 className="h-3">Shadow-replay readiness</h2>
            <p className="pillar-num">
              <span data-fact="replay.q14.resolved_pct">
                {q14?.resolved_pct ?? '75.3%'}
              </span>{' '}
              <small>
                ok ·{' '}
                <span data-fact="replay.q14.wrong_pct">
                  {q14?.wrong_pct ?? '12.0%'}
                </span>{' '}
                wrong (&lt; $500)
              </small>
            </p>
            <p className="note">
              Run date (
              <span data-fact="replay.recorded_date">
                {replay?.recorded_date ?? '2026-12-19'}
              </span>
              ) across{' '}
              <span data-fact="replay.denominator">
                {replay?.denominator ?? 300}
              </span>{' '}
              held-out synthetic tickets; SHA-256 checked via WebCrypto.
            </p>
            <ul className="pillar-list">
              <li>
                <span>
                  Qwen3-14B (
                  <code className="mono">
                    {q14 ? `${q14.manifest_sha256.slice(0, 8)}…` : '27f38100…'}
                  </code>
                  )
                </span>
                <strong>
                  {q14?.resolved_pct ?? '75.3%'} ok · {q14?.wrong_pct ?? '12.0%'} wrong
                </strong>
              </li>
              <li>
                <span>
                  Mistral-Nemo (
                  <code className="mono">
                    {nemo ? `${nemo.manifest_sha256.slice(0, 8)}…` : '4762b6ed…'}
                  </code>
                  )
                </span>
                <strong>
                  <span data-fact="replay.nemo.resolved_pct">
                    {nemo?.resolved_pct ?? '34.0%'}
                  </span>{' '}
                  ok ·{' '}
                  <span data-fact="replay.nemo.wrong_pct">
                    {nemo?.wrong_pct ?? '14.3%'}
                  </span>{' '}
                  wrong
                </strong>
              </li>
              <li>
                <span>
                  Qwen3-8B (
                  <code className="mono">
                    {q8 ? `${q8.manifest_sha256.slice(0, 8)}…` : '236da7c0…'}
                  </code>
                  )
                </span>
                <strong>
                  <span data-fact="replay.q8.resolved_pct">
                    {q8?.resolved_pct ?? '40.0%'}
                  </span>{' '}
                  ok ·{' '}
                  <span data-fact="replay.q8.wrong_pct">
                    {q8?.wrong_pct ?? '34.3%'}
                  </span>{' '}
                  wrong
                </strong>
              </li>
            </ul>
            <p>
              <a
                className="link-arrow"
                href={safeRelativeHref('replay-readiness.html')}
              >
                Open 3-model readiness gate
              </a>
            </p>
          </article>
        </section>

        <OverviewPreviewPanels
          generation={state.sandbox.generation}
          actions={state.actions}
          orderLines={state.orderLines}
          ledgerEntries={state.ledgerEntries}
          totals={state.totals}
        />
      </main>
      <FooterChrome footNote="Cotter & Key is a fictional client. Every ticket, account, order, proposal, and receipt is synthetic. Replay metrics come from Project 10's field.recorded-run.v1 bundles (2026-12-19)." />
    </>
  );
}

export function OverviewApp(props: { initialState: PortalRuntimeState }) {
  const ctl = usePortalController(props.initialState);
  return (
    <OverviewView
      state={ctl.state}
      busy={ctl.busy}
      onConnect={ctl.connectLiveSandbox}
      onReset={ctl.resetSandbox}
    />
  );
}
