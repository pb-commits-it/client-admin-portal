import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_REPLAY_PINS,
  VerifiedReplayLoader,
  type ReplayPinsSpec,
} from '../src/adapters/replay-loader.ts';
import { startMockUpstreams } from '../tools/mock-upstreams.mjs';

describe('VerifiedReplayLoader WebCrypto SHA-256 & allowlist verification', () => {
  const running: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (running.length > 0) {
      await running.pop()!.close();
    }
  });

  it('pins the exact Project 10 recorded bundle, comparison, commitment, and policy SHA-256 trust roots', () => {
    expect(DEFAULT_REPLAY_PINS.comparison.sha256).toBe(
      '326098f2394771b532199442a085d50685d939209fee141e7048b3473f2c2c39',
    );
    expect(DEFAULT_REPLAY_PINS.commitments.sha256).toBe(
      '7681f8557dffec8b479b587a6ce7300062c22bfb213ca02c3fb32b747464881f',
    );
    expect(DEFAULT_REPLAY_PINS.policy.sha256).toBe(
      '26c4399f7ccf2b47cc7e509ffcc37d9e20f37888f7af7b194c0b23a68373f195',
    );
    expect(DEFAULT_REPLAY_PINS.models.map((m) => [m.model_id, m.manifest_sha256])).toEqual([
      [
        'Qwen3-14B',
        '27f381008b36600216b47896da23775a8f3b2afd8ec53cc978714afe62fa494b',
      ],
      [
        'Mistral-Nemo-Instruct-2407',
        '4762b6ed6dc9d7e88365cb8648f6521f9bd7763660e518adccb60b1a996e3d5d',
      ],
      [
        'Qwen3-8B',
        '236da7c002d0cd3f03c1938a92e70f956d369e8fd185727b11806da40d405cbb',
      ],
    ]);
  });

  it('verifies release.json, manifest.json, reports, traces, and body refs via WebCrypto and refuses unlisted paths pre-fetch', async () => {
    const upstream = await startMockUpstreams();
    running.push(upstream);

    const requestedUrls: string[] = [];
    const trackedFetch: typeof fetch = (input, init) => {
      requestedUrls.push(String(input));
      return fetch(input, init);
    };

    const loader = new VerifiedReplayLoader({
      origin: upstream.origin,
      pins: upstream.replayPins as unknown as ReplayPinsSpec,
      fetchFn: trackedFetch,
    });
    const out = await loader.load();
    expect(out.status).toBe('verified_mock');
    if (out.status !== 'verified_mock') throw new Error('expected verified_mock');

    const mockPins = upstream.replayPins as unknown as ReplayPinsSpec;
    expect(out.dataset.source_mode).toBe('verified_mock');
    expect(out.dataset.comparison_sha256).toBe(mockPins.comparison.sha256);
    expect(out.dataset.commitments_sha256).toBe(mockPins.commitments.sha256);
    expect(out.dataset.models[0].manifest_sha256).toBe(
      mockPins.models[0].manifest_sha256,
    );
    expect(out.dataset.models[0].manifest_sha256).not.toBe(
      DEFAULT_REPLAY_PINS.models[0].manifest_sha256,
    );

    expect(out.dataset.models).toHaveLength(3);
    expect(out.dataset.featured_traces.map((t) => t.ticket_id)).toContain('T-0251');

    const q14 = out.bundles.get('Qwen3-14B')!;
    const t251 = out.dataset.featured_traces.find((t) => t.ticket_id === 'T-0251')!;
    const bodyBytes = await q14.readListedBytes(t251.body_refs[0]);
    expect(bodyBytes.byteLength).toBeGreaterThan(10);

    const beforeCount = requestedUrls.length;
    await expect(
      q14.readListedBytes('bodies/unlisted-evil-file.json'),
    ).rejects.toThrow(/Refusing to fetch unlisted bundle path/);
    expect(requestedUrls.length).toBe(beforeCount);
  });

  it('rejects a 1-byte tampered HTTP 200 bundle report with integrity_error (never silent fallback)', async () => {
    const tampered = await startMockUpstreams({ tamperReplayModelId: 'Qwen3-14B' });
    running.push(tampered);

    const loader = new VerifiedReplayLoader({
      origin: tampered.origin,
      pins: tampered.replayPins as unknown as ReplayPinsSpec,
    });
    const out = await loader.load();
    expect(out.status).toBe('integrity_error');
    if (out.status !== 'integrity_error') throw new Error('expected integrity_error');
    expect(out.error).toContain('SHA-256 mismatch');
  });
});
