import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGates } from '../gates.js';
import { evidence } from '../decisions.js';
import { catchItem, decision, TODAY, verdict } from './fixtures.js';

const cfg = { today: TODAY, threshold: 0.75 };
const cand = (over = {}, sharedTags = ['orders-db']) => ({ decision: decision(over), sharedTags, tokenScore: 0.2 });
const run = (over = {}, { c = cand(), item = catchItem, second = null } = {}) => applyGates(item, c, verdict(over), second, cfg);
const stopped = (finding, by, state) => {
  assert.equal(finding.stoppedBy, by, finding.reason);
  assert.equal(finding.state, state, finding.reason);
  assert.ok(finding.reason.length > 10);
};

test('a proven conflict passes every gate', () => {
  const f = run();
  stopped(f, null, 'conflict');
  assert.deepEqual(f.gates, { status: true, quotes: true, label: true, confidence: true, sharedTag: true, secondPass: 'skipped' });
});

test('status: only active decisions can be conflicts', () => {
  for (const over of [{ status: 'superseded', supersededBy: 'DEC-NEW' }, { reviewOn: '2026-01-01' }, { status: 'proposed' }]) {
    const f = run({}, { c: cand(over) });
    stopped(f, 'status', 'related');
    assert.equal(f.gates.status, false);
  }
  assert.match(run({}, { c: cand({ supersededBy: 'DEC-NEW' }) }).reason, /replaced by DEC-NEW/);
  assert.match(run({}, { c: cand({ reviewOn: '2026-01-01' }) }).reason, /review date of 2026-01-01/);
  stopped(run({}, { c: cand({ reviewOn: '2026-01-01' }, []) }), 'status', 'none');
});

test('quotes: invented or doctored quotes block the conflict and are not shown', () => {
  for (const itemQuote of [
    'Billing will write directly into the Orders database', 'the Billing service', 'the billing service will read directly', null,
  ]) {
    const f = run({ itemQuote });
    stopped(f, 'quotes', 'related');
    assert.equal(f.itemQuote, null);
  }
  for (const decisionQuote of ['Services may never share databases at all', 'No service reads another database', null]) {
    const f = run({ decisionQuote });
    stopped(f, 'quotes', 'related');
    assert.equal(f.decisionQuote, null);
  }
});

test('quotes: the two sources cannot be swapped', () => {
  stopped(run({ itemQuote: verdict().decisionQuote }), 'quotes', 'related');
  stopped(run({ decisionQuote: verdict().itemQuote }), 'quotes', 'related');
});

test('quotes: whitespace and unicode differences still verify', () => {
  const item = { key: 'A', summary: 'x', description: 'Billing will\u00A0read\nthe  Orders DB\u2019s tables \u2014 directly' };
  stopped(run({ itemQuote: "Billing will read the Orders DB's tables - directly" }, { item }), null, 'conflict');
});

test('quotes: a quote may not be stitched across summary and description', () => {
  const item = { key: 'A', summary: 'Billing service will read', description: 'directly from Orders' };
  stopped(run({ itemQuote: 'Billing service will read directly from Orders' }, { item }), 'quotes', 'related');
});

test('quotes: text past the 4,000 character cap cannot be quoted', () => {
  const item = { key: 'A', summary: 's', description: `${'x '.repeat(2500)}Billing will read the Orders tables` };
  stopped(run({ itemQuote: 'Billing will read the Orders tables' }, { item }), 'quotes', 'related');
});

test('negation: quoting around a "not" cannot raise a conflict', () => {
  const item = { key: 'A', summary: 'Keep boundaries', description: 'Billing must not read directly from the Orders database.' };
  const f = run({ itemQuote: 'read directly from the Orders database' }, { item });
  stopped(f, 'quotes', 'related');
  assert.match(f.reason, /rules out/);
  assert.equal(f.itemQuote, null);
});

test('the decision quote is shown as the whole sentence, never a fragment that hides a "not"', () => {
  const full = 'Context first. No service may read another service\'s database directly, except the warehouse loader. More text.';
  const c = cand({ evidence: [evidence('jira-issue', '1', 'u', full)] });
  const f = run({ decisionQuote: "read another service's database directly" }, { c });
  assert.equal(f.decisionQuote, "No service may read another service's database directly, except the warehouse loader.");
  assert.ok(full.includes(f.decisionQuote));
});

