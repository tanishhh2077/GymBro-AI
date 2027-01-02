import { ChevronDownIcon } from '@radix-ui/react-icons';
import { SLEEP_NEED } from '@/core/sleepEnergy';
import { Stepper } from '@/lift/LiftSheet';
import { EnergyChart } from './EnergyChart';
import { aboutText, lengthText, PHASE_NAMES, rangeText, shortSleepText } from './healthText';
import type { SleepDay } from './useSleepDay';

/** The workout that is next, as the sleep sheet can open it. Absent once today's is done or under way. */
export interface SleepWorkout { readonly name: string; readonly disabled: boolean; readonly onOpen: () => void; /** Absent when no set can come off. */ readonly onLighter?: () => void }

/** Sleep debt, the day's energy and what they mean for the next workout. */
export function SleepToday({ sleep, workout, onPick, onNeed }: { sleep: SleepDay; workout?: SleepWorkout; onPick: (at: number | null) => void; onNeed: (need: number) => void }) {
  const { now, need, debt, day, best, short } = sleep, owed = debt && Math.round(debt.owed / 300_000) * 300_000;
  const easier = short && workout?.onLighter;
  return <>
    {debt && <p className="home-single health-slept"><b>{owed ? lengthText(owed) : 'None'}</b> <span className="lift-dim">{owed ? 'of sleep debt' : 'No sleep debt'}, from {debt.nights} of the last 14 nights</span></p>}
    {sleep.leftOut !== undefined && <p className="lift-dim health-means">Only {lengthText(sleep.leftOut)} of sleep is recorded for today, so last night is left out.</p>}
    {day ? <EnergyChart day={day} now={now} onPick={onPick} /> : <p className="lift-dim health-means">You have slept at very different hours lately, so there is no daily pattern to show yet.</p>}
    <dl className="home-facts">
      {workout && best && <div><dt>Good time to lift<small>{PHASE_NAMES[best.phase]}</small></dt><dd className="health-when">{rangeText(Math.max(best.start, now), best.end)}</dd></div>}
      {day && now < day.bed && <div><dt>Be asleep by<small>{lengthText(need)} before {aboutText(day.wake)}</small></dt><dd>{aboutText(day.bed)}</dd></div>}
    </dl>
    {workout && <div className="health-next">
      {easier && <p className="lift-dim">{shortSleepText(sleep)}</p>}
      <div className="lift-pair-buttons">
        <button type="button" className="lift-go" disabled={workout.disabled} onClick={easier || workout.onOpen}>{easier ? 'Lighter' : 'Open'} {workout.name}</button>
        {easier && <button type="button" className="lift-second" disabled={workout.disabled} onClick={workout.onOpen}>As planned</button>}
      </div>
    </div>}
    <Stepper label="Sleep you need" what="sleep" text={lengthText(need, true)} atLeast={need <= SLEEP_NEED.least} atMost={need >= SLEEP_NEED.most} onStep={by => onNeed(Math.max(SLEEP_NEED.least, Math.min(SLEEP_NEED.most, need + by * SLEEP_NEED.step)))} />
    <details className="health-reads health-how"><summary>How this is worked out<ChevronDownIcon aria-hidden="true" width="20" height="20" /></summary>
      <p><b>Sleep debt</b>What you missed against the sleep you need. Recent nights count most. Longer nights and naps bring it down. Most adults need 7 to 9 hours and teenagers 8 to 10. From 65 on, 7 to 8 is usual.</p>
      <p><b>Energy</b>An estimate of how alert you are likely to be, from when and how long you slept. It follows a published fatigue model of an average person, so your own day can differ. Don’t use it to decide whether you are awake enough to drive or work safely.</p>
      <p><b>Good time to lift</b>Some people are a little stronger later in the day, though studies don’t agree. After a short night, strength dropped less in the morning. Both differences are small, so pick a time you can keep.</p>
      <p><b>Not a medical test</b>This can’t find a sleep problem. If you are often tired or sleep badly, talk to a doctor.</p>
    </details>
  </>;
}
