import { drawChart, layFibres, type FibreFigure } from './fibres';

/** A figure to lay on the chart. */
export interface FibreTask { readonly head: FibreFigure; readonly places: Uint16Array; readonly muscle: Uint8Array; readonly index: Uint32Array }

addEventListener('message', ({ data: { head, places, muscle, index } }: MessageEvent<FibreTask>) => {
  const chart = drawChart(), laid = layFibres(head, places, muscle, index);
  postMessage({ chart, laid }, { transfer: [chart.buffer, laid.buffer] });
});
