// Resolvers for the issue panel, the global page and the Confluence page action.
// Issue keys and page ids come from the invocation context, never from the payload.
import Resolver from '@forge/resolver';
import evalResults from '../demo-data/eval-results.json';
import { hasDecisionLanguage, proposeOverride, confirm, reject, contentHash } from '../engine/index.js';
import * as jira from './jira.js';
import { readPage, restrictionState, canReadPage } from './confluence.js';
import { demoStatus, loadDemo, removeDemo } from './demo.js';
import { visibilityChecker, viewsFor } from './visibility.js';
import { canQuote, reconcile } from './reconcile.js';
import { isLlmConfigured } from './llm-port.js';
import { enqueue } from './queue.js';
import * as store from './store.js';
import * as p from './pure.js';

const resolver = new Resolver();

const issueKeyFrom = (req) => p.issueKeyOf(req.context.extension?.issue?.key);

function pageIdFrom(req) {
  const content = req.context.extension?.content;
  if (content?.type && content.type !== 'page') throw new p.InputError('Only pages are supported, not blog posts.');
  return p.numericIdOf(content?.id, 'page id');
}

function accountOf(req) {
  if (!req.context.accountId) throw new p.InputError('Sign in to do this.');
  return req.context.accountId;
}

async function requireAdmin() {
  if (!(await jira.hasPermission('ADMINISTER'))) throw new p.InputError('Only a Jira administrator can do this.');
}

async function requireDecision(payload) {
  const decision = await store.getDecision(p.decisionIdOf(payload?.decisionId));
  if (!decision) throw new p.InputError('That decision no longer exists.');
  return decision;
}

/** The finding behind a panel action: it must be a conflict in this issue's stored check. */
async function requireConflict(issueKey, payload) {
  const decision = await requireDecision(payload);
  const result = await store.getCheck(issueKey);
  const finding = result?.findings.find((f) => f.decisionId === decision.id && f.state === 'conflict');
  if (!finding) throw new p.InputError('This issue no longer has a conflict with that decision.');
  return { decision, result, finding };
}

// ---------- issue panel ----------

resolver.define('getPanel', async (req) => {
  const issueKey = issueKeyFrom(req);
  const [issue, decisions, stored, settings, quota, checking, feedback] = await Promise.all([
    jira.readItem(issueKey, 'user'),
    store.getDecisions(),
    store.getCheck(issueKey),
    store.getSettings(),
    store.getQuota(),
    store.isPending(issueKey),
    store.listFeedback(issueKey),
  ]);

  const referenced = new Set((stored?.findings ?? []).map((f) => f.decisionId));
  // Include the replacements, so the panel can name what superseded a decision.
  for (const d of decisions) if (referenced.has(d.id) && d.supersededBy) referenced.add(d.supersededBy);
  const views = await viewsFor(decisions.filter((d) => referenced.has(d.id)));
  const hidden = new Set(views.filter((v) => !v.visible).map((v) => v.id));
  // A decision deleted since the check cannot be verified, so its content is hidden too.
  for (const f of stored?.findings ?? []) if (!views.some((v) => v.id === f.decisionId)) hidden.add(f.decisionId);

  const reviewTasks = {};
  for (const id of referenced) {
    const task = await store.getReviewTask(issueKey, id);
    if (task) reviewTasks[id] = task.key;
  }
  const open = new Set(p.openConflicts(stored, feedback).map((f) => f.decisionId));

  return {
    setup: decisions.length ? 'ready' : 'no-decisions',
    checking,
    result: p.redactResult(stored ?? null, hidden),
    decisions: Object.fromEntries(views.map((v) => [v.id, v])),
    quotaExhausted: quota.remaining <= 0,
    outdated: Boolean(stored?.contentHash && stored.contentHash !== contentHash(issue.item)),
    watched: settings.watchedProjects.includes(issue.projectKey),
    dismissed: (stored?.findings ?? [])
      .filter((f) => f.state === 'conflict' && !open.has(f.decisionId))
      .map((f) => f.decisionId),
    reviewTasks,
  };
});

