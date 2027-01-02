import { useStore } from 'zustand';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import { LifeSheet } from '@/care/LifeSheet';
import { soreMarks } from '@/care/soreMarks';
import { BackupReminder } from '@/components/BackupReminder';
import { LibraryCapacityNote } from '@/components/LibraryCapacityNote';
import { greeting } from '@/core/greeting';
import { GROUP_LIGHTS, GROUP_NAMES, GROUPS, workoutOffers, type WorkoutDraft } from '@/core/liftPlan';
import { lastTrained } from '@/core/muscleProgress';
import { voiceOf, type MitraChange, type MitraReply } from '@/core/mitraCoach';
import { mitraNext, type MitraNext } from '@/core/mitraPlan';
import { COACH_NAME } from '@/core/names';
import { unitFor } from '@/core/nextUp';
import { openSpots } from '@/core/soreSpots';
import { trainedMost, trainingYear, type TrainingYear, type YearLift } from '@/core/trainingYear';
import { plainNumber } from '@/core/weightDisplay';
import { measured, nextLine, progressText, sinceText } from '@/home/homeText';
import { useNow } from '@/home/useNow';
import type { BodyScene } from '@/lift/bodyScene';
import { BodySlot } from '@/lift/LiftBody';
import { AskMitra, type Said } from '@/mitra/AskMitra';
import type { MitraStore } from '@/store/mitraStore';
import type { MuscleGroup } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import { changeText, listed, longDate, weekStory } from './deskText';
import { TimeSlider } from './TimeSlider';
import { Spark, WeekChart } from './WeekChart';
import './desk.css';

function sceneOf(open: MuscleGroup | null, lit: readonly MuscleGroup[], turned: boolean): BodyScene {
  const lights = lit.flatMap(group => GROUP_LIGHTS[group]);
  if (!open) return { frame: turned ? 'allBack' : 'all', lights };
  if (open === 'legs') return { frame: turned ? 'legsBack' : 'legs', lights };
  return { frame: turned ? 'back' : open === 'back' ? 'shoulders' : open, lights };
}

