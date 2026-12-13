import { normalizeLines, normalizeText } from './text.js';

const MIN_WORDS = 4;
const WORD_CHAR = /[\p{L}\p{N}\p{M}_]/u;
const DIGIT = /\p{N}/u;

const isWordChar = (c) => c !== undefined && WORD_CHAR.test(c);
const isDigit = (c) => c !== undefined && DIGIT.test(c);

/** True when the cut between s[i-1] and s[i] falls inside a word or a number. */
function splitsWord(s, i) {
  const before = s[i - 1];
  const after = s[i];
  if (before === undefined || after === undefined) return false;
  if (isWordChar(before) && isWordChar(after)) return true;
  if ((after === "'" || after === '-') && isWordChar(before) && isWordChar(s[i + 1])) return true;
  if ((before === "'" || before === '-') && isWordChar(after) && isWordChar(s[i - 2])) return true;
  if ((after === '.' || after === ',') && isDigit(before) && isDigit(s[i + 1])) return true;
  return (before === '.' || before === ',') && isDigit(after) && isDigit(s[i - 2]);
}

/** Start offsets where the quote appears on whole-word boundaries. */
function occurrences(quote, source) {
  const found = [];
  if (!quote) return found;
  for (let i = source.indexOf(quote); i !== -1; i = source.indexOf(quote, i + 1)) {
    if (!splitsWord(source, i) && !splitsWord(source, i + quote.length)) found.push(i);
  }
  return found;
}

/** Offset of the first whole-word match in the normalized source, or -1. */
export function findVerbatim(quote, source) {
  return occurrences(normalizeText(quote), normalizeText(source))[0] ?? -1;
}

export function wordCount(s) {
  return normalizeText(s).split(' ').filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

/** Verbatim containment on whole words, with no minimum length. */
export function containsVerbatim(quote, source) {
  return findVerbatim(quote, source) !== -1;
}

export function verifyQuote(quote, source) {
  const q = normalizeText(quote);
  if (!q) return { ok: false, reason: 'empty' };
  if (wordCount(q) < MIN_WORDS) return { ok: false, reason: 'too_short' };
  if (!containsVerbatim(q, source)) return { ok: false, reason: 'not_found' };
  return { ok: true };
}

// A full stop before a capital, quote or line break, unless it closes a common abbreviation.
const SENTENCE_END = /(?<!\b(?:e\.g|i\.e|etc|vs|approx|incl))[.!?](?=$|\n| [\p{Lu}"])|\n/gu;

/** The whole sentence or sentences holding a verbatim quote, normalized. Null if it is not there. */
export function sentenceAround(quote, source) {
  const needle = normalizeText(quote);
  const start = findVerbatim(needle, source);
  if (start === -1) return null;
  const lined = normalizeLines(source);
  const ends = [...lined.matchAll(SENTENCE_END)].map((m) => m.index + 1);
  const from = ends.filter((i) => i <= start).pop() ?? 0;
  const to = ends.find((i) => i >= start + needle.length) ?? lined.length;
  return lined.slice(from, to).replace(/\n/g, ' ').trim();
}

const CLAUSE_BREAK = /[.!?;:,()\n]| - |\b(?:but|so|because)\b/i;
const NEGATOR = /^(?:not|no|never|nor|cannot|\w+n't)$/;
const ADJACENT_NEGATOR = /(?:^| )(?:without|avoid|avoids|avoiding|stop|stops|stopping|instead of|rather than)$/;
const TRAILING_NEGATION =
  /^ ?(?:(?:is|are|was|will be|should be|must be) )?(?:not|never|forbidden|banned|prohibited)\b|^ ?(?:is|are|was|wo|should|must)n't\b/i;
const NOT_A_NEGATION = /\b(?:not (?:only|just)|why not)\b/g;
const NEGATION_WINDOW = 6;

function negatedAt(lined, start, length) {
  const clause = lined.slice(0, start).split(CLAUSE_BREAK).pop().trim().toLowerCase().replace(NOT_A_NEGATION, ' ');
  const words = clause.split(/[^\p{L}\p{N}'-]+/u).filter(Boolean).slice(-NEGATION_WINDOW);
  if (words.some((w) => NEGATOR.test(w))) return true;
  if (ADJACENT_NEGATOR.test(words.join(' '))) return true;
  return TRAILING_NEGATION.test(lined.slice(start + length));
}

/**
 * True when the quote is verbatim but every place it appears drops a negation right next to it,
 * e.g. quoting "read the Orders database" out of "we will not read the Orders database".
 */
export function clipsNegation(quote, source) {
  const q = normalizeText(quote);
  const lined = normalizeLines(source);
  // Same length as `lined`, so offsets carry over.
  const starts = occurrences(q, lined.replace(/\n/g, ' '));
  return starts.length > 0 && starts.every((i) => negatedAt(lined, i, q.length));
}
