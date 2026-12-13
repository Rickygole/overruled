import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

const url = (p) => new URL(p, import.meta.url);
const text = (p) => readFileSync(url(p), 'utf8');
const pool = JSON.parse(text('../decisions.json'));
const load = (split) => text(`../cases.${split}.json`).trim().split('\n').map(JSON.parse);

for (const [split, min] of [['dev', 30], ['test', 40]]) {
  test(`${split} cases are well formed and labels point at flaggable decisions`, () => {
    const cases = load(split);
    assert.ok(cases.length >= min);
    assert.equal(new Set(cases.map((c) => c.id)).size, cases.length);
    for (const c of cases) {
      assert.ok(c.item.summary && c.item.description, c.id);
      assert.ok(['contradicts', 'consistent', 'unrelated', 'adversarial'].includes(c.group), c.id);
      if (c.gold.state === 'no_conflict') { assert.equal(c.gold.decisionId, null, c.id); continue; }
      const d = pool.decisions.find((x) => x.id === c.gold.decisionId);
      assert.ok(d, c.id);
      assert.equal(d.split, split, c.id);
      assert.equal(d.status, 'active', c.id);
      assert.ok(d.reviewOn >= pool.today, `${c.id}: stale decision cannot be a gold conflict`);
    }
  });
}

test('locked test set and decision pool are unchanged', { skip: !existsSync(url('../LOCK.json')) }, () => {
  const lock = JSON.parse(text('../LOCK.json'));
  const sha = (p) => createHash('sha256').update(text(p)).digest('hex');
  assert.equal(sha('../cases.test.json'), lock.sha256);
  assert.equal(sha('../decisions.json'), lock.decisionsSha256);
});
