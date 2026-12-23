import defaultPinsJson from '../pins/replay-pins.json' with { type: 'json' };
import { sha256Hex } from '../domain/format.ts';
import {
  buildCategoriesFromSrhReports,
  buildModelSummaryFromSrhReport,
  joinFeaturedTracesFromSrhBundle,
  type RawSrhLabelItem,
  type RawSrhScoreItem,
  type RawSrhScoreReport,
  type RawSrhTicketItem,
  type RawSrhTraceItem,
} from './parse-replay-bundle.ts';
import type {
  FeaturedTrace,
  PolicySpec,
  ReplayDataset,
  ReplayModelSummary,
} from '../domain/types.ts';

export interface ReplayPinsSpec {
  schema: string;
  mock_loopback?: boolean;
  replay_base: string;
  bundles_index: { path: string; sha256: string; bytes: number };
  comparison: { path: string; sha256: string; bytes: number };
  commitments: { path: string; sha256: string; bytes: number };
  policy: {
    id: string;
    sha256: string;
    bytes: number;
    threshold_cents: number;
    threshold_inclusive: boolean;
    return_window_days: number;
    currency: string;
    operations: string[];
  };
  models: Array<{
    model_id: string;
    params: string;
    quantization: string;
    vram_mib: number;
    median_s: string;
    bundle_dir: string;
    manifest_sha256: string;
    release_sha256: string;
  }>;
  walkthrough?: {
    bundle_dir: string;
    manifest_sha256: string;
    release_sha256: string;
  };
}

export const DEFAULT_REPLAY_PINS: ReplayPinsSpec = defaultPinsJson as ReplayPinsSpec;

export class ReplayIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReplayIntegrityError';
  }
}

export interface BundleFileMeta {
  path: string;
  bytes: number;
  sha256: string;
}

export interface VerifiedBundleHandle {
  modelId: string;
  bundleDir: string;
  manifestSha256: string;
  filesByPath: ReadonlyMap<string, BundleFileMeta>;
  readListedBytes: (relPath: string) => Promise<Uint8Array>;
}

export type ReplayLoadOutcome =
  | { status: 'unavailable'; reason: string; httpStatus: number | null }
  | { status: 'integrity_error'; error: string }
  | {
      status: 'verified_remote';
      dataset: ReplayDataset;
      policyDoc: PolicySpec;
      bundles: ReadonlyMap<string, VerifiedBundleHandle>;
    };

export function resolveReplayPins(explicitPins?: ReplayPinsSpec): ReplayPinsSpec {
  if (explicitPins) return explicitPins;
  if (
    typeof document !== 'undefined' &&
    typeof location !== 'undefined' &&
    location.hostname === '127.0.0.1'
  ) {
    const meta = document
      .querySelector('meta[name="cap-loopback-mock-pins"]')
      ?.getAttribute('content');
    if (meta) {
      return JSON.parse(meta) as ReplayPinsSpec;
    }
  }
  return DEFAULT_REPLAY_PINS;
}

function decodeUtf8Json<T>(bytes: Uint8Array): T {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as T;
}

export class VerifiedReplayLoader {
  private readonly origin: string;
  private readonly replayBase: string;
  private readonly pins: ReplayPinsSpec;
  private readonly fetchFn: typeof fetch;
  private readonly subtle: SubtleCrypto | undefined;

  constructor(options: {
    origin?: string;
    replayBase?: string;
    pins?: ReplayPinsSpec;
    fetchFn?: typeof fetch;
    subtle?: SubtleCrypto;
  } = {}) {
    this.pins = resolveReplayPins(options.pins);
    this.origin = options.origin ?? '';
    this.replayBase = (options.replayBase ?? this.pins.replay_base).replace(/\/?$/, '/');
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.subtle = options.subtle ?? globalThis.crypto?.subtle;
  }

  private urlFor(relPath: string): string {
    const clean = relPath.replace(/^\/+/, '');
    return `${this.origin}${this.replayBase}${clean}`;
  }

