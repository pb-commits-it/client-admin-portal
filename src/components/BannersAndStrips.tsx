import type { ProvenanceStripDescriptor } from '../adapters/router.ts';
import { shortDigest } from '../domain/format.ts';
import type { GateConnectionMode, ReplayConnectionMode } from '../domain/types.ts';

export function StandaloneBanner(props: { bannerText: string }) {
  return (
    <section id="standalone-banner" className="banner" aria-labelledby="sa-h">
      <span className="banner-lamp" aria-hidden="true" />
      <div>
        <h2 id="sa-h" className="banner-h" data-fact="labels.standalone_banner">
          {props.bannerText}
        </h2>
        <p className="banner-sub">
          Standalone fallback active: when{' '}
          <code className="mono">/support/durable-approval-gate/api/v1/</code> is
          unreachable or <code className="mono">client-admin-portal</code> is cloned alone,
          static sample fixtures and pinned <code className="mono">support-policy.v1</code>{' '}
          render locally while all live sandbox mutations (
          <code className="mono">Approve</code>, <code className="mono">Reject</code>,{' '}
          <code className="mono">Reset</code>) fail closed and stay{' '}
          <code className="mono">disabled</code>.
        </p>
      </div>
      <div className="banner-tags">
        <span className="chip chip-hold">Sample data · standalone</span>
        <span className="chip">Mutations disabled (fail-closed)</span>
      </div>
    </section>
  );
}

export function GateProvenanceStrip(props: {
  gateMode: GateConnectionMode;
  generation: number;
  lastEventSeq: number;
  provenance: ProvenanceStripDescriptor;
  canConnectLiveSandbox: boolean;
  mutationsEnabled: boolean;
  mutationDisabledReason: string | null;
  busy?: boolean;
  onConnect?: () => void;
  onReset?: () => void;
}) {
  const dotCls =
    props.provenance.dotTone === 'green'
      ? 'conn-dot'
      : props.provenance.dotTone === 'red'
        ? 'conn-dot red'
        : 'conn-dot amber';

  return (
    <div
      className="conn-strip prov-strip"
      role="region"
      aria-label="Sandbox session status"
      data-gate-mode={props.gateMode}
    >
      <div className="conn-group">
        <span className="conn-item">
          <span className={dotCls} aria-hidden="true" />
          <strong data-prov="gate-headline">{props.provenance.headline}</strong>
        </span>
        <span className="conn-item">
          Gen <span data-fact="gate.generation">{props.generation}</span> · Cookie:{' '}
          <code className="mono" data-fact="gate.cookie">
            field_visitor
          </code>{' '}
          (<code className="mono">SameSite=Strict</code>)
        </span>
        <span className="conn-item">
          SSE fold:{' '}
          <code className="mono">
            id {props.generation}:{props.lastEventSeq}
          </code>
        </span>
        <span className="chip" data-prov="gate-badge">
          {props.provenance.badge}
        </span>
      </div>
      <div className="conn-actions">
        {props.canConnectLiveSandbox && (
          <button
            className="btn btn-sm btn-green"
            type="button"
            disabled={Boolean(props.busy)}
            onClick={props.onConnect}
            data-action="connect-sandbox"
          >
            Connect live sandbox
          </button>
        )}
        <button
          className="btn btn-sm"
          type="button"
          disabled={!props.mutationsEnabled || Boolean(props.busy)}
          title={props.mutationDisabledReason ?? undefined}
          onClick={props.onReset}
          data-action="reset-sandbox"
        >
          Reset sandbox (gen {props.generation} → {props.generation + 1})
        </button>
      </div>
    </div>
  );
}

export function ReplayProvenanceStrip(props: {
  replayMode: ReplayConnectionMode;
  provenance: ProvenanceStripDescriptor;
  recordedDate: string;
  comparisonSha256: string;
  commitmentsSha256: string;
  hardware: string;
}) {
  const dotCls =
    props.replayMode === 'verified_remote'
      ? 'conn-dot'
      : props.replayMode === 'integrity_error'
        ? 'conn-dot red'
        : 'conn-dot amber';

  return (
    <div
      className="conn-strip prov-strip"
      role="region"
      aria-label="Replay bundle digest verification"
      data-replay-mode={props.replayMode}
    >
      <div className="conn-group">
        <span className="conn-item">
          <span className={dotCls} aria-hidden="true" />
          <strong data-prov="replay-headline">{props.provenance.headline}</strong>
        </span>
        <span className="conn-item">
          <span data-fact="replay.recorded_date">{props.recordedDate}</span> ·{' '}
          <code className="mono" data-fact="replay.comp_sha_short">
            {shortDigest(props.comparisonSha256, 12)}
          </code>{' '}
          ·{' '}
          <code className="mono" data-fact="replay.commit_sha_short">
            {shortDigest(props.commitmentsSha256, 12)}
          </code>
        </span>
        <span className="chip" data-prov="replay-badge">
          {props.provenance.badge}
        </span>
      </div>
      <span className="chip">
        Hardware: <span data-fact="replay.hardware">{props.hardware}</span>
      </span>
    </div>
  );
}
