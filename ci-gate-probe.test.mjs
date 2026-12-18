import test from 'node:test';
import assert from 'node:assert/strict';

// Temporary PR-only negative control. The tree containing this test must never merge.
test('CI Gate negative control', () => {
  assert.fail('Intentional failure to verify that the required check blocks this revision');
});
