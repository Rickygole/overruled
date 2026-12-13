import test from 'node:test';
import assert from 'node:assert/strict';
import { buildVocabulary, extractTags, isStrongTag, normalizeTag } from '../tags.js';

test('normalizeTag merges spellings of one thing', () => {
  for (const raw of ['Orders DB', 'orders database', 'orders-db', 'ORDERS_DATABASE', "Orders' data store"]) {
    assert.equal(normalizeTag(raw), 'orders-db', raw);
  }
  assert.equal(normalizeTag('PostgreSQL'), 'postgres');
  assert.equal(normalizeTag('constructor'), 'constructor');
  assert.equal(normalizeTag('  '), '');
});

test('isStrongTag rejects generic words', () => {
  for (const tag of ['database', 'db', 'service', 'API', 'team', 'data', 'a', '2026', '']) {
    assert.equal(isStrongTag(tag), false, tag);
  }
  for (const tag of ['orders-db', 'billing-service', 'kafka', 'graphql']) assert.equal(isStrongTag(tag), true, tag);
});

const vocab = buildVocabulary([
  { entities: ['orders-db', 'billing-service', 'database'] },
  { entities: ['feature-flags', 'card-data', 'time-zones'] },
]);

test('extractTags finds entity mentions in free text', () => {
  const has = (text, tag) => assert.ok(extractTags(text, vocab).includes(tag), `${text} -> ${tag}`);
  has('Billing reads directly from the Orders database', 'orders-db');
  has('Billing reads directly from the Orders database', 'billing-service');
  has('join against the order tables', 'orders-db');
  has("the OrdersDB connection", 'orders-db');
  has('rows in orders_db', 'orders-db');
  has('the billing svc', 'billing-service');
  has('add a feature toggle', 'feature-flags');
  has('store the whole PAN', 'card-data');
  has('persist wall-clock values', 'time-zones');
});

test('extractTags matches whole words only', () => {
  assert.deepEqual(extractTags('reorders dbx panel company', vocab), []);
  assert.deepEqual(extractTags('in order to ship', vocab), []);
  assert.deepEqual(extractTags('', vocab), []);
  assert.deepEqual(extractTags('anything', buildVocabulary([])), []);
});
