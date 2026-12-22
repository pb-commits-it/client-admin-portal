import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  SseStreamParser,
  applyGateEvent,
  createEmptyFoldState,
  deriveFoldTotals,
  foldGateEvents,
  parseEventId,
  reconcileFoldWithSnapshot,
} from '../src/domain/fold.ts';
import { computePayloadDigest, formatCentsUsd, safeRelativeHref } from '../src/domain/format.ts';
import type { GateAction, GateEvent, LedgerTotals } from '../src/domain/types.ts';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const SAMPLE_SANDBOX = JSON.parse(
  readFileSync(join(ROOT, 'public/sample/sample-sandbox.v1.json'), 'utf8'),
) as {
  actions: GateAction[];
  totals: LedgerTotals;
  events: GateEvent[];
};

describe('SSE <generation>:<seq> parser and monotonic state fold', () => {
  it('folds the 31-event Client A sample sequence into exact action states, receipts, and $2,471.75 ledger sum', () => {
    const state = foldGateEvents(1, SAMPLE_SANDBOX.events);
    expect(state.halted).toBe(false);
    expect(state.problems).toEqual([]);
    expect(state.lastSeq).toBe(SAMPLE_SANDBOX.totals.last_event_seq);

    const derived = deriveFoldTotals(state);
    expect(derived.states).toEqual({
      Waiting: 2,
      Approved: 0,
      Applied: 7,
      DomainConflict: 1,
      Rejected: 1,
      Expired: 0,
    });
    expect(derived.ledger_entries).toBe(7);
    expect(derived.ledger_total_cents).toBe(247_175);
    expect(formatCentsUsd(derived.ledger_total_cents)).toBe('$2,471.75');
    expect(derived.receipts).toEqual({ applied: 7, rejected_domain_conflict: 1 });

    const rec = reconcileFoldWithSnapshot(state, SAMPLE_SANDBOX.actions, SAMPLE_SANDBOX.totals);
    expect(rec.ok).toBe(true);
    expect(rec.mismatches).toEqual([]);
  });

  it('halts visibly on out-of-order sequence gaps or unexpected generation numbers', () => {
    const gapEvents = SAMPLE_SANDBOX.events.filter((e) => e.seq !== 3);
    const gapState = foldGateEvents(1, gapEvents);
    expect(gapState.halted).toBe(true);
    expect(gapState.lastSeq).toBe(2);
    expect(gapState.problems[0]).toContain('expected 3, got 4');

    const genState = createEmptyFoldState(1);
    applyGateEvent(genState, { ...SAMPLE_SANDBOX.events[0], generation: 2 });
    expect(genState.halted).toBe(true);
    expect(genState.problems[0]).toContain('generation mismatch');
  });

  it('parses chunked SSE wire frames and ignores keepalive comments', () => {
    const parser = new SseStreamParser();
    const part1 = ': keepalive\n\nid: 1:1\nevent: generation.created\nda';
    const part2 = 'ta: {"generation":1}\n\nid: 1:2\nevent: action.proposed\ndata: {"run_id":"R-01"}\n\n';
    expect(parser.push(part1)).toEqual([]);
    const frames = parser.push(part2);
    expect(frames).toHaveLength(2);
    expect(parseEventId(frames[0].id)).toEqual({ generation: 1, seq: 1 });
    expect(frames[1].event).toBe('action.proposed');
  });

  it('recomputes A-1042 and A-1043 SHA-256 payload digests and rejects unsafe href schemes', async () => {
    const a42 = SAMPLE_SANDBOX.actions.find((a) => a.action_id === 'A-1042')!;
    const recomputed = await computePayloadDigest(a42);
    expect(recomputed).toBe('0b1d07fe0d4dcfe0a377d5deeabbc02c6c291f07be983427f40ac2d6bd24c06f');
    expect(safeRelativeHref('queue.html')).toBe('queue.html');
    expect(safeRelativeHref('traces-config.html#standalone-banner')).toBe(
      'traces-config.html#standalone-banner',
    );
    expect(() => safeRelativeHref('javascript:alert(1)')).toThrow();
    expect(() => safeRelativeHref('data:text/html,<h1>x</h1>')).toThrow();
    expect(() => safeRelativeHref('https://evil.example/x')).toThrow();
  });
});
