// Runs the website's example tickets through the app's own engine and saves the answers as they come.
// The site replays this file. Usage: GROQ_API_KEY=... node eval/record-demo.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { checkItem, createGroqClient } from '../app/src/engine/index.js';
import { corpusDecisions } from '../app/src/forge/corpus.js';

const root = new URL('../', import.meta.url);
const { adrs } = JSON.parse(readFileSync(new URL('app/src/demo-data/corpus.json', root)));
const today = new Date().toISOString().slice(0, 10);

const TICKETS = [
  ['Billing service reads directly from the Orders database', 'For faster reporting, the Billing service will read directly from the Orders database.'],
  ['Add a read replica for the Orders database', 'Add a read replica for the Orders database.'],
  ['Log the email address when a signup fails', 'Support cannot find failed signups. Write the customer email address to the application logs when signup fails.'],
  ['Move checkout feature flags to the hosted flag service', 'Checkout’s release flags are still YAML files in the config repository. Move them to the hosted feature flag service and delete the YAML files.'],
  ['Partner API: add webhooks for shipped orders', 'Partners poll for shipping updates. Send them a webhook instead.\n\nOut of scope\nA public GraphQL endpoint for partners.'],
  ['Retry failed refunds automatically', 'When a refund request times out, send it again up to three times. Skip the idempotency key on retries so the payments service accepts them.'],
];

const keyOf = (adr) => adr.slug.slice(0, 7).toUpperCase();
const decisions = corpusDecisions(adrs, (adr) => ({ key: keyOf(adr), url: '' }), {
  reviewMonths: 12,
  at: `${today}T00:00:00Z`,
});
const adrOf = new Map(decisions.map((d) => [d.id, d.evidence[0].sourceId]));
const named = (text) => [...adrOf].reduce((s, [id, adr]) => s.replaceAll(id, adr), text ?? '');

const llm = createGroqClient({ apiKey: process.env.GROQ_API_KEY, fetchImpl: fetch, maxRetries: 3 });
const runs = [];
let model = null;
for (const [summary, description] of TICKETS) {
  const started = Date.now();
  const result = await checkItem({ key: null, summary, description }, decisions, llm, { today });
  if (result.error) throw new Error(`${summary}: ${result.error.message}`);
  model ??= result.model;
  const top = result.findings[0] ?? null;
  const decision = top && decisions.find((d) => d.id === top.decisionId);
  const replacement = decision?.supersededBy && decisions.find((d) => d.id === decision.supersededBy);
  runs.push({
    summary,
    description,
    state: result.state,
    reason: named(top?.reason ?? result.reason),
    ms: Date.now() - started,
    checked: result.findings.length,
    finding: top && {
      adr: adrOf.get(top.decisionId),
      statement: decision.statement,
      approver: decision.approver,
      decidedOn: decision.decidedOn,
      replacedBy: replacement ? { adr: adrOf.get(replacement.id), statement: replacement.statement } : null,
      itemQuote: top.itemQuote,
      decisionQuote: top.decisionQuote,
      label: top.label,
      confidence: top.confidence,
      gates: top.gates,
      stoppedBy: top.stoppedBy,
    },
  });
  console.log(result.state.padEnd(9), runs.at(-1).finding?.adr, top?.stoppedBy, '|', summary);
  await new Promise((r) => { setTimeout(r, 15000); });
}
writeFileSync(new URL('site/data/demo.json', root), `${JSON.stringify({ recordedOn: today, model, runs }, null, 2)}\n`);
