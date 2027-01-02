/** Choices about Build your body on this device. No measurement is kept here; those are in the body log. */
export interface ShapeChoices { /** Said they are 18 or over, and has read the note. */ readonly ok: boolean; /** Shows the sculpted figure instead. */ readonly hidden: boolean; /** Asked to see body fat. */ readonly fat: boolean }
export const shapeKey = (scope: string) => `gymbro-shape-v1:${scope}`;
const NONE: ShapeChoices = { ok: false, hidden: false, fat: false };

export function shapeChoices(scope: string): ShapeChoices {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(shapeKey(scope)) ?? 'null');
    if (!saved || typeof saved !== 'object') return NONE;
    const has = (key: keyof ShapeChoices) => (saved as Record<string, unknown>)[key] === true;
    return { ok: has('ok'), hidden: has('hidden'), fat: has('fat') };
  } catch { return NONE; }
}
export function rememberShape(scope: string, choices: ShapeChoices) { try { window.localStorage.setItem(shapeKey(scope), JSON.stringify(choices)); } catch { /* It is asked again next time. */ } }
