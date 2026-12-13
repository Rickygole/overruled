import { normalizeText } from './text.js';

const DECISION_LANGUAGE = [
  /\bwe(?: will|'ll| won't| are going to| are not going to| should not| must| chose| choose| agree)\b/i,
  /\b(?:will|must|shall|may) not\b/i,
  /\b(?:won't|mustn't)\b/i,
  /\b(?:agreed|decided|decision|rejected|approved|ruled out)\b/i,
  /\b(?:going|go|went) with\b/i,
  /\bno (?:service|team|one|new)\b/i,
  /\bADR\b|\bADR-\d+/,
];

/** Cheap filter for text worth showing as a possible decision. It never creates one. */
export function hasDecisionLanguage(text) {
  const s = normalizeText(text);
  return DECISION_LANGUAGE.some((re) => re.test(s));
}
