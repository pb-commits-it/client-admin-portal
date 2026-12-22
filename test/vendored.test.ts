import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const VENDOR_DIR = 'src/vendor/field-kit-design';
const VENDOR_ABS = join(ROOT, VENDOR_DIR);

interface VendoredEntry {
  path: string;
  sha256: string;
  origin: string;
}

interface VendoredDoc {
  source: string;
  package: string;
  commit: string;
  entries: VendoredEntry[];
}

interface BinaryEntry {
  path: string;
  sha256: string;
  bytes: number;
  kind: string;
  license: string;
  license_path: string;
}

function sha256File(absPath: string): string {
  return createHash('sha256').update(readFileSync(absPath)).digest('hex');
}

function walkFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? walkFiles(join(dir, entry.name))
      : [relative(ROOT, join(dir, entry.name)).split(sep).join('/')],
  );
}

describe('web-static skeleton & vendored @field-kit/design integrity', () => {
  it('pins @field-kit/design to field-kit commit 4c93048830f04846f525746f1b6e765e60431bca with exact SHA-256s', () => {
    const doc = JSON.parse(
      readFileSync(join(VENDOR_ABS, 'VENDORED.json'), 'utf8'),
    ) as VendoredDoc;
    expect(doc.source).toBe('pb-commits-it/field-kit');
    expect(doc.package).toBe('@field-kit/design');
    expect(doc.commit).toBe('4c93048830f04846f525746f1b6e765e60431bca');
    expect(doc.entries.length).toBeGreaterThan(20);

    const listed = new Set<string>([`${VENDOR_DIR}/VENDORED.json`]);
    for (const entry of doc.entries) {
      listed.add(entry.path);
      const abs = join(ROOT, entry.path);
      expect(existsSync(abs), `missing ${entry.path}`).toBe(true);
      expect(sha256File(abs), `sha256 mismatch for ${entry.path}`).toBe(
        entry.sha256,
      );
    }

    const unlisted = walkFiles(VENDOR_ABS).filter((p) => !listed.has(p));
    expect(unlisted).toEqual([]);
  });

  it('tracks every vendored .woff2 font in .field/binaries.json with OFL-1.1 license text', () => {
    const binaries = JSON.parse(
      readFileSync(join(ROOT, '.field/binaries.json'), 'utf8'),
    ) as { schema: string; files: BinaryEntry[] };
    expect(binaries.schema).toBe('field.binaries.v1');
    expect(binaries.files).toHaveLength(5);

    for (const item of binaries.files) {
      expect(item.kind).toBe('font');
      expect(item.license).toBe('OFL-1.1');
      const fontBytes = readFileSync(join(ROOT, item.path));
      expect(fontBytes.byteLength).toBe(item.bytes);
      expect(sha256File(join(ROOT, item.path))).toBe(item.sha256);
      expect(existsSync(join(ROOT, item.license_path))).toBe(true);
    }
  });

  it('enforces single-ecosystem web-static lockfile (no Python pyproject.toml or uv.lock) and workflow policy', () => {
    expect(existsSync(join(ROOT, 'package.json'))).toBe(true);
    expect(existsSync(join(ROOT, 'package-lock.json'))).toBe(true);
    expect(readFileSync(join(ROOT, '.node-version'), 'utf8').trim()).toBe(
      '24.8.0',
    );
    expect(existsSync(join(ROOT, 'pyproject.toml'))).toBe(false);
    expect(existsSync(join(ROOT, 'uv.lock'))).toBe(false);

    const wfOut = execFileSync('python3', ['scripts/check_workflows.py'], {
      cwd: ROOT,
      encoding: 'utf8',
    }).trim();
    expect(wfOut).toBe('PASS');
  });

  it('verifies public/sample/manifest.json SHA-256 and byte-length inventory', () => {
    const sampleDir = join(ROOT, 'public/sample');
    const manifest = JSON.parse(
      readFileSync(join(sampleDir, 'manifest.json'), 'utf8'),
    ) as {
      schema: string;
      files: Array<{ path: string; bytes: number; sha256: string }>;
    };
    expect(manifest.schema).toBe('portal.sample-manifest.v1');
    expect(manifest.files.map((f) => f.path).sort()).toEqual([
      'sample-replay-projection.v1.json',
      'sample-sandbox.v1.json',
      'support-policy.v1.json',
    ]);
    for (const item of manifest.files) {
      const abs = join(sampleDir, item.path);
      expect(existsSync(abs)).toBe(true);
      expect(readFileSync(abs).byteLength).toBe(item.bytes);
      expect(sha256File(abs)).toBe(item.sha256);
    }
  });
});
