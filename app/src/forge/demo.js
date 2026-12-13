// Demo data: real Jira issues plus bundled decisions. Makes no model calls.
import corpus from '../demo-data/corpus.json';
import { verifyQuote } from '../engine/index.js';
import { createIssue, readItem, searchByLabel, deleteIssue } from './jira.js';
import { HttpError, isAuthNeeded } from './request.js';
import { corpusDecisions } from './corpus.js';
import * as store from './store.js';
import { DEMO_LABEL, textToAdf, todayOf } from './pure.js';

const jqlFor = (projectKey) => `project = "${projectKey}" AND labels = "${DEMO_LABEL}"`;

export async function demoStatus(extra = {}) {
  const demo = await store.getDemo();
  return {
    ok: true,
    loaded: Boolean(demo?.loaded),
    projectKey: demo?.projectKey ?? null,
    issues: Object.keys(demo?.keys ?? {}).length,
    decisions: demo?.decisionIds?.length ?? 0,
    jql: demo ? jqlFor(demo.projectKey) : null,
    ...extra,
  };
}

/** Idempotent: a second run, or a run after a timeout, reuses the issues already there. */
export async function loadDemo(projectKey) {
  const previous = await store.getDemo();
  if (previous && previous.projectKey !== projectKey) {
    return demoStatus({ ok: false, needs: `Remove the demo data in ${previous.projectKey} first` });
  }
  if (!(await store.claim('lock:demo', true, { value: 1, unit: 'MINUTES' }))) {
    return demoStatus({ ok: false, error: 'Demo data is already loading. Try again in a minute.' });
  }
  try {
    const demo = previous ?? { projectKey, keys: {}, loaded: false, decisionIds: [] };
    const existing = new Map((await searchByLabel(projectKey, DEMO_LABEL)).map((i) => [i.summary, i.key]));
    const wanted = [
      ...corpus.adrs.map((a) => ({ id: a.slug, ...a })),
      ...corpus.background.map((b, i) => ({ id: `background-${i}`, ...b })),
    ];
    for (const issue of wanted) {
      if (demo.keys[issue.id]) continue;
      demo.keys[issue.id] =
        existing.get(issue.summary) ??
        (await createIssue(projectKey, {
          summary: issue.summary,
          description: textToAdf(issue.description),
          labels: [DEMO_LABEL],
        }));
      await store.putDemo(demo); // saved one by one so a timeout does not duplicate issues
    }

    const refs = new Map();
    for (const adr of corpus.adrs) {
      let read;
      try {
        read = await readItem(demo.keys[adr.slug], 'app');
      } catch (error) {
        if (!(error instanceof HttpError && error.status === 404)) throw error;
        delete demo.keys[adr.slug]; // deleted by hand; the next run recreates it
        await store.putDemo(demo);
        return demoStatus({ ok: false, error: 'A demo issue was deleted. Load the demo data again.' });
      }
      for (const decision of adr.decisions) {
        for (const [field, quote] of Object.entries(decision.quotes)) {
          const check = verifyQuote(quote, read.item.description);
          if (!check.ok) {
            return demoStatus({ ok: false, error: `Quote check failed for ${adr.slug} ${field}: ${check.reason}` });
          }
        }
      }
      refs.set(adr.slug, { key: read.item.key, url: read.url });
    }

    const settings = await store.getSettings();
    const decisions = corpusDecisions(corpus.adrs, (a) => refs.get(a.slug), {
      reviewMonths: settings.reviewMonths,
      at: `${todayOf()}T00:00:00.000Z`,
    });
    await store.addDecisions(decisions);
    demo.decisionIds = decisions.map((d) => d.id);
    demo.loaded = true;
    if (!settings.watchedProjects.includes(projectKey)) {
      demo.addedWatch = true;
      await store.putSettings({ ...settings, watchedProjects: [...settings.watchedProjects, projectKey] });
    }
    await store.putDemo(demo);
    await store.bumpDecisionsVersion();
    return demoStatus();
  } catch (error) {
    if (error instanceof HttpError && [400, 403, 404].includes(error.status)) {
      return demoStatus({ ok: false, needs: 'pick a project where the app can create issues' });
    }
    throw error;
  } finally {
    await store.release('lock:demo');
  }
}

export async function removeDemo() {
  const demo = await store.getDemo();
  if (!demo) return demoStatus();
  for (const id of demo.decisionIds ?? []) await store.deleteDecision(id);

  let undeleted = 0;
  for (const key of Object.values(demo.keys)) {
    try {
      await deleteIssue(key);
    } catch (error) {
      if (isAuthNeeded(error)) throw error;
      if (error.status !== 404) undeleted++;
    }
  }
  if (demo.addedWatch) {
    const settings = await store.getSettings();
    await store.putSettings({
      ...settings,
      watchedProjects: settings.watchedProjects.filter((k) => k !== demo.projectKey),
    });
  }
  await store.deleteDemo();
  await store.bumpDecisionsVersion();
  return demoStatus(
    undeleted ? { issuesLeft: undeleted, jql: jqlFor(demo.projectKey) } : {},
  );
}
