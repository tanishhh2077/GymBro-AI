import { vi } from 'vitest';

/**
 * Chromium moves focus to the page body, synchronously and with blur and focusout events, when a focused control
 * or the fieldset holding it becomes disabled. jsdom keeps focus on the disabled control, so a test of focus after
 * a save would pass there and fail in the app. React 18 disables elements with setAttribute, so do what Chromium
 * does at that moment. Undone by vi.restoreAllMocks().
 */
export function emulateChromiumDisabledBlur() {
  const setAttribute = Element.prototype.setAttribute;
  vi.spyOn(Element.prototype, 'setAttribute').mockImplementation(function (this: Element, name: string, value: string) {
    setAttribute.call(this, name, value);
    const focused = document.activeElement;
    if (name !== 'disabled' || !(focused instanceof HTMLElement) || !this.contains(focused) || !focused.matches(':disabled')) return;
    // jsdom will not blur a disabled control; focusing and removing a stand-in leaves its focus on the body.
    const stand = document.createElement('input');
    document.body.append(stand); stand.focus(); stand.remove();
    focused.dispatchEvent(new FocusEvent('blur'));
    focused.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
  });
}
