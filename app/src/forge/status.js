// The small status label beside "Overruled" in the issue's side bar, readable without opening it.
import { issueKeyOf, openConflicts, statusLabel } from './pure.js';
import * as store from './store.js';

export async function issueStatus(payload) {
  const issue = payload?.extension?.issue ?? payload?.context?.extension?.issue;
  const issueKey = issueKeyOf(issue?.key);
  const [result, checking, feedback] = await Promise.all([
    store.getCheck(issueKey),
    store.isPending(issueKey),
    store.listFeedback(issueKey),
  ]);
  const value = statusLabel(result, { checking, open: openConflicts(result, feedback).length });
  return { status: { type: 'lozenge', value } };
}
