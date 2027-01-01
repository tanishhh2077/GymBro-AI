import { useMemo, useRef, useState } from 'react';
import { ChevronRightIcon, VideoIcon } from '@radix-ui/react-icons';
import { BackupReminder } from '@/components/BackupReminder';
import { LibraryCapacityNote } from '@/components/LibraryCapacityNote';
import type { HealthReading } from '@/core/health';
import { HeartSheet } from '@/health/HeartSheet';
import { organPointers } from '@/health/organPointers';
import { SleepSheet } from '@/health/SleepSheet';
import { GROUP_LIGHTS, workoutOffers, type WorkoutDraft } from '@/core/liftPlan';
import { voiceOf, type MitraChange, type MitraReply } from '@/core/mitraCoach';
import { mitraNext } from '@/core/mitraPlan';
import { unitFor } from '@/core/nextUp';
import { openSpots } from '@/core/soreSpots';
import { LifeSheet } from '@/care/LifeSheet';
import { soreMarks } from '@/care/soreMarks';
import { AskMitra, type Said } from '@/mitra/AskMitra';
import type { MitraStore } from '@/store/mitraStore';
import type { MuscleGroup } from '@/types/training';
import { useStore } from 'zustand';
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

type Open = Part | 'next' | 'mitra' | 'life';
/** Home (D-075): the body, one line about what is next, Lift and a small Check form. Details open on a tap. */
export function Home({ data, health = null, available, busy, newId, mitra, onMitraChange, onLift, onSore, onDesk, onOpenDraft, onCheckForm, onProgress, onBackup }: {
  data: WorkoutData; /** Apple Health, while it is on. */ health?: HealthReading | null; /** False until the library is open and while it needs a reload. */ available: boolean; busy: boolean; newId: () => string;
  mitra: MitraStore; /** Saves what Mitra changed; gives back a way to undo it, or null when it could not be saved. */ onMitraChange: (change: MitraChange) => Promise<(() => Promise<boolean>) | null>;
  /** Opens the screen for sore spots, at one of them when it was tapped. */ onSore: (spot?: string) => void; onDesk: () => void;
  onLift: () => void; onOpenDraft: (draft: WorkoutDraft) => void; onCheckForm: () => void; onProgress: () => void; onBackup: () => void;
}) {
  const now = useNow(), heading = useRef<HTMLHeadingElement>(null);
  const [open, setOpen] = useState<Open | null>(null), [answered, setAnswered] = useState<readonly MuscleGroup[]>([]), [told, setTold] = useState<Said | null>(null);
  const memory = useStore(mitra, state => state.memory);
  const next = useMemo(() => mitraNext(data, memory, now), [data, memory, now]), latest = useMemo(() => workoutOffers(data.history, now).last, [data.history, now]);
  const pointers = useMemo(() => organPointers(health, now), [health, now]), organs = pointers.map(item => item.organ);
  const line = nextLine(next, latest, now, voiceOf(data)), { active } = data;
  const sore = useMemo(() => openSpots(memory.sore), [memory.sore]);
  const isOrgan = (part: Open | null): part is Organ => part === 'heart' || part === 'brain';
  // An organ's numbers can go while its sheet is open, when Health is turned off elsewhere.
  const shown = !available || (isOrgan(open) && !organs.includes(open)) ? null : open;
  const scene: BodyScene = shown === 'next' || shown === 'mitra' || shown === 'life' ? { frame: 'all', lights: (shown === 'mitra' ? answered : next.groups).flatMap(group => GROUP_LIGHTS[group]) } : isOrgan(shown) ? { frame: shown === 'heart' ? 'chest' : 'head', lights: [], organs: [shown] }
    : shown ? { frame: shown, lights: GROUP_LIGHTS[shown] } : { ...WHOLE_BODY, ...(organs.length ? { organs } : {}), ...(sore.length ? { marks: soreMarks(sore) } : {}) };
  const openPart = (part: Part) => { if (available) setOpen(part); };
  const openNext = () => onOpenDraft(next.draft(unitFor(data), newId));
  const onClose = () => setOpen(null), onClosed = () => heading.current?.focus();
  const isPart = (part: Open | null): part is Part => !!part && part !== 'next' && part !== 'mitra' && part !== 'life';
  const openMitra = (first: Said | null) => { setTold(first); setAnswered(first?.reply?.groups?.length ? first.reply.groups : next.groups); setOpen('mitra'); };
  async function plan(question: string, reply: MitraReply) {
    const undo = reply.change ? await onMitraChange(reply.change) : undefined;
    openMitra({ question, reply, ...(undo ? { undo } : {}), state: undo === null ? 'failed' : 'shown' });
  }
  const parts = isPart(shown) && <PartSwitch part={shown} organs={organs} onPart={setOpen} />;
  return <div className={`home-screen${shown === 'next' ? ` ${nextSheetSize(data, next)}` : ''}`} data-open={shown ? '' : undefined}>
    <h1 ref={heading} tabIndex={-1} className="sr-only">Home</h1>
    <div className="home-notes">
      <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} onHidden={() => heading.current?.focus()} />
      {available && <LibraryCapacityNote data={data} />}
    </div>
    <BodySlot {...(shown ? {} : { scene })} onTap={openPart} onOrgan={openPart} {...(available && sore.length ? { onMark: onSore } : {})} />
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
    {shown === 'next' && <NextSheet data={data} next={next} title={line.title} now={now} disabled={busy} onClose={() => setOpen(null)} onOpen={openNext} onAsk={() => openMitra(null)} />}
    {shown === 'mitra' && <AskMitra data={data} mitra={mitra} health={health} now={now} disabled={busy} newId={newId} next={next.name} first={told} onSore={() => onSore()} onDesk={onDesk} onLife={() => setOpen('life')} onChange={onMitraChange} onGroups={groups => setAnswered(groups ?? next.groups)} onOpen={openNext} onClose={onClose} onClosed={onClosed} />}
    {shown === 'life' && <LifeSheet data={data} memory={memory} now={now} disabled={busy} newId={newId} onReply={(title, reply) => void plan(title, reply)} onClose={onClose} onClosed={onClosed} />}
    {isPart(shown) && !isOrgan(shown) && <MuscleSheet group={shown} history={data.history} now={now} parts={parts} onAll={onProgress} onSore={() => onSore()} onClose={onClose} onClosed={onClosed} />}
    {health && shown === 'heart' && <HeartSheet reading={health} now={now} unit={unitFor(data)} parts={parts} onClose={onClose} onClosed={onClosed} />}
    {health && shown === 'brain' && <SleepSheet reading={health} now={now} unit={unitFor(data)} parts={parts} onClose={onClose} onClosed={onClosed} />}
  </div>;
}
