import test from 'node:test';
import assert from 'node:assert/strict';
import { extractDecisions } from '../extract.js';
import { LlmError } from '../llm.js';
import { verifyQuote } from '../quotes.js';
import { fakeLlm, TODAY } from './fixtures.js';

const TEXT = 'Context: two outages.\nWe will not run Kafka for internal messaging.\nWe chose RabbitMQ because the team already operates it.\nApproved by Priya Raman on 2026-04-14.';
const source = { sourceType: 'jira-comment', sourceId: '500', url: 'https://example.invalid/c/500', text: TEXT, author: 'Sam' };
const cfg = { today: TODAY, reviewMonths: 6 };

const suggestion = (over = {}, quotes = {}) => ({
  statement: 'The team will not run Kafka for internal messaging.',
  approver: 'Priya Raman',
  decidedOn: '2026-04-14',
  entities: ['Kafka', 'RabbitMQ', 'kafka'],
  scope: 'internal messaging',
  quotes: {
    statement: 'We will not run Kafka for internal messaging.',
    rationale: 'We chose RabbitMQ because the team already operates it.',
    approver: 'Approved by Priya Raman',
    ...quotes,
  },
  ...over,
});
const run = (...decisions) => extractDecisions(source, fakeLlm({ decisions }), cfg);

test('a verified decision comes back proposed, with every quote verbatim', async () => {
  const llm = fakeLlm({ decisions: [suggestion({ status: 'active', id: 'DEC-EVIL' })] });
  const { accepted: [d], rejected } = await extractDecisions(source, llm, cfg);
  assert.equal(llm.calls[0].task, 'extract');
  assert.deepEqual(rejected, []);
  assert.match(d.id, /^DEC-[0-9A-Z]{6}$/);
  assert.notEqual(d.id, 'DEC-EVIL');
  assert.equal(d.statement, 'We will not run Kafka for internal messaging.', 'the source sentence, not the paraphrase');
  assert.equal(d.status, 'proposed');
  assert.equal(d.confirmedBy, null);
  assert.equal(d.approver, 'Priya Raman');
  assert.equal(d.reviewOn, '2026-10-14');
  assert.deepEqual(d.entities, ['kafka', 'rabbitmq']);
  assert.equal(d.rationale, 'We chose RabbitMQ because the team already operates it.');
  assert.equal(d.evidence.length, 3);
  assert.equal(d.evidence[0].quote, 'We will not run Kafka for internal messaging.');
  assert.ok(d.evidence.slice(0, 2).every((e) => verifyQuote(e.quote, TEXT).ok && e.sourceId === '500' && e.quoteHash));
  assert.deepEqual(d.extractedBy, { by: 'llm', model: 'fake-model', promptVersion: 'v1' });
});

test('doctored, clipped or short quotes drop the decision', async () => {
  for (const quotes of [
    { statement: 'We will run Kafka for internal messaging.' },
    { statement: 'run Kafka for internal messaging.' },
    { statement: 'We will not' },
    { statement: '' },
    { rationale: 'We chose RabbitMQ because it is faster.' },
  ]) {
    const out = await run(suggestion({}, quotes));
    assert.deepEqual(out.accepted, [], JSON.stringify(quotes));
    assert.equal(out.rejected.length, 1);
  }
});

test('a fragment is stored as its whole sentence, and a paraphrase is never stored', async () => {
  const text = 'The team threw out the idea that we should run Kafka here.';
  const llm = fakeLlm({ decisions: [{ statement: 'We should run Kafka.', quotes: { statement: 'we should run Kafka here' } }] });
  const { accepted: [d] } = await extractDecisions({ ...source, text }, llm, cfg);
  assert.equal(d.statement, text);
  assert.equal(d.evidence[0].quote, text);
});

test('an approver must be named by a real quote', async () => {
  for (const [over, quotes] of [
    [{ approver: 'Sam' }, {}],
    [{ approver: 'Jordan Lee' }, { approver: 'Approved by Jordan Lee' }],
    [{}, { approver: null }],
    [{ approver: 'Priya Ram' }, {}],
  ]) {
    const { accepted: [d] } = await run(suggestion(over, quotes));
    assert.equal(d.approver, 'unknown');
    assert.equal(d.evidence.length, 2);
  }
});

test('impossible or future dates fall back to today', async () => {
  for (const decidedOn of ['2027-01-01', '2026-02-30', 'last week', null]) {
    const { accepted: [d] } = await run(suggestion({ decidedOn }));
    assert.equal(d.decidedOn, TODAY);
  }
});

test('repeats and floods are limited', async () => {
  const twice = await run(suggestion(), suggestion());
  assert.equal(twice.accepted.length, 1);
  assert.equal(twice.rejected.length, 1);
});

test('nothing to extract', async () => {
  assert.deepEqual(await run(), { accepted: [], rejected: [] });
  const llm = fakeLlm();
  const empty = await extractDecisions({ ...source, text: '  ' }, llm, cfg);
  assert.equal(llm.calls.length, 0);
  assert.equal(empty.accepted.length, 0);
});

test('model failures are thrown, not hidden', async () => {
  await assert.rejects(extractDecisions(source, fakeLlm({ nope: 1 }), cfg), { kind: 'bad_output' });
  await assert.rejects(extractDecisions(source, fakeLlm(new LlmError('quota', 'x')), cfg), { kind: 'quota' });
});