resolver.define('recheck', async (req) => {
  const issueKey = issueKeyFrom(req);
  const by = accountOf(req);
  const issue = await jira.readItem(issueKey, 'user');
  if (issue.securityLevel) throw new p.InputError(p.SECURED_ISSUE);
  if (!(await store.takePersonalTurn(by))) throw new p.InputError(p.PERSONAL_LIMIT_REACHED);
  await store.setPending(issueKey);
  await enqueue({ type: 'check', issueKey });
  return { queued: true };
});

resolver.define('createReviewTask', async (req) => {
  const issueKey = issueKeyFrom(req);
  accountOf(req);
  const { decision } = await requireConflict(issueKey, req.payload);
  const issue = await jira.readItem(issueKey, 'user');
  const lines = [`Review the conflict between ${issueKey} and decision ${decision.id}.`];
  if (await canQuote(decision, issue.projectKey)) {
    lines.push(`Decision: ${decision.statement}`, `Approver: ${decision.approver}`, `Source: ${decision.evidence[0].url}`);
  } else {
    lines.push(`Open the Overruled panel on ${issueKey} for the evidence.`);
  }
  const task = await jira.createReviewTask(issueKey, decision.id, {
    projectKey: issue.projectKey,
    summary: `Review decision conflict: ${issueKey} vs ${decision.id}`,
    description: p.textToAdf(lines.join('\n')),
  });
  if (task.busy) throw new p.InputError('The review task is already being created.');
  return { key: task.key, linked: task.linked };
});

resolver.define('recordOverride', async (req) => {
  const issueKey = issueKeyFrom(req);
  const by = accountOf(req);
  const statement = p.textOf(req.payload?.statement, 'statement', { max: 500 });
  const why = p.textOf(req.payload?.why, 'why', { max: 1000 });
  const { decision, finding } = await requireConflict(issueKey, req.payload);
  const issue = await jira.readItem(issueKey, 'user');
  if (issue.securityLevel) throw new p.InputError('Issues with a security level are not captured.');
  if (!(await visibilityChecker()(decision))) throw new p.InputError('You cannot read the source of that decision.');

  const { reviewMonths } = await store.getSettings();
  const override = proposeOverride({
    old: decision,
    item: issue.item,
    itemUrl: issue.url,
    statement,
    why,
    itemQuote: finding.itemQuote,
    by,
    at: new Date().toISOString(),
    reviewMonths,
  });
  const added = await store.addDecisions([override]);
  if (added.length) await store.addFeedback(issueKey, decision.id, { action: 'override', by, at: override.createdAt, note: why });
  return { decisionId: override.id };
});

resolver.define('dismiss', async (req) => {
  const issueKey = issueKeyFrom(req);
  const by = accountOf(req);
  const note = p.textOf(req.payload?.note, 'note', { max: 500, required: false });
  if (!(await jira.hasPermission('EDIT_ISSUES', issueKey))) {
    throw new p.InputError('You need permission to edit this issue to dismiss a conflict.');
  }
  const { decision, result } = await requireConflict(issueKey, req.payload);
  const open = p.openConflicts(result, await store.listFeedback(issueKey));
  if (open.some((f) => f.decisionId === decision.id)) {
    await store.addFeedback(issueKey, decision.id, {
      action: 'dismissed',
      by,
      at: new Date().toISOString(),
      note,
      contentHash: result.contentHash,
    });
  }
  const [issue, decisions, settings] = await Promise.all([
    jira.readItem(issueKey, 'app'),
    store.getDecisions(),
    store.getSettings(),
  ]);
  await reconcile(issueKey, result, { projectKey: issue.projectKey, decisions, settings }).catch((error) =>
    console.error(`Could not update ${issueKey}`, error.message),
  );
  return { ok: true };
});

// ---------- recording decisions ----------

