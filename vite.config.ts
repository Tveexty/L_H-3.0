import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { readFileSync,readdirSync } from 'node:fs';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const rootDir =
  typeof import.meta.dirname === 'string' ? import.meta.dirname : path.dirname(fileURLToPath(import.meta.url));

const faceRoot = path.join(rootDir, 'node_modules/@vladmandic/face-api');
const offlineAssets = new Map<string, string>();
for (const model of ['tiny_face_detector_model', 'face_landmark_68_tiny_model', 'face_recognition_model']) {
  for (const suffix of ['.bin', '-weights_manifest.json']) {
    offlineAssets.set('face/' + model + suffix, path.join(faceRoot, 'model', model + suffix));
  }
}
offlineAssets.set('face/LICENSE.txt', path.join(faceRoot, 'LICENSE'));
const segmentation = path.join(rootDir,'node_modules/@mediapipe/selfie_segmentation');
for(const name of readdirSync(segmentation).filter(n=>n.startsWith('selfie_segmentation') && !n.endsWith('.data'))) {
  offlineAssets.set('segment/'+name,path.join(segmentation,name));
}
for (const file of ['app.js','cloud.js','ui.js','qr.js','index.html','style.css','store-hero.jpg']) {
  offlineAssets.set('luma-store/' + file, path.join(rootDir,'products/web', file));
}
offlineAssets.set('luma-store/desktop.json', path.join(rootDir, 'products/desktop.json'));
offlineAssets.set('luma-store/windows.json', path.join(rootDir, 'products/windows.json'));
offlineAssets.set('luma-store/store_catalog.json', path.join(rootDir, 'products/store_catalog.json'));
offlineAssets.set('luma-store/glacier.jpg', path.join(rootDir, 'browser/ui/glacier.jpg'));
const companion = 'LumaConnect_H26.12.11.apk';
offlineAssets.set(companion, path.join(rootDir, 'LumaConnect_Android', companion));

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'offline-assets',
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const url = req.url?.split('?')[0].slice(1) || '';
            const key = url === 'luma-store/' ? url + 'index.html' : url;
            const file = offlineAssets.get(key);
            if (!file) return next();
            res.setHeader('Content-Type', key.endsWith('.css') ? 'text/css' : key.endsWith('.html') ? 'text/html' : key.endsWith('.jpg') ? 'image/jpeg' : key.endsWith('.js') ? 'text/javascript' : key.endsWith('.wasm') ? 'application/wasm' : key.endsWith('.json') ? 'application/json' : 'application/octet-stream');
            res.end(readFileSync(file));
          });
        },
        generateBundle() {
          for (const [fileName, file] of offlineAssets) {
            this.emitFile({ type: 'asset', fileName, source: readFileSync(file) });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(rootDir, '.'),
      },
    },
    build: {
      target: 'es2022',
      minify: 'esbuild',
      cssCodeSplit: true,
      chunkSizeWarningLimit: 1800,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
              return 'react-vendor';
            }
            if (id.includes('node_modules/lucide-react/')) {
              return 'lucide-vendor';
            }
            return undefined;
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
