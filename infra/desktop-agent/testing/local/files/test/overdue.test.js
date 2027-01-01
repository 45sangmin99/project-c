import assert from 'node:assert/strict';
import test from 'node:test';
import { findOverdue } from '../src/overdue.js';

test('반납일이 지난 책만 찾는다', () => {
  const loans = [{ dueDate: '2027-01-02' }, { dueDate: '2027-01-04' }];
  assert.deepEqual(findOverdue(loans, '2027-01-03'), [loans[0]]);
});
