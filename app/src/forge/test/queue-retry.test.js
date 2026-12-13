import test from 'node:test';
import assert from 'node:assert/strict';
import { queueRetrySeconds } from '../pure.js';

test('waits at least as long as the model asked', () => {
  assert.equal(queueRetrySeconds(12.2, () => 0), 13);
  assert.equal(queueRetrySeconds(12.2, () => 0.999), 23);
});

test('waits a minute when the model gives no time, and stays inside the platform limit', () => {
  assert.equal(queueRetrySeconds(undefined, () => 0), 60);
  assert.equal(queueRetrySeconds(0, () => 0), 1);
  assert.equal(queueRetrySeconds(5000, () => 0.5), 900);
});
