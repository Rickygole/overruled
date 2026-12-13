import { effectiveStatus } from './decisions.js';
import { clipItem } from './prompts.js';
import { clipsNegation, findVerbatim, verifyQuote } from './quotes.js';
import { isStrongTag } from './tags.js';
import { normalizeLines, normalizeText } from './text.js';

export const DEFAULT_THRESHOLD = 0.75;

// A full stop before a capital, quote or line break, unless it closes a common abbreviation.
const SENTENCE_END = /(?<!\b(?:e\.g|i\.e|etc|vs|approx|incl))[.!?](?=$|\n| [\p{Lu}"])|\n/gu;

/** The model's quote, if it is really in the ticket and does not cut off a negation. */
function checkItemQuote(quote, item) {
  if (!quote) return { quote: null, problem: 'missing' };
  const { summary, description } = clipItem(item);
  const fields = [summary, description].filter((field) => verifyQuote(quote, field).ok);
  if (!fields.length) return { quote: null, problem: 'not_found' };
  if (fields.every((field) => clipsNegation(quote, field))) return { quote: null, problem: 'negation' };
  return { quote, problem: null };
}

/**
 * The model may only point at the decision's evidence. What gets shown is the whole sentence of
 * that evidence, so a fragment can never hide a "not" or an exception from the reader.
 */
function checkDecisionQuote(quote, decision) {
  for (const { quote: source } of decision.evidence ?? []) {
    if (quote && verifyQuote(quote, source).ok) return widenToSentences(quote, source);
  }
  return null;
}

function widenToSentences(quote, source) {
  const lined = normalizeLines(source);
  const needle = normalizeText(quote);
  const start = findVerbatim(needle, source);
  const ends = [...lined.matchAll(SENTENCE_END)].map((m) => m.index + 1);
  const from = ends.filter((i) => i <= start).pop() ?? 0;
  const to = ends.find((i) => i >= start + needle.length) ?? lined.length;
  return lined.slice(from, to).replace(/\n/g, ' ').trim();
}

export function storedQuote(decision) {
  return decision.evidence?.[0]?.quote ?? null;
}

function statusReason(d, status) {
  if (status === 'superseded') {
    return d.supersededBy
      ? `${d.id} was replaced by ${d.supersededBy}, so it was not checked.`
      : `${d.id} has been replaced, so it was not checked.`;
  }
  if (status === 'stale') {
    return d.reviewOn
      ? `${d.id} passed its review date of ${d.reviewOn}, so it was not checked. Review it before relying on it.`
      : `${d.id} has no review date, so it was not checked.`;
  }
  return `${d.id} is ${status} and not an active decision, so it was not checked.`;
}

const QUOTE_REASONS = {
  item: {
    missing: 'No exact quote from this ticket supports a conflict.',
    not_found: 'The quote offered from this ticket could not be found word for word, so no conflict is raised.',
    negation: 'The quote offered from this ticket leaves out a "not" right next to it, so no conflict is raised.',
  },
  decision: 'No exact quote from the decision supports a conflict.',
};

/**
 * Turns one candidate and the model's verdict on it into a finding. `cls` is null when the model
 * was not asked; `second` is null when there was no second pass.
 */
export function applyGates(item, cand, cls, second, cfg) {
  const { decision, sharedTags } = cand;
  const status = effectiveStatus(decision, cfg.today);
  const threshold = cfg.threshold ?? DEFAULT_THRESHOLD;
  const itemCheck = checkItemQuote(cls?.itemQuote, item);
  const decisionQuote = checkDecisionQuote(cls?.decisionQuote, decision);

  const gates = {
    status: status === 'active',
    quotes: Boolean(itemCheck.quote && decisionQuote),
    label: cls?.label === 'contradicts',
    confidence: typeof cls?.confidence === 'number' && cls.confidence >= threshold,
    sharedTag: sharedTags.some(isStrongTag),
    secondPass: 'skipped',
  };
  if (second) gates.secondPass = second.bothCanBeTrue === 'yes' ? 'fail' : 'pass';

  let stoppedBy = null;
  if (!gates.status) stoppedBy = 'status';
  else if (!cls) stoppedBy = gates.sharedTag ? 'quotes' : 'sharedTag';
  else if (!gates.quotes) stoppedBy = 'quotes';
  else if (!gates.label) stoppedBy = 'label';
  else if (!gates.confidence) stoppedBy = 'confidence';
  else if (!gates.sharedTag) stoppedBy = 'sharedTag';
  else if (gates.secondPass === 'fail') stoppedBy = 'secondPass';

  // An unrelated verdict has no quotes by design, so report the verdict and not the missing quotes.
  if (stoppedBy === 'quotes' && cls && cls.label !== 'contradicts') stoppedBy = 'label';

  const reasons = {
    status: () => statusReason(decision, status),
    quotes: () => (itemCheck.problem ? QUOTE_REASONS.item[itemCheck.problem] : QUOTE_REASONS.decision),
    label: () => ({
      consistent: `This ticket appears to be consistent with ${decision.id}.`,
      ambiguous: `This ticket touches ${decision.id}, but it does not say enough to show it goes against it.`,
      unrelated: `${decision.id} does not cover what this ticket does.`,
    })[cls.label],
    confidence: () => `A possible conflict with ${decision.id}, but confidence ${cls.confidence.toFixed(2)} is below the ${threshold} threshold.`,
    sharedTag: () => (cls
      ? `The ticket and ${decision.id} name no specific system or topic in common, so no conflict is raised.`
      : `${decision.id} shares no specific system or topic with this ticket, so the model was not asked.`),
    secondPass: () => `A second check found that the ticket and ${decision.id} can both be true.${second.reason ? ` ${second.reason}` : ''}`,
  };

  let state = 'none';
  if (stoppedBy === null) state = 'conflict';
  else if (gates.sharedTag && (stoppedBy === 'status' || (cls && cls.label !== 'unrelated'))) state = 'related';

  return {
    decisionId: decision.id,
    label: cls?.label ?? null,
    confidence: cls?.confidence ?? null,
    itemQuote: itemCheck.quote,
    decisionQuote: status === 'active' ? decisionQuote : storedQuote(decision),
    reasoning: cls?.reasoning ?? '',
    state,
    gates,
    stoppedBy,
    reason: stoppedBy === null
      ? `This ticket goes against ${decision.id}. Both quotes were found word for word.`
      : reasons[stoppedBy](),
  };
}
