import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StorageProtectionNote } from './StorageProtectionNote';
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root, host: HTMLDivElement;
beforeEach(() => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe('StorageProtectionNote', () => {
  it('warns that the device did not confirm keeping data when protection was not granted', async () => {
    await act(async () => root.render(<StorageProtectionNote check={async () => 'not-persisted'} />));
    expect(host.textContent).toMatch(/did not confirm that it will keep/);
  });

  it('says the device agreed, and still asks for a backup, when protection was granted', async () => {
    await act(async () => root.render(<StorageProtectionNote check={async () => 'persisted'} />));
    expect(host.textContent).toMatch(/the device agreed/);
    expect(host.textContent).toMatch(/keep a backup file/);
  });

  it('shows nothing until the device answers', async () => {
    await act(async () => root.render(<StorageProtectionNote check={() => new Promise(() => {})} />));
    expect(host.textContent).toBe('');
  });
});
