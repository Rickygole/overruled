// The Settings tab of the global page: what to check, how strict to be, the demo set and the model.
// The form has one primary action, Save settings. Loading and removing demo data are separate
// because they create and delete issues, which saving a form should never do.
import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  ErrorMessage,
  Heading,
  HelperMessage,
  Inline,
  Label,
  Link,
  LoadingButton,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  Range,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  Textfield,
  Toggle,
  ValidMessage,
  xcss,
} from '@forge/react';
import {
  getDemoStatus,
  getSettings,
  listProjects,
  normalizeProjects,
  normalizeSettings,
  removeDemo,
  saveSettings,
} from './api';
import { percent, plural } from './copy';
import { DemoLoader } from './DemoLoader';

const measure = xcss({ maxWidth: '640px' });
// Number fields are short; a full-width box would suggest a longer answer than "12".
const numberField = xcss({ width: '120px' });

/** onDataChanged: called after the demo set is loaded or removed, so other tabs can refresh. */
export function SettingsTab({ onDataChanged }) {
  const [settings, setSettings] = useState(null);
  const [quota, setQuota] = useState(null);
  const [modelConfigured, setModelConfigured] = useState(null);
  const [isAdmin, setIsAdmin] = useState(null);
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState(null);

  const load = async () => {
    setError(null);
    try {
      const raw = await getSettings();
      const n = normalizeSettings(raw);
      setIsAdmin(raw.isAdmin);
      setSettings(n.settings);
      setQuota(n.quota);
      setModelConfigured(n.modelConfigured);
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
    listProjects()
      .then((raw) => setProjects(normalizeProjects(raw)))
      .catch(() => setProjects([]));
  }, []);

  if (error && !settings) {
    return (
      <SectionMessage appearance="error" title="The settings could not be loaded">
        <Stack space="space.150">
          <Text>{error}</Text>
          <Inline>
            <Button appearance="primary" onClick={load}>
              Try again
            </Button>
          </Inline>
        </Stack>
      </SectionMessage>
    );
  }
  if (!settings) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Loading settings" />
        <Text color="color.text.subtle">Loading settings…</Text>
      </Inline>
    );
  }

  // Any change clears the "Saved" note, so it never sits next to unsaved values.
  const set = (patch) => {
    setSettings((s) => ({ ...s, ...patch }));
    setSaved(false);
    setSaveError(null);
  };

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      setSettings(normalizeSettings(await saveSettings(settings)).settings);
      setSaved(true);
    } catch (err) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const locked = isAdmin === false;
  const projectOptions = projects.map((p) => ({ label: `${p.name} (${p.key})`, value: p.key }));
  const watched = settings.watchedProjects.map(
    (key) => projectOptions.find((o) => o.value === key) || { label: key, value: key },
  );
  const validMonths = Number.isInteger(settings.reviewMonths) && settings.reviewMonths >= 1 && settings.reviewMonths <= 60;
  const validBudget = Number.isInteger(settings.dailyCallBudget) && settings.dailyCallBudget >= 0 && settings.dailyCallBudget <= 500;

  return (
    <Stack space="space.600">
      <Box xcss={measure}>
        <Stack space="space.300">
          <Heading size="medium" as="h2">
            Checks
          </Heading>
          {locked ? <Text>Only a Jira administrator can change these settings.</Text> : null}

          <Stack space="space.050">
            <Label labelFor="watched">Watched projects</Label>
            <Select
              inputId="watched"
              isMulti
              isDisabled={locked}
              options={projectOptions}
              value={watched}
              placeholder="Choose projects"
              onChange={(opts) => set({ watchedProjects: (opts || []).map((o) => o.value) })}
            />
            <HelperMessage>Issues in these projects are checked when they are created or edited.</HelperMessage>
          </Stack>

          <Stack space="space.050">
            <Label labelFor="threshold">Flag a conflict at {percent(settings.threshold)} model confidence or higher</Label>
            <Range
              id="threshold"
              min={0.5}
              max={0.95}
              step={0.05}
              isDisabled={locked}
              value={settings.threshold}
              onChange={(v) => set({ threshold: Math.round(Number(v) * 100) / 100 })}
            />
            <HelperMessage>Higher means fewer flags and more refusals.</HelperMessage>
          </Stack>

          <Stack space="space.050">
            <Label labelFor="review-months">Months until a new decision is due for review</Label>
            <Box xcss={numberField}>
              <Textfield
                id="review-months"
                type="number"
                min={1}
                defaultValue={String(settings.reviewMonths)}
                isInvalid={!validMonths}
                isDisabled={locked}
                onChange={(e) => set({ reviewMonths: toInt(e.target.value) })}
              />
            </Box>
            {validMonths ? null : <ErrorMessage>Enter a whole number from 1 to 60.</ErrorMessage>}
            <HelperMessage>
              After its review date a decision never causes a conflict. It shows as related, with a
              note to review it.
            </HelperMessage>
          </Stack>

          <Stack space="space.050">
            <Inline space="space.100" alignBlock="center">
              <Toggle
                id="comment-on-conflict"
                isChecked={settings.commentOnConflict}
                isDisabled={locked}
                onChange={(e) => set({ commentOnConflict: e.target.checked })}
              />
              <Label labelFor="comment-on-conflict">Comment on the issue when a conflict is found</Label>
            </Inline>
            <HelperMessage>Nothing is ever posted for a related or empty result.</HelperMessage>
          </Stack>

          <Stack space="space.050">
            <Label labelFor="budget">Most model calls per day</Label>
            <Box xcss={numberField}>
              <Textfield
                id="budget"
                type="number"
                min={0}
                defaultValue={String(settings.dailyCallBudget)}
                isInvalid={!validBudget}
                isDisabled={locked}
                onChange={(e) => set({ dailyCallBudget: toInt(e.target.value) })}
              />
            </Box>
            {validBudget ? null : <ErrorMessage>Enter a whole number from 0 to 1000.</ErrorMessage>}
            <HelperMessage>
              {quota
                ? `Used today: ${quota.calls} of ${quota.budget}. Past the limit, checks stop and say so.`
                : 'Past the limit, checks stop and say so. They start again the next day.'}
            </HelperMessage>
          </Stack>

          {saveError ? (
            <SectionMessage appearance="error" title="The settings were not saved">
              <Text>{saveError}</Text>
            </SectionMessage>
          ) : null}
          <Inline space="space.150" alignBlock="center">
            <LoadingButton appearance="primary" isLoading={saving} isDisabled={locked || !validMonths || !validBudget} onClick={save}>
              Save settings
            </LoadingButton>
            {saved ? <ValidMessage>Settings saved.</ValidMessage> : null}
          </Inline>
        </Stack>
      </Box>

      <DemoSection isAdmin={isAdmin} onDataChanged={onDataChanged} />

      <Box xcss={measure}>
        <Stack space="space.100">
          <Heading size="medium" as="h2">
            Model
          </Heading>
          <Text>
            {modelConfigured === false
              ? 'Not set up. Every check shows an error until the model key is set. The person who installed Overruled can set it.'
              : modelConfigured === true
                ? 'Connected. Checks run on openai/gpt-oss-120b, served by Groq.'
                : 'Checks run on openai/gpt-oss-120b, served by Groq.'}
          </Text>
          <Text color="color.text.subtle">
            The text of issues and decisions is sent to Groq to be checked. Do not watch projects whose
            content may not leave Atlassian.
          </Text>
        </Stack>
      </Box>
    </Stack>
  );
}

