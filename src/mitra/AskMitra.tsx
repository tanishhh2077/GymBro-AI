import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowUpIcon, ChevronRightIcon } from '@radix-ui/react-icons';
import type { HealthReading } from '@/core/health';
import { goalsEnd, pathName, pathOf } from '@/core/goalPath';
import { mitraReply, notSure, starters, type MitraChange, type MitraReply } from '@/core/mitraCoach';
import { moment } from '@/home/useNow';
import { COACH_NAME } from '@/core/names';
import { LiftSheet } from '@/lift/LiftSheet';
import type { MitraStore } from '@/store/mitraStore';
import type { MuscleGroup } from '@/types/training';
import type { WorkoutData } from '@/types/workout';
import { PROVIDER_NAMES, type Provider } from './onlineMind';
import { Goals } from './Goals';
import './mitra.css';

export interface Said { readonly question: string; readonly reply?: MitraReply; readonly by?: Provider | 'phone'; readonly undo?: () => Promise<boolean>; readonly state: 'thinking' | 'shown' | 'undone' | 'failed' }

/** One question and its answer at a time, over the body. Nothing of the conversation is kept beyond what Mitra was asked to remember. */
export function AskMitra({ data, mitra, health, now, disabled, newId, next, first = null, onChange, onGroups, onOpen, onSore, onDesk, onLife, onFuture, onClose, onClosed }: {
  data: WorkoutData; mitra: MitraStore; health: HealthReading | null; now: number; disabled: boolean; newId: () => string; /** The name of the next workout. */ next: string;
  onChange: (change: MitraChange) => Promise<(() => Promise<boolean>) | null>; /** Lights the muscles an answer is about; null goes back to the next workout's. */ onGroups: (groups: readonly MuscleGroup[] | null) => void;
  /** An answer to start with, from a choice made on another sheet. */ first?: Said | null; onSore: () => void; onDesk: () => void; onLife: () => void; /** Opens the screen with the future you. */ onFuture: () => void;
  onOpen: () => void; onClose: () => void; onClosed: () => void;
}) {
  const [said, setSaid] = useState<Said | null>(first), [text, setText] = useState(''), [goals, setGoals] = useState(false);
  const answer = useRef<HTMLDivElement>(null), asking = useRef<AbortController | null>(null);
  // The offers stay as they were when the sheet opened, rather than change under a finger.
  const [offers, setOffers] = useState(() => starters(data, mitra.getState().memory, now));
  useEffect(() => () => asking.current?.abort(), []);
  const question = said?.question;
  useLayoutEffect(() => { answer.current?.closest('.lift-sheet')?.querySelector<HTMLElement>('.mitra-scroll')?.scrollTo?.(0, 0); }, [question]);

  async function ask(question: string) {
    if (disabled || said?.state === 'thinking') return;
    asking.current?.abort();
    const mine = asking.current = new AbortController(), request = { text: question, data, memory: mitra.getState().memory, now: moment(now), health, newId };
    setText(''); setGoals(false);
    let reply = mitraReply(request), by: Said['by'];
    if (!reply) {
      setSaid({ question, state: 'thinking' });
      const thought = await mitra.getState().think(request, mine.signal);
      if (mine.signal.aborted) return;
      reply = thought?.reply ?? notSure(data); by = thought?.by;
    }
    onGroups(reply.danger ? [] : reply.groups?.length ? reply.groups : null);
    const undo = reply.change ? await onChange(reply.change) : undefined;
    if (mine.signal.aborted) return;
    setSaid({ question, reply, by, ...(undo ? { undo } : {}), state: undo === null ? 'failed' : 'shown' });
    answer.current?.closest('.lift-sheet')?.querySelector<HTMLElement>('h2')?.focus();
  }
  const toTop = () => { const sheet = answer.current?.closest('.lift-sheet'); sheet?.querySelector<HTMLElement>('.mitra-scroll')?.scrollTo?.(0, 0); sheet?.querySelector<HTMLElement>('h2')?.focus(); };
  const openGoals = () => { asking.current?.abort(); setSaid(null); setGoals(true); toTop(); };
  async function undo() {
    if (!said?.undo) return;
    setSaid({ ...said, state: await said.undo() ? 'undone' : 'failed', undo: undefined });
    answer.current?.closest('.lift-sheet')?.querySelector<HTMLElement>('h2')?.focus();
  }
  const submit = (event: FormEvent) => { event.preventDefault(); if (text.trim()) void ask(text.trim()); };
  const back = () => { asking.current?.abort(); setSaid(null); setGoals(false); onGroups(null); setOffers(starters(data, mitra.getState().memory, now)); answer.current?.closest('.lift-sheet')?.querySelector<HTMLElement>('h2')?.focus(); };
  const kept = mitra.getState().kept, reply = said?.reply, shown = said?.state === 'shown';
  const words = useMemo(() => said?.state === 'thinking' ? 'Thinking…' : said?.state === 'undone' ? 'Undone. Everything is as it was.' : said?.state === 'failed' ? 'That could not be saved.' : reply?.text ?? '', [said?.state, reply]);

  return <LiftSheet title={reply?.danger === 'crisis' ? 'Talk to someone now' : said ? said.question : goals ? 'Goals that change with your body' : `Ask ${COACH_NAME}`} className={`home-sheet mitra-sheet${goals && !said ? ' mitra-sheet--goals' : ''}`} clear onClose={onClose} onClosed={onClosed}>
    <div className="mitra-scroll" ref={answer}>
      <div role="status" className={said ? 'mitra-answer' : 'sr-only'}>
        <p>{words}</p>
        {shown && reply?.note && <p className="lift-dim">{reply.note}</p>}
        {shown && reply?.change?.memory && !kept && <p className="lift-problem">This device can’t keep it, so it lasts until you close the app.</p>}
        {shown && said.by && <p className="lift-dim">Written by {said.by === 'phone' ? 'the iPhone’s AI' : PROVIDER_NAMES[said.by]}. It can be wrong.</p>}
      </div>
      {shown && reply?.danger === 'crisis' && <ul role="list" className="lift-rows mitra-help">
        <li><a className="lift-row" href="tel:988"><span>Call 988 in the US<small>Or text it</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></a></li>
        <li><a className="lift-row" href="https://findahelpline.com" target="_blank" rel="noreferrer"><span>Find a line in your country<small>findahelpline.com</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></a></li></ul>}
      {said && said.state !== 'thinking' && <div className="mitra-actions">
        {shown && reply?.open && <button type="button" className="lift-go" disabled={disabled} onClick={onOpen}>Open {next}</button>}
        {shown && reply?.desk && <button type="button" className="lift-go" onClick={onDesk}>Start two minutes</button>}
        {shown && reply?.goals && <button type="button" className="lift-go" onClick={openGoals}>See your goals</button>}
        {shown && reply?.future && data.history.length > 0 && <button type="button" className="lift-go" onClick={onFuture}>Meet the future you</button>}
        {shown && said.undo && <button type="button" className="lift-second" disabled={disabled} onClick={() => void undo()}>Undo</button>}
        <button type="button" className="lift-quiet" onClick={back}>More questions</button>
      </div>}
      {!said && goals && <><Goals data={data} mitra={mitra} health={health} now={now} onGroups={onGroups} onPicked={toTop} /><div className="mitra-actions"><button type="button" className="lift-quiet" onClick={back}>More questions</button></div></>}
      {!said && !goals && <><button type="button" className="lift-row mitra-goals" onClick={openGoals}><span>Goals that change with your body<small>{mitra.getState().memory.path ? pathName(pathOf(data, mitra.getState().memory)) : `From this week to ${new Date(goalsEnd(now)).toLocaleDateString('en', { month: 'long' })}`}</small></span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button>
        <div className="lift-chips mitra-ways" role="group" aria-label="Common reasons to ask">
          <button type="button" onClick={onSore}>Sore spot</button><button type="button" onClick={onDesk}>Sat all day</button><button type="button" onClick={onLife}>Life happens</button></div>
        <ul role="list" className="lift-rows mitra-offers">{offers.map(offer => <li key={offer}><button type="button" className="lift-row" disabled={disabled} onClick={() => void ask(offer)}><span>{offer}</span><ChevronRightIcon aria-hidden="true" width="22" height="22" /></button></li>)}</ul>
        <p className="lift-dim mitra-limit">{COACH_NAME} isn’t a doctor, and says so when it isn’t sure.</p></>}
    </div>
    <form className="mitra-form" onSubmit={submit}>
      <input className="lift-field" aria-label={`Ask or tell ${COACH_NAME} anything`} placeholder="Ask or tell me anything" value={text} maxLength={300} enterKeyHint="send" autoComplete="off" onChange={event => setText(event.target.value)} />
      <button type="submit" aria-label="Send" disabled={disabled || !text.trim() || said?.state === 'thinking'}><ArrowUpIcon aria-hidden="true" width="24" height="24" /></button>
    </form>
  </LiftSheet>;
}
