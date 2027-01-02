import type { Figure, FigureArray, FigureHead, Opened, OrganHead, Stretch, Vec3 } from './figureFile';
import { buildGym, type Solid } from './gym';
import { HairSpring } from './hair';
import { clamp, easeOut, lookAt, mix, multiply, orthographic, perspective, span, turnY, type Mat4 } from './matrix';
import { Pace } from './pace';
import { CHART } from './fibres';
import type { Fibres } from './fibreMaker';
import type { BodyShape } from './reshape/reshaper';
import * as shaders from './shaders';

/** What the camera sees: half the height of the frame in metres, the height it looks at, where the middle sits, and the turn. */
export interface Camera { half: number; cy: number; x: number; y: number; angle: number; up?: number }
/** A part of the body to ring, by the joints it covers. */
export interface BodyMark { readonly key: string; readonly joints: readonly string[]; readonly on: boolean; /** Glows red when on, for a place that hurts or is tight. */ readonly glow?: boolean }
/** How strongly each of the ten muscle numbers is lit, 0 to 1. */
export type MuscleLight = Float32Array<ArrayBuffer>;
/** The muscle numbers stored in the figure files. */
export const MUSCLE_GROUPS = { legs: [1, 2, 3, 4], chest: [5], back: [6], shoulders: [7], arms: [8], core: [9] } as const;
export type MuscleGroup = keyof typeof MUSCLE_GROUPS;
export type Organ = 'heart' | 'brain';
/** What a pointer can end on. */
export type Spot = 'chest' | 'legs' | Organ;

type Uniforms = Record<string, number | readonly number[] | Float32Array>;
interface Program { program: WebGLProgram; /** Known once the chip has finished it. */ uniforms?: Array<{ name: string; at: WebGLUniformLocation; type: number; size: number }> }
interface Mesh { array: WebGLVertexArrayObject; count: number }

/** What `reshape` draws: a surface in metres, its joints and its height. */
export type StageShape = Pick<BodyShape, 'places' | 'facing' | 'shade' | 'joints' | 'tall'>;

interface Own { mesh: Mesh; buffers: Record<'places' | 'facing' | 'shade', [WebGLBuffer, WebGLBuffer]>; from: StageShape; to: StageShape; along: number; plain: boolean }

const FIELD_OF_VIEW = .42, SHADOW_SIZE = 1024;
const WAKE = { light: [.22, 1.05], pose: [.42, 1.4], breath: [1.5, 5.2], joints: [.5, .95] } as const;
/** Seconds the figure takes to wake up. */
export const WAKE_LENGTH = WAKE.breath[1];
const DARK: Vec3 = [.0392, .0392, .0392];
const HEART = { ca: [.40, .30, .20], cb: [1, .90, .74], cr: [1, .96, .88], ct: [1, .86, .62], fl: 0 }, BRAIN = { ...HEART, fl: 1 };
const LIMBS: Array<[string, string]> = [['Spine_Upper', 'Neck'], ['Neck', 'Head'], ['Spine_Upper', 'Pelvis'],
  ...['L', 'R'].flatMap((s): Array<[string, string]> => [['Neck', `UpperArm_${s}`], [`UpperArm_${s}`, `ForeArm_${s}`],
    [`ForeArm_${s}`, `Hand_${s}`], ['Pelvis', `Thigh_${s}`], [`Thigh_${s}`, `Shin_${s}`], [`Shin_${s}`, `Foot_${s}`]])];

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const between = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

/** Every drawing program, as what places the points and what colors the pixels. */
const PROGRAMS = {
  back: [shaders.VS_BG, shaders.FS_BG], shadow: [shaders.placeOnly(shaders.VS), shaders.FS_DEPTH], body: [shaders.VS, shaders.FS_SCULPT],
  shape: [shaders.VS_SHAPE, shaders.FS_SCULPT], shapeShadow: [shaders.placeOnly(shaders.VS_SHAPE), shaders.FS_DEPTH],
  halo: [shaders.VS_HALO, shaders.FS_HALO], organ: [shaders.VS_HEART, shaders.FS_HEART], lift: [shaders.VS_CLIP, shaders.FS_CLIP],
  liftShadow: [shaders.placeOnly(shaders.VS_CLIP), shaders.FS_DEPTH], prop: [shaders.VS_PROP, shaders.FS_PROP],
  propShadow: [shaders.VS_PROP, shaders.FS_DEPTH], pool: [shaders.VS_PROP, shaders.FS_POOL],
} satisfies Record<string, readonly [vertex: string, fragment: string]>;
type ProgramName = keyof typeof PROGRAMS;
/** What each kind of picture needs. Preparing a program takes the chip a while, so the rest wait until they are wanted. */
const NEEDS = { standing: ['back', 'shadow', 'body', 'pool', 'halo', 'organ'], shape: ['shape', 'shapeShadow'], squat: ['back', 'lift', 'liftShadow', 'prop', 'propShadow'] } as const;

