import { useRef, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Cross2Icon } from '@radix-ui/react-icons';

/** Puts the focus back after a sheet, so a screen reader or keyboard doesn't start over at the top of the page. The page stays where it was scrolled. */
function refocus(opener: HTMLElement | null, onClosed?: () => void): void {
  const lost = () => !document.activeElement || document.activeElement === document.body;
  // The next screen or sheet may have placed it already.
  if (!lost()) return;
  if (onClosed) { onClosed(); return; }
  if (opener?.isConnected) opener.focus({ preventScroll: true });
  // Safari doesn't focus a tapped button, and the button may be gone.
  if (lost()) document.querySelector<HTMLElement>('h1[tabindex]')?.focus({ preventScroll: true });
}

/** Details one tap away, over the lower part of the screen. */
export function LiftSheet({ title, note, tall = false, clear = false, className = '', onClose, onClosed, children }: {
  title: string; note?: string; tall?: boolean; /** Leaves the screen behind it as bright as it was. */ clear?: boolean; className?: string; onClose: () => void;
  /** Places the focus, where the button that opened the sheet is not back on screen yet. */ onClosed?: () => void; children: ReactNode;
}) {
  const opener = useRef<HTMLElement | null>(null);
  return <Dialog.Root open onOpenChange={open => { if (!open) onClose(); }}>
    <Dialog.Portal>
      <Dialog.Overlay className={`lift-shade${clear ? ' lift-shade--clear' : ''}`} />
      <Dialog.Content className={`lift-theme lift-sheet${tall ? ' lift-sheet--tall' : ''} ${className}`.trim()}
        {...(note ? {} : { 'aria-describedby': undefined })}
        onCloseAutoFocus={event => { event.preventDefault(); refocus(opener.current, onClosed); }}
        // The heading, not the first field: focusing a field would raise the keyboard over the list.
        onOpenAutoFocus={event => { event.preventDefault(); opener.current = document.activeElement as HTMLElement | null; (event.currentTarget as HTMLElement).querySelector<HTMLElement>('h2')?.focus(); }}>
        <div className="lift-sheet-head">
          <div><Dialog.Title tabIndex={-1}>{title}</Dialog.Title>{note && <Dialog.Description className="lift-dim">{note}</Dialog.Description>}</div>
          <Dialog.Close className="lift-icon" aria-label="Close"><Cross2Icon aria-hidden="true" width="22" height="22" /></Dialog.Close>
        </div>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}

export function Switch({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} className="lift-row lift-switch" disabled={disabled} onClick={() => onChange(!on)}><span>{label}</span><i aria-hidden="true" /></button>;
}

export function Stepper({ label, what, text, onStep, atLeast, atMost }: {
  label: string; what: string; text: string; onStep: (by: 1 | -1) => void; atLeast?: boolean; atMost?: boolean;
}) {
  return <div className="lift-row" role="group" aria-label={label}><span>{label}</span><div className="lift-step">
    <button type="button" aria-label={`Less ${what}`} disabled={atLeast} onClick={() => onStep(-1)}>−</button>
    <b aria-live="polite">{text}</b>
    <button type="button" aria-label={`More ${what}`} disabled={atMost} onClick={() => onStep(1)}>+</button>
  </div></div>;
}
