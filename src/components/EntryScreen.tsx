import { useEffect, useRef, type ReactNode } from 'react';
import { ArrowLeftIcon } from '@radix-ui/react-icons';
import figure from '@/assets/sign-in-figure.webp';
import { APP_NAME } from '@/core/names';
import { useNativeAppearance } from '@/mobile/useNativeAppearance';

/**
 * The full-screen page before Home, in the black and ivory look of D-078, whatever appearance the app uses. The figure
 * shows head and shoulders because these screens are mostly text.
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
  return <main className="entry">
    <div className="entry-bar">
      {onBack && <button type="button" className="entry-back" aria-label="Back" onClick={onBack}><ArrowLeftIcon aria-hidden="true" width="24" height="24" /></button>}
    </div>
    <p className="entry-mark">{APP_NAME}</p>
    <img className="entry-figure" src={figure} alt="" width="960" height="918" />
    <div className="entry-panel">
      <p role="status" className="entry-notice">{notice}</p>
      <h1 ref={heading} tabIndex={-1}>{title}</h1>
      <p className="entry-note">{note}</p>
      {children}
    </div>
  </main>;
}