/** The device has WebGL 2 but would not start it. */
export class CannotDraw extends Error { override name = 'CannotDraw'; }

/** Draws one figure with WebGL 2. It owns the graphics chip's memory until dispose. */
export class BodyStage {
  onLost?: () => void;
  readonly hair = new HairSpring();
  /** For the second figure when two are drawn. */
  readonly otherHair = new HairSpring();
  readonly pace = new Pace();
  /** Drawn pixels for each CSS pixel. */
  sharp = Math.min(2.5, Math.max(window.devicePixelRatio || 1, 1.5));
  private gl: WebGL2RenderingContext;
  private overlay: CanvasRenderingContext2D | null;
  private head: FigureHead;
  private programs: Partial<Record<ProgramName, Program>> = {};
  private standing: Mesh;
  /** Made when a squat is first wanted. */
  private poses: Mesh[] | null = null;
  private posesMade: () => Mesh[];
  private organs: Record<'heart' | 'brain', Mesh & { scale: number }>;
  private gym: Record<'room' | 'bar', Mesh>;
  private empty: WebGLVertexArrayObject;
  private shadowMap: WebGLTexture;
  private shadowFrame: WebGLFramebuffer;
  private view: Mat4 = new Float32Array(16);
  private lost = false;
  /** The part of the picture being drawn, when it holds two figures. */
  private clip: [number, number, number, number] | null = null;
  // Kept for finding what is under a finger.
  private skin: { places: FigureArray; muscle: FigureArray };
  private sculpted: () => StageShape;
/** Someone's own shape on the one figure or the left of two, and on the right one. */
  private owns: [Own | null, Own | null] = [null, null];
  /** Which of the two is being drawn. */
  private side: 0 | 1 = 0;
  private ownMesh: () => Own;
  /** Where each point of skin is on the chart of fibers, and the chart. */
  private laid: WebGLBuffer;
  private chart: WebGLTexture;

