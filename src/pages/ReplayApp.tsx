import type { PortalRuntimeState } from '../adapters/router.ts';
import { usePortalController } from '../adapters/use-portal-state.ts';
import {
  ReplayProvenanceStrip,
  StandaloneBanner,
} from '../components/BannersAndStrips.tsx';
import { FooterChrome, HeaderChrome } from '../components/HeaderChrome.tsx';
import { ReplayBlockersAndTables } from '../components/ReplayGate.tsx';
import { ReplayRatePillars } from '../components/ReplayPillars.tsx';
import { safeRelativeHref } from '../domain/format.ts';

export function ReplayView(props: { state: PortalRuntimeState }) {
  const { state } = props;
  const replay = state.replayDataset;
  const q14 = replay?.models[0];
  const nemo = replay?.models[1];
  const q8 = replay?.models[2];

  return (
    <>
      <HeaderChrome
        active="replay"
        crumb="Replay readiness"
        barNote={
          state.replayMode === 'verified_remote'
            ? 'Launch gate: hold · 3 verified bundles'
            : state.replayMode === 'verified_mock'
              ? 'Launch gate: hold · 3 loopback mock bundles'
              : 'Launch gate: hold · sample projection'
        }
        connectedDot={state.replayMode === 'verified_remote'}
      />
      <main id="main" data-gate-mode={state.gateMode} data-replay-mode={state.replayMode}>
        {state.standaloneBannerVisible && (
          <StandaloneBanner bannerText={state.standaloneBannerText} />
        )}

        <ReplayProvenanceStrip
          replayMode={state.replayMode}
          provenance={state.replayProvenance}
          recordedDate={replay?.recorded_date ?? '2026-12-19'}
          comparisonSha256={
            replay?.comparison_sha256 ??
            '326098f2394771b532199442a085d50685d939209fee141e7048b3473f2c2c39'
          }
          commitmentsSha256={
            replay?.commitments_sha256 ??
            '7681f8557dffec8b479b587a6ce7300062c22bfb213ca02c3fb32b747464881f'
          }
          hardware={replay?.hardware ?? 'one 12 GB RTX 5070'}
        />

        {state.replayMode === 'integrity_error' ? (
          <section className="banner banner-stop" role="alert" aria-labelledby="int-h">
            <span className="banner-lamp" aria-hidden="true" />
            <div>
              <h1 id="int-h" className="banner-h">
                Replay bundle integrity verification failed (fail-closed)
              </h1>
              <p className="banner-sub">{state.replayError}</p>
            </div>
            <div className="banner-tags">
              <span className="chip chip-stop">Tamper rejected</span>
            </div>
          </section>
        ) : (
          replay &&
          q14 &&
          nemo &&
          q8 && (
            <>
              <section
                className="banner banner-stop"
                aria-labelledby="rg-verdict"
              >
                <span className="banner-lamp" aria-hidden="true" />
                <div>
                  <h2 id="rg-verdict" className="banner-h">
                    Launch readiness verdict: no-go for unattended &lt; $500.00
                    actions
                  </h2>
                  <p className="banner-sub">
                    <strong data-fact="replay.candidate">{q14.id}</strong>{' '}
                    eliminates ineligible grants (<code className="mono">W1 = 0</code>
                    ) and cent-math errors (<code className="mono">W2 = 0</code>),
                    beating <code className="mono">Qwen3-8B</code> by{' '}
                    <strong>+35.3 pp</strong> and{' '}
                    <code className="mono">Mistral-Nemo-Instruct-2407</code> by{' '}
                    <strong>+41.3 pp</strong> on resolved tickets. Launch remains
                    blocked until <code className="mono">W5</code> ambiguity
                    clarification and <code className="mono">W6</code> cumulative
                    per-ticket caps are enforced.
                  </p>
                </div>
                <div className="banner-tags">
                  <span className="chip chip-stop">
                    {q14.unattended_num} / {replay.denominator} unattended wrong
                  </span>
                  <a
                    className="btn btn-sm btn-ink btn-arrow"
                    href={safeRelativeHref('traces-config.html')}
                  >
                    Open T-0251 trace
                  </a>
                </div>
              </section>

              <section className="page-head" aria-labelledby="rp-h">
                <div>
                  <p className="eyebrow">
                    Project 12 · replay comparison &amp; launch-readiness gate ·{' '}
                    <code className="mono" data-fact="replay.base">
                      /support/shadow-replay-harness/
                    </code>
                  </p>
                  <h1 id="rp-h" className="h-display">
                    <span className="g" data-fact="replay.denominator">
                      {replay.denominator}
                    </span>{' '}
                    held-out tickets across 3 models.
                  </h1>
                  <p className="lead">
                    Consumes Project 10&rsquo;s content-addressed bundles by pinned
                    SHA-256 over public URLs, checking{' '}
                    <code className="mono">release.json</code>,{' '}
                    <code className="mono">manifest.json</code>, and payload digests
                    in the browser before rendering.
                  </p>
                </div>
                <dl className="tblock" aria-label="Pinned replay bundle digests">
                  <div className="tb-wide">
                    <dt>Qwen3-14B (14.8B · Q4_K_M · 9,808 MiB)</dt>
                    <dd className="mono" data-fact="replay.q14.sha_short">
                      {q14.manifest_sha256_short} ({q14.median_s} median)
                    </dd>
                  </div>
                  <div className="tb-wide">
                    <dt>Mistral-Nemo-Instruct-2407 (12B · Q4_K_M · 8,388 MiB)</dt>
                    <dd className="mono" data-fact="replay.nemo.sha_short">
                      {nemo.manifest_sha256_short} ({nemo.median_s} median)
                    </dd>
                  </div>
                  <div className="tb-wide tb-last">
                    <dt>Qwen3-8B (8.2B · Q4_K_M · 5,932 MiB)</dt>
                    <dd className="mono" data-fact="replay.q8.sha_short">
                      {q8.manifest_sha256_short} ({q8.median_s} median)
                    </dd>
                  </div>
                </dl>
              </section>

              <ReplayRatePillars q14={q14} nemo={nemo} q8={q8} />
              <ReplayBlockersAndTables
                models={replay.models}
                categories={replay.categories}
              />
            </>
          )
        )}
      </main>
      <FooterChrome footNote="Cotter & Key is a fictional client. All 300 held-out tickets come from public seed support-replay-v1. Model metrics come from Project 10's field.recorded-run.v1 bundles." />
    </>
  );
}

export function ReplayApp(props: { initialState: PortalRuntimeState }) {
  const ctl = usePortalController(props.initialState);
  return <ReplayView state={ctl.state} />;
}
