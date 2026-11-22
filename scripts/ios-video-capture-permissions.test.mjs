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
