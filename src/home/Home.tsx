import { useMemo, useRef, useState } from 'react';
import { ChevronRightIcon, VideoIcon } from '@radix-ui/react-icons';
import { BackupReminder } from '@/components/BackupReminder';
import { LibraryCapacityNote } from '@/components/LibraryCapacityNote';
import { GROUP_LIGHTS, workoutOffers, type WorkoutDraft } from '@/core/liftPlan';
import { nextUp, unitFor } from '@/core/nextUp';
import { WHOLE_BODY, type BodyScene } from '@/lift/bodyScene';
import { BodySlot } from '@/lift/LiftBody';
import type { MuscleGroup } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import { BodyPointers } from './BodyPointers';
import { nextLine, nextSheetSize, progressText } from './homeText';
import { MuscleSheet } from './MuscleSheet';
import { NextSheet } from './NextSheet';
import { useNow } from './useNow';
import '@/lift/lift.css';
import './home.css';

/** Home (D-075): the body, one line about what is next, Lift and a small Check form. Details open on a tap. */
export function Home({ data, available, busy, newId, onLift, onOpenDraft, onCheckForm, onProgress, onBackup }: {
  data: WorkoutData; /** False until the library is open and while it needs a reload. */ available: boolean; busy: boolean; newId: () => string;
  onLift: () => void; onOpenDraft: (draft: WorkoutDraft) => void; onCheckForm: () => void; onProgress: () => void; onBackup: () => void;
}) {
  const now = useNow(), heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<MuscleGroup | 'next' | null>(null);
  const next = useMemo(() => nextUp(data, now), [data, now]), latest = useMemo(() => workoutOffers(data.history, now).last, [data.history, now]);
  const line = nextLine(next, latest, now), { active } = data, shown = available ? open : null;
  const scene: BodyScene = shown === 'next' ? { frame: 'all', lights: next.groups.flatMap(group => GROUP_LIGHTS[group]) } : shown ? { frame: shown, lights: GROUP_LIGHTS[shown] } : WHOLE_BODY;
  const openMuscle = (group: MuscleGroup) => { if (available) setOpen(group); };
  return <div className={`home-screen${shown === 'next' ? ` ${nextSheetSize(data, next)}` : ''}`} data-open={shown ? '' : undefined}>
    <h1 ref={heading} tabIndex={-1} className="sr-only">Home</h1>
    <div className="home-notes">
      <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} onHidden={() => heading.current?.focus()} />
      {available && <LibraryCapacityNote data={data} />}
    </div>
    <BodySlot {...(shown ? {} : { scene })} onTap={openMuscle} />
    {available && <BodyPointers hidden={!!shown} onOpen={openMuscle} />}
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
    {shown === 'next' && <NextSheet data={data} next={next} title={line.title} now={now} disabled={busy} onClose={() => setOpen(null)} onOpen={() => onOpenDraft(next.draft(unitFor(data), newId))} />}
    {shown && shown !== 'next' && <MuscleSheet group={shown} history={data.history} now={now} onGroup={setOpen} onAll={onProgress} onClose={() => setOpen(null)} onClosed={() => heading.current?.focus()} />}
  </div>;
}
