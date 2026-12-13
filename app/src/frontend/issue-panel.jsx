// The Overruled panel on a Jira issue.
//
// It shows the result of checking this issue against the decisions your team has confirmed. There
// are six things it can show, decided in this order by `chooseView` below:
//   empty site      no decisions exist yet: load the demo set or record one from a comment
//   checking        a check is queued or running: poll every 3 s for up to 60 s
//   not checked     no result yet (for example, an unwatched project): offer to check now
//   error           the model failed: show its exact message and say nothing was guessed
//   conflict        quote the decision and the issue side by side; one primary action
//   related         the hero: the decision, and in plain words why it was *not* flagged
//   nothing found   no decision applies, which is not the same as approval
//
// The backend reads the issue key from the Forge context, so no call here sends it.
import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Heading,
  Inline,
  Label,
  Link,
  LoadingButton,
  Lozenge,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalTitle,
  ModalTransition,
  RequiredAsterisk,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  TextArea,
  ErrorMessage,
  HelperMessage,
  useProductContext,
  xcss,
} from '@forge/react';
import * as api from './components/api';
import { DecisionFacts, EvidencePair, Quote, SourceLink } from './components/Evidence';
import { GateList } from './components/Status';
import { CommentCapture } from './components/CommentCapture';
import { DemoLoader } from './components/DemoLoader';
import { ERROR_TITLES, percent, pickEvidence, plural, stopHeadline, timeAgo } from './components/copy';

const POLL_EVERY_MS = 3000;
const POLL_FOR_MS = 60000;

// A thin rule between the result and the footer, so the footer reads as metadata, not content.
const footerStyle = xcss({
  borderTopWidth: 'border.width',
  borderTopStyle: 'solid',
  borderTopColor: 'color.border',
  paddingBlockStart: 'space.150',
});

const App = () => {
  const context = useProductContext();
  const projectKey = context && context.extension && context.extension.project && context.extension.project.key;

  // The last getPanel response: { setup, checking, result, decisions, quotaExhausted, outdated,
  // watched, dismissed, reviewTasks }.
  const [panel, setPanel] = useState(null);
  const [loadError, setLoadError] = useState(null);
  // Bumped whenever we start waiting for a new check, so polling restarts cleanly.
  const [pollRun, setPollRun] = useState(0);
  const [timedOut, setTimedOut] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  const refresh = async () => {
    try {
      const next = await api.getPanel();
      setPanel(next);
      setLoadError(null);
      return next;
    } catch (err) {
      setLoadError(err.message);
      return null;
    }
  };

  // First load.
  useEffect(() => {
    refresh();
  }, []);

  // While a check is running, ask again every few seconds. Give up after a minute and say so,
  // rather than spinning forever.
  const checking = Boolean(panel && panel.checking);
  useEffect(() => {
    if (!checking) return undefined;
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
  }, [checking, pollRun]);

  const checkAgain = async () => {
    setRechecking(true);
    try {
      await api.recheck();
      // Show the checking state at once; the next poll brings the real result.
      setPanel((p) => ({ ...(p || {}), checking: true }));
      setPollRun((n) => n + 1);
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setRechecking(false);
    }
  };

  const lookAgain = async () => {
    setTimedOut(false);
    setPollRun((n) => n + 1);
    await refresh();
  };

  // ---- Before the first response ----
  if (!panel && loadError) {
    return (
      <SectionMessage appearance="error" title="Overruled could not load">
        <Stack space="space.150">
          <Text>{loadError}</Text>
          <Inline>
            <Button appearance="primary" onClick={refresh}>
              Try again
            </Button>
          </Inline>
        </Stack>
      </SectionMessage>
    );
  }
  if (!panel) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" label="Loading" />
        <Text color="color.text.subtle">Loading…</Text>
      </Inline>
    );
  }

  const view = chooseView(panel);
  const result = panel.result;
  const decisions = panel.decisions || {};

  return (
    <Stack space="space.300">
      {panel.quotaExhausted && view !== 'error' ? (
        <SectionMessage appearance="warning" title="Today's check limit is used up">
          <Text>
            New checks start again tomorrow.
            {result ? ` What you see below is the last result, from ${timeAgo(result.checkedAt)}.` : ''}
          </Text>
        </SectionMessage>
      ) : null}

      {loadError ? (
        <SectionMessage appearance="error" title="The last update failed">
          <Text>{loadError}</Text>
        </SectionMessage>
      ) : null}

      {panel.outdated && result && !checking && view !== 'error' && view !== 'empty' ? (
        <SectionMessage appearance="warning" title="This issue changed after it was checked">
          <Text>The result below is for the earlier text. Check again to update it.</Text>
        </SectionMessage>
      ) : null}

      {view === 'empty' ? <EmptySite projectKey={projectKey} onLoaded={refresh} /> : null}
      {view === 'checking' ? <Checking timedOut={timedOut} onLookAgain={lookAgain} /> : null}
      {view === 'unchecked' ? <NotChecked watched={panel.watched} projectKey={projectKey} onCheck={checkAgain} busy={rechecking} /> : null}
      {view === 'error' ? <ErrorState result={result} onCheck={checkAgain} busy={rechecking} /> : null}
      {view === 'conflict' ? (
        <Conflict
          result={result}
          decisions={decisions}
          reviewTasks={panel.reviewTasks || {}}
          dismissed={panel.dismissed || []}
          onChanged={refresh}
        />
      ) : null}
      {view === 'dismissed' ? <Dismissed result={result} decisions={decisions} /> : null}
      {view === 'related' ? <Related result={result} decisions={decisions} /> : null}
      {view === 'none' ? <NothingFound result={result} /> : null}

      {result && view !== 'checking' && view !== 'error' && view !== 'empty' ? (
        <Footer result={result} checking={checking && !timedOut} onCheck={checkAgain} busy={rechecking} />
      ) : null}
    </Stack>
  );
};

