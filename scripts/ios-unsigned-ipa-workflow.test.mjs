// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const workflow = readFileSync(fileURLToPath(new URL('../.github/workflows/mobile-builds.yml', import.meta.url)), 'utf8');

function job(name) {
  const start = workflow.indexOf(`\n  ${name}:\n`);
  expect(start, `job ${name}`).toBeGreaterThan(-1);
  const rest = workflow.slice(start + 1);
  const next = rest.slice(1).search(/\n {2}[A-Za-z0-9_-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

// The user has an iPhone and a Windows PC but no Mac. This job gives them an
// unsigned device package to sign with their own Apple ID; the repository must
// never hold signing material, and the package must be a real iPhone build.
it('builds an unsigned iPhone package without any signing material', () => {
  const device = job('ios-device');
  expect(device).toMatch(/-sdk iphoneos/);
  expect(device).toMatch(/generic\/platform=iOS'/);
  for (const setting of ['CODE_SIGNING_ALLOWED=NO', 'CODE_SIGNING_REQUIRED=NO', 'CODE_SIGN_IDENTITY=""']) {
    expect(device).toContain(setting);
  }
  expect(device).toMatch(/Payload\/App\.app/);
  expect(device).toMatch(/GymBroAI-unsigned-\$GITHUB_RUN_NUMBER\.ipa/);
  expect(device).toMatch(/zip -qry "[^"]+" Payload/);
  expect(device).toMatch(/lipo -archs/);
  expect(device).toMatch(/verify-native-package\.py --ios-public/);
  expect(device).toMatch(/retention-days: 1/);
  expect(workflow).not.toMatch(/secrets\./);
  expect(workflow).not.toMatch(/DEVELOPMENT_TEAM|PROVISIONING_PROFILE|\.p12|\.mobileprovision|APPLE_ID/i);
});

it('leaves the simulator job building for the simulator', () => {
  const simulator = job('ios');
  expect(simulator).toMatch(/-sdk iphonesimulator/);
  expect(simulator).not.toMatch(/\.ipa/);
});
