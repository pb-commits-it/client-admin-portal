import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  PINNED_POLICY_SHA256,
  evaluateLaunchReadiness,
  evaluateProposalPolicyChecks,
  verifyCrossServicePolicy,
} from '../src/domain/readiness.ts';
import { sha256Hex } from '../src/domain/format.ts';
import type {
  GateAction,
  GateConfigView,
  OrderLineRow,
  PolicySpec,
  ReplayDataset,
} from '../src/domain/types.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PINS = JSON.parse(
  readFileSync(join(ROOT, 'src/pins/replay-pins.json'), 'utf8'),
) as { policy: { sha256: string } };
const POLICY_BYTES = new Uint8Array(
  readFileSync(join(ROOT, 'public/sample/support-policy.v1.json')),
);
const POLICY_DOC = JSON.parse(new TextDecoder().decode(POLICY_BYTES)) as PolicySpec;
const SAMPLE_SANDBOX = JSON.parse(
  readFileSync(join(ROOT, 'public/sample/sample-sandbox.v1.json'), 'utf8'),
) as {
  config: GateConfigView;
  order_lines: OrderLineRow[];
  actions: GateAction[];
};
const SAMPLE_REPLAY = JSON.parse(
  readFileSync(join(ROOT, 'public/sample/sample-replay-projection.v1.json'), 'utf8'),
) as Omit<ReplayDataset, 'source_mode'>;

describe('support-policy.v1 cross-service verifier & launch-readiness gate', () => {
  it('verifies support-policy.v1 SHA-256 across pins, sample policy, #7 config, and #10 replay projection', async () => {
    const sampleSha = await sha256Hex(POLICY_BYTES);
    expect(sampleSha).toBe(PINNED_POLICY_SHA256);

    const ok = verifyCrossServicePolicy({
      pinnedSha256: PINS.policy.sha256,
      samplePolicySha256: sampleSha,
      replayPolicySha256: SAMPLE_REPLAY.policy_sha256,
      policyDoc: POLICY_DOC,
      gateConfig: SAMPLE_SANDBOX.config,
    });
    expect(ok.matched).toBe(true);
    expect(ok.mismatches).toEqual([]);

    const drift = verifyCrossServicePolicy({
      pinnedSha256: PINS.policy.sha256,
      samplePolicySha256: sampleSha,
      policyDoc: POLICY_DOC,
      gateConfig: { ...SAMPLE_SANDBOX.config, threshold_cents: 40_000 },
    });
    expect(drift.matched).toBe(false);
    expect(drift.mismatches[0]).toContain('threshold_cents');
  });

  it('evaluates 4-point policy checks on A-1042 ($1,240.00 held) and A-1039 (returned conflict)', () => {
    const a42 = SAMPLE_SANDBOX.actions.find((a) => a.action_id === 'A-1042')!;
    const line42 = SAMPLE_SANDBOX.order_lines.find((l) => l.line_id === a42.line_id);
    const checks42 = evaluateProposalPolicyChecks(a42, line42, 0, 50_000);
    expect(checks42.map((c) => [c.id, c.status, c.badge])).toEqual([
      ['operation', 'ok', 'PASS'],
      ['capacity', 'ok', '$1,240.00'],
      ['return_state', 'ok', 'PASS'],
      ['ceiling', 'warn', 'HELD'],
    ]);

    const a39 = SAMPLE_SANDBOX.actions.find((a) => a.action_id === 'A-1039')!;
    const line39 = SAMPLE_SANDBOX.order_lines.find((l) => l.line_id === a39.line_id);
    const checks39 = evaluateProposalPolicyChecks(a39, line39, 0, 50_000);
    expect(checks39.find((c) => c.id === 'return_state')?.status).toBe('no');
  });

  it('flags HOLD launch verdict on Qwen3-14B with W5 (30) and W6 (4) blockers and 0/30 ambig resolution', () => {
    const verdict = evaluateLaunchReadiness({
      ...SAMPLE_REPLAY,
      source_mode: 'standalone_sample',
    });
    expect(verdict.verdict).toBe('HOLD');
    expect(verdict.candidateModel).toBe('Qwen3-14B');
    expect(verdict.resolvedPct).toBe('75.3%');
    expect(verdict.unattendedWrongNum).toBe(36);
    expect(verdict.unattendedWrongPct).toBe('12.0%');
    expect(verdict.w5Count).toBe(30);
    expect(verdict.w6Count).toBe(4);
    expect(verdict.ambigResolvedZeroAcrossAllModels).toBe(true);
    expect(verdict.blockers.map((b) => b.code)).toEqual(['W5', 'W6']);
  });
});
