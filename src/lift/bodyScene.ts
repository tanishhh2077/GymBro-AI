import type { BodyMark, Organ } from '@/body3d/stage';
import type { FrameName, PairLight } from '@/body3d/bodyView';
import { groupsOf, lightsFor } from '@/core/liftPlan';

/** What the figure shows on the current screen. */
export interface BodyScene { readonly frame: FrameName; readonly lights: readonly number[]; /** Joints to ring. */ readonly marks?: readonly BodyMark[]; /** The heart and the brain, shown through the body. */ readonly organs?: readonly Organ[];
  /** How bright the light on the figure is, 0 to 1. Without it the light is as usual. */ readonly light?: number;
  /** Two figures side by side, and how strongly each one's muscles light. */ readonly pair?: PairLight }
export const WHOLE_BODY: BodyScene = { frame: 'all', lights: [] };

/** The view that shows the muscles these exercises train. */
export function sceneFor(exercises: readonly { readonly name: string }[]): BodyScene {
  const groups = groupsOf(exercises), lights = [...new Set(exercises.flatMap(exercise => lightsFor(exercise.name)))];
  const legs = groups.includes('legs');
  const frame = !groups.length ? 'all' : groups.length === 1 && groups[0] !== 'back' ? groups[0] === 'legs' && !lights.includes(1) ? 'legsBack' : groups[0]
    : legs ? 'all' : groups.includes('back') && !groups.includes('chest') ? 'back' : 'arms';
  return { frame, lights };
}