/** Home on a laptop (D-075): the body on the left, progress on the right, and one slider through the weeks that moves both. */
export function Desk({ data, available, busy, synced, newId, mitra, onMitraChange, onLift, onOpenDraft, onSore, onDesk, onBackup, onFuture }: {
  data: WorkoutData; available: boolean; busy: boolean; /** Workouts come from an account, so the phone's show up here. */ synced: boolean; newId: () => string;
  mitra: MitraStore; /** Saves what Mitra changed; gives back a way to undo it, or null when it could not be saved. */ onMitraChange: (change: MitraChange) => Promise<(() => Promise<boolean>) | null>; onLift: () => void; onOpenDraft: (draft: WorkoutDraft) => void; onBackup: () => void; onFuture: () => void;
  /** Opens the screen for sore spots, at one of them when it was tapped. */ onSore: (spot?: string) => void; /** Opens the two minutes after sitting. */ onDesk: () => void;
}) {
  const now = useNow(), { history } = data, year = useMemo(() => trainingYear(history, now), [history, now]), last = year.weeks.length - 1;
  // Kept as the distance from this week, so a new week or more weeks arriving from the phone do not move it.
  const [ago, setAgo] = useState(0), week = Math.max(0, last - ago), setWeek = (to: number) => setAgo(last - to);
  const [open, setOpen] = useState<MuscleGroup | null>(null), [turned, setTurned] = useState(false), [near, setNear] = useState<MuscleGroup | null>(null);
  const [tag, setTag] = useState<{ group: MuscleGroup; x: number; y: number } | null>(null);
  const memory = useStore(mitra, state => state.memory), next = useMemo(() => mitraNext(data, memory, now), [data, memory, now]);
  // The muscles an answer is about, while Ask Mitra is open.
  const [asking, setAsking] = useState<readonly MuscleGroup[] | null>(null), [life, setLife] = useState(false), [told, setTold] = useState<Said | null>(null);
  const heading = useRef<HTMLHeadingElement>(null), moved = useRef(false);
  const most = trainedMost(year, week), pointed = tag?.group ?? near, lit = asking ?? (open ? [open] : pointed ? [pointed] : most);
  const sore = useMemo(() => openSpots(memory.sore), [memory.sore]), plain = sceneOf(asking ? null : open, lit, turned), scene: BodyScene = sore.length && !open && !asking ? { ...plain, marks: soreMarks(sore) } : plain;
  const show = (group: MuscleGroup | null) => { moved.current = true; setOpen(group); setTurned(group === 'back'); setNear(null); setTag(null); };
  useEffect(() => { if (moved.current) heading.current?.focus({ preventScroll: true }); moved.current = false; }, [open]);
  useEffect(() => {
    if (!open) return;
    const back = (event: KeyboardEvent) => { if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[role="dialog"]')) show(null); };
    window.addEventListener('keydown', back);
    return () => window.removeEventListener('keydown', back);
  }, [open]);
  async function plan(question: string, reply: MitraReply) {
    const undo = reply.change ? await onMitraChange(reply.change) : undefined;
    setTold({ question, reply, ...(undo ? { undo } : {}), state: undo === null ? 'failed' : 'shown' }); setAsking(reply.groups?.length ? reply.groups : next.groups); setLife(false);
  }
  const openNext = () => onOpenDraft(next.draft(unitFor(data), newId));
  const tagLift = tag && year.lifts[tag.group][0], tagValue = tagLift?.values[week];
  return <div className="desk" data-open={open ?? undefined}>
    <section className="desk-body" aria-label="Your body">
      <BodySlot scene={scene} {...(available && sore.length ? { onMark: onSore } : {})} onTap={group => { if (available) show(group); }} onHover={available ? setTag : undefined} className={tag ? 'is-over' : ''} />
      {tag && <p className="desk-tag" aria-hidden="true" style={{ left: tag.x, top: tag.y }}><b>{GROUP_NAMES[tag.group]}</b>{tagLift && tagValue !== undefined && <> {tagLift.name} {measured(tagValue, tagLift.measure)}</>}</p>}
      <div className="desk-under"><p>{lit.length > 0 && <i aria-hidden="true" />}{asking ? listed(lit).replace(/^./, letter => letter.toUpperCase()) : open || pointed ? GROUP_NAMES[lit[0]] : most.length ? `Trained most in four weeks: ${listed(most)}` : history.length ? 'No training in these four weeks' : ''}</p>
        <button type="button" onClick={() => setTurned(!turned)}>{turned ? 'See the front' : 'See the back'}</button></div>
    </section>
    <section className="desk-panel" aria-label="Your progress">
      <div className="desk-notes">
        <BackupReminder showSettings={false} blocked={!available || busy} onBackup={async () => { onBackup(); return false; }} onHidden={() => heading.current?.focus()} />
        {available && <LibraryCapacityNote data={data} />}
      </div>
      {open ? <Muscle key={open} group={open} year={year} week={week} now={now} lastAt={lastTrained(history)[open]} heading={heading} onWeek={setWeek} onGroup={show} />
        : <Everything key={String(available)} data={data} year={year} week={week} now={now} available={available} busy={busy} synced={synced} heading={heading} onNear={setNear} onGroup={show} next={next} onAsk={() => { setTold(null); setAsking(next.groups); }} onLift={onLift} onNext={openNext} onFuture={onFuture} />}
    </section>
    {available && history.length > 0 && <TimeSlider year={year} group={open} week={week} onWeek={setWeek} />}
    {available && asking && !life && <AskMitra data={data} mitra={mitra} health={null} now={now} disabled={busy} newId={newId} next={next.name} first={told} onSore={() => onSore()} onDesk={onDesk} onLife={() => setLife(true)} onFuture={onFuture} onChange={onMitraChange} onGroups={groups => setAsking(groups ?? next.groups)} onOpen={openNext} onClose={() => setAsking(null)} onClosed={() => heading.current?.focus({ preventScroll: true })} />}
    {available && asking && life && <LifeSheet data={data} memory={memory} now={now} disabled={busy} newId={newId} onReply={(title, reply) => void plan(title, reply)} onClose={() => { setLife(false); setAsking(null); }} onClosed={() => heading.current?.focus({ preventScroll: true })} />}
  </div>;
}

function Everything({ data, year, week, now, available, busy, synced, heading, next, onNear, onGroup, onAsk, onLift, onNext, onFuture }: {
  data: WorkoutData; year: TrainingYear; week: number; now: number; available: boolean; busy: boolean; synced: boolean; heading: React.Ref<HTMLHeadingElement>; next: MitraNext;
  onNear: (group: MuscleGroup | null) => void; onGroup: (group: MuscleGroup) => void; onAsk: () => void; onLift: () => void; onNext: () => void; onFuture: () => void;
}) {
  const { history, active } = data, latest = useMemo(() => workoutOffers(history, now).last, [history, now]);
  const [hello] = useState(() => greeting({ name: data.about?.name, now, lastFinishedAt: latest?.finishedAt ?? undefined })), line = nextLine(next, latest, now, voiceOf(data));
  const current = week === year.weeks.length - 1, rows = GROUPS.filter(group => year.lifts[group].length);
  return <>
    <h1 ref={heading} tabIndex={-1}>{!available ? 'Home' : current ? hello : `Week of ${longDate(year.weeks[week].start)}`}</h1>
    {!available ? null : !current ? <p className="desk-line">{weekStory(year, week)}</p>
      : <div className="desk-now-row"><button type="button" className="desk-line" disabled={busy} onClick={() => active ? onLift() : onNext()}>
        <small>{active ? active.name : line.note}</small><span>{active ? progressText(active) : line.title}<ChevronRightIcon aria-hidden="true" width="20" height="20" /></span></button>
        <div className="desk-links">
          {/* With nothing logged there is no future to work out yet. */}
          {!active && history.length > 0 && <button type="button" className="desk-link" onClick={onFuture}>Meet the future you</button>}
          <button type="button" className="desk-link" onClick={onAsk}>Ask {COACH_NAME}</button></div></div>}
    {available && !history.length && <p className="desk-empty">Your progress shows up here after your first workout.{synced && ' Workouts you log on your phone appear here too when you sign in there with the same email.'}</p>}
    {available && history.length > 0 && !rows.length && <p className="desk-empty">A line shows up here for exercises you log by weight, or by reps without added weight.</p>}
    <div className="desk-rows">{rows.map(group => {
      const lift = year.lifts[group][0], value = lift.values[week];
      return <button key={group} type="button" className="desk-row" onClick={() => onGroup(group)} onPointerEnter={() => onNear(group)} onPointerLeave={() => onNear(null)}>
        <span className="desk-name"><b>{GROUP_NAMES[group]}</b> <small>{lift.name}</small></span>
        <span className="desk-value"><Figure value={value} lift={lift} /> <small>{changeText(lift, week, year)}</small></span>
        <Spark lift={lift} week={week} /></button>;
    })}</div>
  </>;
}

function Figure({ value, lift: { measure } }: { value: number | undefined; lift: YearLift }) {
  return <span className="desk-figure">{value === undefined ? <span aria-hidden="true">–</span> : <>{plainNumber(value)} <i>{measure === 'reps' && value === 1 ? 'rep' : measure}</i></>}</span>;
}

function Muscle({ group, year, week, now, lastAt, heading, onWeek, onGroup }: {
  group: MuscleGroup; year: TrainingYear; week: number; now: number; lastAt: number | undefined; heading: React.Ref<HTMLHeadingElement>; onWeek: (week: number) => void; onGroup: (group: MuscleGroup | null) => void;
}) {
  const lifts = year.lifts[group], [name, setName] = useState(0), lift = lifts[name] ?? lifts[0], current = week === year.weeks.length - 1;
  return <>
    <button type="button" className="desk-back" onClick={() => onGroup(null)}><ChevronLeftIcon aria-hidden="true" width="20" height="20" />All muscles</button>
    <h1 ref={heading} tabIndex={-1}>{GROUP_NAMES[group]}</h1>
    <div className="desk-tabs" role="group" aria-label="Muscle">{GROUPS.map(item => <button key={item} type="button" aria-pressed={item === group} onClick={() => onGroup(item)}>{GROUP_NAMES[item]}</button>)}</div>
    {lift ? <>
      <div className="desk-head"><p>{lift.name}, {current ? 'this week' : `week of ${longDate(year.weeks[week].start)}`}</p><Figure value={lift.values[week]} lift={lift} /> <span>{changeText(lift, week, year)}</span></div>
      <WeekChart lift={lift} year={year} week={week} onWeek={onWeek} />
    </> : <p className="desk-empty">{lastAt === undefined ? `Log a ${group === 'legs' ? 'leg' : group} exercise and its progress shows up here.` : 'A line shows up here for exercises you log by weight, or by reps without added weight.'}</p>}
    {lifts.length > 1 && <ul role="list" className="desk-lifts" aria-label="Exercises">{lifts.slice(0, 6).map((item, i) => <li key={`${item.name}-${item.measure}`}>
      <button type="button" aria-pressed={item === lift} onClick={() => setName(i)}><span>{item.name}</span> <b>{item.values[week] === undefined ? 'Not yet' : measured(item.values[week], item.measure)}</b></button></li>)}</ul>}
    <dl className="desk-facts"><div><dt>Sets {current ? 'this week' : 'that week'}</dt><dd>{year.weeks[week].sets[group]}</dd></div>{current && <div><dt>Last trained</dt><dd>{sinceText(lastAt, now)}</dd></div>}</dl>
  </>;
}