resolver.define('listDecisionComments', async (req) => {
  const comments = await jira.listComments(issueKeyFrom(req), 'user');
  return {
    comments: comments
      .filter((c) => !c.restricted && !c.byApp && hasDecisionLanguage(c.text))
      .map((c) => ({ id: c.id, excerpt: p.excerpt(c.text), author: c.author, created: c.created })),
  };
});

/** Queues an extraction unless this exact text was already processed or is in the queue. */
async function queueCapture(name, text, job) {
  const hash = contentHash({ summary: '', description: text });
  const previous = await store.getJob(name);
  const running = previous?.state === 'queued' && Date.now() - Date.parse(previous.at) < 5 * 60_000;
  if (previous?.hash === hash && (previous.state === 'done' || running)) return { queued: false, already: true };
  await store.putJob(name, { state: 'queued', hash });
  await enqueue({ ...job, job: { name, hash } });
  return { queued: true };
}

resolver.define('recordFromComment', async (req) => {
  const issueKey = issueKeyFrom(req);
  accountOf(req);
  const commentId = p.numericIdOf(req.payload?.commentId, 'comment id');
  const [issue, comment, settings] = await Promise.all([
    jira.readItem(issueKey, 'user'),
    jira.readComment(issueKey, commentId, 'user'),
    store.getSettings(),
  ]);
  if (issue.securityLevel) throw new p.InputError('Issues with a security level are not captured.');
  if (comment.restricted) throw new p.InputError('Restricted comments are not captured.');
  if (comment.byApp) throw new p.InputError('Comments written by apps are not captured.');
  if (!settings.watchedProjects.includes(issue.projectKey)) {
    throw new p.InputError(`${issue.projectKey} is not a watched project. An admin can add it in Overruled settings.`);
  }
  return queueCapture(`c:${commentId}`, comment.text, { type: 'extractComment', issueKey, commentId });
});

/** The job record for a capture, with the proposed decisions the caller may see. */
async function captureStatus(name) {
  const job = (await store.getJob(name)) ?? { state: 'none' };
  const ids = new Set(job.proposed ?? []);
  const decisions = ids.size ? (await store.getDecisions()).filter((d) => ids.has(d.id)) : [];
  return {
    state: job.state,
    accepted: await viewsFor(decisions),
    rejected: (job.rejected ?? []).map((reason) => ({ reason })),
    reason: job.reason ?? '',
    error: job.error ?? null,
    at: job.at ?? null,
  };
}

resolver.define('getRecordStatus', async (req) => {
  const issueKey = issueKeyFrom(req);
  const commentId = p.numericIdOf(req.payload?.commentId, 'comment id');
  if (!(await jira.canReadComment(issueKey, commentId))) throw new p.InputError('You cannot read that comment.');
  return captureStatus(`c:${commentId}`);
});

resolver.define('recordFromPage', async (req) => {
  accountOf(req);
  const pageId = pageIdFrom(req);
  const page = await readPage(pageId); // as the user, so they must be able to view it
  const skip = async (reason) => {
    await store.putJob(`p:${pageId}`, { state: 'skipped', reason });
    return { queued: false, reason };
  };
  if (page.status !== 'current') return skip('Publish the page before recording a decision from it.');
  const restriction = await restrictionState(pageId);
  if (restriction === 'restricted') return skip('This page has view restrictions, so it is not captured.');
  if (restriction !== 'open') return skip('Page restrictions could not be verified, so nothing was captured.');
  const { text, truncated } = p.capText(page.text);
  if (!text.trim()) return skip('This page has no text to read.');
  const queued = await queueCapture(`p:${pageId}`, `${page.title}\n${text}`, {
    type: 'extractPage',
    pageId,
    title: page.title,
    url: page.url,
    text,
    author: page.authorId,
  });
  return { ...queued, truncated };
});

resolver.define('getPageCapture', async (req) => {
  const pageId = pageIdFrom(req);
  if (!(await canReadPage(pageId))) throw new p.InputError('You cannot read that page.');
  return captureStatus(`p:${pageId}`);
});

