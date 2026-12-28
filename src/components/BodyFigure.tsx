import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { BodyMode, BodyView } from '@/body3d/bodyView';
import type { Figure } from '@/body3d/figureFile';
import type { MuscleGroup } from '@/body3d/stage';
import { LiveStatus } from './LiveStatus';

const FIGURES: Array<[Figure, string]> = [['male', 'Man'], ['female', 'Woman']];
const MODES: Array<[BodyMode, string]> = [['standing', 'Standing'], ['squat', 'Squat']];
const GROUPS: Array<[MuscleGroup, string]> = [['chest', 'Chest'], ['back', 'Back'], ['shoulders', 'Shoulders'], ['arms', 'Arms'], ['core', 'Core'], ['legs', 'Legs']];
const TAP_DISTANCE = 8;

type Status = 'loading' | 'ready' | 'unsupported' | 'failed' | 'lost';
const PROBLEMS: Record<Exclude<Status, 'loading' | 'ready'>, string> = {
  unsupported: 'This device can’t draw the 3D body. The rest of the app works as usual.',
  failed: 'The 3D body didn’t load.',
  lost: 'Your device closed the 3D body to free up memory.',
};

function canDraw() {
  try { return typeof WebGL2RenderingContext === 'function'; } catch { return false; }
}

