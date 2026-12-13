// Makes the issue's comments and label agree with its stored check. Safe to run repeatedly.
import { buildCommentAdf } from '../engine/index.js';
import { readItem, readComment, upsertComment, setConflictLabel } from './jira.js';
import { listFeedback, listCommentRecords, getLabelled, setLabelled } from './store.js';
import {
  openConflicts,
  quotableInProject,
  splitSourceId,
  redactedConflictAdf,
  clearedCommentAdf,
  dismissedCommentAdf,
} from './pure.js';

const PANEL_HINT = 'Open the Overruled panel on this issue for the evidence.';

/**
 * True only if the decision's quotes are safe to copy into a comment or task in `projectKey`:
 * same-project Jira sources which still carry no security level or comment restriction.
 */
export async function canQuote(decision, projectKey) {
  if (!quotableInProject(decision, projectKey)) return false;
  try {
    for (const e of decision.evidence) {
      const { issueKey, commentId } = splitSourceId(e.sourceId);
      if ((await readItem(issueKey, 'app')).securityLevel) return false;
      if (commentId && (await readComment(issueKey, commentId, 'app')).restricted) return false;
    }
    return true;
  } catch (error) {
    console.warn('Could not verify a decision source', error.message);
    return false;
  }
}

export async function reconcile(issueKey, result, { projectKey, decisions, settings }) {
  if (!result || result.state === 'error') return; // an error proves nothing, so change nothing

  const conflicts = openConflicts(result, await listFeedback(issueKey));
  const open = new Set(conflicts.map((f) => f.decisionId));
  const stillConflicting = new Set(result.findings.filter((f) => f.state === 'conflict').map((f) => f.decisionId));

  if (settings.commentOnConflict) {
    for (const finding of conflicts) {
      const decision = decisions.find((d) => d.id === finding.decisionId);
      if (!decision) continue;
      // Model reasoning is shared across candidates, so it is only kept when there was just one.
      const only = { ...finding, reasoning: result.findings.length > 1 ? '' : finding.reasoning };
      const adf = (await canQuote(decision, projectKey))
        ? buildCommentAdf({ ...result, reason: finding.reason, findings: [only] }, decision, PANEL_HINT)
        : redactedConflictAdf(decision.id);
      await upsertComment(issueKey, decision.id, adf);
    }
  }

  for (const record of await listCommentRecords(issueKey)) {
    if (open.has(record.decisionId)) continue;
    const dismissed = stillConflicting.has(record.decisionId);
    const adf = dismissed ? dismissedCommentAdf(record.decisionId) : clearedCommentAdf(record.decisionId);
    await upsertComment(issueKey, record.decisionId, adf, dismissed ? 'dismissed' : 'cleared');
  }

  const labelled = await getLabelled(issueKey);
  if (labelled !== open.size > 0) {
    await setConflictLabel(issueKey, open.size > 0);
    await setLabelled(issueKey, open.size > 0);
  }
}
