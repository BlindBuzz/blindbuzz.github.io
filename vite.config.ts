import os from 'node:os';
import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Pendant le développement, le grand écran est ouvert sur « localhost », que les téléphones ne peuvent pas joindre.
 * Ce petit module donne l'adresse du PC sur le Wi-Fi (GET /lan.json) pour que le QR code pointe au bon endroit.
 */
function lanAddress(): Plugin {
  return {
    name: 'lan-address',
    configureServer(server) {
      server.middlewares.use('/lan.json', (_req, res) => {
        const ips = Object.values(os.networkInterfaces()).flat()
          .filter((i) => i && i.family === 'IPv4' && !i.internal)
          .map((i) => i!.address)
          // les réseaux virtuels (WSL, Hyper-V, VPN) en dernier
          .sort((a, b) => Number(a.startsWith('172.')) - Number(b.startsWith('172.')));
        const port = server.config.server.port ?? 5173;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ urls: ips.map((ip) => `http://${ip}:${port}/`) }));
      });
    },
  };
}

// `base: './'` : fonctionne dans n'importe quel sous-dossier (GitHub Pages) grâce au routage par « # ».
export default defineConfig({
  base: './',
  plugins: [react(), lanAddress()],
  build: { outDir: 'dist', sourcemap: false, chunkSizeWarningLimit: 900 },
  // host: true -> accessible depuis les téléphones du même Wi-Fi.
  server: { host: true },
  preview: { host: true },
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
