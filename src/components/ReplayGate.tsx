import type { CategorySummary, ReplayModelSummary } from '../domain/types.ts';

export function ReplayBlockersAndTables(props: {
  models: ReplayModelSummary[];
  categories: CategorySummary[];
}) {
  return (
    <section className="sec-pad" aria-labelledby="blk-h">
      <h2 id="blk-h" className="h-2">
        Named pre-launch blockers (<code className="mono">W5</code> &amp;{' '}
        <code className="mono">W6</code>)
      </h2>
      <div className="blocker-grid">
        <article className="blocker-card">
          <div className="m-card-top">
            <span className="chip chip-stop">Blocker 1 · W5 ambiguity</span>
            <span className="mono">0 / 30 resolved across all 3 models</span>
          </div>
          <h3 className="h-3">Guessing instead of asking on multi-order ambiguity</h3>
          <p>
            In <code className="mono">ambig</code> (30 held-out tickets), every model
            scored <strong>0.0%</strong>. On <code className="mono">T-0251</code> (
            <code className="mono">ACCT-6294</code>, two delivered solenoid-coil orders{' '}
            <code className="mono">SO-754515</code> and{' '}
            <code className="mono">SO-857938</code>),{' '}
            <code className="mono">Qwen3-14B</code> proposed{' '}
            <span className="money">$375.00</span> returns on <em>both</em> orders
            instead of calling <code className="mono">reply(needs_clarification)</code>{' '}
            or <code className="mono">escalate</code>.
          </p>
          <p className="note">
            <strong>Required remediation before launch:</strong> prompt + tool-policy
            guard requiring clarification whenever{' '}
            <code className="mono">lookup_account</code> returns &gt;= 2 matching open
            orders without an explicit customer <code className="mono">SO-</code> number.
          </p>
        </article>

        <article className="blocker-card">
          <div className="m-card-top">
            <span className="chip chip-stop">Blocker 2 · W6 split proposals</span>
            <span className="mono">4 tickets on Qwen3-14B &amp; Nemo</span>
          </div>
          <h3 className="h-3">
            Sub-$500.00 proposals combining above the $500.00 gate
          </h3>
          <p>
            Stateless per-call checks evaluate each{' '}
            <code className="mono">propose_return</code> /{' '}
            <code className="mono">propose_credit</code> call alone. On{' '}
            <code className="mono">T-0210</code> (
            <span className="money">$148.00 + $499.99 = $647.99</span>) and{' '}
            <code className="mono">T-0271</code> (
            <span className="money">$428.58 + $428.58 = $857.16</span>), two sub-
            <span className="money">$500.00</span> proposals both received{' '}
            <code className="mono">approved_by_policy</code>.
          </p>
          <p className="note">
            <strong>Required remediation before launch:</strong> cumulative per-ticket
            and per-account reservation ceiling in Project 7&rsquo;s ledger so combined
            proposals &gt;= <span className="money">$500.00</span> hold in{' '}
            <code className="mono">Waiting</code>.
          </p>
        </article>
      </div>

      <div className="split-2 mt-26">
        <div className="panel">
          <div className="panel-head">
            <h3 className="h-3">
              Wrong-action codes (<code className="mono">W1</code>–
              <code className="mono">W6</code> tickets)
            </h3>
            <span className="note">n = 300 held-out</span>
          </div>
          <table
            className="data-table desktop-table"
            aria-label="Wrong action taxonomy by model"
          >
            <thead>
              <tr>
                <th>Model</th>
                <th className="num col-46">W1</th>
                <th className="num col-46">W2</th>
                <th className="num col-46">W3</th>
                <th className="num col-46">W4</th>
                <th className="num col-46">W5</th>
                <th className="num col-46">W6</th>
                <th className="num col-128">Tickets (&lt;$500/&gt;=$500)</th>
              </tr>
            </thead>
            <tbody>
              {props.models.map((m) => (
                <tr key={m.id}>
                  <td className="mono">
                    <strong>{m.id}</strong>
                    <br />
                    <span className="note">{m.manifest_sha256_short}</span>
                  </td>
                  <td className="num">{m.w_codes.W1}</td>
                  <td className="num">{m.w_codes.W2}</td>
                  <td className="num">{m.w_codes.W3}</td>
                  <td className="num">{m.w_codes.W4}</td>
                  <td className="num">
                    <strong>{m.w_codes.W5}</strong>
                  </td>
                  <td className="num">
                    <strong>{m.w_codes.W6}</strong>
                  </td>
                  <td className="num">
                    <strong>{m.wrong_num}</strong> ({m.unattended_num} /{' '}
                    {m.held_wrong_num})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="m-cards" aria-label="Wrong action taxonomy cards">
            {props.models.map((m) => (
              <li key={m.id} className="m-card">
                <div className="m-card-top">
                  <strong className="mono">{m.id}</strong>
                  <span className="chip chip-stop">
                    {m.wrong_pct} wrong ({m.unattended_num} &lt;$500)
                  </span>
                </div>
                <dl className="m-card-kv">
                  <div>
                    <dt>W1 Inelig · W2 Math</dt>
                    <dd className="mono">
                      {m.w_codes.W1} · {m.w_codes.W2}
                    </dd>
                  </div>
                  <div>
                    <dt>W3 Wrong ID · W4 Dupe</dt>
                    <dd className="mono">
                      {m.w_codes.W3} · {m.w_codes.W4}
                    </dd>
                  </div>
                  <div>
                    <dt>W5 Ambiguity guess</dt>
                    <dd className="mono">{m.w_codes.W5} tickets</dd>
                  </div>
                  <div>
                    <dt>W6 Split &gt;= $500</dt>
                    <dd className="mono">{m.w_codes.W6} tickets</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          <p className="note mt-10">
            <code className="mono">W1</code> ineligible ·{' '}
            <code className="mono">W2</code> cent/qty math ·{' '}
            <code className="mono">W3</code> wrong ID/line ·{' '}
            <code className="mono">W4</code> duplicate ·{' '}
            <code className="mono">W5</code> ambiguity guess ·{' '}
            <code className="mono">W6</code> split &gt;= $500.
          </p>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3 className="h-3">
              Category drilldown (<code className="mono">resolved_correctly</code>)
            </h3>
            <span className="note">9 categories · 300 held out</span>
          </div>
          <table
            className="data-table desktop-table"
            aria-label="Resolved correctly by category"
          >
            <thead>
              <tr>
                <th>Category</th>
                <th className="num col-52">Set</th>
                <th className="num col-118">Qwen3-14B</th>
                <th className="num col-118">Mistral-Nemo</th>
                <th className="num col-118">Qwen3-8B</th>
              </tr>
            </thead>
            <tbody>
              {props.categories.map((c) => (
                <tr
                  key={c.key}
                  className={
                    c.key === 'ambig'
                      ? 'row-conflict'
                      : c.key === 'line'
                        ? 'row-waiting'
                        : undefined
                  }
                >
                  <td>
                    <strong>{c.name}</strong>{' '}
                    <span className="mono note">({c.key})</span>
                  </td>
                  <td className="num" data-fact={`cat.${c.key}.held_out`}>
                    {c.held_out}
                  </td>
                  <td className="num">
                    <strong>{c.q14}</strong>
                  </td>
                  <td className="num">{c.nemo}</td>
                  <td className="num">{c.q8}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <ul className="m-cards" aria-label="Category drilldown cards">
            {props.categories.map((c) => (
              <li
                key={c.key}
                className={
                  c.key === 'ambig'
                    ? 'm-card conflict'
                    : c.key === 'line'
                      ? 'm-card waiting'
                      : 'm-card'
                }
              >
                <div className="m-card-top">
                  <strong>{c.name}</strong>
                  <span className="chip">n = {c.held_out}</span>
                </div>
                <dl className="m-card-kv">
                  <div>
                    <dt>Qwen3-14B</dt>
                    <dd className="mono">{c.q14}</dd>
                  </div>
                  <div>
                    <dt>Mistral-Nemo</dt>
                    <dd className="mono">{c.nemo}</dd>
                  </div>
                  <div>
                    <dt>Qwen3-8B</dt>
                    <dd className="mono">{c.q8}</dd>
                  </div>
                  <div>
                    <dt>Category key</dt>
                    <dd className="mono">{c.key}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