// ---------- global page ----------

resolver.define('getDecisions', async () => {
  const [decisions, checks] = await Promise.all([store.getDecisions(), store.listChecks()]);
  const rows = await viewsFor(decisions);
  rows.sort((a, b) => String(b.decidedOn).localeCompare(String(a.decidedOn)));
  const counts = { active: 0, proposed: 0, stale: 0, superseded: 0, openConflicts: 0 };
  for (const row of rows) if (row.effectiveStatus in counts) counts[row.effectiveStatus]++;
  for (const { issueKey, result } of checks) {
    if (result.state !== 'conflict') continue;
    if (p.openConflicts(result, await store.listFeedback(issueKey)).length) counts.openConflicts++;
  }
  return { rows, counts };
});

resolver.define('setStatus', async (req) => {
  const by = accountOf(req);
  await requireAdmin();
  const id = p.decisionIdOf(req.payload?.id);
  const action = req.payload?.action;
  if (action !== 'confirm' && action !== 'reject') throw new p.InputError('action must be confirm or reject');
  const decisions = await store.getDecisions();
  const decision = decisions.find((d) => d.id === id);
  if (!decision) throw new p.InputError('That decision no longer exists.');
  if (decision.status !== 'proposed') return { changed: [] };
  if (!(await visibilityChecker()(decision))) throw new p.InputError('You cannot read the source of that decision.');

  const at = new Date().toISOString();
  const changed = action === 'confirm' ? confirm(decision, decisions, by, at) : [reject(decision, by, at)];
  if (changed.length) {
    await store.putDecisions(changed);
    await store.bumpDecisionsVersion();
    // Issues flagged against a decision that no longer applies are checked again, so their comment
    // and label do not outlive it.
    const ended = new Set(changed.filter((d) => d.status !== 'active').map((d) => d.id));
    const affected = (await store.listChecks())
      .filter((c) => c.result?.findings?.some((f) => f.state === 'conflict' && ended.has(f.decisionId)))
      .slice(0, 25);
    for (const { issueKey } of affected) {
      await store.setPending(issueKey);
      await enqueue({ type: 'check', issueKey });
    }
  }
  return { changed: changed.map((d) => d.id) };
});

resolver.define('getSettings', async () => {
  const [settings, quota, isAdmin] = await Promise.all([
    store.getSettings(),
    store.getQuota(),
    jira.hasPermission('ADMINISTER'),
  ]);
  return { ...settings, modelConfigured: isLlmConfigured(), quota, isAdmin };
});

resolver.define('saveSettings', async (req) => {
  await requireAdmin();
  const current = await store.getSettings();
  const next = p.mergeSettings(current, req.payload);
  await store.putSettings(next);
  if (next.threshold !== current.threshold) await store.bumpDecisionsVersion(); // cached checks are now wrong
  return next;
});

resolver.define('listProjects', () => jira.listProjects());

resolver.define('loadDemo', async (req) => {
  await requireAdmin();
  return loadDemo(p.projectKeyOf(req.payload?.projectKey));
});

resolver.define('removeDemo', async () => {
  await requireAdmin();
  return removeDemo();
});

resolver.define('getDemoStatus', () => demoStatus());

resolver.define('getEval', () => evalResults);

resolver.define('runLiveSample', async () => {
  await requireAdmin();
  const previous = await store.getJob('live');
  const age = previous ? Date.now() - Date.parse(previous.at) : Infinity;
  // One sample per minute, and never two at once, to protect the model budget.
  if (age < 60_000 || (previous?.state === 'running' && age < 5 * 60_000)) return { queued: false };
  await store.putJob('live', { state: 'running', results: [] });
  await enqueue({ type: 'liveEval' });
  return { queued: true };
});

resolver.define('getLiveSample', async () => (await store.getJob('live')) ?? { state: 'idle', results: [] });

export const handler = resolver.getDefinitions();

