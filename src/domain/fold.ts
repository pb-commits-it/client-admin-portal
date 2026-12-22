import type {
  ActionState,
  GateAction,
  GateEvent,
  GateOperation,
  LedgerEntryRow,
  LedgerTotals,
  ReceiptRow,
} from './types.ts';

export interface SseFrame {
  id: string | null;
  event: string;
  data: string;
}

export class SseStreamParser {
  private buffer = '';

  push(chunk: string): SseFrame[] {
    this.buffer += chunk.replace(/\r\n?/g, '\n');
    const frames: SseFrame[] = [];
    for (;;) {
      const boundary = this.buffer.indexOf('\n\n');
      if (boundary < 0) break;
      const block = this.buffer.slice(0, boundary);
      this.buffer = this.buffer.slice(boundary + 2);
      let id: string | null = null;
      let event = 'message';
      const dataLines: string[] = [];
      let seenField = false;
      for (const line of block.split('\n')) {
        if (!line || line.startsWith(':')) continue;
        const idx = line.indexOf(':');
        const field = idx < 0 ? line : line.slice(0, idx);
        let value = idx < 0 ? '' : line.slice(idx + 1);
        if (value.startsWith(' ')) value = value.slice(1);
        if (field === 'id') {
          id = value;
          seenField = true;
        } else if (field === 'event') {
          event = value;
          seenField = true;
        } else if (field === 'data') {
          dataLines.push(value);
          seenField = true;
        }
      }
      if (seenField) {
        frames.push({ id, event, data: dataLines.join('\n') });
      }
    }
    return frames;
  }
}

export function parseEventId(rawId: string | null): {
  generation: number;
  seq: number;
} | null {
  if (!rawId) return null;
  const parts = rawId.split(':');
  if (parts.length !== 2) return null;
  const [gStr, sStr] = parts;
  if (!/^\d{1,18}$/.test(gStr) || !/^\d{1,18}$/.test(sStr)) return null;
  return { generation: Number(gStr), seq: Number(sStr) };
}

export interface FoldState {
  sandboxId: string | null;
  generation: number;
  lastSeq: number;
  halted: boolean;
  problems: string[];
  policyVersion: string;
  thresholdCents: number;
  seedName: string | null;
  seedSha256: string | null;
  admissionClosed: boolean;
  actions: Map<string, GateAction>;
  ledgerEntries: LedgerEntryRow[];
  receipts: ReceiptRow[];
  balances: Record<string, number>;
  returnedElsewhere: string[];
}

export function createEmptyFoldState(generation = 1): FoldState {
  return {
    sandboxId: null,
    generation,
    lastSeq: 0,
    halted: false,
    problems: [],
    policyVersion: 'v1',
    thresholdCents: 50_000,
    seedName: null,
    seedSha256: null,
    admissionClosed: false,
    actions: new Map<string, GateAction>(),
    ledgerEntries: [],
    receipts: [],
    balances: {},
    returnedElsewhere: [],
  };
}

