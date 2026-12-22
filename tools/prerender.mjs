import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = resolve(rootDir, 'dist');
const ssrDir = resolve(rootDir, '.build/ssr');

async function prerender() {
  const ssrUrl = pathToFileURL(resolve(ssrDir, 'prerender-entry.js')).href;
  const { renderAllScreens } = await import(ssrUrl);
  const screens = await renderAllScreens(distDir);

  const assetsDir = resolve(distDir, 'assets');
  const fontFiles = readdirSync(assetsDir)
    .filter((f) => f.endsWith('.woff2'))
    .sort();
  const preloadLinks = fontFiles
    .map(
      (f) =>
        `  <link rel="preload" href="./assets/${f}" as="font" type="font/woff2" crossorigin>`,
    )
    .join('\n');

  for (const spec of screens) {
    const outPath = resolve(distDir, spec.outFile);
    const tpl = readFileSync(outPath, 'utf8');
    if (!tpl.includes('<!--PRERENDER_BODY-->')) {
      throw new Error(`Missing <!--PRERENDER_BODY--> marker in ${spec.outFile}`);
    }
    const withPreload = preloadLinks
      ? tpl.replace('<title>', () => `${preloadLinks}\n  <title>`)
      : tpl;
    const html = withPreload.replace('<!--PRERENDER_BODY-->', () => spec.markup);
    writeFileSync(outPath, html, 'utf8');
  }

  rmSync(resolve(rootDir, '.build'), { recursive: true, force: true });
}

prerender().catch((err) => {
  process.stderr.write(`${String(err?.stack ?? err)}\n`);
  process.exit(1);
});
