import {
  SseStreamParser,
  applyGateEvent,
  createEmptyFoldState,
  deriveFoldTotals,
  parseEventId,
  reconcileFoldWithSnapshot,
  type FoldState,
} from '../domain/fold.ts';
import type {
  GateAction,
  GateConfigView,
  GateEvent,
  LedgerEntryRow,
  LedgerTotals,
  ReceiptRow,
  SandboxView,
} from '../domain/types.ts';

export const DEFAULT_GATE_API_BASE = '/support/durable-approval-gate/api/v1/';
export const DEFAULT_SESSION_ENDPOINT = '/session/';

export interface GateHttpReply<T> {
  status: number;
  ok: boolean;
  body: T & { error?: string; detail?: string; reason?: string };
}

export interface LiveGateOptions {
  origin?: string;
  apiBase?: string;
  sessionEndpoint?: string;
  fetchFn?: typeof fetch;
  extraHeaders?: Record<string, string>;
}

export type GateProbeOutcome =
  | {
      mode: 'standalone_sample';
      reason: string;
      status: number | null;
    }
  | {
      mode: 'unauthenticated_seed';
      config: GateConfigView;
    }
  | {
      mode: 'live_connected';
      config: GateConfigView;
      sandbox: SandboxView;
      actions: GateAction[];
      entries: LedgerEntryRow[];
      receipts: ReceiptRow[];
      totals: LedgerTotals;
      foldState: FoldState;
    };

export class LiveFieldAdapter {
  private readonly origin: string;
  private readonly apiBase: string;
  private readonly sessionEndpoint: string;
  private readonly fetchFn: typeof fetch;
  private readonly extraHeaders: Record<string, string>;

  constructor(options: LiveGateOptions = {}) {
    this.origin = options.origin ?? '';
    this.apiBase = (options.apiBase ?? DEFAULT_GATE_API_BASE).replace(/\/?$/, '/');
    this.sessionEndpoint = options.sessionEndpoint ?? DEFAULT_SESSION_ENDPOINT;
    this.fetchFn = options.fetchFn ?? globalThis.fetch.bind(globalThis);
    this.extraHeaders = options.extraHeaders ?? {};
  }

  private resolveUrl(relOrAbs: string): string {
    const path = relOrAbs.startsWith('/') ? relOrAbs : `${this.apiBase}${relOrAbs}`;
    return this.origin ? `${this.origin}${path}` : path;
  }