  constructor(private canvas: HTMLCanvasElement, private bones: HTMLCanvasElement, private figure: Figure, body: Opened<FigureHead>, organs: Opened<OrganHead>) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new CannotDraw('WebGL 2 did not start.');
    this.gl = gl;
    this.overlay = bones.getContext('2d');
    this.head = body.head;
    const a = body.arrays, sent = new Map<object, WebGLBuffer>();
    const mesh = (parts: Array<[at: number, data: FigureArray | Float32Array<ArrayBuffer>, size: number, scaled?: boolean]>, corners: FigureArray): Mesh => {
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      for (const [at, data, size, scaled = true] of parts) {
        // The chip reads points fastest in fours, and each array is sent once however many poses use it.
        const known = sent.get(data), width = size === 3 ? 4 : size;
        gl.bindBuffer(gl.ARRAY_BUFFER, known ?? gl.createBuffer());
        if (!known) { gl.bufferData(gl.ARRAY_BUFFER, size === 3 ? inFours(data as FigureArray) : data, gl.STATIC_DRAW); sent.set(data, gl.getParameter(gl.ARRAY_BUFFER_BINDING) as WebGLBuffer); }
        const type = data instanceof Float32Array ? gl.FLOAT : data instanceof Uint16Array ? gl.UNSIGNED_SHORT : data instanceof Int16Array ? gl.SHORT : data instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.BYTE;
        gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, width, type, scaled, 0, 0);
      }
      const known = sent.get(corners);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, known ?? gl.createBuffer());
      if (!known) { gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW); sent.set(corners, gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING) as WebGLBuffer); }
      gl.bindVertexArray(null);
      return { array, count: corners.length };
    };
    // Nothing is known about the fibers yet, which the surface program takes as plain red.
    const laid = new Float32Array(this.head.points * 4);
    const surface: Array<[number, FigureArray | Float32Array<ArrayBuffer>, number]> = [[4, a.skin, 3], [6, a.muscle, 2], [7, a.blend, 2], [8, laid, 4]];
    this.standing = mesh([[0, a.p0, 3], [1, a.p1, 3], [2, a.n0, 3], [3, a.n1, 3], ...surface], a.index);
    this.posesMade = () => Array.from({ length: this.head.squat.poses - 1 }, (_, i) =>
      mesh([[0, a[`sp${i}`], 3], [1, a[`sp${i + 1}`], 3], [2, a[`sn${i}`], 3], [3, a[`sn${i + 1}`], 3], [5, a.p1, 3], ...surface], a.index));
    this.laid = sent.get(laid)!;
    this.chart = this.chartOf(1, 1, 1, new Float32Array(4));
    const o = organs.arrays, organ = (name: 'heart' | 'brain') => ({ ...mesh([[0, o[`${name}P`], 3], [1, o[`${name}N`], 3]], o[`${name}I`]), scale: organs.head[name].scale });
    this.organs = { heart: organ('heart'), brain: organ('brain') };
    const gym = buildGym();
    this.gym = { room: this.solid(gym.room), bar: this.solid(gym.bar) };
    this.skin = { places: a.p1, muscle: a.muscle };
    let sculpted: StageShape | undefined;
    this.sculpted = () => sculpted ??= { places: Float32Array.from(a.p1, (v, i) => this.head.lo[i % 3] + v / 65535 * (this.head.hi[i % 3] - this.head.lo[i % 3])),
      facing: a.n1 as Int8Array, shade: Uint8Array.from({ length: this.head.points }, (_, i) => a.skin[i * 3]), joints: this.head.j1, tall: this.head.j1[this.head.names.indexOf('Head')][1] + .15 };
    // Made only when someone's own shape is first shown, from the arrays the figure already sent.
    this.ownMesh = () => {
      const made = mesh([[5, a.p1, 3], ...surface], a.index), pair = (): [WebGLBuffer, WebGLBuffer] => [gl.createBuffer(), gl.createBuffer()];
      return { mesh: made, buffers: { places: pair(), facing: pair(), shade: pair() }, from: this.sculpted(), to: this.sculpted(), along: 1, plain: true };
    };
    this.empty = gl.createVertexArray();
    this.shadowMap = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFrame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowMap, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    canvas.addEventListener('webglcontextlost', this.contextLost);
  }

  /** Starts the chip on the programs for one kind of picture, and waits for it without holding up the page where the browser can. */
  async prepare(kind: keyof typeof NEEDS, signal?: AbortSignal) {
    const gl = this.gl, started = NEEDS[kind].map(name => this.started(name));
    const asks = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null;
    while (asks && !this.lost && !signal?.aborted && started.some(({ program, uniforms }) => !uniforms && !gl.getProgramParameter(program, asks.COMPLETION_STATUS_KHR))) await new Promise(next => requestAnimationFrame(next));
    // A program the chip refuses is found here, and not in the middle of a picture.
    if (!this.lost && !signal?.aborted) NEEDS[kind].forEach(name => this.finished(name));
  }

  /** The first draw of a pose makes the chip prepare it, which would stall the first squat. This does it at once, unseen. */
  warmSquat() {
    const unlit = new Float32Array(10), count = this.head.squat.poses - 1;
    for (let i = 0; i < count; i++) this.drawSquat((i + .5) / count, { half: 1.4, cy: .9, x: 0, y: 0, angle: 0, up: .06 }, unlit, 0, true);
  }

  /** Draws the fibers on lit muscles, which are plain red until this is called. */
  setFibres({ chart, laid }: Fibres) {
    if (this.lost) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.laid); gl.bufferData(gl.ARRAY_BUFFER, laid, gl.STATIC_DRAW);
    gl.deleteTexture(this.chart);
    this.chart = this.chartOf(CHART.wide, CHART.high, CHART.sheets, chart);
  }
  private chartOf(wide: number, high: number, sheets: number, data: Float32Array<ArrayBuffer>) {
    const gl = this.gl, texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, wide, high, sheets, 0, gl.RGBA, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    gl.activeTexture(gl.TEXTURE0);
    return texture;
  }

  private contextLost = (event: Event) => { event.preventDefault(); this.lost = true; this.onLost?.(); };

  /** Gives the graphics memory back at once; browsers allow only a few of these at a time. */
  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.contextLost);
    this.lost = true;
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** The figure's height in metres. */
  get tall() { const own = this.shown; return own ? mix(own.from.tall, own.to.tall, easeOut(own.along)) : this.joint('Head')[1] + .15; }

  /** Where a joint of the standing figure is. */
  private joint(name: string): Vec3 {
    const i = this.head.names.indexOf(name), own = this.shown;
    return own ? between(own.from.joints[i], own.to.joints[i], easeOut(own.along)) : this.head.j1[i];
  }

  /** Someone's own shape, while the standing figure has one. */
  private get shown() { const own = this.owns[this.side]; return own && !(own.plain && own.along >= 1) ? own : null; }
  /** Whether a standing figure still has to glide into its latest shape. */
  get reshaping() { return this.owns.some(own => own && own.along < 1); }

  /** Starts the standing figure towards this shape, or back to the sculpted one, from whatever it looks like now. Squats and waking keep the sculpted figure. */
  reshape(shape: StageShape | null, side: 0 | 1 = 0) {
    const worn = this.owns[side];
    if (this.lost || (!shape && (!worn || (worn.plain && worn.along >= 1)))) return;
    const gl = this.gl, own = this.owns[side] ??= this.ownMesh(), to = shape ?? this.sculpted(), k = easeOut(own.along), a = own.from, b = own.to;
    const from = k >= 1 ? b : k <= 0 ? a : { places: a.places.map((v, i) => mix(v, b.places[i], k)), facing: a.facing.map((v, i) => mix(v, b.facing[i], k)),
      shade: a.shade.map((v, i) => mix(v, b.shade[i], k)), joints: a.joints.map((v, i) => between(v, b.joints[i], k)), tall: mix(a.tall, b.tall, k) };
    Object.assign(own, { from, to, along: 0, plain: !shape });
    gl.bindVertexArray(own.mesh.array);
    [from, to].forEach((body, i) => {
      for (const [name, at, size, type, scaled] of [['places', 0, 3, gl.FLOAT, false], ['facing', 2, 4, gl.BYTE, true], ['shade', 9, 1, gl.UNSIGNED_BYTE, true]] as const) {
        gl.bindBuffer(gl.ARRAY_BUFFER, own.buffers[name][i]);
        gl.bufferData(gl.ARRAY_BUFFER, name === 'facing' ? inFours(body.facing as Int8Array<ArrayBuffer>) : body[name] as Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(at + i); gl.vertexAttribPointer(at + i, size, type, scaled, 0, 0);
      }
    });
    gl.bindVertexArray(null);
  }
  /** Moves the glide on by this share of the way. */
  glideShape(share: number) { for (const own of this.owns) if (own) own.along = Math.min(1, own.along + share); }

  /** Asks nothing of the chip, because every question waits until it is done. */
  private started(name: ProgramName): Program {
    const known = this.programs[name];
    if (known) return known;
    const gl = this.gl, program = gl.createProgram(), [vertex, fragment] = PROGRAMS[name];
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('The graphics chip stopped.');
      gl.shaderSource(shader, source); gl.compileShader(shader);
      gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    return this.programs[name] = { program };
  }

  private finished(name: ProgramName): Required<Program> {
    const gl = this.gl, started = this.started(name), { program } = started;
    if (started.uniforms) return started as Required<Program>;
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
      const notes = [gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map(shader => gl.getShaderInfoLog(shader))];
      throw new Error(notes.filter(Boolean).join('\n') || 'A drawing program failed.');
    }
    const uniforms: Required<Program>['uniforms'] = [];
    for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number); i++) {
      const info = gl.getActiveUniform(program, i), at = info && gl.getUniformLocation(program, info.name);
      if (info && at) uniforms.push({ name: info.name.replace('[0]', ''), at, type: info.type, size: info.size });
    }
    started.uniforms = uniforms;
    return started as Required<Program>;
  }

  private solid(o: Solid): Mesh {
    const gl = this.gl, array = gl.createVertexArray();
    gl.bindVertexArray(array);
    [o.places, o.normals, o.colours].forEach((values, at) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 3, gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(o.corners), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { array, count: o.corners.length };
  }

  private use(name: ProgramName, values: Uniforms) {
    const gl = this.gl, { program, uniforms } = this.finished(name);
    gl.useProgram(program);
    for (const { name, at, type, size } of uniforms) {
      const value = values[name];
      if (type === gl.SAMPLER_2D_SHADOW) gl.uniform1i(at, 0);
      else if (type === gl.SAMPLER_2D_ARRAY) gl.uniform1i(at, 1);
      else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, value as Mat4);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value as number[]);
      else if (size > 1) gl.uniform1fv(at, value as Float32Array);
      else gl.uniform1f(at, value as number);
    }
  }

  /** Fits the canvas to its box; false when there is nothing to draw on. */
  private fit(): { w: number; h: number } | null {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height || this.lost) return null;
    const w = Math.round(width * this.sharp * this.pace.ease), h = Math.round(height * this.sharp * this.pace.ease);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    return { w, h };
  }

  private triangles(which: keyof FigureHead['lists']) {
    const gl = this.gl, [start, count]: Stretch = this.head.lists[which];
    gl.enable(gl.CULL_FACE); gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, start * 2); gl.disable(gl.CULL_FACE);
  }

  private listFor(camera: Camera) { return !this.pace.lighter && this.canvas.clientHeight * this.sharp / 2 / camera.half > 1050 ? 'half' : 'whole'; }

  private intoShadowMap(draw: () => void) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame); gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE); gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, null);
    draw();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
  }

  private backdrop(w: number, h: number, values: Uniforms, left = 0) {
    const gl = this.gl;
    // Set after the shadow map, which is always drawn whole.
    if (this.clip) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...this.clip); }
    gl.viewport(left, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
    this.use('back', values); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.enable(gl.DEPTH_TEST);
  }

  /** The figure standing, or waking up while time runs from 0 to WAKE_LENGTH. beat is the heart's pulse and organs how strongly each shows, 0 to 1. */
  drawStanding(time: number, camera: Camera, on: MuscleLight, beat: number, organs: Readonly<Record<Organ, number>>, dt: number, still: boolean) {
    const size = this.fit();
    if (!size) return;
    this.standingAt(size, time, camera, on, beat, organs, dt, still);
  }

  /** Two figures, each in its own shape and its own side of the picture, split at `middle` (a share of the width). Hair hangs still. */
  drawPair(cameras: readonly [Camera, Camera], lights: readonly [MuscleLight, MuscleLight], middle: number) {
    const size = this.fit();
    if (!size) return;
    const gl = this.gl, split = Math.round(size.w * middle);
    cameras.forEach((camera, side) => {
      this.side = side ? 1 : 0;
      this.clip = side ? [split, 0, size.w - split, size.h] : [0, 0, split, size.h];
      this.standingAt(size, WAKE_LENGTH, camera, lights[side], 0, { heart: 0, brain: 0 }, 0, true);
    });
    this.side = 0; this.clip = null; gl.disable(gl.SCISSOR_TEST);
  }

  private standingAt(size: { w: number; h: number }, time: number, camera: Camera, on: MuscleLight, beat: number, organs: Readonly<Record<Organ, number>>, dt: number, still: boolean) {
    const gl = this.gl, b = this.head, { w, h } = size, aspect = w / h, tall = this.tall, pose = span(time, WAKE.pose), br = span(time, WAKE.breath);
    const breath = Math.sin(Math.PI * Math.min(1, pose * 1.05)) * .9 + (br > 0 ? .5 - .5 * Math.cos(br * 2 * Math.PI) : 0) * 1.1;
    const distance = camera.half / Math.tan(FIELD_OF_VIEW / 2), eye: Vec3 = [0, camera.cy + .10, distance];
    const lens = perspective(FIELD_OF_VIEW, aspect, Math.max(.1, distance - 1.6), distance + 2.4);
    lens[8] = -camera.x; lens[9] = -camera.y;
    const VP = multiply(lens, lookAt(eye, [0, camera.cy, 0])), M = turnY(camera.angle);
    // The shadow map covers only what the camera sees, so close views keep a fine shadow.
    const reach = Math.min(1.06, Math.max(.27, camera.half * Math.max(1, aspect) * 1.5)), middle = reach < 1.06 ? camera.cy : tall * .5;
    const LVP = multiply(orthographic(reach, reach, 2.6), lookAt([-.95, .95 + middle, .42], [0, middle, 0]));
    const own = this.shown, head = b.names.indexOf('Head'), neck = this.joint('Neck'), skull = this.joint('Head'), k = clamp(pose * 1.25 - b.jw[head] * .25), left = own ? 0 : 1 - k * k * (3 - 2 * k);
    const waking = minus(b.j0[head], b.j1[head]), moved = minus(skull, b.j1[head]), tie = b.hair.o.map((v, i) => v + moved[i] + waking[i] * left) as Vec3;
    const values: Uniforms = {
      lo: b.lo, size: minus(b.hi, b.lo), M, VP, LVP, pose: own ? easeOut(own.along) : pose, breath, eye, on, asp: aspect, nk: neck,
      front: span(time, WAKE.light) * 1.32 - .03, settle: span(time, [1, 1.5]), ho: b.hair.o, hx: b.hair.x, turn: [0, 0, skull[1] - neck[1]],
      sway: this.hair.drift('standing', this.figure, tie, camera.angle, dt, still), move: [0, 0, 0],
      b0: DARK, b1: [.115, .110, .100], spot: [.5 + camera.x / 2, .5 + camera.y / 2 + .05, .25 + .75 * easeOut(span(time, [.2, 1.3]))],
    };
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    const figure = own?.mesh ?? this.standing;
    this.intoShadowMap(() => { this.use(own ? 'shapeShadow' : 'shadow', { ...values, VP: LVP }); gl.bindVertexArray(figure.array); this.triangles('shadow'); });
    this.backdrop(w, h, values);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE); gl.depthMask(false);
    this.use('pool', values); gl.bindVertexArray(this.gym.room.array); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true); gl.disable(gl.BLEND);
    this.use(own ? 'shape' : 'body', values); gl.bindVertexArray(figure.array); this.triangles(this.listFor(camera));
    // The heart shows through the chest from the front only; the brain fills the head, so it shows from every side.
    const facing = clamp(Math.cos(camera.angle) * 2.2 - .1);
    this.organ('heart', values, this.organPlace('heart'), tall / 1.72 * (1 + .09 * beat), organs.heart * facing * (.62 + .3 * beat), HEART);
    this.organ('brain', values, this.organPlace('brain'), tall / 1.93, organs.brain * .6, BRAIN);
    this.view = multiply(VP, M);
    this.drawJoints(time, w, h, pose);
  }

  private organPlace(name: Organ): Vec3 {
    const scale = this.tall / 1.75, neck = this.joint('Neck'), skull = this.joint('Head');
    return name === 'heart' ? [.016 * scale, neck[1] - .165 * scale, neck[2] + .045 * scale] : [0, skull[1] + .093 * scale, skull[2] - .006 * scale];
  }

  private organ(name: Organ, shared: Uniforms, place: Vec3, size: number, strength: number, colours: typeof HEART) {
    if (strength < .01) return;
    const gl = this.gl, mesh = this.organs[name], values = { ...shared, hc: place, hs: mesh.scale * size, ha: strength, ...colours };
    gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.DST_COLOR, gl.ZERO);
    this.use('halo', values); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    this.use('organ', values); gl.bindVertexArray(mesh.array); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);
  }

  /** A back squat; depth runs from 0, standing, to 1, the bottom. `half` draws it on the left (0) or right (1) half, with hair of its own. */
  drawSquat(depth: number, camera: Camera, on: MuscleLight, dt: number, still: boolean, half?: 0 | 1) {
    const size = this.fit();
    if (!size) return;
    const gl = this.gl, b = this.head, lift = b.squat, { h } = size, w = half === undefined ? size.w : Math.floor(size.w / 2), left = half ? size.w - w : 0, aspect = w / h;
    const at = Math.min(.9999, Math.max(0, depth)) * (lift.poses - 1), i = Math.floor(at), pose = at - i, mesh = (this.poses ??= this.posesMade())[i], up = camera.up ?? 0;
    const distance = camera.half / Math.tan(FIELD_OF_VIEW / 2), eye: Vec3 = [0, camera.cy + Math.sin(up) * distance, Math.cos(up) * distance];
    const lens = perspective(FIELD_OF_VIEW, aspect, .25, distance + 5);
    lens[8] = -camera.x; lens[9] = -camera.y;
    const VP = multiply(lens, lookAt(eye, [0, camera.cy, 0])), LVP = multiply(orthographic(1.25, 1.25, 2.8), lookAt([-.95, 1.75, .42], [0, .8, 0]));
    const skull = b.names.indexOf('Head'), head = between(lift.joints[i][skull], lift.joints[i + 1][skull], pose), rest = b.j1[skull];
    const sway = (half ? this.otherHair : this.hair).drift('squat', this.figure, [head[0] + b.hair.o[0] - rest[0], head[1] + b.hair.o[1] - rest[1], head[2] + b.hair.o[2] - rest[2]], camera.angle, dt, still);
    if (this.figure === 'male') sway[1] *= 1.9;
    const values: Uniforms = {
      lo: lift.lo, size: minus(lift.hi, lift.lo), slo: b.lo, ssize: minus(b.hi, b.lo), M: turnY(camera.angle), VP, LVP, pose, eye, on, asp: aspect, nk: head, turn: [0, 0, 0], sway,
      front: 2, settle: 1, ho: [0, -9, 0], hx: [0, 0, 0], move: [0, 0, 0], b0: DARK, b1: [.100, .096, .088], spot: [.5, .62, 1],
    };
    const bar = [0, mix(lift.bar[i][0], lift.bar[i + 1][0], pose), mix(lift.bar[i][1], lift.bar[i + 1][1], pose)];
    const part = (program: ProgramName, shared: Uniforms, name: 'room' | 'bar') => {
      this.use(program, name === 'bar' ? { ...shared, move: bar } : shared);
      gl.bindVertexArray(this.gym[name].array); gl.drawElements(gl.TRIANGLES, this.gym[name].count, gl.UNSIGNED_SHORT, 0);
    };
    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    this.intoShadowMap(() => {
      const lit = { ...values, VP: LVP };
      this.use('liftShadow', lit); gl.bindVertexArray(mesh.array); this.triangles('shadow');
      part('propShadow', lit, 'bar');
    });
    if (half !== undefined) { gl.enable(gl.SCISSOR_TEST); gl.scissor(left, 0, w, h); }
    this.backdrop(w, h, values, left);
    part('prop', values, 'room'); part('prop', values, 'bar');
    this.use('lift', values); gl.bindVertexArray(mesh.array); this.triangles(this.listFor(camera));
    gl.disable(gl.SCISSOR_TEST);
    this.bones.style.display = 'none';
  }

  /** A point on the figure, in CSS pixels on the canvas, and how far away it is. */
  private toScreen(p: Vec3): Vec3 {
    const m = this.view, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * .5 + .5) * this.canvas.clientWidth,
      (.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * .5) * this.canvas.clientHeight, w];
  }

  /** The muscle group under a finger on the standing figure: the closest lit skin to the tap, on the side facing the viewer. */
  muscleAt(x: number, y: number): MuscleGroup | null {
    const own = this.shown, { muscle } = this.skin, { points } = this.head, places = own?.to.places ?? this.skin.places;
    const lo = own ? [0, 0, 0] : this.head.lo, scale = own ? [1, 1, 1] : this.head.hi.map((v, i) => (v - lo[i]) / 65535);
    const near: Array<{ gap: number; depth: number; muscle: number }> = [];
    let front = Infinity;
    for (let i = 0; i < points; i++) {
      const [px, py, depth] = this.toScreen([places[i * 3] * scale[0] + lo[0], places[i * 3 + 1] * scale[1] + lo[1], places[i * 3 + 2] * scale[2] + lo[2]]);
      const gap = Math.hypot(px - x, py - y);
      if (gap >= 15) continue;
      front = Math.min(front, depth);
      if (muscle[i * 2] > 60 && muscle[i * 2 + 1] < 10) near.push({ gap, depth, muscle: muscle[i * 2 + 1] });
    }
    const hit = near.filter(s => s.depth < front + .10).sort((a, b) => a.gap - b.gap)[0];
    if (!hit) return null;
    return (Object.keys(MUSCLE_GROUPS) as MuscleGroup[]).find(name => (MUSCLE_GROUPS[name] as readonly number[]).includes(hit.muscle)) ?? null;
  }

  /** The organ under a finger: the head is the brain's, and a small place on the chest the heart's. */
  organAt(x: number, y: number): Organ | null {
    const tall = Math.abs(this.toScreen([0, this.tall, 0])[1] - this.toScreen([0, 0, 0])[1]);
    return (['heart', 'brain'] as const).find(name => { const [sx, sy] = this.spot(name); return Math.hypot(x - sx, y - sy) < Math.max(name === 'heart' ? 12 : 22, tall * (name === 'heart' ? .03 : .06)); }) ?? null;
  }

  /** Where a pointer to this part ends, in CSS pixels on the canvas. */
  spot(muscle: Spot): [number, number] {
    if (muscle === 'heart' || muscle === 'brain') { const [x, y] = this.toScreen(this.organPlace(muscle)); return [x, y]; }
    const p = muscle === 'legs' ? between(this.joint('Thigh_L'), this.joint('Shin_L'), .55) : between(this.joint('Neck'), this.joint('UpperArm_L'), .74);
    const [x, y] = this.toScreen(muscle === 'legs' ? [p[0] + .03, p[1], .07] : [p[0], p[1] - .1, p[2] + .11]);
    return [x, y];
  }

  private *markPlaces(marks: readonly BodyMark[]) {
    for (const mark of marks) for (const name of mark.joints) {
      if (this.head.names.includes(name)) { const [x, y] = this.toScreen(this.joint(name)); yield { mark, x, y }; }
    }
  }
  markAt(marks: readonly BodyMark[], x: number, y: number): string | null {
    const [near] = [...this.markPlaces(marks)].map(place => ({ key: place.mark.key, gap: Math.hypot(place.x - x, place.y - y) })).sort((a, b) => a.gap - b.gap);
    return near && near.gap < 28 ? near.key : null;
  }
  /** Rings over the figure just drawn: small dots to tap, and larger rings for the chosen ones. */
  drawMarks(marks: readonly BodyMark[]) {
    const c = this.overlay, w = this.canvas.width, h = this.canvas.height;
    if (!c || !w) return;
    if (this.bones.width !== w || this.bones.height !== h) { this.bones.width = w; this.bones.height = h; }
    this.bones.style.display = ''; c.clearRect(0, 0, w, h);
    const ratio = w / this.canvas.clientWidth, tall = Math.abs(this.toScreen([0, this.tall, 0])[1] - this.toScreen([0, 0, 0])[1]);
    for (const { mark, x, y } of this.markPlaces(marks)) {
      if (mark.on && mark.glow) {
        const reach = Math.max(20, Math.min(46, tall * .075)) * ratio, heat = c.createRadialGradient(x * ratio, y * ratio, 0, x * ratio, y * ratio, reach);
        for (const [at, colour] of [[0, 'rgba(255,92,58,.95)'], [.16, 'rgba(226,48,26,.8)'], [.5, 'rgba(190,28,14,.34)'], [1, 'rgba(160,20,10,0)']] as const) heat.addColorStop(at, colour);
        c.fillStyle = heat; c.beginPath(); c.arc(x * ratio, y * ratio, reach, 0, 7); c.fill();
        continue;
      }
      c.beginPath(); c.arc(x * ratio, y * ratio, (mark.on ? Math.min(13, tall * .036) : Math.min(5, tall * .016)) * ratio, 0, 7);
      if (mark.on) { c.lineWidth = 5 * ratio; c.strokeStyle = 'rgba(10,10,10,.55)'; c.stroke(); } else { c.fillStyle = 'rgba(10,10,10,.6)'; c.fill(); }
      c.lineWidth = (mark.on ? 2.6 : 1.5) * ratio; c.strokeStyle = mark.on ? '#f1ece2' : 'rgba(241,236,226,.85)'; c.stroke();
    }
  }

  /** While waking, the joints light first and each limb reaches for the next. */
  private drawJoints(time: number, w: number, h: number, pose: number) {
    const c = this.overlay, fade = 1 - span(time, WAKE.joints), b = this.head;
    this.bones.style.display = fade > 0 && time > 0 ? '' : 'none';
    if (!c || fade <= 0 || time <= 0) return;
    if (this.bones.width !== w || this.bones.height !== h) { this.bones.width = w; this.bones.height = h; }
    c.clearRect(0, 0, w, h);
    const ratio = w / this.canvas.clientWidth, unit = h / 844, length = .13;
    const at = (name: string): [number, number] => {
      const i = b.names.indexOf(name);
      let k = clamp(pose * 1.25 - b.jw[i] * .25);
      k = k * k * (3 - 2 * k);
      const p = between(b.j0[i], b.j1[i], k);
      if (name === 'Head') p[1] += .05;
      const [x, y] = this.toScreen(p);
      return [x * ratio, y * ratio];
    };
    const starts: Record<string, number> = { Spine_Upper: 0 };
    c.lineCap = 'round';
    for (const [from, to] of LIMBS) {
      const start = starts[from];
      starts[to] = start + length * (to === 'Neck' || to === 'Head' || to.startsWith('Upper') ? .7 : .95);
      const k = easeOut(span(time, [start, starts[to] + .04]));
      if (k <= 0) continue;
      const A = at(from), B = at(to);
      c.strokeStyle = `rgba(241,236,226,${.75 * fade})`; c.lineWidth = 1.5 * unit;
      c.beginPath(); c.moveTo(...A); c.lineTo(mix(A[0], B[0], k), mix(A[1], B[1], k)); c.stroke();
    }
    for (const [name, start] of Object.entries(starts)) {
      const k = span(time, [start, start + .22]);
      if (k <= 0) continue;
      const [x, y] = at(name);
      c.fillStyle = `rgba(255,238,208,${fade})`; c.beginPath(); c.arc(x, y, 3.4 * unit * easeOut(clamp(k * 2)), 0, 7); c.fill();
      if (k < 1) { c.strokeStyle = `rgba(255,238,208,${(1 - k) * .8 * fade})`; c.lineWidth = 1.2 * unit; c.beginPath(); c.arc(x, y, (4 + 13 * easeOut(k)) * unit, 0, 7); c.stroke(); }
    }
  }
}