/** The sculpted figure on its own screen: turn it, light a muscle group, or watch the squat. */
export function BodyFigure({ onHome }: { onHome: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null), canvas = useRef<HTMLCanvasElement>(null), bones = useRef<HTMLCanvasElement>(null);
  const view = useRef<BodyView | null>(null), finger = useRef<{ id: number; x: number; y: number; from: [number, number]; at: number; dragging: boolean } | null>(null);
  const woken = useRef(false);
  const [figure, setFigure] = useState<Figure>('male');
  const [mode, setMode] = useState<BodyMode>('standing');
  const [muscle, setMuscle] = useState<MuscleGroup | null>(null);
  const [status, setStatus] = useState<Status>(() => canDraw() ? 'loading' : 'unsupported');
  // A canvas whose drawing context is gone can't be used again, so every opening gets fresh ones.
  const [opening, setOpening] = useState(0);
  const shown = useRef({ mode, muscle });

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
    if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
  }, []);
  useEffect(() => {
    if (!canDraw()) return;
    const stop = new AbortController(), still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    // The drawing code loads with the figure, so the button to retry covers both.
    void (async () => {
      try {
        const { BodyView } = await import('@/body3d/bodyView');
        if (stop.signal.aborted || !canvas.current || !bones.current) return;
        const opened = await BodyView.open(canvas.current, bones.current, figure, { still, wake: !woken.current, signal: stop.signal, onLost: () => setStatus('lost') });
        if (stop.signal.aborted) { opened.dispose(); return; }
        woken.current = true; view.current = opened;
        opened.show(shown.current.mode, shown.current.muscle);
        setStatus('ready');
      } catch (error) {
        if (stop.signal.aborted) return;
        console.warn('3D body', error);
        // Refused before it ever worked, trying again won't help. After it has worked, it may only be short of memory.
        setStatus(!woken.current && error instanceof Error && error.name === 'CannotDraw' ? 'unsupported' : 'failed');
      }
    })();
    return () => { stop.abort(); view.current?.dispose(); view.current = null; };
  }, [figure, opening]);
  useEffect(() => { shown.current = { mode, muscle }; view.current?.show(mode, muscle); }, [mode, muscle]);

  function open(next: Figure) { setStatus('loading'); setFigure(next); setOpening(n => n + 1); }
  function light(group: MuscleGroup | null) { setMode('standing'); setMuscle(current => current === group ? null : group); }

  function down(event: PointerEvent<HTMLDivElement>) {
    if (finger.current || !event.isPrimary || event.button !== 0) return;
    // Letting go outside the figure must still end the press.
    event.currentTarget.setPointerCapture(event.pointerId);
    finger.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: [event.clientX, event.clientY], at: event.timeStamp, dragging: false };
  }
  function move(event: PointerEvent<HTMLDivElement>) {
    const f = finger.current;
    if (!f || f.id !== event.pointerId) return;
    if (!f.dragging && Math.abs(event.clientX - f.from[0]) < TAP_DISTANCE) return;
    f.dragging = true;
    view.current?.drag(event.clientX - f.x, (event.timeStamp - f.at) / 1000);
    f.x = event.clientX; f.y = event.clientY; f.at = event.timeStamp;
  }
  function up(event: PointerEvent<HTMLDivElement>, cancelled = false) {
    const f = finger.current;
    if (!f || f.id !== event.pointerId) return;
    finger.current = null;
    // Holding still before letting go means stop here, not spin.
    if (f.dragging) { view.current?.release(!cancelled && event.timeStamp - f.at < 80); return; }
    if (cancelled || Math.hypot(event.clientX - f.from[0], event.clientY - f.from[1]) >= TAP_DISTANCE) return;
    const box = event.currentTarget.getBoundingClientRect(), hit = view.current?.muscleAt(event.clientX - box.left, event.clientY - box.top);
    if (hit) light(hit);
  }
  function key(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowLeft' ? -.35 : event.key === 'ArrowRight' ? .35 : 0;
    if (!step) return;
    event.preventDefault(); view.current?.turnBy(step);
  }

  const who = figure === 'male' ? 'man' : 'woman', lit = GROUPS.find(([group]) => group === muscle)?.[1].toLowerCase();
  const picture = mode === 'squat' ? `A sculpted ${who} doing back squats, with the front of the thighs and the glutes lit red`
    : `A sculpted ${who} standing${lit ? `, with the ${lit} lit red` : ''}`;
  const problem = status === 'loading' || status === 'ready' ? undefined : PROBLEMS[status];
  return <section aria-label="3D body" className="mx-auto w-full max-w-xl space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 ref={heading} tabIndex={-1} className="font-display text-2xl font-bold text-white outline-none">3D body</h1>
      <button type="button" className="btn-ghost" onClick={onHome}>Back to Workout</button>
    </div>
    {status !== 'unsupported' && <div className="body-stage" role="group" aria-label={`${picture}. Arrow keys turn the figure.`} tabIndex={0} aria-busy={status === 'loading'}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={event => up(event, true)} onKeyDown={key}>
      <canvas key={`figure-${opening}`} ref={canvas} aria-hidden="true" data-ready={status === 'ready'} />
      <canvas key={`bones-${opening}`} ref={bones} aria-hidden="true" />
    </div>}
    <LiveStatus message={problem ?? (status === 'loading' ? 'Loading the 3D body…' : mode === 'squat' ? 'Lit: front of the thighs and glutes. Drag to turn.' : 'Drag to turn. Tap a muscle to light it.')} className={`text-sm ${problem ? 'text-warn' : 'text-slate-400'}`} />
    {(status === 'failed' || status === 'lost') && <button type="button" className="btn-ghost" onClick={() => open(figure)}>Show the 3D body again</button>}
    {status !== 'unsupported' && <>
      <div className="flex flex-wrap gap-3">
        <Choice label="Figure" options={FIGURES} value={figure} onChange={next => { if (next !== figure) open(next); }} />
        <Choice label="Movement" options={MODES} value={mode} onChange={next => { setMode(next); setMuscle(null); }} />
      </div>
      <div role="group" aria-label="Muscles" className="grid grid-cols-3 gap-2">
        {GROUPS.map(([group, label]) => <button key={group} type="button" className="body-choice" aria-pressed={muscle === group} onClick={() => light(group)}>{label}</button>)}
      </div>
    </>}
    <p className="text-xs leading-relaxed text-slate-400">The figure is an illustration, not a picture of you. Credits are in Help.</p>
  </section>;
}

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: Array<[T, string]>; value: T; onChange: (next: T) => void }) {
  return <div role="group" aria-label={label} className="grid min-w-40 flex-1 grid-cols-2 gap-2">
    {options.map(([option, text]) => <button key={option} type="button" className="body-choice" aria-pressed={value === option} onClick={() => onChange(option)}>{text}</button>)}
  </div>;
}
