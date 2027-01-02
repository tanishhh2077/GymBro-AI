import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronRightIcon, Cross2Icon, GearIcon } from '@radix-ui/react-icons';
import { Button } from './ui-button';
import '@/lift/lift.css';
import './account.css';

type Destination = 'details' | 'routines' | 'backup' | 'account' | 'body' | 'figure' | 'shape' | 'health' | 'help';

export function AppSettings({ open, onOpenChange, triggerRef, appearance, onNavigate, onNavigated, accountLabel, hasAccount, hasHealth = false, introOpen }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  /** The Settings button, which takes focus back when an intro reopened from this sheet closes. */
  triggerRef?: Ref<HTMLButtonElement>; appearance: ReactNode;
  /** True only when a different destination will take focus. */
  onNavigate: (destination: Destination) => boolean;
  /**
   * Called after the sheet has closed for such a navigation. Until then the sheet keeps
   * focus inside itself, so a destination that focused itself earlier has lost it.
   */
  onNavigated?: () => void;
  accountLabel?: ReactNode; hasAccount: boolean; /** Only an iPhone has Apple Health. */ hasHealth?: boolean; introOpen: boolean;
}) {
  const navigating = useRef(false);
  // Radix asks where focus goes only when the sheet's close animation ends. An intro opened from the sheet may
  // still be open then, and focusing this button would pull focus out from under it; or the intro may already
  // have closed and returned focus itself. Either way the intro owns focus, so remember that it opened.
  const introTookFocus = useRef(false);
  useEffect(() => {
    if (introOpen) introTookFocus.current = true;
    else if (open) introTookFocus.current = false;
  }, [introOpen, open]);
  const places: Array<[Destination, string]> = [['details', 'You and your plan'], ...(hasAccount ? [['account', 'Account'] as [Destination, string]] : []),
    ['routines', 'Routines'], ...(hasHealth ? [['health', 'Apple Health'] as [Destination, string]] : []), ['shape', 'Build your body'], ['body', 'Body log'], ['figure', '3D body'], ['backup', 'Backup and restore'], ['help', 'Help']];
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Trigger asChild><Button ref={triggerRef} variant="ghost" size="icon" aria-label="Settings"><GearIcon aria-hidden="true" /></Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="lift-shade" />
      <Dialog.Content className="lift-theme lift-sheet settings-sheet" onCloseAutoFocus={event => {
        // A destination screen (or the intro) owns focus after navigation.
        if (navigating.current || introTookFocus.current) event.preventDefault();
        if (navigating.current) onNavigated?.();
        navigating.current = false;
      }}>
        <div className="lift-sheet-head">
          <div><Dialog.Title>Settings</Dialog.Title>{hasAccount && <p className="lift-dim settings-who">{accountLabel}</p>}</div>
          <Dialog.Close className="lift-icon" aria-label="Close"><Cross2Icon aria-hidden="true" width="22" height="22" /></Dialog.Close>
        </div>
        <Dialog.Description className="sr-only">Preferences and your workouts.</Dialog.Description>
        <div className="lift-rows">{places.map(([target, label]) =>
          <button key={target} type="button" className="lift-row settings-row" onClick={() => { navigating.current = onNavigate(target); }}>{label}<ChevronRightIcon aria-hidden="true" width="22" height="22" /></button>)}</div>
        <div className="settings-looks">{appearance}</div>
        <p className="settings-note">{hasAccount ? 'Videos and body measurements stay on this device. A backup file keeps a copy of your measurements.'
          : 'Workouts are saved on this device. Clearing app data removes them. Keep a backup file for recovery.'}</p>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
