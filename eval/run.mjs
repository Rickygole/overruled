// Runs the shipped engine over the labelled cases.
//   node --env-file=.env eval/run.mjs --split dev [--plan] [--max-calls 200] [--threshold 0.75]
//   node --env-file=.env eval/run.mjs --split test --final
// Every model response is cached in eval/cache/, so an interrupted run resumes by running it again.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { score } from './metrics.mjs';

const EVAL = dirname(fileURLToPath(import.meta.url));
const ROOT = join(EVAL, '..');
const TPM = 8000;
const RPD = 1000;
export const VARIANTS = {
  full: { useGates: true, secondPass: true },
  noSecondPass: { useGates: true, secondPass: false },
  llmAlone: { useGates: false, secondPass: false },
};

const sha = (s) => createHash('sha256').update(s).digest('hex');
const readJson = (p, fallback) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : fallback);
function writeJson(path, value) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.tmp`, JSON.stringify(value, null, 2));
  renameSync(`${path}.tmp`, path);
}
// The paced fetch waits for the rate limit, so the app's own reply timeout would fail cases the
// model was never asked about.
const PACED_TIMEOUT_MS = 30 * 60_000;
const loadCases = (path) => readFileSync(path, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
const estimateTokens = (body) => {
  const req = JSON.parse(body);
  const chars = (req.messages ?? []).reduce((n, m) => n + String(m.content).length, 0);
  return Math.ceil(chars / 3.5) + (req.max_completion_tokens ?? req.max_tokens ?? 1024);
};

/**
 * A fetch that caches raw responses and keeps inside the rate limits. The engine's own client
 * sits on top of it, so cached and live runs go through identical parsing code.
 * When it cannot serve a request it sets `state.abort`; the runner then stops without
 * recording the case, and a later run picks up from the cache.
 */
export function createPacedFetch({ fetchImpl, cacheDir, apiKey, maxCalls, sleep, now }) {
  const ledgerPath = join(cacheDir, 'ledger.json');
  const state = { abort: null, calls: 0, cacheHits: 0, served: [] };
  const reply = (status, body) => new Response(body, { status, headers: { 'content-type': 'application/json' } });
  const stop = (reason) => {
    state.abort = reason;
    return reply(503, '{"error":{"message":"run stopped"}}');
  };

  async function reserve(tokens) {
    for (;;) {
      const t = now();
      const ledger = readJson(ledgerPath, []).filter((e) => t - e.t < 86_400_000);
      if (ledger.length >= RPD) return false;
      const minute = ledger.filter((e) => t - e.t < 60_000);
      const used = minute.reduce((n, e) => n + e.tokens, 0);
      if (!minute.length || used + tokens <= TPM) {
        ledger.push({ t, tokens });
        writeJson(ledgerPath, ledger);
        return true;
      }
      await sleep(60_000 - (t - minute[0].t) + 50);
    }
  }
  function settle(actual) {
    const ledger = readJson(ledgerPath, []);
    if (ledger.length && actual) ledger[ledger.length - 1].tokens = actual;
    writeJson(ledgerPath, ledger);
  }

  async function fetch(url, init) {
    const key = sha(`${url}\n${init.body}`);
    const path = join(cacheDir, `${key}.json`);
    const hit = readJson(path, null);
    if (hit) {
      state.cacheHits += 1;
      state.served.push({ key, status: hit.status, body: hit.body });
      return reply(hit.status, hit.body);
    }
    if (state.abort) return stop(state.abort);
    if (!apiKey) return stop('GROQ_API_KEY is not set');
    for (let attempt = 0; attempt < 5; attempt += 1) {
      if (state.calls >= maxCalls) return stop(`--max-calls ${maxCalls} reached`);
      if (!(await reserve(estimateTokens(init.body)))) return stop(`${RPD} requests used in the last 24 hours`);
      state.calls += 1;
      let res;
      let body;
      try {
        res = await fetchImpl(url, init);
        body = await res.text();
      } catch (err) {
        if (attempt === 4) return stop(`network error: ${err.message}`);
        await sleep(5000 * (attempt + 1));
        continue;
      }
      if (res.status === 429) {
        const wait = Number(res.headers.get('retry-after') ?? 60);
        if (wait > 120) return stop(`Groq quota exhausted, retry after ${wait} s`);
        await sleep((wait + 1) * 1000);
        continue;
      }
      if (res.status >= 500) {
        await sleep(5000 * (attempt + 1));
        continue;
      }
      // A JSON-mode failure is a real model outcome, so it is cached like a success.
      if (!res.ok && !(res.status === 400 && body.includes('json_validate_failed'))) {
        return stop(`HTTP ${res.status} from the model API`);
      }
      try { settle(JSON.parse(body).usage?.total_tokens); } catch { /* non-JSON body: keep the estimate */ }
      writeJson(path, { status: res.status, body, at: new Date(now()).toISOString() });
      state.served.push({ key, status: res.status, body });
      return reply(res.status, body);
    }
    return stop('the model API kept failing');
  }
  return { fetch, state };
}

function checkLock(evalDir) {
  const lock = readJson(join(evalDir, 'LOCK.json'), null);
  if (!lock) throw new Error('LOCK.json is missing');
  for (const [file, expected] of [['cases.test.json', lock.sha256], ['decisions.json', lock.decisionsSha256]]) {
    if (sha(readFileSync(join(evalDir, file))) !== expected) throw new Error(`sha mismatch: ${file} changed after the lock`);
  }
  return lock;
}

/** Baseline with no model: flag the best-ranked active decision that shares a strong tag. */
function keywordOnly(engine, item, decisions, today) {
  const active = decisions.filter((d) => engine.effectiveStatus(d, today) === 'active');
  const hit = engine.retrieveCandidates(item, active, { k: 5, today }).find(
    (c) => c.sharedTags.some((t) => engine.isStrongTag(t)),
  );
  const findings = hit ? [{ decisionId: hit.decision.id, state: 'conflict' }] : [];
  return { state: hit ? 'conflict' : 'none', findings, error: null, llmCalls: 0 };
}

function gitSha() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

export async function runEval({
  split, final = false, planOnly = false, maxCalls = 200, threshold,
  engine, apiKey, fetchImpl = globalThis.fetch,
  evalDir = EVAL, cacheDir = join(evalDir, 'cache'), resultsDir = join(evalDir, 'results'),
  copyTo = [join(ROOT, 'app/src/demo-data/eval-results.json'), join(ROOT, 'site/data/eval-results.json')],
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, log = console.log,
}) {
  if (!['dev', 'test'].includes(split)) throw new Error('--split must be dev or test');
  const promptVersion = engine.PROMPT_VERSION;
  if (split === 'test') {
    if (!final) throw new Error('the test split only runs with --final');
    if (threshold !== undefined) throw new Error('the threshold is tuned on dev only');
    checkLock(evalDir);
    const done = (existsSync(resultsDir) ? readdirSync(resultsDir) : []).find(
      (f) => f.startsWith('test-') && readJson(join(resultsDir, f), {}).promptVersion === promptVersion,
    );
    if (done) throw new Error(`test already run for prompt version ${promptVersion} (${done})`);
  }

  const pool = readJson(join(evalDir, 'decisions.json'));
  const decisions = pool.decisions.filter((d) => d.split === split);
  const cases = loadCases(join(evalDir, `cases.${split}.json`));
  const cfg = { threshold: threshold ?? 0.75, today: pool.today, decisionsVersion: 1 };

  let classifyCalls = 0;
  let tokens = 0;
  for (const c of cases) {
    const active = decisions.filter((d) => engine.effectiveStatus(d, cfg.today) === 'active');
    const cands = engine.retrieveCandidates(c.item, active, { k: 5, today: cfg.today }).map((x) => x.decision);
    if (!cands.length) continue;
    classifyCalls += 1;
    const p = engine.classifyPrompt(c.item, cands);
    tokens += Math.ceil((p.system.length + p.user.length) / 3.5) + 1000;
  }
  log(`plan: split=${split} cases=${cases.length} prompt=${promptVersion} threshold=${cfg.threshold}`);
  log(`plan: ${classifyCalls} classify calls, plus one second pass per "contradicts" label; cached responses are not re-sent`);
  log(`plan: about ${tokens} classify tokens, at least ${Math.ceil(tokens / TPM)} min uncached; cap ${maxCalls} calls`);
  if (planOnly) return { planned: classifyCalls };

  const paced = createPacedFetch({ fetchImpl, cacheDir, apiKey, maxCalls, sleep, now });
  const llm = engine.createGroqClient({ apiKey: apiKey || 'cache-only', fetchImpl: paced.fetch, sleep, timeoutMs: PACED_TIMEOUT_MS });
  const results = { keywordOnly: [], llmAlone: [], noSecondPass: [], full: [] };
  const perCase = [];
  const models = new Set();

  for (const c of cases) {
    paced.state.served = [];
    const outputs = {};
    // "full" runs first so the ablations reuse its cached responses.
    for (const [name, flags] of Object.entries(VARIANTS)) {
      outputs[name] = await engine.checkItem(c.item, decisions, llm, { ...cfg, ...flags });
      if (paced.state.abort) {
        log(`stopped at ${c.id}: ${paced.state.abort}`);
        log(`${perCase.length}/${cases.length} cases done; responses are cached, run the same command to resume`);
        return { aborted: paced.state.abort, done: perCase.length };
      }
    }
    outputs.keywordOnly = keywordOnly(engine, c.item, decisions, cfg.today);
    for (const [name, r] of Object.entries(outputs)) {
      results[name].push({ id: c.id, ...r });
      if (r.model) models.add(r.model);
    }
    const raw = [...new Map(paced.state.served.map((s) => [s.key, s])).values()];
    perCase.push({ id: c.id, group: c.group, gold: c.gold, outputs, raw });
    log(`${c.id} ${outputs.full.state} (gold ${c.gold.state}) calls=${paced.state.calls} cached=${paced.state.cacheHits}`);
  }

  const scoring = { decisions, verifyQuote: engine.verifyQuote };
  const ablations = {};
  for (const [name, rs] of Object.entries(results)) ablations[name] = score(rs, cases, scoring);
  const groups = {};
  for (const g of new Set(cases.map((c) => c.group))) {
    groups[g] = score(results.full, cases.filter((c) => c.group === g), scoring);
  }
  const date = new Date(now()).toISOString().slice(0, 10);
  const summary = {
    status: 'complete', split, final, date, promptVersion, models: [...models], model: [...models].join(', '), gitSha: gitSha(),
    threshold: cfg.threshold, today: cfg.today, nCases: cases.length, cases: cases.length,
    labelNote: 'One person wrote all cases and labels. Synthetic data.',
    ablations, groups,
  };
  const outPath = join(resultsDir, `${split}-${date}${split === 'test' ? `-${sha(promptVersion).slice(0, 6)}` : ''}.json`);
  writeJson(outPath, { ...summary, cases: perCase });
  if (split === 'test') for (const p of copyTo) writeJson(p, summary);
  for (const [name, m] of Object.entries(ablations)) {
    log(`${name}: tp=${m.tp} fp=${m.fp} fn=${m.fn} tn=${m.tn} errors=${m.errors} wrongDecision=${m.wrongDecision}`);
  }
  log(`wrote ${outPath}`);
  return { summary, outPath };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({
    options: {
      split: { type: 'string', default: 'dev' }, final: { type: 'boolean' }, plan: { type: 'boolean' },
      'max-calls': { type: 'string', default: '200' }, threshold: { type: 'string' },
    },
  });
  try {
    const engine = await import('../app/src/engine/index.js');
    const out = await runEval({
      split: values.split, final: values.final, planOnly: values.plan, engine,
      maxCalls: Number(values['max-calls']), apiKey: process.env.GROQ_API_KEY,
      threshold: values.threshold === undefined ? undefined : Number(values.threshold),
    });
    if (out.aborted) process.exitCode = 2;
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
}
