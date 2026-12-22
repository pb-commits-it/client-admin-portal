import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

describe('scripts/walkthrough.sh loopback smoke test', () => {
  it(
    'serves both connected (#7 + #10 mock) and standalone offline modes on 127.0.0.1 with zero sibling repos',
    () => {
      const out = execFileSync('./scripts/walkthrough.sh', ['--smoke'], {
        cwd: ROOT,
        encoding: 'utf8',
        timeout: 25_000,
      });
      expect(out).toContain('WALKTHROUGH_SMOKE=PASS');
    },
    30_000,
  );
});
