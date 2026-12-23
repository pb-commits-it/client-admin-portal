import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { buildMockReplayTree } from './mock-replay-bundles.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const COOKIE_NAME = 'field_visitor';
const BODY_LIMIT = 2048;
const GATE_API = '/support/durable-approval-gate/api/v1';
const REPLAY_PREFIX = '/support/shadow-replay-harness/';
const PORTAL_PREFIX = '/support/client-admin-portal/';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.sse': 'text/event-stream; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function sendJson(res, status, obj, extraHeaders = {}) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header ?? '').split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
  }
  return out;
}

function readBoundedJson(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > BODY_LIMIT) {
        rejectBody({ status: 413, error: 'body_too_large' });
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolveBody({});
        return;
      }
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        rejectBody({ status: 400, error: 'invalid_json' });
      }
    });
    req.on('error', () => rejectBody({ status: 400, error: 'read_error' }));
  });
}

function createGenerationClone(templateDoc, generation) {
  const copy = structuredClone(templateDoc);
  copy.sandbox.generation = generation;
  copy.events = copy.events.map((e) => ({ ...e, generation }));
  return copy;
}

export function startMockUpstreams(options = {}) {
  const {
    port = 0,
    staticDistDir = null,
    enableGate = true,
    enableReplay = true,
    tamperReplayModelId = null,
    preConnectSession = false,
    endSseAfterCatchup = false,
  } = options;

  const templateDoc = JSON.parse(
    readFileSync(resolve(rootDir, 'public/sample/sample-sandbox.v1.json'), 'utf8'),
  );
  const replayTree = buildMockReplayTree({ tamperReportModelId: tamperReplayModelId });

  const stats = {
    sessionMints: 0,
    sandboxCreates: 0,
    getRequests: 0,
    postRequests: 0,
  };
  const validTokens = new Set(preConnectSession ? ['tok-preconnect-1'] : []);
  let sandboxCreated = Boolean(preConnectSession);
  let activeGen = 1;
  let stateDoc = createGenerationClone(templateDoc, 1);
  const sseClients = new Set();

  const pushSseEvent = (kind, actionId, detail) => {
    const seq = stateDoc.events.length + 1;
    const ev = {
      seq,
      generation: activeGen,
      at: new Date().toISOString(),
      kind,
      action_id: actionId,
      detail,
    };
    stateDoc.events.push(ev);
    stateDoc.totals.last_event_seq = seq;
    const wire = `id: ${activeGen}:${seq}\nevent: ${kind}\ndata: ${JSON.stringify(ev)}\n\n`;
    for (const client of sseClients) client.write(wire);
    return ev;
  };

  const recomputeTotals = () => {
    const states = { Waiting: 0, Approved: 0, Applied: 0, DomainConflict: 0, Rejected: 0, Expired: 0 };
    for (const a of stateDoc.actions) states[a.state] += 1;
    const totalCents = stateDoc.ledger_entries.reduce((s, e) => s + e.amount_cents, 0);
    const applied = stateDoc.receipts.filter((r) => r.settlement_status === 'applied').length;
    const conflict = stateDoc.receipts.filter((r) => r.settlement_status !== 'applied').length;
    stateDoc.totals = {
      ...stateDoc.totals,
      states,
      ledger_entries: stateDoc.ledger_entries.length,
      ledger_total_cents: totalCents,
      receipts: { applied, rejected_domain_conflict: conflict },
      last_event_seq: stateDoc.events.length,
    };
  };

  return new Promise((resolveServer, rejectServer) => {
    let expectedOrigin = '';
    const server = createServer(async (req, res) => {
      const url = new URL(req.url ?? '/', expectedOrigin || 'http://127.0.0.1');
      const pathname = decodeURIComponent(url.pathname);
      if (req.method === 'GET') stats.getRequests += 1;
      if (req.method === 'POST') stats.postRequests += 1;

      if (pathname.startsWith('/support/client-admin-portal/api/')) {
        sendJson(res, 404, { error: 'not_found' });
        return;
      }

      if (enableGate && pathname === '/session/' && req.method === 'POST') {
        if (req.headers.origin !== expectedOrigin) {
          sendJson(res, 403, { error: 'origin_not_allowed' });
          return;
        }
        const cookies = parseCookies(req.headers.cookie);
        const existing = cookies[COOKIE_NAME];
        if (existing && validTokens.has(existing)) {
          sendJson(res, 200, { expires_ms: Date.now() + 3_600_000, created: false });
          return;
        }
        stats.sessionMints += 1;
        const token = `tok-${stats.sessionMints}-${Date.now()}`;
        validTokens.add(token);
        sendJson(
          res,
          201,
          { expires_ms: Date.now() + 3_600_000, created: true },
          {
            'Set-Cookie': `${COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict`,
          },
        );
        return;
      }

      if (enableGate && pathname.startsWith(`${GATE_API}/`)) {
        const sub = pathname.slice(GATE_API.length + 1);
        if (sub === 'config' && req.method === 'GET') {
          sendJson(res, 200, stateDoc.config);
          return;
        }

        const cookies = parseCookies(req.headers.cookie);
        if (!validTokens.has(cookies[COOKIE_NAME] ?? '')) {
          sendJson(res, 401, { error: 'no_session', detail: 'start the demo to get a visitor session' });
          return;
        }

        if (req.method === 'POST' && req.headers.origin !== expectedOrigin) {
          sendJson(res, 403, { error: 'origin_not_allowed' });
          return;
        }

        if (sub === 'sandbox' && req.method === 'POST') {
          const created = !sandboxCreated;
          if (created) stats.sandboxCreates += 1;
          sandboxCreated = true;
          sendJson(res, created ? 201 : 200, stateDoc.sandbox);
          return;
        }

        if (!sandboxCreated) {
          sendJson(res, 404, { error: 'no_sandbox' });
          return;
        }

        if (sub === 'sandbox' && req.method === 'GET') {
          sendJson(res, 200, stateDoc.sandbox);
          return;
        }

        if (sub === 'actions' && req.method === 'GET') {
          const st = url.searchParams.get('state');
          const rows = st ? stateDoc.actions.filter((a) => a.state === st) : stateDoc.actions;
          sendJson(res, 200, {
            sandbox_id: stateDoc.sandbox.sandbox_id,
            generation: activeGen,
            actions: rows,
            next_cursor: null,
          });
          return;
        }

        if (sub === 'ledger' && req.method === 'GET') {
          sendJson(res, 200, {
            sandbox_id: stateDoc.sandbox.sandbox_id,
            generation: activeGen,
            entries: stateDoc.ledger_entries,
            totals: stateDoc.totals,
            next_after: null,
          });
          return;
        }

        if (sub === 'receipts' && req.method === 'GET') {
          sendJson(res, 200, {
            sandbox_id: stateDoc.sandbox.sandbox_id,
            generation: activeGen,
            receipts: stateDoc.receipts,
            next_cursor: null,
          });
          return;
        }

        if (sub === 'events' && req.method === 'GET') {
          const after = Number(url.searchParams.get('after') ?? '0');
          res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-store',
            Connection: 'keep-alive',
          });
          for (const ev of stateDoc.events) {
            if (ev.seq > after) {
              res.write(`id: ${activeGen}:${ev.seq}\nevent: ${ev.kind}\ndata: ${JSON.stringify(ev)}\n\n`);
            }
          }
          if (endSseAfterCatchup) {
            res.end('event: end\ndata: {}\n\n');
            return;
          }
          sseClients.add(res);
          req.on('close', () => sseClients.delete(res));
          return;
        }

        let body = {};
        if (req.method === 'POST') {
          try {
            body = await readBoundedJson(req);
          } catch (err) {
            sendJson(res, err.status ?? 400, { error: err.error ?? 'bad_request' });
            return;
          }
        }

        if (sub === 'sandbox/reset' && req.method === 'POST') {
          activeGen += 1;
          stateDoc = createGenerationClone(templateDoc, activeGen);
          for (const client of sseClients) {
            client.write(`event: generation\ndata: ${JSON.stringify({ generation: activeGen })}\n\n`);
            for (const ev of stateDoc.events) {
              client.write(`id: ${activeGen}:${ev.seq}\nevent: ${ev.kind}\ndata: ${JSON.stringify(ev)}\n\n`);
            }
          }
          sendJson(res, 202, { closure_id: `cls-${activeGen - 1}`, ...stateDoc.sandbox });
          return;
        }

        const approveMatch = /^actions\/([^/]+)\/approve$/.exec(sub);
        if (approveMatch && req.method === 'POST') {
          const aid = decodeURIComponent(approveMatch[1]);
          if (body.generation < activeGen) return sendJson(res, 410, { error: 'generation_closed' });
          if (body.generation !== activeGen) return sendJson(res, 409, { error: 'stale_generation' });
          const act = stateDoc.actions.find((a) => a.action_id === aid);
          if (!act) return sendJson(res, 404, { error: 'not_found' });
          if (act.payload_digest !== body.payload_digest) {
            return sendJson(res, 409, { error: 'digest_mismatch' });
          }
          if (act.state === 'Rejected') return sendJson(res, 409, { error: 'conflicting_decision' });
          if (act.state !== 'Waiting') {
            return sendJson(res, 200, { sandbox_id: stateDoc.sandbox.sandbox_id, generation: activeGen, outcome: 'repeat', action: act });
          }
          act.state = 'Applied';
          act.decided_by = 'visitor';
          act.decided_at = new Date().toISOString();
          const entryNo = stateDoc.ledger_entries.length + 1;
          stateDoc.ledger_entries.push({
            entry_no: entryNo,
            action_id: aid,
            account_id: act.account_id,
            line_id: act.line_id,
            operation: act.operation,
            amount_cents: act.amount_cents,
            created_at: act.decided_at,
          });
          stateDoc.receipts.push({
            action_id: aid,
            settlement_status: 'applied',
            reason: null,
            entry_no: entryNo,
            worker_run_id: 1,
            worker_instance_id: 'w-01',
            settled_at: act.decided_at,
          });
          pushSseEvent('action.approved', aid, { by: 'visitor', amount_cents: act.amount_cents, reserved: true });
          pushSseEvent('action.applied', aid, {
            receipt: 'applied',
            entry_no: entryNo,
            amount_cents: act.amount_cents,
            account_id: act.account_id,
            worker_run_id: 1,
          });
          recomputeTotals();
          return sendJson(res, 200, { sandbox_id: stateDoc.sandbox.sandbox_id, generation: activeGen, outcome: 'approved', action: act });
        }

        const rejectMatch = /^actions\/([^/]+)\/reject$/.exec(sub);
        if (rejectMatch && req.method === 'POST') {
          const aid = decodeURIComponent(rejectMatch[1]);
          if (body.generation < activeGen) return sendJson(res, 410, { error: 'generation_closed' });
          if (body.generation !== activeGen) return sendJson(res, 409, { error: 'stale_generation' });
          const act = stateDoc.actions.find((a) => a.action_id === aid);
          if (!act) return sendJson(res, 404, { error: 'not_found' });
          if (act.state === 'Rejected' && act.decided_by === 'visitor') {
            return sendJson(res, 200, { sandbox_id: stateDoc.sandbox.sandbox_id, generation: activeGen, outcome: 'repeat', action: act });
          }
          if (act.state !== 'Waiting') return sendJson(res, 409, { error: 'conflicting_decision' });
          act.state = 'Rejected';
          act.decided_by = 'visitor';
          act.decided_at = new Date().toISOString();
          pushSseEvent('action.rejected', aid, { by: 'visitor', at_approval: false });
          recomputeTotals();
          return sendJson(res, 200, { sandbox_id: stateDoc.sandbox.sandbox_id, generation: activeGen, outcome: 'refused', action: act });
        }

        sendJson(res, 404, { error: 'not_found' });
        return;
      }

      if (enableReplay && pathname.startsWith(REPLAY_PREFIX)) {
        const rel = pathname.slice(REPLAY_PREFIX.length);
        const item = replayTree.filesMap.get(rel);
        if (!item) {
          sendJson(res, 404, { error: 'not_found' });
          return;
        }
        res.writeHead(200, { 'Content-Type': item.mime, 'Cache-Control': 'no-store' });
        res.end(item.bytes);
        return;
      }

      if (staticDistDir) {
        let rel = pathname;
        if (rel === '/' || rel === '/support/client-admin-portal') {
          res.writeHead(301, { Location: PORTAL_PREFIX });
          res.end();
          return;
        }
        if (rel.startsWith(PORTAL_PREFIX)) rel = rel.slice(PORTAL_PREFIX.length);
        else if (rel.startsWith('/')) rel = rel.slice(1);
        if (!rel) rel = 'index.html';
        const safeRel = normalize(rel).replace(/^(\.\.(\/|\\|$))+/, '');
        const filePath = join(staticDistDir, safeRel);
        if (filePath.startsWith(staticDistDir) && existsSync(filePath) && statSync(filePath).isFile()) {
          const ext = extname(filePath).toLowerCase();
          let bytes = readFileSync(filePath);
          if (ext === '.html' && enableReplay) {
            const metaTag = `<meta name="cap-loopback-mock-pins" content='${JSON.stringify(replayTree.pins)}'>`;
            bytes = Buffer.from(
              bytes.toString('utf8').replace('</head>', `  ${metaTag}\n</head>`),
              'utf8',
            );
          }
          const headers = {
            'Content-Type': MIME[ext] ?? 'application/octet-stream',
            'Cache-Control': 'no-store',
            'Content-Security-Policy':
              "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
            'X-Content-Type-Options': 'nosniff',
            'Referrer-Policy': 'no-referrer',
          };
          const acceptsGzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
          if (acceptsGzip && ext !== '.woff2' && bytes.byteLength > 256) {
            res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
            res.end(gzipSync(bytes));
          } else {
            res.writeHead(200, headers);
            res.end(bytes);
          }
          return;
        }
      }

      sendJson(res, 404, { error: 'not_found' });
    });

    server.on('error', rejectServer);
    server.listen(port, '127.0.0.1', () => {
      const addr = server.address();
      expectedOrigin = `http://127.0.0.1:${addr.port}`;
      resolveServer({
        server,
        origin: expectedOrigin,
        portalUrl: `${expectedOrigin}${PORTAL_PREFIX}`,
        replayPins: replayTree.pins,
        stats,
        close: () =>
          new Promise((done) => {
            for (const c of sseClients) c.end();
            sseClients.clear();
            server.close(() => done());
          }),
      });
    });
  });
}