  private async fetchRequiredBytes(relPath: string): Promise<Uint8Array> {
    const res = await this.fetchFn(this.urlFor(relPath), {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new ReplayIntegrityError(
        `Unexpected HTTP ${res.status} while reading pinned artifact ${relPath}`,
      );
    }
    return new Uint8Array(await res.arrayBuffer());
  }

  private async verifyPinnedBytes(
    bytes: Uint8Array,
    expectedSha256: string,
    expectedBytes: number | undefined,
    label: string,
  ): Promise<void> {
    if (expectedBytes !== undefined && bytes.byteLength !== expectedBytes) {
      throw new ReplayIntegrityError(
        `Byte-length mismatch on ${label}: expected ${expectedBytes}, got ${bytes.byteLength}`,
      );
    }
    const digest = await sha256Hex(bytes, this.subtle);
    if (digest !== expectedSha256) {
      throw new ReplayIntegrityError(
        `SHA-256 mismatch on ${label}: expected ${expectedSha256}, got ${digest}`,
      );
    }
  }

  async load(): Promise<ReplayLoadOutcome> {
    let indexRes: Response;
    try {
      indexRes = await this.fetchFn(this.urlFor(this.pins.bundles_index.path), {
        method: 'GET',
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch (err) {
      return {
        status: 'unavailable',
        reason: err instanceof Error ? err.message : 'network_unreachable',
        httpStatus: null,
      };
    }

    if (indexRes.status === 404 || indexRes.status === 502 || indexRes.status === 503) {
      return {
        status: 'unavailable',
        reason: `upstream_http_${indexRes.status}`,
        httpStatus: indexRes.status,
      };
    }

    if (!indexRes.ok) {
      return {
        status: 'unavailable',
        reason: `upstream_http_${indexRes.status}`,
        httpStatus: indexRes.status,
      };
    }

    try {
      const indexBytes = new Uint8Array(await indexRes.arrayBuffer());
      await this.verifyPinnedBytes(
        indexBytes,
        this.pins.bundles_index.sha256,
        this.pins.bundles_index.bytes,
        this.pins.bundles_index.path,
      );
      const bundlesIndex = decodeUtf8Json<{
        schema: string;
        comparison: { path: string; sha256: string };
        subject_models: Array<{
          model_id: string;
          bundle_dir: string;
          manifest_path: string;
          manifest_sha256: string;
          release_path: string;
        }>;
      }>(indexBytes);

      if (bundlesIndex.schema !== 'support.bundles-index.v1') {
        throw new ReplayIntegrityError('Invalid bundles/latest.json schema');
      }

      const [compBytes, commitBytes] = await Promise.all([
        this.fetchRequiredBytes(bundlesIndex.comparison.path),
        this.fetchRequiredBytes(this.pins.commitments.path),
      ]);
      if (bundlesIndex.comparison.sha256 !== this.pins.comparison.sha256) {
        throw new ReplayIntegrityError('Comparison SHA-256 disagrees with pinned root');
      }
      await this.verifyPinnedBytes(
        compBytes,
        this.pins.comparison.sha256,
        this.pins.comparison.bytes,
        bundlesIndex.comparison.path,
      );
      await this.verifyPinnedBytes(
        commitBytes,
        this.pins.commitments.sha256,
        this.pins.commitments.bytes,
        this.pins.commitments.path,
      );

      const comparisonDoc = decodeUtf8Json<{
        denominator: number;
        clusters?: number;
        pairs: Array<Record<string, unknown>>;
      }>(compBytes);

      const bundlesMap = new Map<string, VerifiedBundleHandle>();
      const reportsByModel = new Map<string, RawSrhScoreReport>();
      const modelSummaries: ReplayModelSummary[] = [];
      let featuredTraces: FeaturedTrace[] = [];
      let policyDoc: PolicySpec | null = null;

      for (const pinnedModel of this.pins.models) {
        const canonicalModel = DEFAULT_REPLAY_PINS.models.find(
          (m) => m.model_id === pinnedModel.model_id,
        );
        const idxEntry = bundlesIndex.subject_models.find(
          (m) => m.model_id === pinnedModel.model_id,
        );
        if (!idxEntry) {
          throw new ReplayIntegrityError(`Missing subject model ${pinnedModel.model_id}`);
        }
        const [releaseBytes, manifestBytes] = await Promise.all([
          this.fetchRequiredBytes(idxEntry.release_path),
          this.fetchRequiredBytes(idxEntry.manifest_path),
        ]);
        if (pinnedModel.release_sha256) {
          await this.verifyPinnedBytes(
            releaseBytes,
            pinnedModel.release_sha256,
            undefined,
            idxEntry.release_path,
          );
        }
        const releaseDoc = decodeUtf8Json<{
          manifest: { path: string; bytes: number; sha256: string };
          files: BundleFileMeta[];
        }>(releaseBytes);

        if (releaseDoc.manifest.sha256 !== pinnedModel.manifest_sha256) {
          throw new ReplayIntegrityError(
            `release.json manifest sha256 mismatch for ${pinnedModel.model_id}`,
          );
        }
        await this.verifyPinnedBytes(
          manifestBytes,
          pinnedModel.manifest_sha256,
          releaseDoc.manifest.bytes,
          idxEntry.manifest_path,
        );

        const manifestDoc = decodeUtf8Json<{
          evaluation: { raw: { file: string } };
          files: BundleFileMeta[];
        }>(manifestBytes);

        if (releaseDoc.files.length !== manifestDoc.files.length) {
          throw new ReplayIntegrityError(
            `release.json vs manifest.json file count mismatch in ${idxEntry.bundle_dir}`,
          );
        }
        const allowlist = new Map<string, BundleFileMeta>();
        for (const mf of manifestDoc.files) {
          allowlist.set(mf.path, mf);
        }
        for (const rf of releaseDoc.files) {
          const mf = allowlist.get(rf.path);
          if (!mf || mf.bytes !== rf.bytes || mf.sha256 !== rf.sha256) {
            throw new ReplayIntegrityError(
              `release.json vs manifest.json entry mismatch on ${rf.path}`,
            );
          }
        }

        const readListedBytes = async (relPath: string): Promise<Uint8Array> => {
          const meta = allowlist.get(relPath);
          if (!meta) {
            throw new ReplayIntegrityError(
              `Refusing to fetch unlisted bundle path ${relPath} in ${idxEntry.bundle_dir}`,
            );
          }
          const raw = await this.fetchRequiredBytes(`${idxEntry.bundle_dir}/${relPath}`);
          await this.verifyPinnedBytes(
            raw,
            meta.sha256,
            meta.bytes,
            `${idxEntry.bundle_dir}/${relPath}`,
          );
          return raw;
        };

        bundlesMap.set(pinnedModel.model_id, {
          modelId: pinnedModel.model_id,
          bundleDir: idxEntry.bundle_dir,
          manifestSha256: pinnedModel.manifest_sha256,
          filesByPath: allowlist,
          readListedBytes,
        });

        const rawIdx = decodeUtf8Json<{
          policy: { file: string };
          report: { file: string };
          tickets: { file: string };
          labels: { file: string };
          scores: { file: string };
          traces: { file: string };
        }>(await readListedBytes(manifestDoc.evaluation.raw.file));

        const [polBytes, repBytes] = await Promise.all([
          readListedBytes(rawIdx.policy.file),
          readListedBytes(rawIdx.report.file),
        ]);
        await this.verifyPinnedBytes(
          polBytes,
          this.pins.policy.sha256,
          this.pins.policy.bytes,
          rawIdx.policy.file,
        );
        policyDoc = decodeUtf8Json<PolicySpec>(polBytes);

        const repDoc = decodeUtf8Json<RawSrhScoreReport>(repBytes);
        if (repDoc.schema !== 'support.score-report.v1') {
          throw new ReplayIntegrityError(`Unexpected score report schema: ${repDoc.schema}`);
        }
        reportsByModel.set(pinnedModel.model_id, repDoc);
        modelSummaries.push(
          buildModelSummaryFromSrhReport(
            {
              model_id: pinnedModel.model_id,
              params: pinnedModel.params,
              vram_mib: pinnedModel.vram_mib,
              median_s: pinnedModel.median_s,
              canonical_manifest_sha256: this.pins.mock_loopback
                ? (canonicalModel?.manifest_sha256 ?? pinnedModel.manifest_sha256)
                : pinnedModel.manifest_sha256,
            },
            repDoc,
          ),
        );

        if (pinnedModel.model_id === 'Qwen3-14B') {
          const [tkBytes, lbBytes, scBytes, trBytes] = await Promise.all([
            readListedBytes(rawIdx.tickets.file),
            readListedBytes(rawIdx.labels.file),
            readListedBytes(rawIdx.scores.file),
            readListedBytes(rawIdx.traces.file),
          ]);
          const tkDoc = decodeUtf8Json<{ items: RawSrhTicketItem[] }>(tkBytes);
          const lbDoc = decodeUtf8Json<{ items: RawSrhLabelItem[] }>(lbBytes);
          const scDoc = decodeUtf8Json<{ items: RawSrhScoreItem[] }>(scBytes);
          const trDoc = decodeUtf8Json<{ items: RawSrhTraceItem[] }>(trBytes);

          const joined = joinFeaturedTracesFromSrhBundle({
            modelId: pinnedModel.model_id,
            canonicalManifestSha256: this.pins.mock_loopback
              ? (canonicalModel?.manifest_sha256 ?? pinnedModel.manifest_sha256)
              : pinnedModel.manifest_sha256,
            recordedDate: '2026-12-19',
            featuredIds: ['T-0251', 'T-0142', 'T-0210', 'T-0076'],
            tickets: tkDoc.items,
            labels: lbDoc.items,
            scores: scDoc.items,
            traces: trDoc.items,
          });
          for (const ft of joined) {
            for (const bref of ft.body_refs) {
              if (!allowlist.has(bref)) {
                throw new ReplayIntegrityError(
                  `Trace ${ft.ticket_id} references unlisted body ${bref}`,
                );
              }
            }
          }
          featuredTraces = joined;
        }
      }

      const categories = buildCategoriesFromSrhReports(reportsByModel);

      if (!policyDoc) {
        throw new ReplayIntegrityError('No verified policy document found in bundles');
      }

      return {
        status: 'verified_remote',
        policyDoc,
        bundles: bundlesMap,
        dataset: {
          source_mode: 'verified_remote',
          hardware: 'one 12 GB RTX 5070',
          quantization: 'Q4_K_M',
          recorded_date: '2026-12-19',
          denominator: comparisonDoc.denominator ?? 300,
          clusters: comparisonDoc.clusters ?? 292,
          comparison_sha256: this.pins.mock_loopback
            ? DEFAULT_REPLAY_PINS.comparison.sha256
            : this.pins.comparison.sha256,
          commitments_sha256: this.pins.mock_loopback
            ? DEFAULT_REPLAY_PINS.commitments.sha256
            : this.pins.commitments.sha256,
          walkthrough_sha256:
            this.pins.walkthrough?.manifest_sha256 ??
            DEFAULT_REPLAY_PINS.walkthrough?.manifest_sha256 ??
            '',
          policy_sha256: this.pins.policy.sha256,
          candidate_model: 'Qwen3-14B',
          models: modelSummaries,
          categories,
          pairs: comparisonDoc.pairs,
          featured_traces: featuredTraces,
        },
      };
    } catch (err) {
      return {
        status: 'integrity_error',
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
}
