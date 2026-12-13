import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'));
const { adrs, background } = read('../../app/src/demo-data/corpus.json');
const { scenarios } = read('../../app/src/demo-data/scenarios.json');
const quotesPath = new URL('../../app/src/engine/quotes.js', import.meta.url);
const verifyQuote = existsSync(quotesPath) ? (await import(quotesPath.href)).verifyQuote : null;
const all = adrs.flatMap((a) => a.decisions.map((d) => ({ ...d, adr: a })));

test('every bundled quote is verbatim in its ADR description', () => {
  for (const d of all) {
    for (const [field, quote] of Object.entries(d.quotes)) {
      const at = `${d.adr.slug} ${field}`;
      assert.ok(d.adr.description.includes(quote), `${at}: not an exact substring`);
      assert.ok(quote.trim().split(/\s+/).length >= 4, `${at}: under 4 words`);
      if (verifyQuote) assert.equal(verifyQuote(quote, d.adr.description).ok, true, `${at}: engine rejects it`);
    }
    assert.equal(d.quotes.statement, d.statement);
    assert.equal(d.quotes.rationale, d.rationale);
    assert.ok(d.quotes.approver.includes(d.approver));
  }
});

test('corpus has one proposed decision and one consistent superseded pair', () => {
  assert.equal(all.filter((d) => d.status === 'proposed').length, 1);
  const old = all.filter((d) => d.status === 'superseded');
  const newer = all.filter((d) => d.supersedes);
  assert.equal(old.length, 1);
  assert.equal(newer.length, 1);
  assert.equal(newer[0].supersedes, old[0].adr.slug);
  assert.equal(newer[0].status, 'active');
  assert.ok(newer[0].decidedOn > old[0].decidedOn);
  assert.ok(background.length > 0);
});

test('active demo decisions are not stale before March 2027 at 12-month review', () => {
  for (const d of all.filter((x) => x.status === 'active')) assert.ok(d.decidedOn >= '2026-03-01', d.adr.slug);
});

test('three scenarios point at real decisions', () => {
  assert.deepEqual(scenarios.map((s) => s.id), ['catch', 'refuse', 'superseded']);
  const slugs = new Set(adrs.map((a) => a.slug));
  for (const s of scenarios) assert.ok(slugs.has(s.decisionSlug) && s.summary && s.description);
});
