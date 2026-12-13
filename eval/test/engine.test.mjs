// The harness against the shipped engine and its real Groq client, with a scripted endpoint.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { runEval } from '../run.mjs';
import { completion, fakeClock, tmp } from './fake-model.mjs';

const index = new URL('../../app/src/engine/index.js', import.meta.url);
const ready = existsSync(index);
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

/** Answers "contradicts" for the gold decision of a dev ticket and "unrelated" for the rest. */
function scriptedEndpoint() {
  const pool = JSON.parse(read('../decisions.json')).decisions;
  const gold = new Map(read('../cases.dev.json').trim().split('\n').map(JSON.parse)
    .map((c) => [c.item.summary, c.gold.decisionId]));
  return async (url, init) => {
    const user = JSON.parse(JSON.parse(init.body).messages[1].content);
    if (user.claimed) return completion('{"bothCanBeTrue":"no","reason":"scripted"}');
    const results = user.decisions.map(({ decisionId: id }) => (id === gold.get(user.ticket.summary)
      ? { decisionId: id, label: 'contradicts', confidence: 0.95, itemQuote: user.ticket.description.split('\n')[0],
          decisionQuote: pool.find((d) => d.id === id).statement, reasoning: 'scripted' }
      : { decisionId: id, label: 'unrelated', confidence: 0.9, itemQuote: null, decisionQuote: null, reasoning: 'scripted' }));
    return completion(JSON.stringify({ results }));
  };
}

test('dev split runs end to end through the engine with no errors', { skip: !ready }, async () => {
  const engine = await import(index.href);
  const clock = fakeClock();
  const { summary } = await runEval({
    split: 'dev', engine, apiKey: 'fake', fetchImpl: scriptedEndpoint(), cacheDir: tmp(), resultsDir: tmp(), copyTo: [],
    sleep: clock.sleep, now: clock.now, log: () => {},
  });
  for (const name of ['keywordOnly', 'llmAlone', 'noSecondPass', 'full']) {
    const m = summary.ablations[name];
    assert.equal(m.errors, 0, name);
    assert.equal(m.tp + m.fp + m.fn + m.tn, m.n + m.wrongDecision, name);
  }
  assert.equal(summary.ablations.full.fp, 0);
  assert.equal(summary.ablations.full.evidenceValidity, 1);
});
