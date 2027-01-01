import { mix, easeOut } from '../../src/body3d/matrix';
import { GROUP_NAMES, GROUPS } from '../../src/core/liftPlan';
import { usualUnit } from '../../src/core/trainingPlan';
import type { MuscleGroup } from '../../src/types/training';
import { levels, load, smoothPath } from './chartLine';
import { calm, choices, find, press } from './dom';
import { SAMPLE_LIFTS } from './words';

const unit = usualUnit();

/** The made-up progress of one muscle at a time, with a slider over the weeks. */
export class Progress {
  group: MuscleGroup = 'legs';
  onGroup?: () => void;
  private week = 8;
  private shape = levels(SAMPLE_LIFTS.legs.kg);
  private from = this.shape;
  private moved = 1;

  constructor() {
    choices(find('#groups'), GROUPS.map(group => GROUP_NAMES[group]), at => this.choose(GROUPS[at]));
    find<HTMLInputElement>('#week').addEventListener('input', event => { this.week = Number((event.target as HTMLInputElement).value); this.write(); this.draw(); });
    this.choose('legs');
  }

  private get values() { return SAMPLE_LIFTS[this.group].kg.map(kg => load(kg, unit)); }

  choose(group: MuscleGroup) {
    this.group = group; this.week = 8;
    find<HTMLInputElement>('#week').value = '8';
    press(find('#groups'), GROUPS.indexOf(group));
    this.from = this.shape; this.moved = calm.matches ? 1 : 0;
    if (calm.matches) this.shape = levels(this.values);
    this.write(); this.draw(); this.onGroup?.();
  }

  private write() {
    const values = this.values, ago = values.length - 1 - this.week, value = values[this.week], up = value - values[0], lift = SAMPLE_LIFTS[this.group].lift;
    const when = ago === 0 ? 'this week' : ago === 1 ? 'last week' : `${ago} weeks ago`;
    find('#best').textContent = String(value); find('#best-unit').textContent = unit;
    find('#best-note').textContent = `${lift}, heaviest set ${when}${up > 0 ? `. Up ${up} ${unit}.` : '.'}`;
    find('#first').textContent = `8 weeks ago, ${values[0]} ${unit}`; find('#last').textContent = `This week, ${values.at(-1)} ${unit}`;
    find('#week').setAttribute('aria-valuetext', `${value} ${unit}, ${when}`);
  }

  /** Moves the line towards the chosen muscle's. */
  step(dt: number) {
    if (this.moved >= 1) return;
    this.moved = Math.min(1, this.moved + dt / .5);
    const to = levels(this.values), k = easeOut(this.moved);
    this.shape = this.from.map((value, i) => mix(value, to[i], k));
    this.draw();
  }

  draw() {
    const svg = find<SVGSVGElement>('.chart svg'), width = svg.clientWidth, height = svg.clientHeight;
    if (!width) return;
    const points = this.shape.map((level, i): [number, number] => [i / (this.shape.length - 1) * width, height - level * height]), [x, y] = points[this.week], line = smoothPath(points);
    svg.innerHTML = `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#f1ece2" stop-opacity=".22"/><stop offset="1" stop-color="#f1ece2" stop-opacity="0"/></linearGradient>
      <clipPath id="until"><path d="M0 -20H${x}V${height + 20}H0z"/></clipPath></defs><path d="${line}" fill="none" stroke="#f1ece2" stroke-opacity=".3" stroke-width="2"/>
      <g clip-path="url(#until)"><path d="${line}L${width} ${height}L0 ${height}z" fill="url(#fade)"/><path d="${line}" fill="none" stroke="#f1ece2" stroke-width="2"/></g><circle cx="${x}" cy="${y}" r="7" fill="#f1ece2"/>`;
  }
}
