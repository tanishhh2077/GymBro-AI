// @vitest-environment node
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const script = fileURLToPath(new URL("./verify-healthkit-entitlements.mjs", import.meta.url));
const build = fileURLToPath(new URL("../build", import.meta.url));
const applicationIdentifier = "TESTPREFIX.com.example.healthkit";
const healthKitKey = "com.apple.developer.healthkit";
const validEntitlements = {
  "application-identifier": applicationIdentifier,
  [healthKitKey]: true,
};

let directory;
let profilePath;
let appPath;

beforeAll(() => {
  mkdirSync(build, { recursive: true });
  directory = mkdtempSync(join(build, "healthkit-entitlements-"));
  profilePath = join(directory, "profile entitlements.json");
  appPath = join(directory, "app entitlements.json");
});

afterAll(() => {
  rmSync(profilePath, { force: true });
  rmSync(appPath, { force: true });
  rmdirSync(directory);
});

function run(...args) {
  const result = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
  if (result.error) throw result.error;
  return result;
}

function check(profile = validEntitlements, app = validEntitlements) {
  writeFileSync(profilePath, JSON.stringify(profile));
  writeFileSync(appPath, JSON.stringify(app));
  return run(applicationIdentifier, profilePath, appPath);
}

describe("HealthKit entitlement export comparison", () => {
  it("passes with the exact application identifier and HealthKit enabled in both exports", () => {
    const result = check();
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Both entitlement exports");
    expect(result.stderr).toBe("");
  });

  it("rejects two path spellings of the same export", () => {
    writeFileSync(profilePath, JSON.stringify(validEntitlements));
    const result = run(applicationIdentifier, profilePath, directory + "/./profile entitlements.json");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("separate");
    expect(result.stderr).not.toContain(directory);
  });

  it("rejects a wildcard in the profile and a different application identifier in the app", () => {
    const result = check(
      { ...validEntitlements, "application-identifier": "TESTPREFIX.*" },
      { ...validEntitlements, "application-identifier": "OTHERPREFIX.com.example.healthkit" },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Embedded provisioning profile.*application-identifier/);
    expect(result.stderr).toMatch(/Signed app.*application-identifier/);
    expect(result.stderr).not.toContain("OTHERPREFIX");
    expect(result.stderr).not.toContain("TESTPREFIX");
  });

  it.each([false, "true", 1, null])("requires boolean true for HealthKit in the signed app (%j)", (value) => {
    const result = check(validEntitlements, { ...validEntitlements, [healthKitKey]: value });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Signed app.*com\.apple\.developer\.healthkit.*boolean true/);
    expect(result.stderr).not.toContain("Embedded provisioning profile");
  });

  it("requires the basic HealthKit key in the profile even when the app claims it", () => {
    const result = check({
      "application-identifier": applicationIdentifier,
      "com.apple.developer.healthkit.access": [],
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Embedded provisioning profile.*com\.apple\.developer\.healthkit/);
  });

  it("requires both files to be entitlement dictionaries", () => {
    const result = check({ Entitlements: validEntitlements }, []);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Embedded provisioning profile.*Entitlements dictionary/);
    expect(result.stderr).toMatch(/Signed app.*JSON object/);
  });

  it("labels malformed input and unreadable files without printing paths or raw content", () => {
    const marker = "synthetic-private-text";
    writeFileSync(profilePath, marker);
    const result = run(applicationIdentifier, profilePath, join(directory, marker));
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(/Embedded provisioning profile.*valid UTF-8 JSON/);
    expect(result.stderr).toMatch(/Signed app.*read/);
    expect(result.stderr).not.toContain(marker);
    expect(result.stderr).not.toContain(directory);
  });

  it("rejects an expected wildcard before reading the file arguments", () => {
    const result = run("TESTPREFIX.*", "unused profile.json", "unused app.json");
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("exact application identifier");
    expect(result.stderr).not.toContain("unused");
  });

  it("documents both inputs and the check's scope in help", () => {
    const result = run("--help");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("Entitlements dictionary");
    expect(result.stdout).toContain("code signatures, installation, or HealthKit permissions");
  });
});
