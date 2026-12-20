import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Si definís HA_URL (en .env.local), el dev server hace de proxy hacia Home Assistant.
// Así podés usar la URL del propio dev server en el login y evitar configurar CORS.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const target = env.HA_URL;
  return {
    plugins: [react(), tailwindcss()],
    build: { chunkSizeWarningLimit: 3000 }, // el set de íconos MDI se carga aparte y bajo demanda
    server: {
      // 127.0.0.1 explícito: Spotify no acepta "localhost" como redirect URI y Vite por defecto puede escuchar solo en ::1.
      host: '127.0.0.1',
      port: 5180,
      proxy: target ? { '/api': { target, changeOrigin: true, ws: true } } : undefined,
    },
  };
});
