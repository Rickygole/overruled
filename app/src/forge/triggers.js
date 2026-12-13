// Product event trigger. It only filters and queues, because triggers must stay fast.
import { getSettings, setPending } from './store.js';
import { enqueue } from './queue.js';

export async function onIssueEvent(event) {
  if (event.selfGenerated) return;
  const issueKey = event.issue?.key;
  const projectKey = event.issue?.fields?.project?.key;
  if (!issueKey || !projectKey) return;
  const { watchedProjects } = await getSettings();
  if (!watchedProjects.includes(projectKey)) return;
  await setPending(issueKey);
  await enqueue({ type: 'check', issueKey });
}
