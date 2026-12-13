// Load demo data: pick a project, then create the sample decision issues and decisions in it.
// Used by the empty states (panel and global page) and by Settings, so it behaves the same everywhere.
import React, { useEffect, useState } from 'react';
import { Inline, Label, LoadingButton, SectionMessage, Select, Stack, Text } from '@forge/react';
import { listProjects, loadDemo, normalizeProjects } from './api';
import { plural } from './copy';

/**
 * - defaultProjectKey: preselect a project (the panel passes the issue's own project).
 * - appearance: the button appearance; 'primary' when this is the one action on screen.
 * - onLoaded(status): called after a successful load so the parent can refresh.
 * - id: unique per screen, ties the label to the select for screen readers.
 */
export function DemoLoader({ defaultProjectKey, appearance = 'primary', onLoaded, id = 'demo-project' }) {
  const [projects, setProjects] = useState(null);
  const [projectKey, setProjectKey] = useState(defaultProjectKey || null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    listProjects()
      .then((raw) => {
        const list = normalizeProjects(raw);
        setProjects(list);
        // With only one project there is nothing to choose.
        if (!projectKey && list.length === 1) setProjectKey(list[0].key);
      })
      .catch((err) => {
        setProjects([]);
        setError(err.message);
      });
  }, []);

  // The default may arrive after the first render (Settings learns it from the demo status).
  // Use it only if nothing has been chosen yet, so it never overrides the user.
  useEffect(() => {
    if (defaultProjectKey) setProjectKey((current) => current || defaultProjectKey);
  }, [defaultProjectKey]);

  const load = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const status = await loadDemo(projectKey);
      setResult(status || {});
      if (status && status.ok !== false && onLoaded) onLoaded(status);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const options = (projects || []).map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }));
  const selected = options.find((o) => o.value === projectKey) || null;

  return (
    <Stack space="space.150">
      <Stack space="space.050">
        <Label labelFor={id}>Project for the demo issues</Label>
        <Select
          inputId={id}
          options={options}
          value={selected}
          isLoading={projects === null}
          placeholder={projects === null ? 'Loading projects…' : 'Choose a project'}
          onChange={(opt) => setProjectKey(opt ? opt.value : null)}
        />
        <Text size="small" color="color.text.subtle">
          Creates a few issues labelled overruled-demo with sample decisions, and starts watching the
          project. It makes no model calls. All names in it are made up.
        </Text>
      </Stack>
      <Inline>
        <LoadingButton
          appearance={appearance}
          isLoading={loading}
          isDisabled={!projectKey}
          onClick={load}
        >
          Load demo data
        </LoadingButton>
      </Inline>
      {result && result.ok === false ? (
        <SectionMessage appearance="warning" title="Demo data was not loaded">
          <Text>{capitalise(result.needs || result.message || 'The app could not create issues there.')}</Text>
        </SectionMessage>
      ) : null}
      {result && result.ok !== false ? (
        <SectionMessage appearance="success" title="Demo data loaded">
          <Text>{describeLoad(result, projectKey)}</Text>
        </SectionMessage>
      ) : null}
      {error ? (
        <SectionMessage appearance="error" title="Demo data was not loaded">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

/** "6 decisions are ready in PAY. Open an issue there to see the check." */
function describeLoad(status, projectKey) {
  const count = Array.isArray(status.decisions) ? status.decisions.length : status.decisions;
  const where = status.projectKey || projectKey;
  const lead = typeof count === 'number' ? `${plural(count, 'decision')} loaded into ${where}.` : `Loaded into ${where}.`;
  return `${lead} Create an issue there, or paste a demo ticket, to see the check.`;
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