  async requestJson<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<GateHttpReply<T>> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Cache-Control': 'no-store',
      ...this.extraHeaders,
    };
    const init: RequestInit = {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers,
    };
    if (method === 'POST') {
      headers['Content-Type'] = 'application/json';
      if (this.origin && !headers.Origin) {
        headers.Origin = this.origin;
      }
      init.body = body === undefined ? '{}' : JSON.stringify(body);
    }
    const res = await this.fetchFn(this.resolveUrl(path), init);
    let parsed: unknown;
    try {
      parsed = await res.json();
    } catch {
      parsed = { error: 'not_json', detail: `HTTP ${res.status} without JSON body` };
    }
    return {
      status: res.status,
      ok: res.ok,
      body: parsed as T & { error?: string; detail?: string; reason?: string },
    };
  }

  /**
   * Probes #7 reachability and existing session state using strictly read-only GETs.
   * Never calls POST /session/ or POST sandbox on initial page load (ADR 0003).
   */
  async probeInitial(): Promise<GateProbeOutcome> {
    let configReply: GateHttpReply<GateConfigView>;
    try {
      configReply = await this.requestJson<GateConfigView>('GET', 'config');
    } catch (err) {
      return {
        mode: 'standalone_sample',
        reason: err instanceof Error ? err.message : 'network_unreachable',
        status: null,
      };
    }

    if (!configReply.ok) {
      return {
        mode: 'standalone_sample',
        reason: configReply.body.error ?? `http_${configReply.status}`,
        status: configReply.status,
      };
    }

    let sbxReply: GateHttpReply<SandboxView>;
    try {
      sbxReply = await this.requestJson<SandboxView>('GET', 'sandbox');
    } catch (err) {
      return {
        mode: 'standalone_sample',
        reason: err instanceof Error ? err.message : 'sandbox_probe_failed',
        status: null,
      };
    }

    if (sbxReply.status === 401 || sbxReply.status === 404) {
      return {
        mode: 'unauthenticated_seed',
        config: configReply.body,
      };
    }

    if (!sbxReply.ok) {
      return {
        mode: 'standalone_sample',
        reason: sbxReply.body.error ?? `http_${sbxReply.status}`,
        status: sbxReply.status,
      };
    }

    const hydrated = await this.loadGenerationSnapshot(sbxReply.body);
    return {
      mode: 'live_connected',
      config: configReply.body,
      sandbox: sbxReply.body,
      ...hydrated,
    };
  }

  /** Explicit visitor action only: mints/reuses field_visitor cookie and opens sandbox. */
  async connectSandbox(): Promise<GateProbeOutcome> {
    const mint = await this.requestJson<{ expires_ms: number; created: boolean }>(
      'POST',
      this.sessionEndpoint,
      {},
    );
    if (!mint.ok) {
      throw new Error(mint.body.error ?? `session_mint_failed_${mint.status}`);
    }
    const created = await this.requestJson<SandboxView>('POST', 'sandbox', {});
    if (!created.ok) {
      throw new Error(created.body.error ?? `sandbox_create_failed_${created.status}`);
    }
    const cfg = await this.requestJson<GateConfigView>('GET', 'config');
    if (!cfg.ok) {
      throw new Error(cfg.body.error ?? `config_read_failed_${cfg.status}`);
    }
    const hydrated = await this.loadGenerationSnapshot(created.body);
    return {
      mode: 'live_connected',
      config: cfg.body,
      sandbox: created.body,
      ...hydrated,
    };
  }

  async fetchAllActions(generation: number): Promise<GateAction[]> {
    const out: GateAction[] = [];
    const seenCursors = new Set<string>();
    let cursor: string | null = null;
    for (;;) {
      const qs = new URLSearchParams({ generation: String(generation) });
      if (cursor) qs.set('cursor', cursor);
      const r = await this.requestJson<{
        actions: GateAction[];
        next_cursor: string | null;
      }>('GET', `actions?${qs.toString()}`);
      if (!r.ok) {
        throw new Error(r.body.error ?? `actions_read_failed_${r.status}`);
      }
      out.push(...r.body.actions);
      const nextCursor = r.body.next_cursor;
      if (!nextCursor) break;
      if (r.body.actions.length === 0 || nextCursor === cursor || seenCursors.has(nextCursor)) {
        throw new Error(`actions_pagination_stalled_at_${nextCursor}`);
      }
      seenCursors.add(nextCursor);
      cursor = nextCursor;
    }
    return out;
  }

  async fetchAllLedger(generation: number): Promise<{
    entries: LedgerEntryRow[];
    totals: LedgerTotals | null;
  }> {
    const entries: LedgerEntryRow[] = [];
    let after = 0;
    for (;;) {
      const qs = new URLSearchParams({
        generation: String(generation),
        after: String(after),
      });
      const r = await this.requestJson<{
        entries: LedgerEntryRow[];
        totals: LedgerTotals | null;
        next_after: number | null;
      }>('GET', `ledger?${qs.toString()}`);
      if (!r.ok) {
        throw new Error(r.body.error ?? `ledger_read_failed_${r.status}`);
      }
      entries.push(...r.body.entries);
      if (r.body.next_after == null) {
        return { entries, totals: r.body.totals };
      }
      if (r.body.entries.length === 0 || r.body.next_after <= after) {
        throw new Error(`ledger_pagination_stalled_at_${r.body.next_after}`);
      }
      after = r.body.next_after;
    }
  }

  async fetchAllReceipts(generation: number): Promise<ReceiptRow[]> {
    const out: ReceiptRow[] = [];
    const seenCursors = new Set<string>();
    let cursor: string | null = null;
    for (;;) {
      const qs = new URLSearchParams({ generation: String(generation) });
      if (cursor) qs.set('cursor', cursor);
      const r = await this.requestJson<{
        receipts: ReceiptRow[];
        next_cursor: string | null;
      }>('GET', `receipts?${qs.toString()}`);
      if (!r.ok) {
        throw new Error(r.body.error ?? `receipts_read_failed_${r.status}`);
      }
      out.push(...r.body.receipts);
      const nextCursor = r.body.next_cursor;
      if (!nextCursor) break;
      if (r.body.receipts.length === 0 || nextCursor === cursor || seenCursors.has(nextCursor)) {
        throw new Error(`receipts_pagination_stalled_at_${nextCursor}`);
      }
      seenCursors.add(nextCursor);
      cursor = nextCursor;
    }
    return out;
  }

  async loadGenerationSnapshot(sandbox: SandboxView): Promise<{
    actions: GateAction[];
    entries: LedgerEntryRow[];
    receipts: ReceiptRow[];
    totals: LedgerTotals;
    foldState: FoldState;
  }> {
    const g = sandbox.generation;
    const [actions, ledgerSnap, receipts] = await Promise.all([
      this.fetchAllActions(g),
      this.fetchAllLedger(g),
      this.fetchAllReceipts(g),
    ]);

    const foldState = createEmptyFoldState(g);
    foldState.sandboxId = sandbox.sandbox_id;

    return {
      actions,
      entries: ledgerSnap.entries,
      receipts,
      totals: ledgerSnap.totals ?? deriveFoldTotals(foldState),
      foldState,
    };
  }

  approveAction(actionId: string, generation: number, payloadDigest: string) {
    return this.requestJson<{
      sandbox_id: string;
      generation: number;
      outcome: 'approved' | 'refused' | 'repeat';
      action: GateAction;
    }>('POST', `actions/${encodeURIComponent(actionId)}/approve`, {
      generation,
      payload_digest: payloadDigest,
    });
  }

  rejectAction(actionId: string, generation: number) {
    return this.requestJson<{
      sandbox_id: string;
      generation: number;
      outcome: 'refused' | 'repeat';
      action: GateAction;
    }>('POST', `actions/${encodeURIComponent(actionId)}/reject`, {
      generation,
    });
  }

  resetSandbox() {
    return this.requestJson<SandboxView>('POST', 'sandbox/reset', {});
  }

  subscribeEvents(
    foldState: FoldState,
    onUpdate: (next: FoldState) => void,
    onGenerationChange?: (nextGeneration: number) => void,
    reconcileSnapshot?: {
      actions: GateAction[];
      totals: LedgerTotals | null;
    },
  ): () => void {
    const ctl = new AbortController();
    const actionMeta = new Map(
      (reconcileSnapshot?.actions ?? []).map((a) => [a.action_id, a]),
    );
    let reconciled = !reconcileSnapshot || (reconcileSnapshot.totals?.last_event_seq ?? 0) === 0;

    const failStream = (reason: string) => {
      if (ctl.signal.aborted || foldState.halted) return;
      foldState.halted = true;
      foldState.problems.push(reason);
      onUpdate(foldState);
    };

    void (async () => {
      try {
        const res = await this.fetchFn(
          this.resolveUrl(`events?after=${foldState.lastSeq}`),
          {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            signal: ctl.signal,
            headers: { Accept: 'text/event-stream', ...this.extraHeaders },
          },
        );
        if (!res.ok || !res.body) {
          failStream(`SSE stream failed with HTTP ${res.status}`);
          return;
        }
        const parser = new SseStreamParser();
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        for (;;) {
          const { value, done } = await reader.read();
          if (done) {
            if (!ctl.signal.aborted) {
              failStream('SSE stream closed unexpectedly');
            }
            break;
          }
          let updatedInChunk = false;
          for (const frame of parser.push(value)) {
            if (frame.event === 'end') {
              if (updatedInChunk) onUpdate(foldState);
              return;
            }
            if (frame.event === 'generation') {
              if (updatedInChunk) {
                onUpdate(foldState);
                updatedInChunk = false;
              }
              let genPayload: { generation: number };
              try {
                genPayload = JSON.parse(frame.data) as { generation: number };
              } catch {
                failStream('Malformed SSE generation event JSON');
                return;
              }
              onGenerationChange?.(Number(genPayload.generation));
              continue;
            }
            const parsedId = parseEventId(frame.id);
            if (!parsedId) {
              failStream(`Missing or invalid SSE event id: ${String(frame.id)}`);
              return;
            }
            let ev: GateEvent;
            try {
              ev = JSON.parse(frame.data) as GateEvent;
            } catch {
              failStream(`Malformed SSE event JSON at id ${frame.id}`);
              return;
            }
            if (parsedId.generation !== ev.generation || parsedId.seq !== ev.seq) {
              failStream(
                `SSE frame id ${frame.id} disagrees with payload ${ev.generation}:${ev.seq}`,
              );
              return;
            }
            applyGateEvent(foldState, ev);
            if (ev.action_id && actionMeta.has(ev.action_id)) {
              const snapAct = actionMeta.get(ev.action_id)!;
              const foldedAct = foldState.actions.get(ev.action_id);
              if (foldedAct && !foldedAct.payload_digest) {
                foldedAct.payload_digest = snapAct.payload_digest;
                foldedAct.client_request_id = snapAct.client_request_id;
              }
            }
            if (
              !reconciled &&
              reconcileSnapshot?.totals &&
              foldState.lastSeq === reconcileSnapshot.totals.last_event_seq
            ) {
              reconciled = true;
              const rec = reconcileFoldWithSnapshot(
                foldState,
                reconcileSnapshot.actions,
                reconcileSnapshot.totals,
              );
              if (!rec.ok) {
                failStream(`Fold reconciliation failed: ${rec.mismatches.join('; ')}`);
                return;
              }
            }
            if (foldState.halted) {
              onUpdate(foldState);
              return;
            }
            updatedInChunk = true;
          }
          if (updatedInChunk) {
            onUpdate(foldState);
          }
        }
      } catch (err) {
        failStream(
          `SSE stream error: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    })();
    return () => ctl.abort();
  }
}
