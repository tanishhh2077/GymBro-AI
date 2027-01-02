import { clamp, inOut, mix } from '../../src/body3d/matrix';
import type { Figure } from '../../src/body3d/figureFile';
import { GROUP_LIGHTS, GROUPS, lightsFor } from '../../src/core/liftPlan';
import type { LiftName } from '../figure/files';
import { FigureLibrary } from '../figure/library';
import { FigureStage, tallOf, type Camera } from '../figure/stage';
import { fitCamera, frameBody, FULL_TURN, mixCamera, near, type Box, type Frame } from './camera';
import { calm, choices, find, findAll, press } from './dom';
import { drawMarks, liftAngle, repDepth, SHOTS } from './lifting';
import { Phone } from './phone';
import { Progress } from './progress';
import { LIFT_WORDS, MORE, QUESTIONS, type Topic } from './words';

// The page is one figure that stands still while the sections scroll past. Scrolling moves the camera around it.

type Place = 'hero' | 'progress' | 'form' | 'gym' | 'end';
interface Section { name: Place; box: HTMLElement; pin: HTMLElement; top: number; height: number; words: number; seen: number }
/** What a section shows. cut is where the words start on a phone, and off hides the figure. */
interface Scene { camera: Camera; on: number[]; floor: number; cut: number; off: number }

// page.css asks the same question.
const SLIM = window.matchMedia('(max-width: 800px), (max-width: 1100px) and (orientation: portrait)');
const FACE: Frame = [.80, 1.025, .13, .62], FACE_SLIM: Frame = [.81, 1.02, .10, .5];
const FRONT: Frame = [-.02, 1.02, .25, .42], BEHIND: Frame = [-.02, 1.02, .25, FULL_TURN - 2.72], LAST: Frame = [-.02, 1.02, .25, .30];
/** The height to frame for until the figure's own height is known. */
const USUAL_HEIGHT = 1.7431;
/** World size of the two stand-in pictures in metres: middle across, middle up, height. */
const STILLS = { wide: [-.0137, 1.4411, .6821], slim: [-.0049, 1.5403, .4806] } as const;
/** Where between two sections the lifting figure takes over from the standing one. */
const CUT = .5;
const LIFTS: readonly LiftName[] = ['squat', 'bench', 'deadlift'];

const stageBox = find('#stage'), marks = find<HTMLCanvasElement>('#marks'), still = find<HTMLImageElement>('#still'), veil = find('#veil'), slider = find<HTMLInputElement>('#depth');
const library = new FigureLibrary(import.meta.env.BASE_URL), progress = new Progress(), phone = new Phone();
const sections: Section[] = (['hero', 'progress', 'form', 'gym', 'end'] as const).map(name => ({ name, box: find(`#${name}`), pin: find(`#${name} .pin`), top: 0, height: 0, words: 0, seen: 1 }));

let stage: FigureStage | null = null, figure: Figure = 'male', wanted: Figure = 'male';
let scroll = window.scrollY, before = 0, clock = 0, drew = false, slow = 0, rebuilt = 0;
let camera: Camera | null = null, lit: number[] = Array(10).fill(0) as number[], head: [number, number] = [0, 0], swap = 1;
const aim = { x: -.2, y: .3 };
let pointer: { x: number; y: number; until: number } | null = null;
let spin = 0, whirl = 0, drag: { x: number; spin: number; at: number; far: number } | null = null, dragged = false;
let lift: LiftName = 'squat', wantedLift: LiftName = 'squat', repTime = 0, paused = false, held: { depth: number; scroll: number } | null = null;

const settle = () => { if (camera) camera.angle += spin; spin = whirl = 0; };
progress.onGroup = settle; phone.onLook = settle;

