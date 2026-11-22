// @vitest-environment node
import { readFileSync } from 'node:fs';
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
// the PC by cable without a cloud upload.
it('shares the app Documents folder with Files and Apple Devices', () => {
  const plist = read('ios/App/App/Info.plist');
  for (const key of ['UIFileSharingEnabled', 'LSSupportsOpeningDocumentsInPlace']) {
    expect(plist, key).toMatch(new RegExp(`<key>${key}</key>\\s*<true/>`));
  }
});
