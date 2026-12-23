import type { FoldState } from '../domain/fold.ts';
import type {
  AccountRow,
  GateAction,
  GateConfigView,
  GateConnectionMode,
  LedgerEntryRow,
  LedgerTotals,
  OrderLineRow,
  PolicySpec,
  ReceiptRow,
  ReplayConnectionMode,
  ReplayDataset,
  SandboxView,
} from '../domain/types.ts';
import { LiveFieldAdapter } from './live-gate.ts';
import { VerifiedReplayLoader, type ReplayPinsSpec } from './replay-loader.ts';
import {
  STANDALONE_BANNER_TEXT,
  SampleStandaloneAdapter,
  loadBrowserSampleOnce,
} from './standalone.ts';

export interface ProvenanceStripDescriptor {
  dotTone: 'green' | 'amber' | 'red';
  headline: string;
  detail: string;
  badge: string;
}

export interface PortalRuntimeState {
  gateMode: GateConnectionMode;
  replayMode: ReplayConnectionMode;
  replayError: string | null;
  standaloneBannerVisible: boolean;
  standaloneBannerText: string;
  mutationsEnabled: boolean;
  mutationDisabledReason: string | null;
  canConnectLiveSandbox: boolean;
  gateProvenance: ProvenanceStripDescriptor;
  replayProvenance: ProvenanceStripDescriptor;
  policySha256: string;
  policyDoc: PolicySpec;
  config: GateConfigView;
  sandbox: SandboxView;
  seedSha256: string;
  accounts: AccountRow[];
  orderLines: OrderLineRow[];
  actions: GateAction[];
  ledgerEntries: LedgerEntryRow[];
  receipts: ReceiptRow[];
  totals: LedgerTotals;
  foldState: FoldState;
  replayDataset: ReplayDataset | null;
}

export function describeGateProvenance(
  mode: GateConnectionMode,
  sandbox: SandboxView,
  lastSeq: number,
  halted = false,
): ProvenanceStripDescriptor {
  if (mode === 'live_connected') {
    if (halted) {
      return {
        dotTone: 'red',
        headline: `Sandbox event fold halted: gen ${sandbox.generation}`,
        detail: `Sequence or stream integrity fault after id ${sandbox.generation}:${lastSeq}; mutations disabled`,
        badge: 'Fold halted',
      };
    }
    return {
      dotTone: 'green',
      headline: `Sandbox connected: gen ${sandbox.generation} (${sandbox.admission})`,
      detail: `Cookie: field_visitor (SameSite=Strict) · SSE fold: id ${sandbox.generation}:${lastSeq}`,
      badge: 'Live #7',
    };
  }
  if (mode === 'unauthenticated_seed') {
    return {
      dotTone: 'amber',
      headline: 'Live sandbox ready · session not started',
      detail: 'Zero cookies minted on initial GET · click Connect live sandbox to open generation 1',
      badge: 'Seed view',
    };
  }
  return {
    dotTone: 'amber',
    headline: 'Sample data · standalone mode',
    detail: 'SampleStandaloneAdapter · public/sample/sample-sandbox.v1.json · mutations disabled (fail-closed)',
    badge: 'Sample · standalone',
  };
}

export function describeReplayProvenance(
  mode: ReplayConnectionMode,
  recordedDate: string,
): ProvenanceStripDescriptor {
  if (mode === 'verified_remote') {
    return {
      dotTone: 'green',
      headline: `Recorded model runs (${recordedDate})`,
      detail: "crypto.subtle.digest('SHA-256') checked against pinned manifest & release digests",
      badge: 'Verified #10',
    };
  }
  if (mode === 'verified_mock') {
    return {
      dotTone: 'amber',
      headline: 'Loopback mock #10 · synthetic bundles built from sample projection',
      detail: "crypto.subtle.digest('SHA-256') checked against loopback mock manifest & release digests",
      badge: 'Mock #10',
    };
  }
  if (mode === 'integrity_error') {
    return {
      dotTone: 'red',
      headline: 'Replay bundle integrity check failed (fail-closed)',
      detail: 'Remote HTTP 200 response failed SHA-256 or byte-length verification; refusing sample fallback',
      badge: 'Integrity error',
    };
  }
  return {
    dotTone: 'amber',
    headline: 'Bundled sample projection · standalone clone',
    detail: 'public/sample/sample-replay-projection.v1.json · SHA-256 checked against sample/manifest.json',
    badge: 'Sample',
  };
}

export class PortalAdapterRouter {
  readonly liveGate: LiveFieldAdapter;
  readonly replayLoader: VerifiedReplayLoader;
  readonly standalone: SampleStandaloneAdapter;
  private readonly useDefaultBrowserSample: boolean;

