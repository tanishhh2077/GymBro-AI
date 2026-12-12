import { readFileSync, realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

const usage = "Usage: node scripts/verify-healthkit-entitlements.mjs <application-identifier> <profile-entitlements.json> <signed-app-entitlements.json>";
const help = `${usage}

Supply the exact iOS application identifier (App ID prefix followed by a period
and the bundle identifier, for example TESTPREFIX.com.example.healthkit).
Export the embedded provisioning profile's Entitlements dictionary and the
app code signature's entitlement dictionary as separate UTF-8 JSON objects.
Use exports from the same signed build and keep them outside the repository.

The check compares application-identifier and com.apple.developer.healthkit
(boolean true) in both JSON exports. It does not validate the exports' origin,
certificates, code signatures, installation, or HealthKit permissions.

Exit codes: 0 for matching exports or help, 1 for invalid exports or mismatches,
and 2 for invalid command arguments.`;

const identifierKey = "application-identifier";
const healthKitKey = "com.apple.developer.healthkit";
const exactIdentifier = /^[A-Za-z0-9]+(?:\.[A-Za-z0-9-]+)+$/;

function validateEntitlements(entitlements, expectedIdentifier, description) {
  if (entitlements === null || typeof entitlements !== "object" || Array.isArray(entitlements)) {
    return [`Export ${description} as a JSON object.`];
  }

  const problems = [];
  if (!Object.hasOwn(entitlements, identifierKey) || entitlements[identifierKey] !== expectedIdentifier) {
    problems.push(`${identifierKey} must exactly match the expected identifier. Check the build and export ${description}.`);
  }
  if (!Object.hasOwn(entitlements, healthKitKey) || entitlements[healthKitKey] !== true) {
    problems.push(`${healthKitKey} must be boolean true. Check HealthKit capability on the signed build and re-export.`);
  }
  return problems;
}

function checkExport(path, description, expectedIdentifier) {
  let bytes;
  try {
    bytes = readFileSync(path);
  } catch {
    return ["Could not read the export. Check the file path and read access."];
  }

  let entitlements;
  try {
    entitlements = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return [`Expected valid UTF-8 JSON. Re-export ${description}.`];
  }
  return validateEntitlements(entitlements, expectedIdentifier, description);
}

function isSameExport(profilePath, appPath) {
  try {
    return realpathSync.native(profilePath) === realpathSync.native(appPath);
  } catch {
    // Report unreadable exports individually below.
    return false;
  }
}

function main(args) {
  if (args.length === 1 && args[0] === "--help") {
    console.log(help);
    return 0;
  }

  const [expectedIdentifier, profilePath, appPath] = args;
  if (args.length !== 3 || !exactIdentifier.test(expectedIdentifier)) {
    console.error("Provide the exact application identifier and both entitlement JSON files.");
    console.error(usage);
    return 2;
  }

  if (isSameExport(profilePath, appPath)) {
    console.error("Provide separate exports for the embedded provisioning profile and the signed app.");
    return 1;
  }

  const profileProblems = checkExport(profilePath, "the profile's Entitlements dictionary", expectedIdentifier);
  const appProblems = checkExport(appPath, "the app signature's entitlement dictionary", expectedIdentifier);
  for (const problem of profileProblems) console.error(`Embedded provisioning profile: ${problem}`);
  for (const problem of appProblems) console.error(`Signed app: ${problem}`);
  if (profileProblems.length || appProblems.length) return 1;

  console.log("Both entitlement exports match the expected application identifier and include HealthKit as boolean true.");
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
