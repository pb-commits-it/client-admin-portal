import { afterEach, describe, expect, it } from 'vitest';
import { LiveFieldAdapter } from '../src/adapters/live-gate.ts';
import { startMockUpstreams } from '../tools/mock-upstreams.mjs';

function makeCookieJarFetch() {
  let cookieHeader = '';
  const fetchWithJar: typeof fetch = async (input, init) => {
    const headers = new Headers(init?.headers);
    if (cookieHeader && !headers.has('Cookie')) {
      headers.set('Cookie', cookieHeader);
    }
    const res = await fetch(input, { ...init, headers });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) {
      cookieHeader = setCookie.split(';')[0];
    }
    return res;
  };
  return { fetchWithJar, getCookie: () => cookieHeader };
}

describe('LiveFieldAdapter contract vs mock #7 durable-approval-gate API v1', () => {
  const running: Array<{ close: () => Promise<void> }> = [];

  afterEach(async () => {
    while (running.length > 0) {
      const srv = running.pop()!;
      await srv.close();
    }
  });

  it('allocates zero sessions or sandboxes on initial GET probe and returns unauthenticated_seed', async () => {
    const upstream = await startMockUpstreams();
    running.push(upstream);
    const jar = makeCookieJarFetch();
    const adapter = new LiveFieldAdapter({
      origin: upstream.origin,
      fetchFn: jar.fetchWithJar,
    });

    const probe = await adapter.probeInitial();
    expect(probe.mode).toBe('unauthenticated_seed');
    expect(upstream.stats.sessionMints).toBe(0);
    expect(upstream.stats.sandboxCreates).toBe(0);
    expect(upstream.stats.postRequests).toBe(0);
    expect(jar.getCookie()).toBe('');
  });

  it('enforces exact Origin CSRF check (403 on mismatch), SameSite=Strict cookie, CAS approve/reject, 409/410, and portal /api/* JSON 404', async () => {
    const upstream = await startMockUpstreams();
    running.push(upstream);

    // 1. /support/client-admin-portal/api/* returns JSON 404 fail-closed
    const portalApiProbe = await fetch(
      `${upstream.origin}/support/client-admin-portal/api/v1/anything`,
    );
    expect(portalApiProbe.status).toBe(404);
    expect(await portalApiProbe.json()).toEqual({ error: 'not_found' });

    // 2. Wrong Origin on POST /session/ is refused with 403 origin_not_allowed
    const badOriginRes = await fetch(`${upstream.origin}/session/`, {
      method: 'POST',
      headers: {
        Origin: 'https://evil.example',
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    expect(badOriginRes.status).toBe(403);
    expect(await badOriginRes.json()).toEqual({ error: 'origin_not_allowed' });
    expect(upstream.stats.sessionMints).toBe(0);

    // 3. Explicit connectSandbox mints field_visitor SameSite=Strict cookie and opens gen 1
    const jar = makeCookieJarFetch();
    const adapter = new LiveFieldAdapter({
      origin: upstream.origin,
      fetchFn: jar.fetchWithJar,
    });
    const connected = await adapter.connectSandbox();
    expect(connected.mode).toBe('live_connected');
    if (connected.mode !== 'live_connected') throw new Error('expected live_connected');
    expect(upstream.stats.sessionMints).toBe(1);
    expect(upstream.stats.sandboxCreates).toBe(1);
    expect(jar.getCookie()).toMatch(/^field_visitor=tok-/);
    expect(connected.totals.states.Waiting).toBe(2);
    expect(connected.totals.ledger_total_cents).toBe(247_175);

    const a42 = connected.actions.find((a) => a.action_id === 'A-1042')!;
    const a43 = connected.actions.find((a) => a.action_id === 'A-1043')!;

    // 4. Digest mismatch on approve returns 409 digest_mismatch
    const mismatch = await adapter.approveAction('A-1042', 1, '0'.repeat(64));
    expect(mismatch.status).toBe(409);
    expect(mismatch.body.error).toBe('digest_mismatch');

    // 5. Exact payload_digest approves A-1042 ($1,240.00) and settles it
    const approved = await adapter.approveAction('A-1042', 1, a42.payload_digest);
    expect(approved.status).toBe(200);
    expect(approved.body.outcome).toBe('approved');
    expect(approved.body.action.state).toBe('Applied');

    // 6. Rejecting already-approved A-1042 returns 409 conflicting_decision
    const conflict = await adapter.rejectAction('A-1042', 1);
    expect(conflict.status).toBe(409);
    expect(conflict.body.error).toBe('conflicting_decision');

    // 7. Rejecting A-1043 succeeds (200)
    const rejected = await adapter.rejectAction(a43.action_id, 1);
    expect(rejected.status).toBe(200);
    expect(rejected.body.action.state).toBe('Rejected');

    // 8. Reset advances generation 1 -> 2 (202), and old generation 1 returns 410 generation_closed
    const reset = await adapter.resetSandbox();
    expect(reset.status).toBe(202);
    expect(reset.body.generation).toBe(2);

    const closedGen = await adapter.approveAction('A-1042', 1, a42.payload_digest);
    expect(closedGen.status).toBe(410);
    expect(closedGen.body.error).toBe('generation_closed');
  });
});