  constructor(options: {
    origin?: string;
    sampleBase?: string;
    replayPins?: ReplayPinsSpec;
    fetchFn?: typeof fetch;
    subtle?: SubtleCrypto;
  } = {}) {
    this.useDefaultBrowserSample = !options.sampleBase && !options.fetchFn && !options.subtle;
    this.liveGate = new LiveFieldAdapter({
      origin: options.origin,
      fetchFn: options.fetchFn,
    });
    this.replayLoader = new VerifiedReplayLoader({
      origin: options.origin,
      pins: options.replayPins,
      fetchFn: options.fetchFn,
      subtle: options.subtle,
    });
    this.standalone = new SampleStandaloneAdapter({
      sampleBase: options.sampleBase,
      fetchFn: options.fetchFn,
      subtle: options.subtle,
    });
  }

  async initialize(): Promise<PortalRuntimeState> {
    const [sample, gateOutcome, replayOutcome] = await Promise.all([
      this.useDefaultBrowserSample ? loadBrowserSampleOnce() : this.standalone.load(),
      this.liveGate.probeInitial(),
      this.replayLoader.load(),
    ]);

    const gateMode: GateConnectionMode = gateOutcome.mode;
    const isConnected = gateOutcome.mode === 'live_connected';

    const config =
      gateOutcome.mode === 'standalone_sample'
        ? sample.sandboxDoc.config
        : gateOutcome.config;
    const sandbox = isConnected ? gateOutcome.sandbox : sample.sandboxDoc.sandbox;
    const actions = isConnected ? gateOutcome.actions : sample.sandboxDoc.actions;
    const ledgerEntries = isConnected
      ? gateOutcome.entries
      : sample.sandboxDoc.ledger_entries;
    const receipts = isConnected ? gateOutcome.receipts : sample.sandboxDoc.receipts;
    const totals = isConnected ? gateOutcome.totals : sample.sandboxDoc.totals;
    const foldState = isConnected ? gateOutcome.foldState : sample.foldState;

    let replayMode: ReplayConnectionMode;
    let replayDataset: ReplayDataset | null;
    let replayError: string | null = null;

    if (replayOutcome.status === 'verified_remote' || replayOutcome.status === 'verified_mock') {
      replayMode = replayOutcome.status;
      replayDataset = replayOutcome.dataset;
    } else if (replayOutcome.status === 'integrity_error') {
      replayMode = 'integrity_error';
      replayDataset = null;
      replayError = replayOutcome.error;
    } else {
      replayMode = 'standalone_sample';
      replayDataset = sample.replayDataset;
    }

    const mutationsEnabled = isConnected && sandbox.admission === 'open' && !foldState.halted;
    const mutationDisabledReason = mutationsEnabled
      ? null
      : gateMode === 'live_connected'
        ? foldState.halted
          ? 'Event stream fold halted — reload or reconnect before mutating proposals'
          : `Sandbox generation ${sandbox.generation} admission is ${sandbox.admission} — mutations disabled`
        : gateMode === 'unauthenticated_seed'
          ? 'Connect live sandbox before approving, rejecting, or resetting proposals'
          : STANDALONE_BANNER_TEXT;

    const creditedByLine = new Map<string, number>();
    if (isConnected) {
      for (const entry of ledgerEntries) {
        creditedByLine.set(
          entry.line_id,
          (creditedByLine.get(entry.line_id) ?? 0) + entry.amount_cents,
        );
      }
    }
    const orderLines = isConnected
      ? sample.sandboxDoc.order_lines.map((ln) => ({
          ...ln,
          credited_cents: creditedByLine.get(ln.line_id) ?? 0,
        }))
      : sample.sandboxDoc.order_lines;

    return {
      gateMode,
      replayMode,
      replayError,
      standaloneBannerVisible: gateMode === 'standalone_sample',
      standaloneBannerText: STANDALONE_BANNER_TEXT,
      mutationsEnabled,
      mutationDisabledReason,
      canConnectLiveSandbox: gateMode === 'unauthenticated_seed',
      gateProvenance: describeGateProvenance(
        gateMode,
        sandbox,
        totals.last_event_seq,
        foldState.halted,
      ),
      replayProvenance: describeReplayProvenance(
        replayMode,
        replayDataset?.recorded_date ?? sample.replayDataset.recorded_date,
      ),
      policySha256: sample.policySha256,
      policyDoc: sample.policyDoc,
      config,
      sandbox,
      seedSha256: sample.sandboxDoc.seed.sha256,
      accounts: sample.sandboxDoc.accounts,
      orderLines,
      actions,
      ledgerEntries,
      receipts,
      totals,
      foldState,
      replayDataset,
    };
  }
}
