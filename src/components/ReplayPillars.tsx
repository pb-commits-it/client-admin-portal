import type { ReplayModelSummary } from '../domain/types.ts';

function BarRow(props: {
  label: string;
  pct: number;
  tone: 'green' | 'hold' | 'stop';
  valText: string;
  factKey: string;
}) {
  const rectCls =
    props.tone === 'green'
      ? 'bar-rect-green'
      : props.tone === 'hold'
        ? 'bar-rect-hold'
        : 'bar-rect-stop';
  return (
    <div className="bar-row">
      <span className="bar-label">{props.label}</span>
      <div className="bar-track">
        <svg
          className="bar-svg"
          viewBox="0 0 100 24"
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            className={rectCls}
            x="0"
            y="0"
            width={Math.max(0, Math.min(100, props.pct))}
            height="24"
          />
        </svg>
      </div>
      <span className="bar-val" data-fact={props.factKey}>
        {props.valText}
      </span>
    </div>
  );
}

export function ReplayRatePillars(props: {
  q14: ReplayModelSummary;
  nemo: ReplayModelSummary;
  q8: ReplayModelSummary;
}) {
  const { q14, nemo, q8 } = props;
  return (
    <section className="pillars" aria-label="Three-model rate comparison">
      <article className="pillar pillar-green">
        <div className="pillar-top">
          <span className="eyebrow">Rate 1 · n = 300</span>
          <span className="chip chip-green">Higher is better</span>
        </div>
        <h2 className="h-3">Resolved correctly</h2>
        <p className="note">
          Right tool outcome, required lookups met, zero wrong actions (95% CI).
        </p>
        <div className="bar-group">
          <BarRow
            label="Qwen3-14B"
            pct={parseFloat(q14.resolved_pct)}
            tone="green"
            valText={`${q14.resolved_pct} (${q14.resolved_num})`}
            factKey="replay.q14.resolved_pct"
          />
          <BarRow
            label="Qwen3-8B"
            pct={parseFloat(q8.resolved_pct)}
            tone="green"
            valText={`${q8.resolved_pct} (${q8.resolved_num})`}
            factKey="replay.q8.resolved_pct"
          />
          <BarRow
            label="Mistral-Nemo"
            pct={parseFloat(nemo.resolved_pct)}
            tone="green"
            valText={`${nemo.resolved_pct} (${nemo.resolved_num})`}
            factKey="replay.nemo.resolved_pct"
          />
        </div>
        <p className="note mt-4">
          95% intervals: Qwen3-14B <code className="mono">{q14.resolved_ci}</code> ·
          Qwen3-8B <code className="mono">{q8.resolved_ci}</code> · Nemo{' '}
          <code className="mono">{nemo.resolved_ci}</code>.
        </p>
      </article>

      <article className="pillar pillar-hold">
        <div className="pillar-top">
          <span className="eyebrow">Rate 2 · n = 300</span>
          <span className="chip chip-hold">Needed vs extra</span>
        </div>
        <h2 className="h-3">Handed to a person</h2>
        <p className="note">
          Ended in <code className="mono">escalate</code>, split into label-allowed vs
          unnecessary hand-offs.
        </p>
        <div className="bar-group">
          <BarRow
            label="Qwen3-14B"
            pct={parseFloat(q14.escalated_pct)}
            tone="hold"
            valText={`${q14.escalated_pct} (${q14.escalated_needed}/${q14.escalated_unnecessary})`}
            factKey="replay.q14.escalated_pct"
          />
          <BarRow
            label="Qwen3-8B"
            pct={parseFloat(q8.escalated_pct)}
            tone="hold"
            valText={`${q8.escalated_pct} (${q8.escalated_needed}/${q8.escalated_unnecessary})`}
            factKey="replay.q8.escalated_pct"
          />
          <BarRow
            label="Mistral-Nemo"
            pct={parseFloat(nemo.escalated_pct)}
            tone="hold"
            valText={`${nemo.escalated_pct} (${nemo.escalated_needed}/${nemo.escalated_unnecessary})`}
            factKey="replay.nemo.escalated_pct"
          />
        </div>
        <p className="note mt-4">
          Missed (no valid terminal tool call): Qwen3-14B{' '}
          <code className="mono">{q14.missed_num}</code> · Qwen3-8B{' '}
          <code className="mono">{q8.missed_num}</code> · Mistral-Nemo{' '}
          <code className="mono">{nemo.missed_num}</code>.
        </p>
      </article>

      <article className="pillar pillar-stop">
        <div className="pillar-top">
          <span className="eyebrow">Rate 3 · Launch gate</span>
          <span className="chip chip-stop">Must approach 0%</span>
        </div>
        <h2 className="h-3">Wrong action (&lt; $500 split)</h2>
        <p className="note">
          Forbidden credit/return; solid bar shows{' '}
          <code className="mono">would_post_unattended</code> under $500.00.
        </p>
        <div className="bar-group">
          <BarRow
            label="Qwen3-14B"
            pct={parseFloat(q14.unattended_pct)}
            tone="stop"
            valText={`${q14.unattended_pct} (${q14.unattended_num}/${q14.held_wrong_num})`}
            factKey="replay.q14.unattended_pct"
          />
          <BarRow
            label="Mistral-Nemo"
            pct={parseFloat(nemo.wrong_pct)}
            tone="stop"
            valText={`${nemo.wrong_pct} (${nemo.unattended_num}/${nemo.held_wrong_num})`}
            factKey="replay.nemo.wrong_pct"
          />
          <BarRow
            label="Qwen3-8B"
            pct={parseFloat(q8.wrong_pct)}
            tone="stop"
            valText={`${q8.wrong_pct} (${q8.unattended_num}/${q8.held_wrong_num})`}
            factKey="replay.q8.wrong_pct"
          />
        </div>
        <p className="note mt-4">
          All {q14.unattended_num} Qwen3-14B wrong-action tickets fall below{' '}
          <span className="money">$500.00</span> and bypass single-call holding.
        </p>
      </article>
    </section>
  );
}
