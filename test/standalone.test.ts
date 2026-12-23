import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { PortalAdapterRouter } from '../src/adapters/router.ts';
import type { ReplayPinsSpec } from '../src/adapters/replay-loader.ts';
import { STANDALONE_BANNER_TEXT, SampleStandaloneAdapter } from '../src/adapters/standalone.ts';
import { startMockUpstreams } from '../tools/mock-upstreams.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');

function makeLocalSampleAndUpstreamFetch(upstreamOrigin: string | null): typeof fetch {
  return async (input, init) => {
    const urlStr = String(input);
    if (urlStr.startsWith('./sample/') || urlStr.startsWith('/sample/')) {
      const rel = urlStr.replace(/^\.?\//, '');
      const abs = join(PUBLIC_DIR, rel);
      if (!existsSync(abs)) return new Response('Not found', { status: 404 });
      return new Response(readFileSync(abs), { status: 200 });
    }
    if (!upstreamOrigin) {
      throw new TypeError('Failed to fetch: offline standalone mode');
    }
    const full = urlStr.startsWith('http') ? urlStr : `${upstreamOrigin}${urlStr}`;
    return fetch(full, init);
  };
}

describe('SampleStandaloneAdapter & independent per-panel router degradation', () => {
  const running: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (running.length > 0) {
      await running.pop()!.close();
    }
  });

  it('degrades cleanly in pure offline standalone mode, shows standalone banner, honest provenance strips, and disables mutations', async () => {
    const router = new PortalAdapterRouter({
      fetchFn: makeLocalSampleAndUpstreamFetch(null),
    });
    const state = await router.initialize();
    expect(state.gateMode).toBe('standalone_sample');
    expect(state.replayMode).toBe('standalone_sample');
    expect(state.standaloneBannerVisible).toBe(true);
    expect(state.standaloneBannerText).toBe(STANDALONE_BANNER_TEXT);
    expect(state.mutationsEnabled).toBe(false);
    expect(state.canConnectLiveSandbox).toBe(false);
    expect(state.gateProvenance.headline).toBe('Sample data · standalone mode');
    expect(state.gateProvenance.headline).not.toContain('Sandbox connected');
    expect(state.replayProvenance.headline).toBe(
      'Bundled sample projection · standalone clone',
    );
    expect(state.totals.states.Waiting).toBe(2);
    expect(state.totals.ledger_total_cents).toBe(247_175);

    const standalone = new SampleStandaloneAdapter({
      fetchFn: makeLocalSampleAndUpstreamFetch(null),
    });
    expect(() => standalone.refuseMutation('approve')).toThrow(STANDALONE_BANNER_TEXT);
  });

  it('tracks #7 and #10 independently when only #10 is reachable or when #10 returns tampered HTTP 200 bytes', async () => {
    // Case A: #7 returns 404 (disabled), #10 serves verified remote bundles
    const replayOnly = await startMockUpstreams({ enableGate: false, enableReplay: true });
    running.push(replayOnly);

    const routerA = new PortalAdapterRouter({
      origin: replayOnly.origin,
      replayPins: replayOnly.replayPins as unknown as ReplayPinsSpec,
      fetchFn: makeLocalSampleAndUpstreamFetch(replayOnly.origin),
    });
    const stateA = await routerA.initialize();
    expect(stateA.gateMode).toBe('standalone_sample');
    expect(stateA.standaloneBannerVisible).toBe(true);
    expect(stateA.mutationsEnabled).toBe(false);
    expect(stateA.replayMode).toBe('verified_remote');
    expect(stateA.replayProvenance.headline).toContain('Recorded model runs (2026-12-19)');

    // Case B: #10 returns HTTP 200 with tampered bytes -> fails closed with integrity_error, never masks with sample!
    const tampered = await startMockUpstreams({
      enableGate: true,
      enableReplay: true,
      tamperReplayModelId: 'Qwen3-14B',
    });
    running.push(tampered);

    const routerB = new PortalAdapterRouter({
      origin: tampered.origin,
      replayPins: tampered.replayPins as unknown as ReplayPinsSpec,
      fetchFn: makeLocalSampleAndUpstreamFetch(tampered.origin),
    });
    const stateB = await routerB.initialize();
    expect(stateB.gateMode).toBe('unauthenticated_seed');
    expect(stateB.replayMode).toBe('integrity_error');
    expect(stateB.replayDataset).toBeNull();
    expect(stateB.replayError).toContain('SHA-256 mismatch');
  });
});
