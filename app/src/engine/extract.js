import { addMonths, decisionId, DEFAULT_REVIEW_MONTHS, evidence, isDate } from './decisions.js';
import { parseExtraction } from './parse.js';
import { clipSource, extractPrompt, PROMPT_VERSION } from './prompts.js';
import { clipsNegation, containsVerbatim, sentenceAround, verifyQuote } from './quotes.js';
import { normalizeTag } from './tags.js';
import { normalizeText } from './text.js';

const EXTRACT_MAX_TOKENS = 1500;
const MAX_DECISIONS = 5;
const MAX_ENTITIES = 8;
const MAX_SCOPE_CHARS = 120;

function quoteProblem(name, quote, source) {
  const check = verifyQuote(quote, source);
  if (!check.ok) {
    return check.reason === 'too_short'
      ? `the ${name} quote is shorter than four words`
      : `the ${name} quote is not in the source word for word`;
  }
  return clipsNegation(quote, source) ? `the ${name} quote leaves out a "not" next to it` : null;
}

/** An approver is named only when a verbatim quote from the source names them. */
function findApprover(found, source) {
  const name = normalizeText(found.approver);
  const quote = found.quotes.approver;
  if (!name || name.toLowerCase() === 'unknown' || !quote) return { approver: 'unknown', quote: null };
  if (!containsVerbatim(quote, source) || !containsVerbatim(name, quote) || clipsNegation(quote, source)) {
    return { approver: 'unknown', quote: null };
  }
  return { approver: found.approver, quote };
}

/** Proposes decisions from one issue or comment. A person still has to confirm each of them. */
export async function extractDecisions(source, llm, cfg) {
  const { today, reviewMonths = DEFAULT_REVIEW_MONTHS } = cfg;
  if (!today) throw new Error('extractDecisions needs cfg.today');
  const text = clipSource(source.text);
  if (!normalizeText(text)) return { accepted: [], rejected: [{ reason: 'The source has no text.' }] };

  const res = await llm.completeJson({ task: 'extract', ...extractPrompt(text), maxTokens: EXTRACT_MAX_TOKENS });
  const found = parseExtraction(res.json);
  const accepted = [];
  const rejected = [];
  const createdAt = new Date().toISOString();

  for (const d of found) {
    const problem = quoteProblem('statement', d.quotes.statement, text)
      ?? (d.quotes.rationale ? quoteProblem('rationale', d.quotes.rationale, text) : null);
    if (problem) {
      rejected.push({ reason: `Dropped a suggested decision because ${problem}.` });
      continue;
    }
    // Stored quotes are whole sentences in the source's own words, so a paraphrase or a fragment
    // can never change what was decided.
    const statement = sentenceAround(d.quotes.statement, text);
    const rationale = d.quotes.rationale ? sentenceAround(d.quotes.rationale, text) : '';
    const id = decisionId(source.sourceType, source.sourceId, statement);
    if (accepted.some((a) => a.id === id)) {
      rejected.push({ reason: 'Dropped a repeated decision.' });
      continue;
    }
    if (accepted.length >= MAX_DECISIONS) {
      rejected.push({ reason: `Only ${MAX_DECISIONS} decisions are taken from one source.` });
      continue;
    }

    const approver = findApprover(d, text);
    const quotes = [statement, rationale, approver.quote].filter(Boolean);
    const decidedOn = isDate(d.decidedOn) && d.decidedOn <= today ? d.decidedOn : today;
    accepted.push({
      id,
      statement,
      rationale,
      approver: approver.approver,
      decidedOn,
      reviewOn: addMonths(decidedOn, reviewMonths),
      status: 'proposed',
      supersedes: null,
      supersededBy: null,
      entities: [...new Set(d.entities.map(normalizeTag).filter(Boolean))].slice(0, MAX_ENTITIES),
      scope: d.scope.slice(0, MAX_SCOPE_CHARS),
      evidence: [...new Set(quotes)].map((q) => evidence(source.sourceType, source.sourceId, source.url, q)),
      extractedBy: { by: 'llm', model: res.model, promptVersion: PROMPT_VERSION },
      confirmedBy: null,
      createdAt,
    });
  }
  return { accepted, rejected };
}
