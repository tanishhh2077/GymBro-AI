import type { Figure, Vec3 } from '../../src/body3d/figureFile';
import { HairSpring } from '../../src/body3d/hair';
import { lookAt, mix, multiply, orthographic, perspective, turnY, type Mat4 } from '../../src/body3d/matrix';
import type { Body, Lift } from './files';
import { CHART } from '../../src/body3d/fibres';
import { GRAIN_SIZE, makeGrain } from './grain';
import { buildIron, type IronPart } from './iron';
import * as shaders from './shaders';

/**
 * What the camera sees: half the height of the frame in metres, the height it looks at, where the middle sits (-1 to 1),
 * the turn, and how far it looks down. distance is only for a frame cut out of a larger one.
 */
export interface Camera { half: number; cy: number; x: number; y: number; angle: number; up: number; distance?: number }
export interface Pose {
  /** How strongly each of the ten muscle numbers is lit, 0 to 1. */
  on: Float32Array<ArrayBuffer>;
  /** How far the head turns sideways and down, in radians. */
  turn: readonly [number, number];
  /** Where the main light stands. */
  light: Vec3;
  breath: number;
  /** How dark the shadow on the floor is, 0 to 1. */
  floor: number;
}

type Uniforms = Record<string, number | readonly number[] | Float32Array>;
interface Program { program: WebGLProgram; uniforms: { name: string; at: WebGLUniformLocation; type: number; size: number }[] }
interface Mesh { array: WebGLVertexArrayObject; count: number }

const TAN = Math.tan(.21), LIFT_LIGHT: Vec3 = [-.95, .95, .42];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const between = (a: Vec3, b: Vec3, k: number): Vec3 => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];
const unit = (v: Vec3): Vec3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export const jointOf = (body: Body, name: string): Vec3 => body.head.j1[body.head.names.indexOf(name)];
/** The figure's height in metres. */
export const tallOf = (body: Body) => jointOf(body, 'Head')[1] + .15;
/** Which two key poses a depth of 0 to 1 falls between, and how far. */
export function keyPoses(lift: Lift, depth: number) {
  const at = Math.min(.9999, Math.max(0, depth)) * (lift.head.k - 1), i = Math.floor(at);
  return { i, k: at - i };
}
/** Where a joint is at this depth of a lift. */
export function liftJoint(lift: Lift, depth: number, name: string): Vec3 {
  const { i, k } = keyPoses(lift, depth), at = lift.head.names.indexOf(name);
  return between(lift.head.j[i][at], lift.head.j[i + 1][at], k);
}

