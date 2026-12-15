// @vitest-environment node
import { describe, expect, it } from "vitest";
import { resolveVegaProxyTarget } from "../vite.vegaProxyTarget";

const loopbackRule = /VEGA_API_TARGET.*not this computer.*localhost, 127\.0\.0\.1 or \[::1\].*VEGA_API_ALLOW_REMOTE=1/s;

describe("Vega dev proxy target", () => {
  it("uses Vega's usual local address when VEGA_API_TARGET is unset", () => {
    expect(resolveVegaProxyTarget({})).toEqual({ target: "http://127.0.0.1:8000" });
  });

  it.each([
    ["http://127.0.0.1:28000", "http://127.0.0.1:28000"],
    ["http://localhost:8000", "http://localhost:8000"],
    ["http://LOCALHOST:8000", "http://localhost:8000"],
    ["https://localhost:8443", "https://localhost:8443"],
    ["http://[::1]:8000", "http://[::1]:8000"],
    ["http://[0:0:0:0:0:0:0:1]:8000", "http://[::1]:8000"],
    ["http://127.0.0.1:8000/", "http://127.0.0.1:8000"],
    ["http://127.0.0.1", "http://127.0.0.1"],
    // The URL parser itself rewrites these shorthand forms to 127.0.0.1.
    ["http://127.1:8000", "http://127.0.0.1:8000"],
    ["http://2130706433:8000", "http://127.0.0.1:8000"],
  ])("accepts %s as %s", (given, target) => {
    expect(resolveVegaProxyTarget({ VEGA_API_TARGET: given })).toEqual({ target });
  });

  it.each([
    "http://vega.example.com:8000", "https://203.0.113.7", "http://192.168.1.20:8000",
    "http://10.0.0.5:8000", "http://0.0.0.0:8000", "http://[::]:8000", "http://127.0.0.2:8000",
    "http://[::ffff:127.0.0.1]:8000", "http://localhost.:8000", "http://localhost.evil.com:8000",
    "http://127.0.0.1.nip.io:8000", "http://evil.com/127.0.0.1", "http://evil.com?localhost",
  ])("refuses %s because it is not this computer", given => {
    expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: given })).toThrow(loopbackRule);
  });

  it("names only the host, never the rest of the value, when refusing a remote target", () => {
    expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: "http://vega.example.com:8000" }))
      .toThrow(/"vega\.example\.com"/);
  });

  it.each([
    "http://user:secret@127.0.0.1:8000", "http://user@localhost:8000", "http://:secret@[::1]:8000",
    "http://127.0.0.1:8000@evil.com",
  ])("refuses %s because it carries a user name or password", given => {
    let message = "";
    try { resolveVegaProxyTarget({ VEGA_API_TARGET: given }); } catch (error) { message = (error as Error).message; }
    expect(message).toMatch(/VEGA_API_TARGET must not contain a user name or password/);
    expect(message).not.toContain("secret");
  });

  it.each([
    "ftp://127.0.0.1:8000", "ws://127.0.0.1:8000", "file:///C:/vega", "localhost:8000", "javascript:alert(1)",
  ])("refuses %s because it is not an http or https URL", given => {
    expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: given })).toThrow(/VEGA_API_TARGET must start with http:\/\/ or https:\/\//);
  });

  it.each(["", "127.0.0.1:8000", "http://", "http://[::1:8000", "not a url", "http://local host:8000"])(
    "refuses %j because it is not a URL", given => {
      expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: given }))
        .toThrow(/VEGA_API_TARGET is not a valid URL.*http:\/\/127\.0\.0\.1:8000/);
    });

  it.each(["http://127.0.0.1:8000/api", "http://127.0.0.1:8000?x=1", "http://127.0.0.1:8000#@evil.com"])(
    "refuses %s because a path, query or fragment would change the address the athlete check uses", given => {
      expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: given }))
        .toThrow(/VEGA_API_TARGET must be only a scheme, host and port/);
    });

  it("allows a remote host when VEGA_API_ALLOW_REMOTE=1, with a warning that names the host", () => {
    expect(resolveVegaProxyTarget({ VEGA_API_TARGET: "https://vega.example.com", VEGA_API_ALLOW_REMOTE: "1" })).toEqual({
      target: "https://vega.example.com",
      warning: "Warning: VEGA_API_ALLOW_REMOTE=1 is set, so the /vega-api dev proxy will send Vega passwords, session cookies"
        + " and watch files to vega.example.com, which is not this computer.",
    });
  });

  it("gives no warning when VEGA_API_ALLOW_REMOTE=1 is set but the target is local", () => {
    expect(resolveVegaProxyTarget({ VEGA_API_TARGET: "http://127.0.0.1:28000", VEGA_API_ALLOW_REMOTE: "1" }))
      .toEqual({ target: "http://127.0.0.1:28000" });
  });

  it.each(["true", "yes", "0", ""])("does not treat VEGA_API_ALLOW_REMOTE=%j as permission", allow => {
    expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: "https://vega.example.com", VEGA_API_ALLOW_REMOTE: allow }))
      .toThrow(loopbackRule);
  });

  it.each([
    "http://user:secret@vega.example.com", "ftp://vega.example.com", "https://vega.example.com/api", "not a url",
  ])("still refuses %s with VEGA_API_ALLOW_REMOTE=1, which relaxes only the host rule", given => {
    expect(() => resolveVegaProxyTarget({ VEGA_API_TARGET: given, VEGA_API_ALLOW_REMOTE: "1" })).toThrow(/VEGA_API_TARGET/);
  });
});
