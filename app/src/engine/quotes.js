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
const SENTENCE_END = /(?<!\b(?:e\.g|i\.e|etc|vs|approx|incl|\p{Lu}))[.!?](?=$|\n| [\p{Lu}"])|\n/gu;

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
const REFUSAL = /\b(?:refuse|refuses|refused|decline|declines|declined) to\b/;
const TRAILING_NEGATION =
  /^ ?(?:(?:is|are|was|were|will be|should be|must be|has been|have been) )?(?:not|never|no longer|forbidden|banned|prohibited|rejected|cancell?ed|ruled out|out of scope)\b|^ ?(?:is|are|was|wo|should|must)n't\b/i;
// "We will not, as agreed, let ..." is one clause. A short aside must not hide the "not".
const ASIDE = /, [^,.;:\n]{1,40},(?= )/g;
const NOT_A_NEGATION = /\b(?:not (?:only|just)|why not)\b/g;
const NEGATION_WINDOW = 12;

// A heading or lead-in that rules out everything listed under it.
const RULED_OUT =
  /^(?:(?:explicitly |currently )?(?:out of scope|not in scope)|non-?goals?|anti-?goals?|(?:rejected|discarded|declined|excluded|forbidden|prohibited|cancell?ed)\b|exclusions?|(?:alternatives?|options?|approaches) (?:we )?(?:considered|rejected|discarded|ruled out)|(?:we |you )?(?:do not|don't|will not|won't|must not|should not|never|cannot|can't)\b|not (?:doing|allowed|planned|included)|what (?:we are not|we're not|we will not|we won't|not to)\b|avoid\b)/i;
// A heading that starts a new section, so an earlier "Out of scope" no longer applies.
const NEW_SECTION =
  /^(?:in scope|scope|goals?|plan|proposal|proposed|description|background|context|what|why|how|requirements?|acceptance criteria|tasks?|steps|decision|approach|solution|notes?|summary|changes|implementation|to ?do|work)\b/i;
const MAX_HEADING_WORDS = 10;

const unbulleted = (line) => line.replace(/^[\s\-*#>\d.)\]]+/, '').trim();
const isHeading = (line) => line.endsWith(':') || (!/[.!?]$/.test(line) && wordCount(line) <= MAX_HEADING_WORDS);

/** True when the text sits under a heading such as "Out of scope", or after "Do not:" on its line. */
function underRuledOutHeading(lined, start) {
  const above = lined.slice(0, start).split('\n');
  const sameLine = unbulleted(above.pop());
  if (sameLine.includes(':') && RULED_OUT.test(sameLine)) return true;
  for (const raw of above.reverse()) {
    const line = unbulleted(raw);
    if (!line || !isHeading(line)) continue;
    if (RULED_OUT.test(line)) return true;
    if (line.endsWith(':') || NEW_SECTION.test(line)) return false;
  }
  return false;
}

function negatedAt(lined, start, length) {
  if (underRuledOutHeading(lined, start)) return true;
  const clause = lined.slice(0, start).replace(ASIDE, '').split(CLAUSE_BREAK).pop().trim().toLowerCase().replace(NOT_A_NEGATION, ' ');
  const words = clause.split(/[^\p{L}\p{N}'-]+/u).filter(Boolean).slice(-NEGATION_WINDOW);
  if (words.some((w) => NEGATOR.test(w))) return true;
  if (ADJACENT_NEGATOR.test(words.join(' ')) || REFUSAL.test(clause)) return true;
  return TRAILING_NEGATION.test(lined.slice(start + length));
}

/**
 * True when the quote is verbatim but every place it appears is negated by the text around it,
 * e.g. quoting "read the Orders database" out of "we will not read the Orders database", or out of
 * a list headed "Out of scope".
 */
export function clipsNegation(quote, source) {
  const q = normalizeText(quote);
  const lined = normalizeLines(source);
  // Same length as `lined`, so offsets carry over.
  const starts = occurrences(q, lined.replace(/\n/g, ' '));
  return starts.length > 0 && starts.every((i) => negatedAt(lined, i, q.length));
}
