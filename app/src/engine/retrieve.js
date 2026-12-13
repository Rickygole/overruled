import { effectiveStatus } from './decisions.js';
import { buildVocabulary, extractTags, isStrongTag, normalizeTag } from './tags.js';
import { normalizeText } from './text.js';

const STOPWORDS = new Set(
  ('a an and are as at be been but by can do does for from has have if in into is it its may must no not '
    + 'of on only or our should so than that the their them then there these they this to use we will with would')
    .split(' '),
);

function tokens(text) {
  const found = normalizeText(text).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
  return new Set(found.filter((w) => !STOPWORDS.has(w)));
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

export function retrieveCandidates(item, decisions, { k = 5, today } = {}) {
  const eligible = decisions.filter((d) => !['proposed', 'rejected'].includes(effectiveStatus(d, today)));
  const vocab = buildVocabulary(eligible);
  const itemText = `${item.summary ?? ''}\n${item.description ?? ''}`;
  const itemTags = new Set(extractTags(itemText, vocab));
  const itemTokens = tokens(itemText);

  return eligible
    .map((decision) => {
      const tags = new Set([
        ...(decision.entities ?? []).map(normalizeTag),
        ...extractTags(decision.statement, vocab),
      ]);
      const sharedTags = [...tags].filter((t) => itemTags.has(t) && isStrongTag(t)).sort();
      const decisionText = [decision.statement, decision.scope, decision.rationale, ...(decision.entities ?? [])];
      return { decision, sharedTags, tokenScore: jaccard(itemTokens, tokens(decisionText.join(' '))) };
    })
    .filter((c) => c.sharedTags.length > 0 || c.tokenScore > 0)
    .sort(
      (a, b) =>
        b.sharedTags.length - a.sharedTags.length
        || b.tokenScore - a.tokenScore
        || String(b.decision.decidedOn).localeCompare(String(a.decision.decidedOn))
        || String(a.decision.id).localeCompare(String(b.decision.id)),
    )
    .slice(0, k);
}
