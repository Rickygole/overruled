import test from 'node:test';
import assert from 'node:assert/strict';
import { clipsNegation, containsVerbatim, sentenceAround, verifyQuote } from '../quotes.js';

const SOURCE = 'Each service owns its data store. No service may read another service\u2019s database directly.';

test('accepts exact quotes, including across whitespace and smart punctuation', () => {
  assert.deepEqual(verifyQuote('No service may read another service\'s database', SOURCE), { ok: true });
  assert.deepEqual(verifyQuote('owns its   data\n\tstore.', SOURCE), { ok: true });
  assert.deepEqual(verifyQuote('use one queue - not two', 'We use one queue \u2014 not two.'), { ok: true });
  assert.deepEqual(verifyQuote('We said "ship it" today', 'We said \u201Cship it\u201D today'), { ok: true });
  assert.deepEqual(verifyQuote('the data store is owned', 'the\u00A0data\u200B store is\nowned'), { ok: true });
});

test('rejects doctored quotes', () => {
  for (const doctored of [
    'No service may write another service\'s database', // word swapped
    'Any service may read another service\'s database', // word swapped
    'No service can read another service\'s database', // synonym
    'no service may read another service\'s database', // case changed
    'No service may read another database directly', // words dropped
    'Each service owns its data store. No service may ever read', // word added
    'Each service owns ... database directly', // elided
    '"No service may read another"', // wrapped in quotation marks
    'owns its data store, no service', // punctuation changed
  ]) {
    assert.deepEqual(verifyQuote(doctored, SOURCE), { ok: false, reason: 'not_found' }, doctored);
  }
});

test('rejects homoglyph lookalikes', () => {
  // Cyrillic small o in "N\u043E"
  assert.equal(verifyQuote('N\u043E service may read another', SOURCE).ok, false);
});

test('requires at least four words', () => {
  assert.deepEqual(verifyQuote('', SOURCE), { ok: false, reason: 'empty' });
  assert.deepEqual(verifyQuote('  \u200B ', SOURCE), { ok: false, reason: 'empty' });
  assert.deepEqual(verifyQuote(null, SOURCE), { ok: false, reason: 'empty' });
  assert.deepEqual(verifyQuote('No service may', SOURCE), { ok: false, reason: 'too_short' });
  assert.deepEqual(verifyQuote('a - b - c', 'a - b - c'), { ok: false, reason: 'too_short' });
});

test('a quote may not start or end inside a word or number', () => {
  const cases = [
    ['able to read other databases', 'Services are unable to read other databases'],
    ['blocking writes are allowed here', 'non-blocking writes are allowed here'],
    ['share the database if we can', "We will share the database if we can't"],
    ['the timeout is at most 1', 'the timeout is at most 1.5 seconds'],
    ['000 requests per day allowed', '1,000 requests per day allowed'],
  ];
  for (const [quote, source] of cases) assert.equal(verifyQuote(quote, source).ok, false, quote);
  assert.equal(verifyQuote('the timeout is at most 2', 'the timeout is at most 2.').ok, true);
});

test('a later whole-word occurrence still counts', () => {
  assert.equal(verifyQuote('able to do this', 'unable to do this, or able to do this').ok, true);
});

test('containsVerbatim has no minimum length', () => {
  assert.equal(containsVerbatim('Priya Nair', 'Approved by Priya Nair.'), true);
  assert.equal(containsVerbatim('Priya Nai', 'Approved by Priya Nair.'), false);
  assert.equal(containsVerbatim('', 'anything'), false);
});

test('clipsNegation catches a negation cut off the quote', () => {
  const q = 'read from the Orders database';
  for (const source of [
    'We will not read from the Orders database.',
    'Billing must never directly read from the Orders database',
    "We don't want Billing to read from the Orders database",
    'Call the API instead of read from the Orders database',
    'Stop read from the Orders database',
  ]) {
    assert.equal(clipsNegation(q, source), true, source);
  }
  assert.equal(clipsNegation('Reading the Orders database directly', 'Reading the Orders database directly is not allowed.'), true);
});

test('not only and why not are not negations', () => {
  assert.equal(clipsNegation('read the Orders database directly', 'Billing will not only read the Orders database directly'), false);
  assert.equal(clipsNegation('read the Orders database directly', 'Why not read the Orders database directly'), false);
});

test('sentenceAround returns whole sentences across lines', () => {
  const source = 'First point.\nWe will not run\u00A0Kafka here. Then this.';
  assert.equal(sentenceAround('not run Kafka here', source), 'We will not run Kafka here.');
  assert.equal(sentenceAround('First point. We will', source), 'First point. We will not run Kafka here.');
  assert.equal(sentenceAround('absent words entirely here', source), null);
});

test('clipsNegation leaves honest quotes alone', () => {
  const q = 'read from the Orders database';
  for (const source of [
    'Billing will read from the Orders database.',
    'We will not wait. Billing will read from the Orders database.',
    'There is no API yet so Billing will read from the Orders database',
    'This is not ideal, Billing will read from the Orders database',
    'No cache\nread from the Orders database',
    'Do not read from the Orders database today.\nLater we read from the Orders database.',
  ]) {
    assert.equal(clipsNegation(q, source), false, source);
  }
  assert.equal(clipsNegation('will not read from the Orders database', 'We will not read from the Orders database'), false);
  assert.equal(clipsNegation('words that are absent', 'something else'), false);
});
