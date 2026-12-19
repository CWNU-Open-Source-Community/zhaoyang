import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectPage } from '../learning/collector.js';
import { cleanServiceText, hasC0, isNonEmptyText, isOpaqueToken, replaceC0 } from './control-characters.mjs';

test('C0 characters are rejected in stored text and replaced individually in imported text', () => {
  const controls = Array.from({ length: 32 }, (_, code) => String.fromCharCode(code)).join('');
  for (const char of controls) {
    assert.equal(isNonEmptyText('a' + char + 'b'), false);
    assert.equal(isOpaqueToken('a' + char + 'b'), false);
  }
  const other = ' 课程🔔\x7f\x80\x9f\u00a0';
  assert.equal(hasC0(other), false);
  assert.equal(isNonEmptyText(other), true);
  assert.equal(replaceC0(controls + other + '\n', ' '), ' '.repeat(32) + other + ' ');
  assert.equal(isNonEmptyText(' \u00a0'), false);
  assert.equal(isNonEmptyText(123), false);
});

test('service text strips C0, DEL and brackets before truncation while tokens reject whitespace', () => {
  assert.equal(cleanServiceText('\0<甲>\n\x7f 乙\x80\x9f丙', 5), '甲 乙\x80\x9f');
  assert.equal(cleanServiceText(123), '');
  for (const value of [null, 123, '', 'a b', 'a\x7fb', 'a\u00a0b', 'a\u2028b', 'a'.repeat(8193)]) {
    assert.equal(isOpaqueToken(value), false);
  }
  assert.equal(isOpaqueToken('甲🔔\x80\x9f'), true);
  assert.equal(isOpaqueToken('a'.repeat(8192)), true);
});

test('collector IDs reject C0 and ASCII space while course titles collapse whitespace', () => {
  const read = id => inspectPage(null, {
    location: { href: 'https://mooc2-ans.chaoxing.com/mooc2-ans/mycourse/stu?clazzid=2&cpi=3&courseid=' + encodeURIComponent(id) },
    document: { readyState: 'complete', title: ' 甲\0\r\n\u00a0乙 ', querySelector: () => null },
  });
  for (const id of ['a\0b', 'a\x1fb', 'a b']) assert.equal(read(id).state, 'error');
  const course = read('a\u00a0\x7fb').data;
  assert.equal(course.courseId, 'a\u00a0\x7fb');
  assert.equal(course.name, '甲 乙');
});
