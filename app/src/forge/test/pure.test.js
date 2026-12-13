import test from 'node:test';
import assert from 'node:assert/strict';
import * as p from '../pure.js';

test('input validators accept good values and reject bad ones', () => {
  assert.equal(p.issueKeyOf('AB_1-42'), 'AB_1-42');
  assert.equal(p.numericIdOf(123), '123');
  assert.equal(p.decisionIdOf('DEC-7K2QF9'), 'DEC-7K2QF9');
  for (const bad of ['', null, {}, 'ABC-1/..', 'abc-1']) assert.throws(() => p.issueKeyOf(bad), p.InputError);
  assert.throws(() => p.projectKeyOf('A" OR 1=1'), p.InputError);
  assert.throws(() => p.textOf('   ', 'why', { max: 5 }), p.InputError);
  assert.throws(() => p.textOf('123456', 'why', { max: 5 }), p.InputError);
  assert.equal(p.textOf(undefined, 'note', { max: 5, required: false }), '');
});

test('mergeSettings validates and ignores unknown keys', () => {
  const s = p.mergeSettings({}, { threshold: 0.8, watchedProjects: ['A', 'A'], evil: 1 });
  assert.equal(s.threshold, 0.8);
  assert.deepEqual(s.watchedProjects, ['A']);
  assert.equal(s.evil, undefined);
  assert.throws(() => p.mergeSettings({}, { threshold: 0.1 }), p.InputError);
  assert.throws(() => p.mergeSettings({}, { dailyCallBudget: 1.5 }), p.InputError);
  assert.throws(() => p.mergeSettings({}, { commentOnConflict: 'yes' }), p.InputError);
});

test('retryDelayMs honors Retry-After and gives up on long waits', () => {
  assert.equal(p.retryDelayMs('2', 0), 2000);
  assert.equal(p.retryDelayMs(null, 1), 2000);
  assert.equal(p.retryDelayMs('60', 0), null);
});

test('restriction and comment checks fail closed', () => {
  const none = { results: [], size: 0 };
  assert.equal(p.hasReadRestriction({ restrictions: { user: none, group: none } }), false);
  assert.equal(p.hasReadRestriction({ restrictions: { user: { size: 1 }, group: none } }), true);
  assert.equal(p.hasReadRestriction({}), true);
  assert.equal(p.isRestrictedComment({ visibility: { type: 'role' } }), true);
  assert.equal(p.isRestrictedComment({ jsdPublic: false }), true);
  assert.equal(p.isRestrictedComment({ jsdPublic: true }), false);
});

test('quotes go into comments only for same-project Jira sources', () => {
  const d = (sourceType, sourceId) => ({ evidence: [{ sourceType, sourceId }] });
  assert.equal(p.quotableInProject(d('jira-issue', 'AB-1'), 'AB'), true);
  assert.equal(p.quotableInProject(d('jira-comment', 'AB-1/10'), 'AB'), true);
  assert.equal(p.quotableInProject(d('jira-issue', 'ABC-1'), 'AB'), false);
  assert.equal(p.quotableInProject(d('confluence-page', '123'), 'AB'), false);
  assert.equal(p.quotableInProject({ evidence: [] }, 'AB'), false);
});

test('hidden decisions lose all content, and results lose reasoning', () => {
  const d = { id: 'DEC-A1', statement: 'secret', approver: 'x', evidence: [{ quote: 'secret' }], status: 'active' };
  assert.ok(!JSON.stringify(p.decisionView(d, false, 'active')).includes('secret'));
  const result = {
    reason: 'secret',
    findings: [
      { decisionId: 'DEC-A1', decisionQuote: 'secret', reasoning: 'secret', reason: 'secret' },
      { decisionId: 'DEC-B2', decisionQuote: 'open', reasoning: 'also secret', reason: 'ok' },
    ],
  };
  const out = p.redactResult(result, new Set(['DEC-A1']));
  assert.ok(!JSON.stringify(out).includes('secret'));
  assert.equal(out.findings[1].decisionQuote, 'open');
  assert.equal(p.redactResult(result, new Set()), result);
});

test('cache freshness and dismissal depend on the content hash', () => {
  const result = { state: 'conflict', contentHash: 'h', decisionsVersion: 1, findings: [{ decisionId: 'DEC-A1', state: 'conflict' }] };
  const now = { contentHash: 'h', decisionsVersion: 1, activeIds: new Set(['DEC-A1']) };
  assert.equal(p.isFreshCheck(result, now), true);
  assert.equal(p.isFreshCheck(result, { ...now, decisionsVersion: 2 }), false);
  assert.equal(p.isFreshCheck(result, { ...now, promptVersion: 'newer' }), false);
  assert.equal(p.isFreshCheck(result, { ...now, activeIds: new Set() }), false);
  assert.equal(p.isFreshCheck({ ...result, state: 'error' }, now), false);
  const fb = [{ action: 'dismissed', decisionId: 'DEC-A1', contentHash: 'h' }];
  assert.equal(p.openConflicts(result, fb).length, 0);
  assert.equal(p.openConflicts({ ...result, contentHash: 'new' }, fb).length, 1);
});

test('the side bar label never shows a failed or dismissed check as a live conflict', () => {
  const label = (r, o) => p.statusLabel(r, o).label;
  assert.equal(label(null), 'Not checked');
  assert.equal(label({ state: 'conflict' }, { checking: true, open: 1 }), 'Checking');
  assert.equal(label({ state: 'error', error: { kind: 'http' } }), 'Check failed');
  assert.equal(label({ state: 'conflict' }, { open: 1 }), 'Conflict');
  assert.equal(label({ state: 'conflict' }, { open: 0 }), 'No open conflict');
  assert.equal(label({ state: 'related' }), 'Related, not proven');
  assert.equal(label({ state: 'none' }), 'Nothing found');
});
