// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(fileURLToPath(new URL(path, root)), 'utf8');

// WKWebView offers "Take Video" for the video file input. iOS terminates an app
// that opens the camera or microphone without a purpose string, so a pilot
// annotator choosing that menu item would crash the app instead of recording.
it('declares camera and microphone purpose strings for the video picker', () => {
  expect(read('src/components/ClipDropzone.tsx')).toMatch(/video\/mp4/);
  const plist = read('ios/App/App/Info.plist');
  for (const key of ['NSCameraUsageDescription', 'NSMicrophoneUsageDescription']) {
    const match = plist.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`));
    expect(match, key).not.toBeNull();
    expect(match[1]).toMatch(/not uploaded/);
  }
});

// The user's only phone is an iPhone and the PC runs Windows, where AirDrop does
// not reach. With both keys the app's Documents folder appears in Files ("On My
// iPhone > GymBro AI") and in Apple Devices for Windows, so pilot files move to
// the PC by cable (iCloud Backup still includes Documents when it is on).
it('shares the app Documents folder with Files and Apple Devices', () => {
  const plist = read('ios/App/App/Info.plist');
  for (const key of ['UIFileSharingEnabled', 'LSSupportsOpeningDocumentsInPlace']) {
    expect(plist, key).toMatch(new RegExp(`<key>${key}</key>\\s*<true/>`));
  }
});

// With file sharing on, Documents is visible to anyone holding the unlocked phone
// and is included in iCloud Backup. Capacitor iOS maps Directory.Data, External,
// ExternalStorage and ExternalCache there too, so only the folder note may use them.
it('keeps every other Filesystem write out of the shared Documents folder', () => {
  const src = fileURLToPath(new URL('src/', root));
  const offenders = readdirSync(src, { recursive: true })
    .map(String)
    .filter(file => /\.(ts|tsx)$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter(file => !file.replace(/\\/g, '/').endsWith('mobile/iosSharedFolder.ts'))
    .filter(file => /Directory\.(Documents|Data|External|ExternalStorage|ExternalCache)\b/
      .test(readFileSync(join(src, file), 'utf8')));
  expect(offenders, 'on iOS these directories are the user-visible, iCloud-backed Documents folder; '
    + 'write exports to Directory.Cache instead').toEqual([]);
});
