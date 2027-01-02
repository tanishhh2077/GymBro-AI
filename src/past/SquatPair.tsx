import { useEffect, useRef, useState } from 'react';
import type { PairView } from '@/body3d/pairView';
import type { Figure } from '@/body3d/figureFile';
import { depthAt, type KeptSquat } from '@/core/keptSquats';
import { PauseIcon, PlayIcon } from '@/components/icons';

type Moves = Pick<KeptSquat, 'seconds' | 'depth'>;
const canDraw = () => { try { return typeof WebGL2RenderingContext === 'function'; } catch { return false; } };

/** Two squats that reach the bottom together, each at the speed it was done. They stand still until someone presses play. */
export function SquatPair({ then, now, figure, labels }: { then: Moves; now: Moves; figure: Figure; labels: readonly [then: string, now: string] }) {
  const canvas = useRef<HTMLCanvasElement>(null), bones = useRef<HTMLCanvasElement>(null), view = useRef<PairView | null>(null);
  const from = Math.min(then.seconds[0], now.seconds[0]), to = Math.max(then.seconds.at(-1)!, now.seconds.at(-1)!);
  const [time, setTime] = useState(0), [playing, setPlaying] = useState(false), [status, setStatus] = useState<'loading' | 'ready' | 'none'>(() => canDraw() ? 'loading' : 'none');
  const shown = useRef({ then, now, from, to });
  useEffect(() => {
    shown.current = { then, now, from, to };
    view.current?.show(at => [depthAt(then, at), depthAt(now, at)], from, to);
  }, [then, now, from, to]);
  useEffect(() => {
    if (!canDraw()) return;
    const stop = new AbortController();
    // The open video can have a 3D body of its own, so this one waits until someone scrolls to it.
    const near = new IntersectionObserver(seen => { if (seen.some(entry => entry.isIntersecting)) { near.disconnect(); void open(); } }, { rootMargin: '200px' });
    async function open() {
      try {
        const { PairView } = await import('@/body3d/pairView');
        if (stop.signal.aborted || !canvas.current || !bones.current) return;
        const opened = await PairView.open(canvas.current, bones.current, figure, stop.signal, () => { setPlaying(false); setStatus('none'); });
        if (stop.signal.aborted) { opened.dispose(); return; }
        view.current = opened; opened.onTime = setTime;
        const pair = shown.current;
        opened.show(at => [depthAt(pair.then, at), depthAt(pair.now, at)], pair.from, pair.to);
        setStatus('ready');
      } catch (error) { if (!stop.signal.aborted) { console.warn('3D body', error); setStatus('none'); } }
    }
    near.observe(canvas.current!);
    return () => { near.disconnect(); stop.abort(); view.current?.dispose(); view.current = null; };
  }, [figure]);
  useEffect(() => { view.current?.play(playing); }, [playing]);
  useEffect(() => {
    const away = () => { if (document.hidden) setPlaying(false); };
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);
  // Without the figure the numbers below still tell the two apart.
  if (status === 'none') return null;
  const at = Math.min(to, Math.max(from, time));
  return <div className="past-pair" data-status={status}>
    <div className="past-stage" role="img" aria-label={`Two squats side by side: ${labels[0]} on the left, ${labels[1]} on the right`}>
      {/* A canvas whose drawing context is gone can't be used again, so another figure gets fresh ones. */}
      <canvas key={figure} ref={canvas} /><canvas key={`${figure}-bones`} ref={bones} />
    </div>
    <div className="past-labels" aria-hidden="true"><span>{labels[0]}</span><span>{labels[1]}</span></div>
    <div className="past-controls">
      <button type="button" aria-label={playing ? 'Pause both' : 'Play both'} disabled={status !== 'ready'}
        onClick={() => { if (!playing) { const start = at >= to || Math.abs(at) < .01 ? from : at; view.current?.seek(start); setTime(start); } setPlaying(!playing); }}>
        {playing ? <PauseIcon width={22} aria-hidden="true" /> : <PlayIcon width={22} aria-hidden="true" />}</button>
      <input type="range" className="scrubber" aria-label="Moment in the squat" min={from} max={to} step={.01} value={at} disabled={status !== 'ready'}
        aria-valuetext={Math.abs(at) < .05 ? 'The bottom' : `${Math.abs(at).toFixed(1)} seconds ${at < 0 ? 'before' : 'after'} the bottom`}
        onChange={event => { const next = Number(event.target.value); setPlaying(false); setTime(next); view.current?.seek(next); }} />
    </div>
  </div>;
}
