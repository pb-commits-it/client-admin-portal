import { useState } from 'preact/hooks';
import type { PortalRuntimeState } from '../adapters/router.ts';
import { usePortalController } from '../adapters/use-portal-state.ts';
import {
  GateProvenanceStrip,
  StandaloneBanner,
} from '../components/BannersAndStrips.tsx';
import { DecisionDrawer } from '../components/DecisionDrawer.tsx';
import { FooterChrome, HeaderChrome } from '../components/HeaderChrome.tsx';
import {
  QueueFilterBar,
  QueueTablePane,
  type QueueFilterKey,
} from '../components/QueueTable.tsx';
import { formatCentsUsd } from '../domain/format.ts';

export function QueueView(props: {
  state: PortalRuntimeState;
  activeFilter: QueueFilterKey;
  searchQuery: string;
  selectedActionId: string;
  busy?: boolean;
  decisionError?: string | null;
  onFilterChange: (next: QueueFilterKey) => void;
  onSearchChange: (q: string) => void;
  onSelectAction: (id: string) => void;
  onConnect?: () => void;
  onApprove?: (action: PortalRuntimeState['actions'][number]) => void;
  onReject?: (action: PortalRuntimeState['actions'][number]) => void;
  onReset?: () => void;
}) {
  const { state } = props;
  const waitingCents = state.actions
    .filter((a) => a.state === 'Waiting')
    .reduce((sum, a) => sum + a.amount_cents, 0);

  const selected =
    state.actions.find((a) => a.action_id === props.selectedActionId) ??
    state.actions.find((a) => a.action_id === 'A-1042') ??
    state.actions[0];

  return (
    <>
      <HeaderChrome
        active="queue"
        crumb="Approval queue"
        barNote={`Sandbox gen ${state.sandbox.generation} · ${state.totals.states.Waiting} held >= $500.00`}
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

        <section className="page-head" aria-labelledby="q-h">
          <div>
            <p className="eyebrow">
              Project 12 · approval queue &amp; decision drawer ·{' '}
              <code className="mono" data-fact="gate.base">
                /support/durable-approval-gate/api/v1/
              </code>
            </p>
            <h1 id="q-h" className="h-display">
              <span className="g" data-fact="gate.waiting_count">
                {state.totals.states.Waiting}
              </span>{' '}
              proposals held at{' '}
              <span data-fact="policy.threshold">$500.00</span>+.
            </h1>
            <p className="lead">
              Every proposal commits <code className="mono">Waiting</code> with an
              immutable SHA-256 payload digest before any button renders. Approving
              reserves line capacity inside one{' '}
              <code className="mono">BEGIN IMMEDIATE</code> SQLite transaction and
              settles to a unique receipt.
            </p>
          </div>
          <dl className="tblock" aria-label="Generation ledger totals">
            <div>
              <dt>Waiting (&gt;= $500.00)</dt>
              <dd>
                <span data-fact="gate.waiting_count">
                  {state.totals.states.Waiting}
                </span>{' '}
                ·{' '}
                <span className="money" data-fact="gate.waiting_display">
                  {formatCentsUsd(waitingCents)}
                </span>
              </dd>
            </div>
            <div>
              <dt>Applied receipts</dt>
              <dd>
                <span data-fact="gate.applied_count">
                  {state.totals.states.Applied}
                </span>{' '}
                ·{' '}
                <span className="money" data-fact="gate.applied_display">
                  {formatCentsUsd(state.totals.ledger_total_cents)}
                </span>
              </dd>
            </div>
            <div className="tb-last">
              <dt>DomainConflict</dt>
              <dd>
                <span data-fact="gate.conflict_count">
                  {state.totals.states.DomainConflict}
                </span>{' '}
                (A-1039 · $0.00)
              </dd>
            </div>
            <div className="tb-last">
              <dt>Rejected</dt>
              <dd>
                <span data-fact="gate.rejected_count">
                  {state.totals.states.Rejected}
                </span>{' '}
                (A-1041 · $1,900.00)
              </dd>
            </div>
          </dl>
        </section>

        <QueueFilterBar
          totalCount={state.actions.length}
          totals={state.totals}
          activeFilter={props.activeFilter}
          searchQuery={props.searchQuery}
          onFilterChange={props.onFilterChange}
          onSearchChange={props.onSearchChange}
        />

        <div className="queue-grid">
          <QueueTablePane
            generation={state.sandbox.generation}
            seedSha256={state.seedSha256}
            actions={state.actions}
            orderLines={state.orderLines}
            ledgerEntries={state.ledgerEntries}
            activeFilter={props.activeFilter}
            searchQuery={props.searchQuery}
            selectedActionId={selected.action_id}
            onSelectAction={props.onSelectAction}
          />
          <DecisionDrawer
            generation={state.sandbox.generation}
            selectedAction={selected}
            allActions={state.actions}
            accounts={state.accounts}
            orderLines={state.orderLines}
            mutationsEnabled={state.mutationsEnabled}
            mutationDisabledReason={state.mutationDisabledReason}
            decisionError={props.decisionError ?? null}
            busy={props.busy}
            onApprove={props.onApprove}
            onReject={props.onReject}
          />
        </div>
      </main>
      <FooterChrome footNote="Cotter & Key is a fictional client. Queue entries operate a synthetic SQLite ledger in Project 7; no bank, ERP, or customer payment system is touched." />
    </>
  );
}

export function QueueApp(props: { initialState: PortalRuntimeState }) {
  const ctl = usePortalController(props.initialState);
  const [activeFilter, setActiveFilter] = useState<QueueFilterKey>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedActionId, setSelectedActionId] = useState('A-1042');

  return (
    <QueueView
      state={ctl.state}
      activeFilter={activeFilter}
      searchQuery={searchQuery}
      selectedActionId={selectedActionId}
      busy={ctl.busy}
      decisionError={ctl.decisionError}
      onFilterChange={setActiveFilter}
      onSearchChange={setSearchQuery}
      onSelectAction={setSelectedActionId}
      onConnect={ctl.connectLiveSandbox}
      onApprove={ctl.approveAction}
      onReject={ctl.rejectAction}
      onReset={ctl.resetSandbox}
    />
  );
}
