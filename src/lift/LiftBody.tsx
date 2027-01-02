import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import type { BodyView, Place } from '@/body3d/bodyView';
import type { Organ, Spot } from '@/body3d/stage';
import type { Figure } from '@/body3d/figureFile';
import type { BodyShape } from '@/body3d/reshape/reshaper';
import type { Growth, Measures } from '@/body3d/reshape/tapes';
import type { MuscleGroup } from '@/types/training';
import { WHOLE_BODY, type BodyScene } from './bodyScene';

const TAP = 8;

/** What the figure wears: a body, or with `growth` two that start from it. Without measurements they start from the sculpted figure. */
interface Worn { readonly measures: Measures | null; readonly growth?: readonly [Growth, Growth] }
type Spots = Readonly<Record<Spot, readonly [x: number, y: number]>>;

/** Keeps the figure standing in whichever slot is on screen, whatever changes first: the screen, the layout or the scene. */
class Room {
  private view: BodyView | null = null;
  private canvas: HTMLCanvasElement | null = null;
  /** The last one in is where the figure stands; when a sheet's slot goes, the figure returns to the one under it. */
  private slots: HTMLElement[] = [];
  private scene = WHOLE_BODY;
  /** Told after each picture where the pointers end, or null while the figure moves or faces away. */
  private onSpots: ((spots: Spots | null) => void) | null = null;
  private spots: Spots | null = null;
  /** A figure at rest draws no new picture, so a screen that arrives late is told where things stand. */
  follow(told: ((spots: Spots | null) => void) | null) { this.onSpots = told; told?.(this.spots); }
  private tell(spots: Spots | null) { this.spots = spots; this.onSpots?.(spots); }

  hold(view: BodyView | null, canvas: HTMLCanvasElement | null) {
    this.view = view; this.canvas = canvas;
    if (view) view.onDrawn = front => this.tell(front ? { chest: view.spot('chest'), legs: view.spot('legs'), heart: view.spot('heart'), brain: view.spot('brain') } : null);
    else this.tell(null);
    this.place();
    void this.fit();
  }
  private worn: Worn | null = null;
  private told: ((shape: BodyShape | null) => void) | null = null;
  private seconds: number | undefined;
  private fitting = false;
  /** Gives the figure someone's own shape, two figures one each, or the sculpted one back with null. `told` hears the first body once it is on its way, or null when it could not be made. */
  wear(worn: Worn | null, told: ((shape: BodyShape | null) => void) | null = null, seconds?: number) { this.worn = worn; this.told = told; this.seconds = seconds; void this.fit(); }
  /** Always works on the newest numbers and skips the ones in between. */
  private async fit() {
    if (this.fitting) return;
    this.fitting = true;
    // Lets the screen draw between two bodies.
    const breathe = () => new Promise(next => window.setTimeout(next));
    try {
      for (let done: Worn | null | undefined; this.view && done !== this.worn;) {
        const view: BodyView = this.view, worn: Worn | null = this.worn;
        const left: BodyShape | null = worn && await view.shapeFor(worn.measures, worn.growth?.[0]);
        await breathe();
        let right: BodyShape | null = null;
        if (worn?.growth && worn === this.worn && view === this.view) { right = await view.shapeFor(worn.measures, worn.growth[1]); await breathe(); }
        done = worn;
        if (view !== this.view) { done = undefined; continue; }
        // Half a pair, or one body where two are wanted, is never shown.
        if (worn !== this.worn && (worn?.growth || this.worn?.growth || !worn !== !this.worn)) continue;
        view.reshape(left, this.seconds, right);
        if (worn === this.worn) this.told?.(left);
      }
    } catch (error) { console.warn('Body shape', error); this.told?.(null); } finally { this.fitting = false; }
  }
  show(scene: BodyScene) { this.scene = scene; this.place(); }
  enter(slot: HTMLElement) { this.slots.push(slot); this.place(); }
  leave(slot: HTMLElement) { this.slots = this.slots.filter(other => other !== slot); }
  place() {
    const slot = this.slots.at(-1);
    if (!this.view || !slot || !this.canvas) return;
    const whole = this.canvas.getBoundingClientRect(), box = slot.getBoundingClientRect();
    const tight = box.width < 40 || box.height < 40;
    this.canvas.parentElement?.toggleAttribute('data-empty', tight);
    if (tight) return;
    // The room's own light would mean drawing every picture again, so the finished one is dimmed instead.
    const { light } = this.scene;
    this.canvas.style.filter = light === undefined ? '' : `brightness(${(.4 + .8 * light).toFixed(3)})`;
    const place: Place = { left: box.left - whole.left, top: box.top - whole.top, width: box.width, height: box.height };
    this.view.stand(this.scene.frame, this.scene.lights, place, this.scene.marks, this.scene.organs, this.scene.pair);
  }
  drag(dx: number, seconds: number) { this.view?.drag(dx, seconds); }
  release(spin: boolean) { this.view?.release(spin); }
  muscleAt(x: number, y: number): MuscleGroup | null {
    if (!this.view || !this.canvas) return null;
    const whole = this.canvas.getBoundingClientRect();
    return this.view.muscleAt(x - whole.left, y - whole.top) ?? null;
  }
  organAt(x: number, y: number): Organ | null {
    if (!this.view || !this.canvas) return null;
    const whole = this.canvas.getBoundingClientRect();
    return this.view.organAt(x - whole.left, y - whole.top);
  }
  markAt(x: number, y: number): string | null {
    if (!this.view || !this.canvas) return null;
    const whole = this.canvas.getBoundingClientRect();
    return this.view.markAt(x - whole.left, y - whole.top);
  }
}
const RoomContext = createContext<Room | null>(null);
const DrawnContext = createContext<boolean | null>(false);

