import { formatCentsUsd, formatEntryNumber, shortDigest } from '../domain/format.ts';
import type {
  ActionState,
  GateAction,
  LedgerEntryRow,
  LedgerTotals,
  OrderLineRow,
} from '../domain/types.ts';

export type QueueFilterKey =
  | 'All'
  | 'Waiting'
  | 'Applied'
  | 'DomainConflict'
  | 'Rejected';

function stateRank(a: GateAction): number {
  if (a.state === 'Waiting') return 0;
  if (a.state === 'Approved') return 1;
  if (a.state === 'Applied' && a.decided_by === 'visitor') return 2;
  if (a.state === 'DomainConflict') return 3;
  if (a.state === 'Rejected') return 4;
  return 5;
}

function actionChip(
  action: GateAction,
  selected: boolean,
  entryByAction: ReadonlyMap<string, LedgerEntryRow>,
) {
  if (action.state === 'Waiting') {
    return (
      <span className="chip chip-hold">
        {selected ? 'Waiting · selected' : 'Waiting · >= $500'}
      </span>
    );
  }
  if (action.state === 'Approved') {
    return <span className="chip chip-hold">Approved · draining</span>;
  }
  if (action.state === 'Applied') {
    const entry = entryByAction.get(action.action_id);
    const numStr = entry ? formatEntryNumber(entry.entry_no) : '#applied';
    const byStr = action.decided_by ?? 'policy';
    return (
      <span className="chip chip-green">
        Applied · {numStr} ({byStr})
      </span>
    );
  }
  if (action.state === 'DomainConflict') {
    return <span className="chip chip-stop">DomainConflict · $0.00</span>;
  }
  if (action.state === 'Rejected') {
    return (
      <span className="chip chip-muted">
        Rejected · {action.decided_by ?? 'visitor'}
      </span>
    );
  }
  return <span className="chip chip-muted">{action.state}</span>;
}

export function QueueFilterBar(props: {
  totalCount: number;
  totals: LedgerTotals;
  activeFilter: QueueFilterKey;
  searchQuery: string;
  onFilterChange: (next: QueueFilterKey) => void;
  onSearchChange: (q: string) => void;
}) {
  const buttons: Array<{
    key: QueueFilterKey;
    label: string;
    count: number;
    factKey: string;
  }> = [
    { key: 'All', label: 'All proposals', count: props.totalCount, factKey: 'gate.total_actions' },
    {
      key: 'Waiting',
      label: 'Waiting >= $500',
      count: props.totals.states.Waiting,
      factKey: 'gate.waiting_count',
    },
    {
      key: 'Applied',
      label: 'Applied',
      count: props.totals.states.Applied,
      factKey: 'gate.applied_count',
    },
    {
      key: 'DomainConflict',
      label: 'Domain conflict',
      count: props.totals.states.DomainConflict,
      factKey: 'gate.conflict_count',
    },
    {
      key: 'Rejected',
      label: 'Rejected',
      count: props.totals.states.Rejected,
      factKey: 'gate.rejected_count',
    },
  ];

  return (
    <div className="filters" role="region" aria-label="Filter proposals by state">
      <div className="filter-group">
        <span className="flabel">Queue filter</span>
        <div className="fopts">
          {buttons.map((b) => (
            <button
              key={b.key}
              type="button"
              className="fopt-btn"
              aria-pressed={props.activeFilter === b.key}
              onClick={() => props.onFilterChange(b.key)}
              data-filter-key={b.key}
            >
              <span>{b.label}</span>
              <b data-fact={b.factKey}>{b.count}</b>
            </button>
          ))}
        </div>
      </div>
      <div className="filter-group">
        <label className="sr-only" htmlFor="queue-ram-filter">
          Filter proposals in browser memory
        </label>
        <input
          id="queue-ram-filter"
          className="filter-search"
          type="search"
          autoComplete="off"
          placeholder="Filter ID, account, or SKU (RAM)"
          value={props.searchQuery}
          onInput={(e) => props.onSearchChange((e.target as HTMLInputElement).value)}
        />
      </div>
    </div>
  );
}