/** A stage that can draw these kinds of pictures at once. It gives the memory back when the signal stops it halfway. */
export async function openStage(canvas: HTMLCanvasElement, bones: HTMLCanvasElement, figure: Figure, body: Opened<FigureHead>, organs: Opened<OrganHead>,
  kinds: readonly (keyof typeof NEEDS)[], signal: AbortSignal, onLost: () => void): Promise<BodyStage> {
  const stage = new BodyStage(canvas, bones, figure, body, organs);
  let lost = false;
  stage.onLost = () => { lost = true; };
  try {
    await Promise.all(kinds.map(kind => stage.prepare(kind, signal)));
    if (signal.aborted) throw new DOMException('Closed before it opened.', 'AbortError');
    if (lost) throw new Error('The graphics chip stopped.');
    if (kinds.includes('squat')) stage.warmSquat();
  } catch (error) { stage.dispose(); throw error; }
  stage.onLost = onLost;
  return stage;
}

/** Triples padded to fours. */
function inFours(data: FigureArray): FigureArray {
  const rows = data.length / 3, out = new (data.constructor as Uint16ArrayConstructor)(rows * 4);
  for (let i = 0; i < rows; i++) { out[i * 4] = data[i * 3]; out[i * 4 + 1] = data[i * 3 + 1]; out[i * 4 + 2] = data[i * 3 + 2]; }
  return out;
}
