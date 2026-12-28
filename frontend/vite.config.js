import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
// `--mode station` builds the base station application (see src/build.js); every other mode builds the website.
// The station application reads the same settings files as the website: .env.development while developing,
// .env.production only for production builds.
export default defineConfig(({ command, mode }) => {
  const station = mode === 'station';
  const env = station ? loadEnv(command === 'build' ? 'production' : 'development', process.cwd(), 'VITE_') : {};
  return {
    plugins: [react()],
    define: {
      'import.meta.env.VITE_APP': JSON.stringify(station ? 'station' : 'site'),
      ...Object.fromEntries(Object.entries(env).map(([key, value]) => [`import.meta.env.${key}`, JSON.stringify(value)])),
    },
    // The website and the station application run side by side while developing. With one shared cache folder they delete
    // each other's files when both rebuild it, and one of them stops.
    ...(station && { cacheDir: 'node_modules/.vite-station' }),
    // Three.js is isolated behind a lazy dashboard section and ships at ~135 KB gzipped.
    build: { chunkSizeWarningLimit: 600, ...(station && { outDir: 'dist-station' }) },
    // Tauri loads the station application from this port while developing (src-tauri/tauri.conf.json).
    server: station ? { port: 5174, strictPort: true } : undefined,
  };
});
