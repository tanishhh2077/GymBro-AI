import { useSyncExternalStore } from 'react';

/** Room for the body and the progress side by side: a laptop or desktop window, not a phone on its side. */
const WIDE = '(min-width: 1024px) and (min-height: 560px)';
const follow = (told: () => void) => {
  const media = window.matchMedia?.(WIDE);
  media?.addEventListener('change', told);
  return () => media?.removeEventListener('change', told);
};
export function useWide() { return useSyncExternalStore(follow, () => window.matchMedia?.(WIDE).matches ?? false); }
