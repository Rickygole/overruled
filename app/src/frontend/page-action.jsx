// "Record decision from this page", in the ••• menu of a Confluence page.
//
// Confluence already wraps this in a dialog with its own close button, so we render only the
// contents. (Rendering our own Modal here would stack a second dialog on the first.)
//
// The backend reads the page id from the Forge context. It refuses pages with view restrictions and
// drafts, and says why; that reason is shown as it is.
import React, { useEffect, useRef, useState } from 'react';
import ForgeReconciler, { Box, Heading, Inline, LoadingButton, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';
import { getPageCapture, normalizeCapture, recordFromPage, waitForCapture } from './components/api';
import { plural } from './components/copy';
import { DecisionPreview } from './components/DecisionPreview';

const bodyStyle = xcss({ padding: 'space.300', maxWidth: '640px' });

const App = () => {
  // { state: 'idle'|'queued'|'done'|'skipped'|'error'|'timeout', accepted, rejected, reason, error }
  const [capture, setCapture] = useState({ state: 'idle' });
  const [truncated, setTruncated] = useState(false);

  // Stop asking for progress once the dialog is closed.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const start = async () => {
    setCapture({ state: 'queued' });
    try {
      const res = await recordFromPage();
      setTruncated(Boolean(res.truncated));
      if (res.reason) setCapture(normalizeCapture({ state: 'skipped', reason: res.reason }));
      else setCapture(await waitForCapture(getPageCapture, () => closed.current));
    } catch (err) {
      setCapture(normalizeCapture({ state: 'error', error: { message: err.message } }));
    }
  };

  return (
    <Box xcss={bodyStyle}>
      {capture.state === 'idle' ? <Start onStart={start} /> : null}
      {capture.state === 'queued' ? <Reading /> : null}
      {capture.state === 'done' ? <Found capture={capture} truncated={truncated} /> : null}
      {capture.state === 'skipped' ? (
        <SectionMessage appearance="warning" title="This page was not read">
          <Text>{capture.reason} Nothing was sent to the model.</Text>
        </SectionMessage>
      ) : null}
      {capture.state === 'timeout' ? (
        <SectionMessage appearance="information" title="Still waiting">
          <Text>
            The page is queued behind other work. You can close this. Anything found will be waiting in
            Jira, under Apps, Overruled.
          </Text>
        </SectionMessage>
      ) : null}
      {capture.state === 'error' ? (
        <Stack space="space.200">
          <SectionMessage appearance="error" title="No decision was recorded">
            <Text>{capture.error && capture.error.message} Nothing was guessed.</Text>
          </SectionMessage>
          <Inline>
            <LoadingButton appearance="primary" onClick={start}>
              Try again
            </LoadingButton>
          </Inline>
        </Stack>
      ) : null}
    </Box>
  );
};

/** Say what will happen, including what leaves Atlassian, before anything does. */
function Start({ onStart }) {
  return (
    <Stack space="space.200">
      <Heading size="medium" as="h2">
        Find the decisions on this page
      </Heading>
      <Text>
        Overruled reads the page and proposes each decision it can quote word for word. Nothing is used
        in checks until someone confirms it in Jira.
      </Text>
      <Text color="color.text.subtle">The page text is sent to Groq, the model provider, to be read.</Text>
      <Inline>
        <LoadingButton appearance="primary" onClick={onStart}>
          Find decisions
        </LoadingButton>
      </Inline>
    </Stack>
  );
}

function Reading() {
  return (
    <Inline space="space.100" alignBlock="center">
      <Spinner size="medium" label="Reading the page" />
      <Text>Reading the page. This usually takes under 30 seconds.</Text>
    </Inline>
  );
}

/** The result: each proposal with its quote first, or a plain "nothing found" and what to do. */
function Found({ capture, truncated }) {
  const { accepted, rejected } = capture;
  return (
    <Stack space="space.300">
      <Stack space="space.100">
        <Heading size="medium" as="h2">
          {accepted.length > 0 ? `${plural(accepted.length, 'decision')} proposed` : 'No decision found on this page'}
        </Heading>
        <Text>
          {accepted.length > 0
            ? 'Next, confirm or reject in Jira, under Apps, Overruled.'
            : 'Overruled looks for a sentence that says what was decided, such as “We will not share databases between services”. Add one to the page, publish it, then try again.'}
        </Text>
      </Stack>
      {accepted.map((d) => (
        <DecisionPreview key={d.id} decision={d} sourceLabel="The page says" />
      ))}
      {rejected.length > 0 ? (
        <Text color="color.text.subtle">
          {plural(rejected.length, 'possible decision')} left out: {rejected.map((r) => r.reason).join(' ')}
        </Text>
      ) : null}
      {truncated ? <Text color="color.text.subtle">This page is long, so only the first part was read.</Text> : null}
    </Stack>
  );
}

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
