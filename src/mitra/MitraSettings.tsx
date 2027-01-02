import { useState, type FormEvent, type MouseEvent } from 'react';
import { ChevronDownIcon } from '@radix-ui/react-icons';
import { useStore } from 'zustand';
import { weekdayName, whenText, withDateOff, withDayOff, withoutMove, withoutNote, type MitraMemory } from '@/core/mitraMemory';
import { pathName } from '@/core/goalPath';
import { lifeText } from '@/core/mitraPlan';
import { soreRecords, type SoreSpot } from '@/core/soreSpots';
import { APP_NAME, COACH_NAME } from '@/core/names';
import { useNow } from '@/home/useNow';
import { LiftSheet } from '@/lift/LiftSheet';
import type { PhoneAI } from '@/mobile/mitraDevice';
import { PROBLEMS, type MitraStore } from '@/store/mitraStore';
import { thingsKept } from './mitraText';
import { COMPANIES, PROVIDER_NAMES } from './onlineMind';
import './mitra.css';

const NO_WORKOUTS: readonly [] = [];
/** Everything Mitra was told, each with a way to take it out. */
export function MemorySheet({ store, onForgotten, onClose }: { store: MitraStore; /** A sore spot that still hurt was taken out. */ onForgotten: (spot: SoreSpot) => void; onClose: () => void }) {
  const { memory, remember, kept } = useStore(store), now = useNow();
  const row = (key: string, text: string, next: MitraMemory, spot?: SoreSpot) => <li key={key} className="lift-row"><span>{text}</span>
    <button type="button" className="lift-allow" aria-label={`Forget: ${text}`} onClick={(event: MouseEvent<HTMLButtonElement>) => {
      // The row goes away with its button, so focus moves to the sheet's heading first.
      event.currentTarget.closest('.lift-sheet')?.querySelector<HTMLElement>('h2')?.focus(); remember(next); if (spot) onForgotten(spot);
    }}>Forget</button></li>;
  const { today, ...withoutToday } = memory, { life, ...withoutLife } = memory, { path, ...withoutPath } = memory;
  return <LiftSheet title={`What ${COACH_NAME} remembers`} onClose={onClose} note={thingsKept(memory) ? `It isn’t uploaded to your account, and isn’t in the backup files ${APP_NAME} makes.` : `Nothing yet. Tell ${COACH_NAME} something, such as “I can’t train on Fridays”, and it shows here.`}>
    {!kept && <p role="alert" className="lift-problem">This device can’t keep what you tell {COACH_NAME}. It lasts until you close the app.</p>}
    <ul role="list" className="lift-options">
      {memory.daysOff.map(day => row(`day-${day}`, `${weekdayName(day)}s are free`, withDayOff(memory, day, false)))}
      {memory.datesOff.map(date => row(date, `No training ${whenText(date, now)}`, withDateOff(memory, date, false)))}
      {memory.moves.map(move => row(`move-${move.day}`, `${move.day} is ${whenText(move.on, now)}`, withoutMove(memory, move.day)))}
      {path && row('path', `Goals follow: ${pathName(path.id)}`, withoutPath)}
      {life && row('life', lifeText(life, now), withoutLife)}
      {soreRecords(memory.sore, NO_WORKOUTS).map(({ spot, open, entries }) => row(spot.id, `${spot.name}: ${open ? 'still sore' : 'better'}, marked ${entries.length === 1 ? 'once' : `${entries.length} times`}`, { ...memory, sore: memory.sore!.filter(mark => mark.spot !== spot.id) }, open ? spot : undefined))}
      {today && row('today', `${today.easier && today.shorter ? 'Lighter and shorter' : today.easier ? 'Lighter' : 'Shorter'} today, because ${today.why}`, withoutToday)}
      {[...memory.notes].reverse().map(note => row(note.id, note.text, withoutNote(memory, note.id)))}
    </ul>
  </LiftSheet>;
}

const PHONE: Readonly<Record<PhoneAI, string>> = {
  ready: 'When the built-in answers don’t cover a question, the iPhone’s own AI does. It’s free, and your question stays on this iPhone.',
  'old-phone': 'The built-in answers are in use. Apple’s own AI needs an iPhone 15 Pro or newer.',
  'old-ios': 'The built-in answers are in use. Apple’s own AI needs iOS 26 and an iPhone 15 Pro or newer.',
  off: 'The built-in answers are in use. To add Apple’s free AI, turn on Apple Intelligence in the iPhone’s Settings.',
  loading: 'The built-in answers are in use while the iPhone gets Apple’s AI ready.',
  none: 'The built-in answers are in use.',
};
/** Which AI answers what the rules can't, and the person's own account if they want one. */
export function AISheet({ store, onClose }: { store: MitraStore; onClose: () => void }) {
  const { phone, online, keepsKey, connecting, problem, connect, disconnect } = useStore(store), [key, setKey] = useState('');
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const heading = event.currentTarget.closest('.lift-sheet')?.querySelector<HTMLElement>('h2');
    if (await connect(key)) { setKey(''); heading?.focus(); }
  };
  return <LiftSheet title={`${COACH_NAME}’s AI`} onClose={onClose} note={online ? `When the built-in answers don’t cover a question, ${PROVIDER_NAMES[online]} answers through your ${COMPANIES[online]} account.` : PHONE[phone]}>
    <div className="mitra-ai">
      <details className="mitra-sent" open={!online}><summary>What {online ? COMPANIES[online] : 'a connected account'} gets<ChevronDownIcon aria-hidden="true" width="20" height="20" /></summary>
        <p>Your question, your goal, how often you train, the workouts in your plan, and how your main exercises are going.</p>
        <p>Never your name, sore spots, what {COACH_NAME} remembers, Apple Health or your videos. Anything you type in a question does go along with it.</p></details>
      {problem && <p role="alert" className="lift-problem">{PROBLEMS[problem]}</p>}
      {online ? <>
        {!keepsKey && <p className="lift-dim">This device has no safe place for the key, so you’ll paste it again after closing the app.</p>}
        <button type="button" className="lift-second" onClick={event => { event.currentTarget.closest('.lift-sheet')?.querySelector<HTMLElement>('h2')?.focus(); void disconnect(); }}>Disconnect and delete the key</button>
      </> : <form onSubmit={event => void submit(event)}>
        <label htmlFor="mitra-key">Use your own AI account</label>
        <input id="mitra-key" className="lift-field" type="password" placeholder="Paste an OpenAI or Anthropic key" value={key} autoComplete="off" autoCapitalize="none" spellCheck={false} aria-describedby="mitra-key-note" onChange={event => setKey(event.target.value)} />
        <p id="mitra-key-note" className="lift-dim">When you connect, {APP_NAME} may send them what is listed above. Their own terms and privacy policy apply, and they charge your account for each answer. {keepsKey ? `The key stays in this iPhone’s keychain, and goes only to them.` : 'The key is forgotten when you close the app.'}</p>
        <button type="submit" className="lift-go" disabled={connecting || !key.trim()}>{connecting ? 'Checking the key…' : 'Connect'}</button>
      </form>}
    </div>
  </LiftSheet>;
}
