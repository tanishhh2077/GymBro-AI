import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { CheckIcon, PlusIcon } from '@radix-ui/react-icons';

export interface ListRow { readonly id: string; readonly name: string; readonly plan: string; readonly weight: string; readonly done: boolean; readonly superset?: string }

/** The workout's exercises in order. A row is dragged by its handle, or moved with the arrow keys; a superset moves whole. */
export function ExerciseList({ rows, disabled, onOpen, onOrder, onAdd }: {
  rows: readonly ListRow[]; disabled: boolean; onOpen: (id: string) => void; onOrder: (ids: string[]) => void; onAdd: () => void;
}) {
  const list = useRef<HTMLUListElement>(null), refocus = useRef<string | null>(null), stop = useRef<(() => void) | null>(null);
  const blocks: ListRow[][] = [];
  for (const row of rows) {
    const last = blocks.at(-1);
    if (row.superset !== undefined && last?.[0].superset === row.superset) last.push(row); else blocks.push([row]);
  }
  useLayoutEffect(() => {
    // Moving a row re-inserts it, which drops keyboard focus from its handle.
    if (!refocus.current) return;
    list.current?.querySelector<HTMLElement>(`[data-grip="${refocus.current}"]`)?.focus();
    if (!disabled) refocus.current = null;
  });
  useLayoutEffect(() => () => stop.current?.(), []);
  function place(from: number, to: number) {
    if (from === to || to < 0 || to >= blocks.length) return;
    const next = [...blocks]; next.splice(to, 0, ...next.splice(from, 1));
    onOrder(next.flat().map(row => row.id));
  }
  function key(event: KeyboardEvent, at: number) {
    const by = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (!by || disabled) return;
    event.preventDefault(); refocus.current = blocks[at][0].id; place(at, at + by);
  }
  function grab(event: PointerEvent<HTMLButtonElement>, from: number) {
    const ul = list.current;
    if (disabled || !ul || !event.isPrimary || event.button !== 0 || stop.current) return;
    const handle = event.currentTarget, id = event.pointerId, items = [...ul.querySelectorAll<HTMLElement>('[data-block]')];
    const tops = items.map(item => item.offsetTop), heights = items.map(item => item.offsetHeight), held = items[from];
    const start = event.clientY, scrolled = ul.scrollTop, end = tops.at(-1)! + heights.at(-1)!;
    let y = start, to = from, frame = 0;
    handle.setPointerCapture(id); ul.classList.add('is-dragging'); held.classList.add('is-held');
    const draw = () => {
      const moved = Math.max(tops[0] - tops[from], Math.min(end - heights[from] - tops[from], y - start + ul.scrollTop - scrolled));
      // A neighbour makes room once the edge moving towards it passes its middle, about half a row of travel.
      const top = tops[from] + moved, bottom = top + heights[from];
      to = from;
      for (let i = 0; i < items.length; i++) {
        const centre = tops[i] + heights[i] / 2;
        if (i < from && top < centre) to = Math.min(to, i);
        if (i > from && bottom > centre) to = i;
      }
      items.forEach((item, i) => {
        const shift = i === from ? moved : i > from && i <= to ? -heights[from] : i < from && i >= to ? heights[from] : 0;
        item.style.transform = shift ? `translateY(${shift}px)` : '';
      });
    };
    // Near an edge of a long list, it scrolls under the finger.
    const edge = () => {
      const box = ul.getBoundingClientRect(), by = y < box.top + 24 ? -5 : y > box.bottom - 24 ? 5 : 0;
      if (by) { ul.scrollTop += by; draw(); }
      frame = requestAnimationFrame(edge);
    };
    const move = (e: globalThis.PointerEvent) => { if (e.pointerId === id) { y = e.clientY; draw(); } };
    const finish = () => {
      cancelAnimationFrame(frame); stop.current = null;
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', drop); handle.removeEventListener('pointercancel', finish);
      ul.classList.remove('is-dragging'); held.classList.remove('is-held');
      items.forEach(item => { item.style.transform = ''; });
    };
    const drop = () => { finish(); place(from, to); };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', drop); handle.addEventListener('pointercancel', finish);
    stop.current = finish; edge();
  }
  return <ul ref={list} role="list" className="lift-list" aria-label="Exercises">
    {blocks.map((block, at) => <li key={block[0].id} data-block className="lift-block">
      <div className="lift-block-rows">{block.map(row => <button key={row.id} type="button" className={`lift-exercise${row.done ? ' is-done' : ''}`} disabled={disabled} onClick={() => onOpen(row.id)}>
        <span className="lift-exercise-name">{row.name}</span>
        <span className="lift-dim">{row.done ? <CheckIcon role="img" aria-label="Done" width="22" height="22" /> : row.plan}</span>
        <b>{row.weight}</b>
      </button>)}</div>
      {block.length > 1 && <span className="lift-pair">Superset</span>}
      {blocks.length > 1 && <button type="button" className="lift-grip" data-grip={block[0].id} aria-label={`Move ${block.map(row => row.name).join(' and ')}`} aria-description="Use the up and down arrow keys"
        onPointerDown={event => grab(event, at)} onKeyDown={event => key(event, at)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14" /></svg></button>}
    </li>)}
    <li><button type="button" className="lift-add" disabled={disabled} onClick={onAdd}><PlusIcon aria-hidden="true" width="20" height="20" />Add exercise</button></li>
  </ul>;
}
