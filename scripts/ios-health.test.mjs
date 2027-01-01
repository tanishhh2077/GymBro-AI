// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const plugin = read('ios/App/App/HealthPlugin.swift');

// iOS ends an app that asks for Health without a purpose text, and refuses one without the entitlement.
it('has the purpose text and the entitlement that reading Health needs, and neither for writing', () => {
  const info = read('ios/App/App/Info.plist');
  expect(info).toMatch(/<key>NSHealthShareUsageDescription<\/key>\s*<string>[^<]{40,}<\/string>/);
  expect(info).not.toContain('NSHealthUpdateUsageDescription');
  expect(read('ios/App/App/App.entitlements')).toMatch(/<key>com\.apple\.developer\.healthkit<\/key>\s*<true\/>/);
  expect(read('ios/App/App.xcodeproj/project.pbxproj').match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g)).toHaveLength(2);
});

it('only reads, and keeps nothing', () => {
  expect(plugin).toMatch(/requestAuthorization\(toShare: nil/);
  expect(plugin).not.toMatch(/store\.(save|delete|deleteObjects|enableBackgroundDelivery)|UserDefaults|FileManager|URLSession/);
});

it('puts the plugin in the view controller the app opens with', () => {
  expect(read('ios/App/App/AppViewController.swift')).toContain('registerPluginInstance(HealthPlugin())');
  expect(read('ios/App/App/SceneDelegate.swift')).toContain('rootViewController = AppViewController()');
  for (const file of ['HealthPlugin.swift', 'AppViewController.swift']) expect(read('ios/App/App.xcodeproj/project.pbxproj')).toContain(`${file} in Sources */,`);
});

// A sideloading tool asks Apple only for the capabilities it finds in the app it is given.
it('builds a second package that names the Health entitlement', () => {
  const workflow = read('.github/workflows/mobile-builds.yml');
  expect(workflow).toMatch(/codesign --force --sign - --entitlements ios\/App\/App\/App\.entitlements/);
  expect(workflow).toMatch(/GymBroAI-unsigned-health-\$GITHUB_RUN_NUMBER\.ipa/);
});
