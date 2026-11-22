import assert from 'node:assert/strict';

const flags = {
  OPAQUE_STATUS_BARS: 1, LOW_PROFILE_BARS: 2, OPAQUE_NAVIGATION_BARS: 4,
  LIGHT_STATUS_BARS: 8, LIGHT_NAVIGATION_BARS: 16,
  SEMI_TRANSPARENT_STATUS_BARS: 32, SEMI_TRANSPARENT_NAVIGATION_BARS: 64,
  TRANSPARENT_CAPTION_BAR_BACKGROUND: 128, LIGHT_CAPTION_BARS: 256,
  FORCE_LIGHT_NAVIGATION_BARS: 512,
};

export function readNativeBarAppearance(dump) {
  const section = dump.split(/(?=\n\s*Window #\d+ )/).find(part => /^\s*Window #\d+ Window\{[^\n]*com\.gymbroai\.app\/[^\n]*MainActivity/m.test(part));
  assert(section, 'App window must be present in native window dump');
  const attrs = section.match(/\bmAttrs=\{([\s\S]*?)\}\r?\n\s*Requested w=/)?.[1];
  const field = section.match(/\b(?:appearance|apr)=([^\n]*)/);
  // Android 16 LayoutParams.toString omits apr only when appearance == 0.
  // Accept that representation only within a complete, identifiable attrs block.
  // https://github.com/aosp-mirror/platform_frameworks_base/blob/android-16.0.0_r1/core/java/android/view/WindowManager.java#L5619
  assert(field || (attrs && /\bty=BASE_APPLICATION\b/.test(attrs) && /\bfl=/.test(attrs)), 'App native appearance flags must be available');
  const appearance = field ? field[1].split(/\s+\w+=/)[0].trim() : '0';
  let value = 0;
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(appearance)) {
    value = Number(appearance);
    assert(Number.isSafeInteger(value) && value <= 0xffffffff, 'Native appearance must be a 32-bit flags value');
  }
  else for (const token of appearance.split(/[\s|]+/).filter(Boolean)) {
    const name = token.replace(/^APPEARANCE_/, '');
    assert(Object.hasOwn(flags, name), `Unknown native appearance flag: ${token}`);
    value |= flags[name];
  }
  return { appearance, statusDark: Boolean(value & flags.LIGHT_STATUS_BARS), navigationDark: Boolean(value & flags.LIGHT_NAVIGATION_BARS) };
}

/** Read off-center pixels outside the clock, camera cutout and gesture pill. */
export function readNativeBarBackgrounds(raw) {
  assert(raw.length >= 12, 'Native capture header is missing');
  const width = raw.readUInt32LE(0), height = raw.readUInt32LE(4), format = raw.readUInt32LE(8);
  assert(width >= 32 && height >= 32 && [1, 2].includes(format), 'Expected a native RGBA/RGBX capture');
  const pixels = width * height * 4;
  const header = raw.length - pixels;
  assert([12, 16].includes(header), 'Native capture size is invalid');
  const x = Math.floor(width / 3);
  const sample = y => [...raw.subarray(header + (y * width + x) * 4, header + (y * width + x) * 4 + 3)];
  return { status: sample(8), navigation: sample(height - 9) };
}

/** Pixel 8 portrait regions contain the clock/icons and gesture pill, not app UI. */
export function readNativeBarForegrounds(raw) {
  const backgrounds = readNativeBarBackgrounds(raw);
  const width = raw.readUInt32LE(0), height = raw.readUInt32LE(4);
  assert(width === 1080 && height === 2400, 'Foreground check requires the dedicated Pixel 8 portrait display');
  const header = raw.length - width * height * 4;
  const luminance = rgb => rgb.map(channel => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }).reduce((total, value, index) => total + value * [0.2126, 0.7152, 0.0722][index], 0);
  function count([left, top, right, bottom], background) {
    const base = luminance(background);
    let pixels = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const offset = header + (y * width + x) * 4;
      const value = luminance([...raw.subarray(offset, offset + 3)]);
      if ((Math.max(base, value) + 0.05) / (Math.min(base, value) + 0.05) >= 3) pixels++;
    }
    return pixels;
  }
  return {
    status: count([64, 12, 237, 84], backgrounds.status),
    navigation: count([378, 2352, 702, 2392], backgrounds.navigation),
  };
}
