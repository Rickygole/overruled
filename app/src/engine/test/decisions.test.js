import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addMonths, confirm, decisionId, effectiveStatus, isDate, proposeOverride, reject,
} from '../decisions.js';
import { verifyQuote } from '../quotes.js';
import { catchItem, decision, TODAY } from './fixtures.js';

const AT = '2026-12-13T10:00:00.000Z';

test('decisionId is deterministic and ignores quote formatting', () => {
  const a = decisionId('jira-issue', '10001', 'We won\u2019t  run Kafka');
  assert.match(a, /^DEC-[0-9A-HJKMNP-TV-Z]{6}$/);
  assert.equal(decisionId('jira-issue', '10001', "We won't run Kafka"), a);
  assert.notEqual(decisionId('jira-comment', '10001', "We won't run Kafka"), a);
  assert.notEqual(decisionId('jira-issue', '10002', "We won't run Kafka"), a);
  assert.notEqual(decisionId('jira-issue', '10001', "We won't run RabbitMQ"), a);
});

test('dates', () => {
  assert.equal(addMonths('2026-04-14', 12), '2027-04-14');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(addMonths('2024-02-29', 12), '2025-02-28');
  assert.equal(addMonths('2026-11-15', 2), '2027-01-15');
  assert.equal(isDate('2026-02-30'), false);
  assert.equal(isDate('2026-2-3'), false);
  assert.equal(isDate(undefined), false);
});

test('effectiveStatus derives stale and superseded', () => {
  assert.equal(effectiveStatus(decision(), TODAY), 'active');
  assert.equal(effectiveStatus(decision({ reviewOn: TODAY }), TODAY), 'active');
  assert.equal(effectiveStatus(decision({ reviewOn: '2026-12-12' }), TODAY), 'stale');
  assert.equal(effectiveStatus(decision({ reviewOn: undefined }), TODAY), 'stale');
  assert.equal(effectiveStatus(decision({ supersededBy: 'DEC-NEW' }), TODAY), 'superseded');
  assert.equal(effectiveStatus(decision({ status: 'superseded', reviewOn: '2020-01-01' }), TODAY), 'superseded');
  assert.equal(effectiveStatus(decision({ status: 'proposed' }), TODAY), 'proposed');
  assert.equal(effectiveStatus(decision({ status: 'rejected' }), TODAY), 'rejected');
  assert.equal(effectiveStatus(decision({ status: 'weird' }), TODAY), 'rejected');
});

test('confirm activates and supersedes, returning only changed records', () => {
  const old = decision();
  const next = decision({ id: 'DEC-NEW', status: 'proposed', supersedes: old.id, confirmedBy: null });
  const changed = confirm(next, [old, next, decision({ id: 'DEC-OTHER' })], 'u2', AT);
  assert.deepEqual(changed.map((d) => [d.id, d.status, d.supersededBy]), [
    ['DEC-NEW', 'active', null],
    ['DEC-ORDERS', 'superseded', 'DEC-NEW'],
  ]);
  assert.deepEqual(changed[0].confirmedBy, { accountId: 'u2', at: AT });
  assert.equal(old.status, 'active', 'inputs are not mutated');
});

test('confirm refuses to create two replacements', () => {
  const old = decision({ status: 'superseded', supersededBy: 'DEC-FIRST' });
  const second = decision({ id: 'DEC-SECOND', status: 'proposed', supersedes: old.id });
  assert.throws(() => confirm(second, [old, second], 'u2', AT), /already replaced by DEC-FIRST/);
  assert.throws(() => confirm(decision({ status: 'rejected' }), [], 'u2', AT), /cannot be confirmed/);
  assert.deepEqual(confirm(decision(), [], 'u2', AT), []);
});

test('reject only applies to proposed decisions', () => {
  const out = reject(decision({ status: 'proposed', confirmedBy: null }), 'u2', AT);
  assert.equal(out.status, 'rejected');
  assert.equal(out.confirmedBy, null);
  assert.deepEqual(out.rejectedBy, { accountId: 'u2', at: AT });
  assert.throws(() => reject(decision(), 'u2', AT), /cannot be rejected/);
});

test('proposeOverride makes a proposed decision that changes nothing yet', () => {
  const old = decision();
  const out = proposeOverride({
    old,
    item: catchItem,
    itemUrl: 'https://example.invalid/browse/APP-1',
    statement: 'Billing may read the Orders database until March.',
    why: 'The API is not ready.',
    itemQuote: 'Billing service will read directly from the Orders database',
    by: 'u3',
    at: AT,
  });
  assert.equal(out.status, 'proposed');
  assert.equal(out.supersedes, old.id);
  assert.equal(out.decidedOn, '2026-12-13');
  assert.equal(out.reviewOn, '2027-12-13');
  assert.equal(out.approver, 'unknown');
  assert.equal(out.evidence.length, 2);
  assert.ok(verifyQuote(out.evidence[1].quote, catchItem.description).ok);
  assert.equal(effectiveStatus(old, TODAY), 'active');
});

test('proposeOverride drops a ticket quote the ticket does not contain', () => {
  const args = {
    old: decision(), item: catchItem, itemUrl: 'u', why: 'w', by: 'u3', at: AT,
    itemQuote: 'Billing was allowed to read everything',
  };
  assert.equal(proposeOverride({ ...args, statement: 'Billing may read it for now.' }).evidence.length, 1);
  assert.throws(() => proposeOverride({ ...args, statement: '  ' }), /needs a statement/);
});
