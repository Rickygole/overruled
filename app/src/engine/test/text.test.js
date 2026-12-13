import test from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, normalizeLines, normalizeText, sha256Hex } from '../text.js';

test('normalizeText folds width, quotes, dashes and whitespace', () => {
  assert.equal(normalizeText('  \u201CWe\u201D won\u2019t \u2014 ever\u00A0\n\tshare  '), '"We" won\'t - ever share');
  assert.equal(normalizeText('\uFF2F\uFF52\uFF44\uFF45\uFF52\uFF53 \uFB01le'), 'Orders file');
  assert.equal(normalizeText('data\u200Bbase\u00AD and\uFEFF co\u2060de'), 'database and code');
  assert.equal(normalizeText('wait\u2026'), 'wait...');
  assert.equal(normalizeText('cafe\u0301'), normalizeText('caf\u00E9'));
});

test('normalizeText tolerates missing values and is idempotent', () => {
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(undefined), '');
  const once = normalizeText('A \u2013 \u00ABb\u00BB');
  assert.equal(normalizeText(once), once);
});

test('normalizeLines keeps line breaks only', () => {
  assert.equal(normalizeLines('one  two \r\n\n  three\u2028four'), 'one two\nthree\nfour');
});

test('sha256Hex is stable', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});

const t = (text, marks) => ({ type: 'text', text, ...(marks && { marks }) });
const p = (...content) => ({ type: 'paragraph', content });

test('adfToText joins blocks with newlines and inline nodes without them', () => {
  const adf = {
    type: 'doc',
    version: 1,
    content: [
      { type: 'heading', attrs: { level: 2 }, content: [t('ADR 1')] },
      p(t('Approved by '), { type: 'mention', attrs: { text: '@Priya Nair' } }, t(' on '), {
        type: 'date',
        attrs: { timestamp: '1760000000000' },
      }),
      {
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [p(t('first'))] },
          { type: 'listItem', content: [p(t('sec'), t('ond', [{ type: 'strong' }]))] },
        ],
      },
      { type: 'codeBlock', content: [t('select 1')] },
      p(t('a'), { type: 'hardBreak' }, t('b'), { type: 'inlineCard', attrs: { url: 'https://x.test/1' } }),
      { type: 'rule' },
      { type: 'expand', attrs: { title: 'More' }, content: [p(t('hidden'))] },
    ],
  };
  assert.equal(
    adfToText(adf),
    'ADR 1\nApproved by @Priya Nair on 2025-10-09\nfirst\nsecond\nselect 1\na\nbhttps://x.test/1\nMore\nhidden',
  );
});

test('adfToText drops struck-through text and survives junk', () => {
  assert.equal(adfToText({ type: 'doc', content: [p(t('keep '), t('gone', [{ type: 'strike' }]))] }), 'keep');
  assert.equal(adfToText(null), '');
  assert.equal(adfToText('nope'), '');
  assert.equal(adfToText({ type: 'doc', content: [null, 3, { type: 'mystery' }, p()] }), '');
});
