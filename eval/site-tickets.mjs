// Writes the 44 held-out tickets and what each version did with them, for the website.
// Reads the saved final run; makes no model calls. Usage: node eval/site-tickets.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const RUN = 'results/test-2026-12-13-fb04dc.json';
const VERSIONS = ['full', 'noSecondPass', 'llmAlone', 'keywordOnly'];

const run = JSON.parse(read(RUN));
const decisions = new Map(JSON.parse(read('decisions.json')).decisions.map((d) => [d.id, d]));
const items = new Map(read('cases.test.json').trim().split('\n').map((line) => JSON.parse(line)).map((c) => [c.id, c.item]));

/** Same rule as metrics.mjs: a conflict counts as caught only if it names the right decision. */
function outcome(result, gold) {
  const flagged = result.findings.filter((f) => f.state === 'conflict').map((f) => f.decisionId);
  if (gold.state === 'conflict') return flagged.includes(gold.decisionId) ? 'hit' : 'miss';
  return result.state === 'conflict' ? 'wrong' : 'ok';
}

const tickets = run.cases.map(({ id, gold, outputs }) => {
  const wrongly = VERSIONS.map((v) => outputs[v]).find((o) => gold.state !== 'conflict' && o.state === 'conflict');
  const full = outputs.full.findings;
  // Show the decision that matters most: the broken one, the one wrongly flagged, one no longer in force, then a related one.
  const decisionId = gold.decisionId
    ?? full.find((f) => f.stoppedBy === 'status')?.decisionId
    ?? wrongly?.findings.find((f) => f.state === 'conflict').decisionId
    ?? (full.find((f) => f.state === 'related') ?? full[0])?.decisionId;
  const finding = outputs.full.findings.find((f) => f.decisionId === decisionId);
  const decision = decisions.get(decisionId);
  return {
    summary: items.get(id).summary,
    description: items.get(id).description,
    breaks: gold.state === 'conflict',
    decision: decision ? { statement: decision.statement, approver: decision.approver } : null,
    itemQuote: finding?.itemQuote ?? null,
    decisionQuote: finding?.decisionQuote ?? null,
    why: finding?.reason?.replaceAll(decisionId, 'this decision').replace(/DEC-\w+/g, 'a newer one').replace(/^this/, 'This') ?? null,
    did: Object.fromEntries(VERSIONS.map((v) => [v, outcome(outputs[v], gold)])),
  };
}).sort((a, b) => Number(b.breaks) - Number(a.breaks));

for (const v of VERSIONS) {
  const count = (kind) => tickets.filter((t) => t.did[v] === kind).length;
  const m = run.ablations?.[v] ?? {};
  console.log(v, { hit: count('hit'), miss: count('miss'), wrong: count('wrong'), ok: count('ok') }, 'run says tp', (m.metrics ?? m).tp);
}
writeFileSync(new URL('../site/data/tickets.json', import.meta.url), `${JSON.stringify({ date: run.date, model: run.model, tickets }, null, 1)}\n`);
