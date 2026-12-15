import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath, URL } from "node:url";
import { serviceWorkerPlugin } from "./vite.serviceWorker";
import { resolveVegaProxyTarget, type VegaProxyTarget } from "./vite.vegaProxyTarget";

// The Vega API started from vega/ (see vega/README.md). VEGA_API_TARGET points the
// proxy at another port when 8000 is taken; it must stay on this computer.
const vegaAthletePath = /^\/vega-api\/(?:activities(?:\/import|\/[1-9]\d*\/insight)?|training-log\?end=\d{4}-\d{2}-\d{2})$/;
// Set by the config hook, which runs only when the dev server starts, so
// builds and previews never read VEGA_API_TARGET.
let vega: VegaProxyTarget | undefined;

export default defineConfig({
  plugins: [react(), serviceWorkerPlugin(), {
    name: 'gymbro-local-vega',
    apply: (_config, { command, isPreview }) => command === 'serve' && !isPreview,
    config: () => {
      vega = resolveVegaProxyTarget(process.env);
      const vegaProxy = {
        target: vega.target,
        rewrite: (path: string) => path.slice('/vega-api'.length),
      };
      return {
        server: {
          proxy: {
            '^/vega-api/auth/(?:me|login|logout)$': vegaProxy,
            [vegaAthletePath.source]: vegaProxy,
          },
        },
      };
    },
    configResolved(config) {
      if (vega?.warning) config.logger.warn(vega.warning, { timestamp: true });
    },
    configureServer(server) {
      const vegaTarget = vega!.target;
      server.middlewares.use(async (request, response, next) => {
        if (!vegaAthletePath.test(request.url ?? '')) return next();
        // Verify the exact cookie this request will forward. A sign-in in
        // another tab must never redirect a pending upload to a new athlete.
        const expectedAthlete = request.headers['x-vega-athlete'];
        const cookie = request.headers.cookie;
        let status = 401;
        if (typeof expectedAthlete === 'string' && /^\d+$/.test(expectedAthlete) && cookie) {
          try {
            // A redirect is refused, not followed: only the target may vouch for the cookie.
            const selected = await fetch(vegaTarget + '/auth/me', {
              headers: { cookie }, redirect: 'manual', signal: AbortSignal.timeout(5000),
            });
            if (selected.ok) {
              const athlete: unknown = await selected.json();
              if (athlete && typeof athlete === 'object' && 'id' in athlete && typeof athlete.id === 'number'
                && String(athlete.id) === expectedAthlete) {
                delete request.headers['x-vega-athlete'];
                return next();
              }
            } else if (selected.status !== 401) {
              status = 503;
            }
          } catch {
            status = 503;
          }
        }
        response.statusCode = status;
        response.setHeader('Cache-Control', 'no-store');
        response.end();
      });
    },
  }],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ["@mediapipe/tasks-vision"],
  },
});
