import { CHART, drawSheet, layFibres, type FibreFigure } from './fibres';

/** Sheets of the chart to draw, or a figure to lay on it. */
export type FibreTask = { readonly sheets: readonly number[] } |
  { readonly head: FibreFigure; readonly places: Uint16Array; readonly muscle: Uint8Array; readonly index: Uint32Array };

addEventListener('message', ({ data }: MessageEvent<FibreTask>) => {
  let done: Float32Array<ArrayBuffer>;
  if ('sheets' in data) {
    const size = CHART.wide * CHART.high * 4;
    done = new Float32Array(size * data.sheets.length);
    data.sheets.forEach((sheet, i) => drawSheet(sheet, done.subarray(i * size, (i + 1) * size)));
  } else done = layFibres(data.head, data.places, data.muscle, data.index);
  postMessage(done, { transfer: [done.buffer] });
});