function canDraw() {
  try { return typeof WebGL2RenderingContext === 'function'; } catch { return false; }
}

/**
 * One figure behind the opening, Home and the lifting screens, so it glides from view to view instead of loading again.
 * Screens leave room for it with BodySlot. Nothing here is needed to use the app, so a figure that cannot be drawn is
 * left out. While `on` is false only the children are shown and the figure's memory is given back.
 */
export function BodyRoom({ on, figure, wake = false, children }: {
  on: boolean; figure: Figure; /** Start asleep and wake up; the first figure only. */ wake?: boolean; children: ReactNode;
}) {
  const canvas = useRef<HTMLCanvasElement>(null), bones = useRef<HTMLCanvasElement>(null);
  const [room] = useState(() => new Room());
  const [drawn, setDrawn] = useState<boolean | null>(() => canDraw() ? null : false);
  const wakes = useRef(wake);
  useEffect(() => { if (!wake) wakes.current = false; }, [wake]);
  useEffect(() => {
    if (!on || !canDraw()) return;
    const stop = new AbortController(), still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let opened: BodyView | null = null;
    void (async () => {
      try {
        const { BodyView } = await import('@/body3d/bodyView');
        if (stop.signal.aborted || !canvas.current || !bones.current) return;
        const view = await BodyView.open(canvas.current, bones.current, figure, { still, wake: wakes.current, signal: stop.signal,
          onLost: () => { canvas.current?.removeAttribute('data-ready'); setDrawn(false); } });
        if (stop.signal.aborted) { view.dispose(); return; }
        opened = view; wakes.current = false;
        room.hold(view, canvas.current);
        canvas.current.dataset.ready = 'true';
        setDrawn(true);
      } catch (error) { if (!stop.signal.aborted) { console.warn('3D body', error); setDrawn(false); } }
    })();
    return () => { stop.abort(); opened?.dispose(); room.hold(null, null); };
  }, [on, figure, room]);
  return <RoomContext.Provider value={room}><DrawnContext.Provider value={drawn}>
    {on && <div className="lift-room" aria-hidden="true"><canvas key={figure} ref={canvas} /><canvas key={`${figure}-bones`} ref={bones} /></div>}
    {children}
  </DrawnContext.Provider></RoomContext.Provider>;
}

/** Whether the figure is on screen: null while it loads, false when it cannot be drawn. */
// eslint-disable-next-line react-refresh/only-export-components
export function useBodyDrawn() { return useContext(DrawnContext); }
/** Sets the scene for a whole screen whose slots bring none of their own. */
// eslint-disable-next-line react-refresh/only-export-components
export function useBodyScene(scene: BodyScene) {
  const room = useContext(RoomContext);
  useLayoutEffect(() => room?.show(scene));
}
/** Shows the figure in this shape while the screen is open. `measures` and `told` must stay the same between renders until they change. */
// eslint-disable-next-line react-refresh/only-export-components
export function useBodyShape(measures: Measures | null, told: (shape: BodyShape | null) => void, seconds?: number) {
  const room = useContext(RoomContext);
  useEffect(() => { room?.wear(measures && { measures }, told, seconds); }, [room, measures, told, seconds]);
  useEffect(() => () => room?.wear(null), [room]);
}
/** Gives two figures a shape each while the screen is open: this body, or the standard one, with a different growth. Null keeps both as sculpted. All of it must stay the same between renders until it changes. */
// eslint-disable-next-line react-refresh/only-export-components
export function useBodyPair(measures: Measures | null, growth: readonly [Growth, Growth] | null) {
  const room = useContext(RoomContext);
  useEffect(() => { room?.wear(growth && { measures, growth }, null, 1.2); }, [room, measures, growth]);
  useEffect(() => () => room?.wear(null), [room]);
}
/** Follows where the pointers to the figure end. The callback must stay the same between renders. */
// eslint-disable-next-line react-refresh/only-export-components
export function useBodySpots(follow: (spots: Spots | null) => void) {
  const room = useContext(RoomContext);
  useLayoutEffect(() => {
    if (!room) return;
    room.follow(follow);
    return () => room.follow(null);
  }, [room, follow]);
}

