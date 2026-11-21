// @vitest-environment node
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  MARK_EVENTS,
  checkMarks,
  marksToCsv,
  sortMarks,
  type AnnotationMeta,
  type Mark,
  type MarkEvent,
  type MarkIssue,
} from './annotationMarks';

const META: AnnotationMeta = {
  recordingId: 'syn-app-r1',
  annotatorId: 'syn-app-annotator',
  rubricVersion: 'draft-synthetic-0',
  consentRef: 'fixture-consent-not-real',
  blind: true,
  modelAssisted: false,
};

let nextId = 0;
function m(time: number, event: MarkEvent, note?: string): Mark {
  nextId += 1;
  return note === undefined ? { id: `m${nextId}`, time, event } : { id: `m${nextId}`, time, event, note };
}

function issuesOf(marks: Mark[], duration = 10, meta = META): MarkIssue[] {
  const result = checkMarks(marks, duration, meta);
  if (result.ok) throw new Error('expected issues, got a valid annotation');
  return result.issues;
}

describe('sortMarks', () => {
  it('orders by time and keeps the given order for equal times', () => {
    const a = m(2, 'rep_end');
    const b = m(2, 'rep_start');
    const c = m(1, 'bottom');
    expect(sortMarks([a, b, c]).map((x) => x.id)).toEqual([c.id, a.id, b.id]);
    expect(sortMarks([b, a, c]).map((x) => x.id)).toEqual([c.id, b.id, a.id]);
  });

  it('puts non-finite times last without disturbing the rest', () => {
    const bad = m(Number.NaN, 'rep_start');
    const x = m(3, 'rep_end');
    const y = m(1, 'rep_start');
    expect(sortMarks([bad, x, y]).map((k) => k.id)).toEqual([y.id, x.id, bad.id]);
  });
});

describe('checkMarks: valid labels', () => {
  it('builds the annotation file the offline parser expects', () => {
    const result = checkMarks(
      [m(1, 'rep_start'), m(1.5, 'bottom'), m(2, 'rep_end'), m(2, 'rep_start'), m(2.6, 'bottom_unobservable'),
        m(3.1, 'rep_end'), m(4, 'unknown_start', '  bar hides the elbow  '), m(4.5, 'unknown_end'),
        m(5, 'unknown_start', '   '), m(5.5, 'unknown_end')],
      10, META,
    );
    expect(result).toEqual({
      ok: true,
      annotation: {
        format: 'gymbro.annotation', version: 1, recordingId: 'syn-app-r1', annotatorId: 'syn-app-annotator',
        rubricVersion: 'draft-synthetic-0',
        provenance: { kind: 'consented-private', source: 'GymBro AI app labeling v1', consentRef: 'fixture-consent-not-real' },
        blind: true, modelAssisted: false,
        coverage: { start: 0, end: 10 },
        // A touching rep (2 to 2) is allowed; an unobservable bottom is null, never omitted.
        repetitions: [{ start: 1, bottom: 1.5, end: 2 }, { start: 2, bottom: null, end: 3.1 }],
        // The note is trimmed into a reason; a blank note leaves no reason key.
        unknown: [{ start: 4, end: 4.5, reason: 'bar hides the elbow' }, { start: 5, end: 5.5 }],
      },
    });
  });

  it('accepts marks given out of order and an empty list', () => {
    const result = checkMarks([m(2, 'rep_end'), m(1.5, 'bottom'), m(1, 'rep_start')], 3, META);
    expect(result.ok && result.annotation.repetitions).toEqual([{ start: 1, bottom: 1.5, end: 2 }]);
    const empty = checkMarks([], 3, META);
    expect(empty.ok && empty.annotation.repetitions).toEqual([]);
  });

  it('counts note length in characters, as Python does, not UTF-16 units', () => {
    // 500 emoji are 1000 UTF-16 units but 500 characters: allowed.
    const result = checkMarks([m(1, 'unknown_start', '\u{1F3CB}'.repeat(500)), m(2, 'unknown_end')], 3, META);
    expect(result.ok).toBe(true);
    expect(issuesOf([m(1, 'unknown_start', 'x'.repeat(501)), m(2, 'unknown_end')], 3)[0].message).toMatch(/500 characters/);
  });
});

