// What the current user may see. Every check runs as the user.
import { canReadIssue, canReadComment } from './jira.js';
import { canReadPage } from './confluence.js';
import { decisionView, splitSourceId, todayOf } from './pure.js';
import { effectiveStatus } from '../engine/index.js';

/** Returns a function which says whether all of a decision's sources are readable. Memoized. */
export function visibilityChecker() {
  const memo = new Map();
  const readable = ({ sourceType, sourceId }) => {
    const key = `${sourceType}:${sourceId}`;
    if (!memo.has(key)) {
      const { issueKey, commentId } = splitSourceId(sourceId);
      let check;
      if (sourceType === 'confluence-page') check = canReadPage(sourceId);
      else if (commentId) check = canReadComment(issueKey, commentId);
      else check = canReadIssue(issueKey);
      memo.set(key, check);
    }
    return memo.get(key);
  };
  return async (decision) => {
    if (!decision.evidence?.length) return false;
    return (await Promise.all(decision.evidence.map(readable))).every(Boolean);
  };
}

/** DecisionViews for the current user, checked in small batches to stay under rate limits. */
export async function viewsFor(decisions, isVisible = visibilityChecker()) {
  const today = todayOf();
  const views = [];
  for (let i = 0; i < decisions.length; i += 8) {
    views.push(
      ...(await Promise.all(
        decisions.slice(i, i + 8).map(async (d) => decisionView(d, await isVisible(d), effectiveStatus(d, today))),
      )),
    );
  }
  return views;
}
