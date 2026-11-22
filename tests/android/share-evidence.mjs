/** Evidence parsers for native share checks. `dumpsys` hides a chooser's
 * inner intent and its file URIs ("has extras"), so a multi-file share is
 * proven by the chooser's own heading plus exactly one chooser start.
 */

/** Chooser starts recorded by ActivityTaskManager in a logcat excerpt. */
export function countChooserStarts(logcat) {
  return (String(logcat).match(/\bSTART u\d+ \{act=android\.intent\.action\.CHOOSER\b/g) ?? []).length;
}

/** File count from the Android chooser heading ("Sharing 2 files"), or null. */
export function sharedFileCount(heading) {
  const match = /^Sharing (\d+) files?$/.exec(String(heading).trim());
  return match ? Number(match[1]) : null;
}
