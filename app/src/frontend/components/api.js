// Every call the UI makes to the backend goes through this file.
//
// `invoke` (from @forge/bridge) runs a function defined with `resolver.define(name, fn)` in the
// backend and resolves with whatever that function returned. If the backend throws, the promise
// rejects. Keeping every resolver name in one place means a contract change touches one file, and
// the small "normalize" helpers below let the screens render safely while the backend shape settles.
import { invoke } from '@forge/bridge';

/**
 * Calls a backend resolver and turns any failure into a plain Error with a readable message.
 * Forge wraps resolver exceptions in different shapes depending on where they happened, so we dig
 * for the most useful message we can find.
 * @returns {Promise<any>}
 */
export async function call(name, payload = {}) {
  try {
    return await invoke(name, payload);
  } catch (err) {
    const message =
      (err && (err.message || (err.error && err.error.message))) || 'The app did not respond.';
    throw new Error(message);
  }
}

// ---------- issue panel ----------

/** Current check result for the issue the panel is open on. The backend reads the issue key from context. */
export const getPanel = () => call('getPanel');
/** Queues a fresh check of this issue. Resolves with { queued }. */
export const recheck = () => call('recheck');
/** Creates a Jira task linked to this issue so someone reviews the conflict. Resolves with { key }. */
export const createReviewTask = (decisionId) => call('createReviewTask', { decisionId });
/** Records a proposed decision that replaces the one in conflict. Resolves with { decisionId }. */
export const recordOverride = (decisionId, statement, why) =>
  call('recordOverride', { decisionId, statement, why });
/** Hides a flag on this issue and stores the note as feedback. Resolves with { ok }. */
export const dismiss = (decisionId, note) => call('dismiss', { decisionId, note });
/** Comments on this issue that read like a decision. Resolves with { comments: [...] }. */
export const listDecisionComments = () => call('listDecisionComments');
/** Queues extraction from one comment. Resolves with { queued } or { queued: false, already: true }. */
export const recordFromComment = (commentId) => call('recordFromComment', { commentId });
/** Progress of that extraction. Same shape as getPageCapture. */
export const getRecordStatus = (commentId) => call('getRecordStatus', { commentId });

// ---------- global page ----------

export const getDecisions = () => call('getDecisions');
/** action is 'confirm' or 'reject'. Resolves with { changed: string[] }. */
export const setStatus = (id, action) => call('setStatus', { id, action });
export const getSettings = () => call('getSettings');
export const saveSettings = (settings) => call('saveSettings', settings);
export const listProjects = () => call('listProjects');
export const loadDemo = (projectKey) => call('loadDemo', { projectKey });
export const removeDemo = () => call('removeDemo');
export const getDemoStatus = () => call('getDemoStatus');
export const getEval = () => call('getEval');
export const runLiveSample = () => call('runLiveSample');
export const getLiveSample = () => call('getLiveSample');

// ---------- Confluence page action ----------

/**
 * Queues extraction of decisions from the page the action was opened on. Resolves with
 * { queued, truncated }, or { queued: false, reason } when the page may not be read.
 */
export const recordFromPage = () => call('recordFromPage');
/** Progress of the last capture for this page. See normalizeCapture for the shape. */
export const getPageCapture = () => call('getPageCapture');

/**
 * Asks `getStatus` every 3 s until a capture finishes, for up to a minute. Resolves with the
 * normalized capture, or with state 'timeout' if it is still queued by then. `isCancelled` lets a
 * closed screen stop the loop.
 */
export async function waitForCapture(getStatus, isCancelled = () => false) {
  for (let i = 0; i <= 20 && !isCancelled(); i++) {
    const capture = normalizeCapture(await getStatus());
    if (capture.state !== 'queued' && capture.state !== 'none') return capture;
    await new Promise((resolve) => setTimeout(resolve, 3000));
  }
  return normalizeCapture({ state: 'timeout' });
}

// ---------- normalizers ----------
// Each one always returns something the screens can render without null checks everywhere.

/** listProjects returns an array of { key, name }. */
export function normalizeProjects(raw) {
  return (raw || []).map((p) => ({ key: p.key, name: p.name || p.key }));
}

/**
 * getSettings returns the settings with { modelConfigured, quota, isAdmin } alongside.
 * saveSettings returns the settings alone.
 */
export function normalizeSettings(raw) {
  const settings = raw || {};
  return {
    settings: {
      watchedProjects: settings.watchedProjects || [],
      threshold: typeof settings.threshold === 'number' ? settings.threshold : 0.75,
      reviewMonths: settings.reviewMonths ?? 12,
      commentOnConflict: settings.commentOnConflict !== false,
      dailyCallBudget: settings.dailyCallBudget ?? 300,
    },
    quota: (raw && raw.quota) || null,
    modelConfigured: raw && typeof raw.modelConfigured === 'boolean' ? raw.modelConfigured : null,
  };
}

/**
 * The committed eval file, written by eval/run.mjs. Until the final run it only holds
 * { status: 'not_run' }, and this returns null.
 */
export function normalizeEval(raw) {
  if (!raw || raw.status !== 'complete' || !raw.ablations) return null;
  return { ...raw, systems: Object.entries(raw.ablations).map(([name, m]) => ({ name, ...m })) };
}

/**
 * The live sample status: { state: 'idle'|'running'|'done'|'error',
 * results: [{ id, title, expected, got, ok, reason }], error: { message } | null, at }.
 */
export function normalizeLiveSample(raw) {
  if (!raw) return { state: 'idle', results: [], error: null, at: null };
  return {
    state: raw.state || 'idle',
    results: Array.isArray(raw.results) ? raw.results : [],
    error: raw.error || null,
    at: raw.at || null,
  };
}

/**
 * A capture from a comment or page: { state: 'none'|'queued'|'done'|'skipped'|'error',
 * accepted: DecisionView[], rejected: [{ reason }], reason?: string, error: { message } | null }.
 */
export function normalizeCapture(raw) {
  if (!raw) return { state: 'none', accepted: [], rejected: [], reason: '', error: null };
  return {
    state: raw.state || 'none',
    accepted: Array.isArray(raw.accepted) ? raw.accepted : [],
    rejected: Array.isArray(raw.rejected) ? raw.rejected : [],
    reason: raw.reason || '',
    error: raw.error || null,
  };
}
