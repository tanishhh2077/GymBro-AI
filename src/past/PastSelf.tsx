import { useMemo, useState } from 'react';
import { useStore } from 'zustand';
import type { Figure } from '@/body3d/figureFile';
import type { SquatTrace } from '@/core/formCheck';
import { byDay, deepestSquat, differenceText, filmedText, loadText, MOST_SQUATS, pastOf, squatNumbers, type KeptSquat } from '@/core/keptSquats';
import { dateKey } from '@/core/mitraMemory';
import { useNow } from '@/home/useNow';
import { createSquatStore, type SquatProblem } from '@/store/squatStore';
import { SquatPair } from './SquatPair';
import '@/lift/lift.css';
import './past.css';

const PROBLEMS: Record<SquatProblem, string> = {
  unreadable: 'The squats kept on this device can’t be read, so nothing new is saved over them.',
  full: `That’s ${MOST_SQUATS} squats, the most this device keeps. Delete one first.`,
  refused: 'This device couldn’t save it. Free up some space, then try again.',
};
/** To the nearest 5, because a phone video can't tell more. */
const share = (depth: number) => `${Math.round(depth * 20) * 5}%`, time = (seconds: number) => `${seconds.toFixed(1)} s`;

/** Today's squat beside an earlier one. Only the movement and the day are kept, on this device, and only when asked. */
export function PastSelf({ scope, trace, filmedAt, load, figure = 'male' }: {
  scope: string; /** The squat in the open video; without one, the kept squats are shown. */ trace?: SquatTrace;
  /** When the video was made, in milliseconds, as far as the file says. */ filmedAt?: number; load?: KeptSquat['load']; figure?: Figure;
}) {
  const now = useNow(), today = dateKey(now);
  const [store] = useState(() => createSquatStore(scope)), { squats, problem, keep, remove, clear } = useStore(store);
  const found = useMemo(() => trace ? deepestSquat(trace) : null, [trace]);
  const filmed = filmedAt !== undefined && filmedAt > 0 && filmedAt <= now ? dateKey(filmedAt) : today;
  // What was typed and saved belongs to one video.
  const [mine, setMine] = useState<{ trace?: SquatTrace; on?: string; kept?: string }>({});
  const own = mine.trace === trace ? mine : {}, kept = squats.find(squat => squat.id === own.kept);
  const on = own.on ?? filmed, fresh = found && !kept ? { ...found, on, id: '', ...(load ? { load } : {}) } : null;
  const all = byDay([...squats, ...(fresh ? [fresh] : [])]), newest = all[0];
  const [picked, setPicked] = useState<string>();
  const others = all.slice(1), then = others.find(squat => squat.id === picked) ?? (newest && pastOf(newest, others));
  if (!fresh && !squats.length && !problem) return null;

  function keepIt() {
    if (!fresh) return;
    const id = Array.from(crypto.getRandomValues(new Uint8Array(8)), byte => byte.toString(16).padStart(2, '0')).join('');
    if (keep({ ...fresh, id })) setMine({ trace, on, kept: id });
  }
  const label = (squat: KeptSquat) => [filmedText(squat.on, now), loadText(squat)].filter(Boolean).join(', ');
  const numbers = then && newest ? [squatNumbers(then), squatNumbers(newest)] as const : null;
  return <section className="lift-theme past" aria-labelledby="past-title">
    <h2 id="past-title">Beside your past self</h2>
    {then && newest && numbers ? <>
      <p className="past-said" role="status">{differenceText(then, newest, now)}</p>
      <SquatPair then={then} now={newest} figure={figure} labels={[label(then), label(newest)]} />
      <table><caption className="sr-only">The two squats in numbers</caption>
        <thead><tr><td /><th scope="col">{filmedText(then.on, now)}</th><th scope="col">{filmedText(newest.on, now)}</th></tr></thead>
        <tbody>{([['Depth', share(numbers[0].depth), share(numbers[1].depth)], ['Way down', time(numbers[0].down), time(numbers[1].down)], ['Way up', time(numbers[0].up), time(numbers[1].up)]] as const)
          .map(([name, before, after]) => <tr key={name}><th scope="row">{name}</th><td>{before}</td><td>{after}</td></tr>)}</tbody></table>
      {others.length > 1 && <label className="past-pick"><span>Compare with</span>
        <select value={then.id} onChange={event => setPicked(event.target.value)}>{others.map(squat => <option key={squat.id} value={squat.id}>{label(squat)}{squat.id ? '' : ' (this video)'}</option>)}</select></label>}
      <p className="lift-dim">Estimated from the videos. Film from the same spot each time for a fair comparison.</p>
      <details><summary>How this works</summary>
        <p className="lift-dim">The figures copy how deep your hips went, and when. Their back, arms and feet are not copied from you. 100% is a full deep squat. A difference in depth is only named when it is large, very roughly 9 cm, and deeper or slower is not a verdict on your form.</p></details>
    </> : newest && <p className="past-said">{fresh ? 'Keep this squat, and the next one you film plays beside it. An old video works too: open it and set the day it was filmed.' : `You kept one from ${filmedText(newest.on, now).replace('Today', 'today')}. Film a back squat, or open an old video of one, to see the two together.`}</p>}

    {fresh && problem !== 'unreadable' && <div className="past-keep">
      <label><span>Filmed on</span><input type="date" required max={today} value={on} onChange={event => { const next = event.target.value; if (next && next <= today) setMine({ trace, on: next }); }} /></label>
      <button type="button" className="lift-go" onClick={keepIt}>Keep this squat</button>
      <p className="lift-dim">It keeps how you moved, on this device only. Not the video.</p></div>}
    <p role="status" className="past-status">{kept && !problem ? 'Kept on this device.' : ''}</p>
    {problem && <p role="alert" className="past-problem">{PROBLEMS[problem]}</p>}
    {problem === 'unreadable' && <button type="button" className="lift-second" onClick={clear}>Delete them and start again</button>}
    {squats.length > 0 && <details><summary>Kept squats</summary>
      <ul role="list">{byDay(squats).map(squat => <li key={squat.id}><span>{label(squat)}</span>
        <button type="button" aria-label={`Delete the squat from ${label(squat)}`} onClick={() => remove(squat.id)}>Delete</button></li>)}</ul></details>}
  </section>;
}