export function applyGateEvent(state: FoldState, event: GateEvent): FoldState {
  if (state.halted) return state;
  if (event.generation !== state.generation) {
    state.halted = true;
    state.problems.push(
      `generation mismatch: expected ${state.generation}, got ${event.generation}:${event.seq}`,
    );
    return state;
  }
  if (event.seq !== state.lastSeq + 1) {
    state.halted = true;
    state.problems.push(
      `out-of-order event sequence: expected ${state.lastSeq + 1}, got ${event.seq}`,
    );
    return state;
  }

  const d = event.detail ?? {};
  const action = event.action_id ? state.actions.get(event.action_id) : undefined;
  if (event.kind.startsWith('action.') && event.kind !== 'action.proposed' && !action) {
    state.halted = true;
    state.problems.push(
      `event ${event.seq} (${event.kind}) references unknown action ${String(event.action_id)}`,
    );
    return state;
  }

  switch (event.kind) {
    case 'generation.created':
      state.sandboxId = String(d.sandbox_id ?? '');
      state.policyVersion = String(d.policy_version ?? 'v1');
      state.thresholdCents = Number(d.threshold_cents ?? 50_000);
      state.seedName = d.seed ? String(d.seed) : null;
      state.seedSha256 = d.seed_sha256 ? String(d.seed_sha256) : null;
      break;
    case 'action.proposed': {
      const id = String(event.action_id ?? '');
      const existing = state.actions.get(id);
      state.actions.set(id, {
        action_id: id,
        client_request_id: existing?.client_request_id ?? `example:${String(d.run_id ?? '')}:1`,
        run_id: String(d.run_id ?? ''),
        ticket_id: String(d.ticket_id ?? ''),
        operation: (d.operation === 'return_credit' ? 'return_credit' : 'credit') as GateOperation,
        account_id: String(d.account_id ?? ''),
        line_id: String(d.line_id ?? ''),
        amount_cents: Number(d.amount_cents ?? 0),
        currency: 'USD',
        policy_version: state.policyVersion,
        payload_digest: existing?.payload_digest ?? '',
        needs_person: Boolean(d.needs_person),
        state: 'Waiting',
        decided_by: null,
        decided_at: null,
        reason: null,
        created_at: event.at,
      });
      break;
    }
    case 'action.approved':
      if (action) {
        action.state = 'Approved';
        action.decided_by = String(d.by ?? 'visitor');
        action.decided_at = event.at;
      }
      break;
    case 'action.rejected':
      if (action) {
        action.state = 'Rejected';
        action.decided_by = String(d.by ?? 'visitor');
        action.decided_at = event.at;
        action.reason = d.reason == null ? null : String(d.reason);
      }
      break;
    case 'action.expired':
      if (action) {
        action.state = 'Expired';
        action.reason = d.reason == null ? 'closure_reset' : String(d.reason);
      }
      break;
    case 'action.applied':
      if (action) {
        const entryNo = Number(d.entry_no ?? state.ledgerEntries.length + 1);
        const cents = Number(d.amount_cents ?? action.amount_cents);
        const acct = String(d.account_id ?? action.account_id);
        action.state = 'Applied';
        state.ledgerEntries.push({
          entry_no: entryNo,
          action_id: action.action_id,
          account_id: acct,
          line_id: action.line_id,
          operation: action.operation,
          amount_cents: cents,
          created_at: event.at,
        });
        state.balances[acct] = (state.balances[acct] ?? 0) + cents;
        state.receipts.push({
          action_id: action.action_id,
          settlement_status: 'applied',
          reason: null,
          entry_no: entryNo,
          worker_run_id: Number(d.worker_run_id ?? 1),
          settled_at: event.at,
        });
      }
      break;
    case 'action.domain_conflict':
      if (action) {
        const reason = String(d.reason ?? 'domain_conflict');
        action.state = 'DomainConflict';
        action.reason = reason;
        state.receipts.push({
          action_id: action.action_id,
          settlement_status: 'rejected_domain_conflict',
          reason,
          entry_no: null,
          worker_run_id: Number(d.worker_run_id ?? 1),
          settled_at: event.at,
        });
      }
      break;
    case 'generation.closed':
      state.admissionClosed = true;
      break;
    case 'seed.line_returned_elsewhere':
      if (d.line_id) state.returnedElsewhere.push(String(d.line_id));
      break;
    default:
      break;
  }

  state.lastSeq = event.seq;
  return state;
}

export function foldGateEvents(generation: number, events: GateEvent[]): FoldState {
  const state = createEmptyFoldState(generation);
  for (const ev of events) {
    applyGateEvent(state, ev);
    if (state.halted) break;
  }
  return state;
}

export function deriveFoldTotals(state: FoldState): LedgerTotals {
  const states: Record<ActionState, number> = {
    Waiting: 0,
    Approved: 0,
    Applied: 0,
    DomainConflict: 0,
    Rejected: 0,
    Expired: 0,
  };
  for (const act of state.actions.values()) {
    states[act.state] += 1;
  }
  const ledgerTotalCents = state.ledgerEntries.reduce((sum, e) => sum + e.amount_cents, 0);
  let appliedReceipts = 0;
  let conflictReceipts = 0;
  for (const r of state.receipts) {
    if (r.settlement_status === 'applied') appliedReceipts += 1;
    else conflictReceipts += 1;
  }
  return {
    states,
    ledger_entries: state.ledgerEntries.length,
    ledger_total_cents: ledgerTotalCents,
    receipts: { applied: appliedReceipts, rejected_domain_conflict: conflictReceipts },
    balances: { ...state.balances },
    last_event_seq: state.lastSeq,
  };
}

export function reconcileFoldWithSnapshot(
  state: FoldState,
  snapshotActions: GateAction[],
  snapshotTotals?: LedgerTotals | null,
): { ok: boolean; mismatches: string[] } {
  const mismatches: string[] = [];
  for (const snap of snapshotActions) {
    const folded = state.actions.get(snap.action_id);
    if (!folded) {
      mismatches.push(`missing action ${snap.action_id} in fold`);
      continue;
    }
    folded.payload_digest = snap.payload_digest;
    folded.client_request_id = snap.client_request_id;
    if (folded.state !== snap.state) {
      mismatches.push(`state drift on ${snap.action_id}: fold=${folded.state} snap=${snap.state}`);
    }
  }
  if (snapshotTotals && snapshotTotals.last_event_seq === state.lastSeq) {
    const derived = deriveFoldTotals(state);
    if (derived.ledger_total_cents !== snapshotTotals.ledger_total_cents) {
      mismatches.push(
        `ledger_total_cents drift: fold=${derived.ledger_total_cents} snap=${snapshotTotals.ledger_total_cents}`,
      );
    }
    if (derived.ledger_entries !== snapshotTotals.ledger_entries) {
      mismatches.push(
        `ledger_entries drift: fold=${derived.ledger_entries} snap=${snapshotTotals.ledger_entries}`,
      );
    }
  }
  return { ok: mismatches.length === 0 && !state.halted, mismatches };
}
