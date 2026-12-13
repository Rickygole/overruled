import test from 'node:test';
import assert from 'node:assert/strict';
import { hasDecisionLanguage } from '../prefilter.js';

test('spots decision language', () => {
  for (const text of [
    'We will use Postgres.',
    'We won\u2019t run Kafka',
    'Services will not share a database',
    'Agreed: ship behind a flag',
    'We decided on REST',
    'GraphQL was rejected',
    'Going with option B',
    'See ADR-004',
    'No service reads another database',
  ]) {
    assert.equal(hasDecisionLanguage(text), true, text);
  }
});

test('ignores ordinary ticket text', () => {
  for (const text of ['Fix the login button', 'Address the adrenaline bug', 'What should the timeout be?', '', null]) {
    assert.equal(hasDecisionLanguage(text), false, String(text));
  }
});
