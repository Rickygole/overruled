// Pure helpers for the Forge layer. No Forge imports here, so plain Node can test them.

export const CONFLICT_LABEL = 'overruled-conflict';
export const DEMO_LABEL = 'overruled-demo';
export const REVIEW_LABEL = 'overruled-review';

export const DEFAULT_SETTINGS = Object.freeze({
  watchedProjects: [],
  threshold: 0.75,
  reviewMonths: 12,
  commentOnConflict: true,
  dailyCallBudget: 300,
});

// ---------- input validation ----------

/** An error whose message is safe to show to the user. */
export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InputError';
  }
}

function matching(value, pattern, name) {
  const s = typeof value === 'number' ? String(value) : value;
  if (typeof s !== 'string' || !pattern.test(s)) throw new InputError(`Invalid ${name}`);
  return s;
}

export const issueKeyOf = (v) => matching(v, /^[A-Z][A-Z0-9_]{0,30}-\d{1,10}$/, 'issue key');
export const projectKeyOf = (v) => matching(v, /^[A-Z][A-Z0-9_]{0,30}$/, 'project key');
export const numericIdOf = (v, name = 'id') => matching(v, /^\d{1,20}$/, name);
export const decisionIdOf = (v) => matching(v, /^DEC-[A-Za-z0-9]{2,40}$/, 'decision id');

/** Trims a string input and enforces its length. */
export function textOf(value, name, { max, required = true } = {}) {
  if (value === undefined || value === null || value === '') {
    if (required) throw new InputError(`${name} is required`);
    return '';
  }
  if (typeof value !== 'string') throw new InputError(`${name} must be text`);
  const s = value.trim();
  if (required && !s) throw new InputError(`${name} is required`);
  if (s.length > max) throw new InputError(`${name} is longer than ${max} characters`);
  return s;
}

/** Validates a partial settings update and returns the full settings to store. */
export function mergeSettings(current, patch) {
  if (!patch || typeof patch !== 'object') throw new InputError('Invalid settings');
  const next = { ...DEFAULT_SETTINGS, ...current };
  const number = (name, min, max, integer) => {
    if (patch[name] === undefined) return;
    const n = Number(patch[name]);
    if (!Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
      throw new InputError(`${name} must be between ${min} and ${max}`);
    }
    next[name] = n;
  };
  number('threshold', 0.5, 0.99, false);
  number('reviewMonths', 1, 60, true);
  number('dailyCallBudget', 0, 500, true);
  if (patch.commentOnConflict !== undefined) {
    if (typeof patch.commentOnConflict !== 'boolean') throw new InputError('commentOnConflict must be true or false');
    next.commentOnConflict = patch.commentOnConflict;
  }
  if (patch.watchedProjects !== undefined) {
    if (!Array.isArray(patch.watchedProjects) || patch.watchedProjects.length > 100) {
      throw new InputError('watchedProjects must be a list of up to 100 project keys');
    }
    next.watchedProjects = [...new Set(patch.watchedProjects.map(projectKeyOf))];
  }
  return next;
}

// ---------- dates, retries, text ----------

export const todayOf = (now = new Date()) => now.toISOString().slice(0, 10);

/** Milliseconds to wait after a 429, or null when the wait is too long to sit through. */
export function retryDelayMs(retryAfterHeader, attempt, maxMs = 8000) {
  const seconds = Number(retryAfterHeader);
  const ms = retryAfterHeader && Number.isFinite(seconds) ? seconds * 1000 : 1000 * 2 ** attempt;
  return ms <= maxMs ? Math.max(ms, 250) : null;
}

export function excerpt(text, max = 200) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

// ---------- ADF ----------

const paragraph = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });

/** Plain text to ADF, one paragraph per line. */
export function textToAdf(text) {
  return { type: 'doc', version: 1, content: String(text ?? '').split('\n').map(paragraph) };
}

/** Comment used when the decision's source may not be readable by everyone who sees the issue. */
export function redactedConflictAdf(decisionId) {
  return textToAdf(
    `Overruled found a conflict with recorded decision ${decisionId}.\n` +
      'Open the Overruled panel on this issue for the evidence. It is shown only to people who can read the source.\n' +
      `Overruled:${decisionId}`,
  );
}

export function clearedCommentAdf(decisionId) {
  return textToAdf(
    `Overruled no longer finds a proven conflict between this issue and decision ${decisionId}.\n` +
      `Overruled:${decisionId}`,
  );
}

export const SECURED_ISSUE = 'This issue has a security level, so its text is never sent to the model and it was not checked.';
export const PERSONAL_LIMIT_REACHED = 'You have reached your daily limit for checks started by hand. New issues are still checked automatically.';

// ---------- permissions ----------

/** Comments limited to a role or group, and internal service desk comments. */
export const isRestrictedComment = (c) => Boolean(c?.visibility) || c?.jsdPublic === false;

/** Body of GET /content/{id}/restriction/byOperation/read. Unknown shapes count as restricted. */
export function hasReadRestriction(body) {
  const r = body?.restrictions;
  if (!r?.user || !r?.group) return true;
  return [r.user, r.group].some((list) => (list.results?.length ?? 0) > 0 || (list.size ?? 0) > 0);
}