/** Decides which state to show. Kept separate so the order of precedence is easy to read. */
function chooseView(panel) {
  if (panel.setup === 'no-decisions') return 'empty';
  const result = panel.result;
  // After "Check again" on an error, show that work is under way instead of the old error.
  if (panel.checking && (!result || result.state === 'error')) return 'checking';
  if (!result) return 'unchecked';
  if (result.state === 'error') return 'error';
  if (result.state === 'conflict') {
    // The backend drops a dismissal when the issue text changes, so it is the only source for this.
    const dismissed = panel.dismissed || [];
    const open = result.findings.filter((f) => f.state === 'conflict' && !dismissed.includes(f.decisionId));
    return open.length > 0 ? 'conflict' : 'dismissed';
  }
  if (result.state === 'related') return 'related';
  return 'none';
}

// ---------------------------------------------------------------------------------------------
// States
// ---------------------------------------------------------------------------------------------

/** No decisions on the site yet. The one primary action is loading the demo set. */
function EmptySite({ projectKey, onLoaded }) {
  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="medium" as="h3">
          No decisions recorded yet
        </Heading>
        <Text>
          Overruled checks issues against decisions your team has confirmed. This site has none yet.
          Load the demo set to see a conflict and a refusal in about a minute.
        </Text>
      </Stack>
      <DemoLoader id="panel-demo-project" defaultProjectKey={projectKey} onLoaded={onLoaded} />
      <CommentCapture />
    </Stack>
  );
}

/** A check is queued or running. */
function Checking({ timedOut, onLookAgain }) {
  if (timedOut) {
    return (
      <Stack space="space.150">
        <Heading size="medium" as="h3">
          Still waiting for the check
        </Heading>
        <Text>
          It is queued behind other checks. Nothing has been decided about this issue yet. Look again
          in a minute.
        </Text>
        <Inline>
          <Button appearance="primary" onClick={onLookAgain}>
            Look again
          </Button>
        </Inline>
      </Stack>
    );
  }
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" label="Checking" />
        <Heading size="medium" as="h3">
          Checking this issue
        </Heading>
      </Inline>
      <Text color="color.text.subtle">
        Comparing it with your team's decisions. This usually takes under 30 seconds, and the panel
        updates by itself.
      </Text>
    </Stack>
  );
}

/** Decisions exist, but this issue has never been checked. */
function NotChecked({ watched, projectKey, onCheck, busy }) {
  return (
    <Stack space="space.150">
      <Heading size="medium" as="h3">
        This issue has not been checked yet
      </Heading>
      <Text>
        {watched === false
          ? `${projectKey || 'This project'} is not a watched project, so its issues are not checked automatically. You can check this one now.`
          : 'Overruled checks issues when they are created or edited. This one has not changed since Overruled was set up. You can check it now.'}
      </Text>
      <Inline>
        <LoadingButton appearance="primary" isLoading={busy} onClick={onCheck}>
          Check this issue
        </LoadingButton>
      </Inline>
    </Stack>
  );
}

