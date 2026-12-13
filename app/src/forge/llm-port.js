// The engine's model client, wired to Forge egress, the encrypted API key and the daily budget.
import { fetch } from '@forge/api';
import { createGroqClient, LlmError } from '../engine/index.js';
import { incrQuota } from './store.js';

export const isLlmConfigured = () => Boolean(process.env.GROQ_API_KEY);

export function getLlm() {
  if (!isLlmConfigured()) {
    return {
      completeJson: async () => {
        throw new LlmError('not_configured', 'No model API key is configured for this app.');
      },
    };
  }
  const client = createGroqClient({ apiKey: process.env.GROQ_API_KEY, fetchImpl: fetch });
  return {
    async completeJson(request) {
      const { remaining, budget } = await incrQuota(1);
      if (remaining < 0) {
        throw new LlmError('quota', `The daily budget of ${budget} model calls for this site is used up. It resets at 00:00 UTC.`);
      }
      return client.completeJson(request);
    },
  };
}
