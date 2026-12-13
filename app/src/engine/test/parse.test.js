import test from 'node:test';
import assert from 'node:assert/strict';
import { parseClassification, parseExtraction, parseSecondPass } from '../parse.js';

const row = (over = {}) => ({ decisionId: 'A', label: 'contradicts', confidence: 0.9, itemQuote: 'q', decisionQuote: 'd', reasoning: 'r', ...over });
const bad = (fn) => assert.throws(fn, { name: 'LlmError', kind: 'bad_output' });

test('parses a good classification', () => {
  const out = parseClassification(
    { results: [row(), row({ decisionId: 'B', label: 'unrelated', confidence: null, itemQuote: null, decisionQuote: '', reasoning: undefined })] },
    ['A', 'B'],
  );
  assert.deepEqual(out.get('A'), { label: 'contradicts', confidence: 0.9, itemQuote: 'q', decisionQuote: 'd', reasoning: 'r' });
  assert.deepEqual(out.get('B'), { label: 'unrelated', confidence: null, itemQuote: null, decisionQuote: null, reasoning: '' });
});

test('rejects anything off schema', () => {
  const inputs = [
    null, [], 'text', 42, {}, { results: {} }, { results: [null] }, { results: [] },
    { results: [row({ decisionId: 'Z' })] },
    { results: [row(), row()] },
    { results: [row({ label: 'CONTRADICTS' })] },
    { results: [row({ confidence: '0.9' })] },
    { results: [row({ confidence: 90 })] },
    { results: [row({ confidence: -0.1 })] },
    { results: [row({ confidence: NaN })] },
    { results: [row({ confidence: null })] },
    { results: [row({ itemQuote: ['q'] })] },
    { results: [row({ reasoning: { a: 1 } })] },
  ];
  for (const input of inputs) bad(() => parseClassification(input, ['A']));
  bad(() => parseClassification({ results: [row()] }, ['A', 'B']));
});

test('second pass', () => {
  assert.deepEqual(parseSecondPass({ bothCanBeTrue: 'no', reason: 'x' }), { bothCanBeTrue: 'no', reason: 'x' });
  for (const input of [null, {}, { bothCanBeTrue: true }, { bothCanBeTrue: 'maybe' }, { bothCanBeTrue: 'no', reason: 3 }]) {
    bad(() => parseSecondPass(input));
  }
});

test('extraction', () => {
  assert.deepEqual(parseExtraction({ decisions: [] }), []);
  const [d] = parseExtraction({ decisions: [{ statement: ' We will x ', quotes: { statement: 'We will x', rationale: null }, status: 'active', id: 'DEC-EVIL' }] });
  assert.deepEqual(d, {
    statement: 'We will x', rationale: '', approver: '', decidedOn: '', scope: '', entities: [],
    quotes: { statement: 'We will x' },
  });
  for (const input of [
    null, {}, { decisions: {} }, { decisions: ['x'] }, { decisions: [{ statement: '' }] },
    { decisions: [{ statement: 'x' }] }, { decisions: [{ statement: 'x', quotes: { statement: 1 } }] },
    { decisions: [{ statement: 'x', quotes: { statement: 'x' }, entities: 'kafka' }] },
  ]) bad(() => parseExtraction(input));
});
