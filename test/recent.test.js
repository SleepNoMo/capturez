import test from 'node:test';
import assert from 'node:assert/strict';
import { addRecent, LIMIT } from '../recent.js';

test('keeps the newest five, newest first', () => {
  let list = [];
  for (let i = 1; i <= 7; i++) list = addRecent(list, { text: String(i) });
  assert.equal(LIMIT, 5);
  assert.deepEqual(list.map((e) => e.text), ['7', '6', '5', '4', '3']);
});
