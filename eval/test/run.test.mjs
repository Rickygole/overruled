import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createPacedFetch, runEval } from '../run.mjs';
import { completion, fakeClock, stubEngine, tmp } from './fake-model.mjs';

const quiet = () => {};
const call = (f, i) => f.fetch('https://example.invalid/chat', { body: JSON.stringify({ messages: [{ content: `q${i}` }], max_tokens: 100 }) });
const paced = (over) => {
  const clock = fakeClock();
  const f = createPacedFetch({ cacheDir: tmp(), apiKey: 'k', maxCalls: 100, sleep: clock.sleep, now: clock.now, fetchImpl: async () => completion('{}', 3000), ...over });
  return { f, clock };
};

test('stays under 8000 tokens a minute and caches responses', async () => {
  const { f, clock } = paced();
  await call(f, 1); await call(f, 2);
  assert.equal(clock.slept, 0);
  await call(f, 3); // 6000 used + about 101 fits under 8000
  await call(f, 4); // 9000 used
  assert.ok(clock.slept >= 59_000);
  await call(f, 1);
  assert.equal(f.state.calls, 4);
  assert.equal(f.state.cacheHits, 1);
});

test('waits out a short 429, stops on a long one or on max-calls', async () => {
  let n = 0;
  const short = paced({ fetchImpl: async () => (n++ ? completion('{}') : new Response('{}', { status: 429, headers: { 'retry-after': '3' } })) });
  assert.equal((await call(short.f, 1)).status, 200);
  assert.equal(short.clock.slept, 4000);
  const long = paced({ fetchImpl: async () => new Response('{}', { status: 429, headers: { 'retry-after': '3600' } }) });
  await call(long.f, 1);
  assert.match(long.f.state.abort, /quota/);
  const capped = paced({ maxCalls: 1 });
  await call(capped.f, 1); await call(capped.f, 2);
  assert.match(capped.f.state.abort, /max-calls/);
});

test('an interrupted run resumes from the cache and writes raw counts', async () => {
  const cacheDir = tmp();
  const resultsDir = tmp();
  const clock = fakeClock();
  let network = 0;
  const base = {
    split: 'dev', engine: stubEngine, apiKey: 'k', cacheDir, resultsDir, copyTo: [], log: quiet, sleep: clock.sleep, now: clock.now,
    fetchImpl: async () => { network += 1; return completion('{"state":"none"}'); },
  };
  const first = await runEval({ ...base, maxCalls: 5 });
  assert.equal(first.done, 5);
  assert.equal(readdirSync(resultsDir).length, 0);
  const { summary, outPath } = await runEval(base);
  assert.equal(network, summary.nCases);
  const m = summary.ablations.full;
  assert.equal(m.tp + m.fp + m.fn + m.tn + m.errors, m.n + m.wrongDecision);
  assert.equal(m.tp, 0);
  assert.equal(m.recall, 0);
  assert.equal(JSON.parse(readFileSync(outPath, 'utf8')).cases[0].raw.length, 1);
});

test('test split needs --final, runs once per prompt version and copies the summary', async () => {
  const clock = fakeClock();
  const out = join(tmp(), 'eval-results.json');
  const base = {
    split: 'test', engine: stubEngine, apiKey: 'k', cacheDir: tmp(), resultsDir: tmp(), copyTo: [out], log: quiet,
    sleep: clock.sleep, now: clock.now, fetchImpl: async () => completion('{"state":"none"}'),
  };
  await assert.rejects(runEval(base), /--final/);
  await assert.rejects(runEval({ ...base, final: true, threshold: 0.5 }), /dev only/);
  await runEval({ ...base, final: true });
  assert.ok(existsSync(out));
  await assert.rejects(runEval({ ...base, final: true }), /already run/);
});
