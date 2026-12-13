import test from 'node:test';
import assert from 'node:assert/strict';
import { retrieveCandidates } from '../retrieve.js';
import { catchItem, decision, TODAY } from './fixtures.js';

const other = (id, over) => decision({ id, statement: 'We will keep one React application.', entities: ['react'], scope: 'console', rationale: '', ...over });

test('ranks strong tag overlap first and drops unrelated decisions', () => {
  const out = retrieveCandidates(catchItem, [
    other('DEC-REACT'),
    decision({ id: 'DEC-ONE', entities: ['billing-service'], statement: 'Billing invoices are immutable.' }),
    decision(),
  ], { today: TODAY });
  assert.deepEqual(out.map((c) => c.decision.id), ['DEC-ORDERS', 'DEC-ONE']);
  assert.deepEqual(out[0].sharedTags, ['billing-service', 'orders-db']);
  assert.ok(out[0].tokenScore > 0);
});

test('excludes proposed and rejected, keeps stale and superseded', () => {
  const out = retrieveCandidates(catchItem, [
    decision({ id: 'A', status: 'proposed' }),
    decision({ id: 'B', status: 'rejected' }),
    decision({ id: 'C', status: 'superseded' }),
    decision({ id: 'D', reviewOn: '2020-01-01' }),
  ], { today: TODAY });
  assert.deepEqual(out.map((c) => c.decision.id), ['C', 'D']);
});

test('limits to k and breaks ties by newest decision', () => {
  const many = Array.from({ length: 8 }, (_, i) => decision({ id: `DEC-${i}`, decidedOn: `2026-0${i + 1}-01` }));
  assert.deepEqual(retrieveCandidates(catchItem, many, { today: TODAY }).map((c) => c.decision.id),
    ['DEC-7', 'DEC-6', 'DEC-5', 'DEC-4', 'DEC-3']);
  assert.equal(retrieveCandidates(catchItem, many, { k: 2, today: TODAY }).length, 2);
});

test('generic words are never shared tags', () => {
  const [c] = retrieveCandidates(catchItem, [decision({ entities: ['database', 'service'], statement: 'Every database has a backup.' })], { today: TODAY });
  assert.deepEqual(c.sharedTags, []);
});