describe('checkMarks: labeling slips', () => {
  it.each<[string, () => Mark[], number, RegExp]>([
    ['rep end without a start', () => [m(1, 'rep_end')], 0, /no Rep start/],
    ['rep end without a bottom', () => [m(1, 'rep_start'), m(2, 'rep_end')], 1, /has no bottom/],
    ['two bottoms', () => [m(1, 'rep_start'), m(1.5, 'bottom'), m(1.6, 'bottom_unobservable'), m(2, 'rep_end')], 2, /already has a bottom/],
    ['bottom at the rep start time', () => [m(1, 'rep_start'), m(1, 'bottom'), m(2, 'rep_end')], 1, /after the rep start/],
    ['rep end at the bottom time', () => [m(1, 'rep_start'), m(1.5, 'bottom'), m(1.5, 'rep_end')], 2, /after the bottom/],
    ['bottom outside a rep', () => [m(1, 'bottom')], 0, /not inside a rep/],
    ['unknown stretch inside a rep', () => [m(1, 'rep_start'), m(1.2, 'unknown_start'), m(1.5, 'bottom'), m(2, 'rep_end')], 1, /cannot start inside the rep/],
    ['rep inside an unknown stretch', () => [m(1, 'unknown_start'), m(1.5, 'rep_start'), m(3, 'unknown_end')], 1, /inside the stretch/],
    ['nested unknown start', () => [m(1, 'unknown_start'), m(1.5, 'unknown_start'), m(3, 'unknown_end')], 1, /has not ended yet/],
    ['unknown end without a start', () => [m(1, 'unknown_end')], 0, /no “can't label” start/],
    ['zero-length unknown stretch', () => [m(1, 'unknown_start'), m(1, 'unknown_end')], 1, /after its start/],
    ['rep never ends (points at its start)', () => [m(1, 'rep_start'), m(1.5, 'bottom')], 0, /never ends/],
    ['unknown never ends (points at its start)', () => [m(1, 'unknown_start')], 0, /never ends/],
    ['note on a rep mark', () => [m(1, 'rep_start', 'felt slow'), m(1.5, 'bottom'), m(2, 'rep_end')], 0, /Notes are only kept/],
    ['control character in a note', () => [m(1, 'unknown_start', 'a\tb'), m(2, 'unknown_end')], 0, /tab or line break/],
    ['time past the clip end', () => [m(11, 'rep_start')], 0, /outside the clip/],
    ['negative time', () => [m(-0.1, 'unknown_start')], 0, /outside the clip/],
    ['non-finite time', () => [m(Number.POSITIVE_INFINITY, 'rep_start')], 0, /outside the clip/],
    ['unknown mark type', () => [{ id: 'z1', time: 1, event: 'rep-start' as MarkEvent }], 0, /not a mark type/],
  ])('%s', (_name, build, culprit, message) => {
    const marks = build();
    const issues = issuesOf(marks);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toEqual({ markId: marks[culprit].id, message: expect.stringMatching(message) });
  });

  it('flags a second rep start and the first rep that then never ends', () => {
    const marks = [m(1, 'rep_start'), m(2, 'rep_start')];
    expect(issuesOf(marks)).toEqual([
      { markId: marks[1].id, message: expect.stringMatching(/has no Rep end yet/) },
      { markId: marks[0].id, message: expect.stringMatching(/never ends/) },
    ]);
  });

  it('collects every issue at once instead of stopping at the first', () => {
    const marks = [m(0.5, 'rep_end'), m(1, 'rep_start'), m(2, 'rep_end'), m(3, 'unknown_start'), m(12, 'bottom')];
    expect(issuesOf(marks).map((i) => i.markId)).toEqual([marks[4].id, marks[0].id, marks[2].id, marks[3].id]);
  });

  it('reports duplicate mark IDs', () => {
    const issues = issuesOf([{ id: 'same', time: 1, event: 'unknown_start' }, { id: 'same', time: 2, event: 'unknown_end' }]);
    expect(issues.map((i) => i.message)).toContainEqual(expect.stringMatching(/share this ID/));
  });

  it('reports missing metadata and a bad clip length as whole-list issues', () => {
    const issues = issuesOf([], 10, { ...META, annotatorId: ' ', consentRef: '' });
    expect(issues).toEqual([
      { markId: null, message: expect.stringMatching(/annotator ID is missing/) },
      { markId: null, message: expect.stringMatching(/consent record reference is missing/) },
    ]);
    for (const duration of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(issuesOf([m(1, 'rep_start')], duration)).toEqual([{ markId: null, message: expect.stringMatching(/clip length/) }]);
    }
  });

  it('describes every mark type in plain words', () => {
    expect(Object.keys(MARK_EVENTS).sort()).toEqual(
      ['bottom', 'bottom_unobservable', 'rep_end', 'rep_start', 'unknown_end', 'unknown_start'],
    );
    for (const { label, description } of Object.values(MARK_EVENTS)) {
      expect(label.length).toBeGreaterThan(0);
      expect(description.length).toBeGreaterThan(10);
      // Labeling covers the whole exercise catalog, not only barbell lifts.
      expect(description).not.toMatch(/\bbar\b|lockout|locked out/i);
    }
  });
});

describe('marksToCsv', () => {
  it('keeps each detail comment on one line even with pasted line separators', () => {
    const LS = String.fromCharCode(0x2028);
    const PS = String.fromCharCode(0x2029);
    const meta = { recordingId: 'r1', annotatorId: 'a1', rubricVersion: `bench${LS}reps${PS}v0\tx`, consentRef: 'c', blind: true, modelAssisted: false };
    const csv = marksToCsv([], 5, meta);
    expect(csv.includes(LS) || csv.includes(PS)).toBe(false);
    expect(csv.split('\n').slice(0, 4)).toEqual([
      '# GymBro AI app labeling v1',
      '# recordingId=r1 annotatorId=a1 rubricVersion=bench reps v0 x',
      '# blind=true modelAssisted=false',
      'time_s,event,note',
    ]);
  });

  it('adds coverage rows, sorts marks and quotes notes per RFC 4180', () => {
    const csv = marksToCsv([m(2, 'unknown_end'), m(1, 'unknown_start', ' says "hidden", then ok ')], 7.25);
    expect(csv).toBe(
      'time_s,event,note\n0,coverage_start,\n1,unknown_start,"says ""hidden"", then ok"\n2,unknown_end,\n7.25,coverage_end,\n',
    );
  });
});

// Cross-runtime golden: ml/tests/data/test_app_annotation.py checks that the
// Python parser accepts these exact files and reads the same annotation from
// both. To regenerate after an intended format change, run
//   UPDATE_ANNOTATION_GOLDEN=1 npx vitest run src/core/annotationMarks.test.ts
// then rerun without the variable and the Python test, and review the diff.
describe('golden files shared with ml/', () => {
  const GOLDEN_MARKS: Mark[] = [
    // Listed out of order on purpose; equal times (2.4) keep this given order.
    { id: 'g9', time: 5.2, event: 'unknown_start' },
    { id: 'g10', time: 5.6, event: 'unknown_end' },
    { id: 'g1', time: 0.8, event: 'rep_start' },
    { id: 'g2', time: 1.6, event: 'bottom' },
    { id: 'g3', time: 2.4, event: 'rep_end' },
    { id: 'g4', time: 2.4, event: 'rep_start' },
    { id: 'g5', time: 3.1, event: 'bottom_unobservable' },
    { id: 'g6', time: 3.9, event: 'rep_end' },
    { id: 'g7', time: 4.5, event: 'unknown_start', note: 'bar hides the elbow, "briefly"' },
    { id: 'g8', time: 5, event: 'unknown_end' },
    { id: 'g11', time: 6, event: 'rep_start' },
    { id: 'g12', time: 6.75, event: 'bottom' },
    // A value with no short decimal form checks number formatting across runtimes.
    { id: 'g13', time: 22 / 3, event: 'rep_end' },
  ];
  const DURATION = 12.5;
  const jsonUrl = new URL('../../ml/fixtures/app/annotation-golden.json', import.meta.url);
  const csvUrl = new URL('../../ml/fixtures/app/annotation-golden.csv', import.meta.url);

  it('matches the committed JSON and CSV byte for byte', () => {
    const result = checkMarks(GOLDEN_MARKS, DURATION, META);
    if (!result.ok) throw new Error(JSON.stringify(result.issues));
    const json = `${JSON.stringify(result.annotation, null, 2)}\n`;
    const csv = marksToCsv(GOLDEN_MARKS, DURATION);
    if (process.env.UPDATE_ANNOTATION_GOLDEN === '1') {
      writeFileSync(jsonUrl, json, 'utf8');
      writeFileSync(csvUrl, csv, 'utf8');
    }
    expect(readFileSync(jsonUrl, 'utf8')).toBe(json);
    expect(readFileSync(csvUrl, 'utf8')).toBe(csv);
    expect(result.annotation.repetitions).toHaveLength(3);
    expect(result.annotation.unknown).toEqual([
      { start: 4.5, end: 5, reason: 'bar hides the elbow, "briefly"' },
      { start: 5.2, end: 5.6 },
    ]);
  });

  // The pilot scoring command (ml/gymbro_ml/experiments/pilot.py) reads the
  // recording and exercise from these `#` lines; ml/tests/data/test_app_annotation.py
  // reads these exact files, so a header change here fails there too.
  it.each([
    ['marks-golden.csv', 'back-squat'],
    ['marks-golden-no-exercise.csv', null],
  ] as const)('matches the committed marks CSV %s with its detail lines', (name, exerciseId) => {
    const url = new URL(`../../ml/fixtures/app/${name}`, import.meta.url);
    const csv = marksToCsv(GOLDEN_MARKS, DURATION, META, exerciseId);
    if (process.env.UPDATE_ANNOTATION_GOLDEN === '1') writeFileSync(url, csv, 'utf8');
    expect(readFileSync(url, 'utf8')).toBe(csv);
  });
});
