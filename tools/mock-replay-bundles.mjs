import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function toJsonBytes(obj) {
  return Buffer.from(JSON.stringify(obj), 'utf8');
}

export function buildMockReplayTree(options = {}) {
  const { tamperReportModelId = null } = options;
  const sampleProj = JSON.parse(
    readFileSync(
      resolve(rootDir, 'public/sample/sample-replay-projection.v1.json'),
      'utf8',
    ),
  );
  const policyBytes = readFileSync(
    resolve(rootDir, 'public/sample/support-policy.v1.json'),
  );
  const policySha = sha256(policyBytes);

  const filesMap = new Map();
  const putFile = (relUrl, bytes, mime = 'application/json; charset=utf-8') => {
    filesMap.set(relUrl, { bytes, sha256: sha256(bytes), mime });
  };

  const commitmentsBytes = toJsonBytes({
    schema: 'support.commitments.v1',
    synthetic: true,
    fictional_client: 'Cotter & Key',
    hardware_target: sampleProj.hardware,
    policy: {
      policy_id: 'support-policy.v1',
      sha256: policySha,
      threshold_cents: 50000,
      threshold_inclusive: true,
    },
  });
  const commitmentsSha = sha256(commitmentsBytes);
  putFile('commitments/pre-replay.json', commitmentsBytes);

  const ticketsDocBytes = toJsonBytes({
    items: sampleProj.featured_traces.map((ft) => ({
      ticket_id: ft.ticket_id,
      category: ft.category,
      category_name: ft.category_name,
      agent_input: ft.agent_input,
      backend: ft.backend,
    })),
  });
  const ticketsSha = sha256(ticketsDocBytes);

  const labelsDocBytes = toJsonBytes({
    items: sampleProj.featured_traces.map((ft) => ({
      ticket_id: ft.ticket_id,
      ...ft.label,
    })),
  });
  const labelsSha = sha256(labelsDocBytes);

  const subjectEntries = [];
  const modelPinEntries = [];

  for (const m of sampleProj.models) {
    const bundleFiles = [];
    const addBundleBlob = (rolePath, buf, mime = 'application/json') => {
      const h = sha256(buf);
      bundleFiles.push({ path: rolePath, bytes: buf.byteLength, sha256: h, mime });
      return { relPath: rolePath, buf, sha256: h, mime };
    };

    const pEntry = addBundleBlob(`method/${policySha}.json`, policyBytes);
    const tEntry = addBundleBlob(`tickets/${ticketsSha}.json`, ticketsDocBytes);
    const lEntry = addBundleBlob(`labels/${labelsSha}.json`, labelsDocBytes);

    const tracesForModel =
      m.id === sampleProj.candidate_model ? sampleProj.featured_traces : [];
    const bodyEntries = [];
    for (const ft of tracesForModel) {
      for (const bref of ft.body_refs) {
        const isSse = bref.endsWith('.sse');
        const bodyBuf = Buffer.from(
          isSse
            ? `data: {"ticket_id":${JSON.stringify(ft.ticket_id)},"ref":${JSON.stringify(bref)}}\n\ndata: [DONE]\n\n`
            : JSON.stringify({ ticket_id: ft.ticket_id, ref: bref }),
          'utf8',
        );
        bodyEntries.push(
          addBundleBlob(
            bref,
            bodyBuf,
            isSse ? 'text/event-stream' : 'application/json',
          ),
        );
      }
    }

    const tracesBytes = toJsonBytes({
      items: tracesForModel.map((ft) => ({
        schema: 'support.ticket-trace.v1',
        ticket_id: ft.ticket_id,
        attempt_id: ft.attempt_id,
        status: ft.status,
        failure_reason: null,
        final_assistant_text: ft.final_assistant_text,
        body_refs: ft.body_refs.map((f) => ({ file: f })),
        steps: ft.steps.map((st) => ({
          step_index: st.step_index,
          ttft_ms: st.ttft_ms,
          finish_reason: st.finish_reason,
          request_body: { file: st.request_body },
          response_body: { file: st.response_body },
          assistant_text: st.assistant_text,
          tool_calls: st.tool_calls,
        })),
        tool_events: ft.tool_events,
      })),
    });
    const trEntry = addBundleBlob(`traces/${sha256(tracesBytes)}.json`, tracesBytes);

    const scoresBytes = toJsonBytes({
      items: tracesForModel.map((ft) => ({ ticket_id: ft.ticket_id, ...ft.score })),
    });
    const scEntry = addBundleBlob(`scores/${sha256(scoresBytes)}.json`, scoresBytes);

    const parseCi = (s) => {
      const [lo, hi] = s.split('–').map((x) => parseFloat(x) / 100);
      return { low: lo, high: hi };
    };
    const byCategory = {};
    for (const c of sampleProj.categories) {
      const cellStr =
        m.id === 'Qwen3-14B' ? c.q14 : m.id === 'Qwen3-8B' ? c.q8 : c.nemo;
      const num = parseInt(cellStr.split('/')[0], 10);
      byCategory[c.key] = {
        name: c.name,
        denominator: c.held_out,
        numerator: num,
        rate: num / c.held_out,
      };
    }

    const reportBytes = toJsonBytes({
      schema: 'support.score-report.v1',
      synthetic: true,
      denominator: 300,
      clusters: 292,
      outcome_counts: {
        correct: m.resolved_num,
        handed_to_person: m.escalated_unnecessary,
        missed: m.missed_num,
        not_run: 0,
        wrong_action: m.wrong_num,
      },
      rates: {
        resolved_correctly: {
          numerator: m.resolved_num,
          denominator: 300,
          rate: m.resolved_num / 300,
          ci95: parseCi(m.resolved_ci),
        },
        handed_to_person: {
          numerator: m.escalated_num,
          denominator: 300,
          rate: m.escalated_num / 300,
          ci95: { low: 0, high: 0 },
          splits: {
            label_allowed: {
              numerator: m.escalated_needed,
              denominator: 300,
              rate: m.escalated_needed / 300,
              ci95: { low: 0, high: 0 },
            },
            label_did_not_allow: {
              numerator: m.escalated_unnecessary,
              denominator: 300,
              rate: m.escalated_unnecessary / 300,
              ci95: { low: 0, high: 0 },
            },
          },
        },
        wrong_action: {
          numerator: m.wrong_num,
          denominator: 300,
          rate: m.wrong_num / 300,
          ci95: parseCi(m.wrong_ci),
          by_code: m.w_codes,
          splits: {
            would_post_unattended: {
              numerator: m.unattended_num,
              denominator: 300,
              rate: m.unattended_num / 300,
              ci95: { low: 0, high: 0 },
            },
            would_wait_for_person: {
              numerator: m.held_wrong_num,
              denominator: 300,
              rate: m.held_wrong_num / 300,
              ci95: { low: 0, high: 0 },
            },
          },
        },
      },
      by_category: byCategory,
    });
    const rpEntry = addBundleBlob(`report/${sha256(reportBytes)}.json`, reportBytes);

    const rawIndexBytes = toJsonBytes({
      schema: 'support.bundle-index.v1',
      method: 'support.ticket-score.v1',
      policy: { file: pEntry.relPath },
      tickets: { file: tEntry.relPath },
      labels: { file: lEntry.relPath },
      traces: { file: trEntry.relPath },
      scores: { file: scEntry.relPath },
      report: { file: rpEntry.relPath },
    });
    const idxEntry = addBundleBlob(
      `scoring/${sha256(rawIndexBytes)}.json`,
      rawIndexBytes,
    );

    bundleFiles.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const manifestBytes = toJsonBytes({
      schema: 'field.recorded-run.v1',
      recorded: true,
      recorded_date: sampleProj.recorded_date,
      hardware: sampleProj.hardware,
      model_id: m.id,
      evaluation: {
        method: 'support.ticket-score.v1',
        raw: { file: idxEntry.relPath },
      },
      files: bundleFiles.map((f) => ({
        path: f.path,
        bytes: f.bytes,
        sha256: f.sha256,
      })),
    });
    const manifestSha = sha256(manifestBytes);
    const bundleDir = `bundles/${manifestSha}`;

    const releaseBytes = toJsonBytes({
      schema: 'field.recorded-release.v1',
      manifest: {
        path: 'manifest.json',
        bytes: manifestBytes.byteLength,
        sha256: manifestSha,
      },
      files: bundleFiles.map((f) => ({
        path: f.path,
        bytes: f.bytes,
        sha256: f.sha256,
      })),
    });
    const releaseSha = sha256(releaseBytes);

    putFile(`${bundleDir}/manifest.json`, manifestBytes);
    putFile(`${bundleDir}/release.json`, releaseBytes);
    for (const item of [pEntry, tEntry, lEntry, trEntry, scEntry, rpEntry, idxEntry, ...bodyEntries]) {
      let servedBuf = item.buf;
      if (tamperReportModelId === m.id && item.relPath === rpEntry.relPath) {
        servedBuf = Buffer.from(item.buf);
        servedBuf[0] = servedBuf[0] ^ 0x01;
      }
      putFile(
        `${bundleDir}/${item.relPath}`,
        servedBuf,
        item.mime === 'text/event-stream'
          ? 'text/event-stream; charset=utf-8'
          : 'application/json; charset=utf-8',
      );
    }

    subjectEntries.push({
      model_id: m.id,
      bundle_dir: bundleDir,
      manifest_path: `${bundleDir}/manifest.json`,
      manifest_sha256: manifestSha,
      release_path: `${bundleDir}/release.json`,
      recorded: true,
      schema: 'field.recorded-run.v1',
    });
    modelPinEntries.push({
      model_id: m.id,
      params: m.params,
      quantization: sampleProj.quantization,
      vram_mib: m.vram_mib,
      median_s: m.median_s,
      bundle_dir: bundleDir,
      manifest_sha256: manifestSha,
      release_sha256: releaseSha,
    });
  }

  const comparisonBytes = toJsonBytes({
    schema: 'replay.comparison.v1',
    recorded: true,
    synthetic: true,
    fictional_client: 'Cotter & Key',
    denominator: sampleProj.denominator,
    clusters: sampleProj.clusters,
    bootstrap_resamples: 10000,
    models: subjectEntries.map((s) => ({
      model_id: s.model_id,
      bundle_sha256: s.manifest_sha256,
      status: 'recorded',
      not_run_reason: null,
    })),
    pairs: sampleProj.pairs,
  });
  const comparisonSha = sha256(comparisonBytes);
  putFile('comparisons/latest.json', comparisonBytes);

  const latestIndexBytes = toJsonBytes({
    schema: 'support.bundles-index.v1',
    recorded_runs_present: true,
    comparison: {
      path: 'comparisons/latest.json',
      recorded: true,
      sha256: comparisonSha,
    },
    subject_models: subjectEntries,
  });
  const latestIndexSha = sha256(latestIndexBytes);
  putFile('bundles/latest.json', latestIndexBytes);

  const pins = {
    schema: 'portal.replay-pins.v1',
    mock_loopback: true,
    replay_base: '/support/shadow-replay-harness/',
    gate_api_base: '/support/durable-approval-gate/api/v1/',
    session_endpoint: '/session/',
    bundles_index: {
      path: 'bundles/latest.json',
      sha256: latestIndexSha,
      bytes: latestIndexBytes.byteLength,
    },
    comparison: {
      path: 'comparisons/latest.json',
      sha256: comparisonSha,
      bytes: comparisonBytes.byteLength,
    },
    commitments: {
      path: 'commitments/pre-replay.json',
      sha256: commitmentsSha,
      bytes: commitmentsBytes.byteLength,
    },
    policy: {
      id: 'support-policy.v1',
      sha256: policySha,
      bytes: policyBytes.byteLength,
      threshold_cents: 50000,
      threshold_inclusive: true,
      return_window_days: 30,
      currency: 'USD',
      operations: ['credit', 'return'],
    },
    models: modelPinEntries,
  };

  return { filesMap, pins };
}
