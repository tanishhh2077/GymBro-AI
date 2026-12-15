// @vitest-environment node
import { createServer as createHttpServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createLogger, createServer, resolveConfig, type ViteDevServer } from "vite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

// The real vite.config.ts in front of a stand-in for Vega, so the athlete check
// is tested in the dev server's own middleware order and with its own path patterns.
const root = fileURLToPath(new URL("..", import.meta.url));
const configFile = fileURLToPath(new URL("../vite.config.ts", import.meta.url));
// Every config Vite resolves starts loading postcss.config.js (Tailwind and
// Autoprefixer) without waiting for it. That synchronous load blocked this
// process for about 0.4 s when idle and longer under load, stalling whichever
// request or test ran next. CSS plays no part here, so an inline PostCSS config
// skips the load while the plugins still come from vite.config.ts.
const realConfig = { root, configFile, css: { postcss: {} } };
// Each resolveConfig call bundles vite.config.ts. In 100 runs in parallel loops
// one call took up to 3.9 s and a test making three took 7.0 s, past Vitest's
// 5 s default, so tests that resolve configs get about three times that.
const RESOLVE_TIMEOUT = 20_000;
const athletes: Record<string, number> = { "vega_session=first": 1, "vega_session=second": 2 };

interface Received { method: string; url: string; headers: IncomingHttpHeaders; test?: string }

let vega: Server;
let vite: ViteDevServer;
let origin: string;
let received: Received[] = [];
let redirectTo = "";
const savedTarget = process.env.VEGA_API_TARGET;

// Every cookie a test sends carries that test's number, and the proxy and the
// athlete check both forward the cookie unchanged. A request that stalls and
// reaches Vega after its test ended is then not counted against the next test.
const TEST_COOKIE = "gymbro_test=";
let currentTest = 0;

