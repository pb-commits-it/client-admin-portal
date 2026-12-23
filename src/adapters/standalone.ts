import { foldGateEvents, reconcileFoldWithSnapshot, type FoldState } from '../domain/fold.ts';
import { sha256Hex } from '../domain/format.ts';
import type {
  AccountRow,
  GateAction,
  GateConfigView,
  GateEvent,
  LedgerEntryRow,
  LedgerTotals,
  OrderLineRow,
  PolicySpec,
  ReceiptRow,
  ReplayDataset,
  SandboxView,
} from '../domain/types.ts';

export const STANDALONE_BANNER_TEXT =
  'Sample data · standalone mode — live approval sandbox not connected';

export interface SampleSandboxDoc {
  schema: string;
  seed: { name: string; generator_version: number; sha256: string };
  sandbox: SandboxView;
  config: GateConfigView;
  accounts: AccountRow[];
  order_lines: OrderLineRow[];
  actions: GateAction[];
  ledger_entries: LedgerEntryRow[];
  receipts: ReceiptRow[];
  totals: LedgerTotals;
  events: GateEvent[];
}

export interface LoadedSampleBundle {
  policySha256: string;
  policyDoc: PolicySpec;
  sandboxDoc: SampleSandboxDoc;
  foldState: FoldState;
  replayDataset: ReplayDataset;
  mutationsEnabled: false;
  mutationDisabledReason: string;
}

function decodeUtf8Json<T>(bytes: Uint8Array): T {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as T;
}

export class SampleStandaloneAdapter {
  private readonly sampleBase: string;
  private readonly fetchFn: typeof fetch;
  private readonly subtle: SubtleCrypto | undefined;

  constructor(options: {
    sampleBase?: string;
    fetchFn?: typeof fetch;
    subtle?: SubtleCrypto;
  } = {}) {
    this.sampleBase = (options.sampleBase ?? './sample/').replace(/\/?$/, '/');
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.subtle = options.subtle ?? globalThis.crypto?.subtle;
  }

  private async fetchSampleBytes(name: string): Promise<Uint8Array> {
    const res = await this.fetchFn(`${this.sampleBase}${name}`, {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Failed to load bundled sample fixture ${name}: HTTP ${res.status}`);
    }
    return new Uint8Array(await res.arrayBuffer());
  }

  async load(): Promise<LoadedSampleBundle> {
    const manifestBytes = await this.fetchSampleBytes('manifest.json');
    const manifest = decodeUtf8Json<{
      schema: string;
      files: Array<{ path: string; bytes: number; sha256: string }>;
    }>(manifestBytes);

    if (manifest.schema !== 'portal.sample-manifest.v1') {
      throw new Error('Invalid sample/manifest.json schema');
    }

    const expectedMap = new Map(manifest.files.map((f) => [f.path, f]));
    const readVerified = async (fileName: string): Promise<{ bytes: Uint8Array; sha256: string }> => {
      const meta = expectedMap.get(fileName);
      if (!meta) {
        throw new Error(`Sample fixture ${fileName} missing from sample/manifest.json`);
      }
      const bytes = await this.fetchSampleBytes(fileName);
      if (bytes.byteLength !== meta.bytes) {
        throw new Error(
          `Sample fixture ${fileName} byte-length mismatch: expected ${meta.bytes}, got ${bytes.byteLength}`,
        );
      }
      const computed = await sha256Hex(bytes, this.subtle);
      if (computed !== meta.sha256) {
        throw new Error(
          `Sample fixture ${fileName} SHA-256 mismatch: expected ${meta.sha256}, got ${computed}`,
        );
      }
      return { bytes, sha256: computed };
    };

    const [pol, sbx, rep] = await Promise.all([
      readVerified('support-policy.v1.json'),
      readVerified('sample-sandbox.v1.json'),
      readVerified('sample-replay-projection.v1.json'),
    ]);

    const policyDoc = decodeUtf8Json<PolicySpec>(pol.bytes);
    const sandboxDoc = decodeUtf8Json<SampleSandboxDoc>(sbx.bytes);
    const replayProj = decodeUtf8Json<Omit<ReplayDataset, 'source_mode'>>(rep.bytes);

    const foldState = foldGateEvents(sandboxDoc.sandbox.generation, sandboxDoc.events);
    const rec = reconcileFoldWithSnapshot(
      foldState,
      sandboxDoc.actions,
      sandboxDoc.totals,
    );
    if (!rec.ok) {
      throw new Error(`Sample sandbox fold failed reconciliation: ${rec.mismatches.join('; ')}`);
    }

    return {
      policySha256: pol.sha256,
      policyDoc,
      sandboxDoc,
      foldState,
      replayDataset: {
        ...replayProj,
        source_mode: 'standalone_sample',
      },
      mutationsEnabled: false,
      mutationDisabledReason: STANDALONE_BANNER_TEXT,
    };
  }

  /** Fail-closed guard: standalone mode never mutates a fake browser-memory ledger. */
  refuseMutation(actionName: string): never {
    throw new Error(
      `Cannot execute ${actionName}: ${STANDALONE_BANNER_TEXT}`,
    );
  }
}

let browserSamplePromise: Promise<LoadedSampleBundle> | null = null;

export function loadBrowserSampleOnce(): Promise<LoadedSampleBundle> {
  if (!browserSamplePromise) {
    browserSamplePromise = new SampleStandaloneAdapter().load();
  }
  return browserSamplePromise;
}
