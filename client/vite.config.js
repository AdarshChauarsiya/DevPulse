import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.VITE_DEV_API_TARGET || 'http://localhost:5001';
  return {
    plugins: [react(), tailwindcss()],
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 450,
      rollupOptions: {
        output: {
          // Stable vendor chunks: app deploys don't invalidate cached libraries,
          // and heavy libs (charts, dnd) only load on pages that use them.
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (/[\\/]node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/.test(id)) return 'react';
            if (/recharts|d3-|victory-vendor|decimal\.js|eventemitter3|lodash|react-smooth|recharts-scale/.test(id)) return 'charts';
            if (id.includes('@dnd-kit')) return 'dnd';
            if (/socket\.io|engine\.io|@socket\.io/.test(id)) return 'socket';
            if (id.includes('date-fns')) return 'date';
            if (id.includes('/zod/')) return 'zod';
            // Everything else shared (clsx, axios, zustand, icons…) - otherwise Rollup may pull
            // shared deps into the charts chunk and preload it on every page.
            return 'vendor';
          },
        },
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': target,
        '/uploads': target,
        '/socket.io': { target, ws: true },
      },
    },
  };
});
