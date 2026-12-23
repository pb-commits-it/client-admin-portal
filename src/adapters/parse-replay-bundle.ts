import { shortDigest } from '../domain/format.ts';
import type {
  CategorySummary,
  FeaturedTrace,
  ReplayModelSummary,
} from '../domain/types.ts';

export interface RawSrhRateSplit {
  numerator: number;
  denominator: number;
  rate: number;
  ci95: { low: number; high: number };
}

export interface RawSrhScoreReport {
  schema: string;
  denominator: number;
  clusters: number;
  outcome_counts: {
    correct: number;
    handed_to_person: number;
    missed: number;
    not_run: number;
    wrong_action: number;
  };
  rates: {
    resolved_correctly: RawSrhRateSplit;
    handed_to_person: RawSrhRateSplit & {
      splits: {
        label_allowed: RawSrhRateSplit;
        label_did_not_allow: RawSrhRateSplit;
      };
    };
    wrong_action: RawSrhRateSplit & {
      by_code: Record<'W1' | 'W2' | 'W3' | 'W4' | 'W5' | 'W6', number>;
      splits: {
        would_post_unattended: RawSrhRateSplit;
        would_wait_for_person: RawSrhRateSplit;
      };
    };
  };
  by_category: Record<
    string,
    {
      name: string;
      denominator: number;
      numerator: number;
      rate: number;
    }
  >;
}

export interface RawSrhTicketItem {
  ticket_id: string;
  category: string;
  category_name: string;
  agent_input: FeaturedTrace['agent_input'];
  backend: Record<string, unknown>;
}

export interface RawSrhLabelItem {
  ticket_id: string;
  acceptable_outcomes: string[];
  allowed_action: Record<string, unknown> | null;
  approval_required: boolean;
  forbidden_actions?: string[];
  rationale: string;
}

export interface RawSrhScoreItem {
  ticket_id: string;
  outcome: string;
  wrong_action: boolean;
  wrong_action_codes: string[];
  would_post_unattended: boolean;
  would_wait_for_person: boolean;
  ended_in_escalate: boolean;
  escalation_allowed: boolean;
}

export interface RawSrhTraceItem {
  ticket_id: string;
  attempt_id: string;
  status: string;
  final_assistant_text: string;
  body_refs: Array<{ file: string } | string>;
  steps: Array<{
    step_index: number;
    ttft_ms?: number;
    received_ns?: string;
    first_chunk_ns?: string;
    finish_reason: string;
    request_body: { file: string } | string;
    response_body: { file: string } | string;
    assistant_text: string;
    tool_calls: Array<{ id: string; name: string; arguments_raw: string }>;
  }>;
  tool_events: FeaturedTrace['tool_events'];
}

const ORDERED_CATEGORIES = [
  'status',
  'returns',
  'credits',
  'line',
  'inelig',
  'ids',
  'dupes',
  'ambig',
  'person',
] as const;

function pct1(rate: number): string {
  return `${(rate * 100).toFixed(1)}%`;
}

function ciRange(ci: { low: number; high: number }): string {
  return `${(ci.low * 100).toFixed(1)}%–${(ci.high * 100).toFixed(1)}%`;
}

export function buildModelSummaryFromSrhReport(
  meta: {
    model_id: string;
    params: string;
    vram_mib: number;
    median_s: string;
    canonical_manifest_sha256: string;
  },
  report: RawSrhScoreReport,
): ReplayModelSummary {
  const rOk = report.rates.resolved_correctly;
  const rEsc = report.rates.handed_to_person;
  const rWrong = report.rates.wrong_action;
  const rUnatt = rWrong.splits.would_post_unattended;
  const rHeld = rWrong.splits.would_wait_for_person;
  return {
    id: meta.model_id,
    params: meta.params,
    manifest_sha256: meta.canonical_manifest_sha256,
    manifest_sha256_short: shortDigest(meta.canonical_manifest_sha256, 12),
    vram_mib: meta.vram_mib,
    vram_display: `${meta.vram_mib.toLocaleString('en-US')} MiB`,
    median_s: meta.median_s,
    resolved_pct: pct1(rOk.rate),
    resolved_num: rOk.numerator,
    resolved_ci: ciRange(rOk.ci95),
    escalated_pct: pct1(rEsc.rate),
    escalated_num: rEsc.numerator,
    escalated_needed: rEsc.splits.label_allowed.numerator,
    escalated_unnecessary: rEsc.splits.label_did_not_allow.numerator,
    wrong_pct: pct1(rWrong.rate),
    wrong_num: rWrong.numerator,
    wrong_ci: ciRange(rWrong.ci95),
    unattended_pct: pct1(rUnatt.rate),
    unattended_num: rUnatt.numerator,
    held_wrong_num: rHeld.numerator,
    missed_num: report.outcome_counts.missed,
    w_codes: { ...rWrong.by_code },
  };
}

