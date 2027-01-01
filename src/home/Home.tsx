import { useMemo, useRef, useState } from 'react';
import { ChevronRightIcon, VideoIcon } from '@radix-ui/react-icons';
import { BackupReminder } from '@/components/BackupReminder';
import { LibraryCapacityNote } from '@/components/LibraryCapacityNote';
import type { HealthReading } from '@/core/health';
import { HeartSheet } from '@/health/HeartSheet';
import { organPointers } from '@/health/organPointers';
import { SleepSheet } from '@/health/SleepSheet';
import { GROUP_LIGHTS, workoutOffers, type WorkoutDraft } from '@/core/liftPlan';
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
export function Home({ data, health = null, available, busy, newId, onLift, onOpenDraft, onCheckForm, onProgress, onBackup, onFuture }: {
  data: WorkoutData; /** Apple Health, while it is on. */ health?: HealthReading | null; /** False until the library is open and while it needs a reload. */ available: boolean; busy: boolean; newId: () => string;
  onLift: () => void; onOpenDraft: (draft: WorkoutDraft) => void; onCheckForm: () => void; onProgress: () => void; onBackup: () => void; onFuture: () => void;
}) {
  const now = useNow(), heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<Part | 'next' | null>(null);
  const next = useMemo(() => nextUp(data, now), [data, now]), latest = useMemo(() => workoutOffers(data.history, now).last, [data.history, now]);
  const pointers = useMemo(() => organPointers(health, now), [health, now]), organs = pointers.map(item => item.organ);
  const line = nextLine(next, latest, now), { active } = data;
  const isOrgan = (part: Part | 'next' | null): part is Organ => part === 'heart' || part === 'brain';
  // An organ's numbers can go while its sheet is open, when Health is turned off elsewhere.
  const shown = !available || (isOrgan(open) && !organs.includes(open)) ? null : open;
  const scene: BodyScene = shown === 'next' ? { frame: 'all', lights: next.groups.flatMap(group => GROUP_LIGHTS[group]) } : isOrgan(shown) ? { frame: shown === 'heart' ? 'chest' : 'head', lights: [], organs: [shown] }
    : shown ? { frame: shown, lights: GROUP_LIGHTS[shown] } : organs.length ? { ...WHOLE_BODY, organs } : WHOLE_BODY;
  const openPart = (part: Part) => { if (available) setOpen(part); };
  const onClose = () => setOpen(null), onClosed = () => heading.current?.focus();
  const parts = shown && shown !== 'next' && <PartSwitch part={shown} organs={organs} onPart={setOpen} />;
  return <div className={`home-screen${shown === 'next' ? ` ${nextSheetSize(data, next)}` : ''}`} data-open={shown ? '' : undefined}>
    <h1 ref={heading} tabIndex={-1} className="sr-only">Home</h1>
    <div className="home-notes">
      <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} onHidden={() => heading.current?.focus()} />
      {available && <LibraryCapacityNote data={data} />}
    </div>
    <BodySlot {...(shown ? {} : { scene })} onTap={openPart} onOrgan={openPart} />
    {available && <BodyPointers hidden={!!shown} organs={pointers} onOpen={openPart} onOrgan={openPart} />}
    <div className="lift-foot home-foot">
      {/* With nothing logged there is no future to work out yet. */}
      {available && !active && data.history.length > 0 && <button type="button" className="home-future" onClick={onFuture}>Meet the future you<ChevronRightIcon aria-hidden="true" width="20" height="20" /></button>}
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
    {shown === 'next' && <NextSheet data={data} next={next} title={line.title} now={now} disabled={busy} onClose={() => setOpen(null)} onOpen={() => onOpenDraft(next.draft(unitFor(data), newId))} />}
    {shown && shown !== 'next' && !isOrgan(shown) && <MuscleSheet group={shown} history={data.history} now={now} parts={parts} onAll={onProgress} onClose={onClose} onClosed={onClosed} />}
    {health && shown === 'heart' && <HeartSheet reading={health} now={now} unit={unitFor(data)} parts={parts} onClose={onClose} onClosed={onClosed} />}
    {health && shown === 'brain' && <SleepSheet reading={health} now={now} unit={unitFor(data)} parts={parts} onClose={onClose} onClosed={onClosed} />}
  </div>;
}
