import { createServer, preview } from 'vite';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { startNoticesServer } from '../server/notices-server.mjs';
import { startLifeServer } from '../server/life-server.mjs';

const envFile = fileURLToPath(new URL('../.env.local', import.meta.url));
if (existsSync(envFile)) loadEnvFile(envFile);

const notices = await startNoticesServer();
let life;
let web;
try {
  life = await startLifeServer();
  web = process.argv.includes('--preview') ? await preview({ preview: { host: '127.0.0.1', port: 5178, strictPort: true } }) : await (await createServer()).listen();
  web.printUrls();
} catch (error) { notices.close(); life?.close(); throw error; }
const stop = async () => { notices.close(); life?.close(); await web.close?.(); web.httpServer?.close(); process.exit(0); };
process.once('SIGINT', stop);
process.once('SIGTERM', stop);
