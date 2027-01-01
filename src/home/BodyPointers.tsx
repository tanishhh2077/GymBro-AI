import { useCallback, useRef } from 'react';
import { GROUP_NAMES, GROUPS } from '@/core/liftPlan';
import { useBodyDrawn, useBodySpots } from '@/lift/LiftBody';
import type { MuscleGroup } from '@/types/training';
import { ORGAN_NAMES, type Organ, type Part } from './parts';

/** One organ and its latest number, such as "7 h 12" beside the head. */
export interface OrganPointer { readonly organ: Organ; readonly value?: string }
const POINTED = ['chest', 'legs'] as const;
/** What a name with its number needs to itself, in rem. */
const ROOM = 3.25;

/**
 * Quiet names tied to the body, which show that its parts can be tapped: muscles on the right, the heart and sleep on
 * the left. They follow the figure without React drawing Home again for every picture. With no figure on screen, every
 * part is a plain button instead.
 */
export function BodyPointers({ hidden, organs, onOpen, onOrgan }: { hidden: boolean; organs: readonly OrganPointer[]; onOpen: (group: MuscleGroup) => void; onOrgan: (organ: Organ) => void }) {
  const drawn = useBodyDrawn(), root = useRef<HTMLDivElement>(null);
  const names = [...POINTED, ...organs.map(item => item.organ)].join();
  useBodySpots(useCallback(spots => {
    const box = root.current;
    if (!box) return;
    box.toggleAttribute('data-shown', !!spots);
    if (!spots) return;
    // On a small screen the head and the chest are too close for two numbers, so only the names stay, a finger apart.
    const gap = spots.heart[1] - spots.brain[1], tight = gap < ROOM * parseFloat(getComputedStyle(document.documentElement).fontSize);
    box.toggleAttribute('data-tight', tight);
    for (const name of names.split(',') as (typeof POINTED[number] | Organ)[]) {
      const [x, y] = spots[name], button = box.querySelector<HTMLElement>(`[data-part="${name}"]`), line = box.querySelector<HTMLElement>(`[data-line="${name}"]`);
      if (!button || !line) continue;
      line.style.top = `${y}px`; button.style.top = `${name === 'heart' && tight && names.includes('brain') ? Math.max(y, spots.brain[1] + 44) : y}px`;
      const left = button.hasAttribute('data-left'), edge = left ? button.offsetLeft + button.offsetWidth + 8 : button.offsetLeft;
      line.style.left = `${left ? edge : x}px`; line.style.width = `${Math.max(0, left ? x - edge : edge - x)}px`;
    }
  }, [names]));
  if (drawn === false) return <div className="lift-chips home-muscles" role="group" aria-label={organs.length ? 'Progress by part of the body' : 'Progress by muscle'}>
    {GROUPS.map(group => <button key={group} type="button" onClick={() => onOpen(group)}>{GROUP_NAMES[group]}</button>)}
    {organs.map(({ organ }) => <button key={organ} type="button" onClick={() => onOrgan(organ)}>{ORGAN_NAMES[organ]}</button>)}</div>;
  const line = (part: Part) => <i data-line={part} aria-hidden="true" />;
  return <div ref={root} className="home-pointers" hidden={hidden}>
    {organs.map(({ organ, value }) => <div key={organ} data-left>{line(organ)}<button type="button" data-part={organ} data-left onClick={() => onOrgan(organ)}>
      {ORGAN_NAMES[organ]}{value && <> <b>{value}</b></>}</button></div>)}
    {POINTED.map(name => <div key={name}>{line(name)}<button type="button" data-part={name} onClick={() => onOpen(name)}>{GROUP_NAMES[name]}</button></div>)}</div>;
}
