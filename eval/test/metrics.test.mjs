import test from 'node:test';
import assert from 'node:assert/strict';
import { score } from '../metrics.mjs';

const c = (id, decisionId) => ({ id, item: { summary: 'read the orders database directly', description: '' }, gold: { state: decisionId ? 'conflict' : 'no_conflict', decisionId } });
const flag = (id, decisionId, extra = {}) => ({ id, state: 'conflict', findings: [{ decisionId, state: 'conflict', ...extra }] });

test('counts every case, including errors and wrong-decision flags', () => {
  const cases = [c('1', 'A'), c('2', 'A'), c('3', 'A'), c('4', 'A'), c('5', null), c('6', null), c('7', null)];
  const m = score([flag('1', 'A'), flag('2', 'B'), { id: '3', state: 'related', findings: [] }, { id: '4', state: 'error' },
    flag('5', 'A'), { id: '6', state: 'none', findings: [] }], cases);
  assert.deepEqual([m.tp, m.fp, m.fn, m.tn, m.errors, m.wrongDecision, m.abstained], [1, 2, 2, 1, 2, 1, 2]);
  assert.equal(m.recall, 0.25);
  assert.equal(m.precision, 1 / 3);
  assert.equal(m.falseFlagRate, 0.5);
  assert.equal(m.tp + m.fp + m.fn + m.tn + m.errors, m.n + m.wrongDecision);
});

test('evidence validity counts unverified shown quotes', () => {
  const verifyQuote = (q, s) => ({ ok: s.includes(q) });
  const decisions = [{ id: 'A', statement: 'no direct database reads allowed', rationale: '', evidence: [] }];
  const m = score([flag('1', 'A', { itemQuote: 'read the orders database', decisionQuote: 'invented words here now' })], [c('1', 'A')], { decisions, verifyQuote });
  assert.equal(m.evidenceValidity, 0.5);
});

test('no flags means precision is null, not a made-up number', () => {
  assert.equal(score([], [c('1', null)]).precision, null);
});
