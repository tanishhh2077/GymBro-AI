import { useMemo } from 'react';
import type { PoseResult } from '@/types';
import type { ElbowUnavailableReason } from '@/core/elbowAngles';
import { adjacentJointSample, jointSegments, measureJointAngles, nearestJointSample, type JointName } from '@/core/jointAngles';

interface JointTimelineProps { pose: PoseResult; joint: JointName; time: number; onSeek: (time: number) => void }
const REASONS: Record<ElbowUnavailableReason, string> = {
  'no-pose': 'No pose in this observation.',
  'missing-joint': 'Required joint not recorded.',
  'invalid-coordinate': 'Required joint coordinates are invalid.',
  'outside-image': 'Required joint is outside the image.',
  'unknown-visibility': 'Joint visibility unavailable.',
  'low-visibility': 'Required joints are obscured.',
  'degenerate-geometry': 'Joint positions overlap.',
};
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

export function JointTimeline({ pose, joint, time, onSeek }: JointTimelineProps) {
  const series = useMemo(() => { try { return measureJointAngles(pose); } catch { return null; } }, [pose]);
  const plot = useMemo(() => {
    if (!series) return null;
    const segments = jointSegments(series, joint);
    const points = segments.flat();
    // Strict comparisons retain the earliest timestamp when extrema tie.
    const lowest = points.reduce<typeof points[number] | null>((a, p) => !a || p.degrees < a.degrees ? p : a, null);
    const highest = points.reduce<typeof points[number] | null>((a, p) => !a || p.degrees > a.degrees ? p : a, null);
    return { lowest, highest, count: points.length, traces: segments.map(segment => ({
      singleton: segment.length === 1,
      points: segment.map(p => `${p.time / series.duration * 580},${104 - p.degrees / 180 * 104}`).join(' '),
      x: segment[0].time / series.duration * 580, y: 104 - segment[0].degrees / 180 * 104,
    })) };
  }, [series, joint]);
  const heading = `Estimated 2D ${joint} angles`;
  if (!series || !plot) return <section aria-label={heading} className="border-t border-white/10 px-4 py-4">
    <h3 className="text-sm font-semibold text-white">{heading}</h3>
    <p className="mt-2 text-sm text-slate-400">Angle data unavailable for this result. You can still replay or remove the video.</p>
  </section>;
  const side = series.side === 'left' ? 'Left' : 'Right';
  const sample = nearestJointSample(series, time);
  const measurement = sample?.angles[joint];
  const previous = adjacentJointSample(series, joint, time, 'previous');
  const next = adjacentJointSample(series, joint, time, 'next');
  const position = Number.isFinite(time) ? Math.max(0, Math.min(time, series.duration)) : 0;
  const cursor = Number.isFinite(time) && time >= 0 && time <= series.duration ? time / series.duration * 580 : null;
  return <section aria-label={heading} className="border-t border-white/10 px-4 py-4">
    <h3 className="text-sm font-semibold text-white">{heading}</h3>
    <p className="mt-1 text-xs text-slate-400">Projected 2D angles depend on camera position; not anatomical range of motion or a technique assessment. Every exercise is unvalidated.</p>
    <p className="mt-2 text-xs text-slate-400">{side} body side selected by higher median visibility across the clip; ties pick left. Visibility is not accuracy confidence.</p>
    <p className="mt-2 text-xs text-slate-400">{sample ? `Observation ${sample.frameIndex}, sample ${sample.time.toFixed(3)} s` : 'No nearby observation.'}</p>
    <dl className="mt-3">
      <dt className="text-xs text-slate-400">{side} {joint}</dt>
      <dd aria-label={`${side} ${joint} angle`} className="mt-1 text-lg tabular-nums text-white">{measurement?.degrees != null ? `${Math.round(measurement.degrees)}\u00b0` : 'Unavailable'}</dd>
      {measurement?.reason && <dd className="mt-1 text-xs text-slate-400">{REASONS[measurement.reason]}</dd>}
    </dl>
    <div aria-hidden="true" className="mt-4 grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-1 gap-y-2 text-[0.6875rem] text-slate-400">
      <div className="flex h-32 flex-col justify-between"><span>180&deg;</span><span>90&deg;</span><span>0&deg;</span></div>
      <svg viewBox="0 0 580 104" preserveAspectRatio="none" className="h-32 w-full cursor-pointer overflow-visible"
        onClick={e => {
          const bounds = e.currentTarget.getBoundingClientRect();
          if (!Number.isFinite(bounds.width) || bounds.width <= 0 || !Number.isFinite(bounds.left) || !Number.isFinite(e.clientX)) return;
          // Use the rendered width, not the SVG viewBox: the chart resizes on phones.
          const fraction = Math.max(0, Math.min(1, (e.clientX - bounds.left) / bounds.width));
          onSeek(fraction * series.duration);
        }}>
        {/* The drawing stretches to the chart's width without keeping its shape, so strokes keep a fixed
            screen width and a lone sample is a zero-length round-capped line: a circle would stretch. */}
        {[0, 52, 104].map(y => <line key={y} x1="0" x2="580" y1={y} y2={y} stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-white/10" />)}
        {plot.traces.map((t, i) => t.singleton
          ? <line key={i} data-lone-sample x1={t.x} x2={t.x} y1={t.y} y2={t.y} stroke="rgb(var(--accent-rgb))" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
          : <polyline key={i} points={t.points} fill="none" stroke="rgb(var(--accent-rgb))" strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />)}
        {cursor !== null && <line x1={cursor} x2={cursor} y1="0" y2="104" stroke="currentColor" vectorEffect="non-scaling-stroke" className="text-slate-200" />}
      </svg>
      <div /><div className="flex justify-between"><span>0 s</span><span>{series.duration.toFixed(2)} s</span></div>
    </div>
    <label className="mt-3 block text-xs text-slate-300">
      <span>Chart video position</span>
      <input type="range" aria-label="Chart video position" min={0} max={series.duration} step="0.001" value={position}
        aria-valuetext={`${position.toFixed(3)} seconds of ${series.duration.toFixed(3)} seconds`}
        onChange={e => onSeek(Number(e.target.value))} className={`mt-1 block min-h-11 w-full accent-accent ${FOCUS}`} />
    </label>
    <p className="mt-1 text-xs text-slate-400">Tap the chart or use its position slider to seek the video. Missing angles stay unavailable.</p>
    {!plot.count && <p className="text-sm text-slate-400">No measurable {joint} observations in this clip.</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={!previous} onClick={() => previous && onSeek(previous.time)}
        className={`min-h-11 rounded-md bg-white/5 px-3 py-2 text-xs text-slate-200 disabled:opacity-40 ${FOCUS}`}>Previous sample</button>
      <button type="button" disabled={!next} onClick={() => next && onSeek(next.time)}
        className={`min-h-11 rounded-md bg-white/5 px-3 py-2 text-xs text-slate-200 disabled:opacity-40 ${FOCUS}`}>Next sample</button>
    </div>
    <section aria-label="Clip measurement summary" className="mt-4 border-t border-white/10 pt-4">
      <h4 className="text-sm font-semibold text-white">Clip measurement summary</h4>
      <h5 className="mt-2 text-xs font-semibold text-accent">{side} {joint}</h5>
      <p className="mt-1 text-xs text-slate-400">{plot.count} of {series.samples.length} sampled positions measurable</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {(['lowest', 'highest'] as const).map(extremum => {
          // The button's own words are its name: voice control users say what they see.
          const p = plot[extremum];
          return <button key={extremum} type="button" disabled={!p} onClick={() => p && onSeek(p.time)}
            className={`min-h-11 rounded-md bg-white/5 px-3 py-2 text-left text-xs text-slate-200 disabled:opacity-40 ${FOCUS}`}>
            {extremum === 'lowest' ? 'Lowest observed' : 'Highest observed'}: <span className="tabular-nums">{p ? `${Math.round(p.degrees)}\u00b0 at ${p.time.toFixed(3)} s` : 'Unavailable'}</span>
          </button>;
        })}
      </div>
      <p className="mt-3 text-xs text-slate-400">Missing samples are excluded. Extremes may reflect tracking errors; these are observed 2D values, not per-repetition range of motion or validated technique.</p>
    </section>
    <details className="mt-4 text-xs leading-relaxed text-slate-400">
      <summary className={`cursor-pointer text-slate-300 ${FOCUS}`}>How these angles are estimated</summary>
      <p className="mt-2">Interior joint angles use source image pixels. Model depth and world coordinates are not used. Visibility below {series.minVisibility} or unavailable joints leave gaps. Lines connect raw measured samples only; missing observations and long gaps stay open. There is no interpolation or smoothing of measurements.</p>
      <p className="mt-2">These measurements are not validated on real exercise footage. Hidden joints or another visible person can produce missing or wrong estimates. They do not measure 3D anatomy, count reps, track the bar or judge technique.</p>
    </details>
  </section>;
}
