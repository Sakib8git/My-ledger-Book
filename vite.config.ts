/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * Serves the API (server/node.ts) from the Vite dev server, so `npm run dev` runs the
 * app and its backend on one port. In production the same handler runs as Vercel
 * functions (api/*.ts).
 */
function ledgerApi(): Plugin {
  return {
    name: 'ledger-api',
    configureServer(server) {
      server.middlewares.use('/api', async (req, res, next) => {
        try {
          const mod = (await server.ssrLoadModule('/server/node.ts')) as typeof import('./server/node');
          await mod.handleNodeRequest(req, res);
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Server-only variables (no VITE_ prefix) are loaded into process.env for the dev API.
  // Vite never puts non-VITE_ variables into the browser bundle.
  const env = loadEnv(mode, process.cwd(), '');
  for (const [key, value] of Object.entries(env)) process.env[key] ??= value;

  return {
    plugins: [react(), tailwindcss(), ledgerApi()],
    // Relative asset paths so the production build also works when opened from disk.
    base: './',
    test: {
      environment: 'node',
      include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    },
  };
});
