import { build } from 'esbuild';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const assetDir = new URL('../android/app/src/main/assets/', import.meta.url);
await mkdir(assetDir, { recursive: true });
await build({ absWorkingDir: root, entryPoints: ['learning/collector.js'], bundle: true, format: 'iife', globalName: 'CwnuLearningImport', target: 'es2018', minify: false,
  outfile: fileURLToPath(new URL('learning-import.js', assetDir)) });