/** Draws the page's figures with WebGL 2. */
export class FigureStage {
  onLost?: () => void;
  /** Share of full sharpness to draw at, lowered on slow machines. */
  ease = 1;
  /** Seconds since the last picture, for the hair. */
  dt = 1;
  /** No swinging hair for people who ask for less motion. */
  still = false;
  private gl: WebGL2RenderingContext;
  private programs: Record<'standing' | 'standingDepth' | 'lifting' | 'liftingDepth' | 'iron' | 'ironDepth', Program>;
  private iron: Record<IronPart, Mesh>;
  private meshes = new Map<string, Mesh>();
  private fibred = new Set<Mesh>();
  private sent = new Map<ArrayBufferView, WebGLBuffer>();
  private shadowMap: WebGLTexture;
  private shadowFrame: WebGLFramebuffer;
  private shadowSize = window.innerWidth <= 800 ? 1024 : 1536;
  private hair = new HairSpring();
  private view: Mat4 = new Float32Array(16);
  private charted = false;
  private lost = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL 2 did not start.');
    this.gl = gl;
    const s = shaders;
    this.programs = {
      standing: this.program(s.STANDING, s.SURFACE), standingDepth: this.program(s.STANDING, s.DEPTH),
      lifting: this.program(s.LIFTING, s.SURFACE), liftingDepth: this.program(s.LIFTING, s.DEPTH),
      iron: this.program(s.IRON, s.IRON_SURFACE), ironDepth: this.program(s.IRON, s.DEPTH),
    };
    const parts = buildIron(), made = (part: IronPart): Mesh => {
      const o = parts[part];
      return this.mesh(() => { [o.places, o.normals, o.colours].forEach((v, at) => this.attribute(at, new Float32Array(v), 3)); this.corners(new Uint32Array(o.corners)); return o.corners.length; });
    };
    this.iron = { floor: made('floor'), bar: made('bar'), pad: made('pad') };
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, GRAIN_SIZE, GRAIN_SIZE, GRAIN_SIZE, 0, gl.RGBA, gl.UNSIGNED_BYTE, makeGrain());
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.generateMipmap(gl.TEXTURE_3D);
    this.chartOf(1, 1, 1, new Float32Array(4));
    this.shadowMap = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.shadowFrame = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowMap, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    canvas.addEventListener('webglcontextlost', event => { event.preventDefault(); this.lost = true; this.onLost?.(); });
  }

  private program(vertex: string, fragment: string): Program {
    const gl = this.gl, program = gl.createProgram();
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error('The graphics chip stopped.');
      gl.shaderSource(shader, source); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'A drawing program failed.');
      gl.attachShader(program, shader); gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? 'A drawing program failed.');
    const uniforms: Program['uniforms'] = [];
    for (let i = 0; i < (gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number); i++) {
      const info = gl.getActiveUniform(program, i), at = info && gl.getUniformLocation(program, info.name);
      if (info && at) uniforms.push({ name: info.name.replace('[0]', ''), at, type: info.type, size: info.size });
    }
    return { program, uniforms };
  }
  private use({ program, uniforms }: Program, values: Uniforms) {
    const gl = this.gl;
    gl.useProgram(program);
    for (const { name, at, type, size } of uniforms) {
      const value = values[name];
      if (type === gl.SAMPLER_2D_SHADOW) gl.uniform1i(at, 0);
      else if (type === gl.SAMPLER_3D) gl.uniform1i(at, 1);
      else if (type === gl.SAMPLER_2D_ARRAY) gl.uniform1i(at, 2);
      else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(at, false, value as Mat4);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value as number[]);
      else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value as number[]);
      else if (size > 1) gl.uniform1fv(at, value as Float32Array);
      else gl.uniform1f(at, value as number);
    }
  }

  /** How the fibers run. Until it is here an empty one stands in, and lit muscles are plain red. */
  setChart(chart: Float32Array<ArrayBuffer>) {
    if (this.charted) return;
    this.charted = true;
    this.chartOf(CHART.wide, CHART.high, CHART.sheets, chart);
  }
  private chartOf(wide: number, high: number, sheets: number, data: Float32Array<ArrayBuffer>) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, gl.createTexture());
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA16F, wide, high, sheets, 0, gl.RGBA, gl.FLOAT, data);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, k, v);
    gl.activeTexture(gl.TEXTURE0);
  }

  private mesh(fill: () => number): Mesh {
    const gl = this.gl, array = gl.createVertexArray();
    gl.bindVertexArray(array);
    const count = fill();
    gl.bindVertexArray(null);
    return { array, count };
  }
  /** Each array is sent to the chip once, however many poses share it. */
  private send(target: number, data: ArrayBufferView<ArrayBuffer>) {
    const gl = this.gl, known = this.sent.get(data), buffer = known ?? gl.createBuffer();
    gl.bindBuffer(target, buffer);
    if (!known) { gl.bufferData(target, data, gl.STATIC_DRAW); this.sent.set(data, buffer); }
  }
  private attribute(at: number, data: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint8Array<ArrayBuffer> | Int8Array<ArrayBuffer>, size: number) {
    const gl = this.gl;
    this.send(gl.ARRAY_BUFFER, data);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, size, data instanceof Float32Array ? gl.FLOAT : data instanceof Uint16Array ? gl.UNSIGNED_SHORT : data instanceof Uint8Array ? gl.UNSIGNED_BYTE : gl.BYTE, true, 0, 0);
  }
  private corners(data: Uint32Array<ArrayBuffer>) { this.send(this.gl.ELEMENT_ARRAY_BUFFER, data); }
  private skin(key: string, body: Body, fill: () => void): Mesh {
    let mesh = this.meshes.get(key);
    if (!mesh) {
      mesh = this.mesh(() => { fill(); this.attribute(4, body.skin, 3); this.attribute(6, body.muscle, 2); this.attribute(7, body.blend, 2); this.corners(body.index); return body.index.length; });
      this.meshes.set(key, mesh);
    }
    // The fibers arrive a moment after the figure.
    if (body.fibres && !this.fibred.has(mesh)) {
      this.gl.bindVertexArray(mesh.array); this.attribute(8, body.fibres, 4); this.gl.bindVertexArray(null);
      this.fibred.add(mesh);
    }
    return mesh;
  }

  /** Fits the canvas to its box; null when there is nothing to draw on. */
  private fit() {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight;
    if (!width || !height || this.lost) return null;
    const sharp = this.ease * Math.min(2, Math.max(window.devicePixelRatio || 1, 1), Math.sqrt(5.5e6 / (width * height)));
    const w = Math.round(width * sharp), h = Math.round(height * sharp);
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    return { w, h };
  }
  private cameraFor(camera: Camera, aspect: number, near: number) {
    const distance = camera.distance ?? camera.half / TAN, eye: Vec3 = [0, camera.cy + Math.sin(camera.up) * distance, Math.cos(camera.up) * distance];
    const lens = perspective(2 * Math.atan(camera.half / distance), aspect, Math.max(.1, distance - near), distance + 5);
    lens[8] = -camera.x; lens[9] = -camera.y;
    return { eye, VP: multiply(lens, lookAt(eye, [0, camera.cy, 0])), M: turnY(camera.angle) };
  }
  private triangles(mesh: Mesh) { const gl = this.gl; gl.bindVertexArray(mesh.array); gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_INT, 0); }

  /** Shadow first, then the floor and iron, then the figure. */
  private paint(size: { w: number; h: number }, body: Mesh, which: 'standing' | 'lifting', values: Uniforms, iron: readonly (readonly [IronPart, Vec3])[]) {
    const gl = this.gl, solid = (program: Program, shared: Uniforms, parts: typeof iron) => { for (const [part, move] of parts) { this.use(program, { ...shared, move }); this.triangles(this.iron[part]); } };
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFrame); gl.viewport(0, 0, this.shadowSize, this.shadowSize); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, null);
    const fromLight = { ...values, VP: values.LVP };
    this.use(this.programs[`${which}Depth`], fromLight); this.triangles(body); solid(this.programs.ironDepth, fromLight, iron);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size.w, size.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    solid(this.programs.iron, values, [['floor', [0, 0, 0]]]);
    gl.disable(gl.BLEND);
    solid(this.programs.iron, values, iron);
    this.use(this.programs[which], values); this.triangles(body);
    gl.bindVertexArray(null);
    this.view = multiply(values.VP as Mat4, values.M as Mat4);
  }

  drawStanding(figure: Figure, body: Body, camera: Camera, pose: Pose) {
    const size = this.fit();
    if (!size) return;
    const { head } = body, aspect = size.w / size.h, { eye, VP, M } = this.cameraFor(camera, aspect, 1.6);
    const mesh = this.skin(figure, body, () => { this.attribute(1, body.places, 3); this.attribute(3, body.normals, 3); });
    const neck = jointOf(body, 'Neck'), key = unit(pose.light);
    // A close camera gets a tighter, sharper shadow.
    const reach = Math.min(1.06, Math.max(.27, camera.half * Math.max(1, aspect) * 1.5)), middle: Vec3 = [0, reach < 1.06 ? camera.cy : tallOf(body) * .5, 0];
    const LVP = multiply(orthographic(reach, reach, 2.6), lookAt([key[0] * 1.4, middle[1] + key[1] * 1.4, key[2] * 1.4], middle));
    this.paint(size, mesh, 'standing', {
      lo: head.lo, size: minus(head.hi, head.lo), M, VP, LVP, eye, key, on: pose.on, breath: pose.breath, turn: pose.turn, nk: neck, nd: jointOf(body, 'Head')[1] - neck[1],
      sway: this.hair.drift(figure, figure, head.hair.o, camera.angle + pose.turn[0], this.dt, this.still), ho: head.hair.o, hx: head.hair.x, floorShade: pose.floor,
    }, []);
  }

  drawLift(figure: Figure, name: string, body: Body, lift: Lift, depth: number, camera: Camera, on: Pose['on']) {
    const size = this.fit();
    if (!size) return;
    const { head } = lift, { i, k } = keyPoses(lift, depth), { eye, VP, M } = this.cameraFor(camera, size.w / size.h, 1e3);
    const mesh = this.skin(`${figure} ${name} ${i}`, body, () => {
      this.attribute(0, lift.places[i], 3); this.attribute(1, lift.places[i + 1], 3); this.attribute(2, lift.normals[i], 3); this.attribute(3, lift.normals[i + 1], 3); this.attribute(5, body.places, 3);
    });
    const skull = liftJoint(lift, depth, 'Head'), standing = jointOf(body, 'Head'), { o } = body.head.hair;
    const bar: Vec3 = [0, mix(head.bar[i][0], head.bar[i + 1][0], k), mix(head.bar[i][1], head.bar[i + 1][1], k)];
    this.paint(size, mesh, 'lifting', {
      lo: head.lo, size: minus(head.hi, head.lo), lo5: body.head.lo, size5: minus(body.head.hi, body.head.lo), pose: k, M, VP, eye, key: unit(LIFT_LIGHT), on, nk: skull,
      LVP: multiply(orthographic(1.25, 1.25, 2.8), lookAt([-.95, 1.75, .42], [0, .8, 0])), ho: o, hx: body.head.hair.x, floorShade: 1,
      sway: this.hair.drift(`${figure} ${name}`, figure, [skull[0] + o[0] - standing[0], skull[1] + o[1] - standing[1], skull[2] + o[2] - standing[2]], camera.angle, this.dt, this.still),
    }, [['bar', bar], ...head.pad ? [['pad', [0, head.pad[2], head.pad[0]]] satisfies [IronPart, Vec3]] : []]);
  }

  /** Where a point of the figure is on the page, in the canvas's CSS pixels, and how far away. */
  place([x, y, z]: Vec3): [x: number, y: number, far: number] {
    const m = this.view, w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * .5 + .5) * this.canvas.clientWidth, (.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * .5) * this.canvas.clientHeight, w];
  }
  /** The muscle number under a finger: the nearest skin to the viewer around the tap. 0 when there is none. */
  muscleAt(x: number, y: number, body: Body): number {
    const { lo, hi } = body.head, p = body.places, s = [0, 1, 2].map(a => (hi[a] - lo[a]) / 65535), found: { off: number; far: number; muscle: number }[] = [];
    let nearest = Infinity;
    for (let i = 0; i < body.head.n; i++) {
      const [px, py, far] = this.place([p[i * 3] * s[0] + lo[0], p[i * 3 + 1] * s[1] + lo[1], p[i * 3 + 2] * s[2] + lo[2]]), off = Math.hypot(px - x, py - y);
      if (off >= 16) continue;
      nearest = Math.min(nearest, far);
      const muscle = body.muscle[i * 2 + 1];
      if (muscle && muscle < 10 && body.muscle[i * 2] > 20) found.push({ off, far, muscle });
    }
    return found.filter(f => f.far < nearest + .10).sort((a, b) => a.off - b.off)[0]?.muscle ?? 0;
  }
}