/**
 * Whether a decision's quotes may be written into a comment on an issue of `projectKey`: every
 * source must be a Jira issue or comment in that same project.
 */
export function quotableInProject(decision, projectKey) {
  const evidence = decision?.evidence ?? [];
  return (
    evidence.length > 0 &&
    evidence.every((e) => e.sourceType !== 'confluence-page' && String(e.sourceId).startsWith(`${projectKey}-`))
  );
}

/** A jira-comment source id is "<issueKey>/<commentId>". */
export function splitSourceId(sourceId) {
  const [issueKey, commentId] = String(sourceId).split('/');
  return { issueKey, commentId };
}

// ---------- decision views and redaction ----------

/** A decision as the viewer may see it. Hidden decisions keep only non-content fields. */
export function decisionView(decision, visible, effectiveStatus) {
  if (visible) return { ...decision, effectiveStatus, visible: true };
  const { id, status, decidedOn, reviewOn, supersedes, supersededBy, createdAt } = decision;
  return {
    id,
    status,
    decidedOn,
    reviewOn,
    supersedes,
    supersededBy,
    createdAt,
    effectiveStatus,
    visible: false,
    statement: '',
    rationale: '',
    approver: 'unknown',
    scope: '',
    entities: [],
    evidence: [],
  };
}

const HIDDEN_REASON = 'The source of this decision is not visible to you.';

/**
 * Removes restricted content from a CheckResult. When any decision is hidden, all model reasoning
 * goes too, because one call covers all candidates and can quote across them.
 */
export function redactResult(result, hiddenIds) {
  if (!result || !result.findings.some((f) => hiddenIds.has(f.decisionId))) return result;
  return {
    ...result,
    reason: 'Some of the evidence for this result comes from a source you cannot read.',
    findings: result.findings.map((f) =>
      hiddenIds.has(f.decisionId)
        ? { ...f, decisionQuote: null, itemQuote: null, reasoning: '', reason: HIDDEN_REASON }
        : { ...f, reasoning: '' },
    ),
  };
}

// ---------- cache ----------

/**
 * A cached check is reusable when the text and decision set are unchanged and no decision behind a
 * conflict has stopped being active since (for example, it passed its review date).
 */
export function isFreshCheck(prior, { contentHash, decisionsVersion, activeIds, promptVersion }) {
  return Boolean(
    prior &&
      prior.state !== 'error' &&
      prior.promptVersion === promptVersion &&
      prior.contentHash === contentHash &&
      prior.decisionsVersion === decisionsVersion &&
      prior.findings.every((f) => f.state !== 'conflict' || activeIds.has(f.decisionId)),
  );
}

/** Conflicting decision ids that have not been dismissed for this version of the issue. */
export function openConflicts(result, feedback = []) {
  const dismissed = new Set(
    feedback
      .filter((f) => f.action === 'dismissed' && f.contentHash === result?.contentHash)
      .map((f) => f.decisionId),
  );
  return (result?.findings ?? []).filter((f) => f.state === 'conflict' && !dismissed.has(f.decisionId));
}

/** Label for the issue side bar. A failed check says so; it never looks like a clean result. */
export function statusLabel(result, { checking = false, open = 0 } = {}) {
  if (checking) return { label: 'Checking', type: 'default' };
  if (!result) return { label: 'Not checked', type: 'default' };
  if (result.error || result.state === 'error') return { label: 'Check failed', type: 'moved' };
  if (open > 0) return { label: 'Conflict', type: 'removed' };
  if (result.state === 'conflict') return { label: 'No open conflict', type: 'default' };
  if (result.state === 'related') return { label: 'Related, not proven', type: 'inprogress' };
  return { label: 'Nothing found', type: 'default' };
}

// ---------- more comment and page text ----------

export function dismissedCommentAdf(decisionId) {
  return textToAdf(
    `The Overruled conflict between this issue and decision ${decisionId} was dismissed by a user.\n` +
      `Overruled:${decisionId}`,
  );
}

// The extraction prompt reads no further than this.
export const MAX_PAGE_CHARS = 6000;

export function capText(text, max = MAX_PAGE_CHARS) {
  return text.length <= max ? { text, truncated: false } : { text: text.slice(0, max), truncated: true };
}

/** The type for an issue the app creates: Task if there is one, else an ordinary type, never a subtask. */
export function pickIssueType(types) {
  const usable = types.filter((t) => !t.subtask);
  return usable.find((t) => (t.untranslatedName ?? t.name) === 'Task')
    ?? usable.find((t) => t.hierarchyLevel === 0)
    ?? usable.find((t) => t.name !== 'Epic')
    ?? usable[0];
}

/** Seconds before a rate-limited job runs again: what the model asked for, plus up to 10 to spread sites out. */
export function queueRetrySeconds(retryAfterSec, random = Math.random) {
  return Math.min(Math.max(Math.ceil(retryAfterSec ?? 60), 1) + Math.floor(random() * 11), 900);
}