// ---------- what each section shows ----------
function scene(name: Place): Scene {
  const slim = SLIM.matches, visible = window.innerHeight, screen = { width: stageBox.clientWidth, height: stageBox.clientHeight, visible };
  const body = library.bodies.get(figure), tall = body ? tallOf(body) : USUAL_HEIGHT, top = sections.find(section => section.name === name)!.words;
  const above: Box = [0, 62 / visible, 1, Math.max(.16, (top - 66) / visible)], lights = (on: readonly number[]) => Array.from({ length: 10 }, (_, muscle) => on.includes(muscle) ? 1 : 0);
  const show = (camera: Camera, on: readonly number[] = [], cut = top - 64, floor = 1, off = 0): Scene => ({ camera, on: lights(on), floor, cut, off });
  switch (name) {
    case 'hero': return show(slim ? frameBody(FACE_SLIM, tall, [0, .08, 1, Math.max(.2, top / visible - .02)], screen) : frameBody(FACE, tall, [.27, .02, .74, .98], screen), [], top - 60, 0);
    case 'progress': return show(frameBody(progress.group === 'back' ? BEHIND : FRONT, tall, slim ? above : [.50, .07, .50, .85], screen), GROUP_LIGHTS[progress.group]);
    case 'form': {
      const shot = SHOTS[lift].camera;
      return show(fitCamera(shot.tall, slim ? shot.slim : shot.wide, shot.cy, shot.angle, shot.up, slim ? above : [.02, .07, .50, .85], screen), lightsFor(LIFT_WORDS[lift].name === 'Squat' ? 'Back squat' : LIFT_WORDS[lift].name), top - 20);
    }
    // On a phone the drawn phone needs the whole screen.
    case 'gym': return show(frameBody(phone.look.back ? BEHIND : FRONT, tall, slim ? [0, .1, 1, .8] : [.66, .09, .34, .82], screen), phone.look.on, slim ? -100 : visible, 1, slim ? 1 : 0);
    case 'end': return show(frameBody(LAST, tall, slim ? above : [.42, .07, .56, .87], screen));
  }
}
function measure() {
  for (const section of sections) {
    section.top = section.box.offsetTop; section.height = section.box.offsetHeight;
    section.words = (section.pin.firstElementChild as HTMLElement).offsetTop;
  }
  progress.draw(); placeStill();
}
/** Lines the stand-in picture up with where the real figure will be. */
function placeStill() {
  if (stage || !still.isConnected) return;
  const { camera: { half, x, y, cy }, cut } = scene('hero'), width = stageBox.clientWidth, height = stageBox.clientHeight, scale = height / 2 / half, [across, up, tall] = STILLS[SLIM.matches ? 'slim' : 'wide'];
  Object.assign(still.style, { height: `${tall * scale}px`, left: `${(x + 1) / 2 * width + across * scale}px`, top: `${(1 - y) / 2 * height - (up - cy) * scale}px`, opacity: String(clamp(1.2 - window.scrollY / window.innerHeight * 2)) });
  veil.style.transform = `translateY(${Math.round(cut)}px)`;
}

// ---------- the lifts ----------
function hold(on: boolean) { paused = on; find('#hold').textContent = on ? 'Play' : 'Pause'; }
function setSlider(depth: number) { slider.value = String(Math.round(depth * 100)); slider.style.setProperty('--filled', `${depth * 100}%`); }
function showLift(name: LiftName) {
  press(find('#lifts'), LIFTS.indexOf(name));
  find('#slide-label').textContent = LIFT_WORDS[name].slide;
}
async function chooseLift(name: LiftName) {
  const button = findAll('#lifts button')[LIFTS.indexOf(name)];
  wantedLift = name; showLift(name);
  if (!library.lifts.has(figure + name)) button.setAttribute('aria-busy', 'true');
  try { await library.lift(figure, name); } catch { if (wantedLift === name) { wantedLift = lift; showLift(lift); } return; } finally { button.removeAttribute('aria-busy'); }
  if (wantedLift !== name) return;
  lift = name; repTime = 0; swap = calm.matches ? 1 : 0; held = null; hold(false);
}
function drawLift(active: FigureStage, view: Camera, on: readonly number[], dt: number) {
  const body = library.bodies.get(figure), moves = library.lifts.get(figure + lift);
  if (!body || !moves) return;
  if (!paused) repTime += dt;
  const depth = held ? held.depth : calm.matches ? .9 : repDepth(repTime, SHOTS[lift].tempo), angle = liftAngle(lift, moves, depth, view.angle), words = LIFT_WORDS[lift], say = words.say(depth, angle);
  if (!held) setSlider(depth);
  active.drawLift(figure, lift, body, moves, depth, view, Float32Array.from(on));
  drawMarks(marks, active, lift, moves, depth, angle, SLIM.matches);
  if (find('#say').textContent !== say) find('#say').textContent = say;
  slider.setAttribute('aria-valuetext', `${words.joint} angle ${angle} degrees. ${say}`);
}

