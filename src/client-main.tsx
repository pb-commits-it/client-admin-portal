import './styles/portal.css';
import { hydrate, render } from 'preact';
import {
  STANDALONE_BANNER_TEXT,
  loadBrowserSampleOnce,
} from './adapters/standalone.ts';
import {
  describeGateProvenance,
  describeReplayProvenance,
  type PortalRuntimeState,
} from './adapters/router.ts';
import { OverviewApp } from './pages/OverviewApp.tsx';
import { QueueApp } from './pages/QueueApp.tsx';
import { ReplayApp } from './pages/ReplayApp.tsx';
import { TracesConfigApp } from './pages/TracesConfigApp.tsx';

async function bootstrapPortal(): Promise<void> {
  const root = document.getElementById('app');
  if (!root) return;

  const sample = await loadBrowserSampleOnce();
  const sbx = sample.sandboxDoc.sandbox;
  const totals = sample.sandboxDoc.totals;

  const initialState: PortalRuntimeState = {
    gateMode: 'unauthenticated_seed',
    replayMode: 'standalone_sample',
    replayError: null,
    standaloneBannerVisible: false,
    standaloneBannerText: STANDALONE_BANNER_TEXT,
    mutationsEnabled: false,
    mutationDisabledReason:
      'Connect live sandbox before approving, rejecting, or resetting proposals',
    canConnectLiveSandbox: false,
    gateProvenance: describeGateProvenance(
      'unauthenticated_seed',
      sbx,
      totals.last_event_seq,
    ),
    replayProvenance: describeReplayProvenance(
      'standalone_sample',
      sample.replayDataset.recorded_date,
    ),
    policySha256: sample.policySha256,
    policyDoc: sample.policyDoc,
    config: sample.sandboxDoc.config,
    sandbox: sbx,
    seedSha256: sample.sandboxDoc.seed.sha256,
    accounts: sample.sandboxDoc.accounts,
    orderLines: sample.sandboxDoc.order_lines,
    actions: sample.sandboxDoc.actions,
    ledgerEntries: sample.sandboxDoc.ledger_entries,
    receipts: sample.sandboxDoc.receipts,
    totals,
    foldState: sample.foldState,
    replayDataset: sample.replayDataset,
  };

  const mount = root.firstElementChild ? hydrate : render;
  const screen = document.body.dataset.screen ?? 'overview';
  if (screen === 'queue') {
    mount(<QueueApp initialState={initialState} />, root);
  } else if (screen === 'replay') {
    mount(<ReplayApp initialState={initialState} />, root);
  } else if (screen === 'traces') {
    mount(
      <TracesConfigApp
        initialState={initialState}
        initialEvents={sample.sandboxDoc.events}
      />,
      root,
    );
  } else {
    mount(<OverviewApp initialState={initialState} />, root);
  }
}

void bootstrapPortal();
