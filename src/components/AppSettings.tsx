import { useEffect, useRef, type ReactNode, type Ref } from 'react';
import { GearIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import { Button } from './ui-button';
import { Sheet, SheetTrigger, SheetContent, SheetHeader, SheetTitle, SheetDescription } from './ui-sheet';

type Destination = 'backup' | 'account' | 'body' | 'help' | 'endurance' | 'coach';

export function AppSettings({ open, onOpenChange, triggerRef, appearance, onNavigate, onNavigated, accountLabel, hasAccount, hasEndurance = false, hasCoachCheckIn = false, introOpen }: {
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
  accountLabel?: string; hasAccount: boolean;
  /** Endurance (Vega) exists only in development builds (D-071). */
  hasEndurance?: boolean;
  /** The synthetic coach check-in demo exists only in development builds. */
  hasCoachCheckIn?: boolean; introOpen: boolean;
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
  return <Sheet open={open} onOpenChange={onOpenChange}>
    <SheetTrigger asChild><Button ref={triggerRef} variant="ghost" size="icon" aria-label="Settings"><GearIcon aria-hidden="true" /></Button></SheetTrigger>
    <SheetContent side="bottom" className="settings-sheet" onCloseAutoFocus={event => {
      // A destination screen (or the intro) owns focus after navigation.
      if (navigating.current || introTookFocus.current) event.preventDefault();
      if (navigating.current) onNavigated?.();
      navigating.current = false;
    }}>
      <SheetHeader><SheetTitle>Settings</SheetTitle><SheetDescription>Preferences and your local library.</SheetDescription></SheetHeader>
      <div className="settings-group space-y-4">{appearance}</div>
      <div className="settings-group">{([['body', 'Body log'], ...(hasEndurance ? [['endurance', 'Endurance']] : []), ...(hasCoachCheckIn ? [['coach', 'Coach check-in (demo)']] : []), ['backup', 'Backup and restore'], ...(hasAccount ? [['account', 'Account and sync']] : []), ['help', 'Help']] as Array<[Destination, string]>).map(([target, label]) =>
        <Button key={target} variant="ghost" className="settings-row" onClick={() => { navigating.current = onNavigate(target); }}>{label}<ChevronRightIcon aria-hidden="true" /></Button>)}
        {hasAccount && <p className="mt-2 break-words text-xs text-slate-400">{accountLabel}</p>}
      </div>
      <p className="text-xs leading-relaxed text-slate-400">Workouts are saved on this device. Clearing app data removes them. Keep a backup file for recovery.</p>
    </SheetContent>
  </Sheet>;
}
