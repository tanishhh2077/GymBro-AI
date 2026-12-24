import { useEffect, useRef, useState } from 'react';
import { PlayIcon } from '@radix-ui/react-icons';
import { kneeAngle, PLATE_RADIUS, repDepth, squatPose, type Point, type SquatPose } from './squatDrawing';

const REP_MS = 3200;
/** Opens part-way down, where the drawing and the chart both show what they are for. */
const START = .4;
const STEPS = 80;
const REP = Array.from({ length: STEPS + 1 }, (_, i) => squatPose(repDepth(i / STEPS)));
const STANDING = squatPose(0);

// The chart covers 40 to 180 degrees; a straight leg is at the top.
const chartY = (degrees: number) => 100 - (degrees - 40) / 140 * 100;
const CHART = REP.map((pose, i) => `${i / STEPS * 100},${chartY(kneeAngle(pose)).toFixed(2)}`).join(' ');
/** SVG's y points down, the drawing's points up. */
const line = (...points: Point[]) => points.map(({ x, y }) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join(' ');
const pathOf = (joint: 'hip' | 'knee') => line(...REP.slice(0, STEPS / 2 + 1).map(pose => pose[joint]));

function Bones({ pose }: { pose: SquatPose }) {
  return <>
    <polyline points={line(pose.shoulder, pose.hip, pose.knee, pose.ankle, pose.toe, pose.heel, pose.ankle)} />
    <polyline points={line(pose.shoulder, pose.elbow, pose.bar)} />
    <polyline points={line(pose.shoulder, pose.head)} />
    <circle className="squat-head" cx={pose.head.x} cy={-pose.head.y} r="9.5" />
  </>;
}

/** The arc drawn inside the knee, from the thigh to the shin. */
function kneeArc({ hip, knee, ankle }: SquatPose) {
  const at = (to: Point) => {
    const length = Math.hypot(to.x - knee.x, to.y - knee.y);
    return { x: knee.x + (to.x - knee.x) / length * 13, y: knee.y + (to.y - knee.y) / length * 13 };
  };
  const from = at(hip), to = at(ankle);
  return `M${from.x} ${-from.y} A13 13 0 0 0 ${to.x} ${-to.y}`;
}

/** A drawn squat a visitor moves through one rep, with its knee angle charted below. */
export function SquatStage() {
  const [progress, setProgress] = useState(START);
  const [playing, setPlaying] = useState(false);
  const from = useRef(0);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let started: number | undefined;
    const tick = (now: number) => {
      started ??= now;
      const next = Math.min(1, from.current + (now - started) / REP_MS);
      setProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick); else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);
  const pose = squatPose(repDepth(progress));
  const degrees = Math.round(kneeAngle(pose));
  return <figure className="squat-stage">
    <svg className="squat-stage__drawing" viewBox="-52 -176 104 177" role="img" aria-label="Drawing of a lifter doing a back squat, seen from the side, with lines joining the shoulder, hip, knee and ankle">
      <g className="squat-ghost"><Bones pose={STANDING} /><circle cx={STANDING.bar.x} cy={-STANDING.bar.y} r={PLATE_RADIUS} /></g>
      <polyline className="squat-path" points={pathOf('hip')} />
      <polyline className="squat-path" points={pathOf('knee')} />
      <g className="squat-plate" transform={`translate(${pose.bar.x} ${-pose.bar.y})`}>
        <circle r={PLATE_RADIUS} /><circle className="squat-plate__rim" r={PLATE_RADIUS - 3.5} />
        <circle className="squat-plate__hub" r="5.5" /><circle className="squat-plate__bar" r="2.5" />
      </g>
      <g className="squat-bones"><Bones pose={pose} /></g>
      <path className="squat-arc" d={kneeArc(pose)} />
      {[pose.shoulder, pose.hip, pose.knee, pose.ankle].map((joint, i) =>
        <circle key={i} className="squat-joint" cx={joint.x} cy={-joint.y} r="2.6" />)}
    </svg>
    <div className="squat-readout">
      <p><span className="figure squat-readout__angle">{degrees}°</span><span>Knee angle</span></p>
      <button type="button" className="btn-ghost" disabled={playing}
        onClick={() => { from.current = progress >= 1 ? 0 : progress; setPlaying(true); }}><PlayIcon aria-hidden="true" />Play the rep</button>
    </div>
    <div className="squat-chart">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><polyline points={CHART} /></svg>
      <span className="squat-chart__now" style={{ left: `${progress * 100}%` }} aria-hidden="true">
        <span style={{ top: `${chartY(kneeAngle(pose))}%` }} /></span>
    </div>
    <input type="range" className="scrubber squat-scrubber" min="0" max="1" step="0.005" value={progress}
      aria-label="Position in the rep" aria-valuetext={`Knee angle ${degrees} degrees`}
      onChange={event => { setPlaying(false); setProgress(Number(event.target.value)); }} />
    <figcaption>Drawn example, not a real recording. Drag to move through the rep.</figcaption>
  </figure>;
}
