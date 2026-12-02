import { defineConfig, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

type ApiHandler = (req: unknown, res: unknown) => Promise<boolean>;

async function loadApiHandler(): Promise<ApiHandler> {
  // @ts-expect-error ESM backend handler module outside tsconfig.node.json scope
  const mod = await import('./server/app.mjs');
  return mod.handleApiRequest as ApiHandler;
}

function attachApiMiddleware(middlewares: Connect.Server) {
  middlewares.use((req, res, next) => {
    const url = (req as { url?: string }).url;
    if (!url?.startsWith('/api')) {
      next();
      return;
    }
    loadApiHandler()
      .then((handleApiRequest) => handleApiRequest(req, res))
      .catch(next);
  });
}

function pharmacyApiPlugin(): Plugin {
  return {
    name: 'pharmacy-shelf-api',
    configureServer(server) {
      attachApiMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachApiMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pharmacyApiPlugin()],
});
