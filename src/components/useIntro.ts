import { useState } from 'react';

export interface IntroState { open: boolean; show: () => void; close: () => void }

/** The intro opens from Settings only; first-time setup greets new people (src/welcome). */
export function useIntro(): IntroState {
  const [open, setOpen] = useState(false);
  return { open, show: () => setOpen(true), close: () => setOpen(false) };
}
