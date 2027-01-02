import type { Figure } from '../figureFile';

/**
 * What a body of one height and weight usually measures, and how a measurement someone gives changes the guess for the
 * ones they don't. Fitted to the US Army's 2012 body survey, ANSUR II (4,082 men and 1,986 women). Soldiers are fitter
 * than most people, so very heavy bodies are a stretch beyond the data. The survey measured arms flexed and the app asks
 * for relaxed arms, so upper arms are taken as 7% smaller and forearms as 3% smaller: an assumption, not the survey's.
 * Lengths are in centimetres and weight in kilograms.
 */
export const TAPES = ['neck', 'shoulders', 'chest', 'arm', 'forearm', 'waist', 'hips', 'thigh', 'calf'] as const;
export type Tape = typeof TAPES[number];
export type TapeValues = Record<Tape, number>;
/** What a tape reads later against now, as a factor; tapes left out stay as they are. */
export type Growth = Readonly<Partial<TapeValues>>;
export type Measures = { height: number; weight: number } & Partial<TapeValues>;

/** Average, how it grows with weight and with height (as powers), and how far people of one height and weight differ (as a share). */
type Norm = readonly [average: number, byWeight: number, byHeight: number, spread: number];
/** `together` is how the differences go together: each tape against the ones before it in TAPES. */
interface Survey { height: number; weight: number; tapes: Record<Tape, Norm>; together: readonly (readonly number[])[] }
const SURVEY: Record<Figure, Survey> = {
  male: { height: 175.6, weight: 85.5,
    tapes: { neck: [39.9, .35, -.38, .037], shoulders: [118.1, .28, -.03, .027], chest: [106.2, .51, -.49, .03], arm: [33.4, .55, -.63, .051], forearm: [30.1, .37, -.19, .041],
      waist: [94.3, .73, -.82, .047], hips: [102.3, .45, -.25, .025], thigh: [62.7, .57, -.54, .035], calf: [39.3, .42, -.31, .04] },
    together: [[], [.24], [.13, .31], [.08, .34, .01], [.24, .33, -.03, .64], [-.04, -.31, .21, -.46, -.44], [-.28, -.25, -.29, -.24, -.3, .15], [-.34, -.17, -.43, .04, -.11, -.16, .57], [-.18, -.1, -.31, .01, .1, -.32, -.01, .11]] },
  female: { height: 162.8, weight: 67.8,
    tapes: { neck: [33, .3, -.23, .036], shoulders: [103, .26, .06, .028], chest: [94.9, .52, -.57, .044], arm: [28.5, .63, -.75, .045], forearm: [25.7, .38, -.21, .039],
      waist: [86.3, .72, -.9, .055], hips: [102.4, .46, -.3, .028], thigh: [61.8, .58, -.54, .036], calf: [37.4, .41, -.24, .045] },
    together: [[], [.24], [.19, .14], [.06, .06, -.09], [.21, .17, -.15, .5], [.09, -.03, .37, -.12, -.22], [-.31, -.31, -.22, -.16, -.24, .02], [-.36, -.22, -.44, .01, -.09, -.2, .61], [-.24, -.17, -.42, .03, .17, -.46, -.05, .12]] },
};

/** The average man or woman in the survey. */
export const averageBody = (figure: Figure): Measures => ({ height: SURVEY[figure].height, weight: SURVEY[figure].weight });

function solveLinear(matrix: number[][], right: number[]): number[] {
  const n = right.length, rows = matrix.map((row, i) => [...row, right[i]]), x = Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    let pivot = i;
    for (let k = i + 1; k < n; k++) if (Math.abs(rows[k][i]) > Math.abs(rows[pivot][i])) pivot = k;
    [rows[i], rows[pivot]] = [rows[pivot], rows[i]];
    for (let k = i + 1; k < n; k++) { const f = rows[k][i] / rows[i][i]; for (let j = i; j <= n; j++) rows[k][j] -= f * rows[i][j]; }
  }
  for (let i = n - 1; i >= 0; i--) { let sum = rows[i][n]; for (let k = i + 1; k < n; k++) sum -= rows[i][k] * x[k]; x[i] = sum / rows[i][i]; }
  return x;
}
const perTape = (value: (tape: Tape) => number) => Object.fromEntries(TAPES.map(tape => [tape, value(tape)])) as TapeValues;

/** Every tape: the given ones as they are and the rest estimated. `usual` and `spread` describe people of this height and weight. */
export function expectTapes(figure: Figure, { height, weight, ...given }: Measures): { all: TapeValues; usual: TapeValues; spread: TapeValues } {
  const survey = SURVEY[figure], tall = Math.log(height / survey.height), heavy = Math.log(weight / survey.weight);
  const usual = perTape(t => survey.tapes[t][0] * Math.exp(survey.tapes[t][1] * heavy + survey.tapes[t][2] * tall)), spread = perTape(t => survey.tapes[t][3]);
  const shared = (a: Tape, b: Tape) => {
    const i = TAPES.indexOf(a), j = TAPES.indexOf(b);
    return spread[a] * spread[b] * (i === j ? 1 : survey.together[Math.max(i, j)][Math.min(i, j)]);
  };
  const known = TAPES.filter(t => given[t]);
  const pull = solveLinear(known.map(a => known.map(b => shared(a, b))), known.map(t => Math.max(-3.5 * spread[t], Math.min(3.5 * spread[t], Math.log((given[t] ?? 1) / usual[t])))));
  return { all: perTape(t => given[t] || usual[t] * Math.exp(known.reduce((sum, a, i) => sum + shared(t, a) * pull[i], 0))), usual, spread };
}

/** The US Navy's tape method, from neck, waist and height, and hips for women. It is typically off by about 4 points. */
export function bodyFat(figure: Figure, height: number, { neck, hips }: Pick<TapeValues, 'neck' | 'hips'>, waist: number): number {
  const share = figure === 'male' ? 495 / (1.0324 - .19077 * Math.log10(Math.max(12, waist - neck)) + .15456 * Math.log10(height)) - 450
    : 495 / (1.29579 - .35004 * Math.log10(Math.max(50, waist + hips - neck)) + .221 * Math.log10(height)) - 450;
  return Math.max(figure === 'male' ? 4 : 11, Math.min(58, share));
}

/**
 * The figure doesn't get thinner than the leanest people in the survey, about 17 kilograms per square metre of height.
 * It follows a body; it is not there to picture a smaller one. `held` is true when it stepped in.
 */
export function notThinner(figure: Figure, { height, weight, ...given }: Measures): { measures: Measures; held: boolean } {
  const least = 17 * (height / 100) ** 2, { usual, spread } = expectTapes(figure, { height, weight: least });
  const measures: Measures = { height, weight: Math.max(weight, least) };
  let held = weight < least;
  for (const tape of TAPES) {
    const value = given[tape], low = usual[tape] * Math.exp(-2.5 * spread[tape]);
    if (!value) continue;
    measures[tape] = Math.max(value, low);
    if (value < low) held = true;
  }
  return { measures, held };
}