/** The model failed. Say exactly what happened and that nothing was guessed. */
function ErrorState({ result, onCheck, busy }) {
  const error = result.error || { kind: 'http', message: result.reason || 'Unknown error.' };
  // Retrying cannot help when the daily limit is used up or the model key is missing.
  const canRetry = error.kind !== 'quota' && error.kind !== 'not_configured';
  const next = {
    quota: 'Checks start again tomorrow.',
    not_configured: 'The person who installed Overruled needs to set the model key.',
  }[error.kind];
  return (
    <SectionMessage appearance="error" title={ERROR_TITLES[error.kind] || 'The check failed'}>
      <Stack space="space.150">
        <Text>{error.message}</Text>
        <Text weight="semibold">No result was guessed. This version of the issue has not been checked.</Text>
        {next ? <Text>{next}</Text> : null}
        {canRetry ? (
          <Inline>
            <LoadingButton appearance="primary" isLoading={busy} onClick={onCheck}>
              Check again
            </LoadingButton>
          </Inline>
        ) : null}
      </Stack>
    </SectionMessage>
  );
}

/**
 * Conflict: the decision quote and the issue quote side by side, who approved it, then the score.
 * Primary action: create a review task. Secondary: record an intentional override, or dismiss.
 */
function Conflict({ result, decisions, reviewTasks, dismissed, onChanged }) {
  const conflicts = result.findings.filter((f) => f.state === 'conflict' && !dismissed.includes(f.decisionId));
  const related = result.findings.filter((f) => f.state === 'related');
  return (
    <Stack space="space.400">
      <Stack space="space.100">
        <Inline>
          <Lozenge appearance="removed" isBold>
            Conflict
          </Lozenge>
        </Inline>
        <Heading size="medium" as="h3">
          {conflicts.length === 1
            ? 'This issue goes against a recorded decision'
            : `This issue goes against ${plural(conflicts.length, 'recorded decision')}`}
        </Heading>
      </Stack>
      {conflicts.map((f, i) => (
        <ConflictFinding
          key={f.decisionId}
          finding={f}
          decision={decisions[f.decisionId]}
          existingTask={reviewTasks[f.decisionId]}
          isFirst={i === 0}
          onChanged={onChanged}
        />
      ))}
      {related.length > 0 ? <AlsoRelated findings={related} decisions={decisions} /> : null}
    </Stack>
  );
}

function ConflictFinding({ finding, decision, existingTask, isFirst, onChanged }) {
  const [task, setTask] = useState(existingTask ? { key: existingTask } : null); // { key } once created
  const [creating, setCreating] = useState(false);
  const [taskError, setTaskError] = useState(null);
  const [modal, setModal] = useState(null); // 'override' | 'dismiss' | null
  const [overrideId, setOverrideId] = useState(null);

  const createTask = async () => {
    setCreating(true);
    setTaskError(null);
    try {
      const res = await api.createReviewTask(finding.decisionId);
      if (res && res.key) setTask(res);
      else setTaskError('Another request is creating it. Try again in a few seconds.');
    } catch (err) {
      setTaskError(err.message);
    } finally {
      setCreating(false);
    }
  };

  return (
    <Stack space="space.200">
      <EvidencePair decision={decision} finding={finding} conflict />
      <Stack space="space.050">
        <DecisionFacts decision={decision} id={finding.decisionId} />
        <Text size="small" color="color.text.subtle">
          Passed all six checks
          {finding.confidence != null ? `, with ${percent(finding.confidence)} model confidence` : ''}.
        </Text>
      </Stack>

      {task ? (
        <SectionMessage appearance="success" title={`Review task: ${task.key}`}>
          <Text>
            {task.linked === false ? 'Jira could not link it to this issue. ' : 'It is linked to this issue. '}
            <Link href={`/browse/${task.key}`}>Open {task.key}</Link>
          </Text>
        </SectionMessage>
      ) : null}
      {overrideId ? (
        <SectionMessage appearance="information" title="Override proposed">
          <Text>
            {overrideId} replaces {finding.decisionId} once someone confirms it on the Overruled page.
            Until then, this conflict stays shown.
          </Text>
        </SectionMessage>
      ) : null}
      {taskError ? (
        <SectionMessage appearance="error" title="The review task was not created">
          <Text>{taskError}</Text>
        </SectionMessage>
      ) : null}

      <Inline space="space.100" shouldWrap>
        {task ? null : (
          <LoadingButton appearance={isFirst ? 'primary' : 'default'} isLoading={creating} onClick={createTask}>
            Create review task
          </LoadingButton>
        )}
        {overrideId ? null : (
          <Button appearance="subtle" onClick={() => setModal('override')}>
            Record intentional override
          </Button>
        )}
        <Button appearance="subtle" onClick={() => setModal('dismiss')}>
          Dismiss
        </Button>
      </Inline>

      <ModalTransition>
        {modal === 'override' ? (
          <OverrideModal
            decisionId={finding.decisionId}
            onClose={() => setModal(null)}
            onDone={(id) => {
              setModal(null);
              setOverrideId(id);
              onChanged();
            }}
          />
        ) : null}
        {modal === 'dismiss' ? (
          <DismissModal
            decisionId={finding.decisionId}
            onClose={() => setModal(null)}
            onDone={() => {
              setModal(null);
              onChanged();
            }}
          />
        ) : null}
      </ModalTransition>
    </Stack>
  );
}

