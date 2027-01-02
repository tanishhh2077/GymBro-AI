import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import { useStore } from 'zustand';
import { markBetter, markSore, type MitraChange, type MitraReply } from '@/core/mitraCoach';
import { APP_NAME } from '@/core/names';
import { beforeText, LEVEL_NAMES, levelText, openSpots, physioText, soreRecords, SORE_SPOTS, spotOf, type SoreLevel, type SoreSpot } from '@/core/soreSpots';
import { moment, useNow } from '@/home/useNow';
import { BodySlot } from '@/lift/LiftBody';
import { LiftSheet } from '@/lift/LiftSheet';
import { shareText } from '@/mobile/shareText';
import type { MitraStore } from '@/store/mitraStore';
import type { WorkoutData } from '@/types/workout';
import { soreMarks } from './soreMarks';
import '@/lift/lift.css';
import './care.css';

const LEVELS = [[1, 'I notice it'], [2, 'It changes how I move'], [3, 'It stops me']] as const;
const shortDate = (at: number, now: number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(new Date(at).getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }) });

/** Tap where it hurts, say how bad it is, and training goes around it. Each mark is kept for a physio to read. */
export function SoreScreen({ data, mitra, start, busy, newId, onChange, onClose }: {
  data: WorkoutData; mitra: MitraStore; /** The spot that was tapped on Home. */ start?: string; busy: boolean; newId: () => string;
  onChange: (change: MitraChange) => Promise<(() => Promise<boolean>) | null>; onClose: () => void;
}) {
  const now = useNow(), { memory, kept } = useStore(mitra), heading = useRef<HTMLHeadingElement>(null);
  const [spot, setSpot] = useState<SoreSpot | undefined>(() => start ? spotOf(start) : undefined), [history, setHistory] = useState(false);
  const [result, setResult] = useState<{ reply?: MitraReply; undo?: () => Promise<boolean>; words: string } | null>(null), [saving, setSaving] = useState(false);
  const open = openSpots(memory.sore), records = useMemo(() => soreRecords(memory.sore, data.history), [memory.sore, data.history]);
  const step = result ? 'result' : spot?.id ?? 'where', before = useRef(step);
  useLayoutEffect(() => { if (before.current !== step) heading.current?.focus(); before.current = step; }, [step]);
  // Spots told to Mitra without a side can be closed here too.
  const places = [...SORE_SPOTS, ...open.filter(item => !SORE_SPOTS.includes(item))];

  async function save(level: SoreLevel) {
    if (!spot || saving || busy) return;
    setSaving(true);
    const ask = { text: '', data, memory: mitra.getState().memory, now: moment(now), newId };
    const reply = level === 0 ? markBetter(ask, [spot.area], [spot]) : markSore(ask, [spot], level);
    const undo = await onChange(reply.change!);
    setSaving(false); setResult(undo ? { reply, undo, words: reply.text } : { words: 'That could not be saved. Try again.' });
  }
  async function undo() { if (result?.undo) setResult({ words: await result.undo() ? 'Undone. Everything is as it was.' : 'That could not be undone.' }); }
  const back = () => result ? (setResult(null), setSpot(undefined)) : spot && !start ? setSpot(undefined) : onClose();
  const shown = spot ? [spot] : open;

  return <div className="lift-screen" data-screen="sore">
    <div className="lift-bar"><button type="button" data-app-back className="lift-icon lift-back" aria-label={result || (spot && !start) ? 'Back to the body' : 'Back to Home'} onClick={back}><ChevronLeftIcon aria-hidden="true" width="26" height="26" /></button>
      {!spot && !!records.length && <button type="button" className="lift-film" onClick={() => setHistory(true)}>History</button>}</div>
    <BodySlot scene={{ frame: 'all', lights: [], marks: spot ? soreMarks(shown) : soreMarks(places, open) }} {...(spot ? {} : { onMark: (key: string) => setSpot(spotOf(key)) })} />
    <div className="lift-foot">
      {result ? <><h1 ref={heading} tabIndex={-1}>{spot?.name}</h1>
        <div role="status" className="care-said"><p>{result.words}</p>{result.reply?.note && <p className="lift-dim">{result.reply.note}</p>}
          {result.reply && !kept && <p className="lift-problem">This device can’t keep it, so it lasts until you close the app.</p>}</div>
        <div className="lift-pair-buttons"><button type="button" className="lift-go" onClick={onClose}>Done</button>
          {result.undo && <button type="button" className="lift-second" onClick={() => void undo()}>Undo</button>}</div></>
      : spot ? <><h1 ref={heading} tabIndex={-1}>{spot.name}</h1>
        <p className="care-note">{open.includes(spot) ? 'How is it today?' : 'How bad is it?'}</p>
        <div className="care-levels" role="group" aria-label={`How bad your ${spot.name.toLowerCase()} is`}>{LEVELS.map(([level, note]) => <button key={level} type="button" className="lift-option" disabled={saving || busy} onClick={() => void save(level)}><span><b>{LEVEL_NAMES[level]}</b><small>{note}</small></span></button>)}</div>
        {open.includes(spot) && <button type="button" className="lift-go" disabled={saving || busy} onClick={() => void save(0)}>It’s better</button>}</>
      : <><h1 ref={heading} tabIndex={-1}>Where does it hurt?</h1>
        <p className="care-note">Tap the body or a name. Workouts go around it, and it stays on this device.</p>
        <div className="lift-chips care-places" role="group" aria-label="Places">{places.map(place => <button key={place.id} type="button" aria-pressed={open.includes(place)} onClick={() => setSpot(place)}>{place.name}</button>)}</div></>}
    </div>
    {history && <SoreHistory records={records} now={now} onClose={() => setHistory(false)} />}
  </div>;
}

/** What was marked and when, with the lifts logged before it, and a way to hand it over. */
function SoreHistory({ records, now, onClose }: { records: ReturnType<typeof soreRecords>; now: number; onClose: () => void }) {
  const [said, setSaid] = useState('');
  async function share() {
    try { const way = await shareText(physioText(records, now, APP_NAME), 'Sore spots'); setSaid(way === 'copied' ? 'Copied. Paste it into a message.' : ''); }
    catch { setSaid('It could not be shared from here.'); }
  }
  return <LiftSheet title="Sore spots" note="What you marked, with the lifts you logged in the three days before. They aren’t necessarily the reason." tall className="care-history" onClose={onClose}>
    <div className="care-records">{records.map(({ spot, open, entries }) => <section key={spot.id} aria-label={spot.name}>
      <h3>{spot.name}<span>{open ? 'Still sore' : 'Better'}</span></h3>
      <ol role="list">{entries.map(entry => <li key={entry.at}><time dateTime={new Date(entry.at).toISOString()}>{shortDate(entry.at, now)}</time><div><b>{levelText(entry)}</b>{entry.before?.map(item => <p key={item.workout.id} className="lift-dim">{beforeText(item, entry.at)}</p>)}</div></li>)}</ol>
    </section>)}</div>
    <button type="button" className="lift-go" onClick={() => void share()}>Share with a physio<ChevronRightIcon aria-hidden="true" width="20" height="20" /></button>
    <p role="status" className="lift-dim care-shared">{said}</p>
  </LiftSheet>;
}