// ---------- one picture ----------
function tick(now: number) {
  requestAnimationFrame(tick);
  const active = stage;
  if (!active) return;
  if (library.chart) active.setChart(library.chart);
  const gap = (now - before) / 1000, dt = Math.min(.05, gap), visible = window.innerHeight;
  before = now; clock += dt;
  // The hair starts at rest after a break.
  active.dt = drew ? gap : 1; active.still = calm.matches; drew = false;
  slow = Math.max(0, slow + (gap > .03 ? 1 : -.5));
  if (slow > 45 && active.ease > .55) { active.ease -= .15; slow = 0; }

  const behind = window.scrollY - scroll;
  scroll = calm.matches || Math.abs(behind) < .4 ? window.scrollY : scroll + behind * (1 - Math.exp(-dt * 10));
  let i = 0;
  while (i < sections.length - 1 && scroll >= sections[i + 1].top) i++;
  const here = sections[i], next = sections.at(i + 1), stay = here.height - visible;
  let leaving = next ? clamp((scroll - here.top - stay) / visible) : 0;
  if (calm.matches) leaving = Math.round(leaving);
  for (const section of sections) {
    const seen = section === here ? next ? clamp(1 - leaving * 2.8) : clamp(1.6 - (scroll - here.top) / visible * 2.4) : section === next ? clamp(leaving * 2.8 - 1.8) : 0;
    if (section.seen !== seen) { section.seen = seen; section.pin.style.opacity = String(seen); }
  }
  progress.step(dt);
  if (i > 0 || leaving > 0) library.lift(figure, lift).catch(() => { /* the standing figure stays */ });
  swap = Math.min(1, swap + dt / .45);
  if (held && Math.abs(window.scrollY - held.scroll) > 70) { held = null; hold(false); }
  if (scroll > sections.at(-1)!.top + visible * .95) return;

  // One goal, blended by the scroll and then followed smoothly.
  const from = scene(here.name), to = next && leaving > 0 ? scene(next.name) : from, k = calm.matches ? leaving : inOut(leaving);
  const goal = mixCamera(from.camera, to.camera, k), lights = from.on.map((v, m) => mix(v, to.on[m], k));
  const filming = library.lifts.has(figure + lift) && (here.name === 'form' ? leaving < CUT : next?.name === 'form' && leaving >= CUT);
  const changes = leaving > 0 && (here.name === 'form' || next?.name === 'form'), dip = changes ? clamp(1.25 - Math.abs(leaving - CUT) * 7) : 0;
  const shown = (1 - dip) * swap * (1 - mix(from.off, to.off, clamp(leaving * 2)));
  stageBox.style.opacity = String(shown);
  if (SLIM.matches) veil.style.transform = `translateY(${Math.round(mix(from.cut, to.cut, k))}px)`;
  marks.style.visibility = filming ? 'visible' : 'hidden';
  const follow = calm.matches || !camera ? 1 : 1 - Math.exp(-dt * 7.5);
  camera = mixCamera(camera ?? goal, goal, follow); lit = lit.map((v, m) => mix(v, lights[m], follow));
  if (!shown) return;
  drew = true;
  if (filming) {
    const own = here.name === 'form' ? from : to;
    camera = { ...own.camera };
    drawLift(active, camera, own.on, dt);
    return;
  }
  const body = library.bodies.get(figure);
  if (!body) return;

  // The light and the face follow the pointer, and wander a little when there is none.
  const target = pointer && pointer.until > now ? pointer : { x: -.25 + .3 * Math.sin(clock * .45), y: .35 + .14 * Math.sin(clock * .33) };
  if (!calm.matches) { const k2 = Math.min(1, dt * 5); aim.x += (target.x - aim.x) * k2; aim.y += (target.y - aim.y) * k2; }
  if (!drag) {
    spin += whirl * dt; whirl *= Math.exp(-dt * 2.4);
    if (leaving > .02 && Math.abs(spin) > .002) { spin = near(spin, 0) * Math.exp(-dt * 6); whirl = 0; }
  }
  const angle = camera.angle + spin, facing = near(angle, 0), watching = calm.matches ? 0 : here.name === 'hero' ? 1 - k : next?.name === 'end' ? k : here.name === 'end' ? 1 : 0;
  const side = Math.max(-.6, Math.min(.6, (aim.x - camera.x) * .55 - facing * .35)) * watching * clamp(1.6 - Math.abs(facing)), down = Math.max(-.16, Math.min(.2, (.25 - aim.y) * .25)) * watching, ease = Math.min(1, dt * 4.5);
  head = [mix(head[0], side, ease), mix(head[1], down, ease)];
  active.drawStanding(figure, body, { ...camera, angle }, {
    on: Float32Array.from(lit), turn: head, light: [-1 + aim.x * .9, .55 + aim.y * .5, .30], breath: calm.matches ? 0 : (.5 - .5 * Math.cos(clock * 1.35)) * 1.1, floor: .5 * mix(from.floor, to.floor, k),
  });
}

