import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// 与 server/index.ts 里的固定端口保持一致；应用不再读取环境变量
const API_ORIGIN = 'http://127.0.0.1:29000';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': API_ORIGIN },
  },
});
