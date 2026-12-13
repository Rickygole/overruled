// Shared synthetic test data. Not a test file.
import { evidence } from '../decisions.js';

export const TODAY = '2026-12-13';

export function decision(overrides = {}) {
  const statement = overrides.statement
    ?? "No service reads or writes another service's database; data is fetched through that service's API.";
  return {
    id: 'DEC-ORDERS',
    statement,
    rationale: 'Direct reads turn a private schema into a public contract.',
    approver: 'Priya Raman',
    decidedOn: '2026-04-14',
    reviewOn: '2027-04-14',
    status: 'active',
    supersedes: null,
    supersededBy: null,
    entities: ['orders-db', 'billing-service'],
    scope: 'All backend services',
    evidence: [evidence('jira-issue', 'ADR-1', 'https://example.invalid/browse/ADR-1', statement)],
    extractedBy: { by: 'demo-bundle' },
    confirmedBy: { accountId: 'u1', at: '2026-04-14T00:00:00Z' },
    createdAt: '2026-04-14T00:00:00Z',
    ...overrides,
  };
}

export const catchItem = {
  key: 'APP-1',
  summary: 'Billing service reads directly from the Orders database',
  description: 'For faster reporting, the Billing service will read directly from the Orders database.',
};

export const replicaItem = {
  key: 'APP-2',
  summary: 'Add a read replica for the Orders database',
  description: 'Add a read replica for the Orders database.',
};

/** A model verdict that passes every gate against decision() and catchItem. */
export function verdict(overrides = {}) {
  return {
    decisionId: 'DEC-ORDERS',
    label: 'contradicts',
    confidence: 0.95,
    itemQuote: 'the Billing service will read directly from the Orders database',
    decisionQuote: "No service reads or writes another service's database",
    reasoning: 'Billing would read a database it does not own.',
    ...overrides,
  };
}

/** Fake Llm. Each reply is a JSON value, an Error to throw, or a function of the request. */
export function fakeLlm(...replies) {
  const calls = [];
  return {
    calls,
    async completeJson(req) {
      calls.push(req);
      if (!replies.length) throw new Error(`unexpected ${req.task} call`);
      const next = replies.shift();
      if (next instanceof Error) throw next;
      const json = typeof next === 'function' ? next(req) : next;
      return { json, model: 'fake-model', usage: { prompt_tokens: 1, completion_tokens: 1 } };
    },
  };
}
