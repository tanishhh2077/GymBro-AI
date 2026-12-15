// The /vega-api dev proxy forwards Vega passwords, session cookies and watch
// files, so a typo or a copied environment must not send them off this computer
// (D-071: no hosted Vega service).

export interface VegaProxyTarget { target: string; warning?: string }

const DEFAULT_TARGET = "http://127.0.0.1:8000";

// Only the three names that always mean this computer. Other 127.0.0.0/8
// addresses are loopback too, but Vega never needs them and a short list is
// easier to check. Shorthand such as 127.1 is accepted only because the URL
// parser already rewrites it to 127.0.0.1.
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Checks VEGA_API_TARGET and returns the origin to proxy to. Throws when the
 * value is unusable; never falls back to the default for a value that was given.
 */
export function resolveVegaProxyTarget(env: { VEGA_API_TARGET?: string; VEGA_API_ALLOW_REMOTE?: string }): VegaProxyTarget {
  const given = env.VEGA_API_TARGET;
  if (given === undefined) return { target: DEFAULT_TARGET };

  let url: URL;
  try {
    url = new URL(given);
  } catch {
    // The value is not repeated: it could hold a password.
    throw new Error(`VEGA_API_TARGET is not a valid URL. Give Vega's API address, such as ${DEFAULT_TARGET}.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`VEGA_API_TARGET must start with http:// or https://, such as ${DEFAULT_TARGET}.`);
  }
  if (url.username || url.password) {
    throw new Error("VEGA_API_TARGET must not contain a user name or password; Vega signs in with its own session cookie.");
  }
  const remote = !LOOPBACK_HOSTS.has(url.hostname);
  if (remote && env.VEGA_API_ALLOW_REMOTE !== "1") {
    throw new Error(
      `VEGA_API_TARGET points at "${url.hostname}", which is not this computer. The /vega-api dev proxy`
      + " forwards Vega passwords, session cookies and watch files, so it accepts only localhost, 127.0.0.1"
      + " or [::1]. To send them to another host on purpose, also set VEGA_API_ALLOW_REMOTE=1.",
    );
  }
  // The athlete check appends /auth/me to the target; a path, query or
  // fragment would make it ask a different address than the proxy forwards to.
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`VEGA_API_TARGET must be only a scheme, host and port, such as ${DEFAULT_TARGET}, without a path, query or fragment.`);
  }
  if (!remote) return { target: url.origin };
  return {
    target: url.origin,
    warning: `Warning: VEGA_API_ALLOW_REMOTE=1 is set, so the /vega-api dev proxy will send Vega passwords, session cookies`
      + ` and watch files to ${url.hostname}, which is not this computer.`,
  };
}
