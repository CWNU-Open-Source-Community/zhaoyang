import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const assetDir = new URL('../android/app/src/main/assets/', import.meta.url);
await mkdir(assetDir, { recursive: true });
await build({ absWorkingDir: root, entryPoints: ['academic/collector.js'], bundle: true, format: 'iife', globalName: 'CwnuAcademicImport', target: 'es2018', minify: false, outfile: fileURLToPath(new URL('academic-import.js', assetDir)) });
await mkdir(new URL('../public/import/', import.meta.url), { recursive: true });
await copyFile(new URL('academic-import.js', assetDir), new URL('../public/import/academic-import.js', import.meta.url));
