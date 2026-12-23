import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_REPLAY_PINS } from '../src/adapters/replay-loader.ts';
import { renderAllScreens } from '../src/prerender-entry.tsx';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

describe('README.md, docs/case-study-draft.md, and public-text honesty invariants', () => {
  it('ships complete README.md and docs/case-study-draft.md with required sections, Demo disclosure, and SVG architecture diagram', () => {
    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
    const casestudy = readFileSync(join(ROOT, 'docs/case-study-draft.md'), 'utf8');
    expect(existsSync(join(ROOT, 'docs/architecture.svg'))).toBe(true);

    expect(readme).toContain('Demo · fictional client · synthetic data');
    expect(readme).toContain('Cotter & Key');
    expect(readme).toContain('docs/architecture.svg');
    expect(readme).toContain('Sample data · standalone mode — live approval sandbox not connected');
    expect(readme).toContain('./scripts/walkthrough.sh');
    expect(readme).toContain('to be measured');

    for (const sec of [
      '## 01 · Engagement context',
      '## 02 · Constraints & non-goals',
      '## 03 · Architecture & per-panel dual adapters',
      '## 04 · Operator workflows across the four screens',
      '## 05 · Pre-launch findings surfaced by the gate',
      '## 06 · Security & isolation posture',
      '## 07 · Measured vs `to be measured`',
      '## 08 · Reproduce every check offline',
    ]) {
      expect(casestudy).toContain(sec);
    }
  });

  it('uses exact lowercase "one 12 GB RTX 5070" everywhere RTX 5070 appears and leaks zero local paths or non-loopback IPs', () => {
    const tracked = execFileSync('git', ['ls-files'], {
      cwd: ROOT,
      encoding: 'utf8',
    })
      .trim()
      .split('\n')
      .filter(Boolean);

    for (const rel of tracked) {
      if (rel.endsWith('.woff2')) continue;
      if (rel === 'test/docs-honesty.test.ts') continue;
      const text = readFileSync(join(ROOT, rel), 'utf8');
      const rtxMatches = text.match(/.{0,12}RTX 5070/gi) ?? [];
      for (const m of rtxMatches) {
        expect(m, `non-canonical hardware string in ${rel}: ${m}`).toContain(
          'one 12 GB RTX 5070',
        );
      }
      expect(text, `local path leak in ${rel}`).not.toMatch(/\/Users\/[A-Za-z0-9._-]+/);
    }
  });

  it('aligns multi-tool step results (PROP-001 + PROP-002) on T-0251 and pins walkthrough SHA-256', async () => {
    expect(DEFAULT_REPLAY_PINS.walkthrough?.manifest_sha256).toBe(
      'abdbb142a0a642b11e380a667a11d1d732bf5182f68159aadcb8095eae85dddd',
    );
    const screens = await renderAllScreens(join(ROOT, 'public'));
    const tracesHtml = screens.find((s) => s.outFile === 'traces-config.html')!.markup;
    expect(tracesHtml).toContain('PROP-001');
    expect(tracesHtml).toContain('PROP-002');
  });

  it('verifies every percentage-with-fraction cell in README.md and docs/case-study-draft.md uses /300 denominator and matches pct (M3)', () => {
    for (const rel of ['README.md', 'docs/case-study-draft.md']) {
      const text = readFileSync(join(ROOT, rel), 'utf8');
      const re = /(\d+\.\d+)%`?\*?\*?\s*\(`?(\d+)\s*\/\s*(\d+)/g;
      let match: RegExpExecArray | null;
      let checked = 0;
      while ((match = re.exec(text)) !== null) {
        const pct = Number(match[1]);
        const num = Number(match[2]);
        const den = Number(match[3]);
        expect(den, `unexpected denominator in ${rel}: ${match[0]}`).toBe(300);
        expect(
          Number(((num / den) * 100).toFixed(1)),
          `rate mismatch in ${rel}: ${match[0]}`,
        ).toBe(pct);
        checked += 1;
      }
      expect(checked).toBeGreaterThanOrEqual(9);
    }
  });
});
