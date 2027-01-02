import { useRef, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { ChevronRightIcon, Cross2Icon, GearIcon } from '@radix-ui/react-icons';
import { Button } from './ui-button';
import '@/lift/lift.css';
import './account.css';

type Destination = 'details' | 'routines' | 'backup' | 'account' | 'body' | 'figure' | 'shape' | 'health' | 'help';

export function AppSettings({ open, onOpenChange, textSize, onNavigate, onNavigated, accountLabel, hasAccount, hasHealth = false }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  textSize: ReactNode;
  /** True only when a different destination will take focus. */
  onNavigate: (destination: Destination) => boolean;
  /**
   * Called after the sheet has closed for such a navigation. Until then the sheet keeps
   * focus inside itself, so a destination that focused itself earlier has lost it.
   */
  onNavigated?: () => void;
  accountLabel?: ReactNode; hasAccount: boolean; /** Only an iPhone has Apple Health. */ hasHealth?: boolean;
}) {
  const navigating = useRef(false);
  const places: Array<[Destination, string]> = [['details', 'You and your plan'], ...(hasAccount ? [['account', 'Account'] as [Destination, string]] : []),
    ['routines', 'Routines'], ...(hasHealth ? [['health', 'Apple Health'] as [Destination, string]] : []), ['shape', 'Build your body'], ['body', 'Body log'], ['figure', '3D body'], ['backup', 'Backup and restore'], ['help', 'Help']];
  return <Dialog.Root open={open} onOpenChange={onOpenChange}>
    <Dialog.Trigger asChild><Button variant="ghost" size="icon" aria-label="Settings"><GearIcon aria-hidden="true" /></Button></Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="lift-shade" />
      <Dialog.Content className="lift-theme lift-sheet settings-sheet" onCloseAutoFocus={event => {
        // A destination screen owns focus after navigation.
        if (navigating.current) { event.preventDefault(); onNavigated?.(); }
        navigating.current = false;
      }}>
        <div className="lift-sheet-head">
          <div><Dialog.Title>Settings</Dialog.Title>{hasAccount && <p className="lift-dim settings-who">{accountLabel}</p>}</div>
          <Dialog.Close className="lift-icon" aria-label="Close"><Cross2Icon aria-hidden="true" width="22" height="22" /></Dialog.Close>
        </div>
        <Dialog.Description className="sr-only">Preferences and your workouts.</Dialog.Description>
        <div className="lift-rows">{places.map(([target, label]) =>
          <button key={target} type="button" className="lift-row settings-row" onClick={() => { navigating.current = onNavigate(target); }}>{label}<ChevronRightIcon aria-hidden="true" width="22" height="22" /></button>)}</div>
        <div className="settings-looks">{textSize}</div>
        <p className="settings-note">{hasAccount ? 'Videos and body measurements aren’t uploaded. A backup file keeps a copy of your measurements.'
          : 'Workouts are saved on this device. Clearing app data removes them. Keep a backup file for recovery.'}</p>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}
