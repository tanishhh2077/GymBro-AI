import { mix } from '../../src/body3d/matrix';
import type { Camera } from '../figure/stage';

/** What to show: bottom, top and half the width as shares of the figure's height, then the turn. */
export type Frame = readonly [low: number, high: number, wide: number, turn: number];
/** Where on the screen it goes: left, top, width and height as shares of the screen. */
export type Box = readonly [left: number, top: number, width: number, height: number];
/** The canvas in CSS pixels, and the visible part of its height; a phone's browser bars hide the rest. */
export interface Screen { width: number; height: number; visible: number }

export const FULL_TURN = 2 * Math.PI;
/** The same angle, a whole number of turns away, closest to another one. */
export const near = (angle: number, to: number) => angle - Math.round((angle - to) / FULL_TURN) * FULL_TURN;

/** The camera that fits a height and width in metres, around a middle height, into a box. */
export function fitCamera(tall: number, wide: number, cy: number, angle: number, up: number, [left, top, width, height]: Box, screen: Screen): Camera {
  const share = screen.visible / screen.height, scale = Math.min(height * screen.visible / tall, width * screen.width / wide);
  return { half: screen.height / 2 / scale, cy, x: (left + width / 2) * 2 - 1, y: 1 - (top + height / 2) * share * 2, angle, up };
}
export const frameBody = ([low, high, wide, turn]: Frame, tall: number, box: Box, screen: Screen): Camera =>
  fitCamera((high - low) * tall, 2 * wide * tall, (low + high) / 2 * tall, turn, .05, box, screen);

/** Part of the way from one camera to another. Size changes by a steady ratio, so a zoom feels even. */
export function mixCamera(a: Camera, b: Camera, k: number): Camera {
  return { half: Math.exp(mix(Math.log(a.half), Math.log(b.half), k)), cy: mix(a.cy, b.cy, k), x: mix(a.x, b.x, k), y: mix(a.y, b.y, k), angle: mix(a.angle, near(b.angle, a.angle), k), up: mix(a.up, b.up, k) };
}
