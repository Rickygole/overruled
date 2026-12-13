// Turns the bundled demo corpus into Decision records. No Forge imports, so it is testable in Node.
import { decisionId, addMonths } from '../engine/index.js';
import { evidence as evidenceOf } from '../engine/decisions.js';

/**
 * @param {object[]} adrs corpus.json `adrs`
 * @param {(adr) => {key: string, url: string}} refOf where each ADR lives
 */
export function corpusDecisions(adrs, refOf, { reviewMonths, at }) {
  const bySlug = new Map();
  for (const adr of adrs) {
    for (const source of adr.decisions) {
      const { key, url } = refOf(adr);
      const evidence = ['statement', 'rationale', 'approver']
        .filter((field) => source.quotes[field])
        .map((field) => evidenceOf('jira-issue', key, url, source.quotes[field]));
      const reviewed = source.status !== 'proposed';
      bySlug.set(adr.slug, {
        id: decisionId('jira-issue', key, source.quotes.statement),
        statement: source.statement,
        rationale: source.rationale,
        approver: source.approver,
        decidedOn: source.decidedOn,
        reviewOn: addMonths(source.decidedOn, reviewMonths),
        status: source.status,
        supersedes: source.supersedes ?? null, // a slug until every id is known
        supersededBy: null,
        entities: source.entities,
        scope: source.scope,
        evidence,
        extractedBy: { by: 'demo-bundle' },
        confirmedBy: reviewed ? { accountId: 'demo-loader', at } : null,
        createdAt: at,
      });
    }
  }
  for (const decision of bySlug.values()) {
    const old = decision.supersedes && bySlug.get(decision.supersedes);
    decision.supersedes = old ? old.id : null;
    if (old) old.supersededBy = decision.id;
  }
  return [...bySlug.values()];
}
