import assert from 'node:assert/strict';
import test from 'node:test';
import { learningDeadlineGroup, learningDeadlineInfo, learningTasks } from './learning.mjs';

test('deadline mode separates timeline, original text, and missing values without moving filters or guessing years', () => {
  const items = [
    ['a', 'A', null, null],
    ['b', 'B', null, '12-31 23:59'],
    ['c', 'C', '2027-01-01T00:01:00+08:00'],
    ['d', 'D', '2026-12-31T14:59:00Z'],
    ['e', 'E', '2026-12-31T22:59:00+08:00'],
    ['f', 'F', null, '01-01 00:01'],
    ['g', 'G', null, null, '待批阅'],
  ];
  const snapshot = { courses: items.map(([id, name, deadline, deadlineText, statusText = '未交']) => ({
    id, classId: 'test', name, complete: true, tasks: [{ id, title: '测试', deadline, deadlineText, statusText }],
  })) };
  const rows = learningTasks(snapshot);
  assert.deepEqual(rows.map(t => t.id), ['d', 'e', 'c', 'b', 'f', 'a']);
  assert.deepEqual(rows.map(learningDeadlineGroup), ['dated','dated','dated','original','original','unknown']);
  for (const t of rows.slice(3, 5)) {
    assert.equal(learningDeadlineInfo(t).relative, null);
    assert.ok(learningDeadlineInfo(t).label.includes(t.deadlineText));
  }
  assert.deepEqual(learningTasks(snapshot, { sort: 'course' }).map(t => t.id), ['a','b','c','d','e','f']);
  assert.deepEqual(learningTasks(snapshot, { status: '待批阅' }).map(t => t.id), ['g']);
});
