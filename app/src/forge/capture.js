// Consumer side of "record a decision": extract proposed decisions from one comment or page.
import { extractDecisions } from '../engine/index.js';
import { getLlm } from './llm-port.js';
import { readItem, readComment } from './jira.js';
import { addDecisions, getSettings, getJob, putJob } from './store.js';
import { todayOf } from './pure.js';

async function extract(job, source, evidenceExtra = {}) {
  const { reviewMonths } = await getSettings();
  const { accepted, rejected } = await extractDecisions(source, getLlm(), { today: todayOf(), reviewMonths });
  await addDecisions(
    accepted.map((d) => ({ ...d, evidence: d.evidence.map((e) => ({ ...e, ...evidenceExtra })) })),
  );
  await putJob(job.name, {
    state: 'done',
    hash: job.hash,
    proposed: accepted.map((d) => d.id),
    rejected: rejected.map((r) => r.reason),
  });
}

export async function extractComment({ issueKey, commentId, job }) {
  const [issue, comment] = await Promise.all([readItem(issueKey, 'app'), readComment(issueKey, commentId, 'app')]);
  // Checked again here: restrictions can change between the click and this run.
  if (issue.securityLevel || comment.restricted) {
    await putJob(job.name, { state: 'error', error: { kind: 'restricted', message: 'This content is restricted and is not captured.' } });
    return;
  }
  await extract(job, {
    sourceType: 'jira-comment',
    sourceId: `${issueKey}/${commentId}`,
    url: `${issue.url}?focusedCommentId=${commentId}`,
    text: comment.text,
    author: comment.author,
  });
}

/** The page was read and its restrictions checked by the resolver, as the user. */
export async function extractPage({ pageId, title, url, text, author, job }) {
  // The title is kept so the UI can name the source.
  await extract(job, { sourceType: 'confluence-page', sourceId: pageId, url, text, author }, { title });
}

export async function failJob(name, error) {
  const previous = await getJob(name);
  await putJob(name, {
    state: 'error',
    hash: previous?.hash,
    error: { kind: error.kind ?? 'http', message: error.message },
  });
}
