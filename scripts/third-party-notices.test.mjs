// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { NOTICES, runtimePackages } from './third-party-notices.mjs';

it('credits every npm package the app ships with, at its installed version', () => {
  const lines = new Set(readFileSync(NOTICES, 'utf8').split('\n'));
  const packages = runtimePackages(JSON.parse(readFileSync('package-lock.json', 'utf8')));
  expect(packages.length).toBeGreaterThan(50);
  expect(packages.filter(({ id }) => !lines.has(id)).map(({ id }) => id), 'run node scripts/third-party-notices.mjs').toEqual([]);
});
it('ships only packages under known permissive licences', () => {
  const packages = runtimePackages(JSON.parse(readFileSync('package-lock.json', 'utf8')));
  const fine = /^(MIT|ISC|0BSD|Apache-2\.0|BSD-[23]-Clause|MIT AND ISC)$/;
  expect(packages.filter(({ license }) => !fine.test(license ?? '')).map(({ id, license }) => `${id}: ${license}`)).toEqual([]);
});
