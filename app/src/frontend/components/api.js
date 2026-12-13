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
/** Queues extraction of decisions from one comment. Resolves with { queued }. */
export const recordFromComment = (commentId) => call('recordFromComment', { commentId });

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

/** Queues extraction of decisions from the page the action was opened on. Resolves with { queued }. */
export const recordFromPage = () => call('recordFromPage');
/** Progress of the last capture for this page. See normalizeCapture for the shape. */
export const getPageCapture = () => call('getPageCapture');

// ---------- normalizers ----------
// Each one accepts the documented shape, plus a couple of near variants, and always returns
// something the screens can render without null checks everywhere.

/** listProjects may return an array or { projects }. Each project is { key, name }. */
export function normalizeProjects(raw) {
  const list = Array.isArray(raw) ? raw : (raw && raw.projects) || [];
  return list.filter((p) => p && p.key).map((p) => ({ key: p.key, name: p.name || p.key }));
}

/**
 * getSettings may return the settings object itself, or { settings, quota, modelConfigured }.
 * quota is { calls, remaining, budget } when the backend sends it.
 */
export function normalizeSettings(raw) {
  const settings = (raw && raw.settings) || raw || {};
  return {
    settings: {
      watchedProjects: settings.watchedProjects || [],
      threshold: typeof settings.threshold === 'number' ? settings.threshold : 0.75,
      reviewMonths: settings.reviewMonths || 12,
      commentOnConflict: settings.commentOnConflict !== false,
      dailyCallBudget: settings.dailyCallBudget || 300,
    },
    quota: (raw && raw.quota) || null,
    modelConfigured: raw && typeof raw.modelConfigured === 'boolean' ? raw.modelConfigured : null,
  };
}

/**
 * The committed eval file. We look for a list of systems (ablations) in a few likely places and
 * keep the run details (split, model, commit) alongside. Returns null when nothing is committed.
 */
export function normalizeEval(raw) {
  if (!raw || typeof raw !== 'object') return null;
  let systems = raw.systems || raw.ablations || raw.results || null;
  // An object map such as { full: {...}, 'keyword-only': {...} } becomes a list.
  if (systems && !Array.isArray(systems)) {
    systems = Object.keys(systems).map((name) => ({ name, ...systems[name] }));
  }
  // A single metrics object at the top level counts as one system.
  if (!systems && typeof raw.tp === 'number') systems = [{ name: 'full', ...raw }];
  if (!systems || systems.length === 0) return null;
  return {
    split: raw.split || 'test',
    cases: raw.cases && typeof raw.cases === 'number' ? raw.cases : raw.caseCount || null,
    model: raw.model || null,
    promptVersion: raw.promptVersion || null,
    commit: raw.commit || raw.gitSha || raw.sha || null,
    runAt: raw.runAt || raw.date || raw.at || null,
    labelNote: raw.labelNote || null,
    systems: systems.map((s) => ({
      name: s.name || s.system || s.label || 'system',
      tp: num(s.tp),
      fp: num(s.fp),
      fn: num(s.fn),
      tn: num(s.tn),
      errors: num(s.errors),
      abstained: num(s.abstained),
      evidenceValidity: typeof s.evidenceValidity === 'number' ? s.evidenceValidity : null,
    })),
  };
}

/**
 * The live sample status. Expected: { state: 'idle'|'running'|'done'|'error',
 * results: [{ id, expected, got, ok }], error: { message } | null, at }.
 */
export function normalizeLiveSample(raw) {
  if (!raw) return { state: 'idle', results: [], error: null, at: null };
  return {
    state: raw.state || raw.status || 'idle',
    results: Array.isArray(raw.results) ? raw.results : [],
    error: raw.error || null,
    at: raw.at || raw.finishedAt || null,
  };
}

/**
 * A page capture. Expected: { state: 'none'|'queued'|'done'|'skipped'|'error',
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

function num(v) {
  return typeof v === 'number' ? v : 0;
}