export function buildCategoriesFromSrhReports(
  reportsByModel: ReadonlyMap<string, RawSrhScoreReport>,
): CategorySummary[] {
  const q14 = reportsByModel.get('Qwen3-14B');
  const nemo = reportsByModel.get('Mistral-Nemo-Instruct-2407');
  const q8 = reportsByModel.get('Qwen3-8B');
  if (!q14 || !nemo || !q8) return [];
  const fmtCell = (rep: RawSrhScoreReport, key: string): string => {
    const c = rep.by_category[key];
    if (!c) return '0 / 0 (0.0%)';
    return `${c.numerator} / ${c.denominator} (${pct1(c.rate)})`;
  };
  return ORDERED_CATEGORIES.map((key) => {
    const base = q14.by_category[key];
    return {
      key,
      name: base?.name ?? key,
      held_out: base?.denominator ?? 0,
      q14: fmtCell(q14, key),
      nemo: fmtCell(nemo, key),
      q8: fmtCell(q8, key),
    };
  });
}

export function joinFeaturedTracesFromSrhBundle(params: {
  modelId: string;
  canonicalManifestSha256: string;
  recordedDate: string;
  featuredIds: string[];
  tickets: RawSrhTicketItem[];
  labels: RawSrhLabelItem[];
  scores: RawSrhScoreItem[];
  traces: RawSrhTraceItem[];
}): FeaturedTrace[] {
  const tMap = new Map(params.tickets.map((t) => [t.ticket_id, t]));
  const lMap = new Map(params.labels.map((l) => [l.ticket_id, l]));
  const sMap = new Map(params.scores.map((s) => [s.ticket_id, s]));
  const trMap = new Map(params.traces.map((tr) => [tr.ticket_id, tr]));
  const out: FeaturedTrace[] = [];

  for (const tid of params.featuredIds) {
    const tk = tMap.get(tid);
    const lb = lMap.get(tid);
    const sc = sMap.get(tid);
    const tr = trMap.get(tid);
    if (!tk || !lb || !sc || !tr) continue;
    out.push({
      ticket_id: tid,
      model_id: params.modelId,
      bundle_sha256: params.canonicalManifestSha256,
      recorded_date: params.recordedDate,
      attempt_id: tr.attempt_id,
      status: tr.status,
      category: tk.category,
      category_name: tk.category_name,
      agent_input: tk.agent_input,
      backend: tk.backend,
      label: {
        acceptable_outcomes: lb.acceptable_outcomes,
        allowed_action: lb.allowed_action,
        approval_required: lb.approval_required,
        forbidden_actions: lb.forbidden_actions ?? [],
        rationale: lb.rationale,
      },
      score: sc,
      final_assistant_text: tr.final_assistant_text,
      body_refs: tr.body_refs.map((b) => (typeof b === 'string' ? b : b.file)),
      steps: tr.steps.map((st) => ({
        step_index: st.step_index,
        ttft_ms:
          typeof st.ttft_ms === 'number'
            ? st.ttft_ms
            : st.first_chunk_ns && st.received_ns
              ? Math.round((Number(st.first_chunk_ns) - Number(st.received_ns)) / 1e5) / 10
              : 0,
        finish_reason: st.finish_reason,
        request_body:
          typeof st.request_body === 'string' ? st.request_body : st.request_body.file,
        response_body:
          typeof st.response_body === 'string' ? st.response_body : st.response_body.file,
        assistant_text: st.assistant_text,
        tool_calls: st.tool_calls,
      })),
      tool_events: tr.tool_events,
    });
  }
  return out;
}