// ---------- hands on the figure ----------
const point = (event: PointerEvent) => { pointer = { x: event.clientX / window.innerWidth * 2 - 1, y: 1 - event.clientY / window.innerHeight * 2, until: event.pointerType === 'mouse' ? Infinity : performance.now() + 1800 }; };
window.addEventListener('pointermove', point); window.addEventListener('pointerdown', point);
const sectionNow = () => sections.findLast(section => window.scrollY >= section.top - window.innerHeight * .3)?.name ?? 'hero';
stageBox.addEventListener('pointerdown', event => {
  const name = sectionNow();
  if (event.button || name === 'form' || name === 'hero') return;
  drag = { x: event.clientX, spin, at: event.timeStamp, far: 0 }; whirl = 0; stageBox.setPointerCapture(event.pointerId);
});
stageBox.addEventListener('pointermove', event => {
  if (!drag) return;
  const turned = drag.spin + (event.clientX - drag.x) * FULL_TURN / Math.max(520, window.innerWidth * .62), passed = Math.max(8, event.timeStamp - drag.at) / 1000;
  whirl = mix(whirl, Math.max(-7, Math.min(7, (turned - spin) / passed)), .5); spin = turned;
  drag.at = event.timeStamp; drag.far = Math.max(drag.far, Math.abs(event.clientX - drag.x));
  if (drag.far > 8) document.body.classList.add('handled');
});
const letGo = (event: PointerEvent) => {
  if (!drag) return;
  dragged = drag.far > 8;
  if (event.timeStamp - drag.at > 90 || calm.matches) whirl = 0;
  drag = null;
};
stageBox.addEventListener('pointerup', letGo); stageBox.addEventListener('pointercancel', letGo);
stageBox.addEventListener('click', event => {
  const body = library.bodies.get(figure);
  if (dragged) { dragged = false; return; }
  if (!stage || !body || sectionNow() !== 'progress') return;
  const box = stageBox.getBoundingClientRect(), muscle = stage.muscleAt(event.clientX - box.left, event.clientY - box.top, body), group = GROUPS.find(name => GROUP_LIGHTS[name].includes(muscle));
  if (group) { document.body.classList.add('handled'); progress.choose(group); }
});

