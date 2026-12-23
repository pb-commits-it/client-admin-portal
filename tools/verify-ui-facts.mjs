import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const pins = JSON.parse(readFileSync(resolve(rootDir, 'src/pins/replay-pins.json'), 'utf8'));
const policy = JSON.parse(readFileSync(resolve(rootDir, 'public/sample/support-policy.v1.json'), 'utf8'));
const sampleSbx = JSON.parse(readFileSync(resolve(rootDir, 'public/sample/sample-sandbox.v1.json'), 'utf8'));
const sampleRep = JSON.parse(
  readFileSync(resolve(rootDir, 'public/sample/sample-replay-projection.v1.json'), 'utf8'),
);

const a42 = sampleSbx.actions.find((a) => a.action_id === 'A-1042');
const q14 = sampleRep.models[0];
const nemo = sampleRep.models[1];
const q8 = sampleRep.models[2];

const FACT_MAP = {
  'labels.demo': 'Demo · fictional client',
  'labels.synthetic': 'Synthetic data',
  'labels.standalone_banner': 'Sample data · standalone mode — live approval sandbox not connected',
  'project.slug': 'client-admin-portal',
  'project.route': '/support/client-admin-portal/',
  'project.ci_profile': 'web-static',
  'policy.id': policy.policy_id,
  'policy.threshold': policy.threshold_display,
  'policy.return_days': String(policy.return_window_days),
  'policy.sha256': pins.policy.sha256,
  'policy.sha_short': `${pins.policy.sha256.slice(0, 12)}…`,
  'gate.base': '/support/durable-approval-gate/api/v1/',
  'gate.cookie': 'field_visitor',
  'gate.seed_sha_short': `${sampleSbx.seed.sha256.slice(0, 12)}…`,
  'gate.generation': '1',
  'gate.total_actions': String(sampleSbx.actions.length),
  'gate.waiting_count': String(sampleSbx.totals.states.Waiting),
  'gate.waiting_display': '$1,852.50',
  'gate.applied_count': String(sampleSbx.totals.states.Applied),
  'gate.applied_display': '$2,471.75',
  'gate.conflict_count': String(sampleSbx.totals.states.DomainConflict),
  'gate.rejected_count': String(sampleSbx.totals.states.Rejected),
  'gate.a42.id': a42.action_id,
  'gate.a42.amount': '$1,240.00',
  'gate.a42.digest': a42.payload_digest,
  'gate.a43.amount': '$612.50',
  'replay.base': '/support/shadow-replay-harness/',
  'replay.hardware': sampleRep.hardware,
  'replay.recorded_date': sampleRep.recorded_date,
  'replay.denominator': String(sampleRep.denominator),
  'replay.comp_sha_short': `${sampleRep.comparison_sha256.slice(0, 12)}…`,
  'replay.commit_sha_short': `${sampleRep.commitments_sha256.slice(0, 12)}…`,
  'replay.candidate': sampleRep.candidate_model,
  'replay.q14.sha_short': q14.manifest_sha256_short,
  'replay.q14.vram': q14.vram_display,
  'replay.q14.resolved_pct': q14.resolved_pct,
  'replay.q14.resolved_num': String(q14.resolved_num),
  'replay.q14.escalated_pct': q14.escalated_pct,
  'replay.q14.wrong_pct': q14.wrong_pct,
  'replay.q14.unattended_pct': q14.unattended_pct,
  'replay.q14.unattended_num': String(q14.unattended_num),
  'replay.nemo.sha_short': nemo.manifest_sha256_short,
  'replay.nemo.resolved_pct': nemo.resolved_pct,
  'replay.nemo.escalated_pct': nemo.escalated_pct,
  'replay.nemo.wrong_pct': nemo.wrong_pct,
  'replay.q8.sha_short': q8.manifest_sha256_short,
  'replay.q8.resolved_pct': q8.resolved_pct,
  'replay.q8.escalated_pct': q8.escalated_pct,
  'replay.q8.wrong_pct': q8.wrong_pct,
};

for (const c of sampleRep.categories) {
  FACT_MAP[`cat.${c.key}.held_out`] = String(c.held_out);
}

export function expectedFactValue(key, replayPinsOverride = null) {
  if (replayPinsOverride) {
    const mMap = Object.fromEntries(
      (replayPinsOverride.models ?? []).map((m) => [m.model_id, m.manifest_sha256]),
    );
    if (key === 'replay.comp_sha_short') {
      return `${replayPinsOverride.comparison.sha256.slice(0, 12)}…`;
    }
    if (key === 'replay.commit_sha_short') {
      return `${replayPinsOverride.commitments.sha256.slice(0, 12)}…`;
    }
    if (key === 'replay.q14.sha_short' && mMap['Qwen3-14B']) {
      return `${mMap['Qwen3-14B'].slice(0, 12)}…`;
    }
    if (key === 'replay.nemo.sha_short' && mMap['Mistral-Nemo-Instruct-2407']) {
      return `${mMap['Mistral-Nemo-Instruct-2407'].slice(0, 12)}…`;
    }
    if (key === 'replay.q8.sha_short' && mMap['Qwen3-8B']) {
      return `${mMap['Qwen3-8B'].slice(0, 12)}…`;
    }
  }
  return key in FACT_MAP ? FACT_MAP[key] : null;
}

export function findChromeExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  for (const p of candidates) {
    if (p && existsSync(p)) return p;
  }
  throw new Error('No local Chrome/Chromium executable found');
}

export function pageDomAuditFn() {
  const vw = document.documentElement.clientWidth;
  const sw = document.documentElement.scrollWidth;
  const over = [];
  for (const el of document.querySelectorAll('body *')) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const b = el.getBoundingClientRect();
    if (b.width === 0 || b.height === 0) continue;
    let p = el.parentElement;
    let inScroller = false;
    while (p) {
      const ox = getComputedStyle(p).overflowX;
      if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') {
        inScroller = true;
        break;
      }
      p = p.parentElement;
    }
    if (!inScroller && (b.right > vw + 0.5 || b.left < -0.5)) {
      over.push(`${el.tagName.toLowerCase()}.${[...el.classList].join('.')} [${Math.round(b.left)},${Math.round(b.right)}]`);
    }
  }
  const fonts = [...document.fonts].map((f) => `${f.family} ${f.weight} ${f.status}`);
  const facts = [...document.querySelectorAll('[data-fact]')].map((el) => ({
    key: el.dataset.fact,
    text: (el.textContent ?? '').trim(),
  }));
  const innerText = document.body.innerText;
  const provHeadlines = [...document.querySelectorAll('.prov-strip [data-prov$="headline"]')].map((el) =>
    (el.textContent ?? '').trim(),
  );
  const provBadges = [...document.querySelectorAll('.prov-strip [data-prov$="badge"]')].map((el) =>
    (el.textContent ?? '').trim(),
  );
  const mutButtons = [...document.querySelectorAll('[data-action="approve-selected"], [data-action="reject-selected"], [data-action="reset-sandbox"]')].map(
    (b) => ({ action: b.getAttribute('data-action'), disabled: b.hasAttribute('disabled') }),
  );
  return {
    vw,
    sw,
    overflowPx: Math.max(0, sw - vw),
    over: over.slice(0, 15),
    fonts,
    facts,
    demoVisible: /Demo · fictional client/i.test(innerText),
    syntheticVisible: /Synthetic data/i.test(innerText),
    standaloneBannerVisible: /Sample data · standalone mode — live approval sandbox not connected/i.test(innerText),
    provHeadlines,
    provBadges,
    mutButtons,
    disabledCount: document.querySelectorAll('button[disabled]').length,
  };
}
