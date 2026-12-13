import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { corpusDecisions } from '../corpus.js';
import { verifyQuote, adfToText } from '../../engine/index.js';
import { textToAdf } from '../pure.js';

const { adrs } = JSON.parse(readFileSync(new URL('../../demo-data/corpus.json', import.meta.url), 'utf8'));
const refOf = (adr) => ({ key: `DEMO-${adrs.indexOf(adr) + 1}`, url: 'https://example.invalid/x' });

test('demo decisions link the superseded pair by id and are stable across runs', () => {
  const cfg = { reviewMonths: 12, at: '2026-12-13T00:00:00.000Z' };
  const decisions = corpusDecisions(adrs, refOf, cfg);
  assert.deepEqual(decisions.map((d) => d.id), corpusDecisions(adrs, refOf, cfg).map((d) => d.id));
  const old = decisions.find((d) => d.status === 'superseded');
  const replacement = decisions.find((d) => d.id === old.supersededBy);
  assert.equal(replacement.supersedes, old.id);
  assert.equal(decisions.filter((d) => d.status === 'proposed' && !d.confirmedBy).length, 1);
});

test('every demo quote survives the ADF round trip used for demo issues', () => {
  for (const adr of adrs) {
    const readBack = adfToText(textToAdf(adr.description));
    for (const d of adr.decisions) {
      for (const quote of Object.values(d.quotes)) assert.equal(verifyQuote(quote, readBack).ok, true, quote);
    }
  }
});