beforeAll(async () => {
  vega = createHttpServer((request, response) => {
    const parts = (request.headers.cookie ?? "").split("; ");
    const test = parts.find(part => part.startsWith(TEST_COOKIE))?.slice(TEST_COOKIE.length);
    const cookie = parts.filter(part => !part.startsWith(TEST_COOKIE)).join("; ");
    if (cookie === "vega_session=unreachable") {
      request.socket.destroy();
      return;
    }
    received.push({ method: request.method ?? "", url: request.url ?? "", headers: request.headers, test });
    request.resume();
    response.setHeader("Content-Type", "application/json");
    if (request.url === "/auth/me") {
      if (cookie === "vega_session=redirect") {
        response.statusCode = 307;
        response.setHeader("Location", redirectTo);
      } else if (cookie === "vega_session=broken") response.statusCode = 500;
      else if (athletes[cookie]) response.write(JSON.stringify({ id: athletes[cookie], email: "athlete@example.test" }));
      else response.statusCode = 401;
      response.end();
      return;
    }
    response.end(JSON.stringify({ forwarded: request.url }));
  });
  await new Promise<void>(resolve => vega.listen(0, "127.0.0.1", resolve));
  // A form the URL parser rewrites to http://127.0.0.1:<port>, so forwarding and
  // the athlete check work only if both use the checked, normalised origin.
  process.env.VEGA_API_TARGET = `http://127.1:${(vega.address() as AddressInfo).port}/`;
  vite = await createServer({
    ...realConfig, logLevel: "silent", clearScreen: false,
    server: { host: "127.0.0.1", port: 0, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  await vite.listen();
  origin = `http://127.0.0.1:${(vite.httpServer!.address() as AddressInfo).port}`;
}, 30_000);

afterAll(async () => {
  if (savedTarget === undefined) delete process.env.VEGA_API_TARGET;
  else process.env.VEGA_API_TARGET = savedTarget;
  await vite?.close();
  // A request still in flight would otherwise hold close() open until it ends.
  vega?.closeAllConnections();
  await new Promise<void>(resolve => (vega ? vega.close(() => resolve()) : resolve()));
});

beforeEach(() => {
  currentTest++;
  received = [];
});

function send(path: string, { method = "GET", cookie, athlete }: { method?: string; cookie?: string; athlete?: string } = {}) {
  // Asking for JSON keeps Vite from rendering index.html for paths it does not proxy,
  // which is slow while the whole suite runs.
  const headers: Record<string, string> = { accept: "application/json" };
  // A request without a cookie stays without one, so it is still counted below.
  if (cookie) headers.cookie = `${cookie}; ${TEST_COOKIE}${currentTest}`;
  if (athlete) headers["x-vega-athlete"] = athlete;
  return fetch(origin + path, { method, headers, body: method === "POST" ? "{}" : undefined });
}

// What Vega received during this test; untagged requests count, in case one leaks.
const reachedVega = () => received.filter(request => request.test === undefined || request.test === String(currentTest));
const forwarded = () => reachedVega().filter(request => request.url !== "/auth/me");

// Every athlete request the Endurance screen makes (src/core/vegaClient.ts).
const athleteRequests = [
  { method: "GET", path: "/vega-api/activities", vegaPath: "/activities" },
  { method: "POST", path: "/vega-api/activities/import", vegaPath: "/activities/import" },
  { method: "GET", path: "/vega-api/training-log?end=2026-09-17", vegaPath: "/training-log?end=2026-09-17" },
  { method: "GET", path: "/vega-api/activities/7/insight", vegaPath: "/activities/7/insight" },
  { method: "POST", path: "/vega-api/activities/7/insight", vegaPath: "/activities/7/insight" },
];

describe("dev proxy to local Vega", () => {
  it.each(athleteRequests)("forwards $method $path for the athlete who owns the cookie", async ({ method, path, vegaPath }) => {
    const response = await send(path, { method, cookie: "vega_session=first", athlete: "1" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ forwarded: vegaPath });
    expect(forwarded()).toHaveLength(1);
    expect(forwarded()[0]).toMatchObject({ method, url: vegaPath });
    expect(forwarded()[0]!.headers.cookie).toBe(`vega_session=first; ${TEST_COOKIE}${currentTest}`);
    expect(forwarded()[0]!.headers).not.toHaveProperty("x-vega-athlete");
  });

  it.each(athleteRequests)("refuses $method $path when the cookie belongs to another athlete", async ({ method, path }) => {
    const response = await send(path, { method, cookie: "vega_session=second", athlete: "1" });
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(forwarded()).toEqual([]);
  });

  it.each([
    { case: "no athlete header", cookie: "vega_session=first", athlete: undefined },
    { case: "no cookie", cookie: undefined, athlete: "1" },
    { case: "a signed-out cookie", cookie: "vega_session=ended", athlete: "1" },
    { case: "a non-numeric athlete", cookie: "vega_session=first", athlete: "1 OR 2" },
  ])("refuses an athlete request with $case", async ({ cookie, athlete }) => {
    const response = await send("/vega-api/activities", { cookie, athlete });
    expect(response.status).toBe(401);
    expect(forwarded()).toEqual([]);
  });

  it.each([
    { case: "fails its sign-in check", cookie: "vega_session=broken" },
    { case: "drops the connection", cookie: "vega_session=unreachable" },
  ])("answers 503 and forwards nothing when Vega $case", async ({ cookie }) => {
    const response = await send("/vega-api/activities", { cookie, athlete: "1" });
    expect(response.status).toBe(503);
    expect(forwarded()).toEqual([]);
  });

  it("answers 503 and asks no other server when Vega redirects its sign-in check", async () => {
    // Another server that would vouch for any cookie, standing in for a host off this computer.
    const reached: string[] = [];
    const elsewhere = createHttpServer((request, response) => {
      reached.push(request.url ?? "");
      response.setHeader("Content-Type", "application/json");
      response.end(JSON.stringify({ id: 1, email: "athlete@example.test" }));
    });
    await new Promise<void>(resolve => elsewhere.listen(0, "127.0.0.1", resolve));
    redirectTo = `http://127.0.0.1:${(elsewhere.address() as AddressInfo).port}/auth/me`;
    try {
      const response = await send("/vega-api/activities", { cookie: "vega_session=redirect", athlete: "1" });
      expect(response.status).toBe(503);
      expect(reached).toEqual([]);
      expect(forwarded()).toEqual([]);
    } finally {
      elsewhere.closeAllConnections();
      await new Promise<void>(resolve => elsewhere.close(() => resolve()));
    }
  });

  it("forwards sign-in requests without an athlete check", async () => {
    const response = await send("/vega-api/auth/me", { cookie: "vega_session=ended" });
    expect(response.status).toBe(401);
    expect(reachedVega().map(request => request.url)).toEqual(["/auth/me"]);
  });

  it.each([
    "/vega-api/activities/7", "/vega-api/activities?limit=500", "/vega-api/training-log",
    "/vega-api/admin/review-queue", "/vega-api/auth/register", "/vega-api/me",
  ])("never sends %s to Vega", async path => {
    await (await send(path, { cookie: "vega_session=first", athlete: "1" })).arrayBuffer();
    expect(reachedVega()).toEqual([]);
  });

  it("exists only in the dev server, never in a build or a preview", async () => {
    const names = async (...args: Parameters<typeof resolveConfig>) =>
      (await resolveConfig(...args)).plugins.map(plugin => plugin.name);
    expect(await names({ ...realConfig, logLevel: "silent" }, "serve")).toContain("gymbro-local-vega");
    expect(await names({ ...realConfig, logLevel: "silent" }, "build")).not.toContain("gymbro-local-vega");
    expect(await names({ ...realConfig, logLevel: "silent" }, "serve", "production", "production", true))
      .not.toContain("gymbro-local-vega");
  }, RESOLVE_TIMEOUT);
});

describe("the address the dev proxy forwards to", () => {
  // Changes the environment only while the config is resolved; the running
  // dev server above keeps the target it started with.
  async function withEnv<T>(env: Record<string, string | undefined>, run: () => Promise<T>): Promise<T> {
    const saved = Object.fromEntries(Object.keys(env).map(name => [name, process.env[name]]));
    const apply = (values: Record<string, string | undefined>) => {
      for (const [name, value] of Object.entries(values)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    };
    apply(env);
    try { return await run(); } finally { apply(saved); }
  }

  it("refuses to start the dev server when VEGA_API_TARGET is not this computer", async () => {
    await expect(withEnv({ VEGA_API_TARGET: "http://vega.invalid:8000", VEGA_API_ALLOW_REMOTE: undefined },
      () => resolveConfig({ ...realConfig, logLevel: "silent" }, "serve")))
      .rejects.toThrow(/VEGA_API_TARGET points at "vega\.invalid", which is not this computer/);
  }, RESOLVE_TIMEOUT);

  it("starts with a visible warning naming the host when VEGA_API_ALLOW_REMOTE=1", async () => {
    const logger = createLogger("silent");
    const warnings: string[] = [];
    logger.warn = message => { warnings.push(message); };
    const config = await withEnv({ VEGA_API_TARGET: "http://vega.invalid:8000", VEGA_API_ALLOW_REMOTE: "1" },
      () => resolveConfig({ ...realConfig, customLogger: logger }, "serve"));
    expect(config.server.proxy?.["^/vega-api/auth/(?:me|login|logout)$"]).toMatchObject({ target: "http://vega.invalid:8000" });
    expect(warnings).toEqual([expect.stringMatching(/^Warning: VEGA_API_ALLOW_REMOTE=1 is set, .* to vega\.invalid, which is not this computer/)]);
  }, RESOLVE_TIMEOUT);

  it("never reads VEGA_API_TARGET for a build or a preview", async () => {
    await withEnv({ VEGA_API_TARGET: "not a url", VEGA_API_ALLOW_REMOTE: undefined }, async () => {
      await expect(resolveConfig({ ...realConfig, logLevel: "silent" }, "build")).resolves.toBeDefined();
      await expect(resolveConfig({ ...realConfig, logLevel: "silent" }, "serve", "production", "production", true))
        .resolves.toBeDefined();
    });
  }, RESOLVE_TIMEOUT);
});