/** Load or remove the demo set. */
function DemoSection({ isAdmin, onDataChanged }) {
  const [status, setStatus] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState(null);
  const [removed, setRemoved] = useState(null);

  const refresh = () =>
    getDemoStatus()
      .then(setStatus)
      .catch(() => setStatus(null));

  useEffect(() => {
    refresh();
  }, []);

  const loaded = Boolean(status && status.loaded);

  const remove = async () => {
    setRemoving(true);
    setRemoveError(null);
    try {
      const res = await removeDemo();
      setRemoved(res || {});
      setConfirming(false);
      refresh();
      onDataChanged();
    } catch (err) {
      setRemoveError(err.message);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Box xcss={measure}>
      <Stack space="space.200">
        <Stack space="space.050">
          <Heading size="medium" as="h2">
            Demo data
          </Heading>
          {loaded ? (
            <Text>
              Loaded{status.projectKey ? ` in ${status.projectKey}` : ''}
              {`: ${plural(status.decisions, 'decision')}`}.
            </Text>
          ) : (
            <Text color="color.text.subtle">Not loaded. Load it to try Overruled without real decisions.</Text>
          )}
        </Stack>

        <DemoLoader
          id="settings-demo-project"
          appearance="default"
          defaultProjectKey={status && status.projectKey}
          onLoaded={() => {
            setRemoved(null);
            refresh();
            onDataChanged();
          }}
        />

        {loaded && isAdmin !== false ? (
          <Inline>
            <Button appearance="subtle" onClick={() => setConfirming(true)}>
              Remove demo data
            </Button>
          </Inline>
        ) : null}

        {removed ? (
          <SectionMessage appearance="success" title="Demo decisions removed">
            <Text>
              {removed.issuesLeft ? (
                <>
                  {plural(removed.issuesLeft, 'demo issue')} could not be deleted.{' '}
                  <Link href={`/issues/?jql=${encodeURIComponent(removed.jql)}`} openNewTab>
                    Find them in Jira
                  </Link>{' '}
                  to delete them yourself.
                </>
              ) : (
                'The demo issues were deleted too. Your own decisions were kept.'
              )}
            </Text>
          </SectionMessage>
        ) : null}

        <ModalTransition>
          {confirming ? (
            <Modal onClose={() => setConfirming(false)} label="Remove demo data">
              <ModalHeader>
                <ModalTitle>Remove demo data?</ModalTitle>
              </ModalHeader>
              <ModalBody>
                <Stack space="space.150">
                  <Text>
                    This deletes the demo decisions and, where the app is allowed to, the demo issues.
                    Decisions you recorded yourself are kept.
                  </Text>
                  {removeError ? (
                    <SectionMessage appearance="error" title="Nothing was removed">
                      <Text>{removeError}</Text>
                    </SectionMessage>
                  ) : null}
                </Stack>
              </ModalBody>
              <ModalFooter>
                <Button appearance="subtle" onClick={() => setConfirming(false)}>
                  Cancel
                </Button>
                <LoadingButton appearance="danger" isLoading={removing} onClick={remove}>
                  Remove demo data
                </LoadingButton>
              </ModalFooter>
            </Modal>
          ) : null}
        </ModalTransition>
      </Stack>
    </Box>
  );
}

function toInt(v) {
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? 0 : n;
}
