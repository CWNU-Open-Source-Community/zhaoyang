import assert from 'node:assert/strict';
import test from 'node:test';
import { dateInChina, selectWeekDay, weekDates } from './timetableView.js';

test('select an explicit date in this week, otherwise the school date or the first displayed date', () => {
  const friday = dateInChina(new Date('2026-12-17T16:01:00Z'));
  const dates = weekDates({ startDate: '2026-11-30' }, 3);
  assert.equal(dates[selectWeekDay(dates, null, friday)], '2026-12-18');
  assert.equal(dates[selectWeekDay(dates, '2026-12-14', friday)], '2026-12-14');
  const wednesdayStart = weekDates({ startDate: '2026-12-30' }, 1);
  assert.equal(selectWeekDay(wednesdayStart, '2026-12-14', '2027-01-01'), 2);
  assert.equal(selectWeekDay(wednesdayStart, null, friday), 0);
});
