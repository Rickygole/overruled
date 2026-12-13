// The Eval tab of the global page.
//
// Shows the committed results from the held-out test split, with raw counts next to every rate so
// nobody has to trust a percentage on its own. Below it, a live 3-case sample that runs the shipped
// code against the model right now. The live sample is labelled as live and kept apart from the
// committed table, because it is three cases and must never be read as the result.
import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  DynamicTable,
  Heading,
  Icon,
  Inline,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { getEval, getLiveSample, normalizeEval, normalizeLiveSample, runLiveSample } from './api';
import { useIsAdmin } from './useIsAdmin';
import { formatDate, plural } from './copy';

const measure = xcss({ maxWidth: '640px' });
const POLL_EVERY_MS = 3000;
const POLL_FOR_MS = 90000;

// Plain names for the four systems compared in the ablation.
const SYSTEM_NAMES = {
  keywordOnly: 'Keyword overlap only',
  llmAlone: 'Model only, no checks',
  noSecondPass: 'Overruled without the second check',
  full: 'Overruled, full',
};

export function EvalTab() {
  const [evalData, setEvalData] = useState(undefined); // undefined = loading, null = none committed
  const [error, setError] = useState(null);

  const load = async () => {
    setError(null);
    try {
      setEvalData(normalizeEval(await getEval()));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <Stack space="space.500">
      <Stack space="space.200">
        <Heading size="medium" as="h2">
          Committed results
        </Heading>
        {error ? (
          <SectionMessage appearance="error" title="The results could not be loaded">
            <Stack space="space.150">
              <Text>{error}</Text>
              <Inline>
                <Button onClick={load}>Try again</Button>
              </Inline>
            </Stack>
          </SectionMessage>
        ) : evalData === undefined ? (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" label="Loading results" />
            <Text color="color.text.subtle">Loading results…</Text>
          </Inline>
        ) : evalData === null ? (
          <Box xcss={measure}>
            <Text>
              No results are committed yet. They appear here after the held-out test run. You can
              still run the live sample below.
            </Text>
          </Box>
        ) : (
          <Results data={evalData} />
        )}
      </Stack>
      <LiveSample />
    </Stack>
  );
}

function Results({ data }) {
  const full = data.systems.find((s) => s.name === 'full');
  const facts = [
    data.split === 'test' ? 'Held-out test split' : `${capitalise(data.split)} split`,
    data.cases ? plural(data.cases, 'case') : null,
    data.model,
    data.promptVersion ? `prompt ${data.promptVersion}` : null,
    data.gitSha ? `commit ${String(data.gitSha).slice(0, 7)}` : null,
    data.date ? `run ${formatDate(data.date)}` : null,
  ].filter(Boolean);

  return (
    <Stack space="space.200">
      <Box xcss={measure}>
        <Stack space="space.100">
          <Text>{facts.join(' · ')}</Text>
          <Text color="color.text.subtle">
            {data.labelNote} This is a small test, not a measure of accuracy on your site. Errors are
            counted, never dropped.
          </Text>
        </Stack>
      </Box>
      <DynamicTable
        label="Eval results by system"
        head={{
          cells: [
            { key: 'system', content: 'System', width: 28 },
            { key: 'precision', content: 'Precision', width: 14 },
            { key: 'recall', content: 'Recall', width: 14 },
            { key: 'ffr', content: 'False flag rate', width: 14 },
            { key: 'counts', content: 'Caught / wrongly flagged / missed / correctly quiet', width: 18 },
            { key: 'errors', content: 'Errors', width: 12 },
          ],
        }}
        rows={data.systems.map((s) => ({
          key: s.name,
          isHighlighted: s.name === 'full',
          cells: [
            { key: 'system', content: <Text weight={s.name === 'full' ? 'semibold' : 'regular'}>{SYSTEM_NAMES[s.name] || s.name}</Text> },
            { key: 'precision', content: <Rate value={s.precision} n={s.tp} /> },
            { key: 'recall', content: <Rate value={s.recall} n={s.tp} /> },
            { key: 'ffr', content: <Rate value={s.falseFlagRate} n={s.fp - (s.wrongDecision || 0)} /> },
            { key: 'counts', content: <Text>{`${s.tp} / ${s.fp} / ${s.fn} / ${s.tn}`}</Text> },
            { key: 'errors', content: <Text>{String(s.errors)}</Text> },
          ],
        }))}
      />
      <Box xcss={measure}>
        <Text size="small" color="color.text.subtle">
          Precision: of the issues flagged, how many were real conflicts. Recall: of the real
          conflicts, how many were flagged. False flag rate: of the issues with no conflict, how many
          were flagged anyway.
        </Text>
      </Box>
      {full && full.evidenceValidity != null ? (
        <Text>
          Evidence validity: {Math.round(full.evidenceValidity * 100)}% of quotes shown were found word
          for word in their source.
        </Text>
      ) : null}
    </Stack>
  );
}

/**
 * "92% (11 of 12)". The rate comes from the eval script, so this table can never disagree with the
 * published numbers. The total is worked back from it; a rate of zero has no total to work back.
 */
function Rate({ value, n }) {
  if (value == null) return <Text>n/a</Text>;
  return <Text>{`${Math.round(value * 100)}%${value > 0 ? ` (${n} of ${Math.round(n / value)})` : ''}`}</Text>;
}

/** Runs three bundled cases against the model now, and shows each one's expected and actual result. */
function LiveSample() {
  const [sample, setSample] = useState(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);
  const [pollRun, setPollRun] = useState(0);
  const [timedOut, setTimedOut] = useState(false);

  const refresh = async () => {
    try {
      setSample(normalizeLiveSample(await getLiveSample()));
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    refresh();
  }, []);

  const running = Boolean(sample && (sample.state === 'running' || sample.state === 'queued'));
  useEffect(() => {
    if (!running) return undefined;
    const started = Date.now();
    setTimedOut(false);
    const timer = setInterval(() => {
      if (Date.now() - started > POLL_FOR_MS) {
        clearInterval(timer);
        setTimedOut(true);
        return;
      }
      refresh();
    }, POLL_EVERY_MS);
    return () => clearInterval(timer);
  }, [running, pollRun]);

  const isAdmin = useIsAdmin();

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const res = await runLiveSample();
      if (!res.queued) {
        setError('A sample ran in the last minute. Wait a moment, then run it again.');
        return;
      }
      setSample((s) => ({ ...(s || normalizeLiveSample(null)), state: 'queued', results: [] }));
      setPollRun((n) => n + 1);
    } catch (err) {
      setError(err.message);
    } finally {
      setStarting(false);
    }
  };

  return (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Heading size="medium" as="h2">
          Live sample
        </Heading>
        <Lozenge appearance="inprogress">Live</Lozenge>
      </Inline>
      <Box xcss={measure}>
        <Text>
          Runs the 3 demo tickets against the model now, using the same code as the panel. It uses up
          to 6 of today's model calls. The results show here and are not added to the table above.
          {isAdmin === false ? ' Only a Jira administrator can run it.' : ''}
        </Text>
      </Box>
      <Inline>
        <LoadingButton appearance="primary" isLoading={starting || running} isDisabled={isAdmin === false} onClick={start}>
          Run 3-case live sample
        </LoadingButton>
      </Inline>

      {running && !timedOut ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Running" />
          <Text color="color.text.subtle">Running. This takes up to a minute.</Text>
        </Inline>
      ) : null}
      {running && timedOut ? (
        <Text color="color.text.subtle">Still queued behind other checks. Come back to this tab in a minute.</Text>
      ) : null}
      {error ? (
        <SectionMessage appearance="error" title="The live sample did not run">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      {sample && sample.state === 'error' && sample.error ? (
        <SectionMessage appearance="error" title="The live sample stopped">
          <Text>{sample.error.message} No result was guessed.</Text>
        </SectionMessage>
      ) : null}
      {sample && sample.state === 'done' && sample.results.length > 0 ? <SampleResults sample={sample} /> : null}
    </Stack>
  );
}

const STATE_WORDS = { conflict: 'Conflict', related: 'Related, not proven', none: 'Nothing found' };

function SampleResults({ sample }) {
  const matched = sample.results.filter((r) => r.ok).length;
  return (
    <Stack space="space.150">
      <Text weight="semibold">
        {matched} of {sample.results.length} matched the expected result
        {sample.at ? `, run ${formatDate(sample.at)}` : ''}.
      </Text>
      {sample.results.map((r) => (
        <Inline key={r.id} space="space.100" alignBlock="center">
          {r.ok ? (
            <Icon glyph="status-success" label="Matches" color="color.icon.success" size="small" />
          ) : (
            <Icon glyph="status-error" label="Does not match" color="color.icon.danger" size="small" />
          )}
          <Text>
            {r.title}: expected {STATE_WORDS[r.expected] || r.expected}, got {STATE_WORDS[r.got] || r.got}
            {r.ok ? '' : ' (does not match)'}
          </Text>
        </Inline>
      ))}
    </Stack>
  );
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
