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
    expect(stateA.replayMode).toBe('verified_mock');
    expect(stateA.replayProvenance.headline).toBe(
      'Loopback mock #10 · synthetic bundles built from sample projection',
    );
    expect(stateA.replayProvenance.badge).toBe('Mock #10');
    expect(stateA.replayProvenance.headline).not.toContain('Recorded model runs');

    // Case A2: Non-mock pins return verified_remote with Recorded model runs strip
    const remotePins = {
      ...(replayOnly.replayPins as unknown as ReplayPinsSpec),
      mock_loopback: false,
    };
    const routerRemote = new PortalAdapterRouter({
      origin: replayOnly.origin,
      replayPins: remotePins,
      fetchFn: makeLocalSampleAndUpstreamFetch(replayOnly.origin),
    });
    const stateRemote = await routerRemote.initialize();
    expect(stateRemote.replayMode).toBe('verified_remote');
    expect(stateRemote.replayProvenance.badge).toBe('Verified #10');
    expect(stateRemote.replayProvenance.headline).toContain('Recorded model runs (2026-12-19)');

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

  it('degrades fail-closed on HTTP 404, 502, and 503 upstream responses with zero POSTs and honest closed-admission reason (L3, L6)', async () => {
    for (const status of [404, 502, 503]) {
      let postCount = 0;
      const statusFetch: typeof fetch = async (input, init) => {
        if ((init?.method ?? 'GET').toUpperCase() === 'POST') postCount += 1;
        const urlStr = String(input);
        if (urlStr.startsWith('./sample/') || urlStr.startsWith('/sample/')) {
          const rel = urlStr.replace(/^\.?\//, '');
          const abs = join(PUBLIC_DIR, rel);
          return new Response(readFileSync(abs), { status: 200 });
        }
        return new Response(JSON.stringify({ error: `upstream_${status}` }), {
          status,
          headers: { 'Content-Type': 'application/json' },
        });
      };
      const router = new PortalAdapterRouter({ fetchFn: statusFetch });
      const st = await router.initialize();
      expect(postCount).toBe(0);
      expect(st.gateMode).toBe('standalone_sample');
      expect(st.replayMode).toBe('standalone_sample');
      expect(st.standaloneBannerVisible).toBe(true);
      expect(st.mutationsEnabled).toBe(false);
    }

    // L3: live_connected with closing admission gives closed-generation reason, never standalone banner text
    const closingFetch: typeof fetch = async (input) => {
      const urlStr = String(input);
      if (urlStr.startsWith('./sample/') || urlStr.startsWith('/sample/')) {
        const rel = urlStr.replace(/^\.?\//, '');
        return new Response(readFileSync(join(PUBLIC_DIR, rel)), { status: 200 });
      }
      if (urlStr.endsWith('/config')) {
        return new Response(
          JSON.stringify({ policy_version: 'v1', threshold_cents: 50000, currency: 'USD', read_only: true, tunables: [] }),
          { status: 200 },
        );
      }
      if (urlStr.endsWith('/sandbox')) {
        return new Response(
          JSON.stringify({
            sandbox_id: 'sbx-closing',
            generation: 1,
            status: 'closing',
            admission: 'closing',
            visitor_deadline: '2026-12-19T15:00:00Z',
            breaker: { failures: 0, opened_at: null },
            lease: null,
            policy: { version: 'v1', threshold_cents: 50000 },
          }),
          { status: 200 },
        );
      }
      if (urlStr.includes('/actions')) {
        return new Response(JSON.stringify({ actions: [], next_cursor: null }), { status: 200 });
      }
      if (urlStr.includes('/ledger')) {
        return new Response(JSON.stringify({ entries: [], totals: null, next_after: null }), { status: 200 });
      }
      if (urlStr.includes('/receipts')) {
        return new Response(JSON.stringify({ receipts: [], next_cursor: null }), { status: 200 });
      }
      return new Response('404', { status: 404 });
    };
    const closingState = await new PortalAdapterRouter({ fetchFn: closingFetch }).initialize();
    expect(closingState.gateMode).toBe('live_connected');
    expect(closingState.mutationsEnabled).toBe(false);
    expect(closingState.mutationDisabledReason).toContain('admission is closing');
    expect(closingState.mutationDisabledReason).not.toBe(STANDALONE_BANNER_TEXT);
  });
});
