// Day 1 smoke test: trigger -> queue -> model -> storage -> Rovo action.
import { Queue } from '@forge/events';
import { kvs } from '@forge/kvs';
import { fetch } from '@forge/api';

const queue = new Queue({ key: 'check-queue' });
const KEY = 'smoke-last';

export async function onIssueCreated(event) {
  await queue.push({ body: { issueKey: event.issue.key } });
}

export async function consume(event) {
  const { issueKey } = event.body;
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'openai/gpt-oss-20b',
      temperature: 0,
      max_completion_tokens: 200,
      response_format: { type: 'json_object' },
      messages: [{ role: 'user', content: 'Reply with JSON {"ok":true}' }],
    }),
  });
  const record = { issueKey, modelStatus: res.status, at: new Date().toISOString() };
  await kvs.set(KEY, record);
  console.log('smoke', JSON.stringify(await kvs.get(KEY)));
}

export async function smokeStatus() {
  return (await kvs.get(KEY)) ?? { empty: true };
}
