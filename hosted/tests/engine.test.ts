// The numbers and verdicts the hosted page shows come from here. Its copy quotes some of them, so they are pinned.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { draw, race, searchOrders } from '../client/engine.ts';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const program = read('hosted/program.folio');

test('the page program draws the right picture with the three good passes and the wrong one with the crooked pass', () => {
  const good = draw(program, ['constfold', 'cse', 'dce']);
  assert.ok(good.ok && good.agree);
  assert.equal(good.stations.length, 6);
  const crooked = draw(program, ['BAD_cse_commute_all']);
  assert.ok(crooked.ok && !crooked.agree);
});

test('searching every order: 10 programs all right, 16 with the crooked pass and the shortest failure is one step', () => {
  assert.deepEqual(searchOrders(program, false), { ok: true, programs: 10, wrong: 0, complete: true, shortest: null });
  const r = searchOrders(program, true);
  assert.ok(r.ok);
  assert.equal(r.programs, 16);
  assert.equal(r.wrong, 6);
  assert.deepEqual(r.shortest, ['BAD_cse_commute_all']);
});

test('a mistake is reported with its line, and a program with no scene does not crash the page', () => {
  const r = draw(program.replace('let b = 200;', 'let b = "x";'), []);
  assert.ok(!r.ok && r.line >= 5);
  assert.equal(draw('', []).ok, false);
  assert.equal(searchOrders('', true).ok, false);
});

test('two threads can lose an update in four steps, and cannot once the step is whole', () => {
  const flawed = race(read('examples/counter-race.witness'));
  assert.equal(flawed.states.length, 13);
  assert.equal(flawed.shortest?.length, 4);
  assert.ok(flawed.bad.length > 0);
  const fixed = race(read('examples/counter-atomic.witness'));
  assert.equal(fixed.shortest, null);
  assert.equal(fixed.bad.length, 0);
});
