export function hasFocusedSystemUiAnr(dump) {
  return /mCurrentFocus=Window\{[^\n}]*Application Not Responding: com\.android\.systemui\}/.test(dump);
}

/** Playwright 1.64's Android protocol drops timeout from driver command params.
 * The driver therefore does a zero-wait lookup even when an outer API deadline
 * exists. Reacquire native controls while they appear/animate, without patching
 * the installed driver or retrying application assertions.
 */
export async function tapWhenReady(device, selector, options) {
  await whenReady(remaining => device.tap(selector, { timeout: remaining }), options);
}

/** Reads a native control's info (for example its text) once it is drawn. */
export async function infoWhenReady(device, selector, options) {
  return whenReady(() => device.info(selector), options);
}

async function whenReady(action, { timeout = 30000, interval = 250 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    try { return await action(Math.max(1, end - Date.now())); }
    catch (error) {
      if (!/StaleObjectException|Timed out waiting for selector/.test(String(error)) || Date.now() >= end) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.min(interval, Math.max(1, end - Date.now()))));
    }
  }
}

/** Returns a control's info once it is on screen and its bounds are equal in two
 * consecutive reads, so a tap does not land while a drawer is still animating.
 * A drawer item exists off screen (negative x) before the drawer opens.
 */
export async function stableInfo(device, selector, { timeout = 15000, interval = 150 } = {}) {
  const end = Date.now() + timeout;
  let previous = null;
  for (;;) {
    const info = await infoWhenReady(device, selector, { timeout: Math.max(1, end - Date.now()), interval });
    const { x, y, width, height } = info.bounds;
    const key = x >= 0 && y >= 0 && width > 0 && height > 0 ? JSON.stringify(info.bounds) : null;
    if (key !== null && key === previous) return info;
    previous = key;
    if (Date.now() >= end) throw new Error(`Native control ${String(selector.text ?? selector.desc ?? '')} did not stop moving`);
    await new Promise(resolve => setTimeout(resolve, interval));
  }
}

/** Runs a native navigation and checks its result; tries once more, then names what never appeared. */
export async function attemptVerified(attempt, verify, { what, attempts = 2 }) {
  for (let n = 1; n <= attempts; n++) {
    await attempt();
    if (await verify()) return n;
  }
  throw new Error(`${what} was not shown after ${attempts} attempts`);
}
