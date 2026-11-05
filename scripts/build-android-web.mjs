import { build } from 'vite';
import react from '@vitejs/plugin-react';
import { cp, mkdir, readdir, rm, copyFile } from 'node:fs/promises';
import { dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = resolve(root, 'dist-android');
const target = resolve(root, 'android/app/src/main/assets/web');
// Delete only the exact generated asset directory inside this project.
if (!relative(root, target).startsWith(`android${sep}app${sep}src${sep}main${sep}assets${sep}`)) {
  throw new Error('Unexpected Android asset destination');
}
await build({ root, configFile: false, plugins: [react()], base: './', build: { outDir, emptyOutDir: true } });
await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });
const allowed = new Set(['index.html', 'assets', 'fonts', 'import']);
for (const entry of await readdir(outDir, { withFileTypes: true })) {
  if (allowed.has(entry.name)) await cp(resolve(outDir, entry.name), resolve(target, entry.name), { recursive: true });
}
await copyFile(resolve(root, 'server/notice-sources.json'), resolve(target, '../notice-sources.json'));
console.log('Android web assets are ready.');
