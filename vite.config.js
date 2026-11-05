import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import campusBridge from './server/campus-bridge.mjs';
import xiaodingBridge from './server/xiaoding-bridge.mjs';

const lifeProxy = { '/api/life': { target: 'http://127.0.0.1:5181', changeOrigin: true } };

export default defineConfig({
  plugins: [campusBridge(), xiaodingBridge(), react()],
  server: { host: '127.0.0.1', port: 5178, strictPort: true, cors: false, proxy: lifeProxy },
  preview: { proxy: lifeProxy },
});
