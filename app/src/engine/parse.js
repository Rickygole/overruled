import { LlmError } from './llm.js';

const LABELS = ['contradicts', 'consistent', 'unrelated', 'ambiguous'];
const ANSWERS = ['yes', 'no', 'unsure'];
const MAX_REASONING = 600;

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const absent = (v) => v === undefined || v === null;

function need(condition, what) {
  if (!condition) throw new LlmError('bad_output', `The model reply did not match the expected format (${what}).`);
}

function optionalString(value, what) {
  if (absent(value)) return '';
  need(typeof value === 'string', what);
  return value.trim();
}

export function parseClassification(json, candidateIds) {
  need(isObject(json) && Array.isArray(json.results), 'results');
  const out = new Map();
  for (const r of json.results) {
    need(isObject(r) && candidateIds.includes(r.decisionId), 'decisionId');
    need(!out.has(r.decisionId), 'repeated decisionId');
    need(LABELS.includes(r.label), 'label');
    const hasConfidence = typeof r.confidence === 'number' && r.confidence >= 0 && r.confidence <= 1;
    need(hasConfidence || (absent(r.confidence) && r.label !== 'contradicts'), 'confidence');
    out.set(r.decisionId, {
      label: r.label,
      confidence: hasConfidence ? r.confidence : null,
      itemQuote: optionalString(r.itemQuote, 'itemQuote') || null,
      decisionQuote: optionalString(r.decisionQuote, 'decisionQuote') || null,
      reasoning: optionalString(r.reasoning, 'reasoning').slice(0, MAX_REASONING),
    });
  }
  // A candidate the model skipped is not assumed to be unrelated.
  need(candidateIds.every((id) => out.has(id)), 'missing decision');
  return out;
}

export function parseSecondPass(json) {
  need(isObject(json) && ANSWERS.includes(json.bothCanBeTrue), 'bothCanBeTrue');
  return {
    bothCanBeTrue: json.bothCanBeTrue,
    reason: optionalString(json.reason, 'reason').slice(0, MAX_REASONING),
  };
}

export function parseExtraction(json) {
  need(isObject(json) && Array.isArray(json.decisions), 'decisions');
  return json.decisions.map((d) => {
    need(isObject(d) && typeof d.statement === 'string' && d.statement.trim(), 'statement');
    need(isObject(d.quotes) && typeof d.quotes.statement === 'string', 'quotes.statement');
    need(absent(d.entities) || (Array.isArray(d.entities) && d.entities.every((e) => typeof e === 'string')), 'entities');
    const quotes = {};
    for (const key of ['statement', 'rationale', 'approver']) {
      const quote = optionalString(d.quotes[key], `quotes.${key}`);
      if (quote) quotes[key] = quote;
    }
    return {
      statement: d.statement.trim(),
      rationale: optionalString(d.rationale, 'rationale'),
      approver: optionalString(d.approver, 'approver'),
      decidedOn: optionalString(d.decidedOn, 'decidedOn'),
      scope: optionalString(d.scope, 'scope'),
      entities: d.entities ?? [],
      quotes,
    };
  });
}
