// Async events consumer: all background model work goes through here, one job at a time.
import { InvocationError, InvocationErrorCode } from '@forge/events';
import scenarios from '../demo-data/scenarios.json';
import corpus from '../demo-data/corpus.json';
import { checkItem, effectiveStatus, PROMPT_VERSION, contentHash } from '../engine/index.js';
import { getLlm } from './llm-port.js';
import { readItem } from './jira.js';
import { HttpError } from './request.js';
import { extractComment, extractPage, failJob } from './capture.js';
import { reconcile } from './reconcile.js';
import { corpusDecisions } from './corpus.js';
import * as store from './store.js';
import { REVIEW_LABEL, SECURED_ISSUE, isFreshCheck, queueRetrySeconds, todayOf } from './pure.js';

// Every install shares one per-minute allowance, so a busy minute may take more than one wait.
const MAX_RETRIES = 3;

export async function consume(event) {
  const job = event.body;
  const lastTry = (event.retryContext?.retryCount ?? 0) >= MAX_RETRIES;
  switch (job.type) {
    case 'check':
      return check(job.issueKey, lastTry);
    case 'extractComment':
    case 'extractPage':
      return capture(job, lastTry);
    case 'liveEval':
      return liveEval(lastTry);
    default:
      console.warn('Ignoring unknown job type', job.type);
  }
}

/** Asks the platform to run the job again later. The spread keeps waiting sites from all returning at once. */
const retryLater = (retryAfterSec) =>
  new InvocationError({
    retryAfter: queueRetrySeconds(retryAfterSec),
    retryReason: InvocationErrorCode.FUNCTION_UPSTREAM_RATE_LIMITED,
  });

function errorResult(issueKey, decisionsVersion, message) {
  return {
    issueKey,
    contentHash: '',
    decisionsVersion,
    state: 'error',
    abstained: true,
    reason: message,
    findings: [],
    model: null,
    promptVersion: PROMPT_VERSION,
    llmCalls: 0,
    error: { kind: 'http', message },
    checkedAt: new Date().toISOString(),
  };
}

async function check(issueKey, lastTry) {
  const decisionsVersion = await store.getDecisionsVersion();
  try {
    const issue = await readItem(issueKey, 'app');
    if (issue.labels.includes(REVIEW_LABEL)) {
      await store.clearPending(issueKey);
      return;
    }
    if (issue.securityLevel) {
      await store.clearPending(issueKey);
      await store.putCheck(issueKey, errorResult(issueKey, decisionsVersion, SECURED_ISSUE));
      return;
    }
    const [decisions, settings, prior] = await Promise.all([
      store.getDecisions(),
      store.getSettings(),
      store.getCheck(issueKey),
    ]);
    const today = todayOf();
    const context = { projectKey: issue.projectKey, decisions, settings };
    const activeIds = new Set(decisions.filter((d) => effectiveStatus(d, today) === 'active').map((d) => d.id));

    let result = prior;
    if (!isFreshCheck(prior, { contentHash: contentHash(issue.item), decisionsVersion, activeIds, promptVersion: PROMPT_VERSION })) {
      result = await checkItem(issue.item, decisions, getLlm(), {
        threshold: settings.threshold,
        today,
        decisionsVersion,
      });
      if (result.error?.kind === 'rate_limited' && !lastTry) return retryLater(result.error.retryAfterSec);
      await store.putCheck(issueKey, result);
    }
    await store.clearPending(issueKey);
    // Someone may check an issue by hand in a project nobody watches. Answer, but write nothing there.
    if (!settings.watchedProjects.includes(issue.projectKey)) return;
    await reconcile(issueKey, result, context).catch((error) => {
      // The result is stored and shown in the panel. The next event retries the comment and label.
      console.error(`Could not update ${issueKey}`, error.message);
    });
  } catch (error) {
    await store.clearPending(issueKey);
    if (error instanceof HttpError && error.status === 404) return; // issue deleted or not visible to the app
    console.error(`Check of ${issueKey} failed`, error.message);
    await store.putCheck(issueKey, errorResult(issueKey, decisionsVersion, 'The check could not be completed. Try again.'));
  }
}

async function capture(job, lastTry) {
  try {
    await (job.type === 'extractPage' ? extractPage(job) : extractComment(job));
  } catch (error) {
    if (error.kind === 'rate_limited' && !lastTry) return retryLater(error.retryAfterSec);
    console.error('Capture failed', error.message);
    await failJob(job.job.name, error);
  }
  return undefined;
}

/** Runs the three bundled scenarios against the bundled decisions with the live model. */
async function liveEval(lastTry) {
  const today = todayOf();
  const decisions = corpusDecisions(corpus.adrs, (adr) => ({ key: adr.slug, url: '' }), {
    reviewMonths: 12,
    at: `${today}T00:00:00.000Z`,
  });
  const { threshold } = await store.getSettings();
  const results = [];
  let model = null;
  let llmCalls = 0;
  let error = null;
  for (const scenario of scenarios.scenarios) {
    const item = { key: null, summary: scenario.summary, description: scenario.description };
    const result = await checkItem(item, decisions, getLlm(), { threshold, today, decisionsVersion: 0 });
    llmCalls += result.llmCalls;
    model = result.model ?? model;
    if (result.error) {
      if (result.error.kind === 'rate_limited' && !lastTry) return retryLater(result.error.retryAfterSec);
      error = result.error;
      break;
    }
    results.push({
      id: scenario.id,
      title: scenario.title,
      expected: scenario.expected,
      got: result.state,
      ok: result.state === scenario.expected,
      reason: result.reason,
    });
  }
  await store.putJob('live', { state: error ? 'error' : 'done', results, model, llmCalls, error });
}
