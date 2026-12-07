import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, '../..', ''), ...process.env };
  const apiUrl = env.VITE_API_URL ?? `http://localhost:${env.API_PORT ?? 3000}`;
  const mailpitUrl = `http://localhost:${env.MAILPIT_UI_PORT ?? 8025}`;

  return {
    plugins: [react()],
    define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(apiUrl),
      'import.meta.env.VITE_MAILPIT_URL': JSON.stringify(mailpitUrl),
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: apiUrl,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
      },
    },
  };
});