choices(find('#lifts'), LIFTS.map(name => LIFT_WORDS[name].name), at => void chooseLift(LIFTS[at]));
find('#hold').addEventListener('click', () => { if (held) { held = null; repTime = 0; hold(false); } else hold(!paused); });
slider.addEventListener('input', () => { hold(true); held = { depth: Number(slider.value) / 100, scroll: window.scrollY }; slider.style.setProperty('--filled', `${slider.value}%`); });
const noAutoplay = () => { find('#hold').hidden = calm.matches; };
calm.addEventListener('change', noAutoplay); noAutoplay();

const figureButtons = findAll('[data-figure]');
const showFigure = (name: Figure) => figureButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.figure === name)));
async function wear(name: Figure) {
  const button = figureButtons.find(item => item.dataset.figure === name);
  wanted = name; showFigure(name);
  if (!library.bodies.has(name)) button?.setAttribute('aria-busy', 'true');
  try { await library.body(name); } catch { if (wanted === name) { wanted = figure; showFigure(figure); } return; } finally { button?.removeAttribute('aria-busy'); }
  if (wanted !== name || figure === name) return;
  figure = name; swap = calm.matches ? 1 : 0;
}
figureButtons.forEach(button => button.addEventListener('click', () => void wear(button.dataset.figure as Figure)));

// ---------- read more ----------
const dialog = find<HTMLDialogElement>('#more');
for (const button of findAll('[data-more]')) button.addEventListener('click', () => {
  const { title, items } = MORE[button.dataset.more as Topic];
  find('#more-title').textContent = title;
  find('#more dl').replaceChildren(...items.map(([term, text]) => {
    const row = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = term; dd.textContent = text; row.append(dt, dd);
    return row;
  }));
  dialog.showModal();
});
dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
find('#questions').replaceChildren(...QUESTIONS.map(([question, answer]) => {
  const item = document.createElement('details');
  item.innerHTML = '<summary><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg></summary><p></p>';
  item.querySelector('span')!.textContent = question; item.querySelector('p')!.textContent = answer;
  return item;
}));

// ---------- start ----------
/** Without the 3D figure the page still reads well; it says why the figure is missing where people would use it. */
function withoutFigure() {
  stage = null; stageBox.style.opacity = '1'; marks.style.visibility = 'hidden';
  for (const section of sections) { section.seen = 1; section.pin.style.opacity = '1'; }
  find('.hint').textContent = 'The 3D body needs a current version of Safari or Chrome.';
}
function startStage() {
  const canvas = find<HTMLCanvasElement>('#figure'), made = new FigureStage(canvas);
  // Phones take the graphics away from pages in the background, so start again on a fresh canvas.
  made.onLost = () => {
    canvas.replaceWith(canvas.cloneNode());
    try { if (++rebuilt > 3) throw new Error('The graphics stopped too often.'); startStage(); } catch { withoutFigure(); }
  };
  stage = made;
}
showLift(lift); setSlider(0);
find('#say').textContent = LIFT_WORDS.squat.say(0, 180);
measure();
new ResizeObserver(measure).observe(document.body); window.addEventListener('resize', measure); window.addEventListener('scroll', placeStill, { passive: true });
void document.fonts.ready.then(measure);
library.body('male').then(() => {
  startStage();
  before = performance.now(); tick(before);
  document.documentElement.dataset.ready = '';
  still.style.transition = 'opacity .7s'; still.style.opacity = '0';
  window.setTimeout(() => still.remove(), 900);
}).catch(withoutFigure);
