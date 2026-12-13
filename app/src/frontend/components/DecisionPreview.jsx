// One proposed decision, as shown right after it was found in a comment or page: the quote it
// rests on first, then the short statement.
import React from 'react';
import { Stack, Text } from '@forge/react';
import { pickEvidence } from './copy';
import { Quote } from './Evidence';

export function DecisionPreview({ decision, sourceLabel }) {
  if (decision.visible === false) {
    return <Text color="color.text.subtle">{decision.id} comes from a source you cannot open.</Text>;
  }
  const evidence = pickEvidence(decision, null);
  return (
    <Stack space="space.100">
      <Quote label={sourceLabel} text={evidence && evidence.quote} />
      {evidence && evidence.quote === decision.statement ? null : <Text weight="semibold">{decision.statement}</Text>}
      <Text size="small" color="color.text.subtle">
        {decision.id}
      </Text>
    </Stack>
  );
}
