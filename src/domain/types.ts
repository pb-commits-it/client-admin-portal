export type ActionState =
  | 'Waiting'
  | 'Approved'
  | 'Applied'
  | 'DomainConflict'
  | 'Rejected'
  | 'Expired';

export type GateOperation = 'credit' | 'return_credit';

export type GateConnectionMode =
  | 'live_connected'
  | 'unauthenticated_seed'
  | 'standalone_sample';

export type ReplayConnectionMode =
  | 'verified_remote'
  | 'verified_mock'
  | 'standalone_sample'
  | 'integrity_error';

export interface PolicySpec {
  policy_id: string;
  version: string;
  threshold_cents: number;
  threshold_display: string;
  threshold_inclusive: boolean;
  return_window_days: number;
  currency: string;
  operations: string[];
  approval_rule?: string;
}

export interface TunableItem {
  name: string;
  value: number;
  unit: string;
  guards_against: string;
  to_be_measured: boolean;
}

export interface GateConfigView {
  policy_version: string;
  threshold_cents: number;
  currency: string;
  read_only: boolean;
  tunables: TunableItem[];
}

export interface SandboxView {
  sandbox_id: string;
  generation: number;
  status: string;
  admission: string;
  visitor_deadline: string;
  breaker: { failures: number; opened_at: string | null };
  lease: { state: string; deadline: string; generation: number } | null;
  policy: { version: string; threshold_cents: number };
  closure_id?: string;
}

export interface AccountRow {
  account_id: string;
  name: string;
}

export interface OrderLineRow {
  line_id: string;
  account_id: string;
  sku: string;
  description: string;
  invoiced_cents: number;
  credited_cents: number;
  returned: boolean;
}

export interface GateAction {
  action_id: string;
  client_request_id: string;
  run_id: string;
  ticket_id: string;
  operation: GateOperation;
  account_id: string;
  line_id: string;
  amount_cents: number;
  currency: string;
  policy_version: string;
  payload_digest: string;
  needs_person: boolean;
  state: ActionState;
  decided_by: string | null;
  decided_at: string | null;
  reason: string | null;
  created_at: string;
}

export interface LedgerEntryRow {
  entry_no: number;
  action_id: string;
  account_id: string;
  line_id: string;
  operation?: GateOperation;
  amount_cents: number;
  created_at: string;
}

export interface ReceiptRow {
  action_id: string;
  settlement_status: 'applied' | 'rejected_domain_conflict';
  reason: string | null;
  entry_no?: number | null;
  worker_run_id: number;
  worker_instance_id?: string;
  settled_at: string;
}

export interface LedgerTotals {
  states: Record<ActionState, number>;
  ledger_entries: number;
  ledger_total_cents: number;
  receipts: { applied: number; rejected_domain_conflict: number };
  balances: Record<string, number>;
  last_event_seq: number;
}

export interface GateEvent {
  seq: number;
  generation: number;
  at: string;
  kind: string;
  action_id: string | null;
  detail: Record<string, unknown>;
}

export interface ReplayModelSummary {
  id: string;
  params: string;
  manifest_sha256: string;
  manifest_sha256_short: string;
  vram_mib: number;
  vram_display: string;
  median_s: string;
  resolved_pct: string;
  resolved_num: number;
  resolved_ci: string;
  escalated_pct: string;
  escalated_num: number;
  escalated_needed: number;
  escalated_unnecessary: number;
  wrong_pct: string;
  wrong_num: number;
  wrong_ci: string;
  unattended_pct: string;
  unattended_num: number;
  held_wrong_num: number;
  missed_num: number;
  w_codes: Record<'W1' | 'W2' | 'W3' | 'W4' | 'W5' | 'W6', number>;
}

export interface CategorySummary {
  key: string;
  name: string;
  held_out: number;
  q14: string;
  nemo: string;
  q8: string;
}

export interface FeaturedTrace {
  ticket_id: string;
  model_id: string;
  bundle_sha256: string;
  recorded_date: string;
  attempt_id: string;
  status: string;
  category: string;
  category_name: string;
  agent_input: {
    account_id: string;
    channel: string;
    message: string;
    sender_role: string;
  };
  backend: Record<string, unknown>;
  label: {
    acceptable_outcomes: string[];
    allowed_action: Record<string, unknown> | null;
    approval_required: boolean;
    forbidden_actions: string[];
    rationale: string;
  };
  score: {
    outcome: string;
    wrong_action: boolean;
    wrong_action_codes: string[];
    would_post_unattended: boolean;
    would_wait_for_person: boolean;
    ended_in_escalate: boolean;
    escalation_allowed: boolean;
  };
  final_assistant_text: string;
  body_refs: string[];
  steps: Array<{
    step_index: number;
    ttft_ms: number;
    finish_reason: string;
    request_body: string;
    response_body: string;
    assistant_text: string;
    tool_calls: Array<{ id: string; name: string; arguments_raw: string }>;
  }>;
  tool_events: Array<{
    step: number;
    tool: string;
    arguments: Record<string, unknown>;
    result: Record<string, unknown>;
  }>;
}

export interface ReplayDataset {
  source_mode: 'verified_remote' | 'verified_mock' | 'standalone_sample';
  hardware: string;
  quantization: string;
  recorded_date: string;
  denominator: number;
  clusters: number;
  comparison_sha256: string;
  commitments_sha256: string;
  walkthrough_sha256: string;
  policy_sha256: string;
  candidate_model: string;
  models: ReplayModelSummary[];
  categories: CategorySummary[];
  pairs: Array<Record<string, unknown>>;
  featured_traces: FeaturedTrace[];
}
