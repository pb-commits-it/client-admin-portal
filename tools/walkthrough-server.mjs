import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startMockUpstreams } from './mock-upstreams.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = resolve(rootDir, 'dist');

function parseArgs(argv) {
  let port = Number(process.env.PORT ?? '8712');
  let standalone = false;
  let smoke = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--standalone') standalone = true;
    else if (arg === '--smoke') smoke = true;
    else if (arg === '--port' && argv[i + 1]) {
      port = Number(argv[i + 1]);
      i += 1;
    }
  }
  return { port, standalone, smoke };
}

async function runSmokeTest() {
  const connected = await startMockUpstreams({
    port: 0,
    staticDistDir: distDir,
    enableGate: true,
    enableReplay: true,
  });
  try {
    const htmlRes = await fetch(connected.portalUrl);
    if (htmlRes.status !== 200) throw new Error(`Portal HTML returned ${htmlRes.status}`);
    const html = await htmlRes.text();
    if (!html.includes('Demo · fictional client') || !html.includes('Synthetic data')) {
      throw new Error('Portal HTML missing required Demo / Synthetic plate labels');
    }

    const api404 = await fetch(`${connected.origin}/support/client-admin-portal/api/v1/probe`);
    if (api404.status !== 404) throw new Error(`Expected 404 on portal /api/*, got ${api404.status}`);

    const cfgRes = await fetch(`${connected.origin}/support/durable-approval-gate/api/v1/config`);
    if (cfgRes.status !== 200) throw new Error(`Expected 200 on #7 config, got ${cfgRes.status}`);
    if (connected.stats.sessionMints !== 0) {
      throw new Error('Initial GET allocated a visitor session');
    }

    const mintRes = await fetch(`${connected.origin}/session/`, {
      method: 'POST',
      headers: { Origin: connected.origin, 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (mintRes.status !== 201) throw new Error(`Expected 201 on POST /session/, got ${mintRes.status}`);

    const replayRes = await fetch(`${connected.origin}/support/shadow-replay-harness/bundles/latest.json`);
    if (replayRes.status !== 200) throw new Error(`Expected 200 on #10 bundles/latest.json, got ${replayRes.status}`);
  } finally {
    await connected.close();
  }

  const offline = await startMockUpstreams({
    port: 0,
    staticDistDir: distDir,
    enableGate: false,
    enableReplay: false,
  });
  try {
    const sampleRes = await fetch(`${offline.portalUrl}sample/manifest.json`);
    if (sampleRes.status !== 200) throw new Error(`Expected 200 on sample/manifest.json, got ${sampleRes.status}`);
    const gate404 = await fetch(`${offline.origin}/support/durable-approval-gate/api/v1/config`);
    if (gate404.status !== 404) throw new Error(`Expected 404 on disabled #7, got ${gate404.status}`);
    const replay404 = await fetch(`${offline.origin}/support/shadow-replay-harness/bundles/latest.json`);
    if (replay404.status !== 404) throw new Error(`Expected 404 on disabled #10, got ${replay404.status}`);
  } finally {
    await offline.close();
  }
  process.stdout.write('WALKTHROUGH_SMOKE=PASS\n');
}

async function main() {
  if (!existsSync(resolve(distDir, 'index.html'))) {
    throw new Error('dist/index.html missing; run `npm run build` first.');
  }
  const args = parseArgs(process.argv.slice(2));
  if (args.smoke) {
    await runSmokeTest();
    return;
  }

  const handle = await startMockUpstreams({
    port: args.port,
    staticDistDir: distDir,
    enableGate: !args.standalone,
    enableReplay: !args.standalone,
  });
  const modeLabel = args.standalone
    ? 'standalone sample mode (upstreams offline)'
    : 'connected loopback mock (#7 API v1 + #10 content-addressed bundles)';
  process.stdout.write(
    `client-admin-portal listening on ${handle.portalUrl} [${modeLabel}] (127.0.0.1 only). Ctrl-C stops it.\n`,
  );

  const shutdown = async () => {
    await handle.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  process.stderr.write(`${String(err?.stack ?? err)}\n`);
  process.exit(1);
});