test('abbreviations do not cut the shown decision sentence short', () => {
  const full = 'No service may read shared stores, e.g. The Orders database, from outside. Next.';
  const c = cand({ evidence: [evidence('jira-issue', '1', 'u', full)] });
  const f = run({ decisionQuote: 'The Orders database, from outside' }, { c });
  assert.equal(f.decisionQuote, 'No service may read shared stores, e.g. The Orders database, from outside.');
});

test('label, confidence, sharedTag and second pass each stop on their own', () => {
  stopped(run({ label: 'consistent' }), 'label', 'related');
  stopped(run({ label: 'ambiguous' }), 'label', 'related');
  stopped(run({ label: 'unrelated', itemQuote: null, decisionQuote: null }), 'label', 'none');
  stopped(run({ confidence: 0.74 }), 'confidence', 'related');
  stopped(run({ confidence: 0.75 }), null, 'conflict');
  stopped(run({}, { c: cand({}, []) }), 'sharedTag', 'none');
  stopped(run({}, { c: cand({}, ['database']) }), 'sharedTag', 'none');
  const yes = run({}, { second: { bothCanBeTrue: 'yes', reason: 'A replica is allowed.' } });
  stopped(yes, 'secondPass', 'related');
  assert.equal(yes.gates.secondPass, 'fail');
  assert.match(yes.reason, /A replica is allowed/);
  for (const bothCanBeTrue of ['no', 'unsure']) {
    assert.equal(run({}, { second: { bothCanBeTrue, reason: '' } }).state, 'conflict');
  }
});

test('without a shared name, only an explicit no from the second pass shows one subject', () => {
  const c = cand({}, []);
  stopped(run({}, { c, second: { bothCanBeTrue: 'no', reason: '' } }), null, 'conflict');
  stopped(run({}, { c, second: { bothCanBeTrue: 'unsure', reason: '' } }), 'sharedTag', 'related');
  stopped(run({}, { c, second: { bothCanBeTrue: 'yes', reason: '' } }), 'secondPass', 'none');
  stopped(run({ confidence: 0.5 }, { c, second: { bothCanBeTrue: 'no', reason: '' } }), 'confidence', 'related');
});

test('the first failing gate wins', () => {
  stopped(run({ confidence: 0.1, label: 'consistent' }), 'label', 'related');
  stopped(run({ confidence: 0.1, itemQuote: 'not in the ticket at all' }), 'quotes', 'related');
});

test('without a verdict the finding cannot be a conflict', () => {
  stopped(applyGates(catchItem, cand({}, []), null, null, cfg), 'sharedTag', 'none');
  assert.equal(applyGates(catchItem, cand(), null, null, cfg).state, 'none');
});

const Q = 'Billing service reads directly from the Orders database';
const withText = (description) => run({ itemQuote: Q }, { item: { key: 'A', summary: 'Reporting work', description } });

test('a ticket that rules something out is not read as planning it', () => {
  for (const text of [
    `Out of scope\n${Q}`,
    `Out of scope\nMobile app\n${Q}`,
    `Rejected options:\n- ${Q}`,
    `Do not:\n${Q}`,
    `We will not do any of these:\n${Q}`,
    `Non-goals\n${Q}`,
    `Out of scope: ${Q}`,
    `We will not, as agreed, let the ${Q}`,
    `We will not under any circumstances or for any reason let the ${Q}`,
    `We refuse to ship a design where the ${Q}`,
    `${Q} is out of scope`,
    `${Q} was rejected`,
    `${Q} is no longer planned`,
  ]) assert.equal(withText(text).state, 'related', text);
});

test('a ruled-out section ends at the next heading, and plain plans still count', () => {
  for (const text of [
    Q,
    `Out of scope\nMobile app\nIn scope\n${Q}`,
    `Do not:\nchange the API\nPlan:\n${Q}`,
    `We will not change the API. ${Q}.`,
    `Why\nReports are slow.\nWhat\n${Q}`,
  ]) assert.equal(withText(text).state, 'conflict', text);
});

test('an approval line is not proof of what was decided', () => {
  const c = cand({ evidence: [evidence('jira-issue', '1', 'u', 'No service reads the Orders database. Approved by Priya Raman on 14 April.')] });
  assert.equal(run({ decisionQuote: 'Approved by Priya Raman on' }, { c }).state !== 'conflict', true);
});

test('a decision sentence keeps its "never" across an abbreviation such as U.S.', () => {
  const full = 'We never replicate the Orders database to U.S. East regions for EU customers.';
  const c = cand({ evidence: [evidence('jira-issue', '1', 'u', full)] });
  assert.equal(run({ decisionQuote: 'East regions for EU customers' }, { c }).decisionQuote, full);
});
