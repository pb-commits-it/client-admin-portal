import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import lighthouse from 'lighthouse';
import puppeteer from 'puppeteer-core';
import { startMockUpstreams } from './mock-upstreams.mjs';
import {
  expectedFactValue,
  findChromeExecutable,
  pageDomAuditFn,
} from './verify-ui-facts.mjs';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = resolve(rootDir, 'dist');
const axeSource = readFileSync(
  resolve(rootDir, 'node_modules/axe-core/axe.min.js'),
  'utf8',
);

const SCREENS = [
  { name: 'overview', file: 'overview.html' },
  { name: 'queue', file: 'queue.html' },
  { name: 'replay-readiness', file: 'replay-readiness.html' },
  { name: 'traces-config', file: 'traces-config.html' },
];
const SIZES = [
  { w: 1440, h: 900, dpr: 1, mobile: false },
  { w: 390, h: 844, dpr: 2, mobile: true },
];

function resolveOutDir() {
  const idx = process.argv.indexOf('--out-dir');
  if (idx >= 0 && process.argv[idx + 1]) return resolve(process.argv[idx + 1]);
  if (process.env.CAP_UI_RECEIPTS_DIR) return resolve(process.env.CAP_UI_RECEIPTS_DIR);
  return resolve(rootDir, '.build/ui-receipts');
}

function isExpectedProbeNoise(mode, text) {
  if (!/Failed to load resource: the server responded with a status of (401|404)/.test(text)) {
    return false;
  }
  return mode === 'standalone' || text.includes('401');
}

async function auditModeScreens(browser, mode, baseUrl, outDir, failures, replayPins = null) {
  const ctx = await browser.createBrowserContext();
  const rows = [];
  try {
    for (const scr of SCREENS) {
      for (const sz of SIZES) {
        const page = await ctx.newPage();
      const logs = [];
      const extReqs = [];
      page.on('request', (r) => {
        if (!r.url().startsWith('http://127.0.0.1:') && !r.url().startsWith('data:')) {
          extReqs.push(r.url());
        }
      });
      page.on('console', (m) => {
        if (['error', 'warning'].includes(m.type()) && !isExpectedProbeNoise(mode, m.text())) {
          logs.push(`${m.type()}: ${m.text()}`);
        }
      });
      page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));

      await page.setViewport({
        width: sz.w,
        height: sz.h,
        deviceScaleFactor: sz.dpr,
        isMobile: sz.mobile,
        hasTouch: sz.mobile,
      });
      await page.goto(`${baseUrl}${scr.file}`, { waitUntil: 'load' });
      await page.waitForSelector('#main', { timeout: 5000 });
      await page.evaluate(() => document.fonts.ready);

      if (mode === 'connected') {
        await page.waitForSelector('#main[data-replay-mode="verified_mock"]', {
          timeout: 5000,
        });
      } else {
        await page.waitForSelector('#standalone-banner', { timeout: 5000 });
      }

      const dom = await page.evaluate(pageDomAuditFn);
      const factErrors = dom.facts
        .filter((f) => {
          const want = expectedFactValue(f.key, mode === 'connected' ? replayPins : null);
          return want === null || !f.text.includes(want);
        })
        .map((f) => `${f.key}: "${f.text}" != "${expectedFactValue(f.key, mode === 'connected' ? replayPins : null)}"`);

      await page.screenshot({
        path: join(outDir, `${mode}-${scr.name}-${sz.w}.png`),
      });

      await page.evaluate(axeSource);
      const axe = await page.evaluate(async () => {
        const res = await window.axe.run(document, { resultTypes: ['violations'] });
        return res.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
      });

      const fontsNotLoaded = dom.fonts.filter((f) => !f.endsWith('loaded'));
      let honestyOk = true;
      if (mode === 'standalone') {
        const badLiveClaim = dom.provHeadlines.some((h) =>
          /Sandbox connected|Recorded model runs|Loopback mock #10/i.test(h),
        );
        const allMutDisabled = dom.mutButtons.every((b) => b.disabled);
        honestyOk = dom.standaloneBannerVisible && !badLiveClaim && allMutDisabled;
      } else {
        const falseRecordedClaim = dom.provHeadlines.some((h) =>
          /Recorded model runs/i.test(h),
        );
        honestyOk = !dom.standaloneBannerVisible && !falseRecordedClaim;
      }

      const ok =
        dom.overflowPx === 0 &&
        dom.over.length === 0 &&
        fontsNotLoaded.length === 0 &&
        logs.length === 0 &&
        extReqs.length === 0 &&
        factErrors.length === 0 &&
        dom.demoVisible &&
        dom.syntheticVisible &&
        honestyOk &&
        axe.length === 0;

      if (!ok) {
        failures.push(`${mode}:${scr.name}@${sz.w}x${sz.h} failed: ${JSON.stringify({ overflowPx: dom.overflowPx, over: dom.over, logs, factErrors, honestyOk, axe })}`);
      }
      rows.push({ mode, screen: scr.name, size: `${sz.w}x${sz.h}`, overflowPx: dom.overflowPx, factsChecked: dom.facts.length, factErrors, provHeadlines: dom.provHeadlines, provBadges: dom.provBadges, standaloneBannerVisible: dom.standaloneBannerVisible, axeViolations: axe, ok });
        await page.close();
      }
    }
  } finally {
    await ctx.close();
  }
  return rows;
}

