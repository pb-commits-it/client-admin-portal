import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { h } from 'preact';
import { describe, expect, it } from 'vitest';
import {
  describeGateProvenance,
  describeReplayProvenance,
  type PortalRuntimeState,
} from '../src/adapters/router.ts';
import {
  STANDALONE_BANNER_TEXT,
  SampleStandaloneAdapter,
} from '../src/adapters/standalone.ts';
import { QueueView } from '../src/pages/QueueApp.tsx';
import { ReplayView } from '../src/pages/ReplayApp.tsx';
import { TracesConfigView } from '../src/pages/TracesConfigApp.tsx';
import { renderVNodeToHtml } from '../src/prerender-entry.tsx';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const PUBLIC_DIR = join(ROOT, 'public');

function walkTsFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'vendor') return [];
      return walkTsFiles(abs);
    }
    return /\.(ts|tsx)$/.test(entry.name) ? [abs] : [];
  });
}

async function makeSampleState(): Promise<PortalRuntimeState> {
  const fetchSample: typeof fetch = async (input) => {
    const rel = String(input).replace(/^\.\//, '').replace(/^\//, '');
    const abs = join(PUBLIC_DIR, rel);
    if (!existsSync(abs)) return new Response('Not found', { status: 404 });
    return new Response(readFileSync(abs), { status: 200 });
  };
  const sample = await new SampleStandaloneAdapter({ fetchFn: fetchSample }).load();
  const sbx = sample.sandboxDoc.sandbox;
  const totals = sample.sandboxDoc.totals;
  return {
    gateMode: 'standalone_sample',
    replayMode: 'standalone_sample',
    replayError: null,
    standaloneBannerVisible: true,
    standaloneBannerText: STANDALONE_BANNER_TEXT,
    mutationsEnabled: false,
    mutationDisabledReason: STANDALONE_BANNER_TEXT,
    canConnectLiveSandbox: false,
    gateProvenance: describeGateProvenance(
      'standalone_sample',
      sbx,
      totals.last_event_seq,
    ),
    replayProvenance: describeReplayProvenance(
      'standalone_sample',
      sample.replayDataset.recorded_date,
    ),
    policySha256: sample.policySha256,
    policyDoc: sample.policyDoc,
    config: sample.sandboxDoc.config,
    sandbox: sbx,
    seedSha256: sample.sandboxDoc.seed.sha256,
    accounts: sample.sandboxDoc.accounts,
    orderLines: sample.sandboxDoc.order_lines,
    actions: sample.sandboxDoc.actions,
    ledgerEntries: sample.sandboxDoc.ledger_entries,
    receipts: sample.sandboxDoc.receipts,
    totals,
    foldState: sample.foldState,
    replayDataset: sample.replayDataset,
  };
}

describe('Text-node-only XSS safety, CSP inline-style ban, and zero storage writes', () => {
  it('escapes adversarial HTML/script/replacement payloads in tickets, tool JSON, and API errors as literal text', async () => {
    const base = await makeSampleState();
    const xssMsg = `<img src=x onerror="alert('msg')"> $& $' $\``;
    const xssTool = `</pre><script>window.__pwned=1</script>`;
    const xssErr = `<svg onload=alert(9)> digest_mismatch`;

    const mutatedTrace = structuredClone(base.replayDataset!.featured_traces[0]);
    mutatedTrace.agent_input.message = xssMsg;
    mutatedTrace.steps[0].tool_calls[0].arguments_raw = xssTool;
    mutatedTrace.tool_events[0].result = { injected: xssTool };

    const stateWithXss: PortalRuntimeState = {
      ...base,
      replayDataset: {
        ...base.replayDataset!,
        featured_traces: [mutatedTrace],
      },
    };

    const tracesHtml = renderVNodeToHtml(
      h(TracesConfigView, {
        state: stateWithXss,
        selectedTraceId: mutatedTrace.ticket_id,
        onSelectTrace: () => undefined,
        sandboxEvents: [],
      }),
    );

    expect(tracesHtml).not.toContain('<script>window.__pwned');
    expect(tracesHtml).not.toContain('<img src=x');
    expect(tracesHtml).toContain('&lt;img src=x onerror=&quot;alert(&#39;msg&#39;)&quot;&gt;');
    expect(tracesHtml).toContain('&lt;/pre&gt;&lt;script&gt;window.__pwned=1&lt;/script&gt;');

    const queueHtml = renderVNodeToHtml(
      h(QueueView, {
        state: base,
        activeFilter: 'All',
        searchQuery: '',
        selectedActionId: 'A-1042',
        decisionError: xssErr,
        onFilterChange: () => undefined,
        onSearchChange: () => undefined,
        onSelectAction: () => undefined,
      }),
    );
    expect(queueHtml).not.toContain('<svg onload=');
    expect(queueHtml).toContain('&lt;svg onload=alert(9)&gt; digest_mismatch');

    const errHtml = renderVNodeToHtml(
      h(ReplayView, {
        state: {
          ...base,
          replayMode: 'integrity_error',
          replayDataset: null,
          replayError: `<iframe src="javascript:alert(1)"></iframe>`,
        },
      }),
    );
    expect(errHtml).not.toContain('<iframe');
    expect(errHtml).toContain('&lt;iframe src=&quot;javascript:alert(1)&quot;&gt;');
  });

  it('refuses dangerouslySetInnerHTML and inline style attributes at render time', () => {
    expect(() =>
      renderVNodeToHtml(
        h('div', { dangerouslySetInnerHTML: { __html: '<b>bad</b>' } }),
      ),
    ).toThrow(/dangerouslySetInnerHTML is forbidden/);

    expect(() =>
      renderVNodeToHtml(h('div', { style: { width: '50%' } }, 'x')),
    ).toThrow(/Inline style attributes are forbidden/);
  });

  it('contains zero innerHTML, outerHTML, document.write, localStorage, or sessionStorage calls in src/', () => {
    const files = walkTsFiles(join(ROOT, 'src'));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      if (file.endsWith('prerender-entry.tsx')) continue;
      const src = readFileSync(file, 'utf8');
      expect(src).not.toMatch(
        /\b(?:innerHTML|outerHTML|dangerouslySetInnerHTML|insertAdjacentHTML|localStorage|sessionStorage)\b/,
      );
      expect(src).not.toMatch(/\bdocument\.write\b/);
    }
  });
});
