import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Fragment, type VNode } from 'preact';
import {
  describeGateProvenance,
  describeReplayProvenance,
  type PortalRuntimeState,
} from './adapters/router.ts';
import {
  STANDALONE_BANNER_TEXT,
  SampleStandaloneAdapter,
} from './adapters/standalone.ts';
import { OverviewView } from './pages/OverviewApp.tsx';
import { QueueView } from './pages/QueueApp.tsx';
import { ReplayView } from './pages/ReplayApp.tsx';
import { TracesConfigView } from './pages/TracesConfigApp.tsx';

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const BOOLEAN_ATTRS = new Set([
  'checked',
  'disabled',
  'hidden',
  'multiple',
  'open',
  'readonly',
  'required',
  'selected',
]);

export function escapeHtml(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function isVNode(node: unknown): node is VNode<Record<string, unknown>> {
  return (
    typeof node === 'object' &&
    node !== null &&
    'type' in node &&
    'props' in node
  );
}

export function renderVNodeToHtml(node: unknown): string {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return '';
  }
  if (typeof node === 'string' || typeof node === 'number') {
    return escapeHtml(String(node));
  }
  if (Array.isArray(node)) {
    return node.map(renderVNodeToHtml).join('');
  }
  if (!isVNode(node)) {
    return escapeHtml(String(node));
  }

  const { type, props } = node;
  if (type === Fragment) {
    return renderVNodeToHtml(props.children);
  }
  if (typeof type === 'function') {
    const fn = type as (p: Record<string, unknown>) => unknown;
    return renderVNodeToHtml(fn(props));
  }
  if (typeof type !== 'string') {
    return '';
  }

  let attrs = '';
  for (const [rawKey, val] of Object.entries(props)) {
    if (
      rawKey === 'children' ||
      rawKey === 'key' ||
      rawKey === 'ref' ||
      typeof val === 'function' ||
      val === null ||
      val === undefined
    ) {
      continue;
    }
    if (rawKey === 'dangerouslySetInnerHTML') {
      throw new Error(
        'dangerouslySetInnerHTML is forbidden; untrusted strings must render as text nodes',
      );
    }
    if (rawKey === 'style') {
      throw new Error(
        'Inline style attributes are forbidden under style-src self CSP',
      );
    }
    const attrName =
      rawKey === 'className'
        ? 'class'
        : rawKey === 'htmlFor'
          ? 'for'
          : rawKey;

    if (BOOLEAN_ATTRS.has(attrName)) {
      if (val) attrs += ` ${attrName}`;
      continue;
    }
    if (typeof val === 'boolean') {
      if (attrName.startsWith('aria-') || attrName.startsWith('data-')) {
        attrs += ` ${attrName}="${String(val)}"`;
      } else if (val) {
        attrs += ` ${attrName}`;
      }
      continue;
    }
    attrs += ` ${attrName}="${escapeHtml(String(val))}"`;
  }

  if (VOID_ELEMENTS.has(type)) {
    return `<${type}${attrs}>`;
  }
  return `<${type}${attrs}>${renderVNodeToHtml(props.children)}</${type}>`;
}

export interface PrerenderScreenSpec {
  outFile: string;
  markup: string;
}

export async function renderAllScreens(
  distDir: string,
): Promise<PrerenderScreenSpec[]> {
  const fetchSample: typeof fetch = async (input) => {
    const rel = String(input).replace(/^\.\//, '').replace(/^\//, '');
    const target = resolve(distDir, rel);
    if (!target.startsWith(distDir) || !existsSync(target)) {
      return new Response('Not found', { status: 404 });
    }
    return new Response(readFileSync(target), { status: 200 });
  };

  const sample = await new SampleStandaloneAdapter({
    sampleBase: './sample/',
    fetchFn: fetchSample,
    subtle: globalThis.crypto.subtle,
  }).load();

  const sbx = sample.sandboxDoc.sandbox;
  const totals = sample.sandboxDoc.totals;

  const state: PortalRuntimeState = {
    gateMode: 'unauthenticated_seed',
    replayMode: 'standalone_sample',
    replayError: null,
    standaloneBannerVisible: false,
    standaloneBannerText: STANDALONE_BANNER_TEXT,
    mutationsEnabled: false,
    mutationDisabledReason:
      'Connect live sandbox before approving, rejecting, or resetting proposals',
    canConnectLiveSandbox: false,
    gateProvenance: describeGateProvenance(
      'unauthenticated_seed',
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

  const noop = () => undefined;
  const overviewHtml = renderVNodeToHtml(<OverviewView state={state} />);
  const queueHtml = renderVNodeToHtml(
    <QueueView
      state={state}
      activeFilter="All"
      searchQuery=""
      selectedActionId="A-1042"
      onFilterChange={noop}
      onSearchChange={noop}
      onSelectAction={noop}
    />,
  );
  const replayHtml = renderVNodeToHtml(<ReplayView state={state} />);
  const tracesHtml = renderVNodeToHtml(
    <TracesConfigView
      state={state}
      selectedTraceId="T-0251"
      onSelectTrace={noop}
      sandboxEvents={sample.sandboxDoc.events}
    />,
  );

  return [
    { outFile: 'index.html', markup: overviewHtml },
    { outFile: 'overview.html', markup: overviewHtml },
    { outFile: 'queue.html', markup: queueHtml },
    { outFile: 'replay-readiness.html', markup: replayHtml },
    { outFile: 'traces-config.html', markup: tracesHtml },
  ];
}
