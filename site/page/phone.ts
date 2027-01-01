import { draftFromMuscles, GROUP_LIGHTS, GROUP_NAMES, lightsFor, nameInSentence } from '../../src/core/liftPlan';
import { planDays, SPLITS, usualUnit } from '../../src/core/trainingPlan';
import type { MuscleGroup } from '../../src/types/training';
import { calm, choices, find, findAll, press } from './dom';
import { ASKS, SAMPLE_LIFTS, TABS } from './words';
import { load } from './chartLine';

/** The muscles to light on the figure, and whether to see it from behind. */
export interface Look { readonly on: readonly number[]; readonly back: boolean }
const lookAt = (on: readonly number[]): Look => ({ on, back: on.includes(6) && !on.some(muscle => muscle === 5 || muscle === 7) });
const forGroups = (groups: readonly MuscleGroup[]) => lookAt(groups.flatMap(group => GROUP_LIGHTS[group]));

const SETS = 4, REST = 120_000, unit = usualUnit(), LIFT = SAMPLE_LIFTS.legs.lift, LAST_TIME = { weight: load(100, unit), reps: 5 };

/** The phone on the page. Its plans and exercises come from the app's own rules, so it can't promise other ones. */
export class Phone {
  look: Look = lookAt(lightsFor(LIFT));
  onLook?: () => void;
  private tab = 0;
  private set = { ...LAST_TIME, done: 0, restUntil: 0 };
  private ticking = 0;
  private week = { days: 4, split: 0, day: 0 };
  private asked = 0;
  private typing = 0;

  constructor() {
    choices(find('#tabs'), TABS.map(tab => tab.name), at => this.open(at));
    find('#done').addEventListener('click', () => this.finishSet());
    for (const button of findAll('[data-step]')) button.addEventListener('click', () => {
      const [what, by] = button.dataset.step!.split(',');
      if (what === 'weight') this.set.weight = Math.max(0, this.set.weight + Number(by) * (unit === 'kg' ? 2.5 : 5)); else this.set.reps = Math.max(1, this.set.reps + Number(by));
      this.writeSet();
    });
    for (const button of findAll('[data-days]')) button.addEventListener('click', () => { this.week = { days: Math.max(1, Math.min(7, this.week.days + Number(button.dataset.days))), split: 0, day: 0 }; this.writeWeek(); });
    find('.asks').replaceChildren(...ASKS.map(({ ask }, at) => {
      const button = document.createElement('button');
      button.type = 'button'; button.textContent = ask; button.addEventListener('click', () => this.answer(at));
      return button;
    }));
    find('#last-time').textContent = `Last time, ${LAST_TIME.weight} ${unit} for ${LAST_TIME.reps}`;
    this.open(0);
  }

  private show(look: Look) { this.look = look; this.onLook?.(); }

  private open(tab: number) {
    this.tab = tab;
    press(find('#tabs'), tab);
    find('#about').textContent = TABS[tab].about;
    ['#log', '#plan', '#ask'].forEach((view, at) => { find(view).hidden = at !== tab; });
    if (tab === 0) { this.writeSet(); this.show(lookAt(lightsFor(LIFT))); } else if (tab === 1) this.writeWeek(); else this.answer(this.asked, true);
  }

  private finishSet() {
    const { set } = this;
    window.clearInterval(this.ticking);
    if (set.done >= SETS) set.done = 0;
    else if (set.restUntil) set.restUntil = 0;
    else if (++set.done < SETS) { set.restUntil = performance.now() + REST; this.ticking = window.setInterval(() => this.writeSet(), 250); }
    this.writeSet();
  }
  private writeSet() {
    const { set } = this, left = Math.max(0, Math.ceil((set.restUntil - performance.now()) / 1000));
    if (set.restUntil && !left) { set.restUntil = 0; window.clearInterval(this.ticking); }
    const resting = set.restUntil > 0, over = set.done >= SETS;
    find('#weight').textContent = String(set.weight); find('#weight-unit').textContent = unit;
    find('#reps').textContent = String(set.reps); find('#reps-unit').textContent = set.reps === 1 ? 'rep' : 'reps';
    find('#logging').hidden = resting; find('#clock').hidden = !resting;
    find('#clock').textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    const say = over ? `All ${SETS} sets logged` : resting ? `Rest, then set ${set.done + 1} of ${SETS}` : `Set ${set.done + 1} of ${SETS}`;
    // Screen readers hear this line, so it only changes when the words do.
    if (find('#set').textContent !== say) find('#set').textContent = say;
    findAll('.sets i').forEach((mark, i) => mark.toggleAttribute('data-done', i < set.done));
    find('#done').textContent = over ? 'Start again' : resting ? 'Skip rest' : 'Done';
  }

  private writeWeek() {
    const { week } = this, splits = SPLITS[week.days], split = splits[week.split], named = planDays(split);
    // A plan repeats its days, so each one takes the name the app gives it.
    const days = split.days.map(day => named.find(other => other.muscles.join() === day.muscles.join()) ?? named[0]), day = days[week.day];
    find('#days').textContent = week.days === 1 ? '1 day a week' : `${week.days} days a week`;
    find<HTMLButtonElement>('[data-days="-1"]').disabled = week.days === 1; find<HTMLButtonElement>('[data-days="1"]').disabled = week.days === 7;
    const row = find('#splits');
    choices(row, splits.map(item => item.name), at => { this.week = { ...this.week, split: at, day: 0 }; this.writeWeek(); findAll('#splits button')[at].focus({ preventScroll: true }); });
    press(row, week.split);
    find('#week-days').replaceChildren(...days.map((item, at) => {
      const line = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.textContent = item.name; button.setAttribute('aria-pressed', String(at === week.day));
      button.addEventListener('click', () => { this.week = { ...this.week, day: at }; this.writeWeek(); findAll('#week-days button')[at].focus({ preventScroll: true }); });
      line.append(button);
      return line;
    }));
    let id = 0;
    const names = draftFromMuscles(day.muscles, unit, [], () => String(id++)).exercises.map(item => item.name);
    find('#exercises').textContent = names.length ? names.map((name, i) => i ? nameInSentence(name) : name).join(', ') : day.muscles.map(group => GROUP_NAMES[group]).join(', ');
    if (this.tab === 1) this.show(forGroups(day.muscles));
  }

  private answer(at: number, atOnce = calm.matches) {
    const { ask, answer, groups } = ASKS[at], words = answer.split(' '), box = find('#answer');
    this.asked = at;
    window.clearInterval(this.typing);
    find('#question').textContent = ask;
    findAll('.asks button').forEach((button, i) => button.setAttribute('aria-pressed', String(i === at)));
    this.show(forGroups(groups));
    box.removeAttribute('aria-busy');
    if (atOnce) { box.textContent = answer; return; }
    let shown = 0;
    box.textContent = ''; box.setAttribute('aria-busy', 'true');
    this.typing = window.setInterval(() => {
      box.textContent = words.slice(0, ++shown).join(' ');
      if (shown >= words.length) { window.clearInterval(this.typing); box.removeAttribute('aria-busy'); }
    }, 45);
  }
}
