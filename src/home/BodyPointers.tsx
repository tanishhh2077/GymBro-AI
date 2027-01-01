import { useCallback, useRef } from 'react';
import { GROUP_NAMES, GROUPS } from '@/core/liftPlan';
import { useBodyDrawn, useBodySpots } from '@/lift/LiftBody';
import type { MuscleGroup } from '@/types/training';

const POINTED = ['chest', 'legs'] as const;

/**
 * Two quiet names tied to the body, which show that its muscles can be tapped. They follow the figure without React
 * drawing Home again for every picture. With no figure on screen, every muscle is a plain button instead.
 */
export function BodyPointers({ hidden, onOpen }: { hidden: boolean; onOpen: (group: MuscleGroup) => void }) {
  const drawn = useBodyDrawn(), root = useRef<HTMLDivElement>(null);
  useBodySpots(useCallback(spots => {
    const box = root.current;
    if (!box) return;
    box.toggleAttribute('data-shown', !!spots);
    if (!spots) return;
    for (const name of POINTED) {
      const [x, y] = spots[name], button = box.querySelector<HTMLElement>(`[data-muscle="${name}"]`), line = box.querySelector<HTMLElement>(`[data-line="${name}"]`);
      if (!button || !line) continue;
      button.style.top = `${y}px`;
      line.style.top = `${y}px`; line.style.left = `${x}px`; line.style.width = `${Math.max(0, button.offsetLeft - x)}px`;
    }
  }, []));
  if (drawn === false) return <div className="lift-chips home-muscles" role="group" aria-label="Progress by muscle">
    {GROUPS.map(group => <button key={group} type="button" onClick={() => onOpen(group)}>{GROUP_NAMES[group]}</button>)}</div>;
  return <div ref={root} className="home-pointers" hidden={hidden}>{POINTED.map(name => <div key={name}>
    <i data-line={name} aria-hidden="true" /><button type="button" data-muscle={name} onClick={() => onOpen(name)}>{GROUP_NAMES[name]}</button></div>)}</div>;
}
