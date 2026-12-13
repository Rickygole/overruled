import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCommentAdf } from '../comment.js';
import { adfToText } from '../text.js';
import { decision } from './fixtures.js';

const d = decision();
const finding = { decisionId: d.id, state: 'conflict', decisionQuote: 'No service reads\nanother database directly.', itemQuote: 'Billing will read it directly', reason: 'r' };

function walk(node, visit) {
  visit(node);
  node.content?.forEach((child) => walk(child, visit));
}

test('a conflict comment quotes both sides, links the source and carries the marker', () => {
  const adf = buildCommentAdf({ findings: [finding] }, d, 'See the Overruled panel.');
  assert.equal(adf.type, 'doc');
  assert.equal(adf.version, 1);
  const plain = adfToText(adf);
  for (const part of ['No service reads another database directly.', 'Billing will read it directly', 'Priya Raman', 'See the Overruled panel.', `Overruled:${d.id}`]) {
    assert.ok(plain.includes(part), part);
  }
  const hrefs = [];
  walk(adf, (n) => {
    if (n.type === 'text') assert.ok(n.text.length > 0);
    n.marks?.filter((m) => m.type === 'link').forEach((m) => hrefs.push(m.attrs.href));
  });
  assert.deepEqual(hrefs, [d.evidence[0].url]);
});

test('a cleared conflict says so and keeps the marker', () => {
  for (const findings of [[], [{ ...finding, state: 'related' }]]) {
    const plain = adfToText(buildCommentAdf({ findings }, d, ''));
    assert.match(plain, /no longer shown/);
    assert.ok(plain.includes(`Overruled:${d.id}`));
    assert.doesNotMatch(plain, /Billing will read it directly/);
  }
});

test('only web links are linked', () => {
  const unsafe = decision({ evidence: [{ ...d.evidence[0], url: 'javascript:alert(1)' }] });
  assert.doesNotMatch(JSON.stringify(buildCommentAdf({ findings: [finding] }, unsafe, '')), /javascript/);
});
