// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const read = (name) => readFileSync(fileURLToPath(new URL(`../.github/workflows/${name}`, import.meta.url)), 'utf8');
const triggers = (workflow) => workflow.slice(workflow.indexOf('\non:'), workflow.indexOf('\npermissions:'));

// A Mac minute costs ten times a Linux one, so a merge must not start Mac jobs by itself.
it('builds the phone apps only when asked, one kind at a time unless all are wanted', () => {
  const workflow = read('mobile-builds.yml');
  expect(triggers(workflow)).not.toMatch(/push:|pull_request|schedule:/);
  expect(triggers(workflow)).toMatch(/default: iphone\n/);
  for (const [job, kind] of [['android', 'android'], ['ios', 'simulator'], ['ios-device', 'iphone']]) {
    expect(workflow).toContain(`\n  ${job}:\n    if: inputs.build == 'all' || inputs.build == '${kind}'\n`);
  }
});

it('checks master after a merge, and runs the browser suite when asked', () => {
  const workflow = read('browser-checks.yml');
  expect(triggers(workflow)).toMatch(/push:\n {4}branches: \[master\]/);
  expect(triggers(workflow)).toMatch(/workflow_dispatch:/);
  for (const command of ['npm test', 'npm run lint', 'npm run build']) expect(workflow).toContain(`      - run: ${command}\n`);
  for (const command of ['npx playwright install --with-deps chromium', 'npm run test:browser']) {
    expect(workflow).toContain(`      - if: github.event_name == 'workflow_dispatch'\n        run: ${command}\n`);
  }
});
