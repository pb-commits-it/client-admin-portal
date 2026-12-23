export interface PrerenderScreenSpec { outFile: string; markup: string; }
export async function renderAllScreens(): Promise<PrerenderScreenSpec[]> {
  const m = '<main id="main"><p>Demo · fictional client · Synthetic data</p></main>';
  return ['index.html','overview.html','queue.html','replay-readiness.html','traces-config.html'].map(outFile => ({ outFile, markup: m }));
}
