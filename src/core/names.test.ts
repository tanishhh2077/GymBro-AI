// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { APP_NAME, COACH_NAME, EXPORT_FILE_PREFIX } from './names';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
/** The first group of the only match, so a second, forgotten copy fails too. */
function only(path: string, pattern: RegExp): string {
  const found = [...read(path).matchAll(new RegExp(pattern, 'g'))];
  expect(found, `${path}: ${pattern}`).toHaveLength(1);
  return found[0][1];
}

it('names the app and its coach', () => {
  expect([APP_NAME, COACH_NAME]).toEqual(['Narova', 'Mitra']);
  // Android's share path and the study-file check allow only these characters.
  expect(EXPORT_FILE_PREFIX).toMatch(/^[a-z0-9-]+$/);
});

// These files are read by the browser, the phone or the build tools, so they cannot import the name.
it.each([
  ['index.html', /<title>(.+?) — /],
  ['index.html', /name="apple-mobile-web-app-title" content="([^"]+)"/],
  ['public/manifest.webmanifest', /"name": "([^"]+)"/],
  ['public/manifest.webmanifest', /"short_name": "([^"]+)"/],
  ['capacitor.config.ts', /appName: '([^']+)'/],
  ['scripts/verify-mobile.mjs', /config\.appName !== "([^"]+)"/],
  ['android/app/src/main/res/values/strings.xml', /<string name="app_name">([^<]+)</],
  ['android/app/src/main/res/values/strings.xml', /<string name="title_activity_main">([^<]+)</],
  ['ios/App/App/Info.plist', /<key>CFBundleDisplayName<\/key>\s*<string>([^<]+)</],
  ['ios/App/App/Info.plist', /<key>NSCameraUsageDescription<\/key>\s*<string>(\S+) opens the camera/],
  ['ios/App/App/Info.plist', /<key>NSMicrophoneUsageDescription<\/key>\s*<string>[^<]*?sound\. (\S+) does not/],
])('%s shows the app name (%s)', (path, pattern) => {
  expect(only(path, pattern)).toBe(APP_NAME);
});

it.each(['index.html', 'public/manifest.webmanifest', 'capacitor.config.ts', 'android/app/src/main/res/values/strings.xml', 'ios/App/App/Info.plist'])(
  '%s no longer shows the earlier name', path => {
    expect(read(path)).not.toMatch(/GymBro AI/);
  });
