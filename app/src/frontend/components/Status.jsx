// Small status displays: the decision status lozenge and the list of checks a finding went through.
import React from 'react';
import { Icon, Inline, Lozenge, Stack, Text } from '@forge/react';
import { GATES, STATUS, percent } from './copy';

/** A decision's effective status as a lozenge, for example "Active" or "Past review". */
export function StatusLozenge({ status }) {
  const s = STATUS[status] || { label: status || 'Unknown', appearance: 'default' };
  return <Lozenge appearance={s.appearance}>{s.label}</Lozenge>;
}

/**
 * The six checks, each marked passed, stopped here, or not checked. This is how the panel shows
 * *why* something was not flagged: the reader can see exactly which check said no.
 *
 * Each row's state is carried three ways: the icon shape (tick, cross, dash), the icon's spoken
 * label for screen readers, and bold text plus "stopped here" on the row that stopped it.
 */
export function GateList({ finding }) {
  const stopIndex = finding.stoppedBy ? GATES.findIndex((g) => g.key === finding.stoppedBy) : -1;
  return (
    <Stack space="space.075">
      {GATES.map((gate, i) => {
        // Before the stopping check: passed. At it: stopped. After it: never ran.
        let state = 'passed';
        if (stopIndex !== -1 && i === stopIndex) state = 'stopped';
        if (stopIndex !== -1 && i > stopIndex) state = 'skipped';
        // A conflict that never needed the second pass (should not happen, but be honest if it does).
        if (gate.key === 'secondPass' && finding.gates && finding.gates.secondPass === 'skipped' && state === 'passed') {
          state = 'skipped';
        }
        // Show the model's confidence next to the confidence check, but only if that check ran.
        const extra =
          gate.key === 'confidence' && finding.confidence != null && state !== 'skipped'
            ? ` (${percent(finding.confidence)})`
            : '';
        return (
          <Inline key={gate.key} space="space.100" alignBlock="center">
            {state === 'passed' ? (
              <Icon glyph="status-success" label="Passed" color="color.icon.success" size="small" />
            ) : state === 'stopped' ? (
              <Icon glyph="status-error" label="Stopped here" color="color.icon.danger" size="small" />
            ) : (
              <Icon glyph="minus" label="Not checked" color="color.icon.subtle" size="small" />
            )}
            <Text
              size="small"
              weight={state === 'stopped' ? 'bold' : 'regular'}
              color={state === 'skipped' ? 'color.text.subtle' : 'color.text'}
            >
              {gate.label}
              {extra}
              {state === 'stopped' ? ' — not met, stopped here' : ''}
              {state === 'skipped' ? ' — not checked' : ''}
            </Text>
          </Inline>
        );
      })}
    </Stack>
  );
}
