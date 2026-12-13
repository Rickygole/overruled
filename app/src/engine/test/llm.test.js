import test from 'node:test';
import assert from 'node:assert/strict';
import { createGroqClient, LlmError } from '../llm.js';

const reply = (status, body, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (name) => headers[name] ?? null },
  json: async () => {
    if (body instanceof Error) throw body;
    return body;
  },
});
const ok = (content, extra = {}) => reply(200, {
  model: 'm-1',
  usage: { prompt_tokens: 10, completion_tokens: 5 },
  choices: [{ finish_reason: 'stop', message: { content }, ...extra }],
});

function client(responses, options = {}) {
  const requests = [];
  const sleeps = [];
  const llm = createGroqClient({
    apiKey: 'test-key',
    fetchImpl: async (url, init) => {
      requests.push({ url, init, body: JSON.parse(init.body) });
      const next = responses.shift();
      if (next instanceof Error) throw next;
      return next;
    },
    sleep: async (ms) => sleeps.push(ms),
    ...options,
  });
  return { llm, requests, sleeps };
}

const ask = (llm, task = 'classify') => llm.completeJson({ task, system: 's', user: 'u', maxTokens: 100 });

test('sends the fixed request settings and picks the model by task', async () => {
  const usage = [];
  const { llm, requests } = client([ok('{"a":1}'), ok('{}'), ok('{}')], { onUsage: (u) => usage.push(u) });
  const out = await ask(llm);
  assert.deepEqual(out, { json: { a: 1 }, model: 'm-1', usage: { prompt_tokens: 10, completion_tokens: 5 } });
  await ask(llm, 'second');
  await ask(llm, 'extract');
  const { body, url, init } = requests[0];
  assert.equal(url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(init.headers.Authorization, 'Bearer test-key');
  assert.equal(body.temperature, 0);
  assert.equal(body.reasoning_effort, 'low');
  assert.deepEqual(body.response_format, { type: 'json_object' });
  assert.equal(body.max_completion_tokens, 100);
  assert.deepEqual(requests.map((r) => r.body.model), ['openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  assert.equal(usage.length, 3);
});

test('a missing key is not_configured and sends nothing', async () => {
  const { llm, requests } = client([], { apiKey: undefined });
  await assert.rejects(ask(llm), (e) => e instanceof LlmError && e.kind === 'not_configured');
  assert.equal(requests.length, 0);
});

test('retries a short 429 once', async () => {
  const { llm, requests, sleeps } = client([reply(429, {}, { 'retry-after': '2.5' }), ok('{}')]);
  await ask(llm);
  assert.equal(requests.length, 2);
  assert.deepEqual(sleeps, [2500]);
});

test('gives up after one retry', async () => {
  const limited = () => reply(429, {}, { 'retry-after': '1' });
  const { llm, requests } = client([limited(), limited(), limited()]);
  await assert.rejects(ask(llm), { kind: 'rate_limited', retryAfterSec: 1 });
  assert.equal(requests.length, 2);
});

test('does not wait for a long or unstated retry-after', async () => {
  for (const headers of [{ 'retry-after': '11' }, {}, { 'retry-after': 'soon' }]) {
    const { llm, requests } = client([reply(429, {}, headers)]);
    await assert.rejects(ask(llm), { kind: 'rate_limited' });
    assert.equal(requests.length, 1);
  }
});

test('a daily limit is quota, not retried, and the upstream text is not repeated', async () => {
  const body = { error: { message: 'Rate limit reached in organization org_SECRET on requests per day (RPD)' } };
  const { llm, requests } = client([reply(429, body, { 'retry-after': '3' })]);
  await assert.rejects(ask(llm), (e) => e.kind === 'quota' && !/org_SECRET|test-key/.test(e.message));
  assert.equal(requests.length, 1);
});

test('maps other failures', async () => {
  const cases = [
    [reply(401, {}), 'not_configured'],
    [reply(500, new Error('not json')), 'http'],
    [reply(400, { error: { code: 'json_validate_failed' } }), 'bad_output'],
    [reply(413, {}), 'http'],
    [new Error('ECONNRESET test-key'), 'http'],
    [reply(200, new Error('truncated')), 'bad_output'],
  ];
  for (const [response, kind] of cases) {
    const { llm } = client([response]);
    await assert.rejects(ask(llm), (e) => e.kind === kind && !e.message.includes('test-key'), kind);
  }
});

test('rejects malformed or cut off model output', async () => {
  for (const response of [
    ok('not json'), ok('```json\n{}\n```'), ok('[1]'), ok('null'), ok('"x"'), ok(''), ok(undefined),
    ok('{"a":1}', { finish_reason: 'length' }), reply(200, { choices: [] }),
  ]) {
    const { llm } = client([response]);
    await assert.rejects(ask(llm), { kind: 'bad_output' });
  }
});
