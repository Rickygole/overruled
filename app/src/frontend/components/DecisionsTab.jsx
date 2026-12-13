// The Decisions tab of the global page.
//
// Top to bottom: a row of counts, then proposed decisions waiting for a person to confirm or reject
// them (quote first, so the reviewer reads the source before the summary), then one table of every
// other decision. Proposed decisions are kept out of the table so each has exactly one place to act.
import React, { useEffect, useState } from 'react';
import {
  Box,
  Button,
  DynamicTable,
  Heading,
  Inline,
  Link,
  LoadingButton,
  SectionMessage,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { getDecisions, setStatus } from './api';
import { formatDate, pickEvidence, sourceName, today } from './copy';
import { Quote, SourceLink } from './Evidence';
import { StatusLozenge } from './Status';
import { DemoLoader } from './DemoLoader';
import { useIsAdmin } from './useIsAdmin';

const measure = xcss({ maxWidth: '640px' });

const cardStyle = xcss({
  borderWidth: 'border.width',
  borderStyle: 'solid',
  borderColor: 'color.border',
  borderRadius: 'radius.medium',
  padding: 'space.200',
  maxWidth: '760px',
});

export function DecisionsTab() {
  const [data, setData] = useState(null); // { rows, counts }
  const [error, setError] = useState(null);
  const isAdmin = useIsAdmin();

  const load = async () => {
    setError(null);
    try {
      const res = await getDecisions();
      setData({ rows: (res && res.rows) || [], counts: (res && res.counts) || {} });
    } catch (err) {
      setError(err.message);
    }
  };

  useEffect(() => {
    load();
  }, []);

  if (error && !data) {
    return (
      <SectionMessage appearance="error" title="The decisions could not be loaded">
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

  if (data && data.rows.length === 0) return <NoDecisions onLoaded={load} />;

  const rows = data ? data.rows : [];
  const proposed = rows.filter((d) => (d.effectiveStatus || d.status) === 'proposed');
  const others = rows.filter((d) => (d.effectiveStatus || d.status) !== 'proposed');
  const byId = Object.fromEntries(rows.map((d) => [d.id, d]));

  return (
    <Stack space="space.500">
      {error ? (
        <SectionMessage appearance="error" title="The list could not be refreshed">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}
      <Counts counts={data ? data.counts : null} />

      {proposed.length > 0 ? (
        <Stack space="space.200">
          <Stack space="space.050">
            <Heading size="medium" as="h2">
              Waiting for confirmation ({proposed.length})
            </Heading>
            <Box xcss={measure}>
              <Text color="color.text.subtle">
                Proposed decisions are not used in checks until someone confirms them. Read the
                source quote, then confirm or reject.
                {isAdmin === false ? ' Only a Jira administrator can do this.' : ''}
              </Text>
            </Box>
          </Stack>
          {proposed.map((d) => (
            <Proposal key={d.id} decision={d} canAct={isAdmin !== false && d.visible !== false} replaces={d.supersedes ? byId[d.supersedes] : null} onChanged={load} />
          ))}
        </Stack>
      ) : null}

      <Stack space="space.150">
        <Heading size="medium" as="h2">
          All decisions
        </Heading>
        <DynamicTable
          label="All decisions"
          head={HEAD}
          rows={others.map(toRow)}
          isLoading={!data}
          rowsPerPage={20}
          defaultSortKey="status"
          defaultSortOrder="ASC"
          emptyView={<Text>No confirmed decisions yet. Confirm a proposed one above and it appears here.</Text>}
        />
      </Stack>
    </Stack>
  );
}

/** The counts row. Shows dashes while loading so the layout does not jump when numbers arrive. */
function Counts({ counts }) {
  const items = [
    ['active', 'Active'],
    ['proposed', 'Waiting for confirmation'],
    ['stale', 'Past review date'],
    ['superseded', 'Superseded'],
    ['openConflicts', 'Open conflicts'],
  ];
  return (
    <Inline space="space.600" shouldWrap>
      {items.map(([key, label]) => (
        <Stack key={key} space="space.025">
          <Heading size="large" as="div">
            {counts ? String(counts[key] || 0) : '–'}
          </Heading>
          <Text size="small" color="color.text.subtle">
            {label}
          </Text>
        </Stack>
      ))}
    </Inline>
  );
}

/** One proposed decision: the source quote first, then the summary, then Confirm or Reject. */
function Proposal({ decision, replaces, canAct, onChanged }) {
  const [busy, setBusy] = useState(null); // 'confirm' | 'reject' | null
  const [error, setError] = useState(null);
  const evidence = pickEvidence(decision, null);
  const hidden = decision.visible === false;
  // Most decisions are recorded in the source's own words, so do not print the sentence twice.
  const repeatsQuote = Boolean(evidence) && evidence.quote === decision.statement;

  const act = async (action) => {
    setBusy(action);
    setError(null);
    try {
      await setStatus(decision.id, action);
      await onChanged();
      setBusy(null);
    } catch (err) {
      setError(err.message);
      setBusy(null);
    }
  };

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Quote
          label="The source says"
          text={hidden ? null : evidence && evidence.quote}
          missing={hidden ? 'Hidden. This comes from a source you cannot open.' : 'No source quote was recorded.'}
          footer={hidden ? null : <SourceLink evidence={evidence} />}
        />
        {hidden ? null : (
          <Stack space="space.050">
            {repeatsQuote ? null : (
              <>
                <Text size="small" weight="semibold" color="color.text.subtle">
                  Proposed decision
                </Text>
                <Text weight="semibold">{decision.statement}</Text>
              </>
            )}
            {decision.rationale ? <Text>{decision.rationale}</Text> : null}
          </Stack>
        )}
        <Text size="small" color="color.text.subtle">
          {[
            decision.id,
            hidden ? null : decision.approver && decision.approver !== 'unknown' ? `Approved by ${decision.approver}` : 'Approver not recorded',
            decision.decidedOn ? `Decided ${formatDate(decision.decidedOn)}` : null,
            foundBy(decision),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {replaces ? (
          <SectionMessage appearance="warning" title={`Confirming replaces ${replaces.id}`}>
            {replaces.visible === false || !replaces.statement ? null : <Text>{replaces.statement}</Text>}
            <Text>It will be marked superseded, and issues will no longer be flagged against it.</Text>
          </SectionMessage>
        ) : null}
        {error ? (
          <SectionMessage appearance="error" title="Nothing was changed">
            <Text>{error}</Text>
          </SectionMessage>
        ) : null}
        <Inline space="space.100">
          <LoadingButton isLoading={busy === 'confirm'} isDisabled={!canAct || busy === 'reject'} onClick={() => act('confirm')}>
            Confirm
          </LoadingButton>
          <LoadingButton
            appearance="subtle"
            isLoading={busy === 'reject'}
            isDisabled={!canAct || busy === 'confirm'}
            onClick={() => act('reject')}
          >
            Reject
          </LoadingButton>
        </Inline>
      </Stack>
    </Box>
  );
}

/** Plain words for who proposed a decision. */
function foundBy(d) {
  const by = d.extractedBy && d.extractedBy.by;
  if (by === 'override') return 'Recorded as an override';
  if (by === 'demo-bundle') return 'Demo data';
  if (by === 'llm') return 'Found by the model';
  return null;
}

/** NoDecisions: the first thing a new site sees. Says what decisions are and how to get some. */
function NoDecisions({ onLoaded }) {
  return (
    <Stack space="space.400">
      <Box xcss={measure}>
        <Stack space="space.150">
          <Heading size="large" as="h2">
            No decisions recorded yet
          </Heading>
          <Text>
            A decision is a sentence your team agreed on, such as “No service reads another service's
            database”, with the comment or page it came from. Overruled checks new Jira work against
            the decisions you confirm here.
          </Text>
          <Text>To see it work in about a minute, load the demo set.</Text>
        </Stack>
      </Box>
      <Box xcss={measure}>
        <DemoLoader id="home-demo-project" onLoaded={onLoaded} />
      </Box>
      <Box xcss={measure}>
        <Stack space="space.100">
          <Heading size="xsmall" as="h3">
            To record a real decision
          </Heading>
          <Text>
            In Jira, open the issue where it was decided, find the Overruled panel and choose “Record
            a decision from a comment”. In Confluence, open the page and choose “Record decision from
            this page” from the ••• menu. Either way it arrives here as a proposal for you to confirm.
          </Text>
        </Stack>
      </Box>
    </Stack>
  );
}

// ---------- table ----------

const HEAD = {
  cells: [
    { key: 'status', content: 'Status', isSortable: true, width: 12 },
    { key: 'statement', content: 'Decision', isSortable: true, width: 44 },
    { key: 'approver', content: 'Approved by', isSortable: true, width: 16 },
    { key: 'review', content: 'Review by', isSortable: true, width: 14 },
    { key: 'source', content: 'Source', width: 14 },
  ],
};

// Sort order for the status column: what needs attention first.
const STATUS_ORDER = { stale: 0, active: 1, superseded: 2, rejected: 3 };

/** One decision as a table row. Each cell's `key` is what the column sorts by. */
function toRow(d) {
  const status = d.effectiveStatus || d.status;
  const hidden = d.visible === false;
  const evidence = pickEvidence(d, null);
  const pastReview = d.reviewOn && d.reviewOn < today();
  return {
    key: d.id,
    cells: [
      { key: STATUS_ORDER[status] != null ? STATUS_ORDER[status] : 9, content: <StatusLozenge status={status} /> },
      {
        key: hidden ? '~' : d.statement,
        content: (
          <Stack space="space.025">
            {hidden ? (
              <Text color="color.text.subtle" as="em">
                Hidden. From a source you cannot open.
              </Text>
            ) : (
              <Text>{d.statement}</Text>
            )}
            <Text size="small" color="color.text.subtle">
              {d.id}
              {d.supersededBy ? ` · Replaced by ${d.supersededBy}` : ''}
              {d.supersedes && !d.supersededBy ? ` · Replaces ${d.supersedes}` : ''}
            </Text>
          </Stack>
        ),
      },
      {
        key: hidden ? '~' : d.approver || '',
        content: <Text>{hidden ? 'Hidden' : !d.approver || d.approver === 'unknown' ? 'Not recorded' : d.approver}</Text>,
      },
      {
        key: d.reviewOn || '',
        content: (
          <Text color={pastReview && status !== 'superseded' ? 'color.text.warning' : 'color.text'}>
            {formatDate(d.reviewOn)}
            {pastReview && status !== 'superseded' ? ' (passed)' : ''}
          </Text>
        ),
      },
      {
        key: 'source',
        content:
          evidence && evidence.url && !hidden ? (
            <Link href={evidence.url} openNewTab>
              {sourceName(evidence)}
            </Link>
          ) : (
            <Text color="color.text.subtle">None</Text>
          ),
      },
    ],
  };
}

