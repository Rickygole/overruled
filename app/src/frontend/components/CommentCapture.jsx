// "Record a decision from a comment": a collapsible list of comments on this issue that read like
// decisions ("we decided", "we will not", "agreed"...). Choosing one queues extraction; the result
// is a *proposed* decision that a person must confirm on the Overruled page before it is used.
import React, { useEffect, useRef, useState } from 'react';
import { Box, Button, Inline, LoadingButton, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';
import { getRecordStatus, listDecisionComments, recordFromComment, waitForCapture } from './api';
import { formatDate } from './copy';
import { DecisionPreview } from './DecisionPreview';

const commentStyle = xcss({
  borderLeftWidth: 'border.width.selected',
  borderLeftStyle: 'solid',
  borderLeftColor: 'color.border',
  paddingInlineStart: 'space.150',
});

export function CommentCapture() {
  const [open, setOpen] = useState(false);
  // null = not loaded yet. Loading starts the first time the section is opened.
  const [comments, setComments] = useState(null);
  const [error, setError] = useState(null);
  // commentId -> the capture: { state: 'queued'|'done'|'error'|'timeout', accepted, error }
  const [sent, setSent] = useState({});

  const load = async () => {
    setError(null);
    setComments(null);
    try {
      const res = await listDecisionComments();
      setComments((res && res.comments) || []);
    } catch (err) {
      setError(err.message);
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && comments === null) load();
  };

  // Stop waiting for results once the panel is closed.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
    };
  }, []);

  const propose = async (commentId) => {
    const update = (capture) => setSent((s) => ({ ...s, [commentId]: capture }));
    update({ state: 'queued' });
    try {
      await recordFromComment(commentId);
      update(await waitForCapture(() => getRecordStatus(commentId), () => closed.current));
    } catch (err) {
      update({ state: 'error', error: { message: err.message } });
    }
  };

  return (
    <Stack space="space.150">
      <Inline>
        <Button
          appearance="subtle"
          spacing="compact"
          iconAfter={open ? 'chevron-up' : 'chevron-down'}
          onClick={toggle}
        >
          Record a decision from a comment
        </Button>
      </Inline>

      {open && error ? (
        <SectionMessage appearance="error" title="Could not read the comments on this issue">
          <Text>{error}</Text>
          <Button onClick={load}>Try again</Button>
        </SectionMessage>
      ) : null}

      {open && !error && comments === null ? (
        <Inline space="space.100" alignBlock="center">
          <Spinner size="small" label="Loading comments" />
          <Text color="color.text.subtle">Looking for comments that record a decision…</Text>
        </Inline>
      ) : null}

      {open && comments && comments.length === 0 ? (
        <Text color="color.text.subtle">
          No comment on this issue reads like a decision. Overruled looks for phrases such as “we
          decided”, “we will not” or “agreed”. Add a comment that states the decision, then open this
          again.
        </Text>
      ) : null}

      {open && comments && comments.length > 0 ? (
        <Stack space="space.200">
          <Text color="color.text.subtle">
            Choose a comment. Overruled proposes the decision it states, quoted word for word. It is
            not used until someone confirms it on the Overruled page.
          </Text>
          {comments.map((c) => {
            const capture = sent[c.id];
            return (
              <Stack key={c.id} space="space.075">
                <Box xcss={commentStyle}>
                  <Text>“{c.excerpt}”</Text>
                </Box>
                <Inline space="space.150" alignBlock="center" shouldWrap>
                  <Text size="small" color="color.text.subtle">
                    {[c.author, formatDate(c.created)].filter(Boolean).join(' · ')}
                  </Text>
                  {capture && capture.state === 'done' ? null : (
                    <LoadingButton
                      spacing="compact"
                      isLoading={Boolean(capture) && capture.state === 'queued'}
                      onClick={() => propose(c.id)}
                    >
                      Propose as decision
                    </LoadingButton>
                  )}
                </Inline>
                <CaptureResult capture={capture} />
              </Stack>
            );
          })}
        </Stack>
      ) : null}
    </Stack>
  );
}

/** What came of proposing one comment. */
function CaptureResult({ capture }) {
  if (!capture || capture.state === 'queued') return null;
  if (capture.state === 'timeout') {
    return <Text>Still queued. It will appear on the Overruled page when it is done.</Text>;
  }
  if (capture.state !== 'done') {
    return (
      <SectionMessage appearance="error" title="Nothing was proposed">
        <Text>{(capture.error && capture.error.message) || capture.reason}</Text>
      </SectionMessage>
    );
  }
  if (capture.accepted.length === 0) {
    return (
      <Text>
        Nothing was proposed. Overruled found no decision here that it could quote word for word.
        Reword the comment so it states the decision in one sentence.
      </Text>
    );
  }
  return (
    <SectionMessage appearance="success" title="Proposed. Next, confirm it in Apps, Overruled">
      <Stack space="space.200">
        {capture.accepted.map((d) => (
          <DecisionPreview key={d.id} decision={d} sourceLabel="The comment says" />
        ))}
      </Stack>
    </SectionMessage>
  );
}
