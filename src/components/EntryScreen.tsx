import { useEffect, useRef, type ReactNode } from 'react';
import { ChevronLeftIcon } from '@radix-ui/react-icons';
import { APP_NAME } from '@/core/names';
import { BodyRoom, BodySlot } from '@/lift/LiftBody';
import { useNativeAppearance } from '@/mobile/useNativeAppearance';
import '@/lift/lift.css';
import './account.css';

/**
 * The full-screen page before Home, in the look and with the figure of the setup questions that follow it (D-078),
 * whatever appearance the app uses. The figure shows head and shoulders because these screens are mostly text.
 */
export function EntryScreen({ title, note, notice = '', onBack, children }: {
  title: string; note: ReactNode;
  /** What just happened, such as signing out; said once as the page opens. */
  notice?: string;
  onBack?: () => void; children: ReactNode;
}) {
  useNativeAppearance('dark');
  const heading = useRef<HTMLHeadingElement>(null);
  // Each step replaces the control that opened it, so its heading takes focus, unless a field already did.
  useEffect(() => {
    if (!document.activeElement || document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [title]);
  return <div className="app-lifting"><BodyRoom on figure="male"><main><div className="lift-screen">
    <div className="lift-bar">
      {onBack ? <button type="button" data-app-back className="lift-icon lift-back" aria-label="Back" onClick={onBack}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button> : <span className="entry-gap" />}
      <p className="entry-mark">{APP_NAME}</p>
      <span className="entry-gap" />
    </div>
    <BodySlot scene={{ frame: 'head', lights: [] }} />
    <div className="lift-foot">
      <p role="status" className="entry-notice">{notice}</p>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      <p className="entry-note">{note}</p>
      {children}
    </div>
  </div></main></BodyRoom></div>;
}

/** The moment before one of these pages, or the app, can open. */
export function EntryWait({ children }: { children: string }) {
  return <div className="app-lifting"><main aria-busy="true"><p role="status" className="sr-only">{children}</p></main></div>;
}
