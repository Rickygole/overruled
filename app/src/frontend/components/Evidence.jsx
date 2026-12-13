// Quotes are the product. These components show a decision's words and an issue's words exactly as
// they appear in their sources, side by side, with who approved the decision and where it came from.
import React from 'react';
import { Box, Inline, Link, Stack, Text, useProductContext, xcss } from '@forge/react';
import { formatDate, pickEvidence, sourceName } from './copy';

// A quote is set off by a rule on its leading edge, the same convention as a blockquote. The rule
// colour repeats what the label above it already says; it never carries meaning on its own.
const ruleStyles = {
  neutral: xcss({
    borderLeftWidth: 'border.width.selected',
    borderLeftStyle: 'solid',
    borderLeftColor: 'color.border.bold',
    paddingInlineStart: 'space.150',
  }),
  danger: xcss({
    borderLeftWidth: 'border.width.selected',
    borderLeftStyle: 'solid',
    borderLeftColor: 'color.border.danger',
    paddingInlineStart: 'space.150',
  }),
};

// Two equal columns. minWidth 0 lets long words wrap instead of pushing the column wider.
const halfStyle = xcss({ width: '50%', minWidth: '0' });
const fullStyle = xcss({ width: '100%' });
const SIDE_BAR_MODULE = 'overruled-context';

/**
 * One quote with a small label above it.
 * - label: who is speaking, for example "The decision says".
 * - text: the verbatim quote. When it is missing we say why instead of showing an empty block.
 * - missing: the sentence shown in place of a missing quote.
 * - tone: 'neutral' or 'danger' (the side that breaks the decision in a Conflict).
 * - footer: optional node under the quote, usually the source link.
 * - paraphrase: true when the text is a summary, not the source's exact words. It is then shown
 *   without quotation marks, because quotation marks in this app always mean "word for word".
 */
export function Quote({ label, text, missing, tone = 'neutral', footer, paraphrase = false }) {
  return (
    <Stack space="space.075">
      <Text size="small" weight="semibold" color="color.text.subtle">
        {label}
      </Text>
      <Box xcss={ruleStyles[tone] || ruleStyles.neutral}>
        {!text ? (
          <Text color="color.text.subtle" as="em">
            {missing || 'No quote was given.'}
          </Text>
        ) : paraphrase ? (
          <Text>{text}</Text>
        ) : (
          <Text>“{text}”</Text>
        )}
      </Box>
      {footer || null}
    </Stack>
  );
}

/**
 * The decision quote and the issue quote, side by side. The decision comes first (left) because it
 * is the evidence; the issue quote is what is being measured against it.
 *
 * - decision: a DecisionView. Hidden when visible === false, missing when it has been deleted.
 * - finding: the Finding from the check, which carries both quotes.
 * - conflict: true to mark the issue side as the one that breaks the decision.
 */
export function EvidencePair({ decision, finding, conflict = false }) {
  // The side bar is too narrow for two columns, so the quotes stack there.
  const context = useProductContext();
  const narrow = context?.moduleKey === SIDE_BAR_MODULE;
  const Row = narrow ? Stack : Inline;
  const cell = narrow ? fullStyle : halfStyle;
  const hidden = !decision || decision.visible === false;
  const evidence = pickEvidence(decision, finding.decisionQuote);
  // When the model cited nothing, the decision's own recorded quote is still word for word.
  const decisionText = finding.decisionQuote || (evidence && evidence.quote);
  return (
    <Row space="space.200" {...(narrow ? {} : { alignBlock: 'start' })}>
      <Box xcss={cell}>
        <Quote
          label="The decision says"
          text={hidden ? null : decisionText}
          missing={
            hidden
              ? 'Hidden. You cannot open the source of this decision, or it was deleted.'
              : 'No quote is recorded for this decision.'
          }
          footer={evidence && !hidden ? <SourceLink evidence={evidence} /> : null}
        />
      </Box>
      <Box xcss={cell}>
        <Quote
          label="This issue says"
          text={finding.itemQuote}
          tone={conflict ? 'danger' : 'neutral'}
          missing={
            hidden
              ? 'Hidden, because it was compared with a decision you cannot open.'
              : 'No exact quote was found.'
          }
        />
      </Box>
    </Row>
  );
}

/** "Source: PAY-12", linking to the exact issue, comment or page. Opens in a new tab. */
export function SourceLink({ evidence }) {
  if (!evidence || !evidence.url) return null;
  return (
    <Text size="small" color="color.text.subtle">
      Source:{' '}
      <Link href={evidence.url} openNewTab>
        {sourceName(evidence)}
      </Link>
    </Text>
  );
}

/**
 * One line of facts about a decision: its id, who approved it and when.
 * "DEC-7K2QF9 · Approved by Priya Shah · Decided 3 Mar 2026"
 */
export function DecisionFacts({ decision, id }) {
  const parts = [decision ? decision.id : id];
  if (decision && decision.visible !== false) {
    parts.push(
      decision.approver && decision.approver !== 'unknown'
        ? `Approved by ${decision.approver}`
        : 'Approver not recorded',
    );
  }
  if (decision && decision.decidedOn) parts.push(`Decided ${formatDate(decision.decidedOn)}`);
  return (
    <Text size="small" color="color.text.subtle">
      {parts.join(' · ')}
    </Text>
  );
}
