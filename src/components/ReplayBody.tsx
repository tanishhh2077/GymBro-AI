import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { BodyView } from '@/body3d/bodyView';
import type { Figure } from '@/body3d/figureFile';
import { depthAtTime, type SquatTrace } from '@/core/formCheck';
import { liftDepthAt, type LiftTrace } from '@/core/liftFindings';

/** What the figure replays: the lift, and how deep it is moment by moment. */
export type Replay = { lift: 'squat'; trace: SquatTrace } | { lift: 'bench' | 'deadlift'; trace: LiftTrace };
const depthOf = (replay: Replay, time: number) => replay.lift === 'squat' ? depthAtTime(replay.trace, time) : liftDepthAt(replay.trace, time);
const PICTURE = { squat: 'squatting', bench: 'bench pressing', deadlift: 'deadlifting' };
interface ReplayBodyProps { replay: Replay; figure: Figure; playing: boolean; time: number; getTime: () => number }

/** The 3D figure lifting in step with the video. It is left out where it cannot be drawn; the video still plays. */
export function ReplayBody({ replay, figure, playing, time, getTime }: ReplayBodyProps) {
  const canvas = useRef<HTMLCanvasElement>(null), bones = useRef<HTMLCanvasElement>(null), view = useRef<BodyView | null>(null);
  const finger = useRef<{ id: number; x: number; at: number } | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'gone'>(() => typeof WebGL2RenderingContext === 'function' ? 'loading' : 'gone');
  const gone = status === 'gone', { lift } = replay;
  useEffect(() => {
    if (gone) return;
    const stop = new AbortController(), still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    void (async () => {
      try {
        const { BodyView } = await import('@/body3d/bodyView');
        if (stop.signal.aborted || !canvas.current || !bones.current) return;
        const opened = await BodyView.open(canvas.current, bones.current, figure, { still, wake: false, signal: stop.signal, onLost: () => setStatus('gone') });
        if (stop.signal.aborted) { opened.dispose(); return; }
        view.current = opened;
        if (lift !== 'squat') await opened.bring(lift);
        if (stop.signal.aborted) return;
        opened.show(lift, null);
        setStatus('ready');
      } catch (error) { if (!stop.signal.aborted) { console.warn('3D body', error); setStatus('gone'); } }
    })();
    return () => { stop.abort(); view.current?.dispose(); view.current = null; };
  }, [figure, gone, lift]);
  // While playing the figure asks for the time itself; `time` only moves it after a pause or a jump.
  useEffect(() => { if (status === 'ready') view.current?.follow(() => depthOf(replay, getTime()), playing); }, [status, replay, getTime, playing, time]);

  function move(event: PointerEvent<HTMLDivElement>) {
    const f = finger.current;
    if (f?.id !== event.pointerId) return;
    view.current?.drag(event.clientX - f.x, (event.timeStamp - f.at) / 1000);
    f.x = event.clientX; f.at = event.timeStamp;
  }
  function up(event: PointerEvent<HTMLDivElement>) {
    if (finger.current?.id !== event.pointerId) return;
    view.current?.release(event.type === 'pointerup' && event.timeStamp - finger.current.at < 80);
    finger.current = null;
  }
  if (gone) return <p className="px-4 pb-4 text-sm text-slate-400">This device can&rsquo;t draw the 3D body, so only the video plays.</p>;
  return <div className="body-stage replay-body" role="img" aria-label={`A 3D figure ${PICTURE[lift]} in step with your video`} aria-busy={status === 'loading'}
    onPointerDown={event => { if (finger.current || !event.isPrimary || event.button !== 0) return; event.currentTarget.setPointerCapture(event.pointerId); finger.current = { id: event.pointerId, x: event.clientX, at: event.timeStamp }; }}
    onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <canvas key={`${figure}-${lift}`} ref={canvas} aria-hidden="true" data-ready={status === 'ready'} />
    <canvas key={`${figure}-${lift}-bones`} ref={bones} aria-hidden="true" />
  </div>;
}
