// A fake Groq endpoint and a tiny stand-in engine, so the harness is tested without the network.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const tmp = () => mkdtempSync(join(tmpdir(), 'overruled-eval-'));

export function fakeClock() {
  const clock = { t: Date.parse('2026-12-13T12:00:00Z'), slept: 0 };
  clock.now = () => clock.t;
  clock.sleep = async (ms) => { clock.t += ms; clock.slept += ms; };
  return clock;
}

export const completion = (content, total = 500, headers = {}) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }], usage: { prompt_tokens: total - 50, completion_tokens: 50, total_tokens: total }, model: 'fake' }),
    { status: 200, headers });

export const stubEngine = {
  PROMPT_VERSION: 'stub-1',
  retrieveCandidates: (item, ds) => ds.map((decision) => ({ decision, sharedTags: [], tokenScore: 0 })).slice(0, 5),
  effectiveStatus: (d) => d.status,
  isStrongTag: () => true,
  classifyPrompt: (item) => ({ system: 's', user: item.summary }),
  verifyQuote: (q, s) => ({ ok: s.includes(q) }),
  createGroqClient: ({ fetchImpl }) => ({
    async completeJson({ user }) {
      const res = await fetchImpl('https://example.invalid/chat', { method: 'POST', body: JSON.stringify({ messages: [{ content: user }], max_tokens: 100 }) });
      if (!res.ok) throw new Error(`http ${res.status}`);
      return JSON.parse((await res.json()).choices[0].message.content);
    },
  }),
  async checkItem(item, decisions, llm) {
    try {
      const out = await llm.completeJson({ user: item.summary });
      return { state: out.state, findings: [], error: null, model: 'fake' };
    } catch (err) {
      return { state: 'error', findings: [], error: { message: err.message } };
    }
  },
};
