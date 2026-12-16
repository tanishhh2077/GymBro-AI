import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { WeightText } from './trainingDetail';

// Set tables at 360 px with Larger text split "10000 lb" into "10000" and "lb" on separate lines.
it('keeps each number with its unit, while "assist" may still wrap', () => {
  const text = (weight: number, bodyweight = false) => {
    const host = document.createElement('div');
    host.innerHTML = renderToStaticMarkup(<WeightText weight={weight} unit="lb" bodyweight={bodyweight} />);
    return host.textContent;
  };
  expect(text(10000)).toBe('10000\u00a0lb≈\u00a04536\u00a0kg');
  expect(text(-122.5, true)).toBe('−122.5\u00a0lb assist≈\u00a0−55.5\u00a0kg assist');
  expect(text(0, true)).toBe('Bodyweight');
});
