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
  expect(read('ios/App/App/AppViewController.swift')).toContain('registerPluginInstance(SignInPlugin())');
  expect(read('ios/App/App/SceneDelegate.swift')).toContain('rootViewController = AppViewController()');
  const project = read('ios/App/App.xcodeproj/project.pbxproj');
  for (const file of ['HealthPlugin.swift', 'MitraPlugin.swift', 'KeychainItem.swift', 'SignInPlugin.swift', 'AppViewController.swift']) expect(project).toContain(`${file} in Sources */,`);
  // Xcode keeps only one of two entries with the same id, and silently leaves the other file out of the app.
  const ids = [...project.matchAll(/^\t\t(\w{24}) (?:\/\*.*\*\/ )?= \{/gm)].map(([, id]) => id);
  expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
});

// Anything else in the keychain's choices lets the sign-in or the AI key into a backup that opens on another phone.
it('keeps the sign-in and the AI key on this iPhone only', () => {
  for (const file of ['SignInPlugin.swift', 'MitraPlugin.swift']) {
    const choices = read(`ios/App/App/${file}`).match(/kSecAttrAccessible\w+/g);
    expect(choices?.length).toBeGreaterThan(0);
    for (const choice of choices) expect(choice).toMatch(/ThisDeviceOnly$/);
  }
  expect(read('ios/App/App/KeychainItem.swift')).not.toContain('kSecAttrSynchronizable');
});

// A sideloading tool asks Apple only for the capabilities it finds in the app it is given.
it('builds a second package that names the Health entitlement', () => {
  const workflow = read('.github/workflows/mobile-builds.yml');
  expect(workflow).toMatch(/codesign --force --sign - --entitlements ios\/App\/App\/App\.entitlements/);
  expect(workflow).toMatch(/GymBroAI-unsigned-health-\$GITHUB_RUN_NUMBER\.ipa/);
});
