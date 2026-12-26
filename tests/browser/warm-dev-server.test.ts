// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { warmDevServer } from './warm-dev-server';

// Synthetic module bodies shaped like Vite's transformed dev output.
const modules: Record<string, string> = {
  '/': '<script type="module">import { inject } from "/@react-refresh";</script>\n'
    + '<script type="module" src="/@vite/client"></script>\n<script type="module" src="/src/main.tsx"></script>',
  '/@react-refresh': 'export const inject = () => {};',
  '/@vite/client': 'export const createHotContext = () => ({});',
  '/src/main.tsx': 'import { createHotContext } from "/@vite/client";\nimport "/src/index.css";\n'
    + 'import React from "/node_modules/.vite/deps/react.js?v=1";\n'
    + 'const Lazy = () => import("/src/Lazy.tsx").then((module) => module);',
  '/src/index.css': 'import { updateStyle } from "/@vite/client";',
  // A cycle back to main, a package Vite serves without pre-bundling, and
  // strings that only look like imports of other servers' paths.
  '/src/Lazy.tsx': 'import "/src/main.tsx";\nimport "/node_modules/pkg/index.mjs";\n'
    + 'const text = \'import("/vega-api/auth/me")\';\nconst remote = \'from "https://example.invalid/x.js"\';',
  // Vite rewrites every real import to an absolute path; a relative one is only text, as in React's own warning.
  '/node_modules/pkg/index.mjs': 'error("Your code should look like: lazy(() => import(\'./MyComponent\'))");',
};

let server: Server | undefined;
const requested: string[] = [];
async function serve(respond: (url: string, response: ServerResponse) => void) {
  server = createServer((request, response) => {
    requested.push(request.url!);
    respond(request.url!, response);
  });
  await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const fromModules = (url: string, response: ServerResponse) => {
  if (url in modules) response.end(modules[url]);
  else { response.statusCode = 404; response.end(); }
};

afterEach(async () => {
  requested.length = 0;
  server?.closeAllConnections();
  await new Promise(resolve => server?.close(resolve));
  server = undefined;
});

describe('dev server warm-up before the first browser test', () => {
  it('requests every module reachable through static and dynamic imports exactly once', async () => {
    const base = await serve(fromModules);
    await expect(warmDevServer(base, 5000)).resolves.toBe(Object.keys(modules).length);
    expect([...requested].sort()).toEqual(Object.keys(modules).sort());
  });

  it('leaves pre-bundled dependency files for the browser to request', async () => {
    const base = await serve(fromModules);
    await warmDevServer(base, 5000);
    expect(requested.filter(url => url.startsWith('/node_modules/.vite/'))).toEqual([]);
  });

  it('asks for newly found modules while a slow one is still compiling', async () => {
    let slowAnswered = false;
    let foundBeforeSlow = false;
    const base = await serve((url, response) => {
      if (url === '/') response.end('<script type="module" src="/src/slow.tsx"></script><script type="module" src="/src/fast.tsx"></script>');
      else if (url === '/src/slow.tsx') setTimeout(() => { slowAnswered = true; response.end(''); }, 300);
      else if (url === '/src/fast.tsx') response.end('import "/src/found.tsx";');
      else { foundBeforeSlow = url === '/src/found.tsx' && !slowAnswered; response.end(''); }
    });
    await expect(warmDevServer(base, 5000)).resolves.toBe(4);
    expect(foundBeforeSlow).toBe(true);
  });

  it('starts again from the page when Vite drops a module it was compiling, as a browser reloads', async () => {
    let reloaded = false;
    const base = await serve((url, response) => {
      if (url === '/') response.end('<script type="module" src="/src/main.tsx"></script>');
      else if (url === '/src/main.tsx' && !reloaded) {
        reloaded = true;
        response.writeHead(504, 'Outdated Optimize Dep').end();
      } else response.end('export {};');
    });
    await expect(warmDevServer(base, 5000)).resolves.toBe(2);
    expect(requested).toEqual(['/', '/src/main.tsx', '/', '/src/main.tsx']);
  });

  it('keeps starting again until its deadline while Vite answers 504', async () => {
    const base = await serve((url, response) => {
      if (url === '/') response.end('<script type="module" src="/src/main.tsx"></script>');
      else response.writeHead(504, 'Outdated Optimize Dep').end();
    });
    await expect(warmDevServer(base, 1500)).rejects
      .toThrow(/did not finish within 1\.5 s.*Last restart: .*\/src\/main\.tsx answered 504/);
    expect(requested.filter(url => url === '/').length).toBeGreaterThan(1);
  });

  it('names the module when the server answers it with an error', async () => {
    const base = await serve((url, response) => {
      if (url === '/src/Lazy.tsx') { response.statusCode = 500; response.end('Transform failed'); }
      else fromModules(url, response);
    });
    await expect(warmDevServer(base, 5000)).rejects.toThrow('/src/Lazy.tsx answered 500');
  });

  it('gives up at its deadline and says how far it got', async () => {
    const base = await serve((url, response) => {
      if (url !== '/src/index.css') fromModules(url, response);
      // Never answer the stylesheet: a compile that does not finish.
    });
    await expect(warmDevServer(base, 300)).rejects.toThrow(/did not finish within 0\.3 s.*waiting for \/src\/index\.css/);
  });
});
