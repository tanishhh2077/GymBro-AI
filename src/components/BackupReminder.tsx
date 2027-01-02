import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DAY, WEEK, readReminder, saveReminder, type ReminderPreference } from '@/core/localUtilities';
import { LiveStatus } from './LiveStatus';
import { dayTimeText } from '@/core/dateText';
import { ReadMore } from './ReadMore';

export function BackupReminder({ blocked, onBackup, showSettings = true, onHidden }: {
  blocked: boolean; onBackup: () => Promise<boolean>; showSettings?: boolean;
  /** Places focus after a reminder action hides this section, which happens when `showSettings` is false. */
  onHidden?: () => void;
}) {
  const [preference, setPreference] = useState(readReminder);
  const [now, setNow] = useState(Date.now);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    const refresh = () => setNow(Date.now());
    const interval = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { alive.current = false; window.clearInterval(interval); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, []);
  function update(value: ReminderPreference) {
    const saved = saveReminder(value, Boolean(preference.notice));
    setPreference(saved); setNow(Date.now());
    return saved;
  }
  // Mark as done, Snooze and Dismiss end the due reminder, which removes their buttons and leaves focus on the page.
  // Focus the next reminder time, or let the screen place focus when the whole section goes.
  const settled = useRef(false);
  const nextText = useRef<HTMLParagraphElement>(null);
  // An action the device did not save must stay visible with its notice; hiding the section
  // would look saved, and the reminder would return the next time Home opens.
  const [unsavedAction, setUnsavedAction] = useState(false);
  function settle(value: ReminderPreference) { settled.current = true; setUnsavedAction(Boolean(update(value).notice)); }
  useLayoutEffect(() => {
    if (!settled.current) return;
    settled.current = false;
    if (nextText.current) nextText.current.focus(); else onHidden?.();
  }, [preference, onHidden]);
  const due = preference.value.enabled && preference.value.nextDue !== null && now >= preference.value.nextDue;
  if (!showSettings && !due && !unsavedAction) return null;
  return <section aria-label="Backup reminder" className="card space-y-3 p-4 sm:p-5">
    <h2 className="text-lg font-semibold text-white">Weekly backup reminder</h2>
    {showSettings && <label className="flex items-center gap-2 text-sm text-slate-300"><input type="checkbox" checked={preference.value.enabled} disabled={pending}
      onChange={event => update({ enabled: event.target.checked, nextDue: event.target.checked ? Date.now() + WEEK : null })} />Remind me to back up weekly</label>}
    {showSettings && <ReadMore title="How reminders work"><p>Optional, on this device only. Reminders appear here while using the app; no background notifications. First reminder is one week after enabling. Preferences are not included in backups.</p></ReadMore>}
    {/* Every change saves a new preference, so a notice standing from an earlier unsaved change is said again. */}
    <LiveStatus message={preference.notice} repeat={preference} className="text-sm text-warn" />
    {due ? <div className="space-y-3"><p className="text-sm text-slate-300">Time to make a recovery copy. Exporting requests a file. Check that you kept it, then select Mark as done.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" disabled={blocked || pending} onClick={async () => {
          if (running.current || blocked) return;
          running.current = true; setPending(true);
          try { await onBackup(); }
          finally { running.current = false; if (alive.current) setPending(false); }
        }}>Back up now</button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => settle({ enabled: true, nextDue: Date.now() + WEEK })}>Mark as done</button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => settle({ enabled: true, nextDue: Date.now() + DAY })}>Snooze 1 day</button>
        <button type="button" className="btn-ghost" disabled={pending} onClick={() => settle({ enabled: true, nextDue: Date.now() + WEEK })}>Dismiss for 1 week</button>
      </div></div> : preference.value.enabled && <p ref={nextText} tabIndex={-1} className="text-sm text-slate-400 outline-none">Next reminder: {dayTimeText(preference.value.nextDue!)}</p>}
  </section>;
}
