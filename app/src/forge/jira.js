// Jira REST client. `as` is 'app' for background work and 'user' where the viewer's permissions apply.
import { route } from '@forge/api';
import { adfToText, sha256Hex } from '../engine/index.js';
import { request, canRead, HttpError } from './request.js';
import { CONFLICT_LABEL, REVIEW_LABEL, isRestrictedComment } from './pure.js';
import { getComment, putComment, getReviewTask, putReviewTask, claim, release } from './store.js';

const jira = (as, url, options) => request('requestJira', as, url, options);

export async function siteUrl() {
  return (await jira('app', route`/rest/api/3/serverInfo`)).baseUrl;
}

export const browseUrl = (base, issueKey) => `${base}/browse/${issueKey}`;

/** @returns {Promise<{item, url, securityLevel, projectKey, labels}>} */
export async function readItem(issueKey, as) {
  const [issue, base] = await Promise.all([
    jira(as, route`/rest/api/3/issue/${issueKey}?fields=summary,description,security,project,labels`),
    siteUrl(),
  ]);
  const { summary = '', description, security, project, labels = [] } = issue.fields;
  return {
    item: { key: issue.key, summary, description: adfToText(description ?? null) },
    url: browseUrl(base, issue.key),
    securityLevel: security ?? null,
    projectKey: project.key,
    labels,
  };
}

export const canReadIssue = (issueKey) =>
  canRead(jira('user', route`/rest/api/3/issue/${issueKey}?fields=summary`));

// A restricted comment returns 404 to people outside its role or group.
export const canReadComment = (issueKey, commentId) =>
  canRead(jira('user', route`/rest/api/3/issue/${issueKey}/comment/${commentId}`));

export async function hasPermission(permission, issueKey) {
  const url = issueKey
    ? route`/rest/api/3/mypermissions?permissions=${permission}&issueKey=${issueKey}`
    : route`/rest/api/3/mypermissions?permissions=${permission}`;
  return Boolean((await jira('user', url)).permissions?.[permission]?.havePermission);
}

const toComment = (c) => ({
  id: c.id,
  text: adfToText(c.body ?? null),
  author: c.author?.displayName ?? 'unknown',
  created: c.created,
  restricted: isRestrictedComment(c),
  byApp: c.author?.accountType === 'app',
});

export async function readComment(issueKey, commentId, as) {
  return toComment(await jira(as, route`/rest/api/3/issue/${issueKey}/comment/${commentId}`));
}

/** The newest 100 comments. */
export async function listComments(issueKey, as = 'app') {
  const page = await jira(as, route`/rest/api/3/issue/${issueKey}/comment?maxResults=100&orderBy=-created`);
  return page.comments.map(toComment);
}

async function findMarkedComment(issueKey, decisionId) {
  const marker = `Overruled:${decisionId}`;
  const page = await jira('app', route`/rest/api/3/issue/${issueKey}/comment?maxResults=100&orderBy=-created`);
  // Only the app's own comments count, so a pasted marker cannot redirect an edit.
  return page.comments.find((c) => c.author?.accountType === 'app' && JSON.stringify(c.body).includes(marker))?.id;
}

/** Posts one comment per issue and decision, then edits it. Unchanged text is not re-sent. */
export async function upsertComment(issueKey, decisionId, adf, state = 'conflict') {
  const record = await getComment(issueKey, decisionId);
  const sig = sha256Hex(JSON.stringify(adf));
  if (record?.sig === sig) return;
  let id = record?.commentId ?? (await findMarkedComment(issueKey, decisionId));
  if (id) {
    try {
      await jira('app', route`/rest/api/3/issue/${issueKey}/comment/${id}`, { method: 'PUT', body: { body: adf } });
    } catch (error) {
      if (!(error instanceof HttpError && error.status === 404)) throw error;
      id = null; // someone deleted it
    }
  }
  if (!id) {
    id = (await jira('app', route`/rest/api/3/issue/${issueKey}/comment`, { method: 'POST', body: { body: adf } })).id;
  }
  await putComment(issueKey, decisionId, { commentId: id, sig, state });
}

export async function setConflictLabel(issueKey, on) {
  await jira('app', route`/rest/api/3/issue/${issueKey}`, {
    method: 'PUT',
    body: { update: { labels: [{ [on ? 'add' : 'remove']: CONFLICT_LABEL }] } },
  });
}

async function firstIssueTypeId(projectKey, as) {
  const page = await jira(as, route`/rest/api/3/issue/createmeta/${projectKey}/issuetypes`);
  const type = (page.issueTypes ?? page.values ?? []).find((t) => !t.subtask);
  if (!type) throw new HttpError(403, 'Finding an issue type you can create');
  return type.id;
}

/** `fields` holds summary, description (ADF) and labels. Returns the new issue key. */
export async function createIssue(projectKey, fields, as = 'app') {
  const issuetype = { id: await firstIssueTypeId(projectKey, as) };
  const body = { fields: { ...fields, project: { key: projectKey }, issuetype } };
  return (await jira(as, route`/rest/api/3/issue`, { method: 'POST', body })).key;
}

/** Created as the user, once per issue and decision, and linked to the issue with "Relates". */
export async function createReviewTask(issueKey, decisionId, { projectKey, summary, description }) {
  const existing = await getReviewTask(issueKey, decisionId);
  if (existing) return { key: existing.key, linked: true };
  const lock = `lock:rt:${issueKey}:${decisionId}`;
  if (!(await claim(lock, true, { value: 1, unit: 'MINUTES' }))) {
    return { key: null, linked: false, busy: true };
  }
  try {
    const key = await createIssue(projectKey, { summary, description, labels: [REVIEW_LABEL] }, 'user');
    await putReviewTask(issueKey, decisionId, key);
    let linked = true;
    try {
      await jira('user', route`/rest/api/3/issueLink`, {
        method: 'POST',
        body: { type: { name: 'Relates' }, inwardIssue: { key: issueKey }, outwardIssue: { key } },
      });
    } catch (error) {
      // Linking can be disabled on a site. The task still exists, so report it as unlinked.
      console.warn('Could not link review task', error.message);
      linked = false;
    }
    return { key, linked };
  } finally {
    await release(lock);
  }
}

export async function listProjects() {
  const projects = [];
  for (let startAt = 0; ; startAt += 50) {
    const page = await jira('user', route`/rest/api/3/project/search?maxResults=50&startAt=${startAt}`);
    projects.push(...page.values.map(({ key, name }) => ({ key, name })));
    if (page.isLast || page.values.length === 0 || projects.length >= 500) return projects;
  }
}

export async function searchByLabel(projectKey, label) {
  const page = await jira('app', route`/rest/api/3/search/jql`, {
    method: 'POST',
    body: { jql: `project = "${projectKey}" AND labels = "${label}"`, fields: ['summary'], maxResults: 100 },
  });
  return (page.issues ?? []).map((i) => ({ key: i.key, summary: i.fields.summary }));
}

export const deleteIssue = (issueKey) =>
  jira('user', route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' });
