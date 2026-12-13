// Words and small formatters shared by every screen.
//
// All user-facing wording that depends on data (status names, gate names, error titles) lives here,
// so the panel, the global page and the Confluence action describe the same thing the same way.

/**
 * How each decision status is shown. `appearance` is a Lozenge appearance. The text label always
 * carries the meaning; colour only repeats it.
 */
export const STATUS = {
  active: { label: 'Active', appearance: 'success' },
  proposed: { label: 'Proposed', appearance: 'new' },
  stale: { label: 'Past review', appearance: 'moved' },
  superseded: { label: 'Superseded', appearance: 'default' },
  rejected: { label: 'Rejected', appearance: 'removed' },
};

/**
 * The six checks a finding must pass, in the order the engine runs them. A Conflict needs all six.
 * `label` describes the check passing, in plain words.
 */
export const GATES = [
  { key: 'status', label: 'The decision is active' },
  { key: 'quotes', label: 'Both quotes appear word for word in their sources' },
  { key: 'label', label: 'The model read the issue as going against the decision' },
  { key: 'confidence', label: 'The model was confident enough' },
  { key: 'sharedTag', label: 'Both are about the same thing' },
  { key: 'secondPass', label: 'A second check found they cannot both be true' },
];

/**
 * The headline for a finding that stopped at a given check. This is the first thing a reader sees
 * in the "Related, not proven" state, so each one says what happened, not what the gate is called.
 * `decisionStatus` lets the status gate say whether the decision was replaced or is past review.
 * None of them may claim more than the check showed: an unclear issue is "unclear", not "fine".
 */
export function stopHeadline(finding, decisionStatus) {
  switch (finding.stoppedBy) {
    case 'status':
      if (decisionStatus === 'superseded') return 'Not flagged: this decision has been replaced';
      if (decisionStatus === 'stale') return 'Not flagged: this decision is past its review date';
      return 'Not flagged: this decision is not active';
    case 'quotes':
      return 'Not flagged: no exact quote proves a conflict';
    case 'label':
      return finding.label === 'ambiguous'
        ? 'Not flagged: the issue does not say enough to tell'
        : 'Not flagged: the issue appears to fit this decision';
    case 'confidence':
      return 'Not flagged: the model was not confident enough';
    case 'sharedTag':
      return 'Not flagged: they name no specific system in common';
    case 'secondPass':
      return 'Not flagged: both can be true at the same time';
    default:
      return 'Related, but no conflict was proven';
  }
}

/** Title for each kind of model error. The exact message from the backend is shown underneath. */
export const ERROR_TITLES = {
  rate_limited: 'The model is busy right now',
  quota: "Today's model limit is used up",
  bad_output: 'The model gave an answer that could not be read',
  http: 'The model could not be reached',
  not_configured: 'The model is not set up',
};

/** Formats 'YYYY-MM-DD' (or an ISO timestamp) as "3 Mar 2026". Returns '' for empty input. */
export function formatDate(value) {
  if (!value) return '';
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** "just now", "5 minutes ago", "3 hours ago", or a date for anything older than a day. */
export function timeAgo(iso) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return '';
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  return `on ${formatDate(iso)}`;
}

/** 0.913 -> "91%". Returns '' when the model gave no number. */
export function percent(value) {
  return typeof value === 'number' ? `${Math.round(value * 100)}%` : '';
}

/** "1 decision", "3 decisions". */
export function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Today as 'YYYY-MM-DD' in UTC, matching how the backend stores review dates. */
export function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Picks the evidence entry to link for a decision. Prefers the one whose quote contains the quote
 * the model cited, then falls back to the first piece of evidence.
 */
export function pickEvidence(decision, quote) {
  const evidence = (decision && decision.evidence) || [];
  if (quote) {
    const match = evidence.find((e) => e.quote && e.quote.includes(quote));
    if (match) return match;
  }
  return evidence[0] || null;
}

/** Human name for where a decision came from, for example "PAY-12" or "a Confluence page". */
export function sourceName(evidence) {
  if (!evidence) return '';
  if (evidence.sourceType === 'confluence-page') return evidence.title || 'Confluence page';
  // Jira comment ids look like "PAY-12#10042"; the issue key is what people recognise.
  return String(evidence.sourceId || '').split(/[#:/]/)[0] || 'source';
}
