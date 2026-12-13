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
 * What happened at one check. We only say "passed" when the engine recorded a pass: a finding can
 * stop at a later check with an earlier one unmet (the model gives no quotes when it sees no
 * conflict), and that earlier check must not be shown with a tick.
 */
function gateState(finding, key, index, stopIndex) {
  if (index === stopIndex) return 'stopped';
  const result = (finding.gates || {})[key];
  const passed = result === true || result === 'pass';
  // Shared systems are compared before the model is asked, so that result always stands.
  if (stopIndex !== -1 && index > stopIndex && key !== 'sharedTag') return 'skipped';
  return passed ? 'passed' : 'skipped';
}

/**
 * The six checks, each marked passed, stopped here, or not needed. This is how the panel shows
 * *why* something was not flagged: the reader can see exactly which check said no.
 *
 * Each row's state is carried three ways: the icon shape (tick, cross, dash), the icon's spoken
 * label for screen readers, and bold text plus "nothing was flagged" on the row that stopped it.
 */
export function GateList({ finding }) {
  const stopIndex = finding.stoppedBy ? GATES.findIndex((g) => g.key === finding.stoppedBy) : -1;
  return (
    <Stack space="space.075">
      {GATES.map((gate, i) => {
        const state = gateState(finding, gate.key, i, stopIndex);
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
              <Icon glyph="cross-circle" label="Stopped here" color="color.icon" size="small" />
            ) : (
              <Icon glyph="minus" label="Not needed" color="color.icon.subtle" size="small" />
            )}
            <Text
              size="small"
              weight={state === 'stopped' ? 'bold' : 'regular'}
              color={state === 'skipped' ? 'color.text.subtle' : 'color.text'}
            >
              {gate.label}
              {extra}
              {state === 'stopped' ? ' (no, so nothing was flagged)' : ''}
              {state === 'skipped' ? ' (not needed)' : ''}
            </Text>
          </Inline>
        );
      })}
    </Stack>
  );
}