/** Every conflict on this issue was dismissed. Say so plainly; the record is kept. */
function Dismissed({ result, decisions }) {
  const ids = result.findings.filter((f) => f.state === 'conflict').map((f) => f.decisionId);
  return (
    <Stack space="space.100">
      <Inline>
        <Lozenge>Dismissed</Lozenge>
      </Inline>
      <Heading size="medium" as="h3">
        The conflict was dismissed
      </Heading>
      <Text>
        {ids.join(', ')} still applies to other issues. The dismissal and its note are kept. If this
        issue changes, it is checked again.
      </Text>
    </Stack>
  );
}

/**
 * Related, not proven. The hero state: the reason it was not flagged comes first, in plain words,
 * then the quotes, then the full list of checks so the reader can see which one said no.
 */
function Related({ result, decisions }) {
  const related = result.findings.filter((f) => f.state === 'related');
  const [top, ...rest] = related;
  if (!top) return <NothingFound result={result} />;
  const decision = decisions[top.decisionId];
  const status = decision && decision.effectiveStatus;
  const hidden = decision && decision.visible === false;

  return (
    <Stack space="space.400">
      <Stack space="space.100">
        <Inline>
          <Lozenge appearance="inprogress">Related, not proven</Lozenge>
        </Inline>
        <Heading size="medium" as="h3">
          {stopHeadline(top, status)}
        </Heading>
        <Text>{top.reason || result.reason}</Text>
        <Text color="color.text.subtle">A result like this never posts a comment or adds a label.</Text>
      </Stack>

      <Stack space="space.200">
        {top.itemQuote || hidden || !decision ? (
          <EvidencePair decision={decision} finding={top} />
        ) : (
          // No issue quote to set beside it (a superseded decision is never sent to the model).
          <DecisionOnly decision={decision} />
        )}
        <DecisionFacts decision={decision} id={top.decisionId} />
      </Stack>

      <Stack space="space.100">
        <Heading size="xsmall" as="h4">
          The six checks a conflict must pass
        </Heading>
        <GateList finding={top} />
      </Stack>

      {rest.length > 0 ? <AlsoRelated findings={rest} decisions={decisions} /> : null}
    </Stack>
  );
}

/** The decision alone, when there is no issue quote to set beside it. */
function DecisionOnly({ decision }) {
  const evidence = pickEvidence(decision, null);
  if (evidence && evidence.quote) {
    return (
      <Quote label="The decision says" text={evidence.quote} footer={<SourceLink evidence={evidence} />} />
    );
  }
  return (
    <Quote
      label="The decision"
      text={decision && decision.statement}
      paraphrase
      missing="This decision has no recorded text you can see."
    />
  );
}

/** A compact list of further related decisions, each with its plain reason. */
function AlsoRelated({ findings, decisions }) {
  return (
    <Stack space="space.150">
      <Heading size="xsmall" as="h4">
        Also related, not proven
      </Heading>
      {findings.map((f) => {
        const d = decisions[f.decisionId];
        return (
          <Stack key={f.decisionId} space="space.050">
            <Text weight="semibold">{stopHeadline(f, d && d.effectiveStatus)}</Text>
            {d && d.visible !== false && d.statement ? <Text>{d.statement}</Text> : null}
            <Text size="small" color="color.text.subtle">
              {f.decisionId}
              {f.reason ? ` · ${f.reason}` : ''}
            </Text>
          </Stack>
        );
      })}
    </Stack>
  );
}

/** Nothing found. Make clear this is not approval, and say what to do if a decision should apply. */
function NothingFound({ result }) {
  return (
    <Stack space="space.200">
      <Stack space="space.100">
        <Inline>
          <Lozenge>Nothing found</Lozenge>
        </Inline>
        <Heading size="medium" as="h3">
          No recorded decision applies to this issue
        </Heading>
        <Text>
          This is not approval. It means Overruled found no proof either way among the decisions your
          team has confirmed.
        </Text>
        {result && result.reason ? (
          <Text color="color.text.subtle">{result.reason}</Text>
        ) : null}
        <Text>If a decision should apply here, record it from the comment where it was made.</Text>
      </Stack>
      <CommentCapture />
    </Stack>
  );
}

