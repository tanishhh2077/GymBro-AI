import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SignUp } from './SignUp';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root; let container: HTMLDivElement;
const service = { sendCode: vi.fn(async () => {}), verifyCode: vi.fn(async () => ({ id: 'a', email: 'a@example.invalid' })) };
const button = (text: string) => [...container.querySelectorAll('button')].find(item => (item.getAttribute('aria-label') ?? item.textContent) === text)!;
const press = (text: string) => act(async () => button(text).click());
const heading = () => container.querySelector('h1')!;
const field = () => container.querySelector('input')!;
async function type(value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), value); field().dispatchEvent(new Event('input', { bubbles: true })); });
}
beforeEach(async () => {
  vi.clearAllMocks(); vi.useFakeTimers();
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => root.render(<SignUp service={service} />));
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.useRealTimers(); });

it('says what is kept where before asking for anything, and leads a returning person to the same step', async () => {
  expect(heading().textContent).toBe('Sign up');
  expect(container.textContent).toContain('Videos and body measurements stay on this device.');
  await press('I have an account'); expect(heading().textContent).toBe('Sign in');
  await press('Continue with email'); expect(heading().textContent).toBe('Your email');
  expect(document.activeElement).toBe(field());
});
it('sends a code only to something that looks like an address, and keeps the address when going back', async () => {
  await press('Continue with email');
  expect(button('Send code').disabled).toBe(true);
  await type('lifter@example.invalid'); await press('Send code');
  expect(service.sendCode).toHaveBeenCalledWith('lifter@example.invalid');
  expect(container.textContent).toContain('We sent it to lifter@example.invalid.');
  expect(field().autocomplete).toBe('one-time-code');
  await press('Back'); expect(field().value).toBe('lifter@example.invalid');
});
it('returns to the code that is still good instead of asking for one the service would refuse', async () => {
  await press('Continue with email'); await type('lifter@example.invalid'); await press('Send code');
  await press('Back'); await press('Send code');
  expect(heading().textContent).toBe('Enter the code');
  expect(service.sendCode).toHaveBeenCalledOnce();
  await press('Back'); await type('other@example.invalid'); await press('Send code');
  expect(service.sendCode).toHaveBeenLastCalledWith('other@example.invalid');
});
it('keeps digits only, explains a refused code and clears the message while it is corrected', async () => {
  await press('Continue with email'); await type('lifter@example.invalid'); await press('Send code');
  await type('12 34-56'); expect(field().value).toBe('123456');
  service.verifyCode.mockRejectedValueOnce(new Error('That code did not work. Check it, or send a new one.'));
  await press('Continue');
  expect(container.querySelector('[role="alert"]')!.textContent).toContain('That code did not work.');
  await type('654321'); expect(container.querySelector('[role="alert"]')!.textContent).toBe('');
  await press('Continue'); expect(service.verifyCode).toHaveBeenLastCalledWith('lifter@example.invalid', '654321');
});
it('waits a minute before offering another code, as the service does', async () => {
  await press('Continue with email'); await type('lifter@example.invalid'); await press('Send code');
  expect(button('Send a new code in 60 s').disabled).toBe(true);
  for (let second = 0; second < 60; second++) await act(async () => { vi.advanceTimersByTime(1000); });
  await press('Send a new code');
  expect(service.sendCode).toHaveBeenCalledTimes(2);
  expect(container.textContent).toContain('New code sent.');
});
