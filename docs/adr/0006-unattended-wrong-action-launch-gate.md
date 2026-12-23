# ADR 0006 — Launch-readiness gate keyed on `< $500.00` unattended wrong actions (`W5` and `W6`)

- **Status:** Accepted
- **Decision ID:** D6

## Context

Under `support-policy.v1`, single proposals at or above `$500.00` (`50000` cents) wait for a person, whereas proposals below `$500.00` post unattended. Headline accuracy (`75.3%` on `Qwen3-14B`) hides the risk of sub-`$500.00` wrong actions.

## Decision

Key the pre-launch readiness verdict on `< $500.00` unattended wrong actions (`12.0%` / `36` of `300` held-out tickets on `Qwen3-14B`), surfacing dedicated blocker cards for `W5` multi-order ambiguity guessing (`0 / 30` resolved in `ambig` across all three models) and `W6` sub-`$500.00` split proposals (`4` tickets combining `>= $500.00`).

## Consequences

- Operators see the exact failure modes (`W5`, `W6`) blocking unattended autonomy rather than aggregate accuracy alone.
