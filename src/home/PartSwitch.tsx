import { GROUP_NAMES, GROUPS } from '@/core/liftPlan';
import { ORGAN_NAMES, type Organ, type Part } from './parts';

/** The way from one part of the body to another, so the figure is not the only one. */
export function PartSwitch({ part, organs, onPart }: { part: Part; /** Those with something to show. */ organs: readonly Organ[]; onPart: (part: Part) => void }) {
  return <div className="lift-chips home-switch" role="group" aria-label={organs.length ? 'Part of the body' : 'Muscle'}>
    {GROUPS.map(item => <button key={item} type="button" aria-pressed={item === part} onClick={() => onPart(item)}>{GROUP_NAMES[item]}</button>)}
    {organs.map(item => <button key={item} type="button" aria-pressed={item === part} onClick={() => onPart(item)}>{ORGAN_NAMES[item]}</button>)}
  </div>;
}