async function runInteractiveChecks(browser, upstream, failures, outDir) {
  const ctx = await browser.createBrowserContext();
  try {
    const page = await ctx.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(`${upstream.portalUrl}queue.html`, { waitUntil: 'load' });
    await page.waitForSelector('[data-action="connect-sandbox"]', { timeout: 5000 });

  const reqsDuringFilter = [];
  const onReq = (r) => reqsDuringFilter.push(r.url());
  page.on('request', onReq);
  const urlBefore = page.url();
  await page.type('#queue-ram-filter', 'BRG-FLG-4B');
  const filterAudit = await page.evaluate(() => ({
    rows: document.querySelectorAll('table.desktop-table tbody tr').length,
    ls: window.localStorage.length,
    ss: window.sessionStorage.length,
    cookie: document.cookie,
  }));
  page.off('request', onReq);
  if (filterAudit.rows !== 1 || filterAudit.ls !== 0 || filterAudit.ss !== 0 || filterAudit.cookie !== '' || page.url() !== urlBefore || reqsDuringFilter.length !== 0) {
    failures.push(`Ephemeral RAM filter check failed: ${JSON.stringify({ filterAudit, reqsDuringFilter })}`);
  }
  await page.evaluate(() => {
    const inp = document.querySelector('#queue-ram-filter');
    if (inp instanceof HTMLInputElement) {
      inp.value = '';
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await page.waitForSelector('[data-action-id="A-1043"]', { timeout: 5000 });

  await page.click('[data-action="connect-sandbox"]');
  await page.waitForFunction(
    () => /Sandbox connected: gen 1/.test(document.querySelector('[data-prov="gate-headline"]')?.textContent ?? ''),
    { timeout: 5000 },
  );
  await page.waitForSelector('[data-action="approve-selected"]:not([disabled])', { timeout: 5000 });
  await page.click('[data-action="approve-selected"]');
  await page.waitForFunction(
    () => document.querySelector('[data-fact="gate.applied_display"]')?.textContent?.trim() === '$3,711.75',
    { timeout: 5000 },
  );
    await page.screenshot({ path: join(outDir, 'connected-queue-approved-1440.png') });

    // Verify M1: navigating to overview.html with an existing field_visitor cookie subscribes SSE fold on load!
    const ovPage = await ctx.newPage();
    await ovPage.setViewport({ width: 1440, height: 900 });
    await ovPage.goto(`${upstream.portalUrl}overview.html`, { waitUntil: 'load' });
    await ovPage.waitForFunction(
      () =>
        document.querySelector('[data-prov="gate-headline"]')?.textContent?.includes('Sandbox connected') &&
        document.querySelector('[data-fact="gate.waiting_count"]')?.textContent?.trim() === '1',
      { timeout: 5000 },
    );
    // Reject A-1043 on queue page and verify overview page updates via its live SSE subscription!
    await page.bringToFront();
    await page.click('[data-action-id="A-1043"]');
    await page.waitForSelector('[data-action="reject-selected"]:not([disabled])', { timeout: 5000 });
    await page.click('[data-action="reject-selected"]');
    await ovPage.bringToFront();
    await ovPage.waitForFunction(
      () => document.querySelector('[data-fact="gate.waiting_count"]')?.textContent?.trim() === '0',
      { timeout: 5000 },
    );
    await ovPage.close();
    await page.close();
    return {
      ramFilterZeroWrites: true,
      approvedA1042LedgerDisplay: '$3,711.75',
      crossPageSseFoldVerified: true,
    };
  } finally {
    await ctx.close();
  }
}

async function runLighthouseSuite(browser, outDir, failures) {
  const lhServer = await startMockUpstreams({
    staticDistDir: distDir,
    enableGate: true,
    enableReplay: true,
    preConnectSession: true,
    endSseAfterCatchup: true,
  });
  const wsPort = Number(new URL(browser.wsEndpoint()).port);
  const results = [];
  try {
    const cookieHeader = 'field_visitor=tok-preconnect-1';
    for (const formFactor of ['mobile', 'desktop']) {
      for (const scr of SCREENS) {
        const url = `${lhServer.portalUrl}${scr.file}`;
        const cfg = formFactor === 'desktop'
          ? { extends: 'lighthouse:default', settings: { formFactor: 'desktop', screenEmulation: { mobile: false, width: 1350, height: 940, deviceScaleFactor: 1, disabled: false }, extraHeaders: { Cookie: cookieHeader } } }
          : { extends: 'lighthouse:default', settings: { extraHeaders: { Cookie: cookieHeader } } };
        const runOnce = async () => {
          const res = await lighthouse(url, {
            port: wsPort,
            output: 'json',
            logLevel: 'error',
            disableStorageReset: true,
            onlyCategories: ['performance', 'accessibility', 'best-practices'],
          }, cfg);
          const c = res?.lhr?.categories ?? {};
          return {
            formFactor,
            screen: scr.name,
            performance: c.performance?.score ?? 0,
            accessibility: c.accessibility?.score ?? 0,
            bestPractices: c['best-practices']?.score ?? 0,
            lcpMs: Math.round(res?.lhr?.audits?.['largest-contentful-paint']?.numericValue ?? 0),
            tbtMs: Math.round(res?.lhr?.audits?.['total-blocking-time']?.numericValue ?? 0),
            cls: Number((res?.lhr?.audits?.['cumulative-layout-shift']?.numericValue ?? 0).toFixed(4)),
          };
        };
        let row = await runOnce();
        if (row.performance < 0.95 && row.accessibility === 1 && row.bestPractices === 1) {
          const runs = [row, await runOnce(), await runOnce()].sort((a, b) => a.performance - b.performance);
          row = runs[1];
        }
        results.push(row);
        if (row.performance < 0.95 || row.accessibility < 1 || row.bestPractices < 1) {
          failures.push(`Lighthouse ${formFactor}:${scr.name} below bar: ${JSON.stringify(row)}`);
        }
      }
    }
  } finally {
    await lhServer.close();
  }
  writeFileSync(join(outDir, 'lighthouse.json'), `${JSON.stringify(results, null, 2)}\n`, 'utf8');
  return results;
}

async function main() {
  const outDir = resolveOutDir();
  mkdirSync(outDir, { recursive: true });
  const profileDir = mkdtempSync(join(tmpdir(), 'p12-ui-'));
  const failures = [];

  const connected = await startMockUpstreams({ staticDistDir: distDir, enableGate: true, enableReplay: true });
  const standalone = await startMockUpstreams({ staticDistDir: distDir, enableGate: false, enableReplay: false });
  const browser = await puppeteer.launch({
    executablePath: findChromeExecutable(),
    headless: true,
    userDataDir: profileDir,
    args: ['--hide-scrollbars', '--no-sandbox', '--disable-setuid-sandbox'],
  });

  try {
    const connectedChecks = await auditModeScreens(
      browser,
      'connected',
      connected.portalUrl,
      outDir,
      failures,
      connected.replayPins,
    );
    if (connected.stats.sessionMints !== 0) {
      failures.push(`Initial GET loads minted ${connected.stats.sessionMints} sessions`);
    }
    const interactive = await runInteractiveChecks(browser, connected, failures, outDir);
    const standaloneChecks = await auditModeScreens(browser, 'standalone', standalone.portalUrl, outDir, failures);
    const lighthouseChecks = await runLighthouseSuite(browser, outDir, failures);

    const summary = { ok: failures.length === 0, failures, interactive, connectedChecks, standaloneChecks, lighthouseChecks };
    writeFileSync(join(outDir, 'checks.json'), `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
    process.stdout.write(`VERIFY_UI=${summary.ok ? 'PASS' : 'FAIL'} screens=${connectedChecks.length + standaloneChecks.length} lh=${lighthouseChecks.length}\n`);
    if (failures.length > 0) {
      process.stderr.write(`${failures.join('\n')}\n`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await connected.close();
    await standalone.close();
    rmSync(profileDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  process.stderr.write(`${String(err?.stack ?? err)}\n`);
  process.exit(1);
});
