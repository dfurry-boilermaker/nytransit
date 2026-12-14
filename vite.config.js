import { skylineSource, sampleSkyline } from './scripts/skyline.mjs';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Static single-page app. `base: './'` keeps asset paths relative so the
// built site works from any subpath (e.g. GitHub Pages project sites).
export default defineConfig({
  base: './',
  plugins: [skylineAssets()],
  server: { port: 5173, open: true },
  build: { target: 'es2022', outDir: 'dist' },
});

// Keep the full source data for regeneration. Sample by neighborhood so the
// smaller skyline retains both banks of the Hudson and the outer boroughs.
function skylineAssets() {
  const read = name => JSON.parse(readFileSync(new URL('./public/data/'+name+'.json',import.meta.url)));
  const source = skylineSource(read('buildings'),read('transit').boroughs);
  const files = new Map();
  for (const name of ['mobile','desktop']) {
    files.set('data/skyline-'+name+'.json',JSON.stringify(sampleSkyline(source,name==='mobile')));
  }
  return {
    name: 'skyline-assets',
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source });
    },
    configureServer(server) {
      for (const [file, source] of files) server.middlewares.use('/' + file, (_, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(source);
      });
    },
  };
}
