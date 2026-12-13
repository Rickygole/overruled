// Scoring. Positive means "the decision in the gold label should be flagged as a conflict".

const ratio = (a, b) => (b ? a / b : null);

/**
 * results: [{ id, state, error, findings }] (CheckResult plus the case id).
 * A conflict on the wrong decision counts as both fp and fn (also reported as wrongDecision),
 * so tp + fp + fn + tn + errors === n + wrongDecision.
 * Errors are counted separately; an error on a gold conflict still lowers recall.
 */
export function score(results, cases, { decisions = [], verifyQuote } = {}) {
  const byId = new Map(results.map((r) => [r.id, r]));
  const m = { n: cases.length, tp: 0, fp: 0, fn: 0, tn: 0, errors: 0, abstained: 0, wrongDecision: 0, extraFlags: 0 };
  let goldConflicts = 0;
  let shown = 0;
  let verified = 0;
  for (const c of cases) {
    const r = byId.get(c.id);
    const positive = c.gold.state === 'conflict';
    if (positive) goldConflicts += 1;
    if (!r || r.state === 'error') { m.errors += 1; continue; }
    const flagged = (r.findings ?? []).filter((f) => f.state === 'conflict');
    if (r.state !== 'conflict') m.abstained += 1;
    if (positive) {
      if (r.state !== 'conflict') m.fn += 1;
      else if (flagged.some((f) => f.decisionId === c.gold.decisionId)) {
        m.tp += 1;
        m.extraFlags += flagged.length - 1;
      } else { m.fp += 1; m.fn += 1; m.wrongDecision += 1; }
    } else if (r.state === 'conflict') m.fp += 1;
    else m.tn += 1;

    if (!verifyQuote) continue;
    const item = `${c.item.summary}\n${c.item.description}`;
    for (const f of flagged) {
      if (f.decisionQuote === undefined && f.itemQuote === undefined) continue;
      const d = decisions.find((x) => x.id === f.decisionId);
      const sources = d ? [d.statement, d.rationale, ...d.evidence.map((e) => e.quote)] : [];
      shown += 2;
      if (f.itemQuote && verifyQuote(f.itemQuote, item).ok) verified += 1;
      if (f.decisionQuote && sources.some((s) => verifyQuote(f.decisionQuote, s).ok)) verified += 1;
    }
  }
  return {
    ...m,
    precision: ratio(m.tp, m.tp + m.fp),
    recall: ratio(m.tp, goldConflicts),
    // Share of scored no-conflict cases that were flagged.
    falseFlagRate: ratio(m.fp - m.wrongDecision, m.fp - m.wrongDecision + m.tn),
    evidenceValidity: ratio(verified, shown),
    quotesShown: shown,
    quotesVerified: verified,
  };
}
