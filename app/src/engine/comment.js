const flat = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const text = (value, ...marks) => ({ type: 'text', text: value, ...(marks.length && { marks }) });
const paragraph = (...content) => ({ type: 'paragraph', content });
const quoteBlock = (value) => ({ type: 'blockquote', content: [paragraph(text(flat(value)))] });
const strong = { type: 'strong' };

/** ADF for the issue comment about one decision. The same comment is rewritten when a conflict clears. */
export function buildCommentAdf(result, d, panelHint) {
  const finding = result?.findings?.find((f) => f.decisionId === d.id);
  const content = [];

  if (finding?.state === 'conflict') {
    content.push(paragraph(text('Overruled: possible conflict with a recorded decision', strong)));
    const by = d.approver && d.approver !== 'unknown' ? `approved by ${flat(d.approver)}` : 'approver unknown';
    content.push(paragraph(text(`${d.id}, ${by}, decided ${d.decidedOn}. The decision says:`)));
    content.push(quoteBlock(finding.decisionQuote));
    content.push(paragraph(text('This issue says:')));
    content.push(quoteBlock(finding.itemQuote));
    const url = d.evidence?.[0]?.url;
    if (/^https?:\/\//i.test(url ?? '')) {
      content.push(paragraph(text('Open the source of the decision', { type: 'link', attrs: { href: url } })));
    }
  } else {
    content.push(paragraph(text('Overruled: this conflict is no longer shown', strong)));
    content.push(paragraph(text(`The latest check could not prove that this issue goes against ${d.id}.`)));
    if (finding?.reason) content.push(paragraph(text(flat(finding.reason))));
  }

  if (flat(panelHint)) content.push(paragraph(text(flat(panelHint))));
  content.push(paragraph(text(`Overruled:${d.id}`, { type: 'code' })));
  return { type: 'doc', version: 1, content };
}
