/** Playwright 1.64's Android protocol drops timeout from driver command params.
 * The driver therefore does a zero-wait lookup even when an outer API deadline
 * exists. Reacquire native controls while they appear/animate, without patching
 * the installed driver or retrying application assertions.
 */
export async function tapWhenReady(device, selector, { timeout = 30000, interval = 250 } = {}) {
  const end = Date.now() + timeout;
  for (;;) {
    try { await device.tap(selector, { timeout: Math.max(1, end - Date.now()) }); return; }
    catch (error) {
      if (!/StaleObjectException|Timed out waiting for selector/.test(String(error)) || Date.now() >= end) throw error;
      await new Promise(resolve => setTimeout(resolve, Math.min(interval, Math.max(1, end - Date.now()))));
    }
  }
}
