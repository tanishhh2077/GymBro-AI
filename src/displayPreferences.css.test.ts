// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');

it('scales the root font size for the Large and Larger text sizes', () => {
  expect(css).toMatch(/html\[data-text-size="large"\]\s*\{\s*font-size:\s*112\.5%/);
  expect(css).toMatch(/html\[data-text-size="larger"\]\s*\{\s*font-size:\s*125%/);
});
it('removes animation and transition time when the system asks for reduced motion', () => {
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  expect(block).toContain('animation-duration: 0.01ms !important');
  expect(block).toContain('transition-duration: 0.01ms !important');
});
it('sizes text in rem so the Large and Larger settings scale every label', () => {
  // A pixel font size ignores the root size, so that label stays small at Larger.
  const sources = readdirSync(new URL('./', import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
  const fixed = sources.flatMap(name => {
    const text = readFileSync(new URL(`./${name.split('\\').join('/')}`, import.meta.url), 'utf8');
    return [...text.matchAll(/text-\[\d+(?:\.\d+)?px\]/g)].map(match => `${name}: ${match[0]}`);
  });
  expect(fixed).toEqual([]);
});
it('keeps pressed controls still when the system asks for reduced motion', () => {
  // .btn's press-in is undone in index.css; a component's own press-in utility must wait for motion-safe.
  const sources = readdirSync(new URL('./', import.meta.url), { recursive: true, encoding: 'utf8' })
    .filter(name => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name));
  const moving = sources.flatMap(name => {
    const text = readFileSync(new URL(`./${name.split('\\').join('/')}`, import.meta.url), 'utf8');
    return [...text.matchAll(/(\S*)active:(?:-?translate|scale|rotate)[\w-]*/g)]
      .filter(match => !match[1].includes('motion-safe:')).map(match => `${name}: ${match[0]}`);
  });
  expect(moving).toEqual([]);
});
