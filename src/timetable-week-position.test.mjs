import assert from 'node:assert/strict';
import test from 'node:test';
import { weekPosition } from './timetableView.js';

test('clamped navigation weeks do not imply the semester includes today', () => {
  const term = { startDate: '2026-12-24', endDate: '2027-01-03', weekCount: 2 };
  const expected = [
    ['2026-12-23', 1, '开学周'], ['2026-12-24', 1, '本周'], ['2026-12-31', 2, '本周'],
    ['2027-01-03', 2, '本周'], ['2027-01-04', 2, '末周'],
  ];
  for (const [date, week, label] of expected) assert.deepEqual(weekPosition(term, date), { week, label });
  const one = { ...term, endDate: term.startDate, weekCount: 1 };
  for (const [date, label] of [['2026-12-23', '开学周'], ['2026-12-24', '本周'], ['2026-12-25', '末周']])
    assert.deepEqual(weekPosition(one, date), { week: 1, label });
});
