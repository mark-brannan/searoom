import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// The expert review pack (src/review/pack.ts), built after the app into the
// same dist (npm's postbuild), so one Pages build publishes it at
// <base>review/. A build of its own keeps the app's chunks as they are: as a
// second input of the app's build it would pull the scene code into the
// app's first load.
//
// The base is the one the app was just built under, read back from its
// index.html: a preview site builds with --base /searoom/preview/<slug>/,
// and that flag reaches the app's build only.
const appHtml = readFileSync('dist/index.html', 'utf8');
const base = /src="([^"]*)assets\/index-/.exec(appHtml)?.[1];
if (!base) throw new Error('dist/index.html names no assets/index-*.js: build the app first');

// The hull meshes are 35 MB. The app's build already emitted every one under
// the same content-hashed name, so the pack loads the app's copies rather
// than shipping a second set.
const MESH = /\.glb$/;
const ownDir = 'review/assets/';

function meshesFromTheApp(): Plugin {
  return {
    name: 'meshes-from-the-app',
    apply: 'build',
    generateBundle(_, bundle) {
      for (const name of Object.keys(bundle)) {
        if (!MESH.test(name)) continue;
        const app = `dist/assets/${name.slice(ownDir.length)}`;
        if (!existsSync(app))
          throw new Error(`${name}: the app's build has no ${app} to share`);
        delete bundle[name];
      }
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), meshesFromTheApp()],
  build: {
    emptyOutDir: false,
    copyPublicDir: false,
    assetsDir: 'review/assets',
    rolldownOptions: { input: { review: 'review/index.html' } },
  },
  experimental: {
    renderBuiltUrl: (file) =>
      MESH.test(file) ? `${base}assets/${file.slice(ownDir.length)}` : undefined,
  },
});
