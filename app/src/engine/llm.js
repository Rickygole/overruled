const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const MODELS = { classify: 'openai/gpt-oss-120b', extract: 'openai/gpt-oss-20b' };
const MAX_RETRY_WAIT_SEC = 10;
const TIMEOUT_MS = 25_000;

export class LlmError extends Error {
  /** @param {'rate_limited'|'quota'|'bad_output'|'http'|'not_configured'} kind */
  constructor(kind, message, retryAfterSec) {
    super(message);
    this.name = 'LlmError';
    this.kind = kind;
    if (retryAfterSec !== undefined) this.retryAfterSec = retryAfterSec;
  }
}

function retryAfter(res) {
  const raw = res.headers?.get?.('retry-after');
  const seconds = raw === null || raw === undefined || raw === '' ? NaN : Number(raw);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
}

async function errorBody(res) {
  try {
    return (await res.json())?.error ?? {};
  } catch {
    return {};
  }
}

// Upstream messages name the account, so they are inspected here and never passed on.
async function failureFor(res) {
  const { status } = res;
  const { message = '', code = '' } = await errorBody(res);
  if (status === 429) {
    const wait = retryAfter(res);
    return /per day|\b[RT]PD\b/i.test(message)
      ? new LlmError('quota', "The model's daily quota is used up. Checks will work again after it resets.", wait)
      : new LlmError('rate_limited', 'The model is rate limited. Try again shortly.', wait);
  }
  if (status === 401 || status === 403) return new LlmError('not_configured', 'The model API key was rejected.');
  if (code === 'json_validate_failed') return new LlmError('bad_output', 'The model did not return valid JSON.');
  return new LlmError('http', `The model request failed with HTTP ${status}.`);
}

function readCompletion(body) {
  const choice = body?.choices?.[0];
  if (choice?.finish_reason === 'length') throw new LlmError('bad_output', 'The model reply was cut off.');
  let json;
  try {
    json = JSON.parse(choice?.message?.content);
  } catch {
    throw new LlmError('bad_output', 'The model did not return valid JSON.');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new LlmError('bad_output', 'The model did not return a JSON object.');
  }
  return json;
}

/** Rejects if the promise takes too long. Works with any fetch, including ones without AbortSignal. */
function withTimeout(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new LlmError('http', 'The model took too long to reply.')), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

export function createGroqClient({
  apiKey,
  fetchImpl,
  models,
  maxRetries = 1,
  sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  onUsage,
  timeoutMs = TIMEOUT_MS,
} = {}) {
  const chosen = { ...MODELS, ...models };

  async function completeJson({ task, system, user, maxTokens }) {
    if (!apiKey) throw new LlmError('not_configured', 'No model API key is configured.');
    const model = task === 'extract' ? chosen.extract : chosen.classify;
    const request = {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_completion_tokens: maxTokens,
        reasoning_effort: 'low',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      }),
    };

    for (let attempt = 0; ; attempt += 1) {
      let res;
      try {
        res = await withTimeout(fetchImpl(ENDPOINT, request), timeoutMs);
      } catch (error) {
        if (error instanceof LlmError) throw error;
        throw new LlmError('http', 'The model could not be reached.');
      }
      if (res.ok) {
        let body;
        try {
          body = await res.json();
        } catch {
          throw new LlmError('bad_output', 'The model response could not be read.');
        }
        const usage = {
          prompt_tokens: body?.usage?.prompt_tokens ?? 0,
          completion_tokens: body?.usage?.completion_tokens ?? 0,
        };
        // Reported before parsing: a bad reply still spent the tokens.
        onUsage?.({ task, model: body?.model ?? model, usage });
        return { json: readCompletion(body), model: body?.model ?? model, usage };
      }
      const failure = await failureFor(res);
      const wait = failure.retryAfterSec;
      if (failure.kind !== 'rate_limited' || attempt >= maxRetries || wait === undefined || wait > MAX_RETRY_WAIT_SEC) {
        throw failure;
      }
      await sleep(wait * 1000);
    }
  }

  return { completeJson };
}
