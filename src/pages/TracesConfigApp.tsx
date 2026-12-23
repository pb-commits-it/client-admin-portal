import { useState } from 'preact/hooks';
import type { PortalRuntimeState } from '../adapters/router.ts';
import { usePortalController } from '../adapters/use-portal-state.ts';
import {
  GateProvenanceStrip,
  StandaloneBanner,
} from '../components/BannersAndStrips.tsx';
import { FooterChrome, HeaderChrome } from '../components/HeaderChrome.tsx';
import { PolicySheet } from '../components/PolicySheet.tsx';
import {
  TraceInspector,
  type TraceSelectionId,
} from '../components/TraceInspector.tsx';
import { shortDigest } from '../domain/format.ts';
import type { GateEvent } from '../domain/types.ts';

export function TracesConfigView(props: {
  state: PortalRuntimeState;
  selectedTraceId: TraceSelectionId;
  onSelectTrace: (id: TraceSelectionId) => void;
  sandboxEvents: GateEvent[];
  busy?: boolean;
  onConnect?: () => void;
  onReset?: () => void;
}) {
  const { state } = props;
  const conflictAction = state.actions.find((a) => a.action_id === 'A-1039');
  const conflictLine = state.orderLines.find((l) => l.line_id === '88-4762-4');

  const adapterLabel =
    state.gateMode === 'live_connected'
      ? 'LiveFieldAdapter'
      : state.gateMode === 'unauthenticated_seed'
        ? 'LiveFieldAdapter (seed)'
        : 'SampleStandaloneAdapter';

  return (
    <>
      <HeaderChrome
        active="traces"
        crumb="Traces & policy"
        barNote={
          state.gateMode === 'live_connected'
            ? `Sandbox gen ${state.sandbox.generation} · connected`
            : 'Standalone sample mode · read-only'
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

        <section className="page-head" aria-labelledby="tc-h">
          <div>
            <p className="eyebrow">
              Project 12 · per-ticket step traces &amp; read-only policy inspector
            </p>
            <h1 id="tc-h" className="h-display">
              Ordered step <span className="g">traces</span> &amp; pinned policy v1.
            </h1>
            <p className="lead">
              Inspects ordered request, tool, result, and action events from
              replay bundles or sandbox receipts alongside{' '}
              <code className="mono" data-fact="policy.id">
                {state.policyDoc.policy_id}
              </code>{' '}
              digest checks.
            </p>
          </div>
          <dl className="tblock" aria-label="Active adapter state">
            <div>
              <dt>Adapter mode</dt>
              <dd>
                <code className="mono">{adapterLabel}</code>
              </dd>
            </div>
            <div>
              <dt>Mutations</dt>
              <dd>
                {state.mutationsEnabled
                  ? 'Enabled (CAS + Origin)'
                  : 'Disabled (fail-closed)'}
              </dd>
            </div>
            <div className="tb-last">
              <dt>Policy SHA-256</dt>
              <dd className="mono" data-fact="policy.sha_short">
                {shortDigest(state.policySha256, 12)}
              </dd>
            </div>
            <div className="tb-last">
              <dt>Text rendering</dt>
              <dd>Text nodes only (no HTML)</dd>
            </div>
          </dl>
        </section>

        <TraceInspector
          featuredTraces={state.replayDataset?.featured_traces ?? []}
          selectedTraceId={props.selectedTraceId}
          onSelectTrace={props.onSelectTrace}
          conflictAction={conflictAction}
          conflictLine={conflictLine}
          sandboxEvents={props.sandboxEvents}
          mutationsEnabled={state.mutationsEnabled}
          standaloneBannerVisible={state.standaloneBannerVisible}
          replaySourceMode={
            state.replayDataset?.source_mode ?? 'standalone_sample'
          }
        />

        <PolicySheet
          policySha256={state.policySha256}
          policyDoc={state.policyDoc}
          gateConfig={state.config}
          replayPolicySha256={state.replayDataset?.policy_sha256}
        />
      </main>
      <FooterChrome footNote="Cotter & Key is a fictional client. Sample traces and policy fixtures are synthetic; approval mutations stay disabled whenever the sandbox is disconnected." />
    </>
  );
}

export function TracesConfigApp(props: {
  initialState: PortalRuntimeState;
  initialEvents?: GateEvent[];
}) {
  const ctl = usePortalController(props.initialState);
  const [selectedTraceId, setSelectedTraceId] =
    useState<TraceSelectionId>('T-0251');

  return (
    <TracesConfigView
      state={ctl.state}
      selectedTraceId={selectedTraceId}
      onSelectTrace={setSelectedTraceId}
      sandboxEvents={props.initialEvents ?? []}
      busy={ctl.busy}
      onConnect={ctl.connectLiveSandbox}
      onReset={ctl.resetSandbox}
    />
  );
}