/** The part of a screen where the figure stands. Drag turns it; with `onTap`, a tap names the muscle under the finger, with `onHover` a mouse does without a click, with `onOrgan` the showing heart or brain, and with `onMark` the ringed joint. */
export function BodySlot({ className = '', scene, onTap, onHover, onOrgan, onMark }: { className?: string; scene?: BodyScene; onTap?: (group: MuscleGroup) => void; onHover?: (over: { group: MuscleGroup; x: number; y: number } | null) => void; onOrgan?: (organ: Organ) => void; onMark?: (key: string) => void }) {
  const room = useContext(RoomContext), slot = useRef<HTMLDivElement>(null);
  const finger = useRef<{ id: number; x: number; from: [number, number]; at: number; dragging: boolean } | null>(null);
  const looking = useRef(0);
  useEffect(() => () => cancelAnimationFrame(looking.current), []);
  useLayoutEffect(() => { if (scene) room?.show(scene); });
  useLayoutEffect(() => {
    const element = slot.current;
    if (!room || !element) return;
    room.enter(element);
    const place = () => room.place();
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    watch?.observe(element);
    // The slot also moves when text above it wraps or the screen scrolls.
    const scroller = element.closest('.lift-screen');
    scroller?.addEventListener('scroll', place, { passive: true });
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      watch?.disconnect(); scroller?.removeEventListener('scroll', place); window.removeEventListener('scroll', place); window.removeEventListener('resize', place);
      room.leave(element);
    };
  }, [room]);
  function down(event: PointerEvent<HTMLDivElement>) {
    if (finger.current || !event.isPrimary || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    finger.current = { id: event.pointerId, x: event.clientX, from: [event.clientX, event.clientY], at: event.timeStamp, dragging: false };
  }
  // Finding the muscle looks through the whole skin, so it is done once a picture at most.
  function look(clientX: number, clientY: number) {
    cancelAnimationFrame(looking.current);
    looking.current = requestAnimationFrame(() => {
      const group = room?.muscleAt(clientX, clientY), box = slot.current?.getBoundingClientRect();
      onHover?.(group && box ? { group, x: clientX - box.left, y: clientY - box.top } : null);
    });
  }
  function leave() { cancelAnimationFrame(looking.current); onHover?.(null); }
  function move(event: PointerEvent<HTMLDivElement>) {
    const f = finger.current;
    if (!f && onHover && event.pointerType === 'mouse') look(event.clientX, event.clientY);
    if (!f || f.id !== event.pointerId || (!f.dragging && Math.abs(event.clientX - f.from[0]) < TAP)) return;
    if (!f.dragging && onHover) leave();
    f.dragging = true;
    room?.drag(event.clientX - f.x, (event.timeStamp - f.at) / 1000);
    f.x = event.clientX; f.at = event.timeStamp;
  }
  function up(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const f = finger.current;
    if (!f || f.id !== event.pointerId) return;
    finger.current = null;
    // Holding still before letting go means stop here, not spin.
    if (f.dragging) { room?.release(!cancelled && event.timeStamp - f.at < 80); return; }
    if (cancelled || Math.hypot(event.clientX - f.from[0], event.clientY - f.from[1]) >= TAP) return;
    const mark = onMark && room?.markAt(event.clientX, event.clientY), organ = !mark && onOrgan && room?.organAt(event.clientX, event.clientY);
    const group = onTap && !mark && !organ && room?.muscleAt(event.clientX, event.clientY);
    if (mark) onMark(mark);
    if (organ) onOrgan(organ);
    if (group) onTap(group);
  }
  // It only turns a decoration, and every muscle has a button too, so it stays out of the tab order and screen readers.
  return <div ref={slot} className={`lift-slot ${className}`} aria-hidden="true" onPointerDown={down} onPointerMove={move} onPointerLeave={onHover && leave}
    onPointerUp={up} onPointerCancel={event => up(event, true)} />;
}