/** When it was checked, and a quiet way to check again. Shows progress while a re-check runs. */
function Footer({ result, checking, onCheck, busy }) {
  return (
    <Box xcss={footerStyle}>
      <Inline spread="space-between" alignBlock="center" shouldWrap>
        {checking ? (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" label="Checking again" />
            <Text size="small" color="color.text.subtle">
              Checking again…
            </Text>
          </Inline>
        ) : (
          <Text size="small" color="color.text.subtle">
            Checked {timeAgo(result.checkedAt)}
            {result.model ? ` · ${result.model}` : ''}
          </Text>
        )}
        {checking ? null : (
          <LoadingButton appearance="subtle" spacing="compact" isLoading={busy} onClick={onCheck}>
            Check again
          </LoadingButton>
        )}
      </Inline>
    </Box>
  );
}

// ---------------------------------------------------------------------------------------------
// Modals
// ---------------------------------------------------------------------------------------------

/**
 * Record an intentional override. It creates a *proposed* decision that replaces the old one only
 * once a person confirms it, so the copy says "awaits confirmation" rather than implying it is done.
 */
function OverrideModal({ decisionId, onClose, onDone }) {
  // The text boxes keep their own text. Passing `value` back makes a round trip per keystroke and
  // loses letters when someone types quickly.
  const [statement, setStatement] = useState('');
  const [why, setWhy] = useState('');
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    setTried(true);
    if (!statement.trim() || !why.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const res = await api.recordOverride(decisionId, statement.trim(), why.trim());
      onDone((res && res.decisionId) || 'The new decision');
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} label="Record an intentional override">
      <ModalHeader>
        <ModalTitle>Record an intentional override</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Text>
            This proposes a new decision that replaces {decisionId}. It awaits confirmation on the
            Overruled page, and until then the conflict stays shown.
          </Text>
          <Stack space="space.050">
            <Label labelFor="override-statement">
              New decision
              <RequiredAsterisk />
            </Label>
            <TextArea
              id="override-statement"
              defaultValue=""
              isInvalid={tried && !statement.trim()}
              minimumRows={2}
              onChange={(e) => setStatement(e.target.value)}
            />
            {tried && !statement.trim() ? (
              <ErrorMessage>Write the decision that now applies.</ErrorMessage>
            ) : (
              <HelperMessage>One sentence, for example: “Billing may read order totals from the reporting replica.”</HelperMessage>
            )}
          </Stack>
          <Stack space="space.050">
            <Label labelFor="override-why">
              Why
              <RequiredAsterisk />
            </Label>
            <TextArea
              id="override-why"
              defaultValue=""
              isInvalid={tried && !why.trim()}
              minimumRows={3}
              onChange={(e) => setWhy(e.target.value)}
            />
            {tried && !why.trim() ? <ErrorMessage>Say why the old decision no longer fits.</ErrorMessage> : null}
          </Stack>
          {error ? (
            <SectionMessage appearance="error" title="The override was not recorded">
              <Text>{error}</Text>
            </SectionMessage>
          ) : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>
          Cancel
        </Button>
        <LoadingButton appearance="primary" isLoading={saving} onClick={submit}>
          Propose override
        </LoadingButton>
      </ModalFooter>
    </Modal>
  );
}

/** Dismiss a flag on this issue, with an optional note for whoever looks later. */
function DismissModal({ decisionId, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.dismiss(decisionId, note.trim());
      onDone();
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal onClose={onClose} label="Dismiss this conflict">
      <ModalHeader>
        <ModalTitle>Dismiss this conflict?</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Text>
            The flag is hidden on this issue. {decisionId} stays active and other issues are still
            checked against it.
          </Text>
          <Stack space="space.050">
            <Label labelFor="dismiss-note">Note (optional)</Label>
            <TextArea id="dismiss-note" defaultValue="" minimumRows={2} onChange={(e) => setNote(e.target.value)} />
            <HelperMessage>Tell the next reader why this is not a real conflict.</HelperMessage>
          </Stack>
          {error ? (
            <SectionMessage appearance="error" title="The conflict was not dismissed">
              <Text>{error}</Text>
            </SectionMessage>
          ) : null}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>
          Cancel
        </Button>
        <LoadingButton appearance="primary" isLoading={saving} onClick={submit}>
          Dismiss conflict
        </LoadingButton>
      </ModalFooter>
    </Modal>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