export function QueueTablePane(props: {
  generation: number;
  seedSha256: string;
  actions: GateAction[];
  orderLines: OrderLineRow[];
  ledgerEntries: LedgerEntryRow[];
  activeFilter: QueueFilterKey;
  searchQuery: string;
  selectedActionId: string;
  onSelectAction: (actionId: string) => void;
}) {
  const lineMap = new Map(props.orderLines.map((l) => [l.line_id, l]));
  const entryMap = new Map(props.ledgerEntries.map((e) => [e.action_id, e]));
  const qNorm = props.searchQuery.trim().toLowerCase();

  const sorted = [...props.actions].sort((a, b) => {
    const r = stateRank(a) - stateRank(b);
    return r !== 0 ? r : a.action_id.localeCompare(b.action_id);
  });

  const visible = sorted.filter((a) => {
    if (props.activeFilter !== 'All' && a.state !== (props.activeFilter as ActionState)) {
      return false;
    }
    if (!qNorm) return true;
    const ln = lineMap.get(a.line_id);
    const hay = `${a.action_id} ${a.ticket_id} ${a.account_id} ${a.line_id} ${ln?.sku ?? ''} ${ln?.description ?? ''}`.toLowerCase();
    return hay.includes(qNorm);
  });

  return (
    <section className="queue-list-pane" aria-labelledby="ql-h">
      <div className="panel-head">
        <h2 id="ql-h" className="h-3">
          Generation {props.generation} actions (
          <code className="mono">GET /api/v1/actions</code>)
        </h2>
        <span className="note">
          Seed{' '}
          <code className="mono" data-fact="gate.seed_sha_short">
            {shortDigest(props.seedSha256, 12)}
          </code>
        </span>
      </div>
      <table className="data-table desktop-table" aria-label="Approval queue actions">
        <thead>
          <tr>
            <th className="col-94">Action</th>
            <th>Account &amp; order line</th>
            <th className="col-116">Operation</th>
            <th className="num col-108">Amount</th>
            <th className="col-184">State &amp; receipt</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((act) => {
            const ln = lineMap.get(act.line_id);
            const selected = act.action_id === props.selectedActionId;
            const trCls = selected
              ? 'q-row q-clickable row-selected'
              : act.state === 'Waiting'
                ? 'q-row q-clickable row-waiting'
                : act.state === 'DomainConflict'
                  ? 'q-row q-clickable row-conflict'
                  : 'q-row q-clickable';
            return (
              <tr
                key={act.action_id}
                className={trCls}
                data-state={act.state}
                data-action-id={act.action_id}
                onClick={() => props.onSelectAction(act.action_id)}
              >
                <td className="mono">
                  <strong>{act.action_id}</strong>
                  <br />
                  <span className="note">{act.ticket_id}</span>
                </td>
                <td>
                  <strong>{act.account_id}</strong> ·{' '}
                  <span className="mono">{act.line_id}</span>
                  <br />
                  <span className="note">
                    {ln ? `${ln.sku} · ${ln.description}` : act.line_id}
                  </span>
                </td>
                <td className="mono">{act.operation}</td>
                <td className="num">{formatCentsUsd(act.amount_cents)}</td>
                <td>{actionChip(act, selected, entryMap)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <ul className="m-cards" aria-label="Approval queue action cards">
        {visible.map((act) => {
          const ln = lineMap.get(act.line_id);
          const selected = act.action_id === props.selectedActionId;
          const cardCls = selected
            ? 'm-card q-row selected'
            : act.state === 'Waiting'
              ? 'm-card q-row waiting'
              : act.state === 'DomainConflict'
                ? 'm-card q-row conflict'
                : 'm-card q-row';
          return (
            <li
              key={act.action_id}
              className={cardCls}
              data-state={act.state}
              onClick={() => props.onSelectAction(act.action_id)}
            >
              <div className="m-card-top">
                <strong className="mono">
                  {act.action_id} · {act.ticket_id}
                </strong>
                {actionChip(act, selected, entryMap)}
              </div>
              <p>
                <strong>{act.account_id}</strong> ·{' '}
                <span className="mono">{act.line_id}</span> —{' '}
                {ln ? `${ln.sku} · ${ln.description}` : act.line_id}
              </p>
              <dl className="m-card-kv">
                <div>
                  <dt>Operation</dt>
                  <dd className="mono">{act.operation}</dd>
                </div>
                <div>
                  <dt>Amount</dt>
                  <dd className="money">{formatCentsUsd(act.amount_cents)}</dd>
                </div>
              </dl>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
