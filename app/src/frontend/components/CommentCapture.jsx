// "Record a decision from a comment": a collapsible list of comments on this issue that read like
// decisions ("we decided", "we will not", "agreed"...). Choosing one queues extraction; the result
// is a *proposed* decision that a person must confirm on the Overruled page before it is used.
import React, { useEffect, useState } from 'react';
import { Box, Button, Inline, SectionMessage, Spinner, Stack, Text, xcss } from '@forge/react';
import { listDecisionComments, recordFromComment } from './api';
import { formatDate } from './copy';

const commentStyle = xcss({
  borderLeftWidth: 'border.width.selected',
  borderLeftStyle: 'solid',
  borderLeftColor: 'color.border',
  paddingInlineStart: 'space.150',
});

export function CommentCapture({ defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  // null = not loaded yet. Loading starts the first time the section is opened.
  const [comments, setComments] = useState(null);
  const [error, setError] = useState(null);
  // commentId -> 'sending' | 'queued' | error message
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

  // When the section starts open, load the comments once on first render.
  useEffect(() => {
    if (defaultOpen) load();
  }, []);

  const propose = async (commentId) => {
    setSent((s) => ({ ...s, [commentId]: 'sending' }));
    try {
      await recordFromComment(commentId);
      setSent((s) => ({ ...s, [commentId]: 'queued' }));
    } catch (err) {
      setSent((s) => ({ ...s, [commentId]: err.message }));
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
            const state = sent[c.id];
            return (
              <Stack key={c.id} space="space.075">
                <Box xcss={commentStyle}>
                  <Text>“{c.excerpt}”</Text>
                </Box>
                <Inline space="space.150" alignBlock="center" shouldWrap>
                  <Text size="small" color="color.text.subtle">
                    {[c.author, formatDate(c.created)].filter(Boolean).join(' · ')}
                  </Text>
                  {state === 'queued' ? (
                    <Text size="small" weight="semibold">
                      Proposed. Confirm it on the Overruled page.
                    </Text>
                  ) : (
                    <Button
                      spacing="compact"
                      isDisabled={state === 'sending'}
                      onClick={() => propose(c.id)}
                    >
                      {state === 'sending' ? 'Proposing…' : 'Propose as decision'}
                    </Button>
                  )}
                </Inline>
                {state && state !== 'sending' && state !== 'queued' ? (
                  <Text size="small" color="color.text.danger">
                    Could not propose: {state}
                  </Text>
                ) : null}
              </Stack>
            );
          })}
        </Stack>
      ) : null}
    </Stack>
  );
}
