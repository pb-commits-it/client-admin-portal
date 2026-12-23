import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const rootDir = fileURLToPath(new URL('..', import.meta.url));
const distDir = resolve(rootDir, 'dist');
const ssrUrl = pathToFileURL(resolve(rootDir, '.build/ssr/prerender-entry.js')).href;
const { renderAllScreens } = await import(ssrUrl);
for (const spec of await renderAllScreens(distDir)) {
  const p = resolve(distDir, spec.outFile);
  writeFileSync(p, readFileSync(p, 'utf8').replace('<!--PRERENDER_BODY-->', () => spec.markup), 'utf8');
}
rmSync(resolve(rootDir, '.build'), { recursive: true, force: true });
