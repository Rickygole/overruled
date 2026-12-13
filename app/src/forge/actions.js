// Rovo agent and MCP actions. Read only. Everything is filtered by what the calling user may see.
import { checkItem, effectiveStatus, contentHash, PROMPT_VERSION } from '../engine/index.js';
import { getLlm } from './llm-port.js';
import { readItem } from './jira.js';
import { HttpError, isAuthNeeded } from './request.js';
import { visibilityChecker } from './visibility.js';
import * as store from './store.js';
import * as p from './pure.js';

/** Actions answer with an `error` field, so an agent can relay it instead of guessing. */
const action = (name, run) => async (payload) => {
  // The name only: what people ask about never goes to the logs.
  console.log(`Action ${name}`);
  try {
    return await run(payload ?? {});
  } catch (error) {
    if (isAuthNeeded(error)) throw error;
    if (error instanceof p.InputError) return { error: error.message };
    if (error instanceof HttpError && [403, 404].includes(error.status)) return { error: 'Not found, or you do not have access.' };
    console.error('Action failed', error.message);
    return { error: 'Overruled could not complete the request. No result was guessed.' };
  }
};

const summaryOf = (d, today) => ({
  decisionId: d.id,
  statement: d.statement,
  status: effectiveStatus(d, today),
  approver: d.approver,
  decidedOn: d.decidedOn,
  reviewOn: d.reviewOn,
  url: d.evidence[0]?.url ?? '',
});

const STATUSES = ['active', 'proposed', 'stale', 'superseded', 'rejected'];

export const searchDecisions = action('search-decisions', async (payload) => {
  const query = p.textOf(payload.query, 'query', { max: 200 }).toLowerCase();
  const status = p.textOf(payload.status, 'status', { max: 20, required: false }).toLowerCase();
  if (status && !STATUSES.includes(status)) throw new p.InputError(`status must be one of ${STATUSES.join(', ')}`);

  const today = p.todayOf();
  const words = query.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  const scored = (await store.getDecisions())
    .filter((d) => !status || effectiveStatus(d, today) === status)
    .map((d) => {
      const text = [d.statement, d.rationale, d.scope, ...(d.entities ?? [])].join(' ').toLowerCase();
      return { d, score: words.filter((w) => text.includes(w)).length };
    })
    .filter((s) => s.score > 0 || words.length === 0)
    .sort((a, b) => b.score - a.score || String(b.d.decidedOn).localeCompare(String(a.d.decidedOn)));

  const isVisible = visibilityChecker();
  const decisions = [];
  for (const { d } of scored) {
    if (decisions.length === 10) break;
    if (await isVisible(d)) decisions.push(summaryOf(d, today));
  }
  return {
    summary: decisions.length ? `${decisions.length} recorded decision(s) match.` : 'I have no recorded decision on that.',
    decisions,
  };
});

export const explainDecision = action('explain-decision', async (payload) => {
  const id = p.decisionIdOf(payload.decisionId);
  const decision = await store.getDecision(id);
  if (!decision || !(await visibilityChecker()(decision))) {
    return { error: 'Not found, or you do not have access.' };
  }
  return {
    ...summaryOf(decision, p.todayOf()),
    rationale: decision.rationale,
    scope: decision.scope,
    supersedes: decision.supersedes,
    supersededBy: decision.supersededBy,
    quotes: decision.evidence.map((e) => ({ quote: e.quote, url: e.url })),
  };
});

export const checkConflict = action('check-conflict', async (payload) => {
  const issueKey = payload.issueKey ? p.issueKeyOf(String(payload.issueKey).toUpperCase()) : null;
  if (!issueKey && !String(payload.text ?? '').trim()) throw new p.InputError('Pass the proposed work as text, or an issueKey.');
  const text = p.textOf(payload.text, 'text', { max: 4000, required: !issueKey });

  // With an issue key the issue is what gets checked, read with the caller's permissions.
  const issue = issueKey ? await readItem(issueKey, 'user') : null;
  if (issue?.securityLevel) throw new p.InputError(p.SECURED_ISSUE);
  // Free text stays in one field. Splitting it could cut a "not" off from what it negates.
  const item = issue ? issue.item : { key: null, summary: '', description: text };

  const [decisions, decisionsVersion, settings] = await Promise.all([
    store.getDecisions(),
    store.getDecisionsVersion(),
    store.getSettings(),
  ]);
  const today = p.todayOf();
  const isVisible = visibilityChecker();

  const cached = issueKey ? await store.getCheck(issueKey) : null;
  const activeIds = new Set(decisions.filter((d) => effectiveStatus(d, today) === 'active').map((d) => d.id));
  let result = cached;
  if (!p.isFreshCheck(cached, { contentHash: contentHash(item), decisionsVersion, activeIds, promptVersion: PROMPT_VERSION })) {
    if (!(await store.takePersonalTurn(payload.context?.accountId))) throw new p.InputError(p.PERSONAL_LIMIT_REACHED);
    // Only decisions the caller can read are offered to the model.
    const readable = [];
    for (const d of decisions) if (await isVisible(d)) readable.push(d);
    result = await checkItem(item, readable, getLlm(), { threshold: settings.threshold, today, decisionsVersion });
  }

  const byId = new Map(decisions.map((d) => [d.id, d]));
  const hidden = new Set();
  for (const f of result.findings) {
    const d = byId.get(f.decisionId);
    if (!d || !(await isVisible(d))) hidden.add(f.decisionId);
  }
  const safe = p.redactResult(result, hidden);
  return {
    summary: safe.error ? safe.error.message : safe.reason,
    state: safe.state,
    abstained: safe.abstained,
    reason: safe.reason,
    findings: safe.findings
      .filter((f) => !hidden.has(f.decisionId))
      .map((f) => ({
        decisionId: f.decisionId,
        state: f.state,
        approver: byId.get(f.decisionId).approver,
        decisionQuote: f.decisionQuote,
        itemQuote: f.itemQuote,
        url: byId.get(f.decisionId).evidence[0]?.url ?? '',
        stoppedBy: f.stoppedBy,
      })),
  };
});
