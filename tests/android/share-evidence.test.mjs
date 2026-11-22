import test from 'node:test';
import assert from 'node:assert/strict';
import { countChooserStarts, sharedFileCount } from './share-evidence.mjs';

const start = 'I ActivityTaskManager: START u0 {act=android.intent.action.CHOOSER cat=[android.intent.category.DEFAULT] xflg=0x4 cmp=com.android.intentresolver/.ChooserActivityLauncher (has extras)} with LAUNCH_MULTIPLE from uid 10216';

test('counts only chooser starts', () => {
  const displayed = 'I ActivityTaskManager: Displayed com.android.intentresolver/.ChooserActivityLauncher for user 0: +531ms';
  const other = 'I ActivityTaskManager: START u0 {act=android.intent.action.MAIN cmp=com.gymbroai.app/.MainActivity}';
  assert.equal(countChooserStarts([start, displayed, other].join('\n')), 1);
  assert.equal(countChooserStarts(`${start}\n${start}`), 2);
  assert.equal(countChooserStarts(''), 0);
});

test('reads the file count from the chooser heading', () => {
  assert.equal(sharedFileCount('Sharing 2 files'), 2);
  assert.equal(sharedFileCount(' Sharing 1 file '), 1);
  assert.equal(sharedFileCount('Sharing text'), null);
  assert.equal(sharedFileCount('No recommended people to share with'), null);
  assert.equal(sharedFileCount(undefined), null);
});
