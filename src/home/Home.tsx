import { useMemo, useRef, useState } from 'react';
import { ChevronRightIcon, VideoIcon } from '@radix-ui/react-icons';
import { BackupReminder } from '@/components/BackupReminder';
import { LibraryCapacityNote } from '@/components/LibraryCapacityNote';
import type { HealthReading } from '@/core/health';
import { HeartSheet } from '@/health/HeartSheet';
import { organPointers } from '@/health/organPointers';
import { LIGHTER_NOTE, shortSleepNote } from '@/health/healthText';
import { SleepSheet, type SleepView } from '@/health/SleepSheet';
import { useSleepDay } from '@/health/useSleepDay';
import { lighter } from '@/core/lighterDay';
import { brightness, levelAt } from '@/core/sleepEnergy';
import { daysBetween, GROUP_LIGHTS, workoutOffers, type WorkoutDraft } from '@/core/liftPlan';
import { nextUp, unitFor } from '@/core/nextUp';
import { WHOLE_BODY, type BodyScene } from '@/lift/bodyScene';
import { BodySlot } from '@/lift/LiftBody';
import type { WorkoutData } from '@/types/workout';
import { BodyPointers } from './BodyPointers';
import { nextLine, nextSheetSize, progressText } from './homeText';
import { MuscleSheet } from './MuscleSheet';
import { NextSheet } from './NextSheet';
import { PartSwitch } from './PartSwitch';
import type { Organ, Part } from './parts';
import { useNow } from './useNow';
import '@/lift/lift.css';
import './home.css';

/** Home (D-075): the body, one line about what is next, Lift and a small Check form. Details open on a tap. */
export function Home({ data, health = null, sleepNeed = null, onSleepNeed = () => {}, available, busy, newId, onLift, onOpenDraft, onCheckForm, onProgress, onBackup }: {
  data: WorkoutData; /** Apple Health, while it is on. */ health?: HealthReading | null; /** The sleep the person set as their need, in milliseconds. */ sleepNeed?: number | null; onSleepNeed?: (need: number) => void;
  /** False until the library is open and while it needs a reload. */ available: boolean; busy: boolean; newId: () => string;
  onLift: () => void; onOpenDraft: (draft: WorkoutDraft) => void; onCheckForm: () => void; onProgress: () => void; onBackup: () => void;
}) {
  const now = useNow(), heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<Part | 'next' | null>(null);
  const next = useMemo(() => nextUp(data, now), [data, now]), latest = useMemo(() => workoutOffers(data.history, now).last, [data.history, now]);
  const pointers = useMemo(() => organPointers(health, now), [health, now]), organs = pointers.map(item => item.organ);
  const sleep = useSleepDay(health, sleepNeed, data.about?.birthYear), [sleepView, setSleepView] = useState<SleepView>('today'), [picked, setPicked] = useState<number | null>(null);
  const { active } = data, toDo = !active && !(latest && (daysBetween(latest.finishedAt!, now) === 0 || latest.finishedAt! >= (sleep?.day?.wake ?? Infinity)));
  // Sleep speaks about a workout only while there is one to do today, and offers a lighter one only where a set can come off.
  const short = useMemo(() => toDo && sleep?.short && next.draft('kg', () => '').exercises.some(item => (item.targetSets ?? 0) > 1) ? sleep.short : undefined, [toDo, sleep, next]);
  const line = nextLine(next, latest, now, short && sleep ? shortSleepNote(sleep) : '');
  const isOrgan = (part: Part | 'next' | null): part is Organ => part === 'heart' || part === 'brain';
  // An organ's numbers can go while its sheet is open, when Health is turned off elsewhere.
  const shown = !available || (isOrgan(open) && !organs.includes(open)) ? null : open;
  const scene: BodyScene = shown === 'next' ? { frame: 'all', lights: next.groups.flatMap(group => GROUP_LIGHTS[group]) } : shown === 'brain' && sleep?.day && sleepView === 'today' ? { frame: 'chest', lights: [], organs: [shown], light: brightness(levelAt(sleep.day, picked ?? sleep.now)) }
    : isOrgan(shown) ? { frame: shown === 'heart' ? 'chest' : 'head', lights: [], organs: [shown] }
    : shown ? { frame: shown, lights: GROUP_LIGHTS[shown] } : organs.length ? { ...WHOLE_BODY, organs } : WHOLE_BODY;
  const openPart = (part: Part) => { if (available) { setOpen(part); setPicked(null); } };
  const openNext = () => onOpenDraft(next.draft(unitFor(data), newId)), openLighter = short && (() => onOpenDraft(lighter(next.draft(unitFor(data), newId), LIGHTER_NOTE[short])));
  const best = toDo ? sleep?.best : undefined, size = nextSheetSize(data, next, !!best);
  const onClose = () => setOpen(null), onClosed = () => heading.current?.focus();
  const parts = shown && shown !== 'next' && <PartSwitch part={shown} organs={organs} onPart={openPart} />;
  return <div className={`home-screen${shown === 'next' ? ` ${size}` : ''}`} data-open={shown ? '' : undefined}>
    <h1 ref={heading} tabIndex={-1} className="sr-only">Home</h1>
    <div className="home-notes">
      <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} onHidden={() => heading.current?.focus()} />
      {available && <LibraryCapacityNote data={data} />}
    </div>
    <BodySlot {...(shown ? {} : { scene })} onTap={openPart} onOrgan={openPart} />
    {available && <BodyPointers hidden={!!shown} organs={pointers} onOpen={openPart} onOrgan={openPart} />}
    <div className="lift-foot home-foot">
      {available && (active ? <p className="lift-option home-line"><span><small>{active.name}</small> <b>{progressText(active)}</b></span></p>
        : <button type="button" className="lift-option home-line" onClick={() => setOpen('next')}>
          <span><small>{line.note}</small> <b>{line.title}</b></span><ChevronRightIcon aria-hidden="true" width="24" height="24" /></button>)}
      <div className="home-actions">
        <button type="button" className="lift-go" disabled={!available || busy} onClick={onLift}>{active ? 'Resume workout' : 'Lift'}</button>
        <button type="button" className="home-round" onClick={onCheckForm}><i aria-hidden="true"><VideoIcon width="24" height="24" /></i>Check form</button>
      </div>
    </div>
    {/* The figure moves up into the space above the sheet. */}
    {shown && <BodySlot className="home-above" scene={scene} />}
    {shown === 'next' && <NextSheet data={data} next={next} title={line.title} now={now} size={size} best={best} disabled={busy} onClose={() => setOpen(null)} onOpen={openNext} onLighter={openLighter} />}
    {shown && shown !== 'next' && !isOrgan(shown) && <MuscleSheet group={shown} history={data.history} now={now} parts={parts} onAll={onProgress} onClose={onClose} onClosed={onClosed} />}
    {health && shown === 'heart' && <HeartSheet reading={health} now={now} unit={unitFor(data)} parts={parts} onClose={onClose} onClosed={onClosed} />}
    {health && sleep && shown === 'brain' && <SleepSheet reading={health} sleep={sleep} view={sleepView} onView={view => { setSleepView(view); setPicked(null); }} onPick={setPicked} onNeed={onSleepNeed} now={now} unit={unitFor(data)}
      workout={toDo ? { name: next.name, disabled: busy, onOpen: openNext, ...(openLighter ? { onLighter: openLighter } : {}) } : undefined} parts={parts} onClose={onClose} onClosed={onClosed} />}
  </div>;
}
