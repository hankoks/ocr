import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3002',
        changeOrigin: true,
        // SFX auto-translation can hold a request open for many minutes while
        // Riverflow works. http-proxy has no timeout by default, but state that
        // explicitly so a future default cannot silently reintroduce the
        // 5-minute cut-off this pipeline just hit. Keep >= the backend's
        // SERVER_REQUEST_TIMEOUT_MS.
        timeout:      1200000,  // browser -> vite
        proxyTimeout: 1200000,  // vite -> backend
      },
      '/socket.io': {
        target: 'http://localhost:3002',
        ws: true
      }
    }
  }
});
