// The small status label beside "Overruled" in the issue's side bar, readable without opening it.
import { effectiveStatus } from '../engine/index.js';
import { issueKeyOf, openConflicts, statusLabel, todayOf } from './pure.js';
import * as store from './store.js';

export async function issueStatus(payload) {
  try {
    return await readStatus(payload);
  } catch (error) {
    console.error('Could not read the status', error.message);
    return { status: { type: 'lozenge', value: { label: 'Unavailable', type: 'default' } } };
  }
}

async function readStatus(payload) {
  const issue = payload?.extension?.issue ?? payload?.context?.extension?.issue;
  const issueKey = issueKeyOf(issue?.key);
  const [result, checking, feedback] = await Promise.all([
    store.getCheck(issueKey),
    store.isPending(issueKey),
    store.listFeedback(issueKey),
  ]);
  const conflicts = openConflicts(result, feedback);
  // A decision can be replaced or removed after the check, and its conflict ends with it.
  const decisions = await Promise.all(conflicts.map((f) => store.getDecision(f.decisionId)));
  const open = decisions.filter((d) => d && effectiveStatus(d, todayOf()) === 'active').length;
  const value = statusLabel(result, { checking, open });
  return { status: { type: 'lozenge', value } };
}
