// @vitest-environment node
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { openFigure, type FigureHead, type Opened, type OrganHead } from './figureFile';
import { openStage } from './stage';

const packed = (name: string) => { const file = readFileSync(`public/models/body/${name}.body`); return new Uint8Array(file).buffer; };
let organs: Opened<OrganHead>;
beforeAll(async () => { vi.stubGlobal('window', { devicePixelRatio: 2 }); organs = await openFigure<OrganHead>(packed('organs')); });
afterAll(() => { vi.unstubAllGlobals(); });

/** A graphics chip that says yes to everything and counts what it is asked. */
function chip(answer: (ask: string) => unknown = () => true) {
  const calls: Record<string, number> = {};
  const gl = new Proxy({} as Record<string, unknown>, { get: (known, name: string) => known[name] ??= /^[A-Z]/.test(name) ? name : (...given: unknown[]) => {
    calls[name] = (calls[name] ?? 0) + 1;
    if (name === 'getProgramParameter') return given[1] === 'ACTIVE_UNIFORMS' ? 0 : answer(given[1] as string);
    if (name === 'getExtension') return given[0] === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: 'DONE' } : given[0] === 'WEBGL_lose_context' ? { loseContext: () => { calls.released = (calls.released ?? 0) + 1; } } : null;
    if (name === 'getParameter') return 16;
    if (name === 'isContextLost') return false;
    if (name === 'checkFramebufferStatus') return 'FRAMEBUFFER_COMPLETE';
    return {};
  } });
  const canvas = { width: 0, height: 0, clientWidth: 390, clientHeight: 844, style: {}, getContext: (kind: string) => kind === 'webgl2' ? gl : null, addEventListener: () => {}, removeEventListener: () => {} } as unknown as HTMLCanvasElement;
  return { calls, canvas };
}
const open = (canvas: HTMLCanvasElement, body: Opened<FigureHead>, kinds: Parameters<typeof openStage>[5], signal = new AbortController().signal) =>
  openStage(canvas, canvas, 'male', body, organs, kinds, signal, () => {});

it('opens a standing figure without the squat, which Home never shows', async () => {
  const body = await openFigure<FigureHead>(packed('male')), read = new Set<string>();
  const arrays = new Proxy(body.arrays, { get: (all, name: string) => { read.add(name); return all[name]; } });
  const { calls, canvas } = chip();
  await open(canvas, { ...body, arrays }, ['standing']);
  expect(calls.createProgram).toBe(6);
  expect(calls.drawElements).toBeUndefined();
  expect([...read].filter(name => /^s[pn]\d/.test(name))).toEqual([]);
});

it('gets the squat ready where a screen shows it, and only what it needs', async () => {
  const { calls, canvas } = chip();
  await open(canvas, await openFigure<FigureHead>(packed('male')), ['squat']);
  expect(calls.createProgram).toBe(5);
  expect(calls.drawElements).toBeGreaterThan(0);
});

it('gives the chip its memory back when the screen closes first', async () => {
  const stop = new AbortController(), { calls, canvas } = chip(ask => ask !== 'DONE');
  vi.stubGlobal('requestAnimationFrame', (next: () => void) => { stop.abort(); queueMicrotask(next); return 1; });
  await expect(open(canvas, await openFigure<FigureHead>(packed('male')), ['standing'], stop.signal)).rejects.toThrow('Closed');
  expect(calls.released).toBe(1);
});

it('says so when the chip refuses a program', async () => {
  const { canvas } = chip(ask => ask !== 'LINK_STATUS');
  await expect(open(canvas, await openFigure<FigureHead>(packed('male')), ['standing'])).rejects.toThrow();
});
